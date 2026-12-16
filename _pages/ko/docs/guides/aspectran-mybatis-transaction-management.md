---
title: Aspectran에서의 MyBatis 트랜잭션 관리 가이드
subheadline: 실용 가이드
---

Aspectran은 **MyBatis**를 활용하여 SQL 쿼리와 자바 객체를 효율적으로 매핑하고, **AOP(Aspect-Oriented Programming)**를 통해 트랜잭션의 시작부터 종료까지 모든 생명주기를 자동으로 관리합니다.

이 가이드에서는 MyBatis의 핵심 구성 요소인 **SqlSession**과 **SqlSessionFactory**, 그리고 Aspectran의 **트랜잭션 어드바이스** 및 **ExecutorType별 고도화된 관리 기법**에 대해 상세히 설명합니다.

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
트랜잭션 에이전트와 어드바이스가 참조하는 `SqlSessionFactory` 빈은 `DataSource` 및 [`SqlSessionFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/SqlSessionFactoryBean.java)으로 정의합니다. `configLocation`(MyBatis XML 설정 파일 경로), `environment`(ID, `JdbcTransactionFactory`, `DataSource`), 선택적으로 `databaseIdProvider` 및 `variables` 프로퍼티를 주입할 수 있습니다.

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

## 2. 다이나믹 라우팅 (Read-Write Splitting)

데이터베이스의 부하 분산을 위해 쓰기 작업과 읽기 작업을 분리하여 운영하는 환경에서, Aspectran의 [`RoutingSqlSessionAgent`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/RoutingSqlSessionAgent.java)는 호출되는 `SqlSession` 메서드의 명칭 패턴에 따라 적절한 트랜잭션 Aspect로 자동 라우팅합니다.

```java
@Component
@Bean(id = "sqlSession", lazyDestroy = true)
public class AppSqlSession extends RoutingSqlSessionAgent {
    public AppSqlSession() {
        // (프라이머리 Aspect ID, 레플리카 Aspect ID)
        super("primaryTxAspect", "replicaTxAspect");
        // 다중 SqlSessionFactory 환경이라면 기본 팩토리 빈 ID 지정 필요
        setSqlSessionFactoryBeanId("sqlSessionFactory");
    }
}
```
*   **라우팅 로직**: 프라이머리 세션(`primaryTxAspect`)이 이미 열려 있다면 읽기 전용 작업(`select*`)에서도 이를 우선적으로 재사용하여 불필요한 세션 생성과 복제 지연으로 인한 조회 불일치를 방지합니다.
*   **Replica(읽기 전용)**: `select*` 패턴의 메서드 호출 시 `replicaTxAspect`(기본 `readOnly = true`)로 라우팅합니다. (`getMapper`, `getConfiguration`, `getConnection`, `commit`, `rollback`, `close`, `flushStatements`, `clearCache` 같은 관리 메서드는 Primary Aspect 포인트컷에서 제외됩니다.)
*   **Primary(쓰기 전용)**: 그 외의 쓰기/변경 메서드는 `primaryTxAspect`로 라우팅합니다.
*   **물리적 Primary/Replica DB(DataSource) 분리 시 주의사항**: `primaryTxAspect`와 `replicaTxAspect`를 별도로 정의하지 않으면 `RoutingSqlSessionAgent`가 두 Aspect 모두 **동일한 `sqlSessionFactoryBeanId`**를 사용하여 자동 등록하며(`replicaTxAspect`에만 `readOnly = true` 적용), 이는 단일 `DataSource`(또는 JDBC 드라이버 레벨 Read/Write Split) 기반 분리에 적합합니다. 물리적으로 서로 다른 `DataSource`(`primarySqlSessionFactory` / `replicaSqlSessionFactory`)로 분기하려면 아래 4장 방식처럼 `primaryTxAspect`와 `replicaTxAspect`를 각각 다른 `SqlSessionFactory`를 주입받는 명시적 Aspect로 별도 정의해야 합니다.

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
        // (RoutingSqlSessionAgent 사용 시 내부의 selectMemberList() 호출이 select* 패턴과 일치하여 읽기 전용 세션으로 라우팅됩니다.)
        // 만약 여기서 memberMapper.insertMember(...)를 호출하면 IllegalStateException이 발생합니다.
        return memberMapper.selectMemberList();
    }
}
```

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
  * `commit(boolean force)` / `rollback(boolean force)`: 변경 쿼리 감지 여부와 무관하게 강제 커밋·롤백 수행
  * `close(boolean arbitrarily)`: 사용자 코드가 `SqlSession.close()`를 조기 호출하면 동일 컨텍스트 내 지연 재오픈을 방지해 `IllegalStateException`을 발생시킴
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

> **주의**: Aspectran Bean 프록시 AOP는 대상 빈의 **`@Advisable` (또는 `@Async`) 어노테이션이 선언된 메서드만** 조인포인트로 가로챕니다. `DefaultSqlSessionAgent`는 `selectOne`, `insert` 등 SQL 실행 메서드에 이미 `@Advisable`이 선언되어 있어 그대로 동작하지만, 일반 DAO나 서비스 클래스를 직접 포인트컷 대상으로 지정하려면 해당 메서드에 `@Advisable`이 붙어 있어야 합니다.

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

### SqlMapperProvider 구현
DAO에서 여러 세션 타입을 상황에 맞게 선택할 수 있도록 `SqlMapperProvider`를 구현합니다.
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
`SqlMapperAccess`를 상속받으면 `mapper()`, `batchMapper()`, `reuseMapper()`(및 직접 `SqlSession`에 접근하는 `session()`, `batchSession()`, `reuseSession()`) 메서드를 통해 상황에 맞는 실행 모드를 즉시 호출할 수 있습니다. 제네릭 타입 파라미터(`SqlMapperAccess<MemberMapper>`)로부터 매퍼 타입을 자동 추론하며, 복잡한 상속 구조 등으로 자동 추론이 어려운 경우에는 `super(provider, MemberMapper.class)` 생성자를 사용해 매퍼 클래스를 명시적으로 지정할 수 있습니다.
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

## 8. 의존성 구성 (Dependencies)

### 핵심 통합 모듈
`aspectran-with-mybatis`는 `mybatis`를 전이 의존성(Transitive Dependency)으로 포함하므로, 특정 버전을 재정의할 필요가 없다면 `mybatis` 의존성을 별도로 선언하지 않아도 됩니다.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-mybatis</artifactId>
    <version>9.8.4</version>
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
