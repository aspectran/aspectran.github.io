---
title: MyBatis Transaction Management in Aspectran
subheadline: Core Guides
mermaid: true
---

Aspectran integrates **MyBatis** to map SQL queries to Java objects and **automatically manages the full transaction lifecycle** across each request execution unit (`Activity`) or service method boundary (`@Transactional` / `TransactionScope`). For typical application development, you do not need to write boilerplate code to manually call `openSession()`, `commit()`, `rollback()`, or `close()`; you can **focus solely on business logic and SQL**.

Beyond simple single-database CRUD, `aspectran-with-mybatis` also provides a consistent, built-in architecture for enterprise requirements:
*   Declarative Activity-scoped AOP transactions (`DefaultSqlSessionAgent`, `SqlSessionAdvice`), declarative service/method-level `@Transactional` (`MyBatisTransactionalInterceptor`), lightweight `TransactionScope`-backed programmatic propagation control (`SqlSessionTransactionTemplate`), and convenient `rollbackOnly` APIs
*   Read-Write splitting, multi-replica pooling, and automatic failover (`RoutingSqlSessionAgent`)
*   Multi-datasource and multi-tenancy routing (`MultiDataSourceSqlSessionAgent`)
*   `SqlSessionFactoryBean` unified bootstrapping and mapper scanning (`MapperScanner`, `MapperFactoryBean`)
*   MyBatis Auditing, vendor-neutral exception translation, SQL-injection-safe sorting and pagination, chunked batching, cursor streaming, SQL observability, and health checks

> 📌 **Reading Roadmap (By Experience Level & Needs)**
> *   **Getting Started / Standard Web Apps (`Sections 1 – 3`)**: Core mechanics, 5-minute Quick Start (dependencies + minimal configuration + CRUD example), and DAO/Mapper implementation. **Most single-database applications can get started after reading only Sections 1–3.**
> *   **Fine-Grained Transaction Control (`Sections 4 – 6`)**: Auto-registered vs. explicit aspect definitions (`SqlSessionAdvice`), role separation between `@Transactional` and `@Hint`, lightweight `TransactionScope`-backed `SqlSessionTransactionTemplate` (`REQUIRED` / `REQUIRES_NEW` propagation), and `rollbackOnly` convenience APIs.
> *   **Enterprise Scaling (`Sections 7 – 8`)**: Multiple `SqlSessionFactory` instances, Read-Write splitting and replica pooling, multi-tenancy, and `ExecutorType` (`SIMPLE`/`BATCH`/`REUSE`) mixing strategies.
> *   **Productivity Utilities & Comparison (`Sections 9 – 12`)**: Exception translation, Auditing, pagination, sorting, batching, cursor streaming, query monitoring, health checks, and comparison with `mybatis-spring`.

## 1. MyBatis Core Concepts and Aspectran Transaction Mechanics

### Overview of MyBatis
MyBatis is a **SQL Mapper** framework that decouples SQL queries from Java code so they can be managed cleanly in XML files or annotations. It gives you complete control over complex SQL statements while drastically reducing repetitive JDBC boilerplate.

### Roles of SqlSessionFactory and SqlSession
*   **`SqlSessionFactory`**: Literally a factory that creates `SqlSession` instances. It is built once at application startup using your database connection details (`DataSource`) and MyBatis configuration.
*   **`SqlSession`**: A single connection session used to execute SQL statements against the database. It represents a unit of work/transaction and must always be closed (`close()`) once completed to prevent connection leaks.

**Aspectran's Role**: Aspectran automates when to open and close a `SqlSession` from `SqlSessionFactory` and when to `commit()` or `rollback()` via AOP.

### How It Works at a Glance (`SqlSessionAgent` and `SqlSessionAdvice`)
If you are familiar with `@Transactional` and `SqlSessionTemplate` in Spring, it helps to think of **`SqlSessionAgent` as the AOP proxy entry point** and **`SqlSessionAdvice` as the transaction manager**.

```mermaid
flowchart LR
    A["Web Request / Translet (Activity)"] --> B["Service"]
    B --> C["DAO / Mapper"]
    C --> D["SqlSessionAgent (@Advisable proxy)"]
    D -->|AOP interception| E["SqlSessionAdvice (open · commit · rollback · close)"]
    E -->|Creates on demand| F["SqlSessionFactory / DataSource"]
```

1.  When application code invokes a DAO or Mapper method, it internally calls a method on the **`SqlSessionAgent`** bean (for example, `DefaultSqlSessionAgent`).
2.  Because SQL execution methods on `SqlSessionAgent` are annotated with `@Advisable`, Aspectran's AOP proxy intercepts the call and runs **`SqlSessionAdvice`**.
3.  `SqlSessionAdvice` opens a single `SqlSession` within the current request execution unit (`Activity`), reuses it across subsequent calls, commits on normal completion or rolls back on exception, and safely closes the session.

### Transaction Lifecycle and Activity Boundaries
Aspectran's MyBatis transaction management is integrated into the lifecycle of an **`Activity`** (`CoreActivity`, `InstantActivity`, etc.). When an AOP proxy intercepts an `@Advisable` method call, it performs the following steps:
1.  **Initialization (Before)**: `SqlSessionAdvice` initializes the transaction context for the current `Activity`. By default, it uses a **Lazy Opening** strategy, deferring physical database connection acquisition until the first SQL statement actually runs. (Requests that finish without querying the database never waste a connection.)
2.  **Business Logic Execution (Logic)**: When the first SQL operation is requested via a Mapper or `SqlSession`, the `SqlSession` is opened and the physical transaction begins.
3.  **Successful Completion (After)**: If the logic succeeds without throwing an exception, `commit()` is invoked to persist the changes.
4.  **Exception Handling (Exception)**: If an exception occurs, `rollback()` is immediately invoked to preserve data consistency.
5.  **Resource Cleanup (Finally)**: Regardless of success or failure, the `SqlSession` is reliably closed and its underlying connection is returned to the pool.

*   **Joinpoint Target Type (`JoinpointTargetType`) and Activity AOP Caveats**: Both `SqlSessionAdviceRegister` and `@Joinpoint` default to `JoinpointTargetType.ACTIVITY`. Multiple mapper/DAO calls made within the same `Activity` (an HTTP request or an `InstantActivity`) share the same `SqlSession` and transaction, which is committed/rolled back and closed together when the `Activity` ends. Conversely, setting `JoinpointTargetType.METHOD` narrows the transaction boundary to each individual `@Advisable` method invocation. Because `Activity`-scoped AOP commits when the `Translet` finishes without an uncaught exception (`@After`), **if a controller catches a service exception in a `try-catch` block to forward or render an error view, isolate the service boundary using `@Transactional` or `SqlSessionTransactionTemplate`**.
*   **Async / Proxy Context Restriction**: `DefaultSqlSessionAgent` and `RoutingSqlSessionAgent` reject direct invocations under `Activity.Mode.PROXY` (non-transactional proxy activities) by throwing `IllegalStateException`. To use MyBatis from background threads or startup hooks, wrap execution in `@Transactional`, `SqlSessionTransactionTemplate`, or an `InstantActivity`.

### Intelligent Session Reuse and `@Hint` Overview
*   **Consistency First**: If a write session has already been opened in the current `Activity`, subsequent read operations (`select*`) automatically reuse that write session to guarantee read-your-own-writes consistency.
*   **`@Hint` Write-Protection Guard**: Annotating a service method with `@Hint(type = "transactional", value = "readOnly: true")` instructs `AbstractSqlSessionAgent` to inspect the active `Activity` hints at runtime, detect any write attempt (`insert`, `update`, `delete`), and immediately throw `IllegalStateException`. *(Note: `@Hint` acts as a write-blocking guard rather than directly routing sessions by itself; routing is handled by `RoutingSqlSessionAgent` naming rules and hint priority. See Section 5 for full examples.)*

## 2. 5-Minute Quick Start: Dependencies and Minimal Setup

Here is the fastest way to set up MyBatis and automatic transaction management for a single database. Without writing any custom `SqlSessionAdvice` or `<aspect>` rules, you can get up and running in four steps: **Add dependencies → Configure `DataSource` & `SqlSessionFactoryBean` → Register `DefaultSqlSessionAgent` → Wire Mapper/DAO/Service**.

### Dependencies

#### Core Integration Module
`aspectran-with-mybatis` pulls in `mybatis` as a transitive dependency, so you do not need to declare `mybatis` separately unless you want to override its version.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-mybatis</artifactId>
    <version>9.10.0</version>
</dependency>
```

#### MyBatis and JDBC Libraries (When Pinning Versions or Adding a Connection Pool)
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

### Step 1: Configure `DataSource` and `SqlSessionFactoryBean`
Define your `SqlSessionFactory` bean using [`SqlSessionFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/SqlSessionFactoryBean.java). Here is a standard single-database configuration:

```xml
<!-- 1. Connection Pool (DataSource) -->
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

<!-- 2. MyBatis SqlSessionFactory -->
<bean id="sqlSessionFactory" class="com.aspectran.mybatis.SqlSessionFactoryBean">
    <property name="dataSource">#{dataSource}</property>
    <property name="environmentId">prod</property>
    <property name="mapperLocations" type="array">
        <value>classpath:com/example/mapper/**/*.xml</value>
    </property>
    <property name="typeAliasesPackage" type="array">
        <value>com.example.domain</value>
    </property>
    <!-- Optional: enable SQL execution monitoring and slow-query threshold (ms) -->
    <property name="queryMonitorEnabled" valueType="boolean">true</property>
    <property name="slowQueryThresholdMillis" valueType="long">500</property>
</bean>
```

#### `SqlSessionFactoryBean` Detailed Configuration Options
In addition to `configLocation` (path to a MyBatis XML config file) or `environment` (`ID`, `JdbcTransactionFactory`, `DataSource`), you can declare all enterprise bootstrap properties in XML or Java:
*   **Core Connection Settings**: `dataSource`, `transactionFactory` (defaults to `JdbcTransactionFactory` when omitted), `environmentId`, `databaseIdProvider`, `variables` (or `configurationProperties`)
*   **Mapper & Resource Auto-Discovery**: `mapperLocations` (supports Ant/wildcard patterns such as `classpath:mapper/**/*.xml`), `mapperPackages` (automatic registration of mapper interfaces in packages), `mapperAnnotation` (when omitted, registers all interfaces under `mapperPackages`)
*   **Aliases, Type Handlers, and Plugins**: `typeAliasesPackage`, `typeAliasesSuperType`, `typeHandlersPackage`, `typeHandlers`, `plugins`
*   **Enterprise Auto-Configuration**: `autoConfigureAuditing` (default `true`; auto-detects `AuditingHandler`/`AuditorAware`/`DateTimeProvider` from the bean registry and registers `AuditingInterceptor`), `queryMonitorEnabled` and `slowQueryThresholdMillis` (auto-registers `MyBatisQueryMonitorInterceptor`)
*   **Programmatic Customization Hook**: Subclasses can override `configure(Configuration)` to customize the MyBatis `Configuration` immediately before the `SqlSessionFactory` is built.

> 💡 **Note**\
> Legacy injection via `configLocation` and `environment` remains fully supported. When combining `configLocation` with `mapperLocations` and `dataSource`, `SqlSessionFactoryBean` parses the XML config first and then merges the additional mappers and environment settings.

### Step 2: Register a Single-DB `DefaultSqlSessionAgent`
Register a `DefaultSqlSessionAgent` bean using either a Java class or XML. When you pass a transaction aspect ID (such as `"singleTxAspect"`) to its constructor, Aspectran **automatically registers** that transaction aspect during initialization if no explicit aspect with that ID exists.

**Option A: Define in Java (Recommended)**
```java
package com.example.db.tx;

import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.mybatis.DefaultSqlSessionAgent;
import org.apache.ibatis.session.TransactionIsolationLevel;

@Component
@Bean(id = "singleSqlSession", lazyDestroy = true)
public class SimpleSqlSession extends DefaultSqlSessionAgent {

    public SimpleSqlSession() {
        super("singleTxAspect");
        // Optional when only one SqlSessionFactory exists in the context (required for multi-DB setups)
        setSqlSessionFactoryBeanId("sqlSessionFactory");
        // Optional default transaction isolation level
        setIsolationLevel(TransactionIsolationLevel.READ_COMMITTED);
    }

}
```
> 💡 If your application context has only a single `SqlSessionFactory` bean and uses the default isolation level, `super("singleTxAspect");` alone in the constructor is sufficient.

**Option B: Define in XML**
```xml
<bean id="singleSqlSession" class="com.aspectran.mybatis.DefaultSqlSessionAgent">
    <argument>singleTxAspect</argument>
    <property name="targetBeanId">singleSqlSession</property>
    <property name="sqlSessionFactoryBeanId">sqlSessionFactory</property>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
</bean>
```

### Step 3: Connect Mapper, DAO, and Service to Run Queries
Create your mapper interface, a DAO extending `SqlMapperAccess` (or use `MapperScanner`/`MapperFactoryBean`), and a service that calls it.

```java
// 1. MyBatis mapper interface (backed by XML in the same package or @Select/@Insert annotations)
package com.example.mapper;

import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface MemberMapper {
    Member selectMember(Long id);
    int insertMember(Member member);
}
```
```java
// 2. DAO implementation (injecting a single SqlSession directly requires no separate SqlMapperProvider bean)
package com.example.dao;

import com.aspectran.core.component.bean.annotation.Autowired;
import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.mybatis.SqlMapperAccess;
import com.example.mapper.MemberMapper;
import org.apache.ibatis.session.SqlSession;

@Component
@Bean("memberDao")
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
```
```java
// 3. Call from Service / Translet: automatic commit/rollback per Activity without transaction boilerplate
@Component
public class MemberService {

    private final MemberMapper memberDao;

    @Autowired
    public MemberService(SimpleMemberDao memberDao) {
        this.memberDao = memberDao;
    }

    public Member registerAndFetch(Member newMember) {
        memberDao.insertMember(newMember); // Opens session lazily on first SQL execution
        return memberDao.selectMember(newMember.getId()); // Reuses the same session; auto-commits when Activity ends
    }
}
```

> 💡 **That's all you need for a standard setup!**\
> Whenever a web request (`Translet`) or an `InstantActivity` invokes `MemberService.registerAndFetch()`, `SqlSessionAdvice` attached to `singleSqlSession` automatically opens the transaction, commits on success or rolls back on exception, and closes the session.

## 3. DAO and Mapper Implementation Details

Aspectran provides the `SqlMapperAccess` base class for clean DAO implementations, as well as `MapperFactoryBean` and `MapperScanner` if you prefer exposing mapper proxies directly without writing DAO wrapper classes.

### Mapper Interface Definition and the Two `@Mapper` Annotations
```java
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface MemberMapper {
    Member selectMember(Long id);
    int insertMember(Member member);
}
```
Two different `@Mapper` annotations may appear in Aspectran MyBatis integrations, so choose the one matching your registration mechanism:
*   **`org.apache.ibatis.annotations.Mapper`** (MyBatis standard): Used with XML mappers (`mapperLocations`) or `SqlSessionFactoryBean.setMapperPackages(...)` (where `mapperAnnotation` defaults to `null`, registering all interfaces). If you want `MapperScanner` to filter by this annotation, set `annotationClass` to `org.apache.ibatis.annotations.Mapper`.
*   **`com.aspectran.mybatis.mapper.Mapper`** (Aspectran marker annotation): The default filter annotation (`annotationClass`) for `MapperScanner`. It can be applied not only to interfaces, but also to methods, fields, and parameters, and can be used with `SqlSessionFactoryBean.setMapperAnnotation(...)`.

### DAO Implementation Using `SqlMapperAccess`
Extending `SqlMapperAccess` gives you immediate access to `mapper()`, `batchMapper()`, and `reuseMapper()` (as well as `session()`, `batchSession()`, and `reuseSession()` for direct `SqlSession` access). The mapper interface type is automatically inferred from the generic parameter (`SqlMapperAccess<MemberMapper>`). When complex inheritance prevents automatic resolution, specify it explicitly via `super(provider, MemberMapper.class)` or `super(sqlSession, MemberMapper.class)`.

*   **Direct Single `SqlSession` Injection (Recommended for Simple Apps)**: Pass any `SqlSession` bean (`DefaultSqlSessionAgent`, `RoutingSqlSessionAgent`, `MultiDataSourceSqlSessionAgent`) directly via `super(sqlSession)` without needing a separate `SqlMapperProvider` bean. *(Calling `batchMapper()` or `reuseMapper()` throws `UnsupportedOperationException`; when an occasional batch block is needed, switch to `REQUIRES_NEW` + `ExecutorType.BATCH` using `SqlSessionTransactionTemplate` as shown in Section 6.)*
*   **Multi-`ExecutorType` Injection (Using `SqlMapperProvider`)**: To mix `SIMPLE`, `BATCH`, and `REUSE` execution modes inside a single DAO, inject `MultiExecutorSqlMapperProvider` or a custom `SqlMapperProvider` via `super(provider)` (see Section 8).

```java
// 1. Direct single SqlSession injection (no SqlMapperProvider bean required)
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

// 2. Multi-ExecutorType injection via SqlMapperProvider
@Component
@Bean("memberDao")
public class MemberDao extends SqlMapperAccess<MemberMapper> implements MemberMapper {

    @Autowired
    public MemberDao(SqlMapperProvider provider) {
        super(provider);
    }

    @Override
    public Member selectMember(Long id) {
        // Standard query (SIMPLE mode)
        return mapper().selectMember(id);
    }

    public void insertLargeVolume(List<Member> members) {
        // Use BATCH mode mapper for bulk inserts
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

### Nested DAO Pattern
Instead of creating a separate top-level `MemberDao.java` file for every MyBatis mapper, you can **declare `@Component class Dao extends SqlMapperAccess<...>` as a nested class inside the mapper interface itself**. (In Java, a class declared inside an interface is implicitly `public static`.)

This keeps the **mapper contract (interface) and its execution implementation (DAO) together in a single cohesive file**, cutting file clutter in half. Aspectran's reference applications such as [`CategoryMapper`](https://github.com/aspectran/jpetstore/blob/master/src/main/java/app/jpetstore/common/db/mapper/CategoryMapper.java) use this pattern as a standard convention.

```java
// 1. Declare the nested Dao class directly inside the mapper interface
package com.example.mapper;

import com.aspectran.core.component.bean.annotation.Autowired;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.mybatis.SqlMapperAccess;
import com.example.domain.Member;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.session.SqlSession;

@Mapper
public interface MemberMapper {

    Member selectMember(Long id);

    int insertMember(Member member);

    @Component
    class Dao extends SqlMapperAccess<MemberMapper> implements MemberMapper {

        // Inject SqlSession for single-executor apps, or SqlMapperProvider for multi-executor apps
        @Autowired
        public Dao(SqlSession sqlSession) {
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

}
```
```java
// 2. Inject MemberMapper.Dao (or MemberMapper) into your Service
package com.example.service;

import com.aspectran.core.component.bean.annotation.Autowired;
import com.aspectran.core.component.bean.annotation.Component;
import com.example.domain.Member;
import com.example.mapper.MemberMapper;

@Component
public class MemberService {

    private final MemberMapper.Dao memberDao;

    @Autowired
    public MemberService(MemberMapper.Dao memberDao) {
        this.memberDao = memberDao;
    }

    public Member getMember(Long id) {
        return memberDao.selectMember(id);
    }

    public void register(Member member) {
        memberDao.insertMember(member);
    }

}
```

> 💡 **Note**\
> Injecting by interface type (`MemberMapper`) works equally well, but specifying **`MemberMapper.Dao` explicitly in service constructors clearly communicates that an Aspectran DAO bean—not a raw MyBatis proxy—is being injected.**

### Declarative Mapper Proxy Registration via `MapperScanner` and `MapperFactoryBean`
If you prefer not to write `SqlMapperAccess` DAO classes at all, you can expose mapper interfaces directly as beans or scan packages into a central mapper registry:
*   **[`MapperFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/mapper/MapperFactoryBean.java)**: Creates a thread-safe dynamic proxy for a single mapper interface backed by an Aspectran `SqlSessionProvider` (`sqlSessionProvider` property) and exposes it as a bean so services can inject `@Autowired private MemberMapper memberMapper;` directly.
*   **[`MapperScanner`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/mapper/MapperScanner.java)**: Scans `basePackages` for mapper interfaces (filtered by `@com.aspectran.mybatis.mapper.Mapper` or a custom `annotationClass`, or all interfaces when `null`), registers them in MyBatis `Configuration`, and caches Aspectran-advised mapper proxies in an internal registry (`sqlSessionProvider` or `sqlSessionProviderBeanId`). Components can inject `MapperScanner` and retrieve any mapper via `mapperScanner.getMapper(MemberMapper.class)`.

```xml
<!-- Package-wide mapper scanner registry -->
<bean id="mapperScanner" class="com.aspectran.mybatis.mapper.MapperScanner">
    <property name="sqlSessionProviderBeanId">singleSqlSession</property>
    <property name="basePackages" type="array">
        <value>com.example.mapper</value>
    </property>
    <!-- Specify if using standard MyBatis @Mapper (defaults to com.aspectran.mybatis.mapper.Mapper) -->
    <!-- <property name="annotationClass">org.apache.ibatis.annotations.Mapper</property> -->
</bean>

<!-- Registering an individual mapper interface directly as a bean -->
<bean id="memberMapper" class="com.aspectran.mybatis.mapper.MapperFactoryBean">
    <argument>com.example.mapper.MemberMapper</argument>
    <property name="sqlSessionProvider">#{singleSqlSession}</property>
</bean>
```

## 4. Auto-Registration vs. Explicit Aspect Definition (`SqlSessionAdvice`)

Aspectran supports both **automatic aspect registration** (no custom aspect class needed) and **explicit aspect definition** in Java or XML for full control over `SqlSessionAdvice`.

### Automatic Aspect Registration (`DefaultSqlSessionAgent` Standalone)
When `DefaultSqlSessionAgent` initializes, if no aspect matching the configured `txAspectId` exists in the context yet, `SqlSessionAdviceRegister` automatically creates and registers a transaction aspect (`order = 0`, `JoinpointTargetType.ACTIVITY`) for that `txAspectId`. Simply subclassing `DefaultSqlSessionAgent` or declaring a `<bean>` in XML is enough.

```xml
<bean id="singleSqlSession" class="com.aspectran.mybatis.DefaultSqlSessionAgent">
    <argument>singleTxAspect</argument>
    <property name="targetBeanId">singleSqlSession</property>
    <property name="sqlSessionFactoryBeanId">sqlSessionFactory</property>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
</bean>
```

### Explicit Aspect Definition
When you need fine-grained control over transaction lifecycle hooks or custom pointcuts, subclass `SqlSessionAdvice` in Java or declare an `<aspect>` rule in XML.

> 💡 **Custom Aspect Compatibility with `@Transactional` and `SqlSessionTransactionTemplate`**\
> Even when you explicitly define a custom `<aspect>` or `@Aspect` class so that `txAspectId` already exists in `AspectRuleRegistry`, `AbstractSqlSessionProvider` invokes `SqlSessionAdviceRegister.registerTransactionSupport()` at initialization time to register the `TransactionContext` advice factory and `MyBatisTransactionalInterceptor`. In addition, any `SqlSessionAdvice` created by a custom Activity-level aspect is tracked via `TransactionContext.trackAdviceIfAbsent(...)` when resolved, ensuring `@Transactional`, `SqlSessionTransactionTemplate`, and `setRollbackOnly()` work seamlessly alongside custom aspects.

### Session Opening Strategies and Control Options
When defining an explicit aspect, you can choose between lazy and eager session opening. **Note that even when using lazy opening, a `@Before` method must be defined so that the transaction context (`AdviceBean` registration on the `Activity`) is activated.**

*   **Lazy Opening (Recommended)**: Omit `super.open()` inside the `@Before` method. This activates the transaction context while deferring physical database connection acquisition until the first SQL execution (`getSqlSession()`).
*   **Eager Opening**: Explicitly call **`super.open()`** inside the `@Before` method. Useful when fail-fast database connectivity verification is required before business logic starts.
*   **Key `SqlSessionAdvice` / `AbstractSqlSessionProvider` Options**:
    *   `isolationLevel` / `isolationLevelAsString`: Sets `NONE`, `READ_UNCOMMITTED`, `READ_COMMITTED`, `REPEATABLE_READ`, or `SERIALIZABLE`.
    *   `autoCommit`: Controls auto-commit after each SQL statement (always behaves as `false` when `readOnly = true`).
    *   `readOnly` and `readOnlyRollbackOnClose`: Applies JDBC `Connection.setReadOnly(true)` and forces `rollback(true)` when closing a read-only session, restoring `setReadOnly(false)` before returning the connection to the pool.
    *   `rollbackOnly` and `timeoutSeconds`: Marks the transaction for rollback via `SqlSessionAdvice.setRollbackOnly()`, or enforces MyBatis statement timeouts (`Statement.setQueryTimeout`) and elapsed transaction deadlines via `timeoutSeconds`.
    *   `commit(boolean force)` / `rollback(boolean force)`: Forces commit or rollback regardless of whether dirty writes were tracked.
    *   `close(boolean arbitrarily)`: Throws `IllegalStateException` if user code prematurely closes `SqlSession` directly, preventing accidental lazy reopening within the same context (even if `SqlSession.close()` fails during internal cleanup, `sqlSession` and `opened` flags are reliably cleared in `try-finally`).
    *   `autoParameters` (`AbstractSqlSessionAgent.setAutoParameters(true)`): Automatically passes the current `ActivityData` as the parameter when parameterless `SqlSession` methods (such as `selectOne("statement")`) are invoked.

### Defining the `SqlSession` Bean (Java)
First define a `SampleSqlSession` bean targeting `"sampleTxAspect"`.
If `"sampleTxAspect"` does not exist when `SampleSqlSession` initializes, it will be auto-registered. Even when defining an explicit aspect separately, `getConfiguration()` and `getMapper()` resolve the `SqlSessionFactory` from the agent, so specify `setSqlSessionFactoryBeanId(...)` in multi-factory environments.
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

### Defining an Explicit `@Aspect` Class (Java Annotations)
Because `SqlSessionAdvice` holds per-request `SqlSession` state in its instance fields, **you MUST declare `@Scope(ScopeType.PROTOTYPE)` on any custom `@Aspect` class extending `SqlSessionAdvice`** so each request receives an isolated advice instance. (Omitting `@Scope` defaults to `SINGLETON`, which would corrupt sessions across concurrent requests.)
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
        // Optional configuration such as isolation level
        setIsolationLevel(TransactionIsolationLevel.READ_COMMITTED);
    }

    @Before
    public void before() {
        // Required: activates the transaction context for the current Activity.
        // Option 1: Lazy opening (leave body empty)
        // Option 2: Eager opening (call super.open())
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

### Declarative Aspect Definition in XML
You can also separate the prototype-scoped advice bean and `<aspect>` rule into XML:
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

### Pointcut Pattern Examples
Aspectran pointcuts follow the `transletPattern@beanOrClassPattern^methodPattern` syntax using `+:` (include) and `-:` (exclude) prefixes:
*   **By Bean ID**: `+: **@sqlSession` (or `+: @sqlSession` to match the bean across all translets)
*   **By Class/Interface**: `+: **@class:com.example.db.*Dao`
*   **By Package and Method Name**: `+: **@class:com.example.service.**^get*|find*`

> ⚠️ **Important**\
> Aspectran bean-proxy AOP only intercepts methods annotated with **`@Advisable` (or `@Async`)**. `DefaultSqlSessionAgent` already annotates its SQL execution methods (`selectOne`, `insert`, etc.) with `@Advisable`, so it works out of the box. If you target a custom DAO or service class directly with a pointcut, make sure its intercepted methods carry `@Advisable`.

## 5. Declarative `@Transactional` vs. `@Hint` Role Separation

Aspectran provides both service/method-level **`@Transactional`** (`com.aspectran.mybatis.tx.Transactional`) and execution-intent hints via **`@Hint(type = "transactional", ...)`**. Although both expose similar-looking options, they serve fundamentally different roles depending on whether a **new transaction boundary is opened**.

### Service/Method-Level Declarative Transactions (`@Transactional`)
[`@Transactional`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/tx/Transactional.java) can be placed on service classes or individual methods to establish an **independent transaction boundary backed by a lightweight `TransactionScope`**. `SqlSessionAdviceRegister` (and `registerTransactionSupport()` for custom aspects) automatically registers `MyBatisTransactionalInterceptor` (`BeanMethodInterceptor`) on the `ActivityContext`, so no extra XML aspect configuration is needed.

*   **Isolation from Controller `try-catch`**: Commits when the method returns normally and rolls back immediately if an exception is thrown. Even if a controller catches the exception to forward or render an error form, partial writes inside the `@Transactional` method will never be committed.
*   **Works Without an Active `Activity`**: Uses a ThreadLocal `TransactionScope` without instantiating an `InstantActivity`, so it works cleanly in schedulers, batch jobs, and unit tests outside HTTP requests.
*   **Supported Attributes**:
    *   `propagation`: `TransactionPropagation` (`REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`)
    *   `readOnly`: Enables read-only guard and prioritizes replica routing (default `false`)
    *   `timeoutSeconds`: Transaction timeout in seconds (default `-1`)
    *   `executorType`: Overrides MyBatis `ExecutorType` (`SIMPLE`, `REUSE`, `BATCH`)
    *   `isolationLevel`: Overrides `TransactionIsolationLevel`
    *   `rollbackFor` / `noRollbackFor`: Custom rollback/commit exception rules including checked exceptions

```java
@Component
@Bean("accountService")
public class AccountService {

    private final AccountMapper.Dao accountDao;

    @Autowired
    public AccountService(AccountMapper.Dao accountDao) {
        this.accountDao = accountDao;
    }

    @Transactional
    public void insertAccount(Account account) {
        accountDao.insertAccount(account);
        accountDao.insertProfile(account);
        // If the second INSERT throws SQLIntegrityConstraintViolationException,
        // insertAccount() immediately rolls back even if the caller catches the exception.
    }

    @Transactional(readOnly = true, timeoutSeconds = 5)
    public Account getAccount(String userId) {
        return accountDao.getAccount(userId);
    }

    @Transactional(propagation = TransactionPropagation.REQUIRES_NEW, executorType = ExecutorType.BATCH)
    public void insertAuditBatch(List<AuditLog> logs) {
        // Independent BATCH transaction boundary separate from any outer transaction
        for (AuditLog log : logs) {
            accountDao.insertAuditLog(log);
        }
    }
}
```

> ⚠️ **Caution (Intra-Bean Self-Invocation)**\
> Because `@Transactional` operates through Aspectran's bean proxy (`BeanMethodInterceptor`), calling `this.otherMethod()` within the same class bypasses the proxy and does not apply `@Transactional`. When you need a new propagation boundary (such as `REQUIRES_NEW`) or block-level demarcation inside the same bean, use `SqlSessionTransactionTemplate` (Section 6).

### Declarative Constraints with `@Hint` (`@Hint(type = "transactional", ...)`)
Aspectran's hint mechanism lets you declare execution intent directly on service or DAO methods—without opening a new transaction boundary—to block accidental writes within read-only boundaries or specify dynamic multi-datasource routing keys.

```java
@Component
public class MemberService {

    @Autowired
    private MemberMapper memberMapper;

    @Hint(type = "transactional", value = "readOnly: true")
    public List<Member> getMembers() {
        // insert/update/delete calls are blocked inside this method.
        // (With RoutingSqlSessionAgent, this routes to replicaTxAspect.)
        // Calling memberMapper.insertMember(...) here throws IllegalStateException.
        return memberMapper.selectMemberList();
    }

    @Hint(type = "transactional", value = "target: tenantB")
    public void saveToTenantB(Member member) {
        // Routes to the 'tenantB' datasource when using MultiDataSourceSqlSessionAgent.
        memberMapper.insertMember(member);
    }

    @Hint(type = "routing", value = "key: tenantA")
    public List<Member> findFromTenantA() {
        // Dynamic target keys can also be specified via a routing hint.
        return memberMapper.selectMemberList();
    }
}
```
*   `readOnly: true` on a `transactional` hint both blocks write operations and prioritizes the replica (read-only) aspect when used with `RoutingSqlSessionAgent`, and can be scoped to immediate calls via `propagated = false`.
*   `target` / `tenant` on a `transactional` hint or `key` on a `routing` hint is inspected by `MultiDataSourceSqlSessionAgent` at runtime to select the target datasource.

### Comparing `@Transactional`, `@Hint(type = "transactional", ...)`, and `SqlSessionTransactionTemplate`

| Aspect | `@Transactional` | `@Hint(type = "transactional", ...)` | `SqlSessionTransactionTemplate` |
| :--- | :--- | :--- | :--- |
| **Opens Transaction Boundary** | **Yes** (method-level lightweight `TransactionScope`) | **No** (attaches hint metadata to an existing `Activity` or outer boundary) | **Yes** (block-level lightweight `TransactionScope`) |
| **Isolated from Controller `try-catch`** | **Yes** (commits/rolls back on method exit) | Under outer `Activity` AOP, catching exceptions in the controller can still commit | **Yes** (commits/rolls back on block exit) |
| **Works Without Active `Activity`** | Yes (via `TransactionScope`) | No (requires `Activity` hint stack) | Yes (via `TransactionScope`) |
| **Best Fit / Primary Purpose** | **Standard transaction demarcation on Services** (`propagation`, `readOnly`, `rollbackFor`, `executorType`, `isolationLevel`) | Write guards without opening a scope, `propagated = false` isolation, `target`/`tenant` routing keys, custom aspect hooks | Isolating external I/O, intra-bean `REQUIRES_NEW` / `BATCH` switching, **explicit code-block control** |

> 💡 **Recommended Usage**\
> Use **`@Transactional` as the standard choice** for controlling transaction behavior (`readOnly`, `timeoutSeconds`, propagation, and rollback rules) on service methods. Reserve **`@Hint(type = "transactional", ...)`** for cases where you want to specify routing targets (`target`/`tenant`), apply a lightweight read-only guard without creating a new transaction scope, or pass hints to custom `Activity` aspects.

## 6. Programmatic Transaction Management (`SqlSessionTransactionTemplate`)

Aspectran's default `Activity` AOP transaction manages an entire `Activity` (such as an HTTP request) as one transaction boundary. However, when you need to **keep DB transactions short around external HTTP/API calls**, **commit audit logs independently regardless of whether the main transaction rolls back**, or **control propagation at specific code-block granularity inside a method**, use [`SqlSessionTransactionTemplate`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/tx/SqlSessionTransactionTemplate.java).

### Core Components (`com.aspectran.mybatis.tx`)
*   **`SqlSessionTransactionTemplate`**: Extends `InstantActivitySupport`, but manages boundaries using **`TransactionContext`'s lightweight ThreadLocal `TransactionScope` stack** without instantiating a new `InstantActivity` on every call. Optionally accepts a `MyBatisExceptionTranslator` to translate even commit-time exceptions consistently.
*   **`TransactionDefinition`**: Immutable configuration built via `TransactionDefinition.defaults()`, `readOnly()`, `requiresNew()`, or `builder()`:
    *   `propagation`: `TransactionPropagation` (`REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`)
    *   `readOnly`: When `true`, marks the `TransactionScope` (and pushes a read-only hint frame onto any active `Activity`) to enforce write protection and replica routing
    *   `timeoutSeconds`: Transaction timeout in seconds
    *   `executorType` / `isolationLevel`: Optionally overrides MyBatis `ExecutorType` or `TransactionIsolationLevel` for the scope of that transaction block
    *   `rollbackFor` / `noRollbackFor`: Custom rollback/commit rules including checked exceptions
*   **`TransactionStatus`**: Passed into the callback, exposing `isNewTransaction()`, `isReadOnly()`, `setRollbackOnly()`, `isRollbackOnly()`, and `flush()`. Calling `setRollbackOnly()` inside a nested `REQUIRED` block propagates rollback to the enclosing outer transaction via `TransactionContext`.

### Convenient `rollbackOnly` Control APIs
When business logic needs to mark a transaction for rollback without throwing an exception, the following convenience APIs work uniformly across `@Transactional`, `SqlSessionTransactionTemplate`, and `Activity` AOP:
*   **`TransactionStatus.setRollbackOnly()`**: Used inside a `SqlSessionTransactionTemplate` callback.
*   **`SqlSessionTransactionTemplate.setRollbackOnly()` / `isRollbackOnly()`**: Marks the active `TransactionScope` or `Activity` transaction through the template instance.
*   **`SqlSessionProvider.setRollbackOnly()` / `isRollbackOnly()`**: Callable directly on injected `SqlSessionProvider` beans such as `DefaultSqlSessionAgent` or `RoutingSqlSessionAgent` (`AbstractSqlSessionAgent` marks the active `TransactionScope` if present, or the current `SqlSessionAdvice` otherwise).
*   **`TransactionContext.setRollbackOnly()` / `setRollbackOnly(ActivityContext)` / `isRollbackOnly()`**: Marks the current thread's active transaction directly inside `@Transactional` methods or helper components without passing `TransactionStatus`.

```java
@Transactional
public void processOrderSafely(Order order) {
    orderDao.insertOrder(order);
    if (!inventoryClient.reserve(order)) {
        // Marks the transaction to roll back on method return without throwing
        TransactionContext.setRollbackOnly();
    }
}
```

### Usage Example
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

    public Long placeOrder(Order order) {
        // 1. Record an audit log in an independent REQUIRES_NEW transaction.
        //    Even if order processing fails later, the audit log remains committed.
        txTemplate.executeWithoutResult(TransactionDefinition.requiresNew(), status -> {
            auditLogMapper.insertAttempt(order.getOrderNo());
        });

        // 2. Apply custom timeout, executor type, isolation level, and rollback rules.
        TransactionDefinition orderTxDef = TransactionDefinition.builder()
                .propagation(TransactionPropagation.REQUIRED)
                .timeoutSeconds(10)
                .executorType(ExecutorType.SIMPLE)
                .isolationLevel(TransactionIsolationLevel.READ_COMMITTED)
                .rollbackFor(BusinessCheckException.class)
                .build();

        return txTemplate.execute(orderTxDef, status -> {
            orderMapper.insertOrder(order);
            return order.getId();
        });
    }
}
```

### Practical Pitfalls: `REQUIRED` vs. `REQUIRES_NEW` and Switching to `BATCH`/`REUSE`

Misunderstanding the difference between `REQUIRED` and `REQUIRES_NEW` in production can lead to unexpected **rollback propagation**, **`ExecutorType` switching failures**, or **connection pool exhaustion**.

*   **`REQUIRED` (Default) — Joining Existing Transactions and Session Attribute Constraints**:
    *   If no transaction is active in the current `TransactionScope` or `Activity`, a new lightweight `TransactionScope` and transaction are started.
    *   If an **outer `TransactionScope` or `SqlSessionAdvice` (from an outer `@Transactional`, `REQUIRED` block, or web request `Activity` AOP) is already active**, the inner `REQUIRED` block joins it without creating a new session. Throwing an exception or calling `status.setRollbackOnly()` inside the inner block marks the outer transaction for rollback as well (`TransactionContext.markRollbackOnly`).
    *   **Important (`ExecutorType`/`IsolationLevel` cannot be switched mid-session)**: When joining an already open `SIMPLE` `SqlSession`, specifying `executorType(ExecutorType.BATCH)` or `isolationLevel(...)` on an inner `REQUIRED` block cannot change the execution mode of the existing MyBatis `Executor` or JDBC `Connection`.
*   **`REQUIRES_NEW` — Completely Isolated Session Boundary (Audit Logs & Executor Switching)**:
    *   Regardless of any active `TransactionScope` or `Activity` transaction, `REQUIRES_NEW` **always starts a new isolated `TransactionScope` and `SqlSessionAdvice` (with a separate DB connection)** that commits and rolls back independently. *(Because it pushes/pops on the ThreadLocal `TransactionScope` stack without creating a new `InstantActivity`, overhead remains minimal.)*
    *   Therefore, whenever you need **audit logs/history that must persist even if the outer transaction fails**, or when you need to run a **bulk `ExecutorType.BATCH` (or `REUSE`) block with its own isolation level inside an existing `SIMPLE` request**, you must separate the boundary with `REQUIRES_NEW`.
    *   **Operational Caution (Connection Pool Starvation & Read Isolation)**: While `REQUIRES_NEW` runs, **an additional DB connection is held concurrently** alongside the outer `Activity`/scope's connection. With a small `maximumPoolSize` under high concurrency, this can cause connection pool deadlock (starvation)—either invoke `REQUIRES_NEW` before starting the outer transaction or size the pool appropriately. Also note that uncommitted writes from the outer transaction are not visible inside `REQUIRES_NEW`.

```java
// Most apps can keep a single SimpleSqlSession (DefaultSqlSessionAgent) as the default,
// and switch to REQUIRES_NEW + BATCH only inside blocks that need bulk processing.
TransactionDefinition batchDef = TransactionDefinition.builder()
        .propagation(TransactionPropagation.REQUIRES_NEW)
        .executorType(ExecutorType.BATCH)
        .timeoutSeconds(30)
        .build();

MyBatisBatchExecutor batchExecutor = new MyBatisBatchExecutor(500);
txTemplate.executeWithoutResult(batchDef, status -> {
    // Inside this block, the newly opened TransactionScope's BATCH SqlSessionAdvice takes precedence,
    // so calling simpleSqlSession and memberMapper directly executes in BATCH mode.
    batchExecutor.executeBatch(simpleSqlSession, items, (session, item) ->
            memberMapper.insertMember(item)
    );
});
```

> 💡 **Tip**\
> Keeping a single `SimpleSqlSession` as your default and switching only specific blocks via `REQUIRES_NEW` + `ExecutorType.BATCH` (paired with `MyBatisBatchExecutor` for large chunks) or `ExecutorType.REUSE` avoids maintaining separate `BatchSqlSession` and `ReuseSqlSession` beans across your entire application.

## 7. Multiple `SqlSessionFactory` Instances and Enterprise Routing

### Multiple `SqlSessionFactory` Setup
When integrating two or more database systems, each `SqlSessionAgent` must explicitly declare which `SqlSessionFactory` bean it targets:

```java
@Component
@Bean(id = "appmonSqlSession")
public class AppMonSqlSession extends DefaultSqlSessionAgent {
    public AppMonSqlSession() {
        super("appmonTxAspect");
        // Explicitly specify the target SqlSessionFactory bean ID
        setSqlSessionFactoryBeanId("appmonSqlSessionFactory");
    }
}
```
If omitted when multiple `SqlSessionFactory` beans exist (or none exist), `IllegalStateException` is thrown.

### Dynamic Routing (Read-Write Splitting and Replica Pooling)
In environments that separate write and read workloads for database scaling, Aspectran's [`RoutingSqlSessionAgent`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/RoutingSqlSessionAgent.java) automatically routes calls to the appropriate transaction aspect based on `SqlSession` method naming patterns and `@Hint` metadata.

```java
@Component
@Bean(id = "sqlSession", lazyDestroy = true)
public class AppSqlSession extends RoutingSqlSessionAgent {
    public AppSqlSession() {
        // (Primary aspect ID, Replica aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
        setSqlSessionFactoryBeanId("primarySqlSessionFactory");
        // Specify a single replica factory ID or a multi-replica pool
        setReplicaSqlSessionFactoryBeanIds("replica1SqlSessionFactory", "replica2SqlSessionFactory");
        setFallbackToPrimaryOnReplicaUnavailable(true);
    }
}
```
*   **Read-Your-Own-Writes Consistency**: If the primary session (`primaryTxAspect`) is already open in the current `Activity`, subsequent read operations (`select*`) automatically reuse it to avoid replication-lag inconsistencies.
*   **Automatic Read-before-Write Promotion**: Even if a `select*` call opened a replica session earlier in the same `Activity`, a subsequent write call (`insert*`, `update*`, `delete*`) promotes execution to the primary session, and any further reads stay on that primary session.
*   **Replica (Read-Only) and Custom Patterns**: By default, `select*` methods route to `replicaTxAspect` (`readOnly = true`), and you can customize patterns via `setReadOnlyMethodPatterns(...)`. *(Management methods such as `getMapper`, `getConfiguration`, `getConnection`, `commit`, `rollback`, `close`, `flushStatements`, and `clearCache` are excluded from the primary aspect pointcut.)*
*   **Single/Multi Physical Replica Separation & Failover**:
    *   `replicaSqlSessionFactoryBeanId`: Specifies a single physical read-replica `SqlSessionFactory` bean ID.
    *   `replicaSqlSessionFactoryBeanIds`: Distributes load across multiple replica `SqlSessionFactory` beans in **round-robin** order per `Activity`.
    *   `fallbackToPrimaryOnReplicaUnavailable` (default `true`): If a selected replica's `DataSource` is closed (`isClosed()`) or lookup fails, automatically fails over to the next healthy replica in the pool and safely falls back to the primary `SqlSessionFactory` if all replicas are unavailable.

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

### N-Way Multi-Datasource and Multi-Tenancy Routing (`MultiDataSourceSqlSessionAgent`)
For database-per-tenant architectures, horizontal sharding, or domain-partitioned databases beyond a single primary-replica pair, use [`MultiDataSourceSqlSessionAgent`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/MultiDataSourceSqlSessionAgent.java).

#### Routing Key Resolution Priority
The default strategy (`AbstractSqlSessionProvider::resolveDefaultRoutingKey`) resolves the current `Activity`'s routing key in the following order (or you can plug in a custom `RoutingKeyResolver` via `setRoutingKeyResolver(...)` for HTTP headers, sessions, or parameters):
1. `@Hint(type = "transactional", value = "target: <key>")` or `tenant: <key>`
2. `@Hint(type = "routing", value = "key: <key>")`
3. [`TenantContext`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/TenantContext.java)`#getCurrentTenant()` (ThreadLocal binding)

#### XML Configuration and Usage Example
```xml
<bean id="multiTenantSqlSession" class="com.aspectran.mybatis.routing.MultiDataSourceSqlSessionAgent">
    <argument>multiTenantTxAspect</argument>
    <property name="targetBeanId">multiTenantSqlSession</property>
    <property name="sqlSessionFactoryBeanId">defaultSqlSessionFactory</property>
    <property name="targetSqlSessionFactoryBeanIds" type="map">
        <entry name="tenantA">tenantASqlSessionFactory</entry>
        <entry name="tenantB">tenantBSqlSessionFactory</entry>
    </property>
    <!-- When false, throws IllegalStateException on unknown/null keys instead of falling back to default -->
    <property name="lenientFallback" valueType="boolean">true</property>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
</bean>
```
```java
// Bind TenantContext around a service call or request filter (automatically restores previous tenant afterward)
List<Member> members = TenantContext.executeWithTenant("tenantA", () ->
        memberService.findAllMembers()
);
```

## 8. Transaction Management by `ExecutorType`

MyBatis supports three execution modes: `SIMPLE`, `BATCH`, and `REUSE`. In Aspectran, you can define dedicated `SqlSessionAgent` beans per mode and unify them via `SqlMapperProvider`. *(Note: For CRUD-centric apps that only occasionally run batch jobs, keeping a single `SimpleSqlSession` and switching via `SqlSessionTransactionTemplate` with `REQUIRES_NEW` + `ExecutorType.BATCH` as shown in Section 6 is often simpler.)*

### Defining `SqlSessionAgent` Beans per `ExecutorType`
Define subclasses of `SqlSessionAgent` tailored to the characteristics of each execution mode (`ExecutorType`).
```java
// SIMPLE mode (default)
@Component
@Bean(id = "simpleSqlSession", lazyDestroy = true)
public class SimpleSqlSession extends DefaultSqlSessionAgent {
    public SimpleSqlSession() {
        super("simpleTxAspect");
    }
}

// BATCH mode (optimized for bulk operations)
@Component
@Bean(id = "batchSqlSession", lazyDestroy = true)
public class BatchSqlSession extends DefaultSqlSessionAgent {
    public BatchSqlSession() {
        super("batchTxAspect");
        setExecutorType(ExecutorType.BATCH);
    }
}

// REUSE mode (reuses PreparedStatements)
@Component
@Bean(id = "reuseSqlSession", lazyDestroy = true)
public class ReuseSqlSession extends DefaultSqlSessionAgent {
    public ReuseSqlSession() {
        super("reuseTxAspect");
        setExecutorType(ExecutorType.REUSE);
    }
}
```

### `SqlMapperProvider` and `MultiExecutorSqlMapperProvider`
To avoid boilerplate, Aspectran provides [`MultiExecutorSqlMapperProvider`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/MultiExecutorSqlMapperProvider.java). Pass `simpleSqlSession` to its constructor and optionally wire `batchSqlSession` and `reuseSqlSession`:

```xml
<bean id="sqlMapperProvider" class="com.aspectran.mybatis.MultiExecutorSqlMapperProvider">
    <argument>#{simpleSqlSession}</argument>
    <property name="batchSqlSession">#{batchSqlSession}</property>
    <property name="reuseSqlSession">#{reuseSqlSession}</property>
</bean>
```

If you need custom selection logic, implement `SqlMapperProvider` directly:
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

## 9. Data Access Exception Translation and MyBatis Auditing

### Vendor-Neutral Exception Translation (`com.aspectran.mybatis.exception`)
MyBatis wraps low-level JDBC errors in `PersistenceException` or raw `SQLException`, which easily couples business services to vendor-specific drivers or MyBatis internals. `aspectran-with-mybatis` translates these into a consistent unchecked exception hierarchy:
*   **Exception Hierarchy**: Rooted at [`MyBatisDataAccessException`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/exception/MyBatisDataAccessException.java), including `MyBatisDataIntegrityViolationException` (SQLState `23*` and constraint violations), `MyBatisOptimisticLockingException`, `MyBatisPessimisticLockingException` (SQLState `40*` / deadlocks), `MyBatisQueryTimeoutException`, `MyBatisTooManyResultsException`, and `MyBatisSystemException`.
*   **[`DefaultMyBatisExceptionTranslator`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/exception/DefaultMyBatisExceptionTranslator.java)**: Inject into `SqlSessionTransactionTemplate.setExceptionTranslator(...)` to automatically translate exceptions thrown during both execution and **commit**, or invoke `DefaultMyBatisExceptionTranslator.INSTANCE.execute(...)` directly.

```java
// 1. Wrap a standalone call in vendor-neutral exception translation
try {
    DefaultMyBatisExceptionTranslator.INSTANCE.execute(() -> {
        memberMapper.insertMember(member);
        return null;
    });
} catch (MyBatisDataIntegrityViolationException ex) {
    // Handle UNIQUE constraint or SQLState 23* violations consistently
    throw new DuplicateEmailException("Email is already registered.", ex);
}

// 2. Configure globally on SqlSessionTransactionTemplate (translates commit-time exceptions too)
txTemplate.setExceptionTranslator(DefaultMyBatisExceptionTranslator.INSTANCE);
```

### MyBatis Auditing (`com.aspectran.mybatis.auditing`)
Instead of manually setting common **`created_at`, `created_by`, `updated_at`, and `updated_by`** fields in every service method, [`AuditingInterceptor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/auditing/AuditingInterceptor.java) intercepts MyBatis `INSERT` and `UPDATE` statements right before execution and automatically populates annotated auditing fields on your parameter objects.

*   **Annotations**: `@CreatedDate`, `@LastModifiedDate`, `@CreatedBy`, `@LastModifiedBy` (supports `Instant`, `LocalDateTime`, `LocalDate`, `LocalTime`, `OffsetDateTime`, `ZonedDateTime`, `java.util.Date`, `java.sql.Timestamp`, `java.sql.Date`, `Long`, etc.). Fields declared on superclasses (such as a shared `BaseAuditEntity`) are discovered automatically as well.
*   **Supported Parameter Shapes**: Single POJOs, `Collection`s, arrays, and MyBatis `@Param` parameter maps (with identity-based deduplication for alias entries like `param1`).
*   **Auto-Configuration**: Registering any `AuditorAware<?>`, `DateTimeProvider`, or `AuditingHandler` bean causes `SqlSessionFactoryBean` (`autoConfigureAuditing = true` by default) to register `AuditingInterceptor` automatically on the MyBatis `Configuration`. *(Note: Even if you only need timestamps without user tracking, register either a `DateTimeProvider` bean or an `AuditingHandler` bean so auto-detection enables auditing.)*

#### Step-by-Step Usage Example

**1) Define the Domain Object and `AuditorAware` Bean**
```java
// 1. Audited domain object (populated via reflection, so setters are not strictly required)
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

// 2. Register an AuditorAware bean (SqlSessionFactoryBean auto-detects it at startup)
@Component
@Bean("auditorAware")
public class CurrentUserAuditorAware implements AuditorAware<String> {
    @Override
    public Optional<String> getCurrentAuditor() {
        return Optional.ofNullable(UserContext.getCurrentUsername());
    }
}
```

**2) Bind Auditing Columns in Your MyBatis Mapper XML (Important)**\
Unlike JPA, MyBatis requires you to write SQL statements explicitly, so your `INSERT` and `UPDATE` statements must bind `#{createdAt}`, `#{updatedAt}`, `#{createdBy}`, and `#{updatedBy}` for the populated values to be persisted.
```xml
<insert id="insertDocument" parameterType="AuditedDocument" useGeneratedKeys="true" keyProperty="id">
    INSERT INTO audited_document (title, created_at, updated_at, created_by, updated_by)
    VALUES (#{title}, #{createdAt}, #{updatedAt}, #{createdBy}, #{updatedBy})
</insert>

<update id="updateDocument" parameterType="AuditedDocument">
    UPDATE audited_document
    SET title = #{title},
        updated_at = #{updatedAt},
        updated_by = #{updatedBy}
    WHERE id = #{id}
</update>
```

**3) Use Naturally in Service Code**
```java
// On insert: createdAt, createdBy, updatedAt, and updatedBy are populated automatically before SQL runs
AuditedDocument doc = new AuditedDocument();
doc.setTitle("New Document");
documentMapper.insertDocument(doc);

// On update: updatedAt and updatedBy are refreshed automatically before SQL runs
doc.setTitle("Updated Document");
documentMapper.updateDocument(doc);
```

*   **Practical Notes (`modifyOnCreation` & Pre-Populated Values)**: `AuditingHandler.modifyOnCreation` defaults to `true`, so `updatedAt` and `updatedBy` are also populated on initial `INSERT`. If you prefer keeping modification fields `null` upon creation, register an `AuditingHandler` bean with `modifyOnCreation = false`. Additionally, if `@CreatedDate` or `@CreatedBy` already holds a non-null value before `INSERT`, `AuditingHandler` preserves it rather than overwriting it.

## 10. Enterprise Data Access Utilities (Pagination · Sorting · Batching · Streaming)

`aspectran-with-mybatis` includes ready-to-use utilities for **SQL-injection-safe dynamic sorting and pagination**, **OOM-free chunked batching**, and **leak-free cursor streaming**.

### Pagination and SQL-Injection-Safe Sorting (`com.aspectran.mybatis.pagination`)
Depending on your application architecture, `aspectran-with-mybatis` provides **two complementary pagination styles (`PageQuery` vs. `PageRequest`/`Page`/`Slice`)** that you can choose between or convert between freely.

*   **Web-Centric All-in-One Context (`PageQuery`)**:
    *   `PageQuery.of(translet, 10)` safely parses one-based `page` and `size` parameters directly from the `Translet` (falling back gracefully on non-numeric or invalid inputs).
    *   Chain `withParam("name", value)` to carry search filters straight into MyBatis XML (`#{params.name}`, `#{offset}`, `#{size}`/`#{limit}`, `#{orderByClause}`).
    *   Attach SQL-injection-safe sorting with `withSort(sort, allowedColumns)`, and call `pageQuery.fetch(contentFetcher, totalSupplier)` to skip unnecessary `COUNT(*)` queries on partial pages, populate `totalElements`/`totalPages`, and return `List<T>`. *(Also converts to zero-based `Page<T>` via `toPageable()`, `toPage(content)`, or `fetchPage(...)`.)*
*   **Immutable Zero-Based Domain Models (`Sort`, `Pageable`, `PageRequest`, `Slice`, `Page`)**: Build requests with `PageRequest.of(page, size, sort)` and call `MyBatisPageSupport.fetchPage(pageable, contentFetcher, totalSupplier)` to **skip unnecessary `COUNT(*)` queries** when a partial first or last page reveals the total count. For infinite-scroll UIs, use `Slice` and `sliceLimit` (`pageSize + 1`) to detect whether a next page exists without running any count query.
*   **SQL Injection Prevention (`MyBatisSortSupport`)**: Interpolating raw user input into `${orderByClause}` creates a SQL injection vulnerability. `MyBatisSortSupport.toOrderByClause(sort, allowedColumns)` and `columnMappings` validate every requested sort property against an explicit allowlist or mapping table and a strict SQL identifier regex (`^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$`), returning a safe comma-separated expression list (without the `ORDER BY` keyword) and throwing `IllegalArgumentException` on any unpermitted or unsafe input.
*   **`MyBatisPageSupport.applyPaginationParameters(params, pageable, allowedColumns)`**: Populates `offset`, `limit`, `sliceLimit`, `pageNumber`, `pageSize`, and the validated `orderByClause` into a MyBatis parameter `Map` in one call.

#### Comparison and When to Use Each Style

| Aspect | `PageQuery` Style | `PageRequest` + `Page` / `Slice` Style |
| :--- | :--- | :--- |
| **Page Numbering** | **1-based** (`1, 2, ...`, matches web UI directly) | **0-based** (`0, 1, ...`, matches Spring Data & `with-jpa`) |
| **Mutability** | **Mutable context** (holds `params` + result totals together) | **Immutable models** (separates `Pageable` request from `Page`/`Slice` result) |
| **`Translet` Parsing** | Built-in `PageQuery.of(translet, 10)` | Parsed in controller to construct `PageRequest.of(...)` |
| **Filter Parameters** | Passed directly inside `PageQuery` via `withParam(...)` | Passed via a separate `Map<String, Object>` populated by `applyPaginationParameters(...)` |
| **Service Return Type** | Usually `List<T>` (updates `totalElements`/`totalPages` on `PageQuery`) | `Page<T>` or `Slice<T>` (bundles content and metadata together) |
| **Best Fit** | **Server-rendered web pages** (JSP/Thymeleaf) & rapid CRUD | **REST APIs (JSON responses)**, **infinite scroll (`Slice`)**, JPA-consistent domain layers |

> 💡 **Tip**\
> Even when accepting input via `PageQuery`, you can call `pageQuery.toPageable()` or `pageQuery.fetchPage(...)` anytime to convert to an immutable `Page<T>` model—the two styles interoperate seamlessly.

#### Complete Pagination & Safe Sorting Examples

**1) Web Request (`Translet`) + `PageQuery` Style (Most Concise for Web UIs)**
```java
// Controller / Activity
@Request("/order/listOrders")
@Dispatch("order/ListOrders")
@Action("orderList")
public List<Order> listOrders(Translet translet, String startDate) {
    PageQuery pageQuery = PageQuery.of(translet, 10)
            .withParam("username", currentUsername)
            .withSort(Sort.by(Sort.Direction.DESC, "orderDate"), Map.of("orderDate", "ORDERDATE"));
    if (StringUtils.hasText(startDate)) {
        pageQuery.withParam("orderDateFrom", Timestamp.valueOf(LocalDate.parse(startDate).atStartOfDay()));
    }
    translet.setAttribute("pageInfo", pageQuery); // View reads ${pageInfo.number} (1-based) and ${pageInfo.totalPages} directly
    return orderService.getOrdersByUsername(pageQuery);
}

// Service
public List<Order> getOrdersByUsername(PageQuery pageQuery) {
    return pageQuery.fetch(
            orderDao::getOrdersByUsername,
            () -> orderDao.getTotalOfOrdersByUsername(pageQuery)
    );
}
```
```xml
<!-- OrderMapper.xml (receiving PageQuery directly) -->
<select id="getOrdersByUsername" resultType="Order">
    SELECT * FROM ORDERS
    WHERE USERID = #{params.username}
    <if test="params.orderDateFrom != null">
        AND ORDERDATE &gt;= #{params.orderDateFrom}
    </if>
    <if test="orderByClause != null">
        ORDER BY ${orderByClause}
    </if>
    LIMIT #{size} OFFSET #{offset}
</select>
```

**2) `PageRequest` + `MyBatisPageSupport` Style (Returning `Page` / `Slice`)**
```xml
<!-- MyBatis Mapper XML (MemberMapper.xml) -->
<!-- Paginated list query using parameters populated by MyBatisPageSupport.applyPaginationParameters -->
<select id="selectMemberPage" parameterType="map" resultType="Member">
    SELECT m.id, m.name, m.email, m.created_at
    FROM member m
    <if test="keyword != null and keyword != ''">
        WHERE m.name LIKE CONCAT('%', #{keyword}, '%')
    </if>
    <if test="orderByClause != null">
        ORDER BY ${orderByClause}
    </if>
    LIMIT #{limit} OFFSET #{offset}
</select>

<!-- Infinite scroll (Slice) query: fetches pageSize + 1 rows (sliceLimit) without a COUNT(*) query -->
<select id="selectMemberSlice" parameterType="map" resultType="Member">
    SELECT m.id, m.name, m.email, m.created_at
    FROM member m
    <if test="orderByClause != null">
        ORDER BY ${orderByClause}
    </if>
    LIMIT #{sliceLimit} OFFSET #{offset}
</select>

<select id="countMembers" parameterType="map" resultType="long">
    SELECT COUNT(*)
    FROM member m
    <if test="keyword != null and keyword != ''">
        WHERE m.name LIKE CONCAT('%', #{keyword}, '%')
    </if>
</select>
```

```java
// Using Page, Slice, and column mappings in Service / DAO
// Map API field names ("createdAt", "memberName") to SQL column identifiers ("m.created_at", "m.name")
private static final Map<String, String> SORT_COLUMN_MAPPINGS = Map.of(
        "id", "m.id",
        "memberName", "m.name",
        "createdAt", "m.created_at"
);

// 1. Page query: automatically skips COUNT(*) on partial first/last pages
public Page<Member> searchMembers(String keyword, int pageNumber, int pageSize, String sortField) {
    Sort sort = Sort.by(
            Sort.Order.desc(sortField).with(Sort.NullHandling.NULLS_LAST),
            Sort.Order.asc("id")
    );
    Pageable pageable = PageRequest.of(pageNumber, pageSize, sort);

    Map<String, Object> params = new HashMap<>();
    params.put("keyword", keyword);
    // Throws IllegalArgumentException if an unmapped/malicious sortField (e.g., "id; DROP TABLE member") is supplied
    MyBatisPageSupport.applyPaginationParameters(params, pageable, SORT_COLUMN_MAPPINGS);

    return MyBatisPageSupport.fetchPage(
            pageable,
            p -> memberMapper.selectMemberPage(params),
            () -> memberMapper.countMembers(params)
    );
}

// 2. Infinite scroll (Slice) query: detects hasNext via sliceLimit (pageSize + 1) without COUNT(*)
public Slice<Member> getMemberFeed(int pageNumber, int pageSize) {
    Pageable pageable = PageRequest.of(pageNumber, pageSize, Sort.by(Sort.Direction.DESC, "created_at"));

    Map<String, Object> params = new HashMap<>();
    // Pass allowed column names directly as varargs when no alias translation is needed
    MyBatisPageSupport.applyPaginationParameters(params, pageable, "id", "name", "created_at");

    List<Member> fetchedRows = memberMapper.selectMemberSlice(params);
    return MyBatisPageSupport.toSlice(fetchedRows, pageable);
}
```

### Chunked Batching and Safe Cursor Streaming (`com.aspectran.mybatis.batch`)
For ordinary web requests (a few to dozens of rows), standard mappers and `PageQuery`/`Page` are all you need. However, when **inserting thousands to hundreds of thousands of rows at once (e.g., bulk CSV/Excel uploads)** or **exporting large datasets without loading the entire result set into heap memory**, you need chunked flushing and streaming cursor consumption.
*   **[`MyBatisBatchExecutor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/batch/MyBatisBatchExecutor.java)**: Prevents OOM errors caused by unbounded JDBC batch buffers and first-level session caches during bulk `INSERT`/`UPDATE`/`DELETE` operations. Flushes statements every `batchSize` items (default `500`), sums affected row counts, and optionally clears the local cache (`clearCacheOnFlush = true`). Provides methods for both active `SqlSession` instances (`insert`, `update`, `delete`, `executeBatch`) and standalone `SqlSessionFactory` batch transactions.
*   **[`MyBatisStreamSupport`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/batch/MyBatisStreamSupport.java)**: Unlike `selectList()`, which materializes every row into an in-memory `List`, a MyBatis `Cursor<T>` streams rows incrementally from the database. Because a `Cursor` holds an open JDBC `ResultSet`/connection, it **must be consumed while the transaction (`Activity` or `SqlSessionTransactionTemplate`) remains open**, and forgetting `close()` leaks connections. `consumeCursor`, `mapCursor`, `consumeStream`, and `mapStream` wrap consumption in `try-with-resources` to guarantee safe closure.

#### Chunked Batching and Cursor Streaming Examples

**1) Using `MyBatisBatchExecutor` (Active Session & Standalone Factory)**
```java
MyBatisBatchExecutor batchExecutor = new MyBatisBatchExecutor(500);

// Option A: Execute on an active BATCH SqlSession (or inside a REQUIRES_NEW + ExecutorType.BATCH block)
long insertedCount = batchExecutor.executeBatch(batchSession, members, (session, member) ->
        session.getMapper(MemberMapper.class).insertMember(member)
);

// Option B: Open a standalone BATCH transaction on SqlSessionFactory, flush in chunks, commit, and close
long savedCount = batchExecutor.executeBatch(sqlSessionFactory, MemberMapper.class, members,
        MemberMapper::insertMember);
```

**2) Using `MyBatisStreamSupport` (Safe Streaming of Large Result Sets)**
```java
// Mapper method: Cursor<Member> selectAllAsCursor();
// A Cursor must be consumed while the DB connection/transaction remains open.
long activeUserCount = MyBatisStreamSupport.mapStream(
        memberMapper.selectAllAsCursor(),
        stream -> stream
                .filter(Member::isActive)
                .peek(this::exportToCsvRow)
                .count()
); // MyBatisStreamSupport guarantees the Cursor and ResultSet are closed when the block exits
```

## 11. SQL Execution Monitoring and Health Checks (`com.aspectran.mybatis.metrics`)

### Thread-Scoped SQL Monitoring, N+1 Detection, and Slow-Query Tracking
*   **[`MyBatisQueryMonitorInterceptor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisQueryMonitorInterceptor.java)**: Automatically registered when `queryMonitorEnabled = true` (or `slowQueryThresholdMillis > 0`) is configured on `SqlSessionFactoryBean`. Passes through with zero overhead when no monitor scope is active and no global slow-query threshold is set.
*   **[`MyBatisQueryMonitor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisQueryMonitor.java) and [`MyBatisQueryStatistics`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisQueryStatistics.java)**: Captures `SELECT`, `INSERT`, `UPDATE`, and `DELETE` counts, total elapsed time (ms), slow-query counts, SQL text, and statement IDs within `try (MyBatisQueryMonitor.Scope scope = MyBatisQueryMonitor.start(warningThreshold, captureSql, slowThresholdMillis))`. Integration tests can assert N+1 regression limits using `assertSelectCountAtMost(...)`, `assertTotalCountAtMost(...)`, and `assertNoSlowQueries()`.

```java
try (MyBatisQueryMonitor.Scope scope = MyBatisQueryMonitor.start(10, true, 100L)) {
    List<OrderSummary> result = orderService.findRecentSummaries();
    MyBatisQueryStatistics stats = scope.getStatistics();
    stats.assertSelectCountAtMost(2);
    stats.assertNoSlowQueries();
}
```

### DataSource / `SqlSessionFactory` Health Checks
[`MyBatisHealthCheck`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisHealthCheck.java) verifies database round-trip health and inspects MyBatis configuration for operational monitoring endpoints or startup checks, returning a [`MyBatisHealthStatus`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisHealthStatus.java) snapshot.
*   `MyBatisHealthCheck.check(sqlSessionFactory)` / `check(sqlSessionFactory, validationQuery)`: Checks `DataSource.isClosed()` proactively, executes the validation query (`SELECT 1` by default), and returns `healthy`, `latencyMillis`, and configuration metadata (`environmentId`, `databaseId`, `defaultExecutorType`, `cacheEnabled`, `mappedStatementCount`, `mapperCount`, `interceptorCount`).
*   `MyBatisHealthCheck.checkAll(activityContext)`: Checks all `SqlSessionFactory` beans registered in the `ActivityContext` and returns them as a map.

```java
// Check a single factory
MyBatisHealthStatus status = MyBatisHealthCheck.check(sqlSessionFactory);
if (!status.isHealthy()) {
    logger.warn("DB health check failed: {}", status.getErrorMessage());
}

// Check all registered SqlSessionFactory beans (e.g., for an operational health endpoint)
Map<String, MyBatisHealthStatus> allStatuses = MyBatisHealthCheck.checkAll(activityContext);
```

## 12. Comparison with Spring (`mybatis-spring` / `mybatis-spring-boot-starter`)

For developers familiar with the Spring ecosystem, understanding how `aspectran-with-mybatis` compares with `mybatis-spring` and Spring's transaction infrastructure clarifies its design philosophy and trade-offs. Rather than replicating Spring Boot's massive auto-configuration starter ecosystem, `aspectran-with-mybatis` focuses on **delivering the core capabilities needed by SQL-centric enterprise backends with minimal overhead and a transparent lifecycle**.

### 1:1 Feature Comparison

| Area | Spring (`mybatis-spring` + Spring Tx) | Aspectran (`aspectran-with-mybatis`) | Notes |
| :--- | :--- | :--- | :--- |
| **Default Declarative Transactions** | Service/method-level `@Transactional` + `SqlSessionHolder` synchronization | `Activity`-scoped AOP (`SqlSessionAdvice`) + service/method-level `@Transactional` (`MyBatisTransactionalInterceptor`) + `@Hint` | Supports both `Activity`-wide Lazy Opening and lightweight `TransactionScope` service/method boundaries |
| **Transaction Propagation & Boundaries** | `@Transactional(propagation = ...)`, `TransactionTemplate` | `@Transactional(propagation = ..., rollbackFor = ...)` + `SqlSessionTransactionTemplate` + `TransactionDefinition` + `TransactionPropagation` (6 modes) | Supports `REQUIRES_NEW`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`, `executorType`/`isolationLevel` overrides, `rollbackFor`/`noRollbackFor`, `timeoutSeconds`, and `setRollbackOnly()` |
| **Bootstrap & Mapper Scanning** | `SqlSessionFactoryBean`, `@MapperScan` / `MapperFactoryBean`, `mybatis-spring-boot-starter` | `SqlSessionFactoryBean`, `MapperScanner`, `MapperFactoryBean`, `@Mapper` | Built-in wildcard `mapperLocations`, `mapperPackages`, `typeAliasesPackage`, `typeHandlersPackage`, `plugins`, and auto-detected Auditing/QueryMonitor |
| **Read-Write Splitting & Failover** | Manual wiring of `AbstractRoutingDataSource` + `LazyConnectionDataSourceProxy` | Built-in `RoutingSqlSessionAgent` pattern routing + **Read-before-Write promotion** + round-robin replica pool + failover/primary fallback | High-availability read scaling configured via the agent without DataSource wrapper chains |
| **Multi-Datasource & Multi-Tenancy** | `AbstractRoutingDataSource` manually combined with a custom `TenantContext` | Built-in `MultiDataSourceSqlSessionAgent` + `TenantContext` + `@Hint` routing key priority | Consistent N-way DB separation and `lenientFallback` validation via XML, Java, or hints |
| **Mixing `ExecutorType` Modes** | Separate `SqlSessionTemplate` beans with care to avoid `ExecutorType` mismatch exceptions in one transaction | `Simple`/`Batch`/`Reuse` agents + `MultiExecutorSqlMapperProvider` + `SqlMapperAccess` (`mapper()`, `batchMapper()`, `reuseMapper()`) | Combines single-row CRUD and bulk batching cleanly under one DAO interface |
| **Pagination & Safe Sorting** | Spring Data (`Page`/`Pageable`/`Sort`) or external plugins like MyBatis PageHelper | Built-in `PageQuery` (1-based), `Page`/`Slice`/`Pageable`/`Sort`, `MyBatisPageSupport` (count-skip optimization), `MyBatisSortSupport` | Allowlist and column-mapping validation prevents `${orderByClause}` SQL injection |
| **MyBatis Auditing** | Spring Data JDBC or custom MyBatis `Interceptor` | `AuditingInterceptor`, `AuditingHandler`, `@CreatedDate`/`@LastModifiedDate`/`@CreatedBy`/`@LastModifiedBy`, `AuditorAware`, `DateTimeProvider` | Populates POJOs, collections, arrays, and `@Param` maps (including alias deduplication) |
| **Exception Translation** | `@Repository` AOP + `MyBatisExceptionTranslator` → Spring `DataAccessException` | `DefaultMyBatisExceptionTranslator` → `MyBatisDataAccessException` hierarchy | `SqlSessionTransactionTemplate` translates exceptions consistently through commit time |
| **Bulk Batching & Streaming** | Manual batch `SqlSession` control or Spring Batch `MyBatisBatchItemWriter` / `MyBatisCursorItemReader` | `MyBatisBatchExecutor` (chunked flush + `clearCache`), `MyBatisStreamSupport` (safe `Cursor`/`Stream` consumption) | Prevents OOM and `ResultSet` leaks without requiring an external batch framework |
| **Observability & Health Checks** | Spring Boot Actuator + Micrometer + external SQL loggers (e.g., p6spy) | `MyBatisQueryMonitor` (`MyBatisQueryStatistics`), `MyBatisQueryMonitorInterceptor`, `MyBatisHealthCheck` (`MyBatisHealthStatus`) | Built-in per-test/request N+1 `SELECT` count assertions, slow-query tracking, and bulk `SqlSessionFactory` health checks |

### Architectural Philosophy & Aspectran's Strengths

1.  **Dual-Granularity Boundaries (`Activity` AOP + Lightweight `TransactionScope`-Backed `@Transactional` / Template)**: In Spring, calling `this.innerMethod()` bypasses `@Transactional` proxies, and mixing `SIMPLE` and `BATCH` executors in the same transaction often causes `ExecutorType` mismatch errors. In Aspectran, `@Transactional` gives services lightweight `TransactionScope` isolation from outer controller `try-catch` blocks, while `SqlSessionTransactionTemplate` lets you explicitly demarcate intra-bean blocks or switch to `REQUIRES_NEW` + `BATCH` without proxy self-invocation pitfalls.
2.  **Unified Multi-`ExecutorType` Access via `SqlMapperAccess`**: Combining `MultiExecutorSqlMapperProvider` and `SqlMapperAccess` lets one DAO class naturally mix normal CRUD (`mapper()`), bulk batching (`batchMapper()`), and `PreparedStatement` reuse (`reuseMapper()`).
3.  **Wrapper-Free HA Routing and SQL Injection Defense**: `RoutingSqlSessionAgent` includes read-before-write promotion, multi-replica round-robin pooling, closed-pool detection failover, and primary fallback, while `MyBatisSortSupport` validates dynamic sort keys against allowlists—providing production resilience with zero extra libraries.
4.  **Lightweight Bootstrap and Minimal Dependencies**: Run mapper scanning, auditing, query monitoring, and health checks with only `aspectran-core` and `mybatis`, avoiding heavy auto-configuration startup overhead.

### Areas Unsupported or Requiring Direct Integration Compared to Spring

Compared to the Spring ecosystem, the following areas differ in scope or require application-level wiring:

*   **No Built-in JTA / XA Two-Phase Commit (2PC) Global Transactions**: `aspectran-with-mybatis` is optimized for single-DB or routed-DB `JdbcTransactionFactory` (`Connection`) transactions and does not bundle a JTA 2PC manager (such as Atomikos or Narayana). *(Container-managed JTA requires configuring `ManagedTransactionFactory` separately.)*
*   **No Built-in Third-Party Ecosystem Starters (Spring Boot Starter / MyBatis-Plus / PageHelper / Spring Batch / Micrometer Auto-Wiring)**: Extensive `application.yml` starter properties, Spring Batch job metadata tables, Spring Security `SecurityContextHolder` binding for `AuditorAware`, and automatic Micrometer/OpenTelemetry metric export are not bundled. Register an `AuditorAware` bean matching your authentication context and wire `MyBatisHealthCheck` or `MyBatisQueryMonitor` results into your own operational endpoints or metrics exporter.

> 📌 **Summary**\
> If your team relies heavily on Spring Boot starters, Spring Batch, and Spring Security auto-wiring, staying on the Spring stack is a natural fit. Conversely, if you value **low runtime overhead, clear `Activity` lifecycle control, and built-in Read-Write splitting, replica failover, multi-tenancy, `SqlMapperAccess` multi-executor integration, SQL-injection-safe sorting/pagination, and N+1/slow-query observability** without assembling external plugins, `aspectran-with-mybatis` provides a practical and cohesive enterprise alternative.
