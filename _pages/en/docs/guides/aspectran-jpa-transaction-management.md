---
title: JPA Transaction Management Guide in Aspectran
subheadline: Core Guides
mermaid: true
---

Aspectran integrates **JPA (Jakarta Persistence API)** to handle database operations in an object-oriented way and **automatically manages the full `EntityManager` and transaction lifecycle** across each request execution unit (`Activity`) or service method boundary (`@Transactional` / `TransactionScope`). For typical application development, you do not need to write boilerplate code to manually call `getTransaction().begin()`, `commit()`, `rollback()`, or `close()`; you can **focus solely on business logic, entities, and queries**.

Beyond basic CRUD, `aspectran-with-jpa` provides **first-class QueryDSL integration (`EntityQuery`)** and a cohesive set of built-in enterprise capabilities:
*   Declarative Activity-scoped AOP transactions (`DefaultEntityQuery`, `DefaultEntityManagerAgent`, `EntityManagerAdvice`), declarative service/method-level `@Transactional` (`JpaTransactionalInterceptor`), lightweight `TransactionScope`-backed programmatic propagation control (`JpaTransactionTemplate`), and convenient `rollbackOnly` APIs
*   Read-Write splitting, round-robin multi-replica pooling, and automatic failover (`RoutingEntityQuery`, `RoutingEntityManagerAgent`)
*   N-way multi-datasource and multi-tenancy routing (`MultiDataSourceEntityQuery`, `MultiDataSourceEntityManagerAgent`, `TenantContext`)
*   `persistence.xml`-free bootstrapping via `EntityManagerFactoryBean` (with official Hibernate and EclipseLink support)
*   JPA Auditing, provider-neutral exception translation, repository and QueryDSL pagination (`PageQuery`, `Page`, `Slice`) with allowlist/mapping-protected dynamic sorting, chunked batching (including Hibernate `StatelessSession`), cursor streaming, SQL observability, and health checks

> 📌 **Reading Roadmap (By Experience Level & Needs)**
> *   **Getting Started / Standard Web Apps (`Sections 1 – 3`)**: Core mechanics, 5-minute Quick Start (dependencies + minimal setup + CRUD example), QueryDSL `EntityQuery`, and repository abstractions. **Most single-database projects can start developing after reading only Sections 1–3.**
> *   **Fine-Grained Transaction Control (`Sections 4 – 6`)**: Auto-registered vs. explicit aspect definitions (`EntityManagerAdvice` & pointcuts), role separation between `@Transactional` and `@Hint`, lightweight `TransactionScope`-backed `JpaTransactionTemplate` (`REQUIRED` / `REQUIRES_NEW` propagation), and `rollbackOnly` convenience APIs.
> *   **Enterprise Scaling (`Section 7`)**: Multiple `EntityManagerFactory` instances, Read-Write splitting and replica pooling, and multi-datasource/multi-tenancy routing (Database-per-Tenant and Hibernate `@TenantId`).
> *   **Productivity Utilities & Comparison (`Sections 8 – 11`)**: JPA Auditing, exception translation, pagination (`PageQuery` vs. `PageRequest`/`Page`/`Slice`), safe sorting, batching, streaming, query monitoring, health checks, and comparison with Spring Data JPA.

## 1. JPA Core Concepts and Aspectran Transaction Mechanics

### Overview of JPA (Jakarta Persistence API)
JPA is the standard specification for **ORM (Object-Relational Mapping)** in Java, bridging Java objects and relational databases (RDBs). Instead of writing repetitive SQL manually, developers work with Java entity (`@Entity`) classes in an object-oriented manner.

### Core Roles of `EntityManager`
`EntityManager` is the primary interface for managing entity state and executing database operations in JPA:
*   **Data Manipulation**: Provides operations to persist (`persist`), update (`merge`), delete (`remove`), and retrieve (`find`) entities.
*   **Persistence Context**: Acts as a first-level cache managing entity instances between the application and the database. It automatically tracks changes within a transaction (Dirty Checking) and flushes updates to the database at the optimal time.

**Integration with Aspectran**: Aspectran automates `EntityManager` creation, transaction boundaries, and cleanup from start to finish using AOP.

### How It Works at a Glance (`EntityQuery` / `EntityManagerAgent` and `EntityManagerAdvice`)
If you are familiar with `@Transactional` + `EntityManager` in Spring, think of **`EntityQuery` (or `EntityManagerAgent`) as the AOP proxy entry point**, and **`EntityManagerAdvice` as the actual persistence-context and transaction manager**.

```mermaid
flowchart LR
    A["Web Request / Translet (Activity)"] --> B["Service"]
    B --> C["DAO / Repository"]
    C --> D["EntityQuery / EntityManagerAgent (@Advisable proxy)"]
    D -->|AOP interception| E["EntityManagerAdvice (open · tx · commit · rollback · close)"]
    E -->|Creates on demand| F["EntityManagerFactory / DataSource"]
```

1.  Application code in a DAO or Repository calls a method on `EntityQuery` (e.g., `DefaultEntityQuery`) or `EntityManager` (e.g., `DefaultEntityManagerAgent`).
2.  Because those methods carry `@Advisable`, Aspectran's AOP proxy intercepts the call and executes **`EntityManagerAdvice`**.
3.  `EntityManagerAdvice` opens and reuses a single `EntityManager` per `Activity`, begins a physical transaction on write operations, and automatically commits, rolls back, and closes resources when the `Activity` completes.

### Transaction Lifecycle (`Activity` Lifecycle and `EntityManagerAdvice`)
Aspectran's JPA transactions are integrated directly into the lifecycle of an **`Activity`** (`CoreActivity`, `InstantActivity`, etc.). By default, auto-registered transaction aspects target `JoinpointTargetType.ACTIVITY` (`order = 0`), maintaining a consistent persistence context and transaction across the entire `Activity`.

1.  **Initialization (Before)**: `EntityManagerAdvice` initializes transaction settings for the current context. By default, it applies **Lazy Opening**, deferring physical DB connection acquisition until the first database operation actually executes. *(If needed, call `super.open()` inside `@Before` to switch to **Eager Opening**.)*
2.  **Business Logic Execution (Logic)**: When the first database operation occurs, `EntityManager` is activated.
    *   Read-only queries reuse the open `EntityManager` without unnecessarily starting a physical `EntityTransaction`.
    *   Write operations (`persist`, `merge`, `remove`, `createQuery(CriteriaUpdate / CriteriaDelete)`, `insert`, `update`, `delete`, `executeUpdate`, `joinTransaction`, `getTransaction`) and transactional operations begin a physical `EntityTransaction` via `getTransactionalEntityManagerAdvice()` and `transactional()`.
    *   If `timeoutSeconds` is configured on `EntityManagerAdvice`, the standard Jakarta Persistence timeout hint (`jakarta.persistence.query.timeout`) is applied when opening `EntityManager`, and elapsed transaction time is checked—throwing `IllegalStateException` if expired.
3.  **Successful Completion (After)**: If no exception occurred, any active transaction is committed via `commit()`. However, if `rollbackOnly` (`setRollbackOnly()`) is set on `EntityManagerAdvice` or `EntityTransaction.getRollbackOnly()` is `true`, `rollback()` is automatically performed instead of `commit()`.
4.  **Exception Handling (Exception)**: If an exception occurs, any active transaction is immediately rolled back via `rollback()` to maintain data integrity.
5.  **Resource Cleanup (Finally)**: Any remaining active transaction is safely rolled back, and the `EntityManager` and its underlying connection are closed (`close()`). Even if an exception occurs during commit or rollback, the `finally` block prevents `EntityManager` resource leaks.

> 💡 **Caution (Activity AOP Caveats and `Activity.Mode.PROXY` Restriction)**\
> *   Because `Activity`-scoped AOP commits when a `Translet` completes without an uncaught exception, **if a controller catches a service exception in a `try-catch` block to forward or render an error view, isolate the service boundary using `@Transactional` or `JpaTransactionTemplate`**.\
> *   `AbstractEntityManagerProvider` throws `IllegalStateException` if a database operation is invoked directly inside a non-transactional `Activity.Mode.PROXY` context. When running JPA from background threads or startup hooks, wrap execution in `@Transactional`, `JpaTransactionTemplate`, or an `InstantActivity`.

### Supported JPA Providers (Hibernate & EclipseLink)
JPA is a specification that requires a concrete provider at runtime. Aspectran officially supports the two most widely used providers and offers a consistent transaction management experience regardless of which provider you choose:
*   **Hibernate**: The most widely adopted JPA implementation, offering rich features and a vast ecosystem. Recommended by default for Aspectran projects.
*   **EclipseLink**: The JPA reference implementation, strictly adhering to standard specifications and frequently used with Oracle databases or standards-focused environments. *(Includes `com.aspectran.jpa.eclipselink.logging.Slf4jSessionLogger` for SLF4J integration.)*

## 2. 5-Minute Quick Start: Dependencies and Minimal Setup

Here is the three-step flow to get JPA, QueryDSL, and automatic transactions running on a single database. Without writing any custom `EntityManagerAdvice` or `<aspect>` rules, you can **Add dependencies → Configure `DataSource` & `EntityManagerFactoryBean` → Register `DefaultEntityQuery` (or `DefaultEntityManagerAgent`) → Wire Entity/DAO/Service**.

### Dependencies

#### Core Integration Module
`aspectran-with-jpa` includes `jakarta.persistence-api` (`3.2.0`) as a transitive dependency:
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-jpa</artifactId>
    <version>${aspectran.version}</version> <!-- e.g., 9.10.0 -->
</dependency>
```

#### QueryDSL and Metamodel Generation Dependencies (When Using QueryDSL)
When using QueryDSL, add `querydsl-jpa` together with `querydsl-apt` (`jakarta` classifier) to generate Q-type metamodel classes. *(You can also pin `jakarta.persistence-api` `3.2.0` explicitly.)*
```xml
<!-- Jakarta Persistence API standard interfaces (included transitively by aspectran-with-jpa) -->
<dependency>
    <groupId>jakarta.persistence</groupId>
    <artifactId>jakarta.persistence-api</artifactId>
    <version>3.2.0</version>
</dependency>

<!-- QueryDSL JPA support -->
<dependency>
    <groupId>io.github.openfeign.querydsl</groupId>
    <artifactId>querydsl-jpa</artifactId>
    <version>7.8.2</version>
</dependency>

<!-- QueryDSL Q-Type annotation processor (Jakarta EE) -->
<dependency>
    <groupId>io.github.openfeign.querydsl</groupId>
    <artifactId>querydsl-apt</artifactId>
    <version>7.8</version>
    <classifier>jakarta</classifier>
    <scope>provided</scope>
</dependency>
```

#### JPA Provider and Optional Dependencies
Choose the JPA provider matching your project. To enable Bean Validation integration, include `hibernate-validator` so `EntityManagerFactoryBean` auto-detects and wires your `ValidatorFactory` bean.
```xml
<!-- Hibernate Core -->
<dependency>
    <groupId>org.hibernate.orm</groupId>
    <artifactId>hibernate-core</artifactId>
    <version>7.4.18.Final</version>
</dependency>

<!-- Or EclipseLink -->
<dependency>
    <groupId>org.eclipse.persistence</groupId>
    <artifactId>eclipselink</artifactId>
    <version>5.0.2</version>
</dependency>

<!-- Optional: Jakarta Bean Validation implementation -->
<dependency>
    <groupId>org.hibernate.validator</groupId>
    <artifactId>hibernate-validator</artifactId>
    <version>9.2.0.Final</version>
</dependency>
```

### Step 1: Configure `DataSource` and `EntityManagerFactoryBean`
[`EntityManagerFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-jpa/src/main/java/com/aspectran/jpa/EntityManagerFactoryBean.java) builds and registers a Jakarta Persistence 3.2 `PersistenceConfiguration`-based `EntityManagerFactory` in Java or XML without requiring `persistence.xml` (while still supporting `META-INF/persistence.xml` bootstrapping when needed).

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

<!-- 2. EntityManagerFactory (automatic entity scanning without persistence.xml) -->
<bean id="entityManagerFactory" class="com.aspectran.jpa.EntityManagerFactoryBean" lazyDestroy="true">
    <argument>app-pu</argument>
    <property name="provider">org.hibernate.jpa.HibernatePersistenceProvider</property>
    <property name="transactionType">RESOURCE_LOCAL</property>
    <property name="nonJtaDataSource">#{dataSource}</property>
    <property name="packagesToScan" type="array">
        <value>com.example.domain</value>
    </property>
    <property name="queryMonitorEnabled" valueType="boolean">true</property>
    <property name="properties" type="map">
        <entry name="hibernate.transaction.jta.platform">org.hibernate.engine.transaction.jta.platform.internal.NoJtaPlatform</entry>
    </property>
</bean>
```

#### `EntityManagerFactoryBean` Detailed Configuration Options

**1) Managed Class Scanning and Declarative Settings**
*   **Automatic Scanning**: Automatically scans packages specified in `packagesToScan` (or falls back to `BeanRegistry`'s `basePackages`) and registers all classes annotated with `@Entity`, `@MappedSuperclass`, `@Embeddable`, or `@Converter`.
*   **Explicit Registration**: Register entity classes directly via `managedClasses` or ORM mapping files via `mappingFiles`.
*   **Declarative Properties**: Configure `provider` (`providerClass`), `transactionType` (`PersistenceUnitTransactionType` or `"RESOURCE_LOCAL"` / `"JTA"`), `nonJtaDataSource` / `nonJtaDataSourceName`, `jtaDataSource` / `jtaDataSourceName`, `sharedCacheMode` (enum or string), `validationMode` (enum or string), and `properties` directly in XML or Java.
*   **`persistence.xml` Bootstrapping**: Set `usePersistenceXml` to `true` to build via `Persistence.createEntityManagerFactory(persistenceUnitName, properties)` using an existing `META-INF/persistence.xml`.

**2) Enterprise Auto-Configuration Features**
*   **Automatic Hibernate `ClassLoader` Binding (`autoConfigureHibernateClassLoader`, default `true`)**: When using Hibernate without an explicit `hibernate.classLoaders` property, automatically binds Aspectran's context `ClassLoader` to prevent dynamic class-loading `ClassCastException` issues.
*   **Bean Validation `ValidatorFactory` Auto-Detection (`autoDetectValidationFactory`, default `true`)**: When `validationMode != NONE` and no `validationFactory` is manually set, if a unique `jakarta.validation.ValidatorFactory` bean exists in the context, it is automatically wired to `jakarta.persistence.validation.factory` (`PersistenceConfiguration.VALIDATION_FACTORY`). You can also inject it explicitly via `setValidationFactory(...)`.
*   **Multi-Tenancy `TenantContext` Integration (`useTenantContext`, `defaultTenant`)**: Setting `useTenantContext = true` automatically registers a `TenantContext`-backed dynamic proxy on `hibernate.multi_tenant_identifier_resolver`.
*   **SQL Execution Monitor Integration (`queryMonitorEnabled`)**: When `true`, automatically registers a `hibernate.session_factory.statement_inspector` proxy for Hibernate or `eclipselink.session-event-listener` (`EclipseLinkQueryMonitorListener`) for EclipseLink so `JpaQueryMonitor` can capture executed SQL.
*   **JPA Auditing Auto-Wiring**: Auto-detects `auditingHandler`, `auditorAware`, and `dateTimeProvider` properties or matching beans in the context and binds them to `AuditingEntityListener`, safely unregistering the `ClassLoader` mapping on `destroy()`.

**3) Subclass Lifecycle Hooks and Provider-Specific Notes**
Subclasses can override the following hooks to customize vendor settings programmatically:
*   `configuration()`: Customize or supply a `PersistenceConfiguration` directly.
*   `preConfigure(Map<String, Object>)` / `preConfigure(PersistenceConfiguration)`: Customize JPA vendor properties before creating the `EntityManagerFactory`.
*   `postConfigure(EntityManagerFactory)`: Perform post-initialization work after the `EntityManagerFactory` is built.
*   **Hibernate**: Uses `HibernatePersistenceProvider` and `PersistenceUnitTransactionType.RESOURCE_LOCAL`, configuring `JdbcSettings.JAKARTA_NON_JTA_DATASOURCE`, `TransactionSettings.JTA_PLATFORM`, etc. (`hibernate.classLoaders` is configured automatically by default.)
*   **EclipseLink**: Configures non-JTA datasources, logging (`Slf4jSessionLogger`), and other vendor properties via `PersistenceUnitProperties`.

### Step 2: Register a Single-DB `DefaultEntityQuery` (or `DefaultEntityManagerAgent`)
In a standard single-database setup, simply registering `DefaultEntityQuery` (QueryDSL + JPA) or `DefaultEntityManagerAgent` (plain JPA without QueryDSL) automatically registers the specified `txAspect` during `initialize()`—no custom aspect class is required.

**Option A: Define in Java (Recommended)**
```java
package com.example.db;

import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.jpa.querydsl.DefaultEntityQuery;

@Component
@Bean(id = "entityQuery")
public class AppEntityQuery extends DefaultEntityQuery {

    public AppEntityQuery() {
        super("txAspect");
        // Optional when only one EntityManagerFactory exists in the context (required for multi-DB setups)
        // setEntityManagerFactoryBeanId("entityManagerFactory");
        // Optional: customize QueryDSL JPQLTemplates
        // setTemplates(JPQLTemplates.DEFAULT);
    }

}
```

**Option B: Define in XML**
```xml
<bean id="entityQuery" class="com.aspectran.jpa.querydsl.DefaultEntityQuery">
    <argument>txAspect</argument>
    <property name="targetBeanId">entityQuery</property>
    <property name="entityManagerFactoryBeanId">entityManagerFactory</property>
</bean>
```

### Step 3: Connect Entity, DAO (or Repository), and Service
Create an entity, a DAO injecting `EntityQuery` (or an `AbstractQuerydslRepository`), and a service that invokes it:

```java
// 1. Entity class
@Entity
public class Member {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;
    // getters & setters ...
}
```
```java
// 2. DAO implementation (injecting EntityQuery)
@Component
public class MemberDao {

    private final EntityQuery entityQuery;

    @Autowired
    public MemberDao(EntityQuery entityQuery) {
        this.entityQuery = entityQuery;
    }

    public void save(Member member) {
        entityQuery.persist(member);
    }

    public Member findById(Long id) {
        return entityQuery.find(Member.class, id);
    }
}
```
```java
// 3. Call from Service / Translet: automatic commit/rollback per Activity without transaction boilerplate
@Component
public class MemberService {

    private final MemberDao memberDao;

    @Autowired
    public MemberService(MemberDao memberDao) {
        this.memberDao = memberDao;
    }

    public Member registerAndFetch(String name) {
        Member member = new Member();
        member.setName(name);
        memberDao.save(member); // Physical transaction starts automatically on first write
        return memberDao.findById(member.getId()); // Shares the same persistence context; auto-commits when Activity ends
    }
}
```

> 💡 **That's all you need for a standard setup!**\
> Whenever a web request (`Translet`) or an `InstantActivity` invokes `MemberService.registerAndFetch()`, `EntityManagerAdvice` attached to `entityQuery` automatically opens the `EntityManager` and transaction, commits on normal completion or rolls back on exception, and closes resources.

## 3. QueryDSL Integration and Repository Abstractions

While standard JPA `EntityManager` is powerful, complex dynamic queries normally require string-based JPQL. Aspectran integrates **QueryDSL** directly at the engine level to overcome this limitation.

### Benefits of QueryDSL
1.  **Type Safety**: Queries are written in Java code rather than strings, catching syntax and schema errors at compile time.
2.  **Easy Dynamic Queries**: Complex conditional filters compose naturally using Java method calls.
3.  **Developer Productivity**: Full IDE autocompletion eliminates typos and speeds up query development.

### Aspectran's `EntityQuery` Interface
Aspectran provides **`EntityQuery`**, combining `EntityManager` with QueryDSL's `JPQLQueryFactory` in a single interface so you can freely use both standard JPA methods and fluent QueryDSL APIs:

```java
@Component
public class MemberDao {

    private final EntityQuery entityQuery;

    @Autowired
    public MemberDao(EntityQuery entityQuery) {
        this.entityQuery = entityQuery;
    }

    public Member findById(Long id) {
        // Single-entity lookup using standard JPA
        return entityQuery.find(Member.class, id);
    }

    public List<Member> findAllActive(String name) {
        // Type-safe dynamic query using QueryDSL
        QMember qMember = QMember.member;
        return entityQuery.selectFrom(qMember)
                .where(qMember.status.eq(Status.ACTIVE)
                       .and(qMember.name.contains(name)))
                .fetch();
    }

    public void save(Member member) {
        // Persist entity
        entityQuery.persist(member);
    }
}
```

> 💡 **Tip (Using Plain JPA Without QueryDSL)**\
> If you prefer plain JPA `EntityManager` without QueryDSL, configure an `EntityManager` bean via `DefaultEntityManagerAgent`, `RoutingEntityManagerAgent`, or `MultiDataSourceEntityManagerAgent` to get identical declarative and dynamic-routing transaction management.

### Standard JPA and QueryDSL Repository Abstractions
To avoid writing repetitive CRUD (`save`, `findById`, `deleteById`, pagination/sorting) across every DAO, Aspectran provides two base repository classes:
*   **[`AbstractJpaRepository<T, ID>`](https://github.com/aspectran/aspectran/blob/master/with-jpa/src/main/java/com/aspectran/jpa/repository/AbstractJpaRepository.java)** (`com.aspectran.jpa.repository`): Provides standard CRUD (`save` with automatic `persist`/`merge` detection, `saveAll`, `persist`, `merge`, `findById`, `getReferenceById`, `existsById`, `findAll()`, `findAll(Sort)`, `findAll(Pageable)`, `findAll(PageQuery)`, `count()`, `delete`, `deleteById`, `deleteAll`, `flush`, `clear`) and Criteria-based pagination/sorting.
*   **[`AbstractQuerydslRepository<T, ID>`](https://github.com/aspectran/aspectran/blob/master/with-jpa/src/main/java/com/aspectran/jpa/querydsl/support/AbstractQuerydslRepository.java)** (`com.aspectran.jpa.querydsl.support`): Extends `AbstractJpaRepository`, pairing `EntityQuery` with a QueryDSL Q-type `EntityPath<T>` to provide `selectFrom()`, `findOne(Predicate)`, `findAll(Predicate, Sort, ...)`, `findAll(Predicate, Pageable, ...)`, `findAll(Predicate, PageQuery, ...)`, `findSlice(Predicate, Pageable, ...)`, `count(Predicate)`, and `exists(Predicate)`.

```java
@Component
public class MemberRepository extends AbstractQuerydslRepository<Member, Long> {

    @Autowired
    public MemberRepository(EntityQuery entityQuery) {
        super(entityQuery, QMember.member);
    }

    public Page<Member> searchActive(String keyword, Pageable pageable) {
        QMember m = QMember.member;
        BooleanBuilder predicate = new BooleanBuilder(m.status.eq(Status.ACTIVE));
        if (keyword != null && !keyword.isBlank()) {
            predicate.and(m.name.containsIgnoreCase(keyword));
        }
        // Only permit sorting by id, name, or createdAt
        return findAll(predicate, pageable, "id", "name", "createdAt");
    }
}
```

## 4. Auto-Registration vs. Explicit Aspect Definition (`EntityManagerAdvice`)

### Automatic Aspect Registration (Recommended Default)
As shown in Section 2, registering `DefaultEntityQuery` or `DefaultEntityManagerAgent` automatically creates and registers the specified `txAspect` via `EntityManagerAdviceRegister` during `initialize()` if no explicit aspect with that ID exists.

### Explicit Aspect Definition
When you need full programmatic control over session opening strategies (Lazy vs. Eager), timeouts (`setTimeoutSeconds`), or custom pointcuts, subclass `EntityManagerAdvice` directly:

```java
@Component
@Scope(ScopeType.PROTOTYPE)
@Bean(lazyDestroy = true)
@Aspect(id = "txAspect", order = 0)
@Joinpoint(pointcut = "+: **@entityQuery")
public class SampleTxAspect extends EntityManagerAdvice {

    @Autowired
    public SampleTxAspect(@Qualifier("entityManagerFactory") EntityManagerFactory factory) {
        super(factory);
    }

    @Before
    public void before() {
        // Required: activates the transaction Advice for the Activity.
        // Option 1: Lazy opening (leave empty - opens on first DB operation)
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
        // Note: super.close(true) is available when forced closure is needed
    }
}
```

> 💡 **Caution (`@Scope(ScopeType.PROTOTYPE)` Required and Custom Aspect Compatibility)**\
> `EntityManagerAdvice` holds per-request (`Activity`) stateful fields (`entityManager`, `arbitrarilyClosed`, `transactional`, `rollbackOnly`). Therefore, any aspect bean extending `EntityManagerAdvice` **must be declared with `@Scope(ScopeType.PROTOTYPE)`** (`scope="prototype"` in XML) to avoid cross-thread state corruption. You can also define `<aspect>` and `EntityManagerAdvice` in XML, or use lazy factory resolution via the `EntityManagerAdvice` constructor or `setEntityManagerFactorySupplier(...)`.\
> Even when you define a custom `<aspect>` or `@Aspect` class so that `txAspectId` already exists in `AspectRuleRegistry`, `AbstractEntityManagerProvider` still invokes `EntityManagerAdviceRegister.registerTransactionSupport()` during initialization to register the `TransactionContext` advice factory and `JpaTransactionalInterceptor`, and tracks activity-level advices via `TransactionContext.trackAdviceIfAbsent(...)`. Thus, `@Transactional` and `JpaTransactionTemplate` continue to work seamlessly alongside custom aspects.

### Pointcut Pattern Examples
Aspectran pointcuts use `+:` (include) and `-:` (exclude) prefixes following the `transletPattern@beanOrClassPattern^methodPattern` structure:
*   **By Bean ID**: `+: **@entityQuery`
*   **By Class/Interface**: `+: **@class:com.example.repository.*Repository`
*   **By Package**: `+: **@class:com.example.service.**`

> 💡 **Note (`@Advisable` Annotation)**\
> Built-in methods on `EntityQuery` and `EntityManagerAgent` are already annotated with `@Advisable`. If you target custom service or repository classes/beans (`*Repository`, `com.example.service.**`) directly with a pointcut, annotate the intercepted methods with **`@Advisable`** (or `@Async`) so Aspectran's bean proxy can intercept them.
>
> Within the same `Activity`, Aspectran JPA shares and reuses the active `EntityManager` and `EntityTransaction` via `EntityManagerAdvice` (checking `!transactional` before starting a transaction), preserving a consistent persistence context across nested service/DAO calls.

## 5. Declarative `@Transactional` vs. Fine-Grained Control with `@Hint`

Aspectran JPA provides both service/method-level **`@Transactional`** (`com.aspectran.jpa.tx.Transactional`) and execution-intent hints via **`@Hint(type = "transactional", ...)`**. The two annotations have distinct responsibilities depending on whether a **new transaction boundary is opened**.

### Service/Method-Level Declarative Transactions (`@Transactional`)
[`@Transactional`](https://github.com/aspectran/aspectran/blob/master/with-jpa/src/main/java/com/aspectran/jpa/tx/Transactional.java) can be placed on service classes or individual methods to establish an **independent transaction boundary backed by a lightweight `TransactionScope`**. `EntityManagerAdviceRegister` (and `registerTransactionSupport()` for custom aspects) automatically registers `JpaTransactionalInterceptor` (`BeanMethodInterceptor`) on the `ActivityContext`, so no extra XML aspect setup is required.

*   **Isolation from Controller `try-catch`**: Commits when the method returns normally and rolls back immediately when an exception is thrown. Even if a controller catches the exception to forward or render an error view, partial writes inside the `@Transactional` method are never committed.
*   **Works Without an Active `Activity`**: Uses a ThreadLocal `TransactionScope` without instantiating an `InstantActivity`, so it runs seamlessly in schedulers, batch jobs, and unit tests outside HTTP requests.
*   **Supported Attributes**:
    *   `propagation`: `TransactionPropagation` (`REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`)
    *   `readOnly`: Enables read-only mode (`FlushModeType.COMMIT`, vendor read-only hints, write guard, and replica routing priority; default `false`)
    *   `timeoutSeconds`: Transaction and query timeout in seconds (default `-1`)
    *   `rollbackFor` / `noRollbackFor`: Custom rollback/commit exception rules including checked exceptions

```java
@Component
@Bean("memberService")
public class MemberService {

    private final EntityQuery entityQuery;

    @Autowired
    public MemberService(EntityQuery entityQuery) {
        this.entityQuery = entityQuery;
    }

    @Transactional
    public void registerMember(Member member, Profile profile) {
        entityQuery.persist(member);
        entityQuery.persist(profile);
        // If a constraint violation at flush/commit or a runtime exception occurs,
        // registerMember() rolls back immediately even if the controller catches the exception.
    }

    @Transactional(readOnly = true, timeoutSeconds = 5)
    public List<Member> findAllActive() {
        return entityQuery.selectFrom(QMember.member).fetch();
    }

    @Transactional(propagation = TransactionPropagation.REQUIRES_NEW)
    public void writeAuditLog(OrderAuditLog log) {
        entityQuery.persist(log);
    }
}
```

> ⚠️ **Caution (Intra-Bean Self-Invocation)**\
> Because `@Transactional` operates through Aspectran's bean proxy (`BeanMethodInterceptor`), calling `this.otherMethod()` within the same class bypasses the proxy and does not apply `@Transactional`. When you need a new propagation boundary (such as `REQUIRES_NEW`) or block-level demarcation inside the same bean, use `JpaTransactionTemplate` (Section 6).

### Fine-Grained Control with `@Hint`

Alongside naming-based routing, Aspectran's `@Hint` annotation lets you attach read-only constraints, query routing hints, and multi-datasource target keys directly to methods without opening a new transaction boundary.

```java
@Component
public class MemberService {

    private final EntityQuery entityQuery;

    @Autowired
    public MemberService(EntityQuery entityQuery) {
        this.entityQuery = entityQuery;
    }

    @Hint(type = "transactional", value = "readOnly: true")
    public List<Member> getMembers() {
        // Under RoutingEntityQuery, both select* and createQuery* route to the Replica,
        // and @Hint(readOnly: true) throws IllegalStateException if any write or lock
        // operation is attempted within this context.
        return entityQuery.select(qMember).from(qMember).fetch();
    }

    @Hint(type = "transactional", value = "target: tenantA")
    public List<Member> findTenantAMembers() {
        // Targets the 'tenantA' EntityManagerFactory under MultiDataSourceEntityQuery
        return entityQuery.selectFrom(qMember).fetch();
    }
}
```

### How `@Hint(type = "transactional", value = "readOnly: true")` Works
1.  **Write/Lock Guard (`assertNotReadOnly()`)**: Immediately throws `IllegalStateException` if any mutating or locking method is called while the hint is active:
    *   `EntityManager` write/lock methods: `persist`, `merge`, `remove`, `lock`, `refresh`, `createQuery(CriteriaUpdate / CriteriaDelete)`, `joinTransaction`
    *   QueryDSL (`EntityQuery`) write methods: `insert`, `update`, `delete`
    *   Native/named queries (`createQuery`, etc.) that attempt `executeUpdate()` or trigger `transactional()` on a read-only `EntityManagerAdvice`
2.  **`RoutingEntityQuery` / `RoutingEntityManagerAgent` Query Routing**: When no Primary session is open yet and `@Hint(type = "transactional", value = "readOnly: true")` is active, even JPA query factory methods whose names don't indicate read/write intent (`createQuery*`, `createNamedQuery*`, `createNativeQuery*`) route to the Replica advice.
3.  **Engine-Level Optimization**: When `readOnly = true` is configured on `EntityManagerAdvice` (e.g., Replica advice or `@Transactional(readOnly = true)` / `JpaTransactionTemplate` read-only definitions), entering `transactional()` is blocked, and opening the `EntityManager` automatically applies `FlushModeType.COMMIT` and vendor read-only hints (`org.hibernate.readOnly = true`, `eclipselink.read-only = true`) to reduce dirty-checking overhead.

### Comparing `@Transactional`, `@Hint(type = "transactional", ...)`, and `JpaTransactionTemplate`

| Aspect | `@Transactional` | `@Hint(type = "transactional", ...)` | `JpaTransactionTemplate` |
| :--- | :--- | :--- | :--- |
| **Opens Transaction Boundary** | **Yes** (method-level lightweight `TransactionScope`) | **No** (attaches hint metadata to an existing `Activity` or outer boundary) | **Yes** (block-level lightweight `TransactionScope`) |
| **Isolated from Controller `try-catch`** | **Yes** (commits/rolls back on method exit) | Under outer `Activity` AOP, catching exceptions in the controller can still commit | **Yes** (commits/rolls back on block exit) |
| **Works Without Active `Activity`** | Yes (via `TransactionScope`) | No (requires `Activity` hint stack) | Yes (via `TransactionScope`) |
| **Best Fit / Primary Purpose** | **Standard transaction demarcation on Services** (`propagation`, `readOnly`, `timeoutSeconds`, `rollbackFor`) | Write guards without opening a scope, `propagated = false` isolation, `target`/`tenant` routing keys, custom aspect hooks | Isolating external I/O, intra-bean `REQUIRES_NEW`, **explicit code-block control** |

> 💡 **Recommended Usage**\
> Use **`@Transactional` as the standard choice** for transaction control (`readOnly`, `timeoutSeconds`, propagation, and rollback rules) on service methods. Reserve **`@Hint(type = "transactional", ...)`** for specifying routing targets (`target`/`tenant`), applying a lightweight read-only guard without opening a new transaction scope, or passing hints to custom `Activity` aspects.

## 6. Programmatic Transaction Boundaries (`JpaTransactionTemplate`)

While `Activity`-scoped AOP transactions are ideal for sharing one persistence context across a web request, enterprise workloads often require **explicit transaction boundaries at service or code-block granularity**:
*   Committing short DB transactions before/after slow external HTTP API calls or file I/O so DB connections are not held open
*   Committing audit logs or failure records independently (**`REQUIRES_NEW`**) regardless of whether the main transaction rolls back
*   Starting explicit transactions from background threads or outside an `Activity`
*   Rolling back on checked `Exception`s or excluding specific business exceptions from rollback (`rollbackFor` / `noRollbackFor`)

For these scenarios, `com.aspectran.jpa.tx` provides **`JpaTransactionTemplate`**, which extends `InstantActivitySupport` while managing boundaries through **`TransactionContext`'s lightweight ThreadLocal `TransactionScope` stack** without instantiating a new `InstantActivity` per call.

### Supported Propagation Modes (`TransactionPropagation`)

| Propagation Mode | When an Existing Transaction Exists | When No Transaction Exists | Description |
| :--- | :--- | :--- | :--- |
| `REQUIRED` (default) | Joins the current transaction | Creates a new lightweight `TransactionScope` boundary | Standard default propagation |
| `REQUIRES_NEW` | Suspends the outer transaction and starts a new independent `TransactionScope` | Creates a new lightweight `TransactionScope` boundary | Used for audit logs or independent commits |
| `SUPPORTS` | Joins the current transaction | Executes non-transactionally | Flexible for read-only utility methods |
| `NOT_SUPPORTED` | Suspends the outer transaction and executes non-transactionally | Executes non-transactionally | Avoids holding DB connections across slow external API waits |
| `MANDATORY` | Joins the current transaction | Throws `IllegalStateException` | Enforces that callers already have an active transaction |
| `NEVER` | Throws `IllegalStateException` | Executes non-transactionally | Ensures a method never runs inside a transaction |

### `TransactionDefinition` and `TransactionStatus`

*   `TransactionDefinition`: Immutable configuration created via `defaults()`, `readOnly()`, `requiresNew()`, or `TransactionDefinition.builder()`:
    *   `propagation(TransactionPropagation)`: Sets propagation behavior
    *   `readOnly(boolean)`: Enables read-only hints on new boundaries (does not fail when joining an existing writable transaction)
    *   `timeoutSeconds(int)`: Sets transaction and query timeout in seconds
    *   `rollbackFor(...)` / `noRollbackFor(...)`: Resolves rollback behavior by comparing exception inheritance depth (closest match wins); defaults to rolling back on `RuntimeException`/`Error` and committing on checked exceptions
*   `TransactionStatus`: Passed to callbacks (`TransactionCallback<T>` or `Consumer<TransactionStatus>`):
    *   `isNewTransaction()`: Whether a new transaction boundary was started
    *   `isReadOnly()`: Whether the current context is read-only
    *   `setRollbackOnly()` / `isRollbackOnly()`: Marks the transaction to roll back even on normal return
    *   `flush()`: Immediately flushes the open `EntityManager` for the current boundary

> 💡 **Tip (`TransactionContext` and Convenient `rollbackOnly` APIs)**\
> `JpaTransactionTemplate` and `@Transactional` track both physical transactions and **logical `REQUIRED` / `REQUIRES_NEW` boundaries** via `TransactionContext`'s ThreadLocal `TransactionScope` stack. Thus, even before any SQL runs under Lazy Opening, `MANDATORY` and `NEVER` behave consistently inside a `REQUIRED` block, and configuring `setExceptionTranslator(...)` translates flush/commit-time exceptions into `JpaDataAccessException`.
>
> When business logic needs to mark a transaction rollback-only without throwing an exception, the following convenience APIs work uniformly across `@Transactional`, `JpaTransactionTemplate`, and `Activity` AOP:
> *   `TransactionStatus.setRollbackOnly()` (inside `JpaTransactionTemplate` callbacks)
> *   `JpaTransactionTemplate.setRollbackOnly()` / `isRollbackOnly()`
> *   `EntityManagerProvider.setRollbackOnly()` / `isRollbackOnly()` (called directly on injected `DefaultEntityQuery` or `DefaultEntityManagerAgent`)
> *   `TransactionContext.setRollbackOnly()` / `setRollbackOnly(ActivityContext)` / `isRollbackOnly()` (called directly inside `@Transactional` methods)

### Usage Example
```java
@Component
public class OrderService {

    private final JpaTransactionTemplate txTemplate;
    private final EntityQuery entityQuery;

    @Autowired
    public OrderService(JpaTransactionTemplate txTemplate, EntityQuery entityQuery) {
        this.txTemplate = txTemplate;
        this.entityQuery = entityQuery;
    }

    public Order placeOrder(OrderRequest req) {
        // 1. Short transaction: deduct inventory, create order, commit, and release connection immediately
        Order order = txTemplate.execute(status -> {
            Order created = Order.create(req);
            entityQuery.persist(created);
            return created;
        });

        // 2. Call external payment gateway outside any DB transaction
        try {
            paymentGateway.charge(order);
        } catch (PaymentException ex) {
            // 3. Persist failure audit log independently via REQUIRES_NEW
            TransactionDefinition requiresNewDef = TransactionDefinition.builder()
                    .propagation(TransactionPropagation.REQUIRES_NEW)
                    .timeoutSeconds(5)
                    .build();
            txTemplate.executeWithoutResult(requiresNewDef, status ->
                    entityQuery.persist(OrderAuditLog.failed(order.getId(), ex.getMessage())));
            throw ex;
        }
        return order;
    }
}
```

## 7. Multiple `EntityManagerFactory` Instances and Enterprise Routing

### Multiple `EntityManagerFactory` Setup
When connecting to multiple databases simultaneously, explicitly specify which `EntityManagerFactory` bean each `EntityQuery` (or `EntityManagerAgent`) should use:

```java
@Component
@Bean(id = "secondEntityQuery")
public class SecondEntityQuery extends DefaultEntityQuery {
    public SecondEntityQuery() {
        super("secondTxAspect");
        // Explicitly bind the target EntityManagerFactory bean ID
        setEntityManagerFactoryBeanId("secondEntityManagerFactory");
    }
}
```

If two or more `EntityManagerFactory` beans exist in the container and `setEntityManagerFactoryBeanId(...)` is omitted, initialization throws `IllegalStateException` (`No unique EntityManagerFactory bean found`).

### Dynamic Routing (Read-Write Splitting, Replica Pooling, and Failover)
When separating Primary (read-write) and Replica (read-only) databases for high availability, `RoutingEntityQuery` and `RoutingEntityManagerAgent` automatically route calls based on method naming patterns and `@Hint` metadata:

```java
@Component
@Bean(id = "entityQuery")
public class AppEntityQuery extends RoutingEntityQuery {
    public AppEntityQuery() {
        // (Primary aspect ID, Replica aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
        setEntityManagerFactoryBeanId("primaryEmf");
        // Specify a single replica or a pool of multiple replicas
        setReplicaEntityManagerFactoryBeanIds("replica1Emf", "replica2Emf");
        setFallbackToPrimaryOnReplicaUnavailable(true); // defaults to true
    }
}
```

#### Routing Rules and Behavior
*   **Routing Priority (Read-Your-Own-Writes Guarantee)**:
    1.  If the **Primary session is already open (`isOpen()`)** in the current `Activity`, subsequent read operations reuse the Primary session to guarantee read-your-own-writes consistency.
    2.  If `@Hint(type = "transactional", value = "readOnly: true")` is active and Primary is not yet open, even general query methods (`createQuery*`, `createNamedQuery*`, `createNativeQuery*`) select the Replica advice.
    3.  For read/management operations, if a Replica session is already open, it is reused.
    4.  When neither is open, routing follows the method's read-only vs. primary pattern.
    5.  For write operations (`getTransactionalEntityManagerAdvice()`), Primary is always preferred over Replica even if not yet open (throwing an exception if `@Hint(readOnly: true)` is active).
*   **Auto-Detected Method Patterns**:
    *   `RoutingEntityQuery` default read-only patterns: `find*`, `getReference*`, `select*`, `from*`, `query*` (including QueryDSL's `select`, `selectDistinct`, `selectOne`, `selectZero`, `selectFrom`, `from`, `query`).
    *   `RoutingEntityManagerAgent` (plain JPA) default read-only patterns: `find*`, `getReference*` (management methods like `close`, `isOpen`, `getCriteriaBuilder`, `getMetamodel` in `MANAGEMENT_METHOD_PATTERNS` are excluded from the Primary aspect).
    *   Customize read-only patterns via `setReadOnlyMethodPatterns(...)` (e.g., `find*`, `select*`, `search*`).

#### Single Replica vs. Replica Pooling and Primary Fallback
*   **Automatic Factory Binding**: When `primaryTxAspect` and `replicaTxAspect` are not explicitly defined, `initialize()` registers them automatically. Configuring `setReplicaEntityManagerFactoryBeanId(...)` or `setReplicaEntityManagerFactoryBeanIds(...)` creates a `readOnly = true` Replica advice targeting those factories (or shares `entityManagerFactoryBeanId` if neither is set).
*   **Round-Robin Load Balancing**: When multiple replica bean IDs are set in `replicaEntityManagerFactoryBeanIds`, requests are distributed round-robin using an `AtomicInteger` counter.
*   **Failover and Primary Fallback**: If a selected replica `EntityManagerFactory` is closed (`!emf.isOpen()`) or cannot be resolved, it fails over to another healthy replica. If all replicas are unavailable, it falls back to the Primary `EntityManagerFactory` when `fallbackToPrimaryOnReplicaUnavailable` is `true` (default), or throws an exception when `false`.

### Multi-Datasource and Multi-Tenancy Routing
For **Database-per-Tenant**, **horizontal sharding**, or **domain-partitioned datasources**, use **`MultiDataSourceEntityManagerAgent`** (plain JPA) or **`MultiDataSourceEntityQuery`** (JPA + QueryDSL).

#### Runtime Routing Key Resolution Priority
When opening an `EntityManager` for an `Activity`, `RoutingKeyResolver` resolves the target key in the following order (`AbstractEntityManagerProvider.resolveDefaultRoutingKey`):
1.  `@Hint(type = "transactional", value = "target: <key>")` or `"tenant: <key>"`
2.  `@Hint(type = "routing", value = "key: <key>")`
3.  `TenantContext.getCurrentTenant()` (ThreadLocal tenant context)

You can also plug in a custom `RoutingKeyResolver` via `setRoutingKeyResolver(...)` to extract keys from HTTP headers, sessions, or user contexts. When a key is `null` or unmapped, `lenientFallback` (default `true`) falls back to `entityManagerFactoryBeanId`, whereas `false` throws `IllegalStateException`.

#### Using ThreadLocal `TenantContext`
`TenantContext` provides static utilities for safely binding and restoring tenant identifiers on the current thread:
*   `TenantContext.setCurrentTenant(String)` / `getCurrentTenant()` / `clear()`
*   `TenantContext.executeWithTenant(String tenantId, Supplier<T> action)` and `runWithTenant(String tenantId, Runnable action)`: Automatically restores any previous tenant in a `finally` block even across nested calls, preventing thread leaks.

```xml
<!-- XML configuration example for N-way tenant DB routing -->
<bean id="multiTenantQuery" class="com.aspectran.jpa.querydsl.routing.MultiDataSourceEntityQuery">
    <argument>multiTenantQueryTxAspect</argument>
    <property name="targetBeanId">multiTenantQuery</property>
    <property name="entityManagerFactoryBeanId">defaultEmf</property>
    <property name="targetEntityManagerFactoryBeanIds" type="map">
        <entry name="tenantA">tenantAEmf</entry>
        <entry name="tenantB">tenantBEmf</entry>
    </property>
    <property name="lenientFallback" valueType="boolean">true</property>
</bean>
```

#### Integration with Hibernate Schema/Discriminator Multi-Tenancy
For **Schema-per-Tenant** or **discriminator column (`@TenantId`)** multi-tenancy inside a **single `EntityManagerFactory`**, simply enable `useTenantContext` and `defaultTenant` on `EntityManagerFactoryBean`:

```xml
<bean id="entityManagerFactory" class="com.aspectran.jpa.EntityManagerFactoryBean" lazyDestroy="true">
    <argument>shared-pu</argument>
    <property name="nonJtaDataSource">#{dataSource}</property>
    <property name="useTenantContext" valueType="boolean">true</property>
    <property name="defaultTenant">public</property>
</bean>
```
`EntityManagerFactoryBean` automatically binds a dynamic Hibernate `CurrentTenantIdentifierResolver` proxy to `hibernate.multi_tenant_identifier_resolver` via `TenantContext.createHibernateTenantIdentifierResolver(defaultTenant, classLoader)`, integrating `TenantContext.runWithTenant(...)` with Hibernate without compile-time Hibernate coupling.

## 8. JPA Auditing and Consistent Exception Translation

### JPA Auditing (`com.aspectran.jpa.auditing`)
Automatically populates common **`createdAt`, `createdBy`, `updatedAt`, and `updatedBy`** fields whenever entities are persisted or updated, without manual setter calls in service code. `com.aspectran.jpa.auditing` provides lightweight auditing built on standard `@EntityListeners`.

*   **Field Annotations**: `@CreatedDate`, `@LastModifiedDate`, `@CreatedBy`, `@LastModifiedBy`
*   **Supported Temporal Types**: `Instant`, `LocalDateTime`, `LocalDate`, `LocalTime`, `OffsetDateTime`, `ZonedDateTime`, `java.util.Date`, `java.sql.Timestamp`
*   **Strategy Interfaces**:
    *   `AuditorAware<T>`: Implements `Optional<T> getCurrentAuditor()` to return the current user or system identifier
    *   `DateTimeProvider`: Implements `Optional<TemporalAccessor> getNow()` to supply timestamps (defaults to `Instant.now()`; injectable with a fixed clock in tests)
*   **Listener & Handler**: `AuditingEntityListener` (`@PrePersist`, `@PreUpdate`), `AuditingHandler` (`setModifyOnCreation(true/false)`, metadata caching)

#### Step-by-Step Usage Example

**1) Define a Shared `@MappedSuperclass` and `AuditorAware` Bean**
```java
// 1. Common auditing superclass inherited by domain entities
@MappedSuperclass
@EntityListeners(AuditingEntityListener.class)
public abstract class BaseAuditEntity {

    @CreatedDate
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;

    @CreatedBy
    private String createdBy;

    @LastModifiedBy
    private String updatedBy;
    // getters ...
}

// 2. Register an AuditorAware bean (auto-detected by EntityManagerFactoryBean)
@Component
@Bean("auditorAware")
public class CurrentUserAuditorAware implements AuditorAware<String> {
    @Override
    public Optional<String> getCurrentAuditor() {
        return Optional.ofNullable(UserContext.getCurrentUsername());
    }
}
```

**2) Extend in Entities and Use Naturally in Services**
```java
@Entity
public class Document extends BaseAuditEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String title;
    // getters & setters ...
}

// @PrePersist / @PreUpdate automatically populates auditing fields without manual setters
Document doc = new Document();
doc.setTitle("New Document");
entityQuery.persist(doc);
```

*   **Auto-Binding & Practical Notes**: Whenever an `AuditorAware` (or `AuditingHandler`, `DateTimeProvider`) bean exists in the context or is set via `EntityManagerFactoryBean.setAuditorAware(...)`, `EntityManagerFactoryBean` binds it to the current `ClassLoader` via `AuditingEntityListener.registerHandler(...)` and cleans up on shutdown. Even without user tracking, `@CreatedDate` and `@LastModifiedDate` are recorded automatically using the system clock. *(Because `AuditingHandler.modifyOnCreation` defaults to `true`, `updatedAt` and `updatedBy` are also set on initial insert; register an `AuditingHandler` bean with `setModifyOnCreation(false)` if you want them left `null` on creation.)*

### Consistent Exception Translation (`com.aspectran.jpa.exception`)
Different JPA providers (Hibernate, EclipseLink) and JDBC drivers (H2, MySQL, PostgreSQL, Oracle) throw different exceptions and `SQLState` codes for the same database errors. `com.aspectran.jpa.exception` normalizes them into a single semantic unchecked hierarchy.

#### `JpaDataAccessException` Hierarchy
*   `JpaDataAccessException` (base abstract runtime exception)
    *   `JpaOptimisticLockingException`: Optimistic locking conflicts (`OptimisticLockException`, Hibernate `StaleStateException`, etc.)
    *   `JpaPessimisticLockingException`: Pessimistic locking/deadlocks (`PessimisticLockException`, `LockTimeoutException`, Hibernate `LockAcquisitionException`, `SQLState` `40001`/`40P01`)
    *   `JpaDataIntegrityViolationException`: Unique/FK/Not-Null and Bean Validation violations (`EntityExistsException`, Hibernate `ConstraintViolationException`, `DataException`, EclipseLink `IntegrityException`, `jakarta.validation.ConstraintViolationException`, `SQLState` `23xxx`/`22xxx`)
    *   `JpaEntityNotFoundException`: Entity or single result not found (`EntityNotFoundException`, `NoResultException`)
    *   `JpaNonUniqueResultException`: Multiple rows returned when expecting one (`NonUniqueResultException`)
    *   `JpaQueryTimeoutException`: Query timeouts (`QueryTimeoutException`, Hibernate `QueryTimeoutException`, `SQLState` `HYT00`/`57014`)
    *   `JpaSystemException`: Other `PersistenceException`s not matching the categories above

#### Using `DefaultPersistenceExceptionTranslator`
*   **Direct Execution**: `DefaultPersistenceExceptionTranslator.INSTANCE.execute(...)` or `translateExceptionIfPossible(ex)`
*   **With `JpaTransactionTemplate`**: Calling `txTemplate.setExceptionTranslator(DefaultPersistenceExceptionTranslator.INSTANCE)` translates exceptions thrown both during business logic and **lazily on `commit()` / flush**, converting constraint violations consistently into `JpaDataIntegrityViolationException`.

```java
// 1. Wrap a standalone call in provider-neutral exception translation
try {
    DefaultPersistenceExceptionTranslator.INSTANCE.execute(() -> {
        memberRepository.save(member);
        return null;
    });
} catch (JpaDataIntegrityViolationException ex) {
    throw new DuplicateEmailException("Email is already registered.", ex);
}

// 2. Configure globally on JpaTransactionTemplate (translates deferred flush/commit exceptions too)
txTemplate.setExceptionTranslator(DefaultPersistenceExceptionTranslator.INSTANCE);
```

## 9. Pagination · Safe Dynamic Sorting · Bulk Batching · Result Streaming

### Pagination and Safe Dynamic Sorting (`com.aspectran.jpa.repository` & `com.aspectran.jpa.querydsl.support`)
Depending on your application architecture, `aspectran-with-jpa` provides **two complementary pagination styles (`PageQuery` vs. `PageRequest`/`Page`/`Slice`)** that you can choose between or convert between freely.

*   **Web-Centric All-in-One Context (`PageQuery`)**:
    *   `PageQuery.of(translet, 10)` safely parses one-based `page` and `size` parameters directly from the `Translet` (falling back gracefully on non-numeric or invalid input).
    *   Chain `withParam("name", value)` for search filters and `withSort(Sort)` for sorting.
    *   Pass directly to `AbstractJpaRepository.findAll(pageQuery)`, `AbstractQuerydslRepository.findAll(predicate, pageQuery, allowedSortProperties)`, or `QuerydslPagingSupport.fetch(contentQuery, countQuery, pageQuery, ...)` to **skip unnecessary `COUNT` queries automatically**, populate `totalElements` and `totalPages`, and return `List<T>`. *(Converts to zero-based `Page<T>` anytime via `toPageable()`, `toPage(content)`, or `fetchPage(...)`.)*
*   **Immutable Zero-Based Domain Models (`Sort`, `Pageable`, `PageRequest`, `Slice`, `Page`)**:
    *   `Sort` (`Sort.by(...)`, `Sort.Order`, `Sort.Direction`, `NullHandling` (`NATIVE`, `NULLS_FIRST`, `NULLS_LAST`), `unsorted()`)
    *   `Pageable` and `PageRequest` (`PageRequest.of(page, size)`, `PageRequest.of(page, size, sort)`, `PageRequest.unpaged()`)
    *   `Slice<T>`: Infinite-scroll/load-more model fetching `pageSize + 1` rows to detect `hasNext()` without running a `COUNT` query.
    *   `Page<T>`: Extends `Slice<T>` with `totalElements` and `totalPages`; `Page.of(content, pageable, totalSupplier)` **automatically skips unnecessary `COUNT` queries** on a partial first or last page.
*   **Safe Dynamic Sorting (`QuerydslSortSupport` / `QuerydslPagingSupport`)**: Prevents arbitrary entity paths or internal association properties from being exposed via HTTP sort parameters by enforcing an **allowed property allowlist (`allowedSortProperties`)** or an **explicit `Map<String, ComparableExpressionBase<?>>` mapping (`sortMappings`)**, throwing `IllegalArgumentException` on unpermitted properties.

#### Comparison and When to Use Each Style

| Aspect | `PageQuery` Style | `PageRequest` + `Page` / `Slice` Style |
| :--- | :--- | :--- |
| **Page Numbering** | **1-based** (`1, 2, ...`, matches web UI directly) | **0-based** (`0, 1, ...`, matches Spring Data JPA) |
| **Mutability** | **Mutable context** (holds `params` + result totals together) | **Immutable models** (separates `Pageable` request from `Page`/`Slice` result) |
| **`Translet` Parsing** | Built-in `PageQuery.of(translet, 10)` | Parsed in controller to construct `PageRequest.of(...)` |
| **Repository Return Type** | `List<T>` (updates `totalElements`/`totalPages` on `PageQuery`) | `Page<T>` or `Slice<T>` (bundles content and metadata together) |
| **Best Fit** | **Server-rendered web pages** (JSP/Thymeleaf) & rapid CRUD | **REST APIs (JSON responses)**, **infinite scroll (`Slice`)**, Spring Data-style domain layers |

> 💡 **Tip**: Even when starting from `PageQuery`, calling `pageQuery.toPageable()` or `pageQuery.fetchPage(...)` converts seamlessly into an immutable `Page<T>`.

#### Pagination & Safe Sorting Examples

**1) Web Request (`Translet`) + `PageQuery` Style (Server-Rendered Web UIs)**
```java
// Controller / Activity
@Request("/members")
@Dispatch("member/MemberList")
@Action("memberList")
public List<Member> listMembers(Translet translet, String keyword) {
    PageQuery pageQuery = PageQuery.of(translet, 10)
            .withSort(Sort.by(Sort.Direction.DESC, "createdAt"));
    translet.setAttribute("pageInfo", pageQuery); // View reads ${pageInfo.number} (1-based) and ${pageInfo.totalPages}
    return memberRepository.searchActive(keyword, pageQuery);
}

// Repository (extending AbstractQuerydslRepository)
public List<Member> searchActive(String keyword, PageQuery pageQuery) {
    QMember m = QMember.member;
    BooleanBuilder predicate = new BooleanBuilder(m.status.eq(Status.ACTIVE));
    if (keyword != null && !keyword.isBlank()) {
        predicate.and(m.name.containsIgnoreCase(keyword));
    }
    // Enforces allowed sort properties and skips COUNT query on partial pages
    return findAll(predicate, pageQuery, "id", "name", "createdAt");
}
```

**2) `PageRequest` + `Page` / `Slice` + Explicit Sort Mappings**
```java
private static final Map<String, ComparableExpressionBase<?>> SORT_MAPPINGS = Map.of(
        "id", QMember.member.id,
        "memberName", QMember.member.name,
        "createdAt", QMember.member.createdAt
);

// 1. Page query using explicit sort mappings
public Page<Member> searchActivePage(String keyword, Pageable pageable) {
    QMember m = QMember.member;
    BooleanBuilder predicate = new BooleanBuilder(m.status.eq(Status.ACTIVE));
    if (keyword != null && !keyword.isBlank()) {
        predicate.and(m.name.containsIgnoreCase(keyword));
    }
    return findAll(predicate, pageable, SORT_MAPPINGS);
}

// 2. Infinite scroll (Slice) query fetching pageSize + 1 without COUNT(*)
public Slice<Member> getMemberFeed(Pageable pageable) {
    return findSlice(QMember.member.status.eq(Status.ACTIVE), pageable, "id", "createdAt");
}
```

### Bulk Batching and Result Streaming (`com.aspectran.jpa.batch`)
For ordinary web requests (a few to dozens of entities), `EntityQuery`, `PageQuery`, and `Page` are all you need. However, when **inserting thousands to hundreds of thousands of rows at once (e.g., bulk Excel uploads or nightly settlements)** or **exporting large datasets (e.g., CSV downloads)**, naive `for` loops or `getResultList()` can cause `OutOfMemoryError` and exhaust database connections.
*   **Chunked Batching (`JpaBatchExecutor`)**: Calling `persist()` 100,000 times inside one transaction keeps all entities in the first-level persistence context, causing memory exhaustion and severe dirty-checking slowdown. `JpaBatchExecutor` automatically invokes `flush()` (send SQL to DB) and `clear()` (release memory) every `batchSize` items (default `500`), keeping memory bounded.
    *   Standard JPA chunked operations: `persistAll(...)`, `mergeAll(...)`, `executeInChunks(...)`
    *   Hibernate `StatelessSession` support: For pure bulk `INSERT`s that do not need persistence context or dirty checking, `insertStateless(EntityManager, Iterable)` and `insertStateless(EntityManagerFactory, Iterable)` open a Hibernate `StatelessSession` via reflection when Hibernate is present at runtime, and safely fall back to `persistAll` on other providers such as EclipseLink.
*   **Safe Result Streaming (`JpaStreamSupport`)**: Unlike `getResultList()`, which loads every row into memory before returning, streaming fetches rows incrementally (`fetchSize`), processes each item via `Stream`, and immediately releases it for GC. Because a `Stream` holds an open database cursor (`ResultSet`), it **must be consumed inside an open transaction (`Activity` or `JpaTransactionTemplate`)** and closed reliably to avoid connection leaks.
    *   `consumeStream(TypedQuery<T>, Consumer<Stream<T>>)` and `mapStream(TypedQuery<T>, Function<Stream<T>, R>)`: Wraps `query.getResultStream()` in `try-with-resources` to guarantee cursor closure.
    *   `applyReadOnlyStreamHints(Query, int fetchSize)`: Automatically applies provider-specific read-only and JDBC fetch-size hints for Hibernate (`org.hibernate.fetchSize`, `org.hibernate.readOnly`, `org.hibernate.cacheable=false`) or EclipseLink (`eclipselink.jdbc.fetch-size`, `eclipselink.read-only`).

```java
// 1. JpaBatchExecutor: chunked persistence or high-speed Hibernate StatelessSession inserts
JpaBatchExecutor batchExecutor = new JpaBatchExecutor(500);
long persistedCount = batchExecutor.persistAll(entityManager, newMembers);
long statelessCount = batchExecutor.insertStateless(entityManagerFactory, auditLogs);

// 2. JpaStreamSupport: provider-specific read-only/fetchSize hints + guaranteed cursor close
TypedQuery<Member> query = entityManager.createQuery(
        "SELECT m FROM Member m WHERE m.status = :status", Member.class);
query.setParameter("status", Status.ACTIVE);
JpaStreamSupport.applyReadOnlyStreamHints(query, 200);

long exportedCount = JpaStreamSupport.mapStream(query, stream ->
        stream.peek(this::writeCsvRow).count()
);
```

## 10. Observability and Health Checks (`com.aspectran.jpa.metrics`)

### Thread-Scoped SQL Execution Monitor (`JpaQueryMonitor`)
Verify exact SQL execution counts and detect N+1 queries inside requests or integration tests:
1.  Enable `setQueryMonitorEnabled(true)` on `EntityManagerFactoryBean` to automatically register a `StatementInspector` proxy for Hibernate or `EclipseLinkQueryMonitorListener` for EclipseLink.
2.  Wrap the target block in `try (JpaQueryMonitor.Scope scope = JpaQueryMonitor.start(warningThreshold, captureSql))` (`JpaQueryMonitor.start()` defaults to no threshold and SQL capture disabled).
3.  Inspect `scope.getStatistics()` (`JpaQueryStatistics`) via `getTotalCount()`, `getSelectCount()`, `getInsertCount()`, `getUpdateCount()`, `getDeleteCount()`, `getOtherCount()`, and `getSqlStatements()`, and prevent N+1 regressions in tests using `assertSelectCountAtMost(...)` and `assertTotalCountAtMost(...)`. *(When `warningThreshold > 0` and total queries exceed it, an SLF4J warning is logged on scope close.)*

```java
try (JpaQueryMonitor.Scope scope = JpaQueryMonitor.start(10, true)) {
    List<Owner> owners = ownerDao.findByLastName("", pageQuery);
    // Fails immediately with AssertionError if SELECT count exceeds expectations (N+1 detection)
    scope.getStatistics().assertSelectCountAtMost(2);
}
```

### `EntityManagerFactory` Health Checks (`JpaHealthCheck` & `JpaHealthStatus`)
`JpaHealthCheck` supports readiness/liveness probes in production:
*   `JpaHealthCheck.check(EntityManagerFactory)` (default validation query `"SELECT 1"`): Returns an immutable `JpaHealthStatus` containing `isOpen()`, round-trip latency (`latencyMillis`), and `errorMessage` on failure. *(Call `check(emf, null)` to skip the validation query.)*
*   `JpaHealthCheck.checkAll(ActivityContext)`: Checks all `EntityManagerFactory` beans registered in the `ActivityContext`.
*   **Automatic Hibernate Statistics**: When `hibernate.generate_statistics=true` is enabled in Hibernate, `JpaHealthStatus.getDetails()` also includes `queryExecutionCount`, `queryExecutionMaxTime`, and `entityLoadCount`.

```java
// Check a single factory
JpaHealthStatus status = JpaHealthCheck.check(entityManagerFactory);
if (!status.isHealthy()) {
    logger.warn("JPA health check failed: {}", status.getErrorMessage());
}

// Check all registered EntityManagerFactory beans
Map<String, JpaHealthStatus> allStatuses = JpaHealthCheck.checkAll(activityContext);
```

## 11. Comparison with Spring Framework / Spring Data JPA

Understanding how `aspectran-with-jpa` corresponds to Spring / Spring Data JPA helps teams choose the right fit. Rather than duplicating Spring's massive auto-proxy ecosystem, `aspectran-with-jpa` focuses on **delivering essential enterprise backend capabilities with lightweight structure and a transparent lifecycle**.

### 1:1 Feature Comparison

| Area | Spring / Spring Data JPA | Aspectran (`aspectran-with-jpa`) | Notes |
| :--- | :--- | :--- | :--- |
| **Default Declarative Transactions** | Service/method-level `@Transactional` | `Activity`-scoped AOP (`EntityManagerAdvice`) + service/method-level `@Transactional` (`JpaTransactionalInterceptor`) + `@Hint` | Supports both `Activity`-wide persistence context sharing (tx on writes) and lightweight `TransactionScope` service/method boundaries |
| **Transaction Propagation & Boundaries** | `@Transactional(propagation = ...)`, `TransactionTemplate` | `@Transactional(propagation = ..., rollbackFor = ...)` + `JpaTransactionTemplate` + `TransactionDefinition` + `TransactionPropagation` (6 modes) | Supports `REQUIRES_NEW`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`, `rollbackFor`/`noRollbackFor`, `timeoutSeconds`, and `setRollbackOnly()` |
| **Read/Write Splitting** | `AbstractRoutingDataSource` + `LazyConnectionDataSourceProxy` | `RoutingEntityQuery` / `RoutingEntityManagerAgent` | Method-pattern + `@Hint(readOnly: true)` routing with built-in Primary-first (Read-your-own-writes) |
| **Replica Load Balancing & Fallback** | Custom routing or driver-level setup | `setReplicaEntityManagerFactoryBeanIds(...)` + `fallbackToPrimaryOnReplicaUnavailable` | Built-in round-robin distribution and automatic failover to other Replicas or Primary |
| **Multi-Datasource & Multi-Tenancy** | `AbstractRoutingDataSource` or manual Hibernate SPI wiring | `MultiDataSourceEntityQuery` / `MultiDataSourceEntityManagerAgent`, `TenantContext`, `EntityManagerFactoryBean.setUseTenantContext(true)` | Supports both N-way DB separation and Hibernate schema/discriminator modes |
| **Repositories & QueryDSL** | `JpaRepository` (dynamic interface proxy), `QuerydslPredicateExecutor` | `AbstractJpaRepository`, `AbstractQuerydslRepository`, `EntityQuery` | First-class QueryDSL engine integration and allowlist sort protection in `QuerydslSortSupport` |
| **Pagination Models** | `Sort`, `Pageable`, `PageRequest`, `Slice`, `Page` | `PageQuery` (1-based), `Sort`, `Pageable`, `PageRequest`, `Slice`, `Page` | Automatically skips unnecessary `COUNT` queries on partial first/last pages (`Page.of(...)`, `PageQuery.fetch(...)`) |
| **JPA Auditing** | `@EnableJpaAuditing`, `AuditingEntityListener`, `AuditorAware` | `AuditingEntityListener`, `AuditingHandler`, `@CreatedDate`/`@LastModifiedDate`/`@CreatedBy`/`@LastModifiedBy`, `AuditorAware`, `DateTimeProvider` | Auto-detected and bound on `EntityManagerFactoryBean` startup, cleanly released on shutdown |
| **Exception Translation** | `@Repository` AOP + `PersistenceExceptionTranslator` → `DataAccessException` | `DefaultPersistenceExceptionTranslator` → `JpaDataAccessException` hierarchy | `JpaTransactionTemplate` translates deferred flush/commit constraint exceptions as well |
| **Batching & Streaming** | Manual `EntityManager` control or `JdbcTemplate` | `JpaBatchExecutor` (chunked + Hibernate `StatelessSession` `insertStateless`), `JpaStreamSupport` | Prevents cursor leaks and auto-applies vendor read-only/fetch-size hints |
| **Observability & Health Checks** | Actuator `DataSourceHealthIndicator`, external SQL loggers/tools | `JpaQueryMonitor` (`JpaQueryStatistics`), `JpaHealthCheck` (`JpaHealthStatus`) | Built-in per-test/request N+1 `SELECT` count assertions |

### Architectural Philosophy & Aspectran's Strengths

1.  **Dual-Granularity Boundaries (`Activity` AOP + Lightweight `TransactionScope`-Backed `@Transactional` / Template)**: In Spring, calling `this.innerMethod()` within the same bean silently bypasses `@Transactional` proxies. In Aspectran, `@Transactional` gives services lightweight `TransactionScope` isolation from outer controller `try-catch` blocks, while `JpaTransactionTemplate` lets you explicitly demarcate intra-bean blocks (`REQUIRES_NEW`, etc.) without proxy self-invocation pitfalls.
2.  **First-Class QueryDSL Integration**: `EntityQuery` unifies `EntityManager` and `JPQLQueryFactory` directly without extra fragment interfaces or proxy layers, and `AbstractQuerydslRepository` handles CRUD, dynamic QueryDSL queries, and safe sorting in one place.
3.  **Compile-Time Provider Independence (Hibernate / EclipseLink)**: `aspectran-with-jpa` connects to provider SPIs (`CurrentTenantIdentifierResolver`, `StatementInspector`, `StatelessSession`, `Statistics`) via dynamic proxies and reflection, keeping your code lightly coupled to standard Jakarta Persistence 3.2.
4.  **Lightweight Bootstrap and XML/Java Flexibility**: Configure entity scanning, `hibernate.classLoaders`, Bean Validation `ValidatorFactory`, Auditing, and SQL monitoring with `EntityManagerFactoryBean` alone—without heavy Spring Boot Auto-Configuration startup costs.

### Areas Unsupported or Requiring Direct Integration Compared to Spring

Compared to the Spring ecosystem, the following areas differ in scope or require application-level wiring:

*   **No Derived Query Method-Name Proxies**: Aspectran does not auto-generate queries from interface method signatures such as `findByLastNameAndStatusOrderByCreatedAtDesc(...)`. Instead, extend `AbstractJpaRepository` or `AbstractQuerydslRepository` to write explicit, type-safe QueryDSL or JPQL methods (which often improves readability and refactoring safety for complex production queries).
*   **No Built-in JTA / XA 2PC Global Distributed Transactions**: `aspectran-with-jpa` is optimized for single-DB or routed-DB `RESOURCE_LOCAL` (`EntityTransaction`) transactions and does not bundle a JTA 2PC manager (such as Atomikos or Narayana). *(Container-managed JTA requires separate JTA `DataSource` and vendor JTA platform configuration.)*
*   **No Built-in Security / Metrics Framework Auto-Binding**: An `AuditorAware` wired to Spring Security's `SecurityContextHolder` or automatic Micrometer/OpenTelemetry registry export is not bundled. Implement an `AuditorAware` bean for your authentication context and wire `JpaHealthCheck` or `JpaQueryMonitor` into your operational endpoints or metrics collector.

> 📌 **Summary**\
> Aspectran JPA trades Spring Data JPA's "query-from-method-name interface magic" and massive auto-wired starter ecosystem for a **lightweight, predictable architecture delivering the enterprise essentials: transaction propagation, Read/Write pooling & failover, multi-tenancy, exception translation, safe pagination (`PageQuery`/`Page`/`Slice`), bulk batching, and N+1 / health-check verification**.
