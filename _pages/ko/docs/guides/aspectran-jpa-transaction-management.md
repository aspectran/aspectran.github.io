---
title: Aspectran에서의 JPA 트랜잭션 관리 가이드
subheadline: 핵심 가이드
mermaid: true
---

Aspectran은 **JPA(Jakarta Persistence API)**를 사용하여 데이터베이스 작업을 객체 지향적으로 처리하고, 요청 처리 단위(`Activity`) 또는 서비스 메서드(`@Transactional` / `TransactionScope`)의 시작부터 종료까지 **`EntityManager`와 트랜잭션 생명주기를 자동으로 관리**해 줍니다. 일반 애플리케이션 개발에서는 `EntityManager`를 직접 열고 `getTransaction().begin()`·`commit()`·`rollback()`·`close()`를 챙기는 반복 코드 없이 **비즈니스 로직과 엔티티/쿼리 작성에만 집중**할 수 있습니다.

또한 단순한 CRUD를 넘어 **QueryDSL 일급 통합(`EntityQuery`)**과 엔터프라이즈 백엔드에 필요한 기능을 일관된 구조로 내장하고 있습니다:
*   선언적 Activity AOP 트랜잭션(`DefaultEntityQuery`, `DefaultEntityManagerAgent`, `EntityManagerAdvice`), 서비스/메서드 단위 선언적 트랜잭션(`@Transactional`), 경량 `TransactionScope` 기반 프로그래밍 방식 전파 제어(`JpaTransactionTemplate`) 및 간편한 `rollbackOnly` API
*   Read-Write 분리, 다중 Replica 라운드로빈 풀링 및 자동 장애 조치(Failover) (`RoutingEntityQuery`, `RoutingEntityManagerAgent`)
*   N개 멀티 데이터소스 및 멀티 테넌시 라우팅 (`MultiDataSourceEntityQuery`, `MultiDataSourceEntityManagerAgent`, `TenantContext`)
*   `EntityManagerFactoryBean` 기반 `persistence.xml` 없는 부트스트랩 (Hibernate / EclipseLink 공식 지원)
*   JPA Auditing, 구현체 비의존적 예외 변환, 리포지토리·QueryDSL 페이징(`PageQuery`, `Page`, `Slice`)·SQL/프로퍼티 인젝션 방지 동적 정렬, 청크 배치(`StatelessSession` 포함)·커서 스트리밍, SQL 실행 관측 및 헬스 체크

> 📌 **이 문서 읽는 순서 안내 (난이도별 로드맵)**
> *   **일반 웹/애플리케이션 입문 (`1장 ~ 3장`)**: 핵심 작동 원리, 5분 빠른 시작(의존성 + 최소 설정 + CRUD 예제), QueryDSL `EntityQuery` 및 리포지토리 추상화. **단일 DB를 사용하는 대부분의 프로젝트는 1~3장만 읽고 바로 개발을 시작할 수 있습니다.**
> *   **트랜잭션 세부 제어 (`4장 ~ 6장`)**: 자동 등록 vs 명시적 Aspect 정의(`EntityManagerAdvice` & 포인트컷), `@Transactional`과 `@Hint`의 역할 구분, 경량 `TransactionScope` 기반 `JpaTransactionTemplate`(`REQUIRED` / `REQUIRES_NEW` 등 전파 제어) 및 `rollbackOnly` API.
> *   **대규모/엔터프라이즈 확장 (`7장`)**: 다중 `EntityManagerFactory`, Read-Write 분리 및 Replica 풀링, N개 멀티 데이터소스·멀티 테넌시(Database-per-Tenant 및 Hibernate `@TenantId` 연동).
> *   **생산성 유틸리티 및 비교 (`8장 ~ 11장`)**: JPA Auditing, 예외 변환, 페이징(`PageQuery` vs `PageRequest`/`Page`/`Slice`)·정렬·배치·스트리밍, 쿼리 모니터링·헬스 체크, Spring Data JPA와의 비교.

## 1. JPA 핵심 개념과 Aspectran의 트랜잭션 원리

### JPA(Jakarta Persistence API) 개요
JPA는 자바 객체와 관계형 데이터베이스(RDB) 간의 데이터를 자동으로 연결해 주는 **ORM(Object-Relational Mapping)** 기술의 표준 사양입니다. 개발자가 반복적인 SQL을 직접 작성하는 대신, 자바 엔티티(`@Entity`) 클래스를 통해 데이터를 객체 지향적으로 다룰 수 있게 해 줍니다.

### EntityManager의 핵심 역할
`EntityManager`는 JPA 환경에서 엔티티의 상태를 관리하고 데이터베이스 작업을 수행하는 핵심 인터페이스입니다.
*   **데이터 조작**: 객체를 DB에 저장(`persist`), 수정(`merge`), 삭제(`remove`), 조회(`find`)하는 기능을 제공합니다.
*   **영속성 컨텍스트(Persistence Context)**: 애플리케이션과 데이터베이스 사이에서 엔티티 객체를 관리하는 1차 캐시 역할을 합니다. 트랜잭션 내에서 변경된 데이터를 자동 추적(Dirty Checking)하고, 적절한 시점에 데이터베이스에 반영(Flush)하여 성능을 최적화합니다.

**Aspectran과의 통합**: Aspectran은 `EntityManager`의 생성부터 종료까지의 생명주기와 트랜잭션의 시작 및 완료를 AOP를 통해 자동화합니다.

### 한눈에 보는 동작 흐름 (`EntityQuery` / `EntityManagerAgent`와 `EntityManagerAdvice`)
Spring에서 `@Transactional` + `EntityManager`를 쓰는 구조에 익숙하다면, Aspectran에서는 **`EntityQuery`(또는 `EntityManagerAgent`)가 프록시 진입점**, **`EntityManagerAdvice`가 실제 영속성 컨텍스트/트랜잭션 관리자** 역할을 맡는다고 이해하면 쉽습니다.

```mermaid
flowchart LR
    A["웹 요청 / Translet (Activity)"] --> B["Service"]
    B --> C["DAO / Repository"]
    C --> D["EntityQuery / EntityManagerAgent (@Advisable 프록시)"]
    D -->|AOP 가로채기| E["EntityManagerAdvice (open · tx · commit · rollback · close)"]
    E -->|필요 시점에 생성| F["EntityManagerFactory / DataSource"]
```

1.  개발자가 DAO나 Repository에서 `EntityQuery`(예: `DefaultEntityQuery`) 또는 `EntityManager`(예: `DefaultEntityManagerAgent`) 메서드를 호출합니다.
2.  해당 메서드에는 `@Advisable`이 붙어 있으므로 Aspectran AOP 프록시가 호출을 가로채 **`EntityManagerAdvice`**를 실행합니다.
3.  `EntityManagerAdvice`는 현재 요청(`Activity`) 안에서 `EntityManager`를 하나만 열어 재사용하고, 쓰기 시점에 트랜잭션을 시작해 요청 종료 시 자동 커밋·롤백 및 세션 정리를 수행합니다.

### 트랜잭션 작동 원리 (`Activity` 생명주기와 `EntityManagerAdvice`)
Aspectran의 JPA 트랜잭션은 **`Activity`**라고 불리는 요청 처리 단위의 생명주기에 통합되어 작동합니다. 기본적으로 자동 등록되는 트랜잭션 Aspect는 `JoinpointTargetType.ACTIVITY`(`order = 0`)를 대상으로 동작하여, 하나의 `Activity` 실행 범위 전체에서 일관된 영속성 컨텍스트와 트랜잭션을 유지합니다.

1.  **초기화 단계(Before)**: `EntityManagerAdvice`가 호출되어 현재 컨텍스트에 트랜잭션 설정을 수행합니다. 이때 DB 커넥션을 즉시 맺지 않고, 실제 필요 시점까지 지연시키는 **지연 오픈(Lazy Opening)** 전략을 기본적으로 취합니다. (필요 시 `@Before`에서 `super.open()`을 호출해 **즉시 오픈(Eager Opening)**으로 전환할 수도 있습니다.)
2.  **비즈니스 로직 실행(Logic)**: 애플리케이션에서 최초의 데이터베이스 작업이 발생할 때 `EntityManager`가 활성화됩니다.
    *   단순 조회 시에는 물리적 `EntityTransaction`을 불필요하게 시작하지 않고 열린 `EntityManager`를 재사용합니다.
    *   쓰기 작업(`persist`, `merge`, `remove`, `createQuery(CriteriaUpdate / CriteriaDelete)`, `insert`, `update`, `delete`, `executeUpdate`, `joinTransaction`, `getTransaction`)이나 트랜잭션이 필요한 연산에서는 `getTransactionalEntityManagerAdvice()`와 `transactional()`을 통해 물리적인 `EntityTransaction`을 시작합니다.
    *   `EntityManagerAdvice`에 `timeoutSeconds`가 설정되어 있으면 `EntityManager` 오픈 시 Jakarta Persistence 표준 타임아웃 힌트(`jakarta.persistence.query.timeout`)를 적용하고, 트랜잭션 시작 후 경과 시간을 검사해 만료 시 `IllegalStateException`을 발생시킵니다.
3.  **성공적인 완료(After)**: 로직 실행 중 예외가 발생하지 않았다면 활성화된 트랜잭션을 `commit()`합니다. 단, `EntityManagerAdvice`에 `rollbackOnly` 플래그(`setRollbackOnly()`)가 설정되어 있거나 `EntityTransaction.getRollbackOnly()`가 `true`인 경우에는 `commit()` 대신 자동으로 `rollback()`을 수행합니다.
4.  **예외 처리(Exception)**: 실행 중 예외가 발생하면 활성 트랜잭션을 즉시 `rollback()`하여 데이터의 일관성을 보장합니다.
5.  **리소스 반환(Finally)**: 작업 완료 후 열려 있는 활성 트랜잭션이 남아 있으면 안전하게 롤백한 뒤, 사용된 `EntityManager`와 데이터베이스 연결을 해제(`close()`)합니다. 이 과정에서 커밋/롤백 중 예외가 발생하더라도 `finally` 블록에서 `EntityManager` 리소스 누수를 방지합니다.

> 💡 **주의 (`Activity` AOP 한계 및 `Activity.Mode.PROXY` 제약)**\
> *   `Activity` 단위 AOP는 요청(`Translet`) 처리가 끝나는 시점에 미처리 예외가 없으면 커밋을 시도하므로, **컨트롤러가 서비스 예외를 `try-catch`로 잡아 에러 화면을 포워드·렌더링하는 흐름에서는 서비스 계층에 `@Transactional`이나 `JpaTransactionTemplate`을 적용해 경계를 분리**하는 것이 안전합니다.\
> *   `AbstractEntityManagerProvider`는 현재 `Activity`가 `Activity.Mode.PROXY`인 비-트랜잭션 프록시 컨텍스트에서 직접 데이터베이스 작업이 실행되는 것을 감지하면 `IllegalStateException`을 발생시킵니다. 백그라운드 작업 등 독립적인 실행 컨텍스트에서 JPA를 사용할 때는 `@Transactional`, `JpaTransactionTemplate`, 또는 `InstantActivity`로 경계를 열어 실행해야 합니다.

### 지원 JPA 구현체 (Hibernate & EclipseLink)
JPA는 표준 명세(Specification)이며, 이를 실제로 동작하게 하는 구현체(Provider)가 필요합니다. Aspectran은 업계에서 가장 널리 사용되는 두 가지 구현체를 공식 지원하며, 추상화된 설정을 통해 구현체와 무관하게 동일한 트랜잭션 관리 경험을 제공합니다.
*   **Hibernate**: 가장 높은 점유율을 가진 구현체로, 강력한 기능과 방대한 생태계를 갖추고 있습니다. Aspectran 프로젝트에서 기본적으로 권장되는 조합입니다.
*   **EclipseLink**: JPA 표준 참조 구현체(Reference Implementation)로, 표준 사양에 매우 충실합니다. 오라클 데이터베이스와의 연동이나 특정 표준 준수가 엄격한 환경에서 주로 사용됩니다. (SLF4J 연동을 위한 `com.aspectran.jpa.eclipselink.logging.Slf4jSessionLogger`도 함께 제공합니다.)

## 2. 5분 빠른 시작: 의존성 및 최소 구성으로 시작하기

단일 데이터베이스 환경에서 가장 빠르게 JPA + QueryDSL + 자동 트랜잭션을 구성하는 3단계 흐름입니다. 별도의 `EntityManagerAdvice`나 `<aspect>` 규칙을 직접 작성할 필요 없이 **의존성 추가 → `DataSource` & `EntityManagerFactoryBean` 설정 → `DefaultEntityQuery`(또는 `DefaultEntityManagerAgent`) 등록 → Entity/DAO/Service 작성**만으로 바로 동작합니다.

### 의존성 구성 (Dependencies)

#### 핵심 통합 모듈
`aspectran-with-jpa`는 `jakarta.persistence-api`(3.2.0)를 전이 의존성(Transitive Dependency)으로 포함합니다.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-jpa</artifactId>
    <version>${aspectran.version}</version> <!-- 예: 9.10.0 -->
</dependency>
```

#### QueryDSL 및 메타모델 생성 관련 의존성 (QueryDSL 사용 시)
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

#### JPA 구현체 및 선택 의존성
프로젝트 환경에 맞는 JPA 구현체 하나를 선택하여 추가합니다. Bean Validation 연동을 사용하려면 `hibernate-validator`를 함께 추가하면 `EntityManagerFactoryBean`이 `ValidatorFactory` 빈을 자동으로 감지해 연결합니다.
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

<!-- 선택: Jakarta Bean Validation 구현체 -->
<dependency>
    <groupId>org.hibernate.validator</groupId>
    <artifactId>hibernate-validator</artifactId>
    <version>9.2.0.Final</version>
</dependency>
```

### 1단계: `DataSource`와 `EntityManagerFactoryBean` 설정
[`EntityManagerFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-jpa/src/main/java/com/aspectran/jpa/EntityManagerFactoryBean.java)은 `persistence.xml` 없이도 Java 코드나 XML 설정만으로 Jakarta Persistence 3.2 `PersistenceConfiguration` 기반의 `EntityManagerFactory`를 구성하고 등록할 수 있게 해 줍니다. 필요한 경우 `META-INF/persistence.xml` 기반 부트스트랩도 지원합니다.

```xml
<!-- 1. 커넥션 풀(DataSource) 정의 -->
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

<!-- 2. EntityManagerFactory 정의 (persistence.xml 없이 자동 엔티티 스캔) -->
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

#### `EntityManagerFactoryBean` 상세 설정 옵션

**1) 관리 대상 클래스 스캔 및 선언적 설정**
*   **자동 스캔 범위**: `packagesToScan`(미지정 시 `BeanRegistry`의 `basePackages`)에 지정된 패키지를 자동으로 스캔하여 `@Entity`, `@MappedSuperclass`, `@Embeddable`, `@Converter` 어노테이션이 붙은 클래스를 모두 등록합니다.
*   **직접 지정**: `managedClasses`로 엔티티 클래스를 직접 등록하거나 `mappingFiles`로 ORM 매핑 파일 경로를 지정할 수 있습니다.
*   **선언적 속성**: XML이나 Java 설정에서 `provider`(`providerClass`), `transactionType`(`PersistenceUnitTransactionType` 또는 `"RESOURCE_LOCAL"`, `"JTA"` 문자열), `nonJtaDataSource` / `nonJtaDataSourceName`, `jtaDataSource` / `jtaDataSourceName`, `sharedCacheMode`(Enum 또는 문자열), `validationMode`(Enum 또는 문자열), `properties`를 모두 선언적으로 설정할 수 있습니다.
*   **`persistence.xml` 부트스트랩**: `usePersistenceXml`을 `true`로 설정하면 `PersistenceConfiguration` 대신 `Persistence.createEntityManagerFactory(persistenceUnitName, properties)` 경로로 기존 `META-INF/persistence.xml` 설정을 그대로 사용할 수 있습니다.

**2) 엔터프라이즈 자동 구성 기능**
*   **Hibernate `ClassLoader` 자동 설정 (`autoConfigureHibernateClassLoader`, 기본값 `true`)**: Hibernate 구현체 사용 시 `hibernate.classLoaders` 속성이 명시되지 않았으면 Aspectran 컨텍스트의 `ClassLoader`를 자동으로 바인딩하여 동적 클래스 로딩 충돌(`ClassCastException`)을 예방합니다.
*   **Bean Validation `ValidatorFactory` 자동 감지 (`autoDetectValidationFactory`, 기본값 `true`)**: `validationMode != NONE`이고 `validationFactory`가 수동 지정되지 않았으며 컨텍스트에 유일한 `jakarta.validation.ValidatorFactory` 빈이 등록되어 있으면 자동으로 `jakarta.persistence.validation.factory`(`PersistenceConfiguration.VALIDATION_FACTORY`)에 연결합니다. 물론 `setValidationFactory(...)`로 직접 지정할 수도 있습니다.
*   **멀티 테넌시 `TenantContext` 연동 (`useTenantContext`, `defaultTenant`)**: `useTenantContext`를 `true`로 설정하면 Hibernate의 `hibernate.multi_tenant_identifier_resolver`에 `TenantContext` 기반 동적 프록시를 자동 등록합니다.
*   **SQL 실행 모니터 연동 (`queryMonitorEnabled`)**: `true`로 설정하면 Hibernate에는 `hibernate.session_factory.statement_inspector` 프록시를, EclipseLink에는 `eclipselink.session-event-listener`(`EclipseLinkQueryMonitorListener`)를 자동 등록하여 `JpaQueryMonitor`가 실행 SQL을 수집할 수 있게 합니다.
*   **JPA Auditing 자동 연결**: `auditingHandler`, `auditorAware`, `dateTimeProvider` 속성 또는 컨텍스트에 등록된 해당 타입의 빈을 자동 감지해 `AuditingEntityListener`에 바인딩하며, 팩토리 종료(`destroy()`) 시 해당 `ClassLoader` 매핑을 안전하게 해제합니다.

**3) 하위 클래스 라이프사이클 훅 및 구현체별 설정 포인트**
하위 클래스에서 다음 라이프사이클 훅을 재정의해 구현체별 세부 속성을 코드로 구성할 수도 있습니다.
*   `configuration()`: `PersistenceConfiguration`을 직접 생성하거나 반환할 때 사용합니다.
*   `preConfigure(Map<String, Object>)` / `preConfigure(PersistenceConfiguration)`: `EntityManagerFactory` 생성 전 JPA 벤더 속성을 구성합니다.
*   `postConfigure(EntityManagerFactory)`: `EntityManagerFactory` 초기화 완료 후 후처리가 필요할 때 사용합니다.
*   **Hibernate**: `HibernatePersistenceProvider`와 `PersistenceUnitTransactionType.RESOURCE_LOCAL`을 사용하고, `JdbcSettings.JAKARTA_NON_JTA_DATASOURCE`, `TransactionSettings.JTA_PLATFORM` 등을 설정합니다. (`hibernate.classLoaders`는 기본 자동 설정됩니다.)
*   **EclipseLink**: `PersistenceUnitProperties`를 통해 비-JTA 데이터소스 및 로깅(`Slf4jSessionLogger`) 등의 구현체 속성을 구성합니다.

### 2단계: 단일 DB용 `DefaultEntityQuery`(또는 `DefaultEntityManagerAgent`) 등록
일반적인 단일 DB 환경에서는 별도의 Aspect 클래스를 작성하지 않아도 `DefaultEntityQuery`(QueryDSL + JPA 통합) 또는 `DefaultEntityManagerAgent`(QueryDSL 미사용 순수 JPA용)를 빈으로 등록하는 것만으로 초기화 시점(`initialize()`)에 해당 `txAspect`가 자동으로 등록됩니다.

**방법 A: Java 클래스로 정의 (권장)**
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
        // 컨텍스트에 EntityManagerFactory가 1개뿐이면 생략 가능 (다중 DB 환경에서는 필수 지정)
        // setEntityManagerFactoryBeanId("entityManagerFactory");
        // 필요 시 QueryDSL JPQLTemplates 커스터마이징
        // setTemplates(JPQLTemplates.DEFAULT);
    }

}
```

**방법 B: XML로 정의**
```xml
<bean id="entityQuery" class="com.aspectran.jpa.querydsl.DefaultEntityQuery">
    <argument>txAspect</argument>
    <property name="targetBeanId">entityQuery</property>
    <property name="entityManagerFactoryBeanId">entityManagerFactory</property>
</bean>
```

### 3단계: Entity, DAO(또는 Repository), Service 연결해 바로 실행하기
이제 엔티티 클래스와 `EntityQuery`를 주입받는 DAO(또는 `AbstractQuerydslRepository`), 그리고 이를 호출하는 Service를 작성합니다.

```java
// 1. 엔티티 클래스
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
// 2. DAO 구현 (EntityQuery 주입)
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
// 3. Service / Translet에서 호출: 별도 트랜잭션 코드 없이 Activity 단위로 자동 커밋/롤백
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
        memberDao.save(member); // 첫 쓰기 작업 시 트랜잭션 자동 시작
        return memberDao.findById(member.getId()); // 동일 영속성 컨텍스트 공유 후 Activity 종료 시 자동 커밋
    }
}
```

> 💡 **여기까지가 기본 구성의 전부입니다!**\
> 웹 요청(`Translet`)이나 `InstantActivity`가 `MemberService.registerAndFetch()`를 호출하면, `entityQuery`의 `EntityManagerAdvice`가 자동으로 `EntityManager`와 트랜잭션을 열고 정상 종료 시 `commit()`, 예외 발생 시 `rollback()` 후 자원을 해제합니다.

## 3. QueryDSL 통합 및 리포지토리 추상화

표준 JPA의 `EntityManager`는 강력한 기능을 제공하지만, 복잡한 동적 쿼리를 작성할 때 문자열 기반의 JPQL을 사용해야 한다는 제약이 있습니다. Aspectran은 이러한 제약을 극복하고 개발 생산성을 높이기 위해 **QueryDSL**을 엔진 레벨에서 통합하여 제공합니다.

### QueryDSL의 도입 이점
1.  **타입 안정성(Type-safety)**: 쿼리를 문자열이 아닌 자바 코드로 작성하므로, 구문 오류를 컴파일 시점에 즉시 발견할 수 있습니다.
2.  **동적 쿼리 구현의 용이성**: 복잡한 조건에 따른 쿼리 생성을 자바 메서드 호출 방식으로 직관적으로 처리할 수 있습니다.
3.  **생산성 향상**: IDE의 자동 완성 기능을 활용하여 쿼리를 작성할 수 있어 오타를 줄이고 개발 속도를 높일 수 있습니다.

### Aspectran의 `EntityQuery` 인터페이스
Aspectran은 `EntityManager`와 QueryDSL의 `JPQLQueryFactory` 기능을 결합한 **`EntityQuery`**를 제공합니다. 단일 인터페이스를 통해 표준 JPA 메서드와 QueryDSL의 유연한 API를 동시에 사용할 수 있습니다.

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

> 💡 **팁 (QueryDSL 없이 순수 JPA만 사용하는 경우)**\
> QueryDSL 없이 순수 JPA `EntityManager` 기능만 사용하려는 경우에는 `DefaultEntityManagerAgent`, `RoutingEntityManagerAgent`, 또는 `MultiDataSourceEntityManagerAgent`를 통해 `EntityManager` 빈을 구성해 동일한 선언적·동적 라우팅 트랜잭션 관리를 적용할 수 있습니다.

### 표준 JPA 및 QueryDSL 리포지토리 추상화
DAO마다 반복적인 CRUD(`save`, `findById`, `deleteById`, 페이징/정렬) 코드를 직접 작성하지 않도록 두 가지 기반 클래스를 제공합니다:
*   **[`AbstractJpaRepository<T, ID>`](https://github.com/aspectran/aspectran/blob/master/with-jpa/src/main/java/com/aspectran/jpa/repository/AbstractJpaRepository.java)** (`com.aspectran.jpa.repository`): `save`(`persist`/`merge` 자동 분기), `saveAll`, `persist`, `merge`, `findById`, `getReferenceById`, `existsById`, `findAll()`, `findAll(Sort)`, `findAll(Pageable)`, `findAll(PageQuery)`, `count()`, `delete`, `deleteById`, `deleteAll`, `flush`, `clear` 등 표준 CRUD와 Criteria 기반 페이징·정렬 메서드를 제공합니다.
*   **[`AbstractQuerydslRepository<T, ID>`](https://github.com/aspectran/aspectran/blob/master/with-jpa/src/main/java/com/aspectran/jpa/querydsl/support/AbstractQuerydslRepository.java)** (`com.aspectran.jpa.querydsl.support`): `AbstractJpaRepository`를 상속하면서 QueryDSL의 `EntityQuery`와 Q-타입 `EntityPath<T>`를 결합하여 `selectFrom()`, `findOne(Predicate)`, `findAll(Predicate, Sort, ...)`, `findAll(Predicate, Pageable, ...)`, `findAll(Predicate, PageQuery, ...)`, `findSlice(Predicate, Pageable, ...)`, `count(Predicate)`, `exists(Predicate)`를 제공합니다.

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
        // 허용된 정렬 프로퍼티(id, name, createdAt)만 허용
        return findAll(predicate, pageable, "id", "name", "createdAt");
    }
}
```

## 4. 자동 Aspect 등록 vs. 명시적 Aspect 정의 (`EntityManagerAdvice`)

### 자동 Aspect 등록 방식 (권장 기본 방식)
2장에서 본 것처럼 `DefaultEntityQuery` 또는 `DefaultEntityManagerAgent` 빈을 등록하면 초기화 시점(`initialize()`)에 지정된 `txAspect`가 컨텍스트에 없을 경우 내부적으로 `EntityManagerAdviceRegister`가 자동 생성해 등록합니다.

### 명시적 Aspect 정의 방식
트랜잭션의 오픈 전략(Lazy vs Eager), 타임아웃(`setTimeoutSeconds`), 또는 생명주기 동작을 코드 레벨에서 직접 제어해야 하거나, 각 Aspect를 수동으로 세밀하게 구성해야 할 때는 `EntityManagerAdvice`를 상속받는 Aspect 클래스를 직접 정의할 수 있습니다.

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

> 💡 **주의 (`@Scope(ScopeType.PROTOTYPE)` 필수 및 커스텀 Aspect 호환성)**\
> `EntityManagerAdvice`는 내부적으로 `entityManager`, `arbitrarilyClosed`, `transactional`, `rollbackOnly` 등 **요청(`Activity`) 단위의 상태 필드**를 가집니다. 따라서 `EntityManagerAdvice`를 상속한 Aspect 빈은 반드시 **`@Scope(ScopeType.PROTOTYPE)`**(XML 설정에서는 `scope="prototype"`)으로 선언해야 스레드 간 상태 오염을 방지할 수 있습니다. XML 설정으로도 동일하게 `<aspect>`와 `EntityManagerAdvice` 빈을 직접 정의할 수 있으며, `EntityManagerAdvice` 생성자나 `setEntityManagerFactorySupplier(...)`를 통해 지연 팩토리 해석도 가능합니다.\
> 또한 개발자가 XML이나 `@Aspect` 클래스로 독자적인 Aspect를 정의하여 `AspectRuleRegistry`에 이미 동일한 `txAspectId`가 존재하더라도, `AbstractEntityManagerProvider` 초기화 시 `EntityManagerAdviceRegister.registerTransactionSupport()`가 `TransactionContext` 어드바이스 팩토리와 `JpaTransactionalInterceptor`를 등록하고 Activity 단위 어드바이스 역시 `TransactionContext.trackAdviceIfAbsent(...)`로 추적하므로, 커스텀 Aspect 환경에서도 `@Transactional`과 `JpaTransactionTemplate`이 그대로 동작합니다.

### 포인트컷 패턴 예제 (Pointcut Patterns)
Aspectran의 포인트컷은 `transletPattern@beanOrClassPattern^methodPattern` 구조를 따르며 `+:`(포함)와 `-:`(제외) 접두사를 사용합니다.
*   **특정 빈 ID 대상**: `+: **@entityQuery`
*   **특정 클래스/인터페이스 대상**: `+: **@class:com.example.repository.*Repository`
*   **패키지 범위 지정**: `+: **@class:com.example.service.**`

> 💡 **참고 (`@Advisable` 어노테이션)**\
> `EntityQuery`나 `EntityManagerAgent`의 내장 메서드에는 `@Advisable`이 이미 선언되어 있습니다. 반면 사용자 정의 서비스나 리포지토리 클래스/빈(`*Repository`, `com.example.service.**`)의 메서드를 포인트컷 대상으로 직접 지정할 때는, Aspectran의 프록시/어드바이스 메커니즘이 해당 메서드를 가로챌 수 있도록 대상 메서드에 **`@Advisable`**(또는 `@Async`) 어노테이션을 부여해야 합니다.
>
> Aspectran JPA는 동일한 `Activity` 실행 범위 내에서 `EntityManagerAdvice`를 통해 활성화된 `EntityManager`와 `EntityTransaction`을 공유·재사용(`!transactional` 확인 후 트랜잭션 시작)함으로써 중첩된 서비스/데이터 접근 호출에서도 일관된 영속성 컨텍스트와 데이터 무결성을 유지합니다.

## 5. `@Transactional` 선언적 트랜잭션과 `@Hint`의 정밀 제어

Aspectran JPA에서는 서비스/메서드 단위의 **`@Transactional`**(`com.aspectran.jpa.tx.Transactional`)과 실행 힌트를 전달하는 **`@Hint(type = "transactional", ...)`**를 함께 제공합니다. 두 어노테이션은 **트랜잭션 경계를 직접 여는지 여부**에 따라 명확한 역할 구분을 가집니다.

### 서비스/메서드 단위 선언적 트랜잭션 (`@Transactional`)
[`@Transactional`](https://github.com/aspectran/aspectran/blob/master/with-jpa/src/main/java/com/aspectran/jpa/tx/Transactional.java)은 서비스 클래스나 개별 메서드에 선언하여 **경량 `TransactionScope` 기반의 독립적인 트랜잭션 경계**를 적용합니다. `EntityManagerAdviceRegister`(또는 커스텀 Aspect 환경의 `registerTransactionSupport()`)가 `ActivityContext`에 `JpaTransactionalInterceptor`(`BeanMethodInterceptor`)를 자동 등록하므로 별도의 Aspect 설정 없이 즉시 동작합니다.

*   **컨트롤러 예외 처리와의 격리**: 메서드가 반환될 때 커밋하고 예외를 던지면 즉시 롤백합니다. 따라서 컨트롤러가 서비스 예외를 `try-catch`로 잡아 에러 화면을 포워드·렌더링하더라도 서비스 내부의 부분 변경이 커밋되지 않습니다.
*   **무(`No-Activity`) 컨텍스트 지원**: `InstantActivity`를 생성하지 않고 스레드 로컬 `TransactionScope`를 사용하므로, 웹 요청(`Activity`) 밖의 스케줄러·배치·단위 테스트에서도 그대로 동작합니다.
*   **지원 속성**:
    *   `propagation`: `TransactionPropagation` (`REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`)
    *   `readOnly`: 읽기 전용 모드(`FlushModeType.COMMIT`, 벤더 읽기 전용 힌트 적용, 쓰기 차단 및 Replica 라우팅 우선) (기본값 `false`)
    *   `timeoutSeconds`: 트랜잭션 및 쿼리 제한 시간(초, 기본값 `-1`)
    *   `rollbackFor` / `noRollbackFor`: Checked 예외 포함 롤백/커밋 예외 규칙 지정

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
        // flush/commit 시점 제약 위반이나 런타임 예외가 발생하면
        // 컨트롤러가 try-catch로 잡더라도 registerMember() 종료 시 즉시 롤백됩니다.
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

> ⚠️ **주의 (같은 빈 내부 자기 호출 — Self-Invocation)**\
> `@Transactional`은 Aspectran의 빈 프록시(`BeanMethodInterceptor`)를 통해 동작하므로, 동일 클래스 내부에서 `this.otherMethod()`처럼 직접 호출하면 프록시를 거치지 않아 적용되지 않습니다. 동일 빈 내부에서 새로운 전파 경계(`REQUIRES_NEW` 등)나 코드 블록 단위 경계가 필요할 때는 6장의 `JpaTransactionTemplate`을 사용하세요.

### `@Hint` 어노테이션을 통한 정밀 제어

메서드 명칭 기반의 자동 라우팅과 함께, Aspectran의 `@Hint` 어노테이션을 사용하여 트랜잭션 경계를 새로 열지 않고도 메서드 실행 컨텍스트에 읽기 전용 제약, 쿼리 라우팅 힌트, 멀티 데이터소스 타깃 힌트를 정밀하게 부여할 수 있습니다.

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
        // RoutingEntityQuery 환경에서는 select*/createQuery* 모두 Replica로 라우팅되며,
        // @Hint(readOnly: true)는 해당 컨텍스트 내에서 데이터 변경/잠금 시도 시
        // IllegalStateException을 발생시켜 읽기 전용 안전성을 강제합니다.
        return entityQuery.select(qMember).from(qMember).fetch();
    }

    @Hint(type = "transactional", value = "target: tenantA")
    public List<Member> findTenantAMembers() {
        // MultiDataSourceEntityQuery 환경에서 해당 Activity의 대상 팩토리를 tenantA로 지정
        return entityQuery.selectFrom(qMember).fetch();
    }
}
```

### `@Hint(type = "transactional", value = "readOnly: true")`의 작동 방식
1.  **쓰기/잠금 가드 (`assertNotReadOnly()`)**: 이 힌트가 활성화된 상태에서 아래 변경/잠금 메서드가 호출되면 즉시 `IllegalStateException`이 발생합니다.
    *   `EntityManager` 변경/잠금 메서드: `persist`, `merge`, `remove`, `lock`, `refresh`, `createQuery(CriteriaUpdate / CriteriaDelete)`, `joinTransaction`
    *   QueryDSL(`EntityQuery`) 쓰기 메서드: `insert`, `update`, `delete`
    *   네이티브/명명 쿼리의 `createQuery` 등 일반 쿼리 메서드에서도 실제 변경 연산(`executeUpdate`)을 시도하거나 읽기 전용 `EntityManagerAdvice`가 `transactional()`을 호출할 때 차단됩니다.
2.  **`RoutingEntityQuery` / `RoutingEntityManagerAgent`의 쿼리 라우팅 연계**: 아직 Primary 세션이 열리지 않은 상태에서 `@Hint(type = "transactional", value = "readOnly: true")`가 활성화되어 있으면, `createQuery*`, `createNamedQuery*`, `createNativeQuery*` 등 메서드 이름만으로 읽기 여부를 판별하기 어려운 JPA 쿼리 생성 메서드까지도 Replica 어드바이스로 라우팅됩니다.
3.  **엔진 레벨 최적화**: `EntityManagerAdvice` 자체에 `readOnly` 속성이 설정되어 있으면(예: Replica 어드바이스 또는 `@Transactional(readOnly = true)` / `JpaTransactionTemplate`의 `readOnly` 정의), 해당 어드바이스 내에서의 `transactional()` 진입을 차단하고 `EntityManager` 오픈 시 `FlushModeType.COMMIT` 및 구현체별 읽기 전용 힌트(`org.hibernate.readOnly = true`, `eclipselink.read-only = true`)를 자동 적용해 더티 체킹 비용을 절감합니다.

### `@Transactional` vs `@Hint(type = "transactional", ...)` vs `JpaTransactionTemplate` 비교

| 구분 | `@Transactional` | `@Hint(type = "transactional", ...)` | `JpaTransactionTemplate` |
| :--- | :--- | :--- | :--- |
| **트랜잭션 경계 생성** | **예** (메서드 단위 경량 `TransactionScope`) | **아니오** (기존 Activity 또는 외부 경계에 힌트만 전달) | **예** (코드 블록 단위 경량 `TransactionScope`) |
| **컨트롤러 `try-catch` 격리** | **안전** (메서드 종료 시 즉시 커밋/롤백) | 외부 Activity AOP 사용 시 컨트롤러가 예외를 잡으면 커밋될 수 있음 | **안전** (블록 종료 시 즉시 커밋/롤백) |
| **`Activity` 없이 단독 호출** | 가능 (`TransactionScope` 자체 동작) | 불가 (`Activity` 힌트 스택 필요) | 가능 (`TransactionScope` 자체 동작) |
| **주요 강점 / 용도** | **일반 Service 계층의 표준 트랜잭션 선언** (`propagation`, `readOnly`, `timeoutSeconds`, `rollbackFor`) | 경계를 새로 열지 않는 읽기 전용 가드, `propagated = false` 프레임 격리, `target`/`tenant` 라우팅 힌트, 커스텀 Aspect 연동 | 외부 I/O 구간 분리, 동일 클래스 내부 `REQUIRES_NEW` 전환 등 **세밀한 블록 제어** |

> 💡 **권장 가이드**\
> 일반적인 서비스 메서드의 트랜잭션(`readOnly`, `timeoutSeconds`, 전파, 롤백 규칙)에는 **`@Transactional`을 표준으로 사용**하고, **`@Hint(type = "transactional", ...)`은 트랜잭션 경계를 새로 열지 않고 라우팅 타깃(`target`/`tenant`)이나 읽기 전용 가드만 부여해야 할 때(또는 커스텀 Activity Aspect와 연동할 때)** 사용하세요.

## 6. 프로그래밍 방식 트랜잭션 경계 제어 (`JpaTransactionTemplate`)

기본 AOP 기반 트랜잭션(`Activity` 단위)은 웹 요청 전체에서 하나의 영속성 컨텍스트를 공유하는 데 매우 편리하지만, 다음과 같은 엔터프라이즈 시나리오에서는 **서비스 또는 코드 블록 단위의 명시적 트랜잭션 경계**가 필요합니다.
*   외부 HTTP API 호출이나 파일 I/O가 길어져 DB 커넥션을 요청 종료 시점까지 점유하지 않도록 DB 작업 구간만 짧게 커밋해야 할 때
*   결제/주문 처리 중 감사 로그나 실패 이력 저장을 본 트랜잭션의 롤백과 무관하게 **독립 커밋(`REQUIRES_NEW`)**해야 할 때
*   배치/백그라운드 스레드나 `Activity` 밖에서 명시적 트랜잭션을 시작하고 싶을 때
*   체크 예외(`Exception`) 발생 시에도 롤백하거나 특정 비즈니스 예외는 롤백에서 제외(`rollbackFor` / `noRollbackFor`)하고 싶을 때

이를 위해 `com.aspectran.jpa.tx` 패키지는 `InstantActivitySupport`를 상속하면서도 매번 무거운 `InstantActivity`를 생성하지 않고 **`TransactionContext`의 경량 스레드 로컬 `TransactionScope` 스택**으로 경계를 관리하는 **`JpaTransactionTemplate`**을 제공합니다.

### 지원되는 전파 속성 (`TransactionPropagation`)

| 전파 속성 | 기존 트랜잭션이 있는 경우 | 기존 트랜잭션이 없는 경우 | 설명 |
| :--- | :--- | :--- | :--- |
| `REQUIRED` (기본값) | 현재 트랜잭션에 참여 | 새 경량 `TransactionScope` 경계 생성 | 가장 일반적인 기본 전파 방식 |
| `REQUIRES_NEW` | 기존 트랜잭션을 잠시 보류하고 독립적인 새 `TransactionScope` 시작 | 새 경량 `TransactionScope` 경계 생성 | 감사 로그, 이력 저장 등 독립 커밋 필요 시 사용 |
| `SUPPORTS` | 현재 트랜잭션에 참여 | 트랜잭션 없이 실행 | 읽기 전용 유틸리티 등에서 유연하게 사용 |
| `NOT_SUPPORTED` | 기존 트랜잭션을 잠시 보류하고 비트랜잭션으로 실행 | 트랜잭션 없이 실행 | 외부 API 대기 등 DB 커넥션을 오래 잡지 않아야 할 때 사용 |
| `MANDATORY` | 현재 트랜잭션에 참여 | `IllegalStateException` 발생 | 반드시 상위 트랜잭션 내에서만 호출되어야 하는 메서드에 사용 |
| `NEVER` | `IllegalStateException` 발생 | 트랜잭션 없이 실행 | 트랜잭션 내부에서 호출되어서는 안 되는 작업에 사용 |

### `TransactionDefinition`과 `TransactionStatus`

*   `TransactionDefinition`: 불변 객체로 `defaults()`, `readOnly()`, `requiresNew()` 정적 팩토리와 `TransactionDefinition.builder()`를 제공합니다.
    *   `propagation(TransactionPropagation)`: 전파 속성 지정
    *   `readOnly(boolean)`: 읽기 전용 힌트 적용 (참여 중인 기존 트랜잭션이 쓰기 가능할 때는 예외가 발생하지 않으며, 새 경계에서 활성화)
    *   `timeoutSeconds(int)`: 트랜잭션 및 쿼리 타임아웃(초) 지정
    *   `rollbackFor(...)` / `noRollbackFor(...)`: 예외 클래스 상속 깊이를 비교(가장 가까운 매칭 우선)하여 롤백 여부 결정. 명시적 매칭이 없으면 `RuntimeException`과 `Error`에 대해 롤백하고 체크 예외는 커밋합니다.
*   `TransactionStatus`: 콜백(`TransactionCallback<T>` 또는 `Consumer<TransactionStatus>`)에 전달되어 현재 경계 상태를 제어합니다.
    *   `isNewTransaction()`: 새 트랜잭션 경계를 시작했는지 여부
    *   `isReadOnly()`: 현재 실행 컨텍스트가 읽기 전용인지 여부
    *   `setRollbackOnly()` / `isRollbackOnly()`: 예외를 던지지 않고도 정상 반환 시 커밋 대신 롤백하도록 마킹
    *   `flush()`: 현재 트랜잭션 경계에 열려 있는 `EntityManager`를 즉시 DB에 플러시

> 💡 **팁 (`TransactionContext` 및 간편한 `rollbackOnly` API)**\
> `JpaTransactionTemplate`과 `@Transactional`은 `TransactionContext`의 스레드 로컬 `TransactionScope` 스택을 통해 물리적 트랜잭션뿐 아니라 **`REQUIRED` / `REQUIRES_NEW` 논리적 트랜잭션 경계**를 추적합니다. 따라서 Lazy Opening으로 인해 아직 실제 SQL이 실행되지 않은 상태라도 `REQUIRED` 내부에서 `MANDATORY`나 `NEVER`가 일관성 있게 동작하며, `setExceptionTranslator(...)`를 설정하면 `commit()` 시점 예외까지 일관된 `JpaDataAccessException`으로 변환할 수 있습니다.
>
> 또한 예외를 던지지 않고 롤백 전용으로 마킹해야 할 때는 실행 방식(`@Transactional`, `JpaTransactionTemplate`, Activity AOP)과 무관하게 다음 API를 편리하게 사용할 수 있습니다:
> *   `TransactionStatus.setRollbackOnly()` (`JpaTransactionTemplate` 콜백 내부)
> *   `JpaTransactionTemplate.setRollbackOnly()` / `isRollbackOnly()`
> *   `EntityManagerProvider.setRollbackOnly()` / `isRollbackOnly()` (`DefaultEntityQuery`, `DefaultEntityManagerAgent` 등에 직접 호출)
> *   `TransactionContext.setRollbackOnly()` / `setRollbackOnly(ActivityContext)` / `isRollbackOnly()` (`@Transactional` 메서드 등에서 직접 호출)

### 활용 예시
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
        // 1. 짧은 트랜잭션으로 재고 차감 및 주문 생성 후 즉시 커밋·커넥션 반환
        Order order = txTemplate.execute(status -> {
            Order created = Order.create(req);
            entityQuery.persist(created);
            return created;
        });

        // 2. 외부 결제 연동은 트랜잭션 밖에서 수행 (DB 커넥션 점유 방지)
        try {
            paymentGateway.charge(order);
        } catch (PaymentException ex) {
            // 3. 실패 이력은 REQUIRES_NEW로 독립 커밋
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

## 7. 다중 `EntityManagerFactory` 및 엔터프라이즈 라우팅

### 다중 `EntityManagerFactory` 환경 구성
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

### 다이나믹 라우팅 (Read-Write Splitting, Replica 풀링 및 장애 조치)
고가용성 환경을 위해 Primary(쓰기 가능)와 Replica(읽기 전용) 데이터베이스를 분리하여 운영하는 경우, Aspectran은 `RoutingEntityQuery` 또는 `RoutingEntityManagerAgent`를 통해 메서드 명칭 패턴과 `@Hint`에 따라 자동으로 트랜잭션을 라우팅합니다.

```java
@Component
@Bean(id = "entityQuery")
public class AppEntityQuery extends RoutingEntityQuery {
    public AppEntityQuery() {
        // (프라이머리 Aspect ID, 레플리카 Aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
        setEntityManagerFactoryBeanId("primaryEmf");
        // 단일 Replica 지정 또는 다중 Replica 풀 구성
        setReplicaEntityManagerFactoryBeanIds("replica1Emf", "replica2Emf");
        setFallbackToPrimaryOnReplicaUnavailable(true); // 기본값 true
    }
}
```

#### 라우팅 규칙 및 동작 방식
*   **라우팅 우선순위 (Read-your-own-writes 보장)**:
    1.  현재 실행 컨텍스트(`Activity`)에서 **이미 Primary 세션이 열려(`isOpen()`) 있다면**, 이후의 읽기 작업이라도 커밋되지 않은 변경 사항의 일관성(Read-your-own-writes)을 보장하기 위해 Primary 세션을 우선 재사용합니다.
    2.  `@Hint(type = "transactional", value = "readOnly: true")`가 활성화된 상태이고 Primary가 아직 열려 있지 않다면, `createQuery*` / `createNamedQuery*` / `createNativeQuery*`와 같은 일반 조회 메서드까지도 Replica 어드바이스가 선택됩니다.
    3.  읽기/관리 연산에서 이미 열린 Replica 세션이 있으면 이를 재사용합니다.
    4.  둘 다 열려 있지 않을 때는 대상 메서드의 패턴에 따라 Primary 또는 Replica Aspect로 라우팅됩니다.
    5.  반면 쓰기 연산(`getTransactionalEntityManagerAdvice()`)에서는 아직 Primary가 열려 있지 않더라도 Replica보다 Primary를 우선 선택하여(단, `@Hint(readOnly: true)` 활성 시 예외) 쓰기 안전성을 확보합니다.
*   **자동 분석 패턴**:
    *   `RoutingEntityQuery` 기본 읽기 전용 패턴: `find*`, `getReference*`, `select*`, `from*`, `query*` (QueryDSL의 `select`, `selectDistinct`, `selectOne`, `selectZero`, `selectFrom`, `from`, `query` 메서드 포함)
    *   `RoutingEntityManagerAgent` (QueryDSL 미사용 순수 JPA) 기본 읽기 전용 패턴: `find*`, `getReference*` (관리용 메서드 패턴 `close`, `isOpen`, `getCriteriaBuilder`, `getMetamodel` 등 `MANAGEMENT_METHOD_PATTERNS`는 Primary Aspect에서 제외됩니다.)
    *   `setReadOnlyMethodPatterns(...)`를 통해 프로젝트 규칙에 맞는 읽기 전용 메서드 패턴을 커스터마이징할 수 있습니다. (예: `find*`, `select*`, `search*`)

#### 단일 Replica 지정 vs. Replica 풀링 및 Primary 폴백
*   **자동 등록 시의 팩토리 바인딩**: `primaryTxAspect`와 `replicaTxAspect`를 XML이나 `@Aspect` 클래스로 별도 정의하지 않으면 `initialize()` 시 자동 등록됩니다. 이때 `setReplicaEntityManagerFactoryBeanId(...)`로 단일 Replica `EntityManagerFactory` 빈을 지정하거나, `setReplicaEntityManagerFactoryBeanIds(...)`로 여러 Replica 빈을 지정하면 Replica Aspect가 자동으로 해당 Replica 팩토리들을 대상으로 `readOnly = true` 어드바이스를 생성합니다. (둘 다 지정하지 않으면 `entityManagerFactoryBeanId`를 공유합니다.)
*   **라운드로빈 로드 밸런싱**: `replicaEntityManagerFactoryBeanIds`에 복수의 Replica 팩토리 빈 ID를 설정하면 요청마다 `AtomicInteger` 카운터를 이용해 라운드로빈 방식으로 분산 라우팅합니다.
*   **장애 조치 및 Primary 폴백**: 선택된 Replica `EntityManagerFactory`가 닫혀 있거나(`!emf.isOpen()`) 해석할 수 없는 경우 다른 가용 Replica로 자동 페일오버합니다. 모든 Replica가 불가용 상태이면 `fallbackToPrimaryOnReplicaUnavailable`(기본값 `true`) 설정에 따라 Primary `EntityManagerFactory`로 자동 폴백합니다. (엄격한 읽기 격리가 필요한 경우 `false`로 설정해 예외를 발생시킬 수 있습니다.)

### 멀티 데이터소스 및 멀티 테넌시 라우팅
Read/Write 분리뿐만 아니라 **테넌트별 DB 분리(Database-per-Tenant)**, **데이터 샤딩**, 또는 **도메인별 다중 데이터소스 동적 전환**이 필요한 엔터프라이즈 환경에서는 **`MultiDataSourceEntityManagerAgent`**(순수 JPA) 또는 **`MultiDataSourceEntityQuery`**(JPA + QueryDSL)를 사용합니다.

#### 런타임 라우팅 키 해석 우선순위
각 `Activity`에서 `EntityManager`를 처음 여는 시점에 `RoutingKeyResolver`가 라우팅 키를 판별합니다. 기본 리졸버(`AbstractEntityManagerProvider.resolveDefaultRoutingKey`)는 다음 순서로 키를 찾습니다:
1.  `@Hint(type = "transactional", value = "target: <key>")` 또는 `"tenant: <key>"`
2.  `@Hint(type = "routing", value = "key: <key>")`
3.  `TenantContext.getCurrentTenant()` (ThreadLocal 기반 테넌트 컨텍스트)

`setRoutingKeyResolver(...)`를 호출하면 HTTP 요청 헤더, 세션, 사용자 컨텍스트 등에서 직접 라우팅 키를 추출하는 커스텀 `RoutingKeyResolver`를 연결할 수도 있습니다. 매핑된 키가 없거나 키가 `null`일 때 `lenientFallback`(기본값 `true`)이 켜져 있으면 기본 `entityManagerFactoryBeanId`로 폴백하고, `false`이면 `IllegalStateException`을 발생시킵니다.

#### ThreadLocal `TenantContext` 활용
`TenantContext`는 현재 스레드에 테넌트 식별자를 안전하게 바인딩하고 복원할 수 있는 정적 유틸리티를 제공합니다.
*   `TenantContext.setCurrentTenant(String)` / `getCurrentTenant()` / `clear()`
*   `TenantContext.executeWithTenant(String tenantId, Supplier<T> action)` 및 `runWithTenant(String tenantId, Runnable action)`: 중첩 호출 시에도 이전 테넌트 컨텍스트를 `finally` 블록에서 자동 복원하므로 필터/인터셉터나 서비스 코드에서 스레드 누수 없이 안전하게 사용할 수 있습니다.

```xml
<!-- N개 테넌트 DB 라우팅 XML 설정 예시 -->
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

#### Hibernate 스키마/디스크리미네이터 멀티 테넌시와의 연동
Database-per-Tenant 방식이 아니라 **단일 `EntityManagerFactory` 내부에서 스키마(Schema-per-Tenant)나 디스크리미네이터 컬럼(`@TenantId`)**으로 멀티 테넌시를 운영하는 경우에는 `EntityManagerFactoryBean`에서 `useTenantContext`와 `defaultTenant`만 설정하면 됩니다.

```xml
<bean id="entityManagerFactory" class="com.aspectran.jpa.EntityManagerFactoryBean" lazyDestroy="true">
    <argument>shared-pu</argument>
    <property name="nonJtaDataSource">#{dataSource}</property>
    <property name="useTenantContext" valueType="boolean">true</property>
    <property name="defaultTenant">public</property>
</bean>
```
`EntityManagerFactoryBean`은 `TenantContext.createHibernateTenantIdentifierResolver(defaultTenant, classLoader)`를 통해 Hibernate의 `CurrentTenantIdentifierResolver` 동적 프록시를 `hibernate.multi_tenant_identifier_resolver`에 자동 바인딩합니다. 따라서 컴파일 타임에 Hibernate에 직접 의존하지 않으면서도 `TenantContext.runWithTenant(...)`와 Hibernate 멀티 테넌시가 즉시 연동됩니다.

## 8. JPA Auditing 및 일관된 예외 변환

### JPA Auditing (`com.aspectran.jpa.auditing`)
테이블마다 공통으로 들어가는 **생성 일시(`createdAt`)·생성자(`createdBy`)·수정 일시(`updatedAt`)·최종 수정자(`updatedBy`)** 값을 엔티티 저장/수정 시마다 수동으로 세팅하지 않고 자동으로 채워 주는 기능입니다. `com.aspectran.jpa.auditing` 패키지는 JPA 표준 `@EntityListeners` 기반의 경량 Auditing 기능을 제공합니다.

*   **필드 어노테이션**: `@CreatedDate`, `@LastModifiedDate`, `@CreatedBy`, `@LastModifiedBy`
*   **지원 시간 타입**: `Instant`, `LocalDateTime`, `LocalDate`, `LocalTime`, `OffsetDateTime`, `ZonedDateTime`, `java.util.Date`, `java.sql.Timestamp`
*   **전략 인터페이스**:
    *   `AuditorAware<T>`: `Optional<T> getCurrentAuditor()`를 구현해 현재 로그인 사용자나 시스템 계정 식별자를 반환
    *   `DateTimeProvider`: `Optional<TemporalAccessor> getNow()`를 구현해 현재 시각 제공 (기본값은 `Instant.now()`, 테스트 시 고정 시계 주입 가능)
*   **리스너 및 핸들러**: `AuditingEntityListener` (`@PrePersist`, `@PreUpdate`), `AuditingHandler` (`setModifyOnCreation(true/false)`, 메타데이터 캐싱)

#### 단계별 사용 예시

**1) 감사 대상 공통 부모 엔티티(`@MappedSuperclass`)와 `AuditorAware` 빈 정의**
```java
// 1. 공통 감사 필드 선언 (자식 엔티티들이 상속받아 사용)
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

// 2. 현재 사용자 제공 빈 등록 (등록만 하면 EntityManagerFactoryBean이 자동 감지)
@Component
@Bean("auditorAware")
public class CurrentUserAuditorAware implements AuditorAware<String> {
    @Override
    public Optional<String> getCurrentAuditor() {
        return Optional.ofNullable(UserContext.getCurrentUsername());
    }
}
```

**2) 엔티티 상속 및 서비스 코드에서 사용**
```java
@Entity
public class Document extends BaseAuditEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String title;
    // getters & setters ...
}

// 저장/수정 시 별도 setCreatedAt/setCreatedBy 없이도 @PrePersist / @PreUpdate에서 자동 채움
Document doc = new Document();
doc.setTitle("신규 문서");
entityQuery.persist(doc);
```

*   **자동 바인딩 및 실무 참고**: 컨텍스트에 `AuditorAware`(또는 `AuditingHandler`, `DateTimeProvider`) 빈이 등록되어 있거나 `EntityManagerFactoryBean`에 `setAuditorAware(...)`로 주입되어 있으면, `EntityManagerFactoryBean` 초기화 시 `AuditingEntityListener.registerHandler(...)`를 통해 현재 `ClassLoader`에 자동 바인딩되며 팩토리 종료 시 안전하게 해제됩니다. 또한 **작성자 정보 없이 `@CreatedDate`/`@LastModifiedDate`만 사용하는 경우에도 기본 시스템 시계로 자동 기록**됩니다. (`AuditingHandler`의 `modifyOnCreation` 기본값이 `true`이므로 최초 저장 시 `updatedAt`/`updatedBy`도 함께 채워지며, 원치 않으면 `AuditingHandler` 빈에서 `setModifyOnCreation(false)`로 설정하면 됩니다.)

### 일관된 예외 변환 (`com.aspectran.jpa.exception`)
JPA 구현체(Hibernate, EclipseLink)와 JDBC 드라이버(H2, MySQL, PostgreSQL, Oracle 등)는 동일한 DB 오류(예: 유니크 제약 위반, 낙관적 잠금 충돌)에 대해 서로 다른 예외 계층과 `SQLState`를 던집니다. `com.aspectran.jpa.exception` 패키지는 이를 구현체 비의존적인 의미론적 예외 계층으로 통합합니다.

#### `JpaDataAccessException` 예외 계층
*   `JpaDataAccessException` (최상위 추상 런타임 예외)
    *   `JpaOptimisticLockingException`: 낙관적 잠금 충돌 (`OptimisticLockException`, Hibernate `StaleStateException` 등)
    *   `JpaPessimisticLockingException`: 비관적 잠금/교착 상태 (`PessimisticLockException`, `LockTimeoutException`, Hibernate `LockAcquisitionException`, `SQLState` `40001`/`40P01`)
    *   `JpaDataIntegrityViolationException`: 유니크/외래키/Not-Null 제약 위반 및 Bean Validation 제약 위반 (`EntityExistsException`, Hibernate `ConstraintViolationException`, `DataException`, EclipseLink `IntegrityException`, `jakarta.validation.ConstraintViolationException`, `SQLState` `23xxx`/`22xxx`)
    *   `JpaEntityNotFoundException`: 엔티티 또는 단건 결과 없음 (`EntityNotFoundException`, `NoResultException`)
    *   `JpaNonUniqueResultException`: 단건 조회에서 복수 건 반환 (`NonUniqueResultException`)
    *   `JpaQueryTimeoutException`: 쿼리 타임아웃 (`QueryTimeoutException`, Hibernate `QueryTimeoutException`, `SQLState` `HYT00`/`57014`)
    *   `JpaSystemException`: 위 분류에 해당하지 않는 기타 `PersistenceException`

#### `DefaultPersistenceExceptionTranslator` 사용 방법
*   **직접 호출**: `DefaultPersistenceExceptionTranslator.INSTANCE.execute(...)` 또는 `translateExceptionIfPossible(ex)`
*   **`JpaTransactionTemplate` 연동**: `txTemplate.setExceptionTranslator(DefaultPersistenceExceptionTranslator.INSTANCE)`를 설정하면 작업 중은 물론 **트랜잭션 `commit()` 시점에 지연 발생(Flush)하는 DB 제약 위반 예외**까지 `JpaDataIntegrityViolationException` 등으로 일관되게 변환됩니다.

```java
// 1. 단건 호출 시 구현체 비의존적 예외로 감싸기
try {
    DefaultPersistenceExceptionTranslator.INSTANCE.execute(() -> {
        memberRepository.save(member);
        return null;
    });
} catch (JpaDataIntegrityViolationException ex) {
    throw new DuplicateEmailException("이미 등록된 이메일입니다.", ex);
}

// 2. JpaTransactionTemplate에 전역 설정 (Flush/Commit 시점 지연 예외까지 변환)
txTemplate.setExceptionTranslator(DefaultPersistenceExceptionTranslator.INSTANCE);
```

## 9. 페이징 · 안전한 동적 정렬 · 대용량 배치 · 결과 스트리밍

### 페이징 및 안전한 동적 정렬 (`com.aspectran.jpa.repository` & `com.aspectran.jpa.querydsl.support`)
`aspectran-with-jpa`는 개발 목적과 화면/API 성격에 따라 **두 가지 페이징 방식(`PageQuery` vs `PageRequest`/`Page`/`Slice`)**을 모두 제공하며, 필요에 따라 선택하거나 상호 변환해 사용할 수 있습니다.

*   **웹 화면 중심 올인원 컨텍스트 (`PageQuery`)**:
    *   `PageQuery.of(translet, 10)` 한 줄로 요청(`Translet`)의 `page`(1부터 시작)·`size` 파라미터를 안전하게 파싱(잘못된 문자열 입력 시 기본값 폴백)합니다.
    *   `withParam("name", value)`로 검색 조건을 담거나 `withSort(Sort)`로 정렬을 지정할 수 있습니다.
    *   `AbstractJpaRepository.findAll(pageQuery)`, `AbstractQuerydslRepository.findAll(predicate, pageQuery, allowedSortProperties)`, `QuerydslPagingSupport.fetch(contentQuery, countQuery, pageQuery, ...)`에 그대로 전달하면 내부에서 **불필요한 `COUNT` 쿼리를 자동 생략**하면서 `totalElements`·`totalPages`를 채워 주고 `List<T>`를 반환합니다. (`toPageable()`, `toPage(content)`, `fetchPage(...)`로 0-based `Page<T>` 변환도 지원)
*   **불변 0-based 추상화 모델 (`Sort`, `Pageable`, `PageRequest`, `Slice`, `Page`)**:
    *   `Sort` (`Sort.by(...)`, `Sort.Order`, `Sort.Direction`, `NullHandling` (`NATIVE`, `NULLS_FIRST`, `NULLS_LAST`), `unsorted()`)
    *   `Pageable` 및 `PageRequest` (`PageRequest.of(page, size)`, `PageRequest.of(page, size, sort)`, `PageRequest.unpaged()`)
    *   `Slice<T>`: 전체 건수(`COUNT`) 쿼리를 실행하지 않고 `pageSize + 1`건을 조회해 `hasNext()` 여부를 판단하는 더보기/무한 스크롤용 모델
    *   `Page<T>`: `Slice<T>`를 확장해 `totalElements`와 `totalPages`를 제공하며, `Page.of(content, pageable, totalSupplier)`는 첫 페이지에서 `content.size() < pageSize`이거나 마지막 부분 페이지인 경우 **불필요한 `COUNT` 쿼리를 자동으로 생략**합니다.
*   **안전한 동적 정렬 (`QuerydslSortSupport` / `QuerydslPagingSupport`)**: HTTP 요청 파라미터에서 전달되는 정렬 필드명이 임의의 엔티티 경로나 내부 연관 필드로 노출되는 것을 막기 위해, **허용 프로퍼티 화이트리스트(`allowedSortProperties`)** 또는 **명시적 `Map<String, ComparableExpressionBase<?>>` 정렬 매핑(`sortMappings`)**을 강제할 수 있습니다. 허용되지 않은 정렬 필드가 들어오면 `IllegalArgumentException`을 발생시킵니다.

#### 두 페이징 방식의 차이 및 선택 기준

| 비교 항목 | `PageQuery` 방식 | `PageRequest` + `Page` / `Slice` 방식 |
| :--- | :--- | :--- |
| **페이지 번호 기준** | **1-based** (`1, 2, ...`, 웹 UI와 직관적으로 일치) | **0-based** (`0, 1, ...`, Spring Data JPA와 동일) |
| **객체 성격** | **가변(Mutable) 컨텍스트** (`params` + 결과 메타 함께 보관) | **불변(Immutable) 모델** (요청 `Pageable`과 결과 `Page`/`Slice` 분리) |
| **`Translet` 직접 파싱** | `PageQuery.of(translet, 10)` 기본 내장 | 컨트롤러에서 직접 파싱해 `PageRequest.of(...)` 생성 |
| **리포지토리 반환 타입** | `List<T>` (`pageQuery` 객체에 `totalElements`/`totalPages` 갱신) | `Page<T>` 또는 `Slice<T>` (콘텐츠와 메타데이터를 한 객체로 반환) |
| **적합한 사용처** | JSP/Thymeleaf 등 **서버 렌더링 웹 화면**, 빠른 CRUD | **REST API(JSON 응답)**, **무한 스크롤(`Slice`)**, Spring Data 스타일 도메인 계층 |

> 💡 **팁**: `PageQuery`로 요청을 받더라도 `pageQuery.toPageable()`이나 `pageQuery.fetchPage(...)`를 호출하면 언제든 불변 `Page<T>` 모델로 전환할 수 있습니다.

#### 페이징 & 안전 정렬 사용 예시

**1) 웹 요청(`Translet`) + `PageQuery` 방식 (서버 렌더링 웹 UI)**
```java
// Controller / Activity
@Request("/members")
@Dispatch("member/MemberList")
@Action("memberList")
public List<Member> listMembers(Translet translet, String keyword) {
    PageQuery pageQuery = PageQuery.of(translet, 10)
            .withSort(Sort.by(Sort.Direction.DESC, "createdAt"));
    translet.setAttribute("pageInfo", pageQuery); // 뷰에서는 ${pageInfo.number}(1-based), ${pageInfo.totalPages} 사용
    return memberRepository.searchActive(keyword, pageQuery);
}

// Repository (AbstractQuerydslRepository 상속)
public List<Member> searchActive(String keyword, PageQuery pageQuery) {
    QMember m = QMember.member;
    BooleanBuilder predicate = new BooleanBuilder(m.status.eq(Status.ACTIVE));
    if (keyword != null && !keyword.isBlank()) {
        predicate.and(m.name.containsIgnoreCase(keyword));
    }
    // 허용된 정렬 프로퍼티만 통과시키며, 부분 페이지 시 COUNT 쿼리 자동 생략
    return findAll(predicate, pageQuery, "id", "name", "createdAt");
}
```

**2) `PageRequest` + `Page` / `Slice` + 정렬 매핑 방식**
```java
private static final Map<String, ComparableExpressionBase<?>> SORT_MAPPINGS = Map.of(
        "id", QMember.member.id,
        "memberName", QMember.member.name,
        "createdAt", QMember.member.createdAt
);

// 1. Page 조회 (명시적 정렬 매핑 테이블 사용)
public Page<Member> searchActivePage(String keyword, Pageable pageable) {
    QMember m = QMember.member;
    BooleanBuilder predicate = new BooleanBuilder(m.status.eq(Status.ACTIVE));
    if (keyword != null && !keyword.isBlank()) {
        predicate.and(m.name.containsIgnoreCase(keyword));
    }
    return findAll(predicate, pageable, SORT_MAPPINGS);
}

// 2. 무한 스크롤(Slice) 조회 (COUNT 쿼리 없이 pageSize + 1 조회)
public Slice<Member> getMemberFeed(Pageable pageable) {
    return findSlice(QMember.member.status.eq(Status.ACTIVE), pageable, "id", "createdAt");
}
```

### 대용량 배치와 결과 스트리밍 (`com.aspectran.jpa.batch`)
일반적인 웹 요청(수 건~수십 건 CRUD)에서는 `EntityQuery`, `PageQuery`, `Page`만으로 충분합니다. 반면 **엑셀 대량 업로드·야간 정산처럼 수천~수십만 건을 한꺼번에 저장**하거나, **전체 회원/주문 내역을 CSV로 다운로드하는 것처럼 대량 데이터를 조회해 순차 처리**할 때는 일반 `for` 루프나 `getResultList()`가 `OutOfMemoryError`와 DB 커넥션 고갈의 원인이 됩니다.
*   **청크 단위 배치 (`JpaBatchExecutor`)**: 한 트랜잭션에서 10만 건을 그대로 `persist()`하면 1차 캐시(영속성 컨텍스트)에 엔티티가 계속 쌓여 메모리가 터지고 더티 체킹 속도도 급격히 떨어집니다. `JpaBatchExecutor`는 `batchSize`(기본값 `500`) 건마다 자동으로 `flush()`(DB 전송)와 `clear()`(메모리 비우기)를 수행해 메모리 사용량을 일정하게 유지합니다.
    *   표준 JPA 청크 처리: `persistAll(...)`, `mergeAll(...)`, `executeInChunks(...)`
    *   Hibernate `StatelessSession` 활용: `insertStateless(EntityManager, Iterable)` 및 `insertStateless(EntityManagerFactory, Iterable)`는 영속성 컨텍스트가 필요 없는 순수 대량 `INSERT`에서 런타임에 Hibernate가 존재할 경우 1차 캐시와 더티 체킹을 완전히 우회하는 `StatelessSession`을 리플렉션으로 열어 고속 삽입하며, EclipseLink 등 타 구현체 환경에서는 표준 `persistAll`로 안전하게 폴백합니다.
*   **안전한 결과 스트리밍 (`JpaStreamSupport`)**: `getResultList()`는 조회 결과를 전부 메모리에 올린 뒤에야 반환하지만, 스트리밍은 JDBC에서 소량(`fetchSize`)씩 가져와 `Stream`으로 1건씩 처리하고 즉시 버립니다. 다만 `Stream`은 열린 DB 커서(`ResultSet`)를 물고 있으므로 **반드시 트랜잭션(`Activity` 또는 `JpaTransactionTemplate`) 경계 안에서 소비**해야 하며, 종료 시 `close()` 누락 시 커넥션 누수가 발생합니다.
    *   `consumeStream(TypedQuery<T>, Consumer<Stream<T>>)` 및 `mapStream(TypedQuery<T>, Function<Stream<T>, R>)`: `try-with-resources`로 `query.getResultStream()`을 감싸 DB 커서 누수를 원천 차단합니다.
    *   `applyReadOnlyStreamHints(Query, int fetchSize)`: Hibernate(`org.hibernate.fetchSize`, `org.hibernate.readOnly`, `org.hibernate.cacheable=false`)와 EclipseLink(`eclipselink.jdbc.fetch-size`, `eclipselink.read-only`)에 맞는 스트리밍·읽기 전용 힌트를 구현체에 따라 자동 적용합니다.

```java
// 1. JpaBatchExecutor: 청크 단위 저장 또는 Hibernate StatelessSession 고속 삽입
JpaBatchExecutor batchExecutor = new JpaBatchExecutor(500);
long persistedCount = batchExecutor.persistAll(entityManager, newMembers);
long statelessCount = batchExecutor.insertStateless(entityManagerFactory, auditLogs);

// 2. JpaStreamSupport: 구현체별 읽기/FetchSize 힌트 적용 + 커서 자동 종료
TypedQuery<Member> query = entityManager.createQuery(
        "SELECT m FROM Member m WHERE m.status = :status", Member.class);
query.setParameter("status", Status.ACTIVE);
JpaStreamSupport.applyReadOnlyStreamHints(query, 200);

long exportedCount = JpaStreamSupport.mapStream(query, stream ->
        stream.peek(this::writeCsvRow).count()
);
```

## 10. 관측성 및 헬스 체크 (`com.aspectran.jpa.metrics`)

### 스레드 범위 SQL 실행 모니터 (`JpaQueryMonitor`)
요청 처리나 통합 테스트 블록에서 실제 DB에 실행된 SQL 횟수와 N+1 쿼리 발생 여부를 손쉽게 검증할 수 있습니다.
1.  `EntityManagerFactoryBean`에서 `setQueryMonitorEnabled(true)`를 활성화하면, Hibernate에는 `StatementInspector` 동적 프록시가, EclipseLink에는 `EclipseLinkQueryMonitorListener`가 자동 등록됩니다.
2.  모니터링이 필요한 구간을 `try (JpaQueryMonitor.Scope scope = JpaQueryMonitor.start(warningThreshold, captureSql))`로 감쌉니다. (`JpaQueryMonitor.start()`는 임계치 없음/SQL 캡처 비활성 기본값)
3.  블록 내부나 종료 후 `scope.getStatistics()`(`JpaQueryStatistics`)를 통해 `getTotalCount()`, `getSelectCount()`, `getInsertCount()`, `getUpdateCount()`, `getDeleteCount()`, `getOtherCount()`, `getSqlStatements()`를 조회하고, 테스트에서는 `assertSelectCountAtMost(...)` / `assertTotalCountAtMost(...)`로 N+1 회귀를 자동 차단할 수 있습니다. (`warningThreshold > 0`이고 총 쿼리 수가 이를 초과하면 스코프 종료 시 SLF4J 경고 로그를 출력합니다.)

```java
try (JpaQueryMonitor.Scope scope = JpaQueryMonitor.start(10, true)) {
    List<Owner> owners = ownerDao.findByLastName("", pageQuery);
    // 기대한 SELECT 횟수를 초과하면 AssertionError로 N+1 회귀 즉시 탐지
    scope.getStatistics().assertSelectCountAtMost(2);
}
```

### JPA 팩토리 헬스 체크 (`JpaHealthCheck` & `JpaHealthStatus`)
운영 환경의 readiness/liveness 점검을 위해 `JpaHealthCheck` 유틸리티를 제공합니다.
*   `JpaHealthCheck.check(EntityManagerFactory)` (기본 검증 쿼리 `"SELECT 1"`): `isOpen()` 여부, DB 왕복 지연 시간(`latencyMillis`), 실패 시 `errorMessage`를 담은 불변 `JpaHealthStatus`를 반환합니다. (`check(emf, null)` 호출 시 DB 왕복 검증 쿼리는 생략할 수 있습니다.)
*   `JpaHealthCheck.checkAll(ActivityContext)`: 컨텍스트에 등록된 모든 `EntityManagerFactory` 빈의 상태를 일괄 점검합니다.
*   **Hibernate 통계 자동 추출**: Hibernate 환경에서 `hibernate.generate_statistics=true`가 켜져 있으면 `JpaHealthStatus.getDetails()`에 `queryExecutionCount`, `queryExecutionMaxTime`, `entityLoadCount` 등의 런타임 메트릭도 함께 담깁니다.

```java
// 단일 팩토리 점검
JpaHealthStatus status = JpaHealthCheck.check(entityManagerFactory);
if (!status.isHealthy()) {
    logger.warn("JPA health check failed: {}", status.getErrorMessage());
}

// 컨텍스트 내 모든 EntityManagerFactory 일괄 점검
Map<String, JpaHealthStatus> allStatuses = JpaHealthCheck.checkAll(activityContext);
```

## 11. Spring Framework / Spring Data JPA와의 비교

Spring 생태계에 익숙한 개발자가 Aspectran JPA를 검토할 때, 두 프레임워크의 기능이 어떻게 대응되고 설계 철학이 어디서 다른지 이해하면 프로젝트에 맞는 합리적인 선택을 내릴 수 있습니다. Aspectran의 `aspectran-with-jpa`는 Spring처럼 거대한 자동 프록시 생태계를 복제하기보다, **엔터프라이즈 백엔드에 필수적인 기능을 경량 구조와 투명한 생명주기로 제공하는 것**에 초점을 맞추고 있습니다.

### 핵심 기능 1:1 매핑 비교

| 영역 | Spring / Spring Data JPA | Aspectran (`aspectran-with-jpa`) | 비고 |
| :--- | :--- | :--- | :--- |
| **기본 선언적 트랜잭션** | 서비스/메서드 단위 `@Transactional` | `Activity` 단위 AOP (`EntityManagerAdvice`) + 서비스/메서드 단위 `@Transactional` (`JpaTransactionalInterceptor`) + `@Hint` | Activity 범위 공유(쓰기 시점 트랜잭션 시작)와 서비스 메서드 단위 경량 `TransactionScope` 경계를 상황에 맞게 병행 가능 |
| **트랜잭션 전파·경계 제어** | `@Transactional(propagation = ...)`, `TransactionTemplate` | `@Transactional(propagation = ..., rollbackFor = ...)` + `JpaTransactionTemplate` + `TransactionDefinition` + `TransactionPropagation` (6종) | `REQUIRES_NEW`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`, `rollbackFor`/`noRollbackFor`, `timeoutSeconds`, `setRollbackOnly()` 지원 |
| **Read/Write 분리 라우팅** | `AbstractRoutingDataSource` + `LazyConnectionDataSourceProxy` 조합 | `RoutingEntityQuery` / `RoutingEntityManagerAgent` | 메서드 패턴 + `@Hint(readOnly: true)` 기반 자동 라우팅, Primary-first(Read-your-own-writes) 내장 |
| **Replica 부하 분산·폴백** | 커스텀 라우팅/드라이버 레벨 구성 | `setReplicaEntityManagerFactoryBeanIds(...)` + `fallbackToPrimaryOnReplicaUnavailable` | 라운드로빈 분산 및 장애 시 다른 Replica/Primary 자동 폴백 기본 제공 |
| **멀티 데이터소스·멀티 테넌시** | `AbstractRoutingDataSource` 또는 Hibernate SPI 직접 연결 | `MultiDataSourceEntityQuery` / `MultiDataSourceEntityManagerAgent`, `TenantContext`, `EntityManagerFactoryBean.setUseTenantContext(true)` | N개 DB 분리와 Hibernate 스키마/디스크리미네이터 방식 모두 지원 |
| **리포지토리·QueryDSL 통합** | `JpaRepository` (동적 인터페이스 프록시), `QuerydslPredicateExecutor` | `AbstractJpaRepository`, `AbstractQuerydslRepository`, `EntityQuery` | QueryDSL이 엔진에 1급 통합되어 있고, `QuerydslSortSupport`에 allowlist 정렬 보호 내장 |
| **페이징 모델** | `Sort`, `Pageable`, `PageRequest`, `Slice`, `Page` | `PageQuery` (1-based), `Sort`, `Pageable`, `PageRequest`, `Slice`, `Page` | 첫/마지막 부분 페이지에서 불필요한 `COUNT` 쿼리 자동 생략 (`Page.of(...)`, `PageQuery.fetch(...)`) |
| **JPA Auditing** | `@EnableJpaAuditing`, `AuditingEntityListener`, `AuditorAware` | `AuditingEntityListener`, `AuditingHandler`, `@CreatedDate`/`@LastModifiedDate`/`@CreatedBy`/`@LastModifiedBy`, `AuditorAware`, `DateTimeProvider` | `EntityManagerFactoryBean` 초기화 시 자동 감지·연결 및 종료 시 자동 해제 |
| **예외 변환** | `@Repository` AOP + `PersistenceExceptionTranslator` → `DataAccessException` | `DefaultPersistenceExceptionTranslator` → `JpaDataAccessException` 계층 | `JpaTransactionTemplate`에서 commit 시점 지연 제약 예외까지 변환 |
| **배치·스트리밍** | `EntityManager` 직접 제어 또는 `JdbcTemplate` 병행 | `JpaBatchExecutor` (청크 및 Hibernate `StatelessSession` `insertStateless`), `JpaStreamSupport` | 커서 누수 방지 및 구현체별 읽기/FetchSize 힌트 자동화 |
| **관측성·헬스 체크** | Actuator `DataSourceHealthIndicator`, 외부 SQL 로거/라이브러리 | `JpaQueryMonitor` (`JpaQueryStatistics`), `JpaHealthCheck` (`JpaHealthStatus`) | 테스트·요청 단위의 N+1 `SELECT` 횟수 assertion 기능 기본 제공 |

### 설계 철학 차이 및 Aspectran의 강점

1.  **이중 경계 선택지 (`Activity` AOP + 경량 `TransactionScope` 기반 `@Transactional` / 템플릿)**: Spring에서는 같은 빈 내부 메서드 호출(`this.innerMethod()`) 시 `@Transactional` 프록시가 우회되는 함정이 자주 발생합니다. Aspectran에서는 서비스 메서드에 `@Transactional`을 선언해 경량 `TransactionScope`로 컨트롤러 `try-catch`와 격리된 트랜잭션 경계를 적용할 수 있고, 동일 빈 내부에서 독립 경계(`REQUIRES_NEW` 등)가 필요할 때는 `JpaTransactionTemplate`으로 명시할 수 있어 프록시 우회 함정 없이 실행 경계가 투명하게 드러납니다.
2.  **QueryDSL의 일급(First-class) 통합**: 별도의 Fragment 구현체나 보조 인터페이스를 덧대지 않아도 `EntityQuery` 자체가 `EntityManager`와 `JPQLQueryFactory`를 통합합니다. `AbstractQuerydslRepository` 역시 이를 그대로 받아 표준 CRUD와 동적 QueryDSL 쿼리·안전한 정렬을 한곳에서 다룹니다.
3.  **구현체(Hibernate / EclipseLink) 컴파일 비종속**: `aspectran-with-jpa`는 Hibernate와 EclipseLink의 SPI(`CurrentTenantIdentifierResolver`, `StatementInspector`, `StatelessSession`, `Statistics` 등)를 동적 프록시 및 리플렉션으로 연결하므로, 특정 구현체에 강하게 묶이지 않고 표준 Jakarta Persistence 3.2 기반으로 가볍게 동작합니다.
4.  **초경량 부트스트랩과 XML/Java 유연성**: Spring Boot Auto-Configuration처럼 무거운 컨텍스트 기동 비용 없이도 `EntityManagerFactoryBean`만으로 엔티티 스캔, `hibernate.classLoaders`, Bean Validation `ValidatorFactory`, Auditing, SQL 모니터를 빠르게 구성할 수 있습니다.

### Spring 대비 미지원 또는 직접 연동이 필요한 영역

Spring 생태계와 비교해 다음 영역은 기능이 적거나 애플리케이션 수준에서 직접 연결해야 합니다.

*   **메서드 이름 파싱 기반 동적 리포지토리 프록시 미제공**: Spring Data JPA의 `findByLastNameAndStatusOrderByCreatedAtDesc(...)`처럼 인터페이스 메서드 시그니처만으로 쿼리를 자동 생성하는 기능은 없습니다. 대신 `AbstractJpaRepository` 또는 `AbstractQuerydslRepository`를 상속해 타입 세이프한 QueryDSL이나 JPQL 메서드를 명시적으로 작성해야 합니다. (실무 복잡 쿼리에서는 오히려 가독성과 리팩터링 안정성이 유리한 경우도 많습니다.)
*   **JTA / XA 2PC 글로벌 분산 트랜잭션**: `aspectran-with-jpa`는 단일 DB 또는 라우팅된 DB별 `RESOURCE_LOCAL`(`EntityTransaction`) 관리에 최적화되어 있으며, 다수 이기종 리소스를 묶는 Atomikos/Narayana 계열의 JTA 2단계 커밋(2PC) 분산 트랜잭션 매니저는 내장하지 않습니다. (컨테이너 JTA를 사용할 경우 JTA `DataSource` 및 구현체 JTA 플랫폼 설정이 별도로 필요합니다.)
*   **보안·메트릭 프레임워크와의 자동 바인딩**: Spring Security의 `SecurityContextHolder`와 자동 연결되는 `AuditorAware`나 Micrometer/OpenTelemetry 자동 메트릭 레지스트리 등록은 포함되지 않습니다. 인증 컨텍스트에 맞는 `AuditorAware` 빈을 구현해 등록하거나, `JpaHealthCheck`/`JpaQueryMonitor` 결과를 운영 엔드포인트·메트릭 수집기에 직접 연결해 사용하면 됩니다.

> 📌 **요약**\
> 정리하면, Aspectran JPA는 Spring Data JPA의 "인터페이스 선언만으로 쿼리를 생성하는 편의성"과 "거대한 자동 연동 생태계"는 덜어낸 대신, **실제 기업 서비스에서 필요한 트랜잭션 전파, Read/Write 풀링·폴백, 멀티 테넌시, 예외 변환, 안전한 페이징(`PageQuery`/`Page`/`Slice`), 대용량 배치, N+1 검증 및 헬스 체크**를 가볍고 예측 가능한 구조로 제공합니다.
