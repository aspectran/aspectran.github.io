---
title: MyBatis Transaction Management in Aspectran
subheadline: Core Guides
---

Aspectran leverages **MyBatis** to efficiently map SQL queries to Java objects and automatically manages the entire transaction lifecycle—from start to finish—through **Aspect-Oriented Programming (AOP)**. In addition to declarative AOP transactions, `aspectran-with-mybatis` provides programmatic transaction boundary and propagation control (`SqlSessionTransactionTemplate`), read-write splitting with replica pooling and failover, N-datasource multi-tenancy routing, enhanced `SqlSessionFactoryBean` bootstrapping and mapper scanning, MyBatis auditing, vendor-neutral exception translation, SQL-injection-safe sorting and pagination, chunked batching and safe `Cursor` streaming, SQL query monitoring, and health checks in a single cohesive stack.

This guide provides a detailed explanation of core MyBatis components such as **SqlSession** and **SqlSessionFactory**, Aspectran's **transaction advice**, **ExecutorType management**, and the complete suite of enterprise features and **dependencies**.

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
Define the `DataSource` and [`SqlSessionFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/SqlSessionFactoryBean.java) beans referenced by session agents and advices. Beyond `configLocation` (path to the MyBatis XML configuration) and `environment` (ID, `JdbcTransactionFactory`, `DataSource`), `SqlSessionFactoryBean` supports comprehensive bootstrap properties:

*   **Connection & Environment**: `dataSource`, `transactionFactory` (defaults to `JdbcTransactionFactory` when omitted), `environmentId`, `databaseIdProvider`, and `variables`.
*   **Mapper & Resource Auto-Discovery**: `mapperLocations` (supporting Ant/wildcard patterns such as `classpath*:com/example/mapper/**/*.xml`), `mapperPackages` (package scanning for mapper interfaces), and `mapperAnnotation`.
*   **Aliases, TypeHandlers & Plugins**: `typeAliasesPackage`, `typeAliasesSuperType`, `typeHandlersPackage`, `typeHandlers`, and `plugins`.
*   **Enterprise Auto-Wiring**: `autoConfigureAuditing` (defaults to `true`; auto-detects `AuditingHandler`, `AuditorAware`, or `DateTimeProvider` beans and registers `AuditingInterceptor`), `queryMonitorEnabled`, and `slowQueryThresholdMillis` (auto-registers `MyBatisQueryMonitorInterceptor`).
*   **Programmatic Customization Hook**: Subclasses can override `configure(Configuration)` to fine-tune the `Configuration` right before building the `SqlSessionFactory`.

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
    <property name="dataSource">#{dataSource}</property>
    <property name="environmentId">prod</property>
    <property name="mapperLocations" type="array">
        <value>classpath*:com/example/mapper/**/*.xml</value>
    </property>
    <property name="typeAliasesPackage" type="array">
        <value>com.example.domain</value>
    </property>
    <property name="queryMonitorEnabled" valueType="boolean">true</property>
    <property name="slowQueryThresholdMillis" valueType="long">500</property>
</bean>
```

> 💡 **Note**\
> Existing `configLocation` and `environment` configurations remain fully compatible; when both `configLocation` and `mapperLocations`/`dataSource` are provided, XML configuration is parsed first and additional mappers and environment settings are merged.

## 2. Dynamic Routing (Read-Write Splitting and Replica Pooling)

To distribute database load between write and read workloads, Aspectran's [`RoutingSqlSessionAgent`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/RoutingSqlSessionAgent.java) automatically routes queries to the appropriate transactional aspect based on the `SqlSession` method name pattern and transactional hints.

```java
@Component
@Bean(id = "sqlSession", lazyDestroy = true)
public class AppSqlSession extends RoutingSqlSessionAgent {
    public AppSqlSession() {
        // (Primary Aspect ID, Replica Aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
        setSqlSessionFactoryBeanId("primarySqlSessionFactory");
        // Configure a single replica or a pool of replicas for physical read splitting
        setReplicaSqlSessionFactoryBeanIds("replica1SqlSessionFactory", "replica2SqlSessionFactory");
        setFallbackToPrimaryOnReplicaUnavailable(true);
    }
}
```
*   **Read-Your-Own-Writes Consistency**: If a primary session (`primaryTxAspect`) is already open, subsequent read operations (`select*`) reuse it to avoid replication-lag inconsistencies and extra connections.
*   **Read-Before-Write Promotion**: Even if a read operation opens the replica aspect first within an `Activity`, calling a subsequent write method (`insert*`, `update*`, `delete*`) promotes execution onto the primary aspect instead of failing on a read-only replica, and following reads in that same `Activity` continue using the open primary session.
*   **Replica (Read-Only) & Custom Patterns**: By default, methods matching `select*` are routed to `replicaTxAspect` (`readOnly = true`), customizable via `setReadOnlyMethodPatterns(...)`. Management methods (`getMapper`, `getConfiguration`, `getConnection`, `commit`, `rollback`, `close`, `flushStatements`, `clearCache`) are excluded from the primary aspect pointcut.
*   **Single/Multi-Replica Pool & Failover**:
  * `replicaSqlSessionFactoryBeanId`: Assigns a single dedicated read-replica `SqlSessionFactory` bean ID.
  * `replicaSqlSessionFactoryBeanIds`: Assigns multiple replica `SqlSessionFactory` bean IDs for **round-robin** load balancing across read activities.
  * `fallbackToPrimaryOnReplicaUnavailable` (default `true`): Automatically detects unavailable or closed replica `DataSource` instances (via `isClosed()`) or bean resolution errors and fails over to the next healthy replica in the pool, falling back to the primary `SqlSessionFactory` if all replicas are unavailable.

```xml
<bean id="routingSqlSession" class="com.aspectran.mybatis.routing.RoutingSqlSessionAgent">
    <argument>primaryTxAspect</argument>
    <argument>replicaTxAspect</argument>
    <property name="targetBeanId">routingSqlSession</property>
    <property name="sqlSessionFactoryBeanId">primarySqlSessionFactory</property>
    <property name="replicaSqlSessionFactoryBeanIds" type="array">
        <value>replica1SqlSessionFactory</value>
        <value>replica2SqlSessionFactory</value>
    </property>
    <property name="fallbackToPrimaryOnReplicaUnavailable" valueType="boolean">true</property>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
    <property name="readOnlyRollbackOnClose" valueType="boolean">true</property>
</bean>
```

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
        // (With RoutingSqlSessionAgent, the replica aspect is also prioritized.)
        // If memberMapper.insertMember(...) is accidentally called here, an IllegalStateException is thrown.
        return memberMapper.selectMemberList();
    }

    @Hint(type = "transactional", value = "target: tenantB")
    public void saveToTenantB(Member member) {
        // Routes to the 'tenantB' datasource when using MultiDataSourceSqlSessionAgent.
        memberMapper.insertMember(member);
    }

    @Hint(type = "routing", value = "key: tenantA")
    public List<Member> findFromTenantA() {
        // Dynamic routing keys can also be declared via the 'routing' hint.
        return memberMapper.selectMemberList();
    }
}
```
*   `readOnly: true` in a `transactional` hint enforces write protection and prioritizes the replica aspect when paired with `RoutingSqlSessionAgent`.
*   `target` / `tenant` in a `transactional` hint or `key` in a `routing` hint instructs `MultiDataSourceSqlSessionAgent` which target datasource to select at runtime.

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
  * `rollbackOnly` & `timeoutSeconds`: Marks the current transaction as rollback-only via `SqlSessionAdvice.setRollbackOnly()` or enforces statement query timeout (`Statement.setQueryTimeout`) and transaction elapsed deadlines via `timeoutSeconds`.
  * `commit(boolean force)` / `rollback(boolean force)`: Forces commit/rollback even when MyBatis does not detect dirty statements.
  * `close(boolean arbitrarily)`: Marks the session as arbitrarily closed so subsequent lazy reopen attempts throw `IllegalStateException` (session fields and `opened` state are always cleaned up in `try-finally` even if underlying close fails).
  * `autoParameters` (`AbstractSqlSessionAgent.setAutoParameters(true)`): Automatically passes current `ActivityData` as the parameter when parameterless query methods such as `selectOne("statement")` are called.

### Defining the SqlSession Class
First, define a new `SampleSqlSession` class targeting `"sampleTxAspect"`. If an Aspect with the ID `"sampleTxAspect"` is not defined when `SampleSqlSession` is initialized, it will be created automatically.
Note that even when `SampleTxAspect` is defined explicitly, retaining `setSqlSessionFactoryBeanId(...)` is still required in multi-factory contexts so `getConfiguration()` and `getMapper()` can resolve the target `SqlSessionFactory`.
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

> 💡 **Note**\
> Aspectran's bean proxy AOP intercepts **only methods annotated with `@Advisable` (or `@Async`)** on target beans. `DefaultSqlSessionAgent` already annotates its SQL methods with `@Advisable`, whereas custom DAO or service classes targeted by bean/class pointcuts must annotate their target methods with `@Advisable` to be intercepted.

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

### Implementing SqlMapperProvider and `MultiExecutorSqlMapperProvider`
To eliminate boilerplate when wiring multiple execution modes, `aspectran-with-mybatis` includes [`MultiExecutorSqlMapperProvider`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/MultiExecutorSqlMapperProvider.java). Pass the `SIMPLE` session agent to the constructor and optionally configure `batchSqlSession` and `reuseSqlSession`:

```xml
<bean id="sqlMapperProvider" class="com.aspectran.mybatis.MultiExecutorSqlMapperProvider">
    <argument>#{simpleSqlSession}</argument>
    <property name="batchSqlSession">#{batchSqlSession}</property>
    <property name="reuseSqlSession">#{reuseSqlSession}</property>
</bean>
```

Alternatively, implement `SqlMapperProvider` directly when custom session selection logic is needed:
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
    public SqlSession getSimpleSqlSession() {
        return simpleSqlSession;
    }

    @Override
    public SqlSession getBatchSqlSession() {
        return batchSqlSession;
    }

    @Override
    public SqlSession getReuseSqlSession() {
        return reuseSqlSession;
    }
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
Inheriting from `SqlMapperAccess` allows you to immediately invoke the appropriate execution mode via methods like `mapper()`, `batchMapper()`, and `reuseMapper()` (or access the underlying `SqlSession` directly via `session()`, `batchSession()`, and `reuseSession()`). The mapper interface type is automatically inferred from the generic type parameter (`SqlMapperAccess<MemberMapper>`); if inheritance makes automatic inference ambiguous, use the explicit `super(provider, MemberMapper.class)` or `super(sqlSession, MemberMapper.class)` constructor.

*   **Direct `SqlSession` Injection (Recommended for Most Apps)**: Without declaring any `SqlMapperProvider` bean, inject a `SqlSession` agent (`DefaultSqlSessionAgent`, `RoutingSqlSessionAgent`, or `MultiDataSourceSqlSessionAgent`) directly via `super(sqlSession)` per DAO. (Calling `batchMapper()` or `reuseMapper()` throws `UnsupportedOperationException`; for occasional bulk writes, switch via `SqlSessionTransactionTemplate` with `REQUIRES_NEW` + `ExecutorType.BATCH` as shown in Section 8.)
*   **Multi-Executor Injection (`SqlMapperProvider`)**: When a single DAO needs side-by-side `SIMPLE`, `BATCH`, and `REUSE` execution modes, inject `MultiExecutorSqlMapperProvider` or a custom `SqlMapperProvider` via `super(provider)`.

```java
// 1. Direct SqlSession injection (no SqlMapperProvider bean required)
@Component
@Bean("simpleMemberDao")
public class SimpleMemberDao extends SqlMapperAccess<MemberMapper> implements MemberMapper {

    @Autowired
    public SimpleMemberDao(SqlSession sqlSession) {
        super(sqlSession);
    }

    @Override
    public Member selectMember(Long id) {
        return mapper().selectMember(id);
    }

    @Override
    public int insertMember(Member member) {
        return mapper().insertMember(member);
    }
}

// 2. Multi-Executor (SqlMapperProvider) injection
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

### Declarative Mapper Registration via `MapperScanner` and `MapperFactoryBean`
When you prefer avoiding `SqlMapperAccess` boilerplate for every mapper, you can expose individual mapper interfaces as beans or scan packages into a centralized mapper proxy registry:
*   **[`MapperFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/mapper/MapperFactoryBean.java)**: Creates a thread-safe dynamic proxy bean for a single mapper interface backed by an Aspectran `SqlSessionProvider` (`sqlSessionProvider` property).
*   **[`MapperScanner`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/mapper/MapperScanner.java)**: Scans configured `basePackages` for mapper interfaces (filtering by `@com.aspectran.mybatis.mapper.Mapper`, a custom annotation via `annotationClass`, or `null` for all interfaces), registers them with MyBatis `Configuration`, and caches advised mapper proxies (`sqlSessionProvider` or `sqlSessionProviderBeanId` supported). Services inject the `MapperScanner` bean and retrieve any mapper via `mapperScanner.getMapper(MemberMapper.class)`.

```xml
<bean id="mapperScanner" class="com.aspectran.mybatis.mapper.MapperScanner">
    <property name="sqlSessionProviderBeanId">singleSqlSession</property>
    <property name="basePackages" type="array">
        <value>com.example.mapper</value>
    </property>
</bean>

<!-- Registering an individual mapper interface directly as a bean -->
<bean id="memberMapper" class="com.aspectran.mybatis.mapper.MapperFactoryBean">
    <argument>com.example.mapper.MemberMapper</argument>
    <property name="sqlSessionProvider">#{singleSqlSession}</property>
</bean>
```

## 8. Programmatic Transaction Management (`SqlSessionTransactionTemplate`)

Aspectran's default AOP advice binds transactions to the entire `Activity` lifecycle. When you need **short-lived transactions before external HTTP/API I/O**, **an independent `REQUIRES_NEW` transaction for audit logging that commits even if the outer transaction rolls back**, or **fine-grained programmatic propagation control**, use [`SqlSessionTransactionTemplate`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/tx/SqlSessionTransactionTemplate.java).

### Core Components (`com.aspectran.mybatis.tx`)
*   **`SqlSessionTransactionTemplate`**: Extends `InstantActivitySupport` to manage isolated `InstantActivity` boundaries and `TransactionContext` state according to a `TransactionDefinition`. Optionally accepts a `MyBatisExceptionTranslator` so both execution errors and commit-time failures are translated consistently.
*   **`TransactionDefinition`**: Immutable configuration created via `defaults()`, `readOnly()`, `requiresNew()`, or `builder()`:
  * `propagation`: `TransactionPropagation` (`REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`)
  * `readOnly`: When `true`, pushes a read-only hint onto the active `Activity` to enforce write guards and route reads to replicas
  * `timeoutSeconds`: Transaction timeout in seconds
  * `executorType` / `isolationLevel`: Per-transaction overrides for MyBatis `ExecutorType` and `TransactionIsolationLevel`
  * `rollbackFor` / `noRollbackFor`: Custom rollback/commit exception rules (including checked exceptions)
*   **`TransactionStatus`**: Passed to callbacks to inspect `isNewTransaction()` / `isReadOnly()` and request rollback via `setRollbackOnly()` (which also marks enclosing `REQUIRED` transactions via `TransactionContext`).

### Example Usage
```java
@Component
public class OrderService {

    private final SqlSessionTransactionTemplate txTemplate;
    private final OrderMapper orderMapper;
    private final AuditLogMapper auditLogMapper;

    @Autowired
    public OrderService(SqlSessionTransactionTemplate txTemplate,
                        OrderMapper orderMapper,
                        AuditLogMapper auditLogMapper) {
        this.txTemplate = txTemplate;
        this.orderMapper = orderMapper;
        this.auditLogMapper = auditLogMapper;
    }

    public void placeOrder(Order order) {
        // 1. Independent transaction (REQUIRES_NEW):
        //    stays committed even if order creation fails
        txTemplate.executeWithoutResult(TransactionDefinition.requiresNew(), status -> {
            auditLogMapper.insertAttempt(order.getOrderNo());
        });

        // 2. Custom definition with timeout, executor type, isolation level, and checked-exception rollback
        TransactionDefinition orderTxDef = TransactionDefinition.builder()
                .propagation(TransactionPropagation.REQUIRED)
                .timeoutSeconds(10)
                .executorType(ExecutorType.SIMPLE)
                .isolationLevel(TransactionIsolationLevel.READ_COMMITTED)
                .rollbackFor(BusinessCheckException.class)
                .build();

        txTemplate.execute(orderTxDef, status -> {
            orderMapper.insertOrder(order);
            return order.getId();
        });
    }
}
```

### Practical Pitfalls: `REQUIRED` vs `REQUIRES_NEW` & `BATCH`/`REUSE` Switching

Understanding the behavioral boundary between `REQUIRED` and `REQUIRES_NEW` prevents subtle bugs involving rollback scope, `ExecutorType` overrides, and connection pool exhaustion:

*   **`REQUIRED` (Default) — Joining Active Transactions and Session Constraints**:
    *   If no transaction is currently active on the `Activity`, `REQUIRED` opens a fresh `InstantActivity` and starts a new transaction.
    *   If an outer `SqlSessionAdvice` is **already active** (for example, an enclosing web request `Activity` or outer `REQUIRED` block), `REQUIRED` joins the existing transaction without opening a new session. Marking `status.setRollbackOnly()` or throwing an exception marks the entire enclosing transaction for rollback (`TransactionContext.markRollbackOnly`).
    *   **Important (`ExecutorType` / `IsolationLevel` Constraint)**: When joining an already-open `SIMPLE` `SqlSession`, specifying `executorType(ExecutorType.BATCH)` or a different `isolationLevel(...)` on the inner `REQUIRED` definition **cannot** alter the MyBatis `Executor` or JDBC `Connection` isolation level of the session that is already open.
*   **`REQUIRES_NEW` — Isolated Session Boundary for Audit Logs and Executor Switching**:
    *   Always starts an independent `InstantActivity` with its own `SqlSessionAdvice` and physical JDBC connection, committing or rolling back independently of any outer transaction.
    *   Use `REQUIRES_NEW` whenever **audit/failure records must persist regardless of outer rollback**, or when **a specific bulk block inside an active `SIMPLE` request must execute with `ExecutorType.BATCH` (or specialized `REUSE`) or a different isolation level**.
    *   **Operational Caveat (Connection Pool & Read Isolation)**: While a `REQUIRES_NEW` block is running inside an active outer transaction, **two physical connections are held concurrently** for the same thread. Keep `maximumPoolSize` large enough to avoid connection pool starvation under high concurrency, or invoke `REQUIRES_NEW` outside the outer transaction when possible. Note also that uncommitted changes made by the outer transaction are not visible inside `REQUIRES_NEW`.

```java
// Most applications only need a single SimpleSqlSession bean by default and can
// switch to REQUIRES_NEW + BATCH inside specific blocks when bulk writes are needed.
TransactionDefinition batchDef = TransactionDefinition.builder()
        .propagation(TransactionPropagation.REQUIRES_NEW)
        .executorType(ExecutorType.BATCH)
        .timeoutSeconds(30)
        .build();

txTemplate.executeWithoutResult(batchDef, status -> {
    batchExecutor.executeBatch(simpleSqlSession, items, (session, item) ->
            memberMapper.insertMember(item)
    );
});
```

> 💡 **Tip**\
> Relying on a single `SimpleSqlSession` bean by default and switching to `REQUIRES_NEW` + `ExecutorType.BATCH` (paired with `MyBatisBatchExecutor` for chunked flushes) or `ExecutorType.REUSE` on demand eliminates the need to declare separate `BatchSqlSession` and `ReuseSqlSession` beans across most applications.

## 9. N-DataSource & Multi-Tenancy Routing (`MultiDataSourceSqlSessionAgent`)

For database-per-tenant multi-tenancy, sharding, or domain-based database separation beyond primary-replica pairs, use [`MultiDataSourceSqlSessionAgent`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/MultiDataSourceSqlSessionAgent.java).

### Routing Key Resolution Order
The default strategy (`AbstractSqlSessionProvider::resolveDefaultRoutingKey`) resolves the target key in the following order (customizable via `setRoutingKeyResolver(RoutingKeyResolver)`):
1. `@Hint(type = "transactional", value = "target: <key>")` or `tenant: <key>`
2. `@Hint(type = "routing", value = "key: <key>")`
3. [`TenantContext`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/TenantContext.java)`#getCurrentTenant()` (thread-bound tenant ID)

### XML Configuration & Usage
```xml
<bean id="multiTenantSqlSession" class="com.aspectran.mybatis.routing.MultiDataSourceSqlSessionAgent">
    <argument>multiTenantTxAspect</argument>
    <property name="targetBeanId">multiTenantSqlSession</property>
    <property name="sqlSessionFactoryBeanId">defaultSqlSessionFactory</property>
    <property name="targetSqlSessionFactoryBeanIds" type="map">
        <entry name="tenantA">tenantASqlSessionFactory</entry>
        <entry name="tenantB">tenantBSqlSessionFactory</entry>
    </property>
    <!-- Set to false to throw IllegalStateException for unmapped or null routing keys -->
    <property name="lenientFallback" valueType="boolean">true</property>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
</bean>
```
```java
// Bind TenantContext in a service filter or request boundary (automatically restores previous tenant)
List<Member> members = TenantContext.executeWithTenant("tenantA", () ->
        memberService.findAllMembers()
);
```

## 10. Data Access Exception Translation and MyBatis Auditing

### Vendor-Neutral Exception Translation (`com.aspectran.mybatis.exception`)
To decouple business services from MyBatis `PersistenceException` and driver-specific `SQLException` details, `aspectran-with-mybatis` provides a unified unchecked exception hierarchy:
*   **Hierarchy**: Rooted at [`MyBatisDataAccessException`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/exception/MyBatisDataAccessException.java), with concrete subclasses `MyBatisDataIntegrityViolationException` (SQLState `23*` / constraint violations), `MyBatisOptimisticLockingException`, `MyBatisPessimisticLockingException` (SQLState `40*` / deadlocks), `MyBatisQueryTimeoutException`, `MyBatisTooManyResultsException`, and `MyBatisSystemException`.
*   **[`DefaultMyBatisExceptionTranslator`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/exception/DefaultMyBatisExceptionTranslator.java)**: Integrates directly with `SqlSessionTransactionTemplate.setExceptionTranslator(...)` (translating both execution and commit-time failures) or can be invoked directly via `DefaultMyBatisExceptionTranslator.INSTANCE.execute(...)`.

### MyBatis Auditing (`com.aspectran.mybatis.auditing`)
[`AuditingInterceptor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/auditing/AuditingInterceptor.java) intercepts MyBatis `Executor.update` (`INSERT` and `UPDATE`) statements and populates auditing fields automatically:
*   **Annotations**: `@CreatedDate`, `@LastModifiedDate`, `@CreatedBy`, and `@LastModifiedBy` (supporting `Instant`, `LocalDateTime`, `LocalDate`, `OffsetDateTime`, `ZonedDateTime`, `java.util.Date`, `Long`, etc.).
*   **Parameter Support**: Handles single POJOs, `Collection`s, arrays, and MyBatis `@Param` parameter maps (deduplicating alias entries such as `param1`).
*   **Auto-Configuration**: When `AuditorAware<?>` or `DateTimeProvider` (or `AuditingHandler`) beans are present in the context, `SqlSessionFactoryBean` (`autoConfigureAuditing = true`) registers `AuditingInterceptor` automatically.

```java
public class AuditedDocument {
    private Long id;
    private String title;
    @CreatedDate
    private LocalDateTime createdAt;
    @LastModifiedDate
    private LocalDateTime updatedAt;
    @CreatedBy
    private String createdBy;
    @LastModifiedBy
    private String updatedBy;
    // getters & setters ...
}
```

## 11. Enterprise Data Access Utilities (Pagination, Safe Sorting, Batching, Streaming)

### Pagination and SQL-Injection-Safe Sorting (`com.aspectran.mybatis.pagination`)
*   **Core Types**: `Sort`, `Pageable`, `PageRequest`, `Slice`, and `Page`. Calling `PageRequest.of(page, size, sort)` with `MyBatisPageSupport.fetchPage(pageable, contentFetcher, totalSupplier)` automatically omits the `COUNT(*)` query when the total count can be inferred from a partial first or last page. For infinite-scroll UIs, `Slice` with `sliceLimit` (`pageSize + 1`) avoids count queries altogether.
*   **SQL Injection Protection (`MyBatisSortSupport`)**: Passing raw user input into `${orderByClause}` in dynamic MyBatis SQL introduces SQL injection risks. `MyBatisSortSupport.toOrderByClause(sort, allowedColumns)` and `columnMappings` validate every requested sort property against an explicit allowlist or column mapping and a strict identifier regex (`^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$`) before producing a safe `ORDER BY` expression.
*   **`MyBatisPageSupport.applyPaginationParameters(params, pageable, allowedColumns)`**: Populates `offset`, `limit`, `sliceLimit`, `pageNumber`, `pageSize`, and validated `orderByClause` into a MyBatis parameter map in one call.

### Chunked Batching and Safe Cursor Streaming (`com.aspectran.mybatis.batch`)
*   **[`MyBatisBatchExecutor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/batch/MyBatisBatchExecutor.java)**: Prevents JDBC batch buffer bloat and 1st-level cache memory exhaustion during bulk writes by flushing statements every `batchSize` items (default `500`), aggregating affected row counts, and optionally invoking `clearCache()` (`clearCacheOnFlush = true`). Supports both active `SqlSession` operations (`insert`, `update`, `delete`, `executeBatch`) and standalone `executeInNewBatchTransaction(...)`.
*   **[`MyBatisStreamSupport`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/batch/MyBatisStreamSupport.java)**: Ensures deterministic `try-with-resources` closure of MyBatis `Cursor<T>` and `Stream<T>` instances via `consumeCursor`, `mapCursor`, `consumeStream`, and `mapStream`.

## 12. SQL Query Monitoring and Health Checks (`com.aspectran.mybatis.metrics`)

### Thread-Scoped SQL Monitoring & N+1 / Slow-Query Detection
*   **[`MyBatisQueryMonitorInterceptor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisQueryMonitorInterceptor.java)**: Registered automatically by `SqlSessionFactoryBean` when `queryMonitorEnabled = true` or `slowQueryThresholdMillis > 0`, adding minimal overhead when inactive.
*   **[`MyBatisQueryMonitor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisQueryMonitor.java) & [`MyBatisQueryStatistics`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisQueryStatistics.java)**: Captures `SELECT`/`INSERT`/`UPDATE`/`DELETE` counts, total elapsed time (ms), slow query counts, and optional SQL strings / statement IDs inside a closable `Scope`. Provides test assertions (`assertSelectCountAtMost`, `assertTotalCountAtMost`, `assertNoSlowQueries`) to catch N+1 query regressions early.

```java
try (MyBatisQueryMonitor.Scope scope = MyBatisQueryMonitor.start(10, true, 100L)) {
    List<OrderSummary> result = orderService.findRecentSummaries();
    MyBatisQueryStatistics stats = scope.getStatistics();
    stats.assertSelectCountAtMost(2);
    stats.assertNoSlowQueries();
}
```

### DataSource / `SqlSessionFactory` Health Checks
[`MyBatisHealthCheck`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisHealthCheck.java) validates connectivity and collects configuration metrics into a [`MyBatisHealthStatus`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisHealthStatus.java) snapshot:
*   `check(sqlSessionFactory)` / `check(sqlSessionFactory, validationQuery)`: Checks `DataSource.isClosed()`, runs the validation query (`SELECT 1` by default), measures `latencyMillis`, and reports configuration details (`environmentId`, `databaseId`, `defaultExecutorType`, `cacheEnabled`, `mappedStatementCount`, `mapperCount`, `interceptorCount`).
*   `checkAll(activityContext)`: Checks all `SqlSessionFactory` beans registered in the `ActivityContext`.

## 13. Comparison with Spring (`mybatis-spring` / `mybatis-spring-boot-starter`)

When evaluating Aspectran's MyBatis integration against the Spring ecosystem, understanding how capabilities map 1:1—and where design philosophies diverge—helps teams choose the right stack. Rather than replicating Spring Boot's heavyweight auto-configuration ecosystem, `aspectran-with-mybatis` focuses on **delivering essential enterprise persistence features with minimal dependencies and a transparent execution lifecycle**.

### 1:1 Core Capability Mapping

| Area | Spring (`mybatis-spring` + Spring Tx) | Aspectran (`aspectran-with-mybatis`) | Notes |
| :--- | :--- | :--- | :--- |
| **Declarative Transactions** | Method proxy (`@Transactional`) + `SqlSessionHolder` synchronization | `Activity`-scoped AOP (`SqlSessionAdvice`) + `@Hint(type = "transactional", ...)` | Shares a `SqlSession` across an `Activity` while delaying connection acquisition until the first SQL statement (Lazy Opening) |
| **Propagation & Boundary Control** | `@Transactional(propagation = ...)`, `TransactionTemplate` | `SqlSessionTransactionTemplate` + `TransactionDefinition` + `TransactionPropagation` (6 modes) | Supports `REQUIRES_NEW`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`, per-block `executorType`/`isolationLevel` overrides, `rollbackFor`/`noRollbackFor`, `timeoutSeconds` |
| **Bootstrap & Mapper Scanning** | `SqlSessionFactoryBean`, `@MapperScan` / `MapperFactoryBean`, `mybatis-spring-boot-starter` | `SqlSessionFactoryBean`, `MapperScanner`, `MapperFactoryBean`, `@Mapper` | Built-in wildcard `mapperLocations`, `mapperPackages`, `typeAliasesPackage`, `typeHandlersPackage`, `plugins`, plus `Auditing`/`QueryMonitor` auto-wiring |
| **Read-Write Splitting & Failover** | Manual `AbstractRoutingDataSource` + `LazyConnectionDataSourceProxy` wiring | `RoutingSqlSessionAgent` pattern routing + **Read-before-Write promotion** + replica pooling (round-robin) + failover/primary fallback | Built-in HA read scaling without custom `DataSource` wrapper chains |
| **Multi-DataSource & Multi-Tenancy** | Custom `TenantContext` + `AbstractRoutingDataSource` | `MultiDataSourceSqlSessionAgent` + `TenantContext` + declarative `@Hint` key precedence | Clean N-database tenant routing and `lenientFallback` validation configurable via XML, Java, or hints |
| **Mixing `ExecutorType`s** | Requires separate `SqlSessionTemplate` instances and careful coordination when mixing `SIMPLE` and `BATCH` | `Simple`/`Batch`/`Reuse` agents + `MultiExecutorSqlMapperProvider` + `SqlMapperAccess` (`mapper()`, `batchMapper()`, `reuseMapper()`) | Combines single-row and batch execution cleanly inside a single DAO contract |
| **Pagination & Safe Sorting** | External Spring Data (`Page`/`Pageable`/`Sort`) or MyBatis PageHelper plugin | Built-in `Page`/`Slice`/`Pageable`/`Sort`, `MyBatisPageSupport` (count-skipping optimization), `MyBatisSortSupport` | Allowlist and column-mapping validation prevent SQL injection in `${orderByClause}` |
| **MyBatis Auditing** | Spring Data JDBC or custom MyBatis `Interceptor` | `AuditingInterceptor`, `AuditingHandler`, `@CreatedDate`/`@LastModifiedDate`/`@CreatedBy`/`@LastModifiedBy`, `AuditorAware`, `DateTimeProvider` | Populates POJOs, collections, arrays, and MyBatis `@Param` maps (deduplicating alias entries) |
| **Exception Translation** | `@Repository` AOP + `MyBatisExceptionTranslator` → Spring `DataAccessException` | `DefaultMyBatisExceptionTranslator` → `MyBatisDataAccessException` hierarchy | Also translates delayed commit-time constraint and rollback exceptions in `SqlSessionTransactionTemplate` |
| **Bulk Batching & Streaming** | Manual batch `SqlSession` control or Spring Batch `MyBatisBatchItemWriter` / `MyBatisCursorItemReader` | `MyBatisBatchExecutor` (chunk flush + `clearCache`), `MyBatisStreamSupport` (safe `Cursor`/`Stream` consumption) | Prevents OOM and leaked `ResultSet` handles without an external batch framework |
| **Observability & Health Checks** | Spring Boot Actuator + Micrometer + external SQL loggers (e.g., p6spy) | `MyBatisQueryMonitor` (`MyBatisQueryStatistics`), `MyBatisQueryMonitorInterceptor`, `MyBatisHealthCheck` (`MyBatisHealthStatus`) | Built-in per-test/per-request N+1 `SELECT` assertions, slow-query tracking, and bulk `SqlSessionFactory` health checks |

### Design Philosophy and Aspectran Strengths

1.  **Transparent `Activity` Lifecycle Without Self-Invocation Traps**: In Spring, internal method calls (`this.innerMethod()`) bypass `@Transactional` proxies, and mixing `SIMPLE` and `BATCH` templates inside one transaction requires careful coordination. Aspectran anchors session management to the `Activity`-scoped `SqlSessionAdvice` by default and uses explicit `SqlSessionTransactionTemplate` blocks whenever an isolated boundary (such as `REQUIRES_NEW`) is needed.
2.  **Unified Multi-Executor DAOs via `SqlMapperAccess`**: Pairing `MultiExecutorSqlMapperProvider` with `SqlMapperAccess` lets a single DAO call `mapper()` for regular queries, `batchMapper()` for bulk inserts, and `reuseMapper()` for repeated statements side by side.
3.  **Built-In HA Routing and SQL-Injection-Safe Pagination**: `RoutingSqlSessionAgent` handles read-before-write promotion, round-robin replica load balancing, pool closure detection (`isClosed()`), and primary fallback natively, while `MyBatisSortSupport` protects dynamic `ORDER BY` clauses without third-party plugins.
4.  **Lightweight Bootstrap & Minimal Footprint**: Relying solely on `aspectran-core` and `mybatis`, applications start fast with low memory overhead while keeping mapper scanning, auditing, query monitoring, and health diagnostics out of the box.

### Unsupported Capabilities or Manual Integration Points Compared to Spring

Depending on project needs, the following areas differ from the Spring ecosystem or require custom wiring at the application level:

*   **Annotation-Driven Propagation Attributes**: Aspectran does not declare per-method propagation/rollback metadata like `@Transactional(propagation = Propagation.REQUIRES_NEW, rollbackFor = ...)` via annotations; instead, use programmatic `SqlSessionTransactionTemplate` blocks with `TransactionDefinition`.
*   **JTA / XA 2PC Distributed Transactions**: `aspectran-with-mybatis` optimizes single-database and dynamically routed `JdbcTransactionFactory` resource-local transactions and does not bundle an Atomikos/Narayana-style 2-phase commit (2PC) global transaction coordinator (container-managed JTA requires configuring `ManagedTransactionFactory` separately).
*   **External Spring Ecosystem Auto-Bindings**: Auto-configuration properties in `application.yml`, Spring Batch Job/Step metadata orchestration, automatic `SecurityContextHolder` integration for `AuditorAware`, and Micrometer/OpenTelemetry auto-registries are not built in. Register an application-specific `AuditorAware` bean or expose `MyBatisHealthCheck` and `MyBatisQueryMonitor` metrics through your operational endpoints directly.

> 📌 **Summary**\
> Teams deeply invested in Spring Boot starters, Spring Batch, and Spring Security auto-configuration will find the Spring stack natural. Conversely, teams seeking **low runtime overhead, deterministic `Activity`-based session lifecycles**, and built-in **read-write failover, multi-tenancy, unified multi-executor DAOs, injection-safe sorting, and N+1/slow-query monitoring** without heavy external dependencies will find `aspectran-with-mybatis` well-suited for enterprise workloads.

## 14. Dependencies

### Core Integration Module
`aspectran-with-mybatis` brings in `mybatis` as a transitive dependency, so you do not need to declare `mybatis` separately unless overriding its version.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-mybatis</artifactId>
    <version>9.9.0-SNAPSHOT</version>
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
