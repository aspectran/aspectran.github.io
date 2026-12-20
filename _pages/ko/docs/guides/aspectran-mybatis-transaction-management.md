---
title: Aspectran에서의 MyBatis 트랜잭션 관리 가이드
subheadline: 핵심 가이드
---

Aspectran은 **MyBatis**를 활용하여 SQL 쿼리와 자바 객체를 효율적으로 매핑하고, **AOP(Aspect-Oriented Programming)**를 통해 트랜잭션의 시작부터 종료까지 모든 생명주기를 자동으로 관리합니다. 또한 선언적 AOP 트랜잭션뿐만 아니라 프로그래밍 방식의 트랜잭션 전파 제어(`SqlSessionTransactionTemplate`), Read-Write 분리 및 리플리카 풀링·장애 조치, N개 멀티 데이터소스·멀티 테넌시 라우팅, `SqlSessionFactoryBean` 통합 부트스트랩 및 매퍼 스캐닝, MyBatis Auditing, 예외 변환, SQL 인젝션 방지 정렬·페이징, 청크 배치·커서 스트리밍, SQL 실행 관측 및 헬스 체크까지 엔터프라이즈 애플리케이션에 필요한 기능을 일관된 구조로 제공합니다.

이 가이드에서는 MyBatis의 핵심 구성 요소인 **SqlSession**과 **SqlSessionFactory**, Aspectran의 **트랜잭션 어드바이스**, **ExecutorType별 고도화된 관리 기법**, 그리고 엔터프라이즈 확장을 위한 전체 기능과 **의존성**에 대해 상세히 설명합니다.

## 1. 배경 및 작동 원리

### MyBatis 개요
MyBatis는 SQL 쿼리를 자바 코드에서 분리하여 XML 파일이나 어노테이션으로 관리할 수 있게 해주는 **SQL 매퍼(Mapper)** 프레임워크입니다. 복잡한 SQL 쿼리를 자유롭게 제어하면서도 JDBC 코드의 반복을 획기적으로 줄여줍니다.

### SqlSession과 SqlSessionFactory의 역할
*   **SqlSessionFactory**: 이름 그대로 `SqlSession` 객체를 생성하는 공장 역할을 합니다. 데이터베이스 연결 정보와 MyBatis 설정 정보를 바탕으로 애플리케이션 실행 시 단 한 번 생성됩니다.
*   **SqlSession**: 데이터베이스에 SQL 명령을 실행하기 위한 단일 연결 세션입니다. 트랜잭션의 단위가 되며, 작업이 완료되면 반드시 닫아야(Close) 리소스 누수를 방지할 수 있습니다.

**Aspectran의 역할**: Aspectran은 `SqlSessionFactory`를 통해 `SqlSession`을 언제 열고 닫아야 하는지, 그리고 `commit`과 `rollback`을 어느 시점에 수행해야 하는지를 AOP를 통해 자동화합니다. 개발자는 세션 관리 코드 없이 비즈니스 로직과 SQL 작성에만 집중할 수 있습니다.

### 트랜잭션 작동 원리 및 Activity 경계
Aspectran의 MyBatis 트랜잭션은 **`Activity`**라고 불리는 요청 처리 단위(`CoreActivity`, `InstantActivity` 등)의 생명주기에 통합되어 작동하며, AOP 프록시가 `@Advisable` 메서드 호출을 가로채어 다음과 같은 과정을 수행합니다:
1.  **초기화 단계(Before)**: `SqlSessionAdvice`가 호출되어 현재 `Activity` 컨텍스트에 트랜잭션 환경을 설정합니다. 이때 실제 데이터베이스 연결을 즉시 맺지 않고, 실제 쿼리 실행 시점까지 미루는 **지연 오픈(Lazy Opening)** 전략을 기본적으로 취합니다.
2.  **비즈니스 로직 실행(Logic)**: 매퍼(Mapper)나 `SqlSession`을 통해 첫 번째 SQL 작업이 요청되는 시점에 `SqlSession`이 활성화되고 물리적인 트랜잭션이 시작됩니다.
3.  **성공적인 완료(After)**: 로직이 성공하고 실행 결과에 예외가 없으면 트랜잭션을 `commit()`하여 데이터 변경 사항을 확정합니다.
4.  **예외 처리(Exception)**: 실행 중 예외가 발생하면 즉시 `rollback()`을 수행하여 데이터의 일관성을 유지합니다.
5.  **리소스 반환(Finally)**: 작업의 성공 여부와 관계없이 사용된 `SqlSession`을 안전하게 닫고 리소스를 반환합니다.

*   **조인포인트 타겟 유형 (`JoinpointTargetType`)**: `SqlSessionAdviceRegister` 및 `@Joinpoint`의 기본 타겟은 `JoinpointTargetType.ACTIVITY`입니다. 따라서 한 `Activity`(웹 요청 또는 `InstantActivity`) 내에서 여러 매퍼/DAO 메서드를 연달아 호출해도 동일한 `SqlSession`과 트랜잭션을 공유하며, `Activity`가 종료될 때 일괄 커밋·롤백 및 세션 종료가 이루어집니다. 반대로 `JoinpointTargetType.METHOD`로 지정하면 개별 `@Advisable` 메서드 실행 단위로 트랜잭션 경계가 나뉩니다.
*   **비동기/프록시 컨텍스트 제약**: `DefaultSqlSessionAgent`와 `RoutingSqlSessionAgent`는 `Activity.Mode.PROXY`(비트랜잭션 프록시 액티비티) 상태에서의 직접 호출을 허용하지 않으며(`IllegalStateException` 발생), 백그라운드 스레드나 초기화 훅에서 MyBatis를 사용하려면 `InstantActivity`로 감싸 실행해야 합니다.

### 지능적 세션 재사용 및 @Hint 활용
*   **일관성 우선**: 현재 요청(`Activity`) 내에서 이미 쓰기 세션이 열려 있다면, 이후의 읽기 작업(`select*`)도 데이터 일관성을 위해 기존 쓰기 세션을 재사용합니다.
*   **@Hint 쓰기 방지 가드**: `@Hint(type = "transactional", value = "readOnly: true")`를 사용하면 `AbstractSqlSessionAgent`가 실행 시점에 현재 `Activity`의 힌트를 검사하여 데이터 변경 시도(`insert`, `update`, `delete`)를 감지하고 즉시 `IllegalStateException`을 발생시킵니다. *(참고: `@Hint`는 쓰기 차단 가드 역할을 수행할 뿐 세션을 읽기 전용 DB/Aspect로 직접 라우팅하지는 않으며, 라우팅 자체는 `RoutingSqlSessionAgent`의 메서드 명명 규칙 등에 의해 결정됩니다.)*

### DataSource 및 `SqlSessionFactoryBean` 구성
트랜잭션 에이전트와 어드바이스가 참조하는 `SqlSessionFactory` 빈은 `DataSource` 및 [`SqlSessionFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/SqlSessionFactoryBean.java)으로 정의합니다. `configLocation`(MyBatis XML 설정 파일 경로)이나 `environment`(ID, `JdbcTransactionFactory`, `DataSource`)뿐만 아니라 엔터프라이즈 환경에 필요한 부트스트랩 프로퍼티를 XML/Java에서 일괄 선언할 수 있습니다.

*   **기본 연결 설정**: `dataSource`, `transactionFactory`(미지정 시 `JdbcTransactionFactory` 자동 사용), `environmentId`, `databaseIdProvider`, `variables`
*   **매퍼·리소스 자동 탐지**: `mapperLocations`(Ant/와일드카드 패턴 `classpath*:mapper/**/*.xml` 등 지원), `mapperPackages`(패키지 내 매퍼 인터페이스 자동 등록), `mapperAnnotation`
*   **별칭·핸들러·플러그인**: `typeAliasesPackage`, `typeAliasesSuperType`, `typeHandlersPackage`, `typeHandlers`, `plugins`
*   **엔터프라이즈 자동 연동**: `autoConfigureAuditing`(기본값 `true`, 빈 레지스트리에서 `AuditingHandler`/`AuditorAware`/`DateTimeProvider` 자동 감지 후 `AuditingInterceptor` 등록), `queryMonitorEnabled` 및 `slowQueryThresholdMillis`(`MyBatisQueryMonitorInterceptor` 자동 등록)
*   **프로그래밍 방식 커스터마이징 훅**: 서브클래스에서 `configure(Configuration)`를 오버라이드해 최종 `SqlSessionFactory` 빌드 직전 세부 설정 가능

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

> 💡 **참고**\
> 기존의 `configLocation`과 `environment` 직접 주입 방식도 그대로 호환되며, `configLocation`과 `mapperLocations`·`dataSource`를 함께 지정하면 XML 설정을 읽은 뒤 추가 매퍼와 환경 정보를 병합합니다.

## 2. 다이나믹 라우팅 (Read-Write Splitting 및 Replica Pooling)

데이터베이스의 부하 분산을 위해 쓰기 작업과 읽기 작업을 분리하여 운영하는 환경에서, Aspectran의 [`RoutingSqlSessionAgent`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/RoutingSqlSessionAgent.java)는 호출되는 `SqlSession` 메서드의 명칭 패턴과 트랜잭션 힌트에 따라 적절한 트랜잭션 Aspect로 자동 라우팅합니다.

```java
@Component
@Bean(id = "sqlSession", lazyDestroy = true)
public class AppSqlSession extends RoutingSqlSessionAgent {
    public AppSqlSession() {
        // (프라이머리 Aspect ID, 레플리카 Aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
        setSqlSessionFactoryBeanId("primarySqlSessionFactory");
        // 물리적 Replica 분리 시 단일 팩토리 ID 또는 다중 풀 지정
        setReplicaSqlSessionFactoryBeanIds("replica1SqlSessionFactory", "replica2SqlSessionFactory");
        setFallbackToPrimaryOnReplicaUnavailable(true);
    }
}
```
*   **Read-your-own-writes 일관성**: 프라이머리 세션(`primaryTxAspect`)이 이미 열려 있다면 이후 읽기 전용 작업(`select*`)에서도 이를 우선 재사용하여 복제 지연으로 인한 조회 불일치를 방지합니다.
*   **Read-before-Write 자동 승격**: 동일 `Activity` 내에서 먼저 읽기 작업(`select*`)으로 Replica 세션이 열렸더라도 이후 쓰기 메서드(`insert*`, `update*`, `delete*`)가 호출되면 Primary 세션으로 전환하여 실행하며, 이후 이어지는 읽기 작업도 새로 열린 Primary 세션을 유지합니다.
*   **Replica(읽기 전용) 및 커스텀 패턴**: 기본 `select*` 패턴의 메서드 호출 시 `replicaTxAspect`(`readOnly = true`)로 라우팅하며, `setReadOnlyMethodPatterns(...)`로 읽기 전용 메서드 패턴을 커스터마이징할 수 있습니다. (`getMapper`, `getConfiguration`, `getConnection`, `commit`, `rollback`, `close`, `flushStatements`, `clearCache` 같은 관리 메서드는 Primary Aspect 제외 목록에 포함됩니다.)
*   **단일/다중 물리 Replica 분리 및 장애 조치(Failover)**:
  * `replicaSqlSessionFactoryBeanId`: 단일 물리 Read Replica `SqlSessionFactory` 빈 ID를 지정합니다.
  * `replicaSqlSessionFactoryBeanIds`: 복수의 Replica `SqlSessionFactory` 빈 ID 배열을 지정하면 요청(`Activity`)마다 **라운드 로빈(Round-Robin)** 으로 부하를 분산합니다.
  * `fallbackToPrimaryOnReplicaUnavailable`(기본값 `true`): 선택된 Replica의 `DataSource`가 종료(`isClosed()`)되었거나 조회에 실패하면 풀 내 다음 정상 Replica로 자동 장애 조치(Failover)하며, 모든 Replica가 비가용 상태일 경우 Primary `SqlSessionFactory`로 안전하게 폴백합니다.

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

## 3. @Hint를 통한 선언적 제약사항

Aspectran의 힌트 메커니즘을 사용하면 서비스나 DAO 메서드에 직접 실행 의도를 선언하여, 읽기 전용 논리 경계 내에서 의도치 않은 데이터 변경이 발생하지 않도록 차단할 수 있습니다.

```java
@Component
public class MemberService {

    @Autowired
    private MemberMapper memberMapper;

    @Hint(type = "transactional", value = "readOnly: true")
    public List<Member> getMembers() {
        // 이 메서드 내부에서는 insert/update/delete 호출이 차단됩니다.
        // (RoutingSqlSessionAgent 사용 시 replicaTxAspect로 라우팅됩니다.)
        // 만약 여기서 memberMapper.insertMember(...)를 호출하면 IllegalStateException이 발생합니다.
        return memberMapper.selectMemberList();
    }

    @Hint(type = "transactional", value = "target: tenantB")
    public void saveToTenantB(Member member) {
        // MultiDataSourceSqlSessionAgent 사용 시 'tenantB' 데이터소스로 라우팅됩니다.
        memberMapper.insertMember(member);
    }

    @Hint(type = "routing", value = "key: tenantA")
    public List<Member> findFromTenantA() {
        // routing 힌트로도 동적 타겟 키를 지정할 수 있습니다.
        return memberMapper.selectMemberList();
    }
}
```
*   `transactional` 힌트의 `readOnly: true`는 쓰기 연산을 차단할 뿐만 아니라, `RoutingSqlSessionAgent`와 함께 사용할 때 Replica(읽기 전용) Aspect 선택 우선순위를 보장합니다.
*   `transactional` 힌트의 `target` / `tenant` 속성 또는 `routing` 힌트의 `key` 속성은 `MultiDataSourceSqlSessionAgent`가 런타임 데이터소스를 결정할 때 참조됩니다.

## 4. 자동 등록 vs 명시적 Aspect 정의

Aspectran MyBatis 통합에서는 별도의 Aspect 클래스를 작성하지 않는 **자동 등록 방식**과, `SqlSessionAdvice`를 직접 제어하는 **명시적 Aspect 정의 방식(Java/XML)**을 모두 지원합니다.

### 자동 Aspect 등록 방식 (`DefaultSqlSessionAgent` 단독 사용)
`DefaultSqlSessionAgent` 초기화 시 지정된 `txAspectId`에 해당하는 Aspect가 컨텍스트에 아직 등록되어 있지 않으면, 내부적으로 `SqlSessionAdviceRegister`가 해당 `txAspectId`의 트랜잭션 Aspect(`order = 0`, `JoinpointTargetType.ACTIVITY`)를 자동 생성하여 등록합니다. Java 클래스 상속 또는 XML `<bean>` 선언만으로 즉시 사용할 수 있습니다.

```xml
<bean id="singleSqlSession" class="com.aspectran.mybatis.DefaultSqlSessionAgent">
    <argument>singleTxAspect</argument>
    <property name="targetBeanId">singleSqlSession</property>
    <property name="sqlSessionFactoryBeanId">sqlSessionFactory</property>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
</bean>
```

### 명시적 Aspect 정의 (Explicit Definition)
트랜잭션의 동작 방식을 코드 레벨 또는 XML에서 직접 세밀하게 제어해야 할 경우 `SqlSessionAdvice`를 상속받는 Aspect 클래스를 작성하거나 `<aspect>` 규칙으로 선언할 수 있습니다.

### 세션 오픈 전략 및 주요 옵션
명시적 Aspect 정의 시, 세션 오픈 전략을 상황에 맞게 선택할 수 있는 유연성을 제공합니다. **주의할 점은 지연 로딩을 사용하더라도 트랜잭션 컨텍스트(`Activity`의 `AdviceBean` 등록)를 활성화하기 위해 `@Before` 메서드는 반드시 정의되어야 합니다.**

*   **지연 오픈 (Lazy Opening - 권장)**: `@Before` 메서드에서 `super.open()` 호출을 생략합니다. 트랜잭션 컨텍스트만 활성화하고 실제 DB 연결은 첫 SQL 실행 시점(`getSqlSession()`)까지 미룹니다.
*   **즉시 오픈 (Eager Opening)**: `@Before` 메서드에서 **반드시 `super.open()`을 호출**합니다. 비즈니스 로직 실행 전에 DB 연결 상태를 즉시 확인(Fail-Fast)해야 할 때 유용합니다.
*   **`SqlSessionAdvice` / `AbstractSqlSessionProvider` 주요 제어 옵션**:
  * `isolationLevel` / `isolationLevelAsString`: `NONE`, `READ_UNCOMMITTED`, `READ_COMMITTED`, `REPEATABLE_READ`, `SERIALIZABLE` 지정
  * `autoCommit`: 각 SQL 문 실행 후 자동 커밋 여부 (`readOnly = true`일 때는 항상 `false`로 동작)
  * `readOnly` 및 `readOnlyRollbackOnClose`: JDBC `Connection.setReadOnly(true)` 적용 및 읽기 전용 세션 종료 시 강제 롤백(`rollback(true)`) 수행 후 커넥션 풀 반환 전 `setReadOnly(false)` 복원
  * `rollbackOnly` 및 `timeoutSeconds`: `SqlSessionAdvice.setRollbackOnly()`로 트랜잭션을 강제 롤백 전용으로 마킹하거나 `timeoutSeconds`로 MyBatis 문장 타임아웃(`Statement.setQueryTimeout`) 및 트랜잭션 경과 제한을 적용
  * `commit(boolean force)` / `rollback(boolean force)`: 변경 쿼리 감지 여부와 무관하게 강제 커밋·롤백 수행
  * `close(boolean arbitrarily)`: 사용자 코드가 `SqlSession.close()`를 조기 호출하면 동일 컨텍스트 내 지연 재오픈을 방지해 `IllegalStateException`을 발생시킴 (내부 종료 단계에서 `SqlSession.close()`가 실패하더라도 `sqlSession` 및 `opened` 상태는 `try-finally`로 확실히 정리됨)
  * `autoParameters` (`AbstractSqlSessionAgent.setAutoParameters(true)`): `selectOne("statement")` 등 파라미터가 없는 호출 시 현재 `ActivityData`를 파라미터로 자동 전달

### SqlSession 클래스 정의
먼저 `"sampleTxAspect"`를 대상으로 하는 새로운 `SampleSqlSession` 클래스를 정의합니다.
만약 `SampleSqlSession`이 초기화되는 시점에 `"sampleTxAspect"`라는 ID를 가진 Aspect가 정의되어 있지 않다면 자동으로 생성됩니다. 또한 명시적 Aspect를 별도로 정의하더라도 `getConfiguration()`이나 `getMapper()` 호출 시 `SqlSessionFactory`를 조회하므로 다중 팩토리 환경에서는 `setSqlSessionFactoryBeanId(...)`를 함께 지정해 두어야 합니다.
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

### Aspect 클래스 정의 (Java 어노테이션)
`SqlSessionAdvice`는 내부 필드에 요청별 `SqlSession` 상태를 보유하므로, `@Aspect` 클래스를 직접 정의할 때는 **반드시 `@Scope(ScopeType.PROTOTYPE)`을 선언하여 요청마다 독립된 어드바이스 인스턴스가 생성되도록 해야 합니다.** (미지정 시 `@Bean` 기본값인 `SINGLETON`으로 동작하여 동시 요청 간 세션이 오염될 수 있습니다.)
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
        // 고립 수준 등 추가 설정 가능
        setIsolationLevel(TransactionIsolationLevel.READ_COMMITTED);
    }

    @Before
    public void before() {
        // 필수: 메서드가 정의되어야 트랜잭션 컨텍스트가 활성화됩니다.
        // 옵션 1: 지연 오픈 (내용 비움)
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
    }
}
```

### XML 기반 선언적 Aspect 정의
어드바이스 빈(`scope="prototype"`)과 `<aspect>` 규칙을 XML로 분리해 선언할 수도 있습니다.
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

### 포인트컷 패턴 예제 (Pointcut Patterns)
Aspectran의 포인트컷은 `transletPattern@beanOrClassPattern^methodPattern` 구조를 따르며 `+:`(포함)와 `-:`(제외) 접두사를 사용합니다.
*   **특정 빈 ID 대상**: `+: **@sqlSession` (트랜슬릿 구분 없이 대상 빈만 매칭할 때는 `+: @sqlSession`도 가능)
*   **특정 클래스/인터페이스 대상**: `+: **@class:com.example.db.*Dao`
*   **패키지 및 메서드 범위 지정**: `+: **@class:com.example.service.**^get*|find*`

> ⚠️ **주의**\
> Aspectran Bean 프록시 AOP는 대상 빈의 **`@Advisable` (또는 `@Async`) 어노테이션이 선언된 메서드만** 조인포인트로 가로챕니다. `DefaultSqlSessionAgent`는 `selectOne`, `insert` 등 SQL 실행 메서드에 이미 `@Advisable`이 선언되어 있어 그대로 동작하지만, 일반 DAO나 서비스 클래스를 직접 포인트컷 대상으로 지정하려면 해당 메서드에 `@Advisable`이 붙어 있어야 합니다.

## 5. 다중 SqlSessionFactory 환경 구성

두 개 이상의 데이터베이스 시스템을 연동해야 하는 경우, `SqlSessionAgent`에서 각 세션 에이전트가 어떤 팩토리를 사용할지를 명시해야 합니다.

```java
@Component
@Bean(id = "appmonSqlSession")
public class AppMonSqlSession extends DefaultSqlSessionAgent {
    public AppMonSqlSession() {
        super("appmonTxAspect");
        // 사용할 SqlSessionFactory의 빈 ID를 명시적으로 지정
        setSqlSessionFactoryBeanId("appmonSqlSessionFactory");
    }
}
```
명시적으로 지정하지 않을 경우, 컨텍스트 내에 유일한 `SqlSessionFactory`가 없다면 `IllegalStateException`이 발생합니다.

## 6. ExecutorType별 트랜잭션 관리

MyBatis는 세 가지 실행 모드(`SIMPLE`, `BATCH`, `REUSE`)를 지원합니다. Aspectran에서는 각 모드별로 별도의 `SqlSessionAgent`를 정의하고, `SqlMapperProvider`를 통해 이를 통합하여 사용할 수 있습니다.

### ExecutorType별 SqlSessionAgent 정의
각 실행 모드(ExecutorType)의 특성에 맞춰 `SqlSessionAgent`를 상속받은 클래스를 정의합니다.
```java
// SIMPLE 모드 (기본값)
@Component
@Bean(id = "simpleSqlSession", lazyDestroy = true)
public class SimpleSqlSession extends DefaultSqlSessionAgent {
    public SimpleSqlSession() {
        super("simpleTxAspect");
    }
}

// BATCH 모드 (대량 데이터 처리에 최적화)
@Component
@Bean(id = "batchSqlSession", lazyDestroy = true)
public class BatchSqlSession extends DefaultSqlSessionAgent {
    public BatchSqlSession() {
        super("batchTxAspect");
        setExecutorType(ExecutorType.BATCH);
    }
}

// REUSE 모드 (PreparedStatement 재사용)
@Component
@Bean(id = "reuseSqlSession", lazyDestroy = true)
public class ReuseSqlSession extends DefaultSqlSessionAgent {
    public ReuseSqlSession() {
        super("reuseTxAspect");
        setExecutorType(ExecutorType.REUSE);
    }
}
```

### SqlMapperProvider 구현 및 `MultiExecutorSqlMapperProvider`
보일러플레이트 없이 바로 사용할 수 있도록 표준 구현체인 [`MultiExecutorSqlMapperProvider`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/MultiExecutorSqlMapperProvider.java)가 제공됩니다. 생성자에 `simpleSqlSession`을 전달하고 선택적으로 `batchSqlSession`, `reuseSqlSession` 프로퍼티를 설정하면 됩니다.

```xml
<bean id="sqlMapperProvider" class="com.aspectran.mybatis.MultiExecutorSqlMapperProvider">
    <argument>#{simpleSqlSession}</argument>
    <property name="batchSqlSession">#{batchSqlSession}</property>
    <property name="reuseSqlSession">#{reuseSqlSession}</property>
</bean>
```

필요에 따라 DAO에서 커스텀 로직으로 세션을 선택하려면 `SqlMapperProvider`를 직접 구현할 수도 있습니다.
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

## 7. DAO 및 Mapper 구현 상세

Aspectran은 매퍼 인터페이스를 자동으로 분석하여 코드를 간결하게 작성할 수 있도록 `SqlMapperAccess` 추상 클래스를 제공합니다.

### 매퍼 인터페이스 정의
```java
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface MemberMapper {
    Member selectMember(Long id);
    int insertMember(Member member);
}
```

### DAO 구현 (`SqlMapperAccess` 활용)
`SqlMapperAccess`를 상속받으면 `mapper()`, `batchMapper()`, `reuseMapper()`(및 직접 `SqlSession`에 접근하는 `session()`, `batchSession()`, `reuseSession()`) 메서드를 통해 상황에 맞는 실행 모드를 즉시 호출할 수 있습니다. 제네릭 타입 파라미터(`SqlMapperAccess<MemberMapper>`)로부터 매퍼 타입을 자동 추론하며, 복잡한 상속 구조 등으로 자동 추론이 어려운 경우에는 `super(provider, MemberMapper.class)` 또는 `super(sqlSession, MemberMapper.class)` 생성자를 사용해 매퍼 클래스를 명시적으로 지정할 수 있습니다.

*   **단일 `SqlSession` 직접 주입 (간단한 앱 권장)**: `SqlMapperProvider` 별도 빈 없이 `DefaultSqlSessionAgent`, `RoutingSqlSessionAgent`, `MultiDataSourceSqlSessionAgent` 등 원하는 `SqlSession` 빈을 DAO 생성자에서 `super(sqlSession)`으로 직접 전달할 수 있습니다. (`batchMapper()` / `reuseMapper()` 호출 시에는 `UnsupportedOperationException`이 발생하며, 특정 배치 블록이 필요할 때는 8장의 `SqlSessionTransactionTemplate`으로 `REQUIRES_NEW` + `ExecutorType.BATCH` 전환이 가능합니다.)
*   **다중 `ExecutorType` 주입 (`SqlMapperProvider` 활용)**: 한 DAO 내에서 `SIMPLE`·`BATCH`·`REUSE` 실행 모드를 동시에 전환하려면 `MultiExecutorSqlMapperProvider` 또는 커스텀 `SqlMapperProvider`를 생성자에서 `super(provider)`로 전달합니다.

```java
// 1. 단일 SqlSession 직접 주입 (별도의 SqlMapperProvider 빈 불필요)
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

// 2. 다중 ExecutorType(SqlMapperProvider) 주입
@Component
@Bean("memberDao")
public class MemberDao extends SqlMapperAccess<MemberMapper> implements MemberMapper {

    @Autowired
    public MemberDao(SqlMapperProvider provider) {
        super(provider);
    }

    @Override
    public Member selectMember(Long id) {
        // 일반적인 조회 (SIMPLE 모드)
        return mapper().selectMember(id);
    }

    public void insertLargeVolume(List<Member> members) {
        // 대량 처리를 위해 BATCH 모드 매퍼 사용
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

> **팁 (중첩 DAO 패턴)**\
> 별도의 최상위 `Dao` 클래스를 만드는 대신, [`MemberMapper`](https://github.com/aspectran/jpetstore/blob/master/src/main/java/app/jpetstore/common/db/mapper/CategoryMapper.java) 인터페이스 내부에 `@Component class Dao extends SqlMapperAccess<MemberMapper> implements MemberMapper`를 중첩 클래스로 두면 매퍼 인터페이스와 DAO 구현을 한 파일에서 응집력 있게 관리할 수 있습니다.

### `MapperScanner`와 `MapperFactoryBean`을 통한 선언적 매퍼 프록시 등록
`SqlMapperAccess`를 상속한 DAO를 일일이 작성하지 않고, 매퍼 인터페이스 자체를 빈으로 노출하거나 패키지 단위로 일괄 스캔해 중앙 레지스트리로 사용할 수 있습니다.
*   **[`MapperFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/mapper/MapperFactoryBean.java)**: 지정된 단일 매퍼 인터페이스에 대해 Aspectran `SqlSessionProvider`와 연동되는 스레드 세이프한 동적 프록시를 생성해 빈으로 제공합니다 (`sqlSessionProvider` 주입).
*   **[`MapperScanner`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/mapper/MapperScanner.java)**: 지정된 `basePackages` 아래의 매퍼 인터페이스를 스캔(`@com.aspectran.mybatis.mapper.Mapper` 또는 `annotationClass`로 지정한 커스텀 애노테이션 필터링, `null`이면 모든 인터페이스 포함)해 MyBatis `Configuration`에 등록하고, AOP 어드바이스가 연동된 매퍼 프록시를 내부 맵에 캐싱합니다 (`sqlSessionProvider` 또는 `sqlSessionProviderBeanId` 지정 가능). 서비스나 컴포넌트에서는 `MapperScanner` 빈을 주입받아 `mapperScanner.getMapper(MemberMapper.class)` 형태로 즉시 매퍼를 꺼내 사용할 수 있습니다.

```xml
<bean id="mapperScanner" class="com.aspectran.mybatis.mapper.MapperScanner">
    <property name="sqlSessionProviderBeanId">singleSqlSession</property>
    <property name="basePackages" type="array">
        <value>com.example.mapper</value>
    </property>
</bean>

<!-- 개별 매퍼 인터페이스를 빈으로 직접 등록할 때 -->
<bean id="memberMapper" class="com.aspectran.mybatis.mapper.MapperFactoryBean">
    <argument>com.example.mapper.MemberMapper</argument>
    <property name="sqlSessionProvider">#{singleSqlSession}</property>
</bean>
```

## 8. 프로그래밍 방식 트랜잭션 관리 (`SqlSessionTransactionTemplate`)

Aspectran의 기본 AOP 트랜잭션은 `Activity`(웹 요청 등) 전체를 하나의 트랜잭션 경계로 관리합니다. 반면 **외부 HTTP/API 호출 전후로 DB 트랜잭션을 짧게 끊어야 하거나**, **하나의 요청 안에서 본 트랜잭션의 롤백 여부와 무관하게 감사 로그를 반드시 커밋해야 하는 경우**, 또는 **메서드·블록 단위의 전파(Propagation) 제어가 필요한 경우**에는 [`SqlSessionTransactionTemplate`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/tx/SqlSessionTransactionTemplate.java)을 사용합니다.

### 주요 구성 요소 (`com.aspectran.mybatis.tx`)
*   **`SqlSessionTransactionTemplate`**: `InstantActivitySupport`를 기반으로 동작하며, 지정된 `TransactionDefinition`에 따라 트랜잭션 컨텍스트(`TransactionContext`)와 격리된 `InstantActivity` 경계를 관리합니다. 선택적으로 `MyBatisExceptionTranslator`를 연결해 커밋 시점 예외까지 일관되게 변환할 수 있습니다.
*   **`TransactionDefinition`**: 불변(Immutable) 설정 객체로 `TransactionDefinition.defaults()`, `readOnly()`, `requiresNew()` 또는 `builder()`로 생성합니다.
  * `propagation`: `TransactionPropagation` (`REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`)
  * `readOnly`: `true`일 경우 현재 스레드 `Activity`에 읽기 전용 힌트 스택을 푸시하여 쓰기 차단 및 Replica 라우팅 적용
  * `timeoutSeconds`: 트랜잭션 타임아웃(초)
  * `executorType` / `isolationLevel`: 해당 트랜잭션 블록에 한해 MyBatis `ExecutorType`이나 `TransactionIsolationLevel`을 선택적으로 오버라이드
  * `rollbackFor` / `noRollbackFor`: Checked 예외 포함 커스텀 롤백/커밋 규칙 지정
*   **`TransactionStatus`**: 콜백 내부에 전달되어 `isNewTransaction()`, `isReadOnly()`, `setRollbackOnly()`, `isRollbackOnly()`를 제공합니다. `setRollbackOnly()` 호출 시 중첩 `REQUIRED` 내부 블록이라 하더라도 외부 트랜잭션까지 롤백 전파(`TransactionContext`)를 마킹할 수 있습니다.

### 사용 예시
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
        // 1. 독립된 신규 트랜잭션(REQUIRES_NEW)으로 감사 로그 기록
        //    이후 주문 처리가 실패해 롤백되더라도 감사 로그는 커밋 유지
        txTemplate.executeWithoutResult(TransactionDefinition.requiresNew(), status -> {
            auditLogMapper.insertAttempt(order.getOrderNo());
        });

        // 2. 커스텀 정의(타임아웃, 실행기 모드, 격리 수준, 예외 롤백 규칙) 적용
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

### `REQUIRED` vs `REQUIRES_NEW` 실무 주의사항 및 `BATCH`/`REUSE` 전환 패턴

실무에서 `SqlSessionTransactionTemplate`을 사용할 때 `REQUIRED`와 `REQUIRES_NEW`의 차이를 정확히 이해하지 못하면 **롤백 전파 범위**나 **`ExecutorType` 전환**, **커넥션 풀 고갈** 문제로 이어지기 쉽습니다.

*   **`REQUIRED` (기본값) — 기존 트랜잭션 합류와 세션 속성 제약**:
    *   현재 `Activity`에 아직 활성 트랜잭션이 없다면 새 `InstantActivity`를 열어 트랜잭션을 시작합니다.
    *   반면 **외부에 이미 `SqlSessionAdvice`(예: 웹 요청 `Activity`나 바깥쪽 `REQUIRED` 블록)가 열려 있는 상태**라면 새 세션을 만들지 않고 기존 트랜잭션에 합류합니다. 이때 내부 `REQUIRED` 블록에서 `status.setRollbackOnly()`를 호출하거나 예외를 던지면 외부 트랜잭션까지 함께 롤백(`TransactionContext.markRollbackOnly`)됩니다.
    *   **중요 (`ExecutorType`/`IsolationLevel` 전환 불가)**: 이미 `SIMPLE` 모드로 열린 `SqlSession`에 합류하는 경우에는 내부 `REQUIRED` 블록에 `executorType(ExecutorType.BATCH)`나 `isolationLevel(...)`을 지정해도 이미 열린 MyBatis `Executor`/JDBC `Connection`의 실행 모드를 중간에 변경할 수 없습니다.
*   **`REQUIRES_NEW` — 완전 분리된 신규 세션 경계 (감사 로그 및 실행기 전환)**:
    *   현재 `Activity`의 트랜잭션 존재 여부와 무관하게 **항상 독립된 새 `InstantActivity`와 새 `SqlSessionAdvice`(별도 DB 커넥션)** 를 생성하여 독립적으로 커밋·롤백합니다.
    *   따라서 **외부 트랜잭션이 실패해도 반드시 남아야 하는 감사 로그·이력 기록**이나, **이미 `SIMPLE` 세션이 열린 요청 내부에서 특정 대량 작업만 `ExecutorType.BATCH`(또는 특수한 `REUSE`)·별도 격리 수준으로 실행해야 할 때**는 반드시 `REQUIRES_NEW`로 경계를 분리해야 합니다.
    *   **실무 주의사항 (커넥션 풀 및 읽기 격리)**: `REQUIRES_NEW` 실행 중에는 외부 `Activity`가 점유한 커넥션 외에 **추가 DB 커넥션을 동시에 하나 더 점유**합니다. 커넥션 풀의 `maximumPoolSize`가 작고 동시 요청이 많으면 커넥션 풀 데드락(Connection Starvation)이 발생할 수 있으므로, 외부 트랜잭션을 시작하기 전에 호출하거나 풀 크기를 여유 있게 산정해야 합니다. 또한 외부 트랜잭션에서 아직 커밋하지 않은 변경 데이터는 `REQUIRES_NEW` 내부에서 조회되지 않습니다.

```java
// 대부분의 앱은 단일 SimpleSqlSession만 기본으로 두고,
// 기존 요청(SIMPLE 트랜잭션) 내부에서 배치가 필요할 때만 REQUIRES_NEW + BATCH로 전환할 수 있습니다.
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

> 💡 **팁**\
> `SimpleSqlSession` 하나만 기본으로 두고 위와 같이 필요한 블록에서만 `REQUIRES_NEW` + `ExecutorType.BATCH`(대량 청크 시 `MyBatisBatchExecutor` 병행) 또는 `ExecutorType.REUSE`로 전환하면, 별도의 `BatchSqlSession`·`ReuseSqlSession` 빈을 상시 유지할 필요 없이 애플리케이션 구성을 단순화할 수 있습니다.

## 9. N개 멀티 데이터소스 및 멀티 테넌시 라우팅 (`MultiDataSourceSqlSessionAgent`)

단일 Primary-Replica 구조를 넘어 테넌트별 데이터베이스 분리(Database-per-Tenant), 수평 샤딩(Sharding), 업무 도메인별 다중 DB 라우팅이 필요한 엔터프라이즈 환경에서는 [`MultiDataSourceSqlSessionAgent`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/MultiDataSourceSqlSessionAgent.java)를 사용합니다.

### 라우팅 키 해석 우선순위
기본 전략(`AbstractSqlSessionProvider::resolveDefaultRoutingKey`)은 다음 순서로 현재 `Activity`의 라우팅 키를 결정하며, `setRoutingKeyResolver(RoutingKeyResolver)`로 HTTP 헤더·세션·파라미터 기반의 커스텀 전략을 교체할 수도 있습니다.
1. `@Hint(type = "transactional", value = "target: <key>")` 또는 `tenant: <key>`
2. `@Hint(type = "routing", value = "key: <key>")`
3. [`TenantContext`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/TenantContext.java)`#getCurrentTenant()` (ThreadLocal 바인딩)

### XML 설정 및 사용 예시
```xml
<bean id="multiTenantSqlSession" class="com.aspectran.mybatis.routing.MultiDataSourceSqlSessionAgent">
    <argument>multiTenantTxAspect</argument>
    <property name="targetBeanId">multiTenantSqlSession</property>
    <property name="sqlSessionFactoryBeanId">defaultSqlSessionFactory</property>
    <property name="targetSqlSessionFactoryBeanIds" type="map">
        <entry name="tenantA">tenantASqlSessionFactory</entry>
        <entry name="tenantB">tenantBSqlSessionFactory</entry>
    </property>
    <!-- false로 설정하면 미등록/null 키 접근 시 기본 DB로 폴백하지 않고 IllegalStateException 발생 -->
    <property name="lenientFallback" valueType="boolean">true</property>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
</bean>
```
```java
// 서비스 필터나 요청 경계에서 TenantContext 바인딩 (실행 후 이전 테넌트 자동 복원)
List<Member> members = TenantContext.executeWithTenant("tenantA", () ->
        memberService.findAllMembers()
);
```

## 10. 데이터 접근 예외 변환 및 MyBatis Auditing

### 벤더 중립적 예외 변환 (`com.aspectran.mybatis.exception`)
MyBatis는 내부적으로 모든 JDBC 오류를 `PersistenceException`이나 저수준 `SQLException`으로 래핑하므로, 비즈니스 서비스가 특정 DB 드라이버나 MyBatis 예외에 직접 결합되기 쉽습니다. `aspectran-with-mybatis`는 이를 일관된 비체크 예외 계층으로 변환합니다.
*   **예외 계층**: [`MyBatisDataAccessException`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/exception/MyBatisDataAccessException.java)을 루트로 하여 `MyBatisDataIntegrityViolationException`(SQLState `23*` 및 제약 위반), `MyBatisOptimisticLockingException`, `MyBatisPessimisticLockingException`(SQLState `40*` / 데드락 등), `MyBatisQueryTimeoutException`, `MyBatisTooManyResultsException`, `MyBatisSystemException` 제공.
*   **[`DefaultMyBatisExceptionTranslator`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/exception/DefaultMyBatisExceptionTranslator.java)**: `SqlSessionTransactionTemplate.setExceptionTranslator(...)`에 주입하면 비즈니스 로직 실행 및 **커밋 시점 예외**까지 자동 변환하며, `DefaultMyBatisExceptionTranslator.INSTANCE.execute(...)`로 단독 호출에도 활용할 수 있습니다.

### MyBatis Auditing (`com.aspectran.mybatis.auditing`)
JPA 엔티티 리스너와 유사하게, MyBatis `INSERT`·`UPDATE` 파라미터 객체의 감사 필드를 자동으로 채우는 [`AuditingInterceptor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/auditing/AuditingInterceptor.java)를 제공합니다.
*   **애노테이션**: `@CreatedDate`, `@LastModifiedDate`, `@CreatedBy`, `@LastModifiedBy` (`Instant`, `LocalDateTime`, `LocalDate`, `OffsetDateTime`, `ZonedDateTime`, `java.util.Date`, `Long` 등 다양한 시간/타입 지원)
*   **지원 파라미터 형식**: 단일 POJO뿐만 아니라 `Collection`, 배열, 그리고 MyBatis `@Param` 파라미터 맵(내부 별칭 키 `param1` 등과 동일 객체 인스턴스 중복 제거 처리 포함) 모두 지원.
*   **자동 구성**: `AuditorAware<?>` 또는 `DateTimeProvider`(또는 `AuditingHandler`)를 빈으로 등록해 두면 `SqlSessionFactoryBean`(`autoConfigureAuditing = true`)이 초기화 시 자동으로 `AuditingInterceptor`를 MyBatis `Configuration`에 추가합니다.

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

## 11. 엔터프라이즈 데이터 액세스 유틸리티 (페이징 · 정렬 · 배치 · 스트리밍)

### 페이징 및 SQL 인젝션 방지 정렬 (`com.aspectran.mybatis.pagination`)
*   **추상화 타입**: `Sort`, `Pageable`, `PageRequest`, `Slice`, `Page`. `PageRequest.of(page, size, sort)`로 요청을 생성하고, `MyBatisPageSupport.fetchPage(pageable, contentFetcher, totalSupplier)`를 사용하면 첫 페이지 또는 마지막 페이지에서 데이터 개수가 페이지 크기보다 적을 때 **불필요한 `COUNT(*)` 쿼리를 생략**합니다. 더보기(Infinite Scroll) UI에서는 `Slice`와 `sliceLimit`(`pageSize + 1`)으로 카운트 쿼리 없이 다음 페이지 유무를 판별할 수 있습니다.
*   **SQL 인젝션 방지 (`MyBatisSortSupport`)**: MyBatis 동적 SQL에서 `${orderByClause}`를 사용할 때 외부 입력 문자열이 그대로 삽입되면 SQL 인젝션 취약점이 됩니다. `MyBatisSortSupport.toOrderByClause(sort, allowedColumns)` 또는 `columnMappings`는 허용된 컬럼 화이트리스트/매핑 테이블과 식별자 정규식(`^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$`)을 검증한 뒤 안전한 `ORDER BY` 표현식만 생성합니다.
*   **`MyBatisPageSupport.applyPaginationParameters(params, pageable, allowedColumns)`**: MyBatis 파라미터 `Map`에 `offset`, `limit`, `sliceLimit`, `pageNumber`, `pageSize`, 검증된 `orderByClause`를 한 번에 바인딩합니다.

### 청크 단위 배치 및 안전한 커서 스트리밍 (`com.aspectran.mybatis.batch`)
*   **[`MyBatisBatchExecutor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/batch/MyBatisBatchExecutor.java)**: 대량 `INSERT`·`UPDATE`·`DELETE` 시 JDBC 배치 버퍼와 1차 세션 캐시가 비대해져 OOM이 발생하는 문제를 방지합니다. `batchSize`(기본 `500`) 청크마다 `flushStatements()`를 호출해 누적 영향 행 수를 집계하고 `clearCacheOnFlush = true`일 경우 `clearCache()`로 메모리를 해제합니다. 활성 `SqlSession` 기반 메서드(`insert`, `update`, `delete`, `executeBatch`)와 독립 `SqlSessionFactory` 배치 트랜잭션 실행 메서드(`executeInNewBatchTransaction`)를 모두 제공합니다.
*   **[`MyBatisStreamSupport`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/batch/MyBatisStreamSupport.java)**: MyBatis `Cursor<T>` 조회 결과를 소비할 때 개발자가 `close()`를 누락해 JDBC `ResultSet`/커넥션 누수가 발생하지 않도록 `consumeCursor`, `mapCursor`, `consumeStream`, `mapStream`을 제공하여 `try-with-resources` 종료를 보장합니다.

## 12. SQL 실행 모니터링 및 헬스 체크 (`com.aspectran.mybatis.metrics`)

### 스레드 스코프 SQL 모니터링 및 N+1·슬로우 쿼리 감시
*   **[`MyBatisQueryMonitorInterceptor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisQueryMonitorInterceptor.java)**: `SqlSessionFactoryBean`에서 `queryMonitorEnabled = true`(또는 `slowQueryThresholdMillis > 0`)를 설정하면 자동 등록됩니다. 모니터 스코프가 비활성이면서 전역 슬로우 쿼리 임계치도 미설정이면 오버헤드 없이 즉시 통과합니다.
*   **[`MyBatisQueryMonitor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisQueryMonitor.java) 및 [`MyBatisQueryStatistics`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisQueryStatistics.java)**: `try (MyBatisQueryMonitor.Scope scope = MyBatisQueryMonitor.start(warningThreshold, captureSql, slowThresholdMillis))` 블록 안에서 실행된 `SELECT`·`INSERT`·`UPDATE`·`DELETE` 횟수, 총 소요 시간(ms), 슬로우 쿼리 건수, 실제 바인딩 전 SQL/Statement ID 목록을 수집합니다. 통합 테스트에서는 `assertSelectCountAtMost(...)`, `assertTotalCountAtMost(...)`, `assertNoSlowQueries()`로 N+1 회귀를 자동 검증할 수 있습니다.

```java
try (MyBatisQueryMonitor.Scope scope = MyBatisQueryMonitor.start(10, true, 100L)) {
    List<OrderSummary> result = orderService.findRecentSummaries();
    MyBatisQueryStatistics stats = scope.getStatistics();
    stats.assertSelectCountAtMost(2);
    stats.assertNoSlowQueries();
}
```

### 데이터소스/SqlSessionFactory 헬스 체크
[`MyBatisHealthCheck`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisHealthCheck.java)는 운영 모니터링 엔드포인트나 기동 시점 점검을 위해 DB 라운드트립과 환경 구성을 검증하고 [`MyBatisHealthStatus`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/metrics/MyBatisHealthStatus.java) 스냅샷을 반환합니다.
*   `MyBatisHealthCheck.check(sqlSessionFactory)` / `check(sqlSessionFactory, validationQuery)`: `DataSource.isClosed()` 여부를 선제 확인하고 기본 검증 쿼리(`SELECT 1`)를 실행해 정상 여부(`healthy`), 지연 시간(`latencyMillis`), MyBatis 구성 요약(`environmentId`, `databaseId`, `defaultExecutorType`, `cacheEnabled`, `mappedStatementCount`, `mapperCount`, `interceptorCount`)을 반환합니다.
*   `MyBatisHealthCheck.checkAll(activityContext)`: 컨텍스트에 등록된 모든 `SqlSessionFactory` 빈을 일괄 점검해 맵으로 반환합니다.

## 13. Spring 연동(`mybatis-spring` / `mybatis-spring-boot-starter`)과의 비교

Spring 생태계에 익숙한 개발자가 Aspectran MyBatis를 검토할 때, `mybatis-spring` 및 Spring 트랜잭션 인프라와 기능이 어떻게 대응되고 설계 철학이 어디서 다른지 이해하면 프로젝트 성격에 맞는 합리적인 선택을 내릴 수 있습니다. Aspectran의 `aspectran-with-mybatis`는 Spring처럼 거대한 자동 구성 스타터 생태계를 복제하기보다, **SQL 중심의 엔터프라이즈 백엔드에 필수적인 기능을 경량 구조와 투명한 생명주기로 제공하는 것**에 초점을 맞추고 있습니다.

### 핵심 기능 1:1 매핑 비교

| 비교 영역 | Spring (`mybatis-spring` + Spring Tx) | Aspectran (`aspectran-with-mybatis`) | 비고 |
| :--- | :--- | :--- | :--- |
| **기본 선언적 트랜잭션** | 서비스/메서드 단위 `@Transactional` + `SqlSessionHolder` 동기화 | `Activity` 단위 AOP (`SqlSessionAdvice`) + `@Hint(type = "transactional", ...)` | 요청(`Activity`) 전체에서 `SqlSession`을 공유하고 첫 SQL 실행 시점까지 커넥션 오픈을 지연(Lazy Opening) |
| **트랜잭션 전파·경계 제어** | `@Transactional(propagation = ...)`, `TransactionTemplate` | `SqlSessionTransactionTemplate` + `TransactionDefinition` + `TransactionPropagation` (6종) | `REQUIRES_NEW`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`, `executorType`/`isolationLevel` 오버라이드, `rollbackFor`/`noRollbackFor`, `timeoutSeconds` 지원 |
| **부트스트랩 및 매퍼 스캔** | `SqlSessionFactoryBean`, `@MapperScan` / `MapperFactoryBean`, `mybatis-spring-boot-starter` | `SqlSessionFactoryBean`, `MapperScanner`, `MapperFactoryBean`, `@Mapper` | 와일드카드 `mapperLocations`, `mapperPackages`, `typeAliasesPackage`, `typeHandlersPackage`, `plugins`, `Auditing`/`QueryMonitor` 자동 감지 내장 |
| **Read-Write 분리 및 장애 조치** | `AbstractRoutingDataSource` + `LazyConnectionDataSourceProxy` 수동 조합 필요 | `RoutingSqlSessionAgent` 내장 패턴 라우팅 + **Read-before-Write 자동 승격** + 리플리카 풀(라운드로빈) + Failover/Primary 폴백 | 별도 `DataSource` 래퍼 체인 없이 에이전트 설정만으로 고가용성 읽기 분산 구축 |
| **멀티 데이터소스·멀티 테넌시** | `AbstractRoutingDataSource`와 사용자 정의 `TenantContext` 수동 결합 | `MultiDataSourceSqlSessionAgent` + `TenantContext` + `@Hint` 선언적 타겟/라우팅 키 우선순위 내장 | N개 DB 분리 및 `lenientFallback` 검증을 XML/Java/힌트로 일관되게 제어 |
| **실행 모드(`ExecutorType`) 혼합** | 동일 트랜잭션 내 `SIMPLE`과 `BATCH` 혼용 시 `SqlSessionTemplate` 분리 및 예외 발생 주의 필요 | `Simple`/`Batch`/`Reuse` 에이전트 + `MultiExecutorSqlMapperProvider` + `SqlMapperAccess`(`mapper()`, `batchMapper()`, `reuseMapper()`) | 단건 처리와 대량 배치를 단일 DAO 인터페이스 계약 안에서 간결하게 병행 |
| **페이징 및 안전한 정렬** | Spring Data (`Page`/`Pageable`/`Sort`) 또는 MyBatis PageHelper 등 외부 플러그인 연동 | 내장 `Page`/`Slice`/`Pageable`/`Sort`, `MyBatisPageSupport` (카운트 생략 최적화), `MyBatisSortSupport` | Allowlist 및 컬럼 매핑 검증으로 동적 `${orderByClause}` SQL 인젝션 원천 차단 |
| **MyBatis Auditing** | Spring Data JDBC 또는 커스텀 MyBatis `Interceptor` 직접 작성 | `AuditingInterceptor`, `AuditingHandler`, `@CreatedDate`/`@LastModifiedDate`/`@CreatedBy`/`@LastModifiedBy`, `AuditorAware`, `DateTimeProvider` | POJO뿐 아니라 컬렉션, 배열, MyBatis `@Param` Map(별칭 중복 제거 포함)까지 자동 감사 필드 주입 |
| **예외 변환** | `@Repository` AOP + `MyBatisExceptionTranslator` → Spring `DataAccessException` | `DefaultMyBatisExceptionTranslator` → `MyBatisDataAccessException` 계층 | `SqlSessionTransactionTemplate`에서 커밋 시점 지연 제약/롤백 예외까지 일관되게 변환 |
| **대량 배치 및 스트리밍** | `SqlSession` 배치 모드 직접 제어 또는 Spring Batch `MyBatisBatchItemWriter` / `MyBatisCursorItemReader` | `MyBatisBatchExecutor` (청크 flush + `clearCache`), `MyBatisStreamSupport` (`Cursor`/`Stream` 리소스 안전 소비) | 외부 배치 프레임워크 없이 OOM·`ResultSet` 누수 방지 패턴 기본 제공 |
| **관측성 및 헬스 체크** | Spring Boot Actuator + Micrometer + 외부 SQL 로거(p6spy 등) | `MyBatisQueryMonitor` (`MyBatisQueryStatistics`), `MyBatisQueryMonitorInterceptor`, `MyBatisHealthCheck` (`MyBatisHealthStatus`) | 테스트·요청 단위 N+1 `SELECT` 횟수 assertion, 슬로우 쿼리 추적, 전체 `SqlSessionFactory` 일괄 헬스 체크 내장 |

### 설계 철학 차이 및 Aspectran의 강점

1.  **투명한 `Activity` 생명주기와 프록시 함정 회피**: Spring에서는 같은 빈 내부 메서드 호출(`this.innerMethod()`) 시 `@Transactional` 프록시가 동작하지 않거나 `SIMPLE`과 `BATCH` 실행기가 한 트랜잭션에 섞일 때 `ExecutorType` 불일치 오류가 나기 쉽습니다. Aspectran은 `Activity` 범위의 `SqlSessionAdvice`를 기본으로 두고 독립 경계(`REQUIRES_NEW` 등)가 필요한 블록만 `SqlSessionTransactionTemplate`으로 명시하므로 실행 경계가 코드에 투명하게 드러납니다.
2.  **`SqlMapperAccess` 기반 다중 `ExecutorType` 통합**: `MultiExecutorSqlMapperProvider`와 `SqlMapperAccess`를 통해 일반 CRUD(`mapper()`), 대량 배치(`batchMapper()`), `PreparedStatement` 재사용(`reuseMapper()`)을 하나의 DAO 클래스 안에서 자연스럽게 결합할 수 있습니다.
3.  **래퍼 체인 없는 고가용성 라우팅과 SQL 인젝션 방어**: `RoutingSqlSessionAgent`가 Read-before-Write 승격, 다중 리플리카 라운드로빈, 커넥션 풀 종료 감지를 통한 Failover·Primary 폴백을 내장하고, `MyBatisSortSupport`가 동적 정렬 파라미터를 화이트리스트로 검증하므로 외부 라이브러리 조합 없이도 운영 안정성을 확보할 수 있습니다.
4.  **초경량 부트스트랩과 최소 의존성**: Spring Boot Auto-Configuration의 무거운 기동 비용 없이도 `aspectran-core`와 `mybatis` 최소 의존성만으로 매퍼 스캔, Auditing, 쿼리 모니터링, 헬스 체크를 빠르게 구동할 수 있습니다.

### `mybatis-spring` / Spring 생태계 대비 미지원 또는 직접 연동이 필요한 영역

Spring 생태계와 비교해 다음 영역은 지원 범위가 다르거나 애플리케이션 수준에서 직접 연결해야 합니다.

*   **메서드 어노테이션 기반 트랜잭션 전파 속성 미지원**: 메서드에 `@Transactional(propagation = Propagation.REQUIRES_NEW, rollbackFor = ...)`처럼 전파와 예외 규칙을 선언하는 대신 `SqlSessionTransactionTemplate`과 `TransactionDefinition`으로 프로그래밍 방식의 경계를 정의해야 합니다.
*   **JTA / XA 2단계 커밋(2PC) 글로벌 분산 트랜잭션 미내장**: `aspectran-with-mybatis`는 단일 DB 또는 라우팅된 DB별 `JdbcTransactionFactory`(`Connection`) 트랜잭션 관리에 최적화되어 있으며, 다수 이기종 리소스를 묶는 Atomikos/Narayana 계열의 JTA 2PC 분산 트랜잭션 매니저는 내장하지 않습니다. (컨테이너 JTA를 사용할 경우 `ManagedTransactionFactory` 등 별도 트랜잭션 팩토리 구성이 필요합니다.)
*   **외부 MyBatis 서드파티 생태계(Spring Boot Starter / MyBatis-Plus / PageHelper 등) 자동 통합 부재**: Spring Boot Starter의 방대한 `application.yml` 자동 구성 프로퍼티나 Spring Batch의 Job/Step 메타데이터 인프라, Spring Security의 `SecurityContextHolder` 자동 바인딩(`AuditorAware`), Micrometer/OpenTelemetry 자동 메트릭 레지스트리 등록은 포함되지 않습니다. 인증 컨텍스트에 맞는 `AuditorAware` 빈을 등록하거나 `MyBatisHealthCheck`·`MyBatisQueryMonitor` 결과를 운영 엔드포인트·메트릭 수집기에 직접 연결해 사용해야 합니다.

> 📌 **요약**\
> 이미 방대한 Spring Boot 스타터, Spring Batch, Spring Security 자동 연동 생태계에 강하게 의존하는 팀이라면 Spring 기반 스택이 자연스럽습니다. 반대로 **낮은 런타임 오버헤드와 명확한 `Activity` 생명주기 제어**, 외부 래퍼·플러그인 조합 없이 내장된 **Read-Write 분리·리플리카 풀 Failover·멀티 테넌시·`SqlMapperAccess` 다중 Executor 통합·SQL 인젝션 방지 정렬·N+1/슬로우 쿼리 모니터링**을 중시한다면 `aspectran-with-mybatis`가 엔터프라이즈 애플리케이션에서도 충분히 실용적인 대안을 제공합니다.

## 14. 의존성 구성 (Dependencies)

### 핵심 통합 모듈
`aspectran-with-mybatis`는 `mybatis`를 전이 의존성(Transitive Dependency)으로 포함하므로, 특정 버전을 재정의할 필요가 없다면 `mybatis` 의존성을 별도로 선언하지 않아도 됩니다.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-mybatis</artifactId>
    <version>9.9.0-SNAPSHOT</version>
</dependency>
```

### MyBatis 및 JDBC 라이브러리 (버전 명시 또는 커넥션 풀 추가 시)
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
