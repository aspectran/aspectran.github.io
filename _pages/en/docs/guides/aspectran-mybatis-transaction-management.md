---
title: MyBatis Transaction Management in Aspectran
subheadline: Practical Guides
---

Aspectran leverages **MyBatis** to efficiently map SQL queries to Java objects and automatically manages the entire transaction lifecycle—from start to finish—through **Aspect-Oriented Programming (AOP)**.

This guide provides a detailed explanation of core MyBatis components, such as **SqlSession** and **SqlSessionFactory**, as well as Aspectran's **transaction advice** and **advanced management techniques for different ExecutorTypes**.

## 1. Background and How It Works

### Overview of MyBatis
MyBatis is a **SQL Mapper** framework that separates SQL queries from Java code, managing them via XML files or annotations. It provides full control over complex SQL queries while significantly reducing repetitive JDBC boilerplate code.

### Roles of SqlSession and SqlSessionFactory
*   **SqlSessionFactory**: Acts as a factory for creating `SqlSession` objects. It is created once during application startup based on database connection and MyBatis configuration.
*   **SqlSession**: A single connection session for executing SQL commands. It serves as the unit of a transaction and must be closed after use to prevent resource leaks.

**Integration with Aspectran**: Aspectran automates the opening/closing of `SqlSession` and the execution of `commit`/`rollback` using AOP. This allows developers to focus on business logic and SQL authoring without manual session management.

### Transaction Lifecycle and Activity Boundaries
MyBatis transactions in Aspectran are integrated into the lifecycle of an execution unit called an **`Activity`** (`CoreActivity`, `InstantActivity`, etc.). An AOP proxy intercepts `@Advisable` method calls and performs the following steps:
1.  **Initialization (Before)**: `SqlSessionAdvice` is called to set up the transaction environment on the current `Activity` context. It employs a **Lazy Opening** strategy by default, delaying the physical database connection until an actual SQL query is executed.
2.  **Logic Execution (Logic)**: When the first SQL operation is requested via a Mapper or `SqlSession`, the `SqlSession` is activated and a physical transaction begins.
3.  **Successful Completion (After)**: If logic succeeds and no exceptions occur during execution, the transaction is committed using `commit()` to finalize data changes.
4.  **Exception Handling (Exception)**: If an exception occurs, a `rollback()` is performed immediately to maintain data consistency.
5.  **Resource Cleanup (Finally)**: Regardless of success or failure, the used `SqlSession` is safely closed and resources are returned.

*   **Joinpoint Target Type (`JoinpointTargetType`)**: The default joinpoint target of `SqlSessionAdviceRegister` and `@Joinpoint` is `JoinpointTargetType.ACTIVITY`. Therefore, multiple mapper/DAO calls invoked sequentially within the same `Activity` (HTTP request or `InstantActivity`) share the same `SqlSession` and transaction, committing, rolling back, and closing together when the `Activity` ends. Conversely, using `JoinpointTargetType.METHOD` scopes the transaction boundary to each individual `@Advisable` method invocation.
*   **Proxy Activity Constraint**: `DefaultSqlSessionAgent` and `RoutingSqlSessionAgent` cannot be called directly during a non-transactional `Activity.Mode.PROXY` activity (throwing `IllegalStateException`). When executing MyBatis operations in background threads or startup hooks, wrap execution in an `InstantActivity`.

### Intelligent Session Reuse and @Hint
*   **Consistency First**: If a write session is already open in the current `Activity`, subsequent read operations (`select*`) reuse it to ensure data consistency.
*   **@Hint Write-Protection Guard**: Applying `@Hint(type = "transactional", value = "readOnly: true")` causes `AbstractSqlSessionAgent` to inspect the active hint at runtime and throw an `IllegalStateException` if any data modification operation (`insert`, `update`, `delete`) is attempted. *(Note: `@Hint` acts purely as a write-protection guard and does not itself perform session routing; read/write routing is controlled by `RoutingSqlSessionAgent` method patterns.)*

### Configuring DataSource and `SqlSessionFactoryBean`
Define the `DataSource` and [`SqlSessionFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/SqlSessionFactoryBean.java) beans referenced by session agents and advices. `SqlSessionFactoryBean` accepts `configLocation` (path to the MyBatis XML configuration), `environment` (ID, `JdbcTransactionFactory`, `DataSource`), and optional `databaseIdProvider` and `variables` properties.

```xml
<bean id="dataSource" class="com.zaxxer.hikari.HikariDataSource" destroyMethod="close">
    <argument>
        <bean class="com.zaxxer.hikari.HikariConfig">
            <property name="driverClassName">org.mariadb.jdbc.Driver</property>
            <property name="jdbcUrl">jdbc:mariadb://localhost:3306/appdb</property>
            <property name="username">app</property>
            <property name="password">secret</property>
        </bean>
    </argument>
</bean>

<bean id="sqlSessionFactory" class="com.aspectran.mybatis.SqlSessionFactoryBean">
    <property name="configLocation">classpath:config/mybatis-config.xml</property>
    <property name="environment">
        <bean class="org.apache.ibatis.mapping.Environment">
            <argument>prod</argument>
            <argument>
                <bean class="org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory"/>
            </argument>
            <argument>#{dataSource}</argument>
        </bean>
    </property>
</bean>
```

## 2. Dynamic Routing (Read-Write Splitting)

To distribute database load between write and read workloads, Aspectran's [`RoutingSqlSessionAgent`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/RoutingSqlSessionAgent.java) automatically routes queries to the appropriate transactional aspect based on the `SqlSession` method name pattern.

```java
@Component
@Bean(id = "sqlSession", lazyDestroy = true)
public class AppSqlSession extends RoutingSqlSessionAgent {
    public AppSqlSession() {
        // (Primary Aspect ID, Replica Aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
        // Specify default factory bean ID if multiple SqlSessionFactory beans exist
        setSqlSessionFactoryBeanId("sqlSessionFactory");
    }
}
```
*   **Routing Logic**: If a primary session (`primaryTxAspect`) is already open, it is prioritized even for read operations (`select*`) to avoid unnecessary session creation and replication-lag inconsistencies.
*   **Replica (Read-only)**: Methods matching the `select*` pattern are routed to `replicaTxAspect` (configured with `readOnly = true` by default). Management methods such as `getMapper`, `getConfiguration`, `getConnection`, `commit`, `rollback`, `close`, `flushStatements`, and `clearCache` are excluded from the primary aspect pointcut.
*   **Primary (Write-only)**: All other write/mutation methods are routed to `primaryTxAspect`.
*   **Separating Physical Primary/Replica DataSources**: If `primaryTxAspect` and `replicaTxAspect` are not explicitly defined beforehand, `RoutingSqlSessionAgent.initialize()` automatically registers both aspects using the **same `sqlSessionFactoryBeanId`** (differing only in `readOnly = true` on `replicaTxAspect`), which fits a single `DataSource` or JDBC driver-level read/write splitting. To route against two physically distinct `DataSource` / `SqlSessionFactory` beans (`primarySqlSessionFactory` and `replicaSqlSessionFactory`), explicitly define separate `primaryTxAspect` and `replicaTxAspect` aspects (extending `SqlSessionAdvice`) injected with their respective factories as shown in Section 4.

## 3. Declarative Constraints via @Hint

Aspectran's hint mechanism allows you to declare execution intent directly on service or DAO methods to prevent accidental writes within a read-only logical boundary.

```java
@Component
public class MemberService {

    @Autowired
    private MemberMapper memberMapper;

    @Hint(type = "transactional", value = "readOnly: true")
    public List<Member> getMembers() {
        // Insert/update/delete calls are blocked inside this method.
        // (With RoutingSqlSessionAgent, selectMemberList() also matches select* and uses the read-only session.)
        // If memberMapper.insertMember(...) is accidentally called here, an IllegalStateException is thrown.
        return memberMapper.selectMemberList();
    }
}
```

## 4. Automatic Registration vs. Explicit Aspect Definition

Aspectran's MyBatis integration supports both **automatic aspect registration** (requiring no custom aspect class) and **explicit aspect definition** (via Java annotations or XML) for fine-grained control over `SqlSessionAdvice`.

### Automatic Aspect Registration (`DefaultSqlSessionAgent` Standalone)
When `DefaultSqlSessionAgent` is initialized and no aspect with `txAspectId` exists yet in the registry, `SqlSessionAdviceRegister` automatically creates and registers a transaction aspect (`order = 0`, `JoinpointTargetType.ACTIVITY`). This works with either a minimal Java subclass or a pure XML `<bean>` declaration:

```xml
<bean id="singleSqlSession" class="com.aspectran.mybatis.DefaultSqlSessionAgent">
    <argument>singleTxAspect</argument>
    <property name="targetBeanId">singleSqlSession</property>
    <property name="sqlSessionFactoryBeanId">sqlSessionFactory</property>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
</bean>
```

### Explicit Aspect Definition
If you need to control transaction behavior more precisely at the code level or in XML, define an Aspect class inheriting from `SqlSessionAdvice` or declare an `<aspect>` rule.

### Flexible Transaction Opening Strategies and Advice Options
When defining an explicit Aspect, you can choose a transaction opening strategy that fits your needs. **Note that the `@Before` method must always be defined to activate the transaction context (binding the `AdviceBean` to the `Activity`), even when using Lazy Opening.**

*   **Lazy Opening (Recommended)**: Omit the `super.open()` call in the `@Before` method. This activates the transaction context but delays the physical DB connection until the first SQL query execution (`getSqlSession()`).
*   **Eager Opening**: You **must call `super.open()`** in the `@Before` method. Use this when you need to verify the DB connection status immediately (Fail-Fast) before executing business logic.
*   **Key Options on `SqlSessionAdvice` / `AbstractSqlSessionProvider`**:
  * `isolationLevel` / `isolationLevelAsString`: Configures `NONE`, `READ_UNCOMMITTED`, `READ_COMMITTED`, `REPEATABLE_READ`, or `SERIALIZABLE`.
  * `autoCommit`: Auto-commit per statement (always forced to `false` when `readOnly = true`).
  * `readOnly` & `readOnlyRollbackOnClose`: Sets `Connection.setReadOnly(true)`, optionally forces `rollback(true)` on close, and restores `Connection.setReadOnly(false)` before returning the connection to the pool.
  * `commit(boolean force)` / `rollback(boolean force)`: Forces commit/rollback even when MyBatis does not detect dirty statements.
  * `close(boolean arbitrarily)`: Marks the session as arbitrarily closed so subsequent lazy reopen attempts throw `IllegalStateException`.
  * `autoParameters` (`AbstractSqlSessionAgent.setAutoParameters(true)`): Automatically passes current `ActivityData` as the parameter when parameterless query methods such as `selectOne("statement")` are called.

### Defining the SqlSession Class
First, define a new `SampleSqlSession` class targeting `"sampleTxAspect"`. If an Aspect with the ID `"sampleTxAspect"` is not defined when `SampleSqlSession` is initialized, it will be created automatically. Note that even when `SampleTxAspect` is defined explicitly, retaining `setSqlSessionFactoryBeanId(...)` is still required in multi-factory contexts so `getConfiguration()` and `getMapper()` can resolve the target `SqlSessionFactory`.
```java
@Component
@Bean(id = "sampleSqlSession", lazyDestroy = true)
public class SampleSqlSession extends DefaultSqlSessionAgent {
    public SampleSqlSession() {
        super("sampleTxAspect");
        setSqlSessionFactoryBeanId("sampleSqlSessionFactory");
    }
}
```

### Defining the Aspect Class (Java Annotations)
Because `SqlSessionAdvice` holds per-request `SqlSession` state in instance fields, you **must annotate the aspect class with `@Scope(ScopeType.PROTOTYPE)`** so a fresh instance is created for each transaction. (Without it, `@Bean` defaults to `ScopeType.SINGLETON`, causing concurrent requests to corrupt each other's session state.)
```java
@Component
@Bean(lazyDestroy = true)
@Scope(ScopeType.PROTOTYPE)
@Aspect(id = "sampleTxAspect", order = 0)
@Joinpoint(pointcut = {
        "+: **@sampleSqlSession"
})
public class SampleTxAspect extends SqlSessionAdvice {

    @Autowired
    public SampleTxAspect(@Qualifier("sampleSqlSessionFactory") SqlSessionFactory factory) {
        super(factory);
        // Additional settings like isolation level can be configured
        setIsolationLevel(TransactionIsolationLevel.READ_COMMITTED);
    }

    @Before
    public void before() {
        // Required: Method must be defined to activate the transaction context.
        // Option 1: Lazy Opening (Leave body empty)
        // Option 2: Eager Opening (Call super.open())
    }

    @After
    public void commit() {
        super.commit();
    }

    @ExceptionThrown
    public void rollback() {
        super.rollback();
    }

    @Finally
    public void close() {
        super.close();
    }
}
```

### XML-Based Declarative Aspect Definition
You can also declare the `SqlSessionAdvice` bean (`scope="prototype"`) and `<aspect>` rule separately in XML:
```xml
<bean id="sampleSqlSessionTxAdvice" class="com.aspectran.mybatis.SqlSessionAdvice" scope="prototype">
    <argument>#{sampleSqlSessionFactory}</argument>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
</bean>

<aspect id="sampleTxAspect" order="0">
    <joinpoint>
        pointcut: {
            +: **@sampleSqlSession
        }
    </joinpoint>
    <advice bean="sampleSqlSessionTxAdvice">
        <before>
            <invoke method="open"/>
        </before>
        <after>
            <invoke method="commit"/>
        </after>
        <finally>
            <thrown>
                <invoke method="rollback"/>
            </thrown>
            <invoke method="close"/>
        </finally>
    </advice>
</aspect>
```

### Pointcut Patterns
Aspectran pointcuts follow the `transletPattern@beanOrClassPattern^methodPattern` syntax and use `+:` (include) and `-:` (exclude) prefixes.
*   **Target specific Bean ID**: `+: **@sqlSession` (or `+: @sqlSession` to match regardless of translet name)
*   **Target specific Class/Interface**: `+: **@class:com.example.db.*Dao`
*   **Package & method scope**: `+: **@class:com.example.service.**^get*|find*`

> **Note**: Aspectran's bean proxy AOP intercepts **only methods annotated with `@Advisable` (or `@Async`)** on target beans. `DefaultSqlSessionAgent` already annotates its SQL methods with `@Advisable`, whereas custom DAO or service classes targeted by bean/class pointcuts must annotate their target methods with `@Advisable` to be intercepted.

## 5. Multi-SqlSessionFactory Environments

When integrating multiple database systems, specify which factory each session agent should use.

```java
@Component
@Bean(id = "appmonSqlSession")
public class AppMonSqlSession extends DefaultSqlSessionAgent {
    public AppMonSqlSession() {
        super("appmonTxAspect");
        // Explicitly set the bean ID of the SqlSessionFactory to be linked
        setSqlSessionFactoryBeanId("appmonSqlSessionFactory");
    }
}
```
If not specified, an `IllegalStateException` will occur if there is more than one `SqlSessionFactory` in the context.

## 6. Transaction Management by ExecutorType

MyBatis supports three execution modes (`SIMPLE`, `BATCH`, `REUSE`). Aspectran allows you to define specialized `SqlSessionAgent` instances for each mode and integrate them via `SqlMapperProvider`.

### Defining SqlSessionAgent for each ExecutorType
Create `SqlSessionAgent` classes for each execution mode.
```java
// SIMPLE mode (Default)
@Component
@Bean(id = "simpleSqlSession", lazyDestroy = true)
public class SimpleSqlSession extends DefaultSqlSessionAgent {
    public SimpleSqlSession() {
        super("simpleTxAspect");
    }
}

// BATCH mode (Optimized for bulk data processing)
@Component
@Bean(id = "batchSqlSession", lazyDestroy = true)
public class BatchSqlSession extends DefaultSqlSessionAgent {
    public BatchSqlSession() {
        super("batchTxAspect");
        setExecutorType(ExecutorType.BATCH);
    }
}

// REUSE mode (Reuse PreparedStatements)
@Component
@Bean(id = "reuseSqlSession", lazyDestroy = true)
public class ReuseSqlSession extends DefaultSqlSessionAgent {
    public ReuseSqlSession() {
        super("reuseTxAspect");
        setExecutorType(ExecutorType.REUSE);
    }
}
```

### Implementing SqlMapperProvider
Implement `SqlMapperProvider` so that DAOs can choose the appropriate session type.
```java
@Component
@Bean("sqlMapperProvider")
public class AppSqlMapperProvider implements SqlMapperProvider {

    private final SqlSession simpleSqlSession;
    private final SqlSession batchSqlSession;
    private final SqlSession reuseSqlSession;

    @Autowired
    public AppSqlMapperProvider(
            @Qualifier("simpleSqlSession") SqlSession simpleSqlSession,
            @Qualifier("batchSqlSession") SqlSession batchSqlSession,
            @Qualifier("reuseSqlSession") SqlSession reuseSqlSession) {
        this.simpleSqlSession = simpleSqlSession;
        this.batchSqlSession = batchSqlSession;
        this.reuseSqlSession = reuseSqlSession;
    }

    @Override
    public SqlSession getSimpleSqlSession() { return simpleSqlSession; }

    @Override
    public SqlSession getBatchSqlSession() { return batchSqlSession; }

    @Override
    public SqlSession getReuseSqlSession() { return reuseSqlSession; }
}
```

## 7. DAO and Mapper Implementation Details

Aspectran provides the `SqlMapperAccess` abstract class to keep mapper usage concise by automatically analyzing mapper interfaces.

### Defining the Mapper Interface
```java
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface MemberMapper {
    Member selectMember(Long id);
    int insertMember(Member member);
}
```

### DAO Implementation (Using `SqlMapperAccess`)
Inheriting from `SqlMapperAccess` allows you to immediately invoke the appropriate execution mode via methods like `mapper()`, `batchMapper()`, and `reuseMapper()` (or access the underlying `SqlSession` directly via `session()`, `batchSession()`, and `reuseSession()`). The mapper interface type is automatically inferred from the generic type parameter (`SqlMapperAccess<MemberMapper>`); if inheritance makes automatic inference ambiguous, use the explicit `super(provider, MemberMapper.class)` constructor.
```java
@Component
@Bean("memberDao")
public class MemberDao extends SqlMapperAccess<MemberMapper> implements MemberMapper {

    @Autowired
    public MemberDao(SqlMapperProvider provider) {
        super(provider);
    }

    @Override
    public Member selectMember(Long id) {
        // Standard retrieval (SIMPLE mode)
        return mapper().selectMember(id);
    }

    public void insertLargeVolume(List<Member> members) {
        // Use BATCH mode mapper for bulk processing
        MemberMapper mapper = batchMapper();
        for (Member m : members) {
            mapper.insertMember(m);
        }
    }

    @Override
    public int insertMember(Member member) {
        return mapper().insertMember(member);
    }
}
```

> **Tip (Nested DAO Pattern)**\
> Instead of creating separate top-level DAO classes, you can declare a nested `@Component class Dao extends SqlMapperAccess<MemberMapper> implements MemberMapper` directly inside [`MemberMapper`](https://github.com/aspectran/jpetstore/blob/master/src/main/java/app/jpetstore/common/db/mapper/CategoryMapper.java) to keep the mapper contract and DAO implementation cohesive in a single file.

## 8. Dependencies

### Core Integration Module
`aspectran-with-mybatis` brings in `mybatis` as a transitive dependency, so you do not need to declare `mybatis` separately unless overriding its version.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-mybatis</artifactId>
    <version>9.8.4</version>
</dependency>
```

### MyBatis and JDBC Libraries (Optional Override or Connection Pool)
```xml
<dependency>
    <groupId>org.mybatis</groupId>
    <artifactId>mybatis</artifactId>
    <version>3.6.0</version>
</dependency>
<dependency>
    <groupId>com.zaxxer</groupId>
    <artifactId>HikariCP</artifactId>
    <version>7.1.0</version>
</dependency>
```
