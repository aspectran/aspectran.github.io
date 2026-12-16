---
title: Aspectran에서의 JPA 트랜잭션 관리 가이드
subheadline: 실용 가이드
---

Aspectran은 **JPA(Jakarta Persistence API)**를 활용하여 복잡한 데이터베이스 작업을 객체 지향적으로 처리할 수 있도록 강력한 통합 환경을 제공합니다. 특히 **AOP(Aspect-Oriented Programming)**를 통해 `EntityManager`의 생명주기를 자동으로 관리하며, 선언적이고 명시적인 트랜잭션 처리 방식을 지원합니다.

이 가이드에서는 JPA의 핵심인 **EntityManager**, 타입 세이프한 쿼리 빌더인 **QueryDSL**, 그리고 이를 지원하는 **Hibernate**와 **EclipseLink** 구현체 및 필요한 **의존성**에 대해 상세히 설명합니다.

## 1. JPA와 EntityManager의 이해

### JPA(Jakarta Persistence API) 개요
JPA는 자바 객체와 관계형 데이터베이스(RDB) 간의 데이터를 자동으로 연결해 주는 **ORM(Object-Relational Mapping)** 기술의 표준 사양입니다. 개발자가 복잡한 SQL 쿼리를 직접 작성하는 대신, 자바 클래스(Entity)를 통해 데이터를 관리할 수 있는 환경을 제공합니다.

### EntityManager의 핵심 역할
`EntityManager`는 JPA 환경에서 엔티티의 상태를 관리하고 데이터베이스 작업을 수행하는 핵심 인터페이스입니다.
*   **데이터 조작**: 객체를 DB에 저장(`persist`), 수정(`merge`), 삭제(`remove`), 조회(`find`)하는 기능을 제공합니다.
*   **영속성 컨텍스트(Persistence Context)**: 애플리케이션과 데이터베이스 사이에서 엔티티 객체를 관리하는 일종의 캐시 역할을 합니다. 트랜잭션 내에서 변경된 데이터를 추적하고, 가장 적절한 시점에 데이터베이스에 반영(Flush)하여 성능을 최적화합니다.

**Aspectran과의 통합**: Aspectran은 `EntityManager`의 생성부터 종료까지의 생명주기와 트랜잭션의 시작 및 완료를 AOP를 통해 자동화합니다. 이를 통해 개발자는 데이터베이스 연결 관리와 같은 반복적인 코드에서 벗어나 비즈니스 로직 구현에만 집중할 수 있습니다.

## 2. QueryDSL 통합 및 EntityQuery 활용

표준 JPA의 `EntityManager`는 강력한 기능을 제공하지만, 복잡한 동적 쿼리를 작성할 때 문자열 기반의 JPQL을 사용해야 한다는 제약이 있습니다. Aspectran은 이러한 제약을 극복하고 개발 생산성을 높이기 위해 **QueryDSL**을 엔진 레벨에서 통합하여 제공합니다.

### QueryDSL의 도입 이점
1.  **타입 안정성(Type-safety)**: 쿼리를 문자열이 아닌 자바 코드로 작성하므로, 구문 오류를 컴파일 시점에 즉시 발견할 수 있습니다.
2.  **동적 쿼리 구현의 용이성**: 복잡한 조건에 따른 쿼리 생성을 자바 메서드 호출 방식으로 직관적으로 처리할 수 있습니다.
3.  **생산성 향상**: IDE의 자동 완성 기능을 활용하여 쿼리를 작성할 수 있어 오타를 줄이고 개발 속도를 높일 수 있습니다.

### Aspectran의 EntityQuery 인터페이스
Aspectran은 `EntityManager`와 QueryDSL의 `JPQLQueryFactory` 기능을 결합한 **`EntityQuery`**를 제공합니다. 단일 인터페이스를 통해 표준 JPA 메서드와 QueryDSL의 유연한 API를 동시에 사용할 수 있습니다.

#### 데이터 접근 객체(DAO)에서의 활용 예시
```java
@Component
public class MemberDao {

    private final EntityQuery entityQuery;

    @Autowired
    public MemberDao(EntityQuery entityQuery) {
        this.entityQuery = entityQuery;
    }

    public Member findById(Long id) {
        // 표준 JPA 방식을 사용한 단일 객체 조회
        return entityQuery.find(Member.class, id);
    }

    public List<Member> findAllActive(String name) {
        // QueryDSL API를 사용한 타입 세이프한 동적 쿼리 작성
        QMember qMember = QMember.member;
        return entityQuery.selectFrom(qMember)
                .where(qMember.status.eq(Status.ACTIVE)
                       .and(qMember.name.contains(name)))
                .fetch();
    }

    public void save(Member member) {
        // 엔티티 영속화(저장)
        entityQuery.persist(member);
    }
}
```

> 💡 **팁**\
> QueryDSL 없이 순수 JPA `EntityManager` 기능만 사용하려는 경우에는 `DefaultEntityManagerAgent` 또는 `RoutingEntityManagerAgent`를 통해 `EntityManagerAgent` 빈을 구성해 동일한 선언적·동적 라우팅 트랜잭션 관리를 적용할 수 있습니다.

## 3. JPA 구현체 지원 (Hibernate 및 EclipseLink)

JPA는 표준 명세(Specification)이며, 이를 실제로 동작하게 하는 구현체(Provider)가 필요합니다. Aspectran은 업계에서 가장 널리 사용되는 두 가지 구현체를 공식 지원합니다.

*   **Hibernate**: 가장 높은 점유율을 가진 구현체로, 강력한 기능과 방대한 생태계를 갖추고 있습니다. Aspectran 프로젝트에서 기본적으로 권장되는 조합입니다.
*   **EclipseLink**: JPA 표준 참조 구현체(Reference Implementation)로, 표준 사양에 매우 충실합니다. 오라클 데이터베이스와의 연동이나 특정 표준 준수가 엄격한 환경에서 주로 사용됩니다.

Aspectran은 추상화된 설정을 통해 어떠한 구현체를 사용하더라도 동일한 트랜잭션 관리 경험을 제공하므로, 프로젝트의 특성에 맞춰 자유롭게 선택할 수 있습니다.

### EntityManagerFactoryBean 구성

Aspectran의 `EntityManagerFactoryBean`은 `persistence.xml` 없이도 Java 코드나 XML 설정만으로 `EntityManagerFactory`를 구성하고 등록할 수 있게 해 줍니다. `basePackages`에 지정된 패키지를 자동으로 스캔하여 `@Entity` 클래스를 등록하며, 하위 클래스에서 다음 라이프사이클 훅을 재정의해 구현체별 세부 속성을 설정할 수 있습니다.

*   `configuration()`: `PersistenceConfiguration`을 직접 생성하거나 반환할 때 사용합니다.
*   `preConfigure(Map<String, Object>)` / `preConfigure(PersistenceConfiguration)`: `EntityManagerFactory` 생성 전 JPA 벤더 속성을 구성합니다.
*   `postConfigure(EntityManagerFactory)`: `EntityManagerFactory` 초기화 완료 후 후처리가 필요할 때 사용합니다.

구현체별 주요 설정 포인트는 다음과 같습니다.
*   **Hibernate**: `HibernatePersistenceProvider`와 `PersistenceUnitTransactionType.RESOURCE_LOCAL`을 사용하고, `JdbcSettings.JAKARTA_NON_JTA_DATASOURCE`, `TransactionSettings.JTA_PLATFORM`, `EnvironmentSettings.CLASSLOADERS` 등을 설정합니다.
*   **EclipseLink**: `PersistenceUnitProperties`를 통해 비-JTA 데이터소스 및 로깅(`Slf4jSessionLogger`) 등의 구현체 속성을 구성합니다.

## 4. 트랜잭션 작동 원리

Aspectran의 JPA 트랜잭션은 **`Activity`**라고 불리는 요청 처리 단위의 생명주기에 통합되어 작동합니다. 기본적으로 자동 등록되는 트랜잭션 Aspect는 `JoinpointTargetType.ACTIVITY`(`order = 0`)를 대상으로 동작하여, 하나의 `Activity` 실행 범위 전체에서 일관된 영속성 컨텍스트와 트랜잭션을 유지합니다.

1.  **초기화 단계(Before)**: `EntityManagerAdvice`가 호출되어 현재 컨텍스트에 트랜잭션 설정을 수행합니다. 이때 DB 커넥션을 즉시 맺지 않고, 실제 필요 시점까지 지연시키는 **지연 오픈(Lazy Opening)** 전략을 기본적으로 취합니다. (필요 시 `@Before`에서 `super.open()`을 호출해 **즉시 오픈(Eager Opening)**으로 전환할 수도 있습니다.)
2.  **비즈니스 로직 실행(Logic)**: 애플리케이션에서 최초의 데이터베이스 작업이 발생할 때 `EntityManager`가 활성화됩니다. 단순 조회 시에는 트랜잭션을 불필요하게 시작하지 않고 열린 `EntityManager`를 재사용하며, 쓰기 작업이나 트랜잭션이 필요한 연산(`super.transactional()` 호출 시)에서 아직 트랜잭션이 시작되지 않았다면(`!transactional`) 물리적인 `EntityTransaction`을 시작합니다.
3.  **성공적인 완료(After)**: 로직 실행 중 예외가 발생하지 않으면 활성화된 트랜잭션을 `commit()`하여 변경 사항을 데이터베이스에 영구적으로 반영합니다.
4.  **예외 처리(Exception)**: 실행 중 예외가 발생하면 활성 트랜잭션을 즉시 `rollback()`하여 데이터의 일관성을 보장합니다.
5.  **리소스 반환(Finally)**: 작업 완료 후 열려 있는 활성 트랜잭션이 남아 있으면 안전하게 롤백한 뒤, 사용된 `EntityManager`와 데이터베이스 연결을 해제(`close()`)합니다.

> 💡 **주의**\
> `AbstractEntityManagerProvider`는 현재 `Activity`가 `Activity.Mode.PROXY`인 비-트랜잭션 프록시 컨텍스트에서 직접 데이터베이스 작업이 실행되는 것을 감지하면 `IllegalStateException`을 발생시킵니다. 백그라운드 작업 등 독립적인 실행 컨텍스트에서 JPA를 사용할 때는 `InstantActivity`로 감싸 실행해야 합니다.

## 5. 다이나믹 라우팅 (Read-Write Splitting)

고가용성 환경을 위해 Primary(쓰기 가능)와 Replica(읽기 전용) 데이터베이스를 분리하여 운영하는 경우, Aspectran은 메서드 명칭 패턴에 따라 자동으로 트랜잭션을 라우팅합니다.

```java
@Component
@Bean(id = "entityQuery")
public class AppEntityQuery extends RoutingEntityQuery {
    public AppEntityQuery() {
        // (프라이머리 Aspect ID, 레플리카 Aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
    }
}
```
*   **라우팅 우선순위**: 현재 실행 컨텍스트에서 이미 Primary 세션이 열려 있다면, 읽기 작업이라도 데이터 일관성(Read-your-own-writes)을 위해 Primary 세션을 우선 재사용합니다. 그 외에 이미 열린 Replica 세션이 있으면 이를 재사용하며, 둘 다 열려 있지 않을 때는 대상 메서드의 패턴에 따라 Primary 또는 Replica Aspect로 라우팅됩니다.
*   **자동 분석 패턴**:
    *   `RoutingEntityQuery` 기본 읽기 전용 패턴: `find*`, `getReference*`, `select*`, `from*`, `query*` (QueryDSL의 `select`, `selectDistinct`, `selectOne`, `selectZero`, `selectFrom`, `from`, `query` 메서드 포함)
    *   `RoutingEntityManagerAgent` (QueryDSL 미사용 순수 JPA) 기본 읽기 전용 패턴: `find*`, `getReference*` (이와 별도로 관리용 메서드 패턴은 Primary Aspect에서 제외됩니다.)

> 💡 **중요**\
> `RoutingEntityQuery`나 `RoutingEntityManagerAgent`를 사용할 때 `primaryTxAspect`와 `replicaTxAspect`를 별도로 등록하지 않으면, 내부적으로 두 Aspect 모두 **동일한** `entityManagerFactoryBeanId`를 대상으로 자동 등록되며 `EntityManagerAdvice` 자체에는 별도의 `readOnly` 속성이 없습니다. 따라서 실제로 Primary DB(`entityManagerFactory`)와 Replica DB(`readOnlyEntityManagerFactory`)를 물리적으로 분리하려면, 각 `EntityManagerFactory` 빈을 주입받는 `primaryTxAspect`와 `replicaTxAspect`를 명시적으로 정의(`EntityManagerAdvice` 상속 클래스 또는 XML `<aspect>`)해야 하며, 다중 팩토리 환경에서는 `setEntityManagerFactoryBeanId(...)`도 함께 지정해야 합니다.

## 6. @Hint 어노테이션을 통한 정밀 제어

메서드 명칭 기반의 자동 라우팅과 함께, `@Hint` 어노테이션을 사용하여 메서드 실행 컨텍스트에 트랜잭션 읽기 전용 힌트를 부여하고 쓰기 작업을 원천 차단할 수 있습니다.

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
        // RoutingEntityQuery의 select* 패턴에 의해 읽기 전용 세션으로 라우팅되며,
        // @Hint(readOnly: true)는 해당 컨텍스트 내에서 데이터 변경/잠금 시도 시
        // IllegalStateException을 발생시켜 읽기 전용 안전성을 강제합니다.
        return entityQuery.select(qMember).from(qMember).fetch();
    }
}
```

`@Hint(type = "transactional", value = "readOnly: true")` 자체가 세션을 레플리카로 라우팅하는 것은 아니며, 현재 `Activity` 컨텍스트에서 쓰기/잠금 작업이 호출되는지 감시하는 가드(`assertNotReadOnly()`)로 작동합니다. 이 힌트가 활성화된 상태에서 다음 작업이 호출되면 즉시 `IllegalStateException`이 발생합니다.
*   `EntityManager` 변경/잠금 메서드: `persist`, `merge`, `remove`, `lock`, `refresh`, `createQuery(CriteriaUpdate / CriteriaDelete)`, `joinTransaction`
*   QueryDSL(`EntityQuery`) 쓰기 메서드: `insert`, `update`, `delete`

## 7. 자동 Aspect 등록과 명시적 Aspect 정의 (Auto vs Explicit Definition)

### 자동 Aspect 등록 방식 (권장 기본 방식)

일반적인 단일 DB 환경에서는 별도의 Aspect 클래스를 작성하지 않아도 `DefaultEntityQuery` 또는 `DefaultEntityManagerAgent`(QueryDSL 미사용 순수 JPA용)를 빈으로 등록하는 것만으로 초기화 시점(`initialize()`)에 해당 `txAspect`가 자동으로 등록됩니다.

```java
@Component
@Bean(id = "entityQuery")
public class AppEntityQuery extends DefaultEntityQuery {
    public AppEntityQuery() {
        super("txAspect");
        // 필요 시 QueryDSL JPQLTemplates 커스터마이징
        // setTemplates(JPQLTemplates.DEFAULT);
    }
}
```

### 명시적 Aspect 정의 방식

트랜잭션의 오픈 전략(Lazy vs Eager)이나 생명주기 동작을 코드 레벨에서 직접 제어해야 하거나, Primary/Replica 분리 환경처럼 서로 다른 `EntityManagerFactory`에 각 Aspect를 바인딩해야 할 때는 `EntityManagerAdvice`를 상속받는 Aspect 클래스를 직접 정의할 수 있습니다.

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
        // 필수: 메서드가 정의되어야 트랜잭션 Advice가 활성화됩니다.
        // 옵션 1: 지연 오픈 (내용 비움 - 최초 DB 작업 시점에 open)
        // 옵션 2: 즉시 오픈 (super.open() 호출)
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
        // 참고: 강제 종료가 필요한 특수 상황에서는 super.close(true) 사용 가능
    }
}
```

> 💡 **주의**\
> `EntityManagerAdvice`는 내부적으로 `entityManager`, `arbitrarilyClosed`, `transactional` 등 **요청(`Activity`) 단위의 상태 필드**를 가집니다. 따라서 `EntityManagerAdvice`를 상속한 Aspect 빈은 반드시 **`@Scope(ScopeType.PROTOTYPE)`**(XML 설정에서는 `scope="prototype"`)으로 선언해야 스레드 간 상태 오염을 방지할 수 있습니다. XML 설정으로도 동일하게 `<aspect>`와 `EntityManagerAdvice` 빈을 직접 정의할 수 있습니다.

## 8. 다중 EntityManagerFactory 환경 구성

서로 다른 데이터베이스 시스템을 동시에 연결해야 하는 경우, 각 `EntityQuery`(또는 `EntityManagerAgent`) 빈이 어떤 `EntityManagerFactory`를 사용할지 명시적으로 지정할 수 있습니다.

```java
@Component
@Bean(id = "secondEntityQuery")
public class SecondEntityQuery extends DefaultEntityQuery {
    public SecondEntityQuery() {
        super("secondTxAspect");
        // 연동할 EntityManagerFactory 빈 ID를 명시적으로 설정
        setEntityManagerFactoryBeanId("secondEntityManagerFactory");
    }
}
```

컨테이너에 두 개 이상의 `EntityManagerFactory` 빈이 등록되어 있는데 `setEntityManagerFactoryBeanId(...)`로 사용할 팩토리를 지정하지 않으면, 초기화 과정에서 고유한 팩토리를 판별할 수 없어 `IllegalStateException`(`No unique EntityManagerFactory bean found`)이 발생합니다.

## 9. 의존성 구성 (Dependencies)

Aspectran JPA 환경을 구축하기 위해 `pom.xml`에 포함해야 할 주요 모듈 정보입니다.

### 핵심 통합 모듈
`aspectran-with-jpa`는 `jakarta.persistence-api`(3.2.0)를 전이 의존성(transitive dependency)으로 포함합니다.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-jpa</artifactId>
    <version>${aspectran.version}</version> <!-- 예: 9.8.4 -->
</dependency>
```

### QueryDSL 및 메타모델 생성 관련 의존성
QueryDSL을 사용하는 경우 `querydsl-jpa`와 Q-타입 엔티티 메타모델 생성을 위한 `querydsl-apt`(`jakarta` classifier)를 함께 구성합니다. (`jakarta.persistence-api` 3.2.0을 별도로 명시하여 버전을 고정할 수도 있습니다.)
```xml
<!-- Jakarta Persistence API 표준 인터페이스 (aspectran-with-jpa에 전이 포함됨) -->
<dependency>
    <groupId>jakarta.persistence</groupId>
    <artifactId>jakarta.persistence-api</artifactId>
    <version>3.2.0</version>
</dependency>

<!-- QueryDSL JPA 지원 라이브러리 -->
<dependency>
    <groupId>io.github.openfeign.querydsl</groupId>
    <artifactId>querydsl-jpa</artifactId>
    <version>7.8.2</version>
</dependency>

<!-- QueryDSL Q-Type 어노테이션 프로세서 (Jakarta EE 환경) -->
<dependency>
    <groupId>io.github.openfeign.querydsl</groupId>
    <artifactId>querydsl-apt</artifactId>
    <version>7.8</version>
    <classifier>jakarta</classifier>
    <scope>provided</scope>
</dependency>
```

### JPA 구현체 선택 (택 1)
프로젝트 환경에 맞는 구현체 하나를 선택하여 추가합니다.
```xml
<!-- Hibernate Core -->
<dependency>
    <groupId>org.hibernate.orm</groupId>
    <artifactId>hibernate-core</artifactId>
    <version>7.4.18.Final</version>
</dependency>

<!-- 또는 EclipseLink -->
<dependency>
    <groupId>org.eclipse.persistence</groupId>
    <artifactId>eclipselink</artifactId>
    <version>5.0.2</version>
</dependency>
```

## 부록: 포인트컷 패턴 예제 (Pointcut Patterns)

트랜잭션 어드바이스를 적용할 대상을 정교하게 필터링하는 방법입니다.
Aspectran의 포인트컷은 `+:`(포함)와 `-:`(제외) 접두사를 사용합니다.
*   **특정 빈 ID 대상**: `+: **@entityQuery`
*   **특정 클래스/인터페이스 대상**: `+: **@class:com.example.repository.*Repository`
*   **패키지 범위 지정**: `+: **@class:com.example.service.**`

> 💡 **참고**\
> `EntityQuery`나 `EntityManagerAgent`의 내장 메서드에는 `@Advisable`이 이미 선언되어 있습니다. 반면 사용자 정의 서비스나 리포지토리 클래스/빈(`*Repository`, `com.example.service.**`)의 메서드를 포인트컷 대상으로 직접 지정할 때는, Aspectran의 프록시/어드바이스 메커니즘이 해당 메서드를 가로챌 수 있도록 대상 메서드에 **`@Advisable`**(또는 `@Async`) 어노테이션을 부여해야 합니다.

Aspectran JPA는 동일한 `Activity` 실행 범위 내에서 `EntityManagerAdvice`를 통해 활성화된 `EntityManager`와 `EntityTransaction`을 공유·재사용(`!transactional` 확인 후 트랜잭션 시작)함으로써 중첩된 서비스/데이터 접근 호출에서도 일관된 영속성 컨텍스트와 데이터 무결성을 유지합니다.
