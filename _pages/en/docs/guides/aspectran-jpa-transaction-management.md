---
title: JPA Transaction Management Guide in Aspectran
subheadline: Core Guides
---

Aspectran provides a powerful integration environment for processing complex database operations in an object-oriented manner by leveraging the **Jakarta Persistence API (JPA)**. In particular, it automatically manages the lifecycle of the `EntityManager` through **Aspect-Oriented Programming (AOP)** and supports not only declarative and explicit transaction management, but also programmatic transaction boundary and propagation control, Read-Write splitting and Replica pooling with failover, N-datasource multi-tenancy routing, JPA Auditing, unified exception translation, repository and QueryDSL pagination/safe sorting abstractions, batch/streaming execution, and SQL query monitoring and health checks.

This guide explains the core components of JPA, such as the **EntityManager**, the type-safe query builder **QueryDSL**, the supported implementations (**Hibernate** and **EclipseLink**), the full enterprise feature set provided by `aspectran-with-jpa`, and the required **dependencies**.

## 1. Understanding JPA and EntityManager

### Overview of JPA (Jakarta Persistence API)
JPA is a standard specification for **Object-Relational Mapping (ORM)** technology that automatically connects Java objects with relational databases (RDB). It allows developers to manage data through Java classes (Entities) instead of writing complex SQL queries manually.

### Core Role of the EntityManager
The `EntityManager` is the central interface for managing entity states and performing database operations in a JPA environment.
*   **Data Manipulation**: Provides methods to save (`persist`), update (`merge`), delete (`remove`), and retrieve (`find`) objects in the database.
*   **Persistence Context**: Acts as a cache between the application and the database. It tracks changes to entity objects within a transaction and synchronizes them with the database (Flush) at the most appropriate time to optimize performance.

**Integration with Aspectran**: Aspectran automates the lifecycle of the `EntityManager` and the start and completion of transactions through AOP. This allows developers to focus on implementing business logic without worrying about repetitive boilerplate code like connection management.

## 2. QueryDSL Integration and EntityQuery

While the standard JPA `EntityManager` provides powerful features, it has limitations when writing complex dynamic queries because it requires the use of string-based JPQL. Aspectran overcomes these limitations and enhances developer productivity by integrating **QueryDSL** at the engine level.

### Benefits of Adopting QueryDSL
1.  **Type-safety**: Queries are written in Java code rather than strings, allowing syntax errors to be caught immediately at compile time.
2.  **Ease of Dynamic Queries**: Complex conditional query generation is handled intuitively through Java method calls.
3.  **Increased Productivity**: IDE autocomplete features can be used to write queries, reducing typos and speeding up development.

### Aspectran's EntityQuery Interface
Aspectran provides the **`EntityQuery`** interface, which combines the functionality of the `EntityManager` and QueryDSL's `JPQLQueryFactory`. A single interface allows you to use both standard JPA methods and QueryDSL's flexible API simultaneously.

#### Example Usage in a Data Access Object (DAO)
```java
@Component
public class MemberDao {

    private final EntityQuery entityQuery;

    @Autowired
    public MemberDao(EntityQuery entityQuery) {
        this.entityQuery = entityQuery;
    }

    public Member findById(Long id) {
        // Retrieve a single object using the standard JPA method
        return entityQuery.find(Member.class, id);
    }

    public List<Member> findAllActive(String name) {
        // Write a type-safe dynamic query using the QueryDSL API
        QMember qMember = QMember.member;
        return entityQuery.selectFrom(qMember)
                .where(qMember.status.eq(Status.ACTIVE)
                       .and(qMember.name.contains(name)))
                .fetch();
    }

    public void save(Member member) {
        // Persist (save) the entity
        entityQuery.persist(member);
    }
}
```

> 💡 **Tip**\
> If you prefer to use plain JPA `EntityManager` capabilities without QueryDSL, you can configure an `EntityManager` bean via `DefaultEntityManagerAgent`, `RoutingEntityManagerAgent`, or `MultiDataSourceEntityManagerAgent` to get the same declarative transaction management and dynamic routing support.

## 3. Supported JPA Providers and EntityManagerFactoryBean Bootstrapping

JPA is a specification, and a provider (implementation) is required to actually run it. Aspectran officially supports the two most widely used providers in the industry.

*   **Hibernate**: The most popular implementation, featuring powerful functionality and a vast ecosystem. This is the default recommended combination for Aspectran projects.
*   **EclipseLink**: The JPA reference implementation, which strictly adheres to the standard specification. It is often used in environments where Oracle database integration or strict standards compliance is required. (`com.aspectran.jpa.eclipselink.logging.Slf4jSessionLogger` is also provided for SLF4J log routing.)

Aspectran provides a consistent transaction management experience regardless of the provider used through abstracted configurations, allowing you to choose the best fit for your project.

### Configuring `EntityManagerFactoryBean`

Aspectran's `EntityManagerFactoryBean` allows you to configure and register a Jakarta Persistence 3.2 `PersistenceConfiguration`-backed `EntityManagerFactory` in Java code or XML without requiring a `persistence.xml` file. When needed, bootstrapping from `META-INF/persistence.xml` is also supported.

#### 1) Managed Class Scanning and Declarative Settings
*   **Automatic Scanning Scope**: Automatically scans packages specified in `packagesToScan` (falling back to the `BeanRegistry`'s `basePackages` when unset) and registers all classes annotated with `@Entity`, `@MappedSuperclass`, `@Embeddable`, or `@Converter`.
*   **Explicit Registration**: You can register entities directly via `managedClasses` or specify ORM mapping files via `mappingFiles`.
*   **Declarative Properties**: In XML or Java configuration, you can declaratively set `provider` (`providerClass`), `transactionType` (`PersistenceUnitTransactionType` or string names such as `"RESOURCE_LOCAL"` and `"JTA"`), `nonJtaDataSource` / `nonJtaDataSourceName`, `jtaDataSource` / `jtaDataSourceName`, `sharedCacheMode` (Enum or string), `validationMode` (Enum or string), and `properties`.
*   **`persistence.xml` Bootstrap**: Setting `usePersistenceXml` to `true` delegates to `Persistence.createEntityManagerFactory(persistenceUnitName, properties)` so existing `META-INF/persistence.xml` units can be used as-is.

#### 2) Enterprise Auto-Configuration Features
*   **Automatic Hibernate `ClassLoader` Binding (`autoConfigureHibernateClassLoader`, default `true`)**: When using Hibernate without explicitly specifying `hibernate.classLoaders`, Aspectran automatically passes the `ActivityContext`'s `ClassLoader` to prevent class-loading mismatches (`ClassCastException`) in modular or sibling class-loader environments.
*   **Bean Validation `ValidatorFactory` Auto-Detection (`autoDetectValidationFactory`, default `true`)**: When `validationMode != NONE` and `validationFactory` is not explicitly set, Aspectran detects a unique `jakarta.validation.ValidatorFactory` bean from the bean registry and wires it to `jakarta.persistence.validation.factory` (`PersistenceConfiguration.VALIDATION_FACTORY`). You can also inject one explicitly with `setValidationFactory(...)`.
*   **Multi-Tenancy `TenantContext` Wiring (`useTenantContext`, `defaultTenant`)**: Setting `useTenantContext` to `true` automatically binds a dynamic proxy backed by `TenantContext` to Hibernate's `hibernate.multi_tenant_identifier_resolver`.
*   **SQL Execution Monitor Wiring (`queryMonitorEnabled`)**: Setting this to `true` automatically registers a dynamic `StatementInspector` proxy for Hibernate (`hibernate.session_factory.statement_inspector`) or `EclipseLinkQueryMonitorListener` for EclipseLink (`eclipselink.session-event-listener`) so `JpaQueryMonitor` can capture executed SQL statements.
*   **Automatic JPA Auditing Binding**: Automatically binds configured `auditingHandler`, `auditorAware`, or `dateTimeProvider` properties (or unique matching beans in the registry) to `AuditingEntityListener` for the current `ClassLoader`, and safely unregisters the handler upon `destroy()`.

#### 3) Subclass Lifecycle Hooks
Subclasses can also override the following lifecycle hooks to customize provider-specific settings programmatically:

*   `configuration()`: Creates or returns a customized `PersistenceConfiguration`.
*   `preConfigure(Map<String, Object>)` / `preConfigure(PersistenceConfiguration)`: Configures JPA vendor properties before the `EntityManagerFactory` is created.
*   `postConfigure(EntityManagerFactory)`: Performs post-initialization processing once the `EntityManagerFactory` is built.

Key provider-specific configuration points include:
*   **Hibernate**: Uses `HibernatePersistenceProvider` with `PersistenceUnitTransactionType.RESOURCE_LOCAL`, configuring properties such as `JdbcSettings.JAKARTA_NON_JTA_DATASOURCE` and `TransactionSettings.JTA_PLATFORM`. (`hibernate.classLoaders` is auto-configured by default.)
*   **EclipseLink**: Uses `PersistenceUnitProperties` to configure non-JTA data sources, logging (such as `Slf4jSessionLogger`), and other vendor settings.

#### XML Configuration Example
```xml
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

## 4. How Transactions Work (`Activity` Lifecycle and `EntityManagerAdvice`)

JPA transactions in Aspectran are integrated into the lifecycle of a request processing unit called an **`Activity`**. By default, auto-registered transaction aspects operate with `JoinpointTargetType.ACTIVITY` (`order = 0`), maintaining a consistent persistence context and transaction across the entire `Activity` execution scope.

1.  **Initialization (Before)**: `EntityManagerAdvice` is called to set up the transaction configuration for the current context. By default, it employs a **Lazy Opening** strategy, where the database connection is not established immediately but delayed until it is actually needed. (You can switch to **Eager Opening** by calling `super.open()` in `@Before`.)
2.  **Logic Execution (Logic)**: When the first database operation occurs in the application, the `EntityManager` is activated.
    *   Read operations reuse the open `EntityManager` without forcing an unnecessary physical write transaction.
    *   Write or transactional operations (`persist`, `merge`, `remove`, `createQuery(CriteriaUpdate / CriteriaDelete)`, `insert`, `update`, `delete`, `executeUpdate`, `joinTransaction`, `getTransaction`) resolve through `getTransactionalEntityManagerAdvice()` and invoke `transactional()` to begin a physical `EntityTransaction` if one has not yet started (`!transactional`).
    *   When `timeoutSeconds` is configured on `EntityManagerAdvice`, the standard Jakarta Persistence query timeout hint (`jakarta.persistence.query.timeout`) is applied upon opening the `EntityManager`, and elapsed time is verified against the deadline—throwing an `IllegalStateException` if the transaction times out.
3.  **Successful Completion (After)**: If no exception occurs during logic execution, any active transaction is committed using `commit()`, permanently persisting changes. However, if `rollbackOnly` (`setRollbackOnly()`) was marked on `EntityManagerAdvice` or `EntityTransaction.getRollbackOnly()` is `true`, `rollback()` is executed instead of `commit()`.
4.  **Exception Handling (Exception)**: If an exception occurs, any active transaction is immediately rolled back via `rollback()` to ensure data consistency.
5.  **Resource Cleanup (Finally)**: After the operation is complete, any remaining active transaction is safely rolled back, and the `EntityManager` and database connection are released via `close()`. Exceptions during commit or rollback do not leak open `EntityManager` resources because cleanup is guaranteed in the `finally` phase.

> 💡 **Note**\
> `AbstractEntityManagerProvider` throws an `IllegalStateException` if a direct database operation is executed while the current `Activity` is in a non-transactional `Activity.Mode.PROXY` context. When running JPA operations in background tasks or standalone proxy contexts, wrap the execution in an `InstantActivity` or use `JpaTransactionTemplate` described below.

## 5. Programmatic Transaction Boundaries (`JpaTransactionTemplate`)

While default request-scoped AOP advice (`Activity`-level boundaries) is convenient for sharing a single persistence context across a web request, enterprise workloads frequently require **explicit service-level or block-level transaction boundaries**:

*   Committing a short database transaction before invoking a slow external HTTP API or file I/O so database connections are not held idle
*   Persisting audit logs or failure records in an independent transaction (`REQUIRES_NEW`) that survives a rollback of the outer business transaction
*   Starting transactions cleanly outside an existing web `Activity` (such as background workers or schedulers)
*   Applying custom `rollbackFor` / `noRollbackFor` rules (including rolling back on checked exceptions or ignoring specific business exceptions)

To support these scenarios, the `com.aspectran.jpa.tx` package provides **`JpaTransactionTemplate`**, backed by `InstantActivitySupport`.

### Supported Propagation Behaviors (`TransactionPropagation`)

| Propagation | When an active transaction exists | When no transaction exists | Description |
| :--- | :--- | :--- | :--- |
| `REQUIRED` (default) | Joins the current transaction | Starts a new `InstantActivity` transaction boundary | Standard default propagation behavior |
| `REQUIRES_NEW` | Suspends the current transaction and starts an independent transaction | Starts a new `InstantActivity` transaction boundary | Used for audit logs or independent commits |
| `SUPPORTS` | Joins the current transaction | Executes non-transactionally | Flexible propagation for read helpers |
| `NOT_SUPPORTED` | Suspends the current transaction and runs non-transactionally | Executes non-transactionally | Avoids holding transactions during external I/O |
| `MANDATORY` | Joins the current transaction | Throws `IllegalStateException` | Enforces invocation inside an existing transaction |
| `NEVER` | Throws `IllegalStateException` | Executes non-transactionally | Prevents execution inside an active transaction |

### `TransactionDefinition` and `TransactionStatus`

*   `TransactionDefinition`: Immutable configuration providing `defaults()`, `readOnly()`, `requiresNew()` factories and `TransactionDefinition.builder()`:
    *   `propagation(TransactionPropagation)`: Sets the propagation mode.
    *   `readOnly(boolean)`: Marks a new boundary as read-only (joining an already-writable outer transaction remains valid without throwing).
    *   `timeoutSeconds(int)`: Enforces transaction/query timeout in seconds.
    *   `rollbackFor(...)` / `noRollbackFor(...)`: Resolves rollback behavior by closest exception class inheritance depth; defaults to rolling back on `RuntimeException` and `Error` while committing checked exceptions.
*   `TransactionStatus`: Passed to `TransactionCallback<T>` or `Consumer<TransactionStatus>` to inspect or control the boundary:
    *   `isNewTransaction()`: Whether this boundary initiated a new transaction.
    *   `isReadOnly()`: Whether the current context is read-only.
    *   `setRollbackOnly()` / `isRollbackOnly()`: Marks the boundary for rollback even if the callback returns normally without throwing.
    *   `flush()`: Flushes any open `EntityManager` instances bound to the current boundary.

> 💡 **Tip**\
> `JpaTransactionTemplate` uses `TransactionContext` to track logical `REQUIRED` and `REQUIRES_NEW` boundaries bound to an `Activity` in addition to physical `EntityTransaction` state. As a result, `MANDATORY` and `NEVER` behave accurately even when lazy `EntityManager` opening has not yet executed any SQL. You can also configure `setExceptionTranslator(...)` so exceptions—including deferred constraint violations thrown during `commit()`—are translated into `JpaDataAccessException`.

### Example Usage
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
        // 1. Reserve stock and create the order in a short transaction, releasing the connection on commit
        Order order = txTemplate.execute(status -> {
            Order created = Order.create(req);
            entityQuery.persist(created);
            return created;
        });

        // 2. Call external payment gateway outside the transaction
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

## 6. Dynamic Routing (Read-Write Splitting, Replica Pooling, and Failover)

For high-availability environments where Primary (Write-capable) and Replica (Read-only) databases are operated separately, Aspectran routes operations automatically using `RoutingEntityQuery` or `RoutingEntityManagerAgent` based on method name patterns and `@Hint` annotations.

```java
@Component
@Bean(id = "entityQuery")
public class AppEntityQuery extends RoutingEntityQuery {
    public AppEntityQuery() {
        // (Primary Aspect ID, Replica Aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
        setEntityManagerFactoryBeanId("primaryEmf");
        // Configure a single replica or a pool of multiple replicas
        setReplicaEntityManagerFactoryBeanIds("replica1Emf", "replica2Emf");
        setFallbackToPrimaryOnReplicaUnavailable(true); // default is true
    }
}
```

### Routing Rules and Precedence
*   **Routing Priority (Read-your-own-writes consistency)**:
    1.  If a Primary session is **already open (`isOpen()`)** in the current `Activity`, it is reused even for subsequent read operations to guarantee read-your-own-writes consistency.
    2.  If `@Hint(type = "transactional", value = "readOnly: true")` is active and Primary is not yet open, even general query factory methods such as `createQuery*`, `createNamedQuery*`, and `createNativeQuery*` are routed to the Replica advice.
    3.  For read or management calls, if a Replica session is already open, that session is reused.
    4.  When neither is open, Aspectran routes the call to the Primary or Replica aspect according to the method pattern.
    5.  Conversely, for write/transactional calls (`getTransactionalEntityManagerAdvice()`), an unopened Primary advice takes precedence over an already-open Replica advice (unless `@Hint(readOnly: true)` is active, which blocks writes).
*   **Automatic Pattern Matching**:
    *   Default read-only patterns for `RoutingEntityQuery`: `find*`, `getReference*`, `select*`, `from*`, `query*` (including QueryDSL read methods `select`, `selectDistinct`, `selectOne`, `selectZero`, `selectFrom`, `from`, `query`).
    *   Default read-only patterns for `RoutingEntityManagerAgent` (plain JPA without QueryDSL): `find*`, `getReference*` (with `MANAGEMENT_METHOD_PATTERNS` such as `close`, `isOpen`, `getCriteriaBuilder`, and `getMetamodel` excluded from the primary aspect).
    *   Use `setReadOnlyMethodPatterns(...)` to customize which method name patterns are treated as read-only (e.g., `find*`, `select*`, `search*`).

### Single Replica vs. Replica Pooling and Primary Fallback
*   **Automatic Factory Binding**: When `primaryTxAspect` and `replicaTxAspect` are not manually registered, `initialize()` registers them automatically. Configuring `setReplicaEntityManagerFactoryBeanId(...)` (single replica) or `setReplicaEntityManagerFactoryBeanIds(...)` (replica pool) binds the Replica aspect with `readOnly = true` to those replica factories. (When neither is set, both aspects share `entityManagerFactoryBeanId`.)
*   **Round-Robin Load Balancing**: When multiple bean IDs are configured in `replicaEntityManagerFactoryBeanIds`, read requests are distributed across replicas in round-robin order using an `AtomicInteger` counter.
*   **Failover and Primary Fallback**: If a selected replica `EntityManagerFactory` is closed (`!emf.isOpen()`) or unavailable, Aspectran automatically fails over to the remaining replicas in the pool. If all replicas are unavailable and `fallbackToPrimaryOnReplicaUnavailable` is `true` (default), traffic transparently falls back to the Primary `EntityManagerFactory` (or throws an `IllegalStateException` when set to `false` for strict isolation).

## 7. Multi-DataSource and Multi-Tenancy Routing

Beyond Primary/Replica splitting, enterprise systems requiring **database-per-tenant multi-tenancy**, **sharding**, or **per-domain database selection** can use **`MultiDataSourceEntityManagerAgent`** (plain JPA) or **`MultiDataSourceEntityQuery`** (JPA + QueryDSL) to route dynamically across N target `EntityManagerFactory` beans.

### Runtime Routing Key Resolution Order
When opening the `EntityManager` for an `Activity`, `RoutingKeyResolver` resolves the routing key. The default resolver (`AbstractEntityManagerProvider.resolveDefaultRoutingKey`) checks sources in the following order:

1.  `@Hint(type = "transactional", value = "target: <key>")` or `"tenant: <key>"`
2.  `@Hint(type = "routing", value = "key: <key>")`
3.  `TenantContext.getCurrentTenant()` (ThreadLocal-bound tenant context)

You can plug in a custom `RoutingKeyResolver` via `setRoutingKeyResolver(...)` to extract keys from HTTP headers, session attributes, or principal claims. When a resolved key is `null` or missing from `targetEntityManagerFactoryBeanIds`, `lenientFallback` (`true` by default) falls back to `entityManagerFactoryBeanId`; setting `lenientFallback` to `false` throws an `IllegalStateException`.

### ThreadLocal `TenantContext`
`TenantContext` provides thread-safe helpers to bind and restore the current tenant identifier:
*   `TenantContext.setCurrentTenant(String)` / `getCurrentTenant()` / `clear()`
*   `TenantContext.executeWithTenant(String tenantId, Supplier<T> action)` and `runWithTenant(String tenantId, Runnable action)`: Safely restore the previous tenant binding in a `finally` block, preventing ThreadLocal leaks across nested invocations or pooled threads.

#### XML Configuration Example (N-Tenant Routing)
```xml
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

### Hibernate Schema / Discriminator Multi-Tenancy Integration
When implementing **schema-per-tenant** or **discriminator-column (`@TenantId`)** multi-tenancy inside a **single `EntityManagerFactory`**, simply enable `useTenantContext` and optionally `defaultTenant` on `EntityManagerFactoryBean`:

```xml
<bean id="entityManagerFactory" class="com.aspectran.jpa.EntityManagerFactoryBean" lazyDestroy="true">
    <argument>shared-pu</argument>
    <property name="nonJtaDataSource">#{dataSource}</property>
    <property name="useTenantContext" valueType="boolean">true</property>
    <property name="defaultTenant">public</property>
</bean>
```
`EntityManagerFactoryBean` invokes `TenantContext.createHibernateTenantIdentifierResolver(defaultTenant, classLoader)` to register a dynamic proxy implementing Hibernate's `CurrentTenantIdentifierResolver` on `hibernate.multi_tenant_identifier_resolver`, integrating `TenantContext` with Hibernate without adding any compile-time dependency on Hibernate.

## 8. Precise Control via the `@Hint` Annotation

Alongside automatic routing based on method names, you can use the `@Hint` annotation to attach read-only guards, query routing hints, or target data source hints to a method's execution context.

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
        // Under RoutingEntityQuery, both select* and createQuery* route to a replica session,
        // while @Hint(readOnly: true) acts as a safety guard that throws an IllegalStateException
        // if any data modification or locking operation is attempted within this context.
        return entityQuery.select(qMember).from(qMember).fetch();
    }

    @Hint(type = "transactional", value = "target: tenantA")
    public List<Member> findTenantAMembers() {
        // Under MultiDataSourceEntityQuery, routes this Activity to the tenantA factory
        return entityQuery.selectFrom(qMember).fetch();
    }
}
```

### How `@Hint(type = "transactional", value = "readOnly: true")` Works
1.  **Write/Lock Guard (`assertNotReadOnly()`)**: Attempting any of the following operations while this hint is active immediately throws an `IllegalStateException`:
    *   `EntityManager` write/lock methods: `persist`, `merge`, `remove`, `lock`, `refresh`, `createQuery(CriteriaUpdate / CriteriaDelete)`, `joinTransaction`
    *   QueryDSL (`EntityQuery`) write methods: `insert`, `update`, `delete`
    *   Update executions (`executeUpdate`) or operations requiring a writable `transactional()` transition on a read-only `EntityManagerAdvice`.
2.  **Query Routing Integration in `RoutingEntityQuery` / `RoutingEntityManagerAgent`**: When Primary is not yet open and `@Hint(type = "transactional", value = "readOnly: true")` is active, even generic query factory methods such as `createQuery*`, `createNamedQuery*`, and `createNativeQuery*` are routed to the Replica advice.
3.  **Engine-Level Read-Only Optimizations**: When `EntityManagerAdvice` itself is configured as `readOnly` (such as the Replica advice or a `JpaTransactionTemplate` read-only definition), `transactional()` calls are blocked and `FlushModeType.COMMIT` plus provider read-only hints (`org.hibernate.readOnly = true`, `eclipselink.read-only = true`) are applied automatically to reduce dirty-checking overhead.

## 9. Auto-Registration vs. Explicit Aspect Definition

### Auto-Registration (Recommended Default)

In typical single-database setups, you do not need to write a separate Aspect class. Registering a `DefaultEntityQuery` or `DefaultEntityManagerAgent` (for plain JPA without QueryDSL) bean automatically registers the corresponding `txAspect` during initialization (`initialize()`).

```java
@Component
@Bean(id = "entityQuery")
public class AppEntityQuery extends DefaultEntityQuery {
    public AppEntityQuery() {
        super("txAspect");
        // Customize QueryDSL JPQLTemplates if needed
        // setTemplates(JPQLTemplates.DEFAULT);
    }
}
```

### Explicit Aspect Definition

If you need fine-grained programmatic control over transaction opening strategies (Lazy vs. Eager), timeouts (`setTimeoutSeconds`), or lifecycle hooks, or if you prefer to bind aspects manually, you can explicitly define an Aspect class inheriting from `EntityManagerAdvice`.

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
        // Required: Method must be defined to activate the transaction advice.
        // Option 1: Lazy Opening (Leave body empty - opens on first DB operation)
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
        // Note: Call super.close(true) in special cases requiring forced closure
    }
}
```

> 💡 **Note**\
> `EntityManagerAdvice` holds **per-activity mutable state fields** (`entityManager`, `arbitrarilyClosed`, `transactional`, `rollbackOnly`). Therefore, any Aspect bean extending `EntityManagerAdvice` **must** be declared with **`@Scope(ScopeType.PROTOTYPE)`** (or `scope="prototype"` in XML) to prevent state corruption across concurrent threads. You can also configure `<aspect>` and `EntityManagerAdvice` beans directly using XML configuration, including lazy factory resolution via `Supplier<EntityManagerFactory>`.

## 10. Multi-EntityManagerFactory Environments

When connecting to different database systems simultaneously, you can explicitly specify which `EntityManagerFactory` each `EntityQuery` (or `EntityManagerAgent`) bean should use.

```java
@Component
@Bean(id = "secondEntityQuery")
public class SecondEntityQuery extends DefaultEntityQuery {
    public SecondEntityQuery() {
        super("secondTxAspect");
        // Explicitly set the bean ID of the EntityManagerFactory to be linked
        setEntityManagerFactoryBeanId("secondEntityManagerFactory");
    }
}
```

If two or more `EntityManagerFactory` beans are registered in the container without calling `setEntityManagerFactoryBeanId(...)`, initialization fails with an `IllegalStateException` (`No unique EntityManagerFactory bean found`).

## 11. JPA Auditing (Automatic Timestamps and Principal Tracking)

Enterprise domain models typically track creation/modification timestamps and the responsible user automatically. The `com.aspectran.jpa.auditing` package provides lightweight JPA Auditing built on standard `@EntityListeners`.

### Supported Annotations and Strategies
*   **Field Annotations**: `@CreatedDate`, `@LastModifiedDate`, `@CreatedBy`, `@LastModifiedBy`
*   **Supported Temporal Types**: `Instant`, `LocalDateTime`, `LocalDate`, `LocalTime`, `OffsetDateTime`, `ZonedDateTime`, `java.util.Date`, and `java.sql.Timestamp`
*   **Strategy Interfaces**:
    *   `AuditorAware<T>`: Implement `Optional<T> getCurrentAuditor()` to return the current user or system account identifier.
    *   `DateTimeProvider`: Implement `Optional<TemporalAccessor> getNow()` to supply the current timestamp (defaults to `Instant.now()`; useful for deterministic testing).
*   **Listener and Handler**: `AuditingEntityListener` (`@PrePersist`, `@PreUpdate`) and `AuditingHandler` (`setModifyOnCreation(true/false)` with reflection metadata caching).

### Example Usage
```java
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
}
```
When an `AuditorAware` (or `AuditingHandler` / `DateTimeProvider`) bean is registered in the Aspectran context or injected into `EntityManagerFactoryBean`, initialization automatically binds it to `AuditingEntityListener` for that `ClassLoader`. Even with no explicit configuration, `@CreatedDate` and `@LastModifiedDate` are populated automatically using the system clock.

## 12. Consistent Exception Translation

Different JPA providers (Hibernate, EclipseLink) and JDBC drivers (H2, MySQL, PostgreSQL, Oracle, etc.) throw provider-specific exceptions and `SQLState` codes for equivalent database errors such as unique constraint violations or optimistic lock failures. The `com.aspectran.jpa.exception` package normalizes them into a provider-independent hierarchy.

### `JpaDataAccessException` Hierarchy
*   `JpaDataAccessException` (abstract runtime base exception)
    *   `JpaOptimisticLockingException`: Optimistic lock conflicts (`OptimisticLockException`, Hibernate `StaleStateException`, etc.)
    *   `JpaPessimisticLockingException`: Pessimistic locks and deadlocks (`PessimisticLockException`, `LockTimeoutException`, Hibernate `LockAcquisitionException`, `SQLState` `40001`/`40P01`)
    *   `JpaDataIntegrityViolationException`: Unique/FK/NOT NULL violations and Bean Validation constraint violations (`EntityExistsException`, Hibernate `ConstraintViolationException`, `DataException`, EclipseLink `IntegrityException`, `jakarta.validation.ConstraintViolationException`, `SQLState` `23xxx`/`22xxx`)
    *   `JpaEntityNotFoundException`: Missing entity or single result (`EntityNotFoundException`, `NoResultException`)
    *   `JpaNonUniqueResultException`: Multiple results returned when expecting a single result (`NonUniqueResultException`)
    *   `JpaQueryTimeoutException`: Query timeouts (`QueryTimeoutException`, Hibernate `QueryTimeoutException`, `SQLState` `HYT00`/`57014`)
    *   `JpaSystemException`: Fallback for unclassified `PersistenceException` instances

### Using `DefaultPersistenceExceptionTranslator`
*   Direct invocation: `DefaultPersistenceExceptionTranslator.INSTANCE.execute(() -> dao.save(entity))` or `translateExceptionIfPossible(ex)`
*   Integration with `JpaTransactionTemplate`: Configuring `txTemplate.setExceptionTranslator(DefaultPersistenceExceptionTranslator.INSTANCE)` translates both operation-time exceptions and **deferred flush/commit-time constraint exceptions** consistently into `JpaDataAccessException`.

## 13. Repository Abstractions, Pagination/Sorting, and Batch/Streaming

### Standard JPA Repository and Pagination Model (`com.aspectran.jpa.repository`)
*   **Pagination & Sorting Value Objects**:
    *   `Sort` (`Sort.by(...)`, `Sort.Order`, `Sort.Direction`, `NullHandling` (`NATIVE`, `NULLS_FIRST`, `NULLS_LAST`), `unsorted()`)
    *   `Pageable` and `PageRequest` (`PageRequest.of(page, size)`, `PageRequest.of(page, size, sort)`, `PageRequest.unpaged()`)
    *   `Slice<T>`: Uses a `pageSize + 1` fetch strategy to determine `hasNext()` without running a `COUNT` query, ideal for infinite scrolling or "load more" feeds.
    *   `Page<T>`: Extends `Slice<T>` with `totalElements` and `totalPages`; `Page.of(content, pageable, totalSupplier)` automatically **skips unnecessary `COUNT` queries** when the total size can be deduced from a partial first or last page.
*   **`AbstractJpaRepository<T, ID>`**: Provides standard CRUD and Criteria-based sorting/pagination methods: `save` (`persist`/`merge`), `saveAll`, `persist`, `merge`, `findById`, `getReferenceById`, `existsById`, `findAll()`, `findAll(Sort)`, `findAll(Pageable)`, `count()`, `delete`, `deleteById`, `deleteAll`, and `flush`.

### QueryDSL Repository and Safe Dynamic Sorting (`com.aspectran.jpa.querydsl.support`)
*   **`AbstractQuerydslRepository<T, ID>`**: Extends `AbstractJpaRepository` by combining QueryDSL's `EntityQuery` and Q-type `EntityPath<T>`, offering `selectFrom()`, `findOne(Predicate)`, `findAll(Predicate, Sort, ...)`, `findAll(Predicate, Pageable, ...)`, `findSlice(Predicate, Pageable, ...)`, `count(Predicate)`, and `exists(Predicate)`.
*   **`QuerydslSortSupport` & `QuerydslPagingSupport`**: Protect external sort parameters against arbitrary path traversal by requiring either an **allowlist of permitted sort properties (`allowedSortProperties`)** or an **explicit `Map<String, ComparableExpressionBase<?>>` (`sortMappings`)**, throwing an `IllegalArgumentException` for unpermitted sort keys.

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
        // Only permits sorting by id, name, or createdAt
        return findAll(predicate, pageable, "id", "name", "createdAt");
    }
}
```

### Bulk Batch Processing and Result Streaming (`com.aspectran.jpa.batch`)
*   **`JpaBatchExecutor`**: Prevents `OutOfMemoryError` and dirty-checking degradation during large writes by flushing and clearing the persistence context every `batchSize` (default `500`) items:
    *   Standard chunked JPA execution: `persistAll(...)`, `mergeAll(...)`, and `executeInChunks(...)`
    *   Hibernate `StatelessSession` fast-path: `insertStateless(EntityManager, Iterable)` and `insertStateless(EntityManagerFactory, Iterable)` open a Hibernate `StatelessSession` via reflection (bypassing first-level caching and dirty checking) when Hibernate is on the classpath, and cleanly fall back to `persistAll` on EclipseLink or other providers.
*   **`JpaStreamSupport`**:
    *   `consumeStream(TypedQuery<T>, Consumer<Stream<T>>)` and `mapStream(TypedQuery<T>, Function<Stream<T>, R>)`: Always close `query.getResultStream()` via `try-with-resources` to prevent cursor leaks.
    *   `applyReadOnlyStreamHints(Query, int fetchSize)`: Automatically applies provider-specific read-only and JDBC fetch-size hints for Hibernate (`org.hibernate.fetchSize`, `org.hibernate.readOnly`, `org.hibernate.cacheable=false`) or EclipseLink (`eclipselink.jdbc.fetch-size`, `eclipselink.read-only`).

## 14. Observability and Health Checks (`com.aspectran.jpa.metrics`)

### Thread-Scoped SQL Execution Monitor (`JpaQueryMonitor`)
Track actual SQL statement counts and catch N+1 query regressions in integration tests or request profiling:
1.  Enable `setQueryMonitorEnabled(true)` on `EntityManagerFactoryBean` to automatically attach Hibernate's `StatementInspector` proxy or EclipseLink's `EclipseLinkQueryMonitorListener`.
2.  Wrap the execution block with `try (JpaQueryMonitor.Scope scope = JpaQueryMonitor.start(warningThreshold, captureSql))`.
3.  Inspect `scope.getStatistics()` (`JpaQueryStatistics`) for `getTotalCount()`, `getSelectCount()`, `getInsertCount()`, `getUpdateCount()`, `getDeleteCount()`, `getOtherCount()`, and `getSqlStatements()`, or enforce limits with `assertSelectCountAtMost(...)` / `assertTotalCountAtMost(...)`. (When `warningThreshold > 0` and total SQL executions exceed it, a warning is logged upon scope close.)

```java
try (JpaQueryMonitor.Scope scope = JpaQueryMonitor.start(10, true)) {
    List<Owner> owners = ownerDao.findByLastName("", pageInfo);
    // Immediately fails tests if an N+1 regression executes more SELECTs than allowed
    scope.getStatistics().assertSelectCountAtMost(2);
}
```

### Factory Health Checks (`JpaHealthCheck` & `JpaHealthStatus`)
Use `JpaHealthCheck` for operational readiness/liveness checks:
*   `JpaHealthCheck.check(EntityManagerFactory)` (runs default validation query `"SELECT 1"`): Returns an immutable `JpaHealthStatus` containing `isUp()`, `latencyMillis`, and `errorMessage`. (Pass `null` as the validation query to skip the DB round-trip.)
*   `JpaHealthCheck.checkAll(ActivityContext)`: Checks all `EntityManagerFactory` beans registered in the container.
*   **Automatic Hibernate Statistics Extraction**: When `hibernate.generate_statistics=true` is enabled, `JpaHealthStatus.getDetails()` automatically includes runtime metrics such as `queryExecutionCount`, `queryExecutionMaxTime`, and `entityLoadCount`.

## 15. Dependencies

Key module information to include in your `pom.xml` to build an Aspectran JPA environment.

### Core Integration Module
`aspectran-with-jpa` includes `jakarta.persistence-api` (`3.2.0`) as a transitive dependency.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-jpa</artifactId>
    <version>${aspectran.version}</version> <!-- e.g. 9.9.0-SNAPSHOT -->
</dependency>
```

### QueryDSL and Metamodel Generation Dependencies
When using QueryDSL, include `querydsl-jpa` along with `querydsl-apt` (`jakarta` classifier) to generate Q-type entity metamodels. (You may optionally declare `jakarta.persistence-api` `3.2.0` explicitly to pin its version.)
```xml
<!-- Jakarta Persistence API Standard Interface (transitively included by aspectran-with-jpa) -->
<dependency>
    <groupId>jakarta.persistence</groupId>
    <artifactId>jakarta.persistence-api</artifactId>
    <version>3.2.0</version>
</dependency>

<!-- QueryDSL JPA Support Library -->
<dependency>
    <groupId>io.github.openfeign.querydsl</groupId>
    <artifactId>querydsl-jpa</artifactId>
    <version>7.8.2</version>
</dependency>

<!-- QueryDSL Q-Type Annotation Processor (Jakarta EE) -->
<dependency>
    <groupId>io.github.openfeign.querydsl</groupId>
    <artifactId>querydsl-apt</artifactId>
    <version>7.8</version>
    <classifier>jakarta</classifier>
    <scope>provided</scope>
</dependency>
```

### JPA Implementation and Optional Dependencies
Choose one JPA implementation that fits your project environment. If you include `hibernate-validator` (or another Bean Validation provider) and register a `ValidatorFactory` bean, `EntityManagerFactoryBean` will automatically detect and wire it.
```xml
<!-- Hibernate Core -->
<dependency>
    <groupId>org.hibernate.orm</groupId>
    <artifactId>hibernate-core</artifactId>
    <version>7.4.18.Final</version>
</dependency>

<!-- OR EclipseLink -->
<dependency>
    <groupId>org.eclipse.persistence</groupId>
    <artifactId>eclipselink</artifactId>
    <version>5.0.2</version>
</dependency>

<!-- Optional: Jakarta Bean Validation Provider -->
<dependency>
    <groupId>org.hibernate.validator</groupId>
    <artifactId>hibernate-validator</artifactId>
    <version>9.2.0.Final</version>
</dependency>
```

## 16. Comparison with Spring Framework / Spring Data JPA

When evaluating Aspectran JPA from a Spring background, understanding how features map between the two ecosystems—and where their architectural philosophies differ—helps teams make an informed, pragmatic decision. Rather than replicating Spring's massive auto-proxy ecosystem, `aspectran-with-jpa` focuses on **delivering essential enterprise persistence capabilities through a lightweight architecture and a transparent lifecycle**.

### Feature-by-Feature Mapping

| Capability | Spring / Spring Data JPA | Aspectran (`aspectran-with-jpa`) | Notes |
| :--- | :--- | :--- | :--- |
| **Default Declarative Transactions** | Service/method-level `@Transactional` | `Activity`-scoped AOP (`EntityManagerAdvice`) + `@Hint(type = "transactional", ...)` | Aspectran shares the persistence context across an `Activity` and starts a physical transaction lazily only on write/transactional work |
| **Transaction Propagation & Boundaries** | `@Transactional(propagation = ...)`, `TransactionTemplate` | `JpaTransactionTemplate` + `TransactionDefinition` + `TransactionPropagation` (6 modes) | Supports `REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`, `rollbackFor`/`noRollbackFor`, and `timeoutSeconds` |
| **Read/Write Routing** | `AbstractRoutingDataSource` + `LazyConnectionDataSourceProxy` | `RoutingEntityQuery` / `RoutingEntityManagerAgent` | Automatic method-pattern and `@Hint(readOnly: true)` routing with built-in Primary-first (read-your-own-writes) consistency |
| **Replica Load Balancing & Failover** | Custom routing or driver-level configuration | `setReplicaEntityManagerFactoryBeanIds(...)` + `fallbackToPrimaryOnReplicaUnavailable` | Round-robin load balancing across replica pools with automatic failover to remaining replicas or Primary |
| **Multi-DataSource & Multi-Tenancy** | `AbstractRoutingDataSource` or manual Hibernate SPI wiring | `MultiDataSourceEntityQuery` / `MultiDataSourceEntityManagerAgent`, `TenantContext`, `EntityManagerFactoryBean.setUseTenantContext(true)` | Supports both N-database-per-tenant routing and Hibernate schema/discriminator multi-tenancy |
| **Repositories & QueryDSL** | `JpaRepository` (dynamic interface proxies), `QuerydslPredicateExecutor` | `AbstractJpaRepository`, `AbstractQuerydslRepository`, `EntityQuery` | QueryDSL is first-class at the engine level, with built-in allowlist/mapping sort protection via `QuerydslSortSupport` |
| **Pagination Model** | `Sort`, `Pageable`, `PageRequest`, `Slice`, `Page` | `Sort`, `Pageable`, `PageRequest`, `Slice`, `Page` | `Page.of(...)` automatically skips unnecessary `COUNT` queries on partial first/last pages |
| **JPA Auditing** | `@EnableJpaAuditing`, `AuditingEntityListener`, `AuditorAware` | `AuditingEntityListener`, `AuditingHandler`, `@CreatedDate`/`@LastModifiedDate`/`@CreatedBy`/`@LastModifiedBy`, `AuditorAware`, `DateTimeProvider` | Auto-detected and registered on `EntityManagerFactoryBean` startup and unregistered on `destroy()` |
| **Exception Translation** | `@Repository` AOP + `PersistenceExceptionTranslator` → `DataAccessException` | `DefaultPersistenceExceptionTranslator` → `JpaDataAccessException` hierarchy | Also integrates with `JpaTransactionTemplate` to translate deferred constraint violations thrown on `commit()` |
| **Batch & Streaming** | Manual `EntityManager` control or `JdbcTemplate` | `JpaBatchExecutor` (chunked flush/clear and Hibernate `StatelessSession` `insertStateless`), `JpaStreamSupport` | Prevents cursor leaks and auto-applies provider-specific read-only/fetch-size streaming hints |
| **Observability & Health Checks** | Actuator `DataSourceHealthIndicator`, external SQL loggers/libraries | `JpaQueryMonitor` (`JpaQueryStatistics`), `JpaHealthCheck` (`JpaHealthStatus`) | Built-in thread-scoped SQL counting and N+1 `SELECT` count assertions for tests and profiling |

### Design Philosophy and Aspectran Strengths

1.  **Transparent `Activity` Lifecycle with Fewer Proxy Pitfalls**: In Spring, internal self-invocations (`this.innerMethod()`) bypass `@Transactional` proxies silently. Aspectran uses a single `Activity`-scoped `EntityManagerAdvice` by default and expresses isolated boundaries (`REQUIRES_NEW`, `NOT_SUPPORTED`, etc.) explicitly via `JpaTransactionTemplate`, keeping transaction boundaries obvious in code.
2.  **First-Class QueryDSL Integration**: Rather than layering separate fragment interfaces, `EntityQuery` unifies `EntityManager` and `JPQLQueryFactory` in a single contract, and `AbstractQuerydslRepository` builds directly on top of it with safe dynamic sorting.
3.  **Zero Compile-Time Provider Lock-In**: `aspectran-with-jpa` connects to Hibernate and EclipseLink SPIs (`CurrentTenantIdentifierResolver`, `StatementInspector`, `StatelessSession`, `Statistics`, etc.) through dynamic proxies and reflection, keeping applications lightweight and portable on standard Jakarta Persistence 3.2.
4.  **Fast, Lightweight Bootstrapping**: Without heavy auto-configuration scanning, `EntityManagerFactoryBean` configures entity scanning, `hibernate.classLoaders`, Bean Validation `ValidatorFactory`, Auditing, and SQL monitoring cleanly in both Java and XML.

### Areas Not Included or Requiring Application Integration

Compared with the broader Spring ecosystem, the following capabilities are intentionally absent or require thin application-level integration:

*   **No Derived Query Proxies from Interface Method Names**: There is no runtime proxy generator for method-name query derivation such as `findByLastNameAndStatusOrderByCreatedAtDesc(...)`. Instead, repositories extend `AbstractJpaRepository` or `AbstractQuerydslRepository` and define explicit, type-safe QueryDSL or JPQL methods (which often improves readability and refactoring safety for complex queries).
*   **No Annotation-Driven Propagation Parameters**: Instead of annotating service methods with `@Transactional(propagation = Propagation.REQUIRES_NEW, rollbackFor = ...)`, use `JpaTransactionTemplate` with `TransactionDefinition` for custom propagation or rollback rules.
*   **No Built-In JTA / XA Two-Phase Commit (2PC) Coordinator**: `aspectran-with-jpa` optimizes `RESOURCE_LOCAL` (`EntityTransaction`) management across single or routed databases and does not bundle a distributed XA transaction manager (such as Atomikos or Narayana). Container-managed JTA setups require explicit JTA `DataSource` and provider JTA platform configuration.
*   **No Opinionated Security or Telemetry Auto-Binders**: Out-of-the-box adapters for frameworks such as Spring Security (`SecurityContextHolder`-backed `AuditorAware`) or Micrometer/OpenTelemetry registries are not bundled. Applications simply register their own `AuditorAware` bean and expose `JpaHealthCheck` or `JpaQueryMonitor` metrics through their chosen monitoring endpoints.

In short, Aspectran JPA trades Spring Data JPA's interface-derived query generation and sprawling auto-integrations for a **lean, predictable, enterprise-ready persistence layer** covering transaction propagation, Read/Write replica pooling and failover, multi-tenancy, exception translation, safe pagination, bulk batching, N+1 detection, and health checks.

## Appendix: Pointcut Patterns

Method for precisely filtering targets to which the transaction advice will be applied.
Aspectran pointcuts use `+:` (include) and `-:` (exclude) prefixes.
*   **Targeting specific Bean ID**: `+: **@entityQuery`
*   **Targeting specific Class/Interface**: `+: **@class:com.example.repository.*Repository`
*   **Package scope**: `+: **@class:com.example.service.**`

> 💡 **Note**\
> Built-in methods of `EntityQuery` and `EntityManagerAgent` are already annotated with `@Advisable`. When targeting custom service or repository classes/beans (`*Repository`, `com.example.service.**`) directly in a pointcut, annotate the target methods with **`@Advisable`** (or `@Async`) so Aspectran's proxy/advice mechanism can intercept them.

Aspectran JPA maintains a consistent persistence context and data integrity even across nested service and data access calls by sharing and reusing the active `EntityManager` and `EntityTransaction` managed by `EntityManagerAdvice` within the same `Activity` scope (starting a physical transaction only when `!transactional`).
