---
title: JPA Transaction Management Guide in Aspectran
subheadline: Practical Guides
---

Aspectran provides a powerful integration environment for processing complex database operations in an object-oriented manner by leveraging the **Jakarta Persistence API (JPA)**. In particular, it automatically manages the lifecycle of the `EntityManager` through **Aspect-Oriented Programming (AOP)** and supports both declarative and explicit transaction management.

This guide explains the core components of JPA, such as the **EntityManager**, the type-safe query builder **QueryDSL**, the supported implementations (**Hibernate** and **EclipseLink**), and the required **dependencies**.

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
> If you prefer to use plain JPA `EntityManager` capabilities without QueryDSL, you can configure an `EntityManagerAgent` bean via `DefaultEntityManagerAgent` or `RoutingEntityManagerAgent` to get the same declarative transaction management and dynamic routing support.

## 3. Supported JPA Providers (Hibernate and EclipseLink)

JPA is a specification, and a provider (implementation) is required to actually run it. Aspectran officially supports the two most widely used providers in the industry.

*   **Hibernate**: The most popular implementation, featuring powerful functionality and a vast ecosystem. This is the default recommended combination for Aspectran projects.
*   **EclipseLink**: The JPA reference implementation, which strictly adheres to the standard specification. It is often used in environments where Oracle database integration or strict standards compliance is required.

Aspectran provides a consistent transaction management experience regardless of the provider used through abstracted configurations, allowing you to choose the best fit for your project.

### Configuring `EntityManagerFactoryBean`

Aspectran's `EntityManagerFactoryBean` allows you to configure and register an `EntityManagerFactory` in Java code or XML without requiring a `persistence.xml` file. It automatically scans packages specified in `basePackages` to register `@Entity` classes, and provides lifecycle hooks that subclasses can override to customize vendor-specific properties:

*   `configuration()`: Creates or returns a customized `PersistenceConfiguration`.
*   `preConfigure(Map<String, Object>)` / `preConfigure(PersistenceConfiguration)`: Configures JPA vendor properties before the `EntityManagerFactory` is created.
*   `postConfigure(EntityManagerFactory)`: Performs post-initialization processing once the `EntityManagerFactory` is built.

Key provider-specific configuration points include:
*   **Hibernate**: Uses `HibernatePersistenceProvider` with `PersistenceUnitTransactionType.RESOURCE_LOCAL`, configuring properties such as `JdbcSettings.JAKARTA_NON_JTA_DATASOURCE`, `TransactionSettings.JTA_PLATFORM`, and `EnvironmentSettings.CLASSLOADERS`.
*   **EclipseLink**: Uses `PersistenceUnitProperties` to configure non-JTA data sources, logging (such as `Slf4jSessionLogger`), and other vendor settings.

## 4. How Transactions Work

JPA transactions in Aspectran are integrated into the lifecycle of a request processing unit called an **`Activity`**. By default, auto-registered transaction aspects operate with `JoinpointTargetType.ACTIVITY` (`order = 0`), maintaining a consistent persistence context and transaction across the entire `Activity` execution scope.

1.  **Initialization (Before)**: `EntityManagerAdvice` is called to set up the transaction configuration for the current context. By default, it employs a **Lazy Opening** strategy, where the database connection is not established immediately but delayed until it is actually needed. (You can switch to **Eager Opening** by calling `super.open()` in `@Before`.)
2.  **Logic Execution (Logic)**: When the first database operation occurs in the application, the `EntityManager` is activated. Read operations reuse the open `EntityManager` without forcing an unnecessary write transaction, while write or transactional operations (when `super.transactional()` is invoked) begin a physical `EntityTransaction` if one has not yet started (`!transactional`).
3.  **Successful Completion (After)**: If no exception occurs during logic execution, any active transaction is committed using `commit()`, and changes are permanently reflected in the database.
4.  **Exception Handling (Exception)**: If an exception occurs, any active transaction is immediately rolled back via `rollback()` to ensure data consistency.
5.  **Resource Cleanup (Finally)**: After the operation is complete, any remaining active transaction is safely rolled back, and the `EntityManager` and database connection are released via `close()`.

> 💡 **Note**\
> `AbstractEntityManagerProvider` throws an `IllegalStateException` if a direct database operation is executed while the current `Activity` is in a non-transactional `Activity.Mode.PROXY` context. When running JPA operations in background tasks or standalone proxy contexts, wrap the execution in an `InstantActivity`.

## 5. Dynamic Routing (Read-Write Splitting)

For high-availability environments where Primary (Write-capable) and Replica (Read-only) databases are operated separately, Aspectran automatically routes transactions based on method name patterns.

```java
@Component
@Bean(id = "entityQuery")
public class AppEntityQuery extends RoutingEntityQuery {
    public AppEntityQuery() {
        // (Primary Aspect ID, Replica Aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
    }
}
```
*   **Routing Priority**: If a Primary session is already open in the current execution context, it is reused even for read operations to guarantee read-your-own-writes consistency. Otherwise, if a Replica session is already open, that session is reused; when neither is open, Aspectran routes the call to the Primary or Replica aspect according to the method pattern.
*   **Automatic Pattern Matching**:
    *   Default read-only patterns for `RoutingEntityQuery`: `find*`, `getReference*`, `select*`, `from*`, `query*` (including QueryDSL read methods `select`, `selectDistinct`, `selectOne`, `selectZero`, `selectFrom`, `from`, `query`).
    *   Default read-only patterns for `RoutingEntityManagerAgent` (plain JPA without QueryDSL): `find*`, `getReference*` (with management methods excluded from the primary aspect).

> 💡 **Note**\
> When using `RoutingEntityQuery` or `RoutingEntityManagerAgent` without explicitly registering `primaryTxAspect` and `replicaTxAspect`, both aspects are auto-registered targeting the **same** `entityManagerFactoryBeanId`, and `EntityManagerAdvice` itself has no built-in `readOnly` flag. Therefore, to physically separate a Primary database (`entityManagerFactory`) and a Replica database (`readOnlyEntityManagerFactory`), you **must** explicitly define `primaryTxAspect` and `replicaTxAspect` (via `EntityManagerAdvice` subclasses or XML `<aspect>` definitions) bound to their respective `EntityManagerFactory` beans, and set `setEntityManagerFactoryBeanId(...)` when multiple factories exist.

## 6. Precise Control via the @Hint Annotation

Alongside automatic routing based on method names, you can use the `@Hint` annotation to attach a read-only transactional hint to a method's execution context and block write operations at runtime.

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
        // Routing to a replica session is driven by RoutingEntityQuery's select* pattern,
        // while @Hint(readOnly: true) acts as a safety guard that throws an IllegalStateException
        // if any data modification or locking operation is attempted within this context.
        return entityQuery.select(qMember).from(qMember).fetch();
    }
}
```

`@Hint(type = "transactional", value = "readOnly: true")` does **not** route the session to a replica on its own; rather, it acts as a write-protection guard (`assertNotReadOnly()`) within the active `Activity` context. Attempting any of the following operations while this hint is active immediately throws an `IllegalStateException`:
*   `EntityManager` write/lock methods: `persist`, `merge`, `remove`, `lock`, `refresh`, `createQuery(CriteriaUpdate / CriteriaDelete)`, `joinTransaction`
*   QueryDSL (`EntityQuery`) write methods: `insert`, `update`, `delete`

## 7. Auto-Registration vs. Explicit Aspect Definition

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

If you need fine-grained programmatic control over transaction opening strategies (Lazy vs. Eager) or lifecycle hooks, or if you need to bind separate aspects to distinct `EntityManagerFactory` beans (such as in Primary/Replica splitting), you can explicitly define an Aspect class inheriting from `EntityManagerAdvice`.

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
> `EntityManagerAdvice` holds **per-activity mutable state fields** (`entityManager`, `arbitrarilyClosed`, `transactional`). Therefore, any Aspect bean extending `EntityManagerAdvice` **must** be declared with **`@Scope(ScopeType.PROTOTYPE)`** (or `scope="prototype"` in XML) to prevent state corruption across concurrent threads. You can also configure `<aspect>` and `EntityManagerAdvice` beans directly using XML configuration.

## 8. Multi-EntityManagerFactory Environments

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

## 9. Dependencies

Key module information to include in your `pom.xml` to build an Aspectran JPA environment.

### Core Integration Module
`aspectran-with-jpa` includes `jakarta.persistence-api` (`3.2.0`) as a transitive dependency.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-jpa</artifactId>
    <version>${aspectran.version}</version> <!-- e.g. 9.8.4 -->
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

### JPA Implementation Choice (Pick one)
Choose one implementation that fits your project environment.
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
```

## Appendix: Pointcut Patterns

Method for precisely filtering targets to which the transaction advice will be applied.
Aspectran pointcuts use `+:` (include) and `-:` (exclude) prefixes.
*   **Targeting specific Bean ID**: `+: **@entityQuery`
*   **Targeting specific Class/Interface**: `+: **@class:com.example.repository.*Repository`
*   **Package scope**: `+: **@class:com.example.service.**`

> 💡 **Note**\
> Built-in methods of `EntityQuery` and `EntityManagerAgent` are already annotated with `@Advisable`. When targeting custom service or repository classes/beans (`*Repository`, `com.example.service.**`) directly in a pointcut, annotate the target methods with **`@Advisable`** (or `@Async`) so Aspectran's proxy/advice mechanism can intercept them.

Aspectran JPA maintains a consistent persistence context and data integrity even across nested service and data access calls by sharing and reusing the active `EntityManager` and `EntityTransaction` managed by `EntityManagerAdvice` within the same `Activity` scope (starting a physical transaction only when `!transactional`).
