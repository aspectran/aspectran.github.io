---
title: Aspectran에서의 MyBatis 트랜잭션 관리 가이드
subheadline: 핵심 가이드
mermaid: true
---

Aspectran은 **MyBatis**를 사용하여 SQL 쿼리와 자바 객체를 매핑하고, 요청 처리 단위(`Activity`) 또는 서비스 메서드(`@Transactional` / `TransactionScope`)의 시작부터 종료까지 **트랜잭션 생명주기를 자동으로 관리**해 줍니다. 일반 애플리케이션 개발에서는 `SqlSession`을 직접 열고(`openSession`), `commit()`·`rollback()`을 호출하고, `close()`를 챙기는 반복 코드를 작성할 필요 없이 **비즈니스 로직과 SQL 작성에만 집중**할 수 있습니다.

또한 단순한 단일 DB CRUD를 넘어 엔터프라이즈 환경에서 요구되는 기능까지 일관된 구조로 내장하고 있습니다:
*   선언적 Activity AOP 트랜잭션(`DefaultSqlSessionAgent`, `SqlSessionAdvice`), 서비스/메서드 단위 선언적 트랜잭션(`@Transactional`), 경량 `TransactionScope` 기반 프로그래밍 방식 전파 제어(`SqlSessionTransactionTemplate`) 및 간편한 `rollbackOnly` API
*   Read-Write 분리 및 다중 Replica 풀링·자동 장애 조치(Failover) (`RoutingSqlSessionAgent`)
*   N개 멀티 데이터소스·멀티 테넌시 라우팅 (`MultiDataSourceSqlSessionAgent`)
*   `SqlSessionFactoryBean` 통합 부트스트랩 및 매퍼 스캐닝(`MapperScanner`, `MapperFactoryBean`)
*   MyBatis Auditing, 벤더 중립적 예외 변환, SQL 인젝션 방지 정렬·페이징, 청크 배치·커서 스트리밍, SQL 실행 관측 및 헬스 체크

> 📌 **이 문서 읽는 순서 안내 (난이도별 로드맵)**
> *   **일반 웹/애플리케이션 입문 (`1장 ~ 3장`)**: 핵심 작동 원리, 5분 빠른 시작(의존성 + 최소 설정 + CRUD 예제), DAO/Mapper 작성법. **단일 DB를 사용하는 대부분의 프로젝트는 1~3장만 읽고 바로 개발을 시작할 수 있습니다.**
> *   **트랜잭션 세부 제어 (`4장 ~ 6장`)**: 자동 vs 명시적 Aspect 정의(`SqlSessionAdvice`), `@Transactional`과 `@Hint`의 역할 구분, 경량 `TransactionScope` 기반 `SqlSessionTransactionTemplate`(`REQUIRED` / `REQUIRES_NEW` 등 전파 제어) 및 `rollbackOnly` API.
> *   **대규모/엔터프라이즈 확장 (`7장 ~ 8장`)**: 다중 DB, Read-Write 분리 및 Replica 풀링, 멀티 테넌시, `ExecutorType`(`SIMPLE`/`BATCH`/`REUSE`) 혼합 전략.
> *   **생산성 유틸리티 및 비교 (`9장 ~ 12장`)**: 예외 변환, Auditing, 페이징·정렬·배치·커서 스트리밍, 쿼리 모니터링·헬스 체크, `mybatis-spring`과의 비교.

## 1. MyBatis 핵심 개념과 Aspectran의 트랜잭션 원리

### MyBatis 개요
MyBatis는 SQL 쿼리를 자바 코드에서 분리하여 XML 파일이나 어노테이션으로 관리할 수 있게 해주는 **SQL 매퍼(Mapper)** 프레임워크입니다. 복잡한 SQL 쿼리를 자유롭게 제어하면서도 JDBC 코드의 반복을 획기적으로 줄여줍니다.

### SqlSessionFactory와 SqlSession의 역할
*   **`SqlSessionFactory`**: 이름 그대로 `SqlSession` 객체를 생성하는 공장 역할을 합니다. 데이터베이스 연결 정보(`DataSource`)와 MyBatis 설정 정보를 바탕으로 애플리케이션 실행 시 단 한 번 생성됩니다.
*   **`SqlSession`**: 데이터베이스에 SQL 명령을 실행하기 위한 단일 연결 세션입니다. 트랜잭션의 단위가 되며, 작업이 완료되면 반드시 닫아야(`close()`) 커넥션 누수를 방지할 수 있습니다.

**Aspectran의 역할**: Aspectran은 `SqlSessionFactory`를 통해 `SqlSession`을 언제 열고 닫아야 하는지, 그리고 `commit`과 `rollback`을 어느 시점에 수행해야 하는지를 AOP를 통해 자동화합니다.

### 한눈에 보는 동작 흐름 (`SqlSessionAgent`와 `SqlSessionAdvice`)
Spring에서 `@Transactional`과 `SqlSessionTemplate`을 쓰는 구조에 익숙하다면, Aspectran에서는 **`SqlSessionAgent`가 프록시 진입점**, **`SqlSessionAdvice`가 실제 트랜잭션 관리자** 역할을 맡는다고 이해하면 쉽습니다.

```mermaid
flowchart LR
    A["웹 요청 / Translet (Activity)"] --> B["Service"]
    B --> C["DAO / Mapper"]
    C --> D["SqlSessionAgent (@Advisable 프록시)"]
    D -->|AOP 가로채기| E["SqlSessionAdvice (세션 열기·커밋·롤백·닫기)"]
    E -->|필요 시점에 생성| F["SqlSessionFactory / DataSource"]
```

1.  개발자가 DAO나 Mapper 메서드를 호출하면 내부적으로 빈(Bean)으로 등록된 **`SqlSessionAgent`**(예: `DefaultSqlSessionAgent`)의 메서드가 호출됩니다.
2.  `SqlSessionAgent`의 SQL 실행 메서드에는 `@Advisable`이 붙어 있으므로 Aspectran AOP 프록시가 이를 가로채 **`SqlSessionAdvice`**를 실행합니다.
3.  `SqlSessionAdvice`는 현재 요청 처리 단위(`Activity`) 안에서 `SqlSession`을 하나만 열어 재사용하고, 요청이 정상 종료되면 커밋, 예외가 발생하면 롤백한 뒤 안전하게 세션을 닫습니다.

### 트랜잭션 작동 원리 및 Activity 경계
Aspectran의 MyBatis 트랜잭션은 **`Activity`**라고 불리는 요청 처리 단위(`CoreActivity`, `InstantActivity` 등)의 생명주기에 통합되어 작동하며, AOP 프록시가 `@Advisable` 메서드 호출을 가로채어 다음과 같은 과정을 수행합니다:
1.  **초기화 단계(Before)**: `SqlSessionAdvice`가 호출되어 현재 `Activity` 컨텍스트에 트랜잭션 환경을 설정합니다. 이때 실제 데이터베이스 연결을 즉시 맺지 않고, 실제 쿼리 실행 시점까지 미루는 **지연 오픈(Lazy Opening)** 전략을 기본적으로 취합니다. (DB 조회 없이 끝나는 요청이라면 커넥션을 낭비하지 않습니다.)
2.  **비즈니스 로직 실행(Logic)**: 매퍼(Mapper)나 `SqlSession`을 통해 첫 번째 SQL 작업이 요청되는 시점에 `SqlSession`이 활성화되고 물리적인 트랜잭션이 시작됩니다.
3.  **성공적인 완료(After)**: 로직이 성공하고 실행 결과에 예외가 없으면 트랜잭션을 `commit()`하여 데이터 변경 사항을 확정합니다.
4.  **예외 처리(Exception)**: 실행 중 예외가 발생하면 즉시 `rollback()`을 수행하여 데이터의 일관성을 유지합니다.
5.  **리소스 반환(Finally)**: 작업의 성공 여부와 관계없이 사용된 `SqlSession`을 안전하게 닫고 리소스를 반환합니다.

*   **조인포인트 타겟 유형 (`JoinpointTargetType`) 및 Activity AOP의 한계**: `SqlSessionAdviceRegister` 및 `@Joinpoint`의 기본 타겟은 `JoinpointTargetType.ACTIVITY`입니다. 따라서 한 `Activity`(웹 요청 또는 `InstantActivity`) 내에서 여러 매퍼/DAO 메서드를 연달아 호출해도 동일한 `SqlSession`과 트랜잭션을 공유하며, `Activity`가 종료될 때 일괄 커밋·롤백 및 세션 종료가 이루어집니다. 반대로 `JoinpointTargetType.METHOD`로 지정하면 개별 `@Advisable` 메서드 실행 단위로 트랜잭션 경계가 나뉩니다. 다만 `Activity` 단위 AOP는 요청 처리가 끝나는 시점에 예외가 밖으로 전파되지 않으면(`@After`) 커밋을 시도하므로, **컨트롤러가 서비스 예외를 `try-catch`로 잡아 에러 화면을 포워드·렌더링하는 흐름에서는 서비스 계층에 `@Transactional`이나 `SqlSessionTransactionTemplate`을 적용해 경계를 분리**하는 것이 안전합니다.
*   **비동기/프록시 컨텍스트 제약**: `DefaultSqlSessionAgent`와 `RoutingSqlSessionAgent`는 `Activity.Mode.PROXY`(비트랜잭션 프록시 액티비티) 상태에서의 직접 호출을 허용하지 않으며(`IllegalStateException` 발생), 백그라운드 스레드나 초기화 훅에서 MyBatis를 사용하려면 `@Transactional`, `SqlSessionTransactionTemplate`, 또는 `InstantActivity`로 경계를 열어 실행해야 합니다.

### 지능적 세션 재사용 및 @Hint 개요
*   **일관성 우선**: 현재 요청(`Activity`) 내에서 이미 쓰기 세션이 열려 있다면, 이후의 읽기 작업(`select*`)도 데이터 일관성을 위해 기존 쓰기 세션을 재사용합니다.
*   **@Hint 쓰기 방지 가드**: 서비스 메서드에 `@Hint(type = "transactional", value = "readOnly: true")`를 선언하면 `AbstractSqlSessionAgent`가 실행 시점에 현재 `Activity`의 힌트를 검사하여 데이터 변경 시도(`insert`, `update`, `delete`)를 감지하고 즉시 `IllegalStateException`을 발생시킵니다. *(참고: `@Hint`는 쓰기 차단 가드 역할을 수행할 뿐 세션을 읽기 전용 DB/Aspect로 직접 라우팅하지는 않으며, 라우팅 자체는 `RoutingSqlSessionAgent`의 메서드 명명 규칙 등에 의해 결정됩니다. 자세한 예제는 5장을 참고하세요.)*

## 2. 5분 빠른 시작: 의존성 및 최소 구성으로 시작하기

단일 데이터베이스 환경에서 가장 빠르게 MyBatis + 트랜잭션을 구성하는 전체 흐름입니다. 별도의 `SqlSessionAdvice`나 `<aspect>` 규칙을 직접 작성할 필요 없이 **의존성 추가 → `DataSource` & `SqlSessionFactoryBean` 등록 → `DefaultSqlSessionAgent` 등록 → Mapper/DAO/Service 작성** 4단계로 바로 동작합니다.

### 의존성 구성 (Dependencies)

#### 핵심 통합 모듈
`aspectran-with-mybatis`는 `mybatis`를 전이 의존성(Transitive Dependency)으로 포함하므로, 특정 버전을 재정의할 필요가 없다면 `mybatis` 의존성을 별도로 선언하지 않아도 됩니다.
```xml
<dependency>
    <groupId>com.aspectran</groupId>
    <artifactId>aspectran-with-mybatis</artifactId>
    <version>9.10.0</version>
</dependency>
```

#### MyBatis 및 JDBC 라이브러리 (버전 명시 또는 커넥션 풀 추가 시)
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

### 1단계: `DataSource`와 `SqlSessionFactoryBean` 설정
[`SqlSessionFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/SqlSessionFactoryBean.java)으로 `SqlSessionFactory` 빈을 정의합니다. 가장 기본적인 단일 DB 설정 예시는 다음과 같습니다.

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

<!-- 2. MyBatis SqlSessionFactory 정의 -->
<bean id="sqlSessionFactory" class="com.aspectran.mybatis.SqlSessionFactoryBean">
    <property name="dataSource">#{dataSource}</property>
    <property name="environmentId">prod</property>
    <property name="mapperLocations" type="array">
        <value>classpath:com/example/mapper/**/*.xml</value>
    </property>
    <property name="typeAliasesPackage" type="array">
        <value>com.example.domain</value>
    </property>
    <!-- 필요 시 SQL 실행 모니터링 및 슬로우 쿼리 임계치(ms) 활성화 -->
    <property name="queryMonitorEnabled" valueType="boolean">true</property>
    <property name="slowQueryThresholdMillis" valueType="long">500</property>
</bean>
```

#### `SqlSessionFactoryBean` 상세 설정 옵션
`configLocation`(MyBatis XML 설정 파일 경로)이나 `environment`(ID, `JdbcTransactionFactory`, `DataSource`)뿐만 아니라 엔터프라이즈 환경에 필요한 부트스트랩 프로퍼티를 XML/Java에서 일괄 선언할 수 있습니다.
*   **기본 연결 설정**: `dataSource`, `transactionFactory`(미지정 시 `JdbcTransactionFactory` 자동 사용), `environmentId`, `databaseIdProvider`, `variables`(또는 `configurationProperties`)
*   **매퍼·리소스 자동 탐지**: `mapperLocations`(Ant/와일드카드 패턴 `classpath:mapper/**/*.xml` 등 지원), `mapperPackages`(패키지 내 매퍼 인터페이스 자동 등록), `mapperAnnotation`(미지정 시 `mapperPackages` 내 모든 인터페이스 등록)
*   **별칭·핸들러·플러그인**: `typeAliasesPackage`, `typeAliasesSuperType`, `typeHandlersPackage`, `typeHandlers`, `plugins`
*   **엔터프라이즈 자동 연동**: `autoConfigureAuditing`(기본값 `true`, 빈 레지스트리에서 `AuditingHandler`/`AuditorAware`/`DateTimeProvider` 자동 감지 후 `AuditingInterceptor` 등록), `queryMonitorEnabled` 및 `slowQueryThresholdMillis`(`MyBatisQueryMonitorInterceptor` 자동 등록)
*   **프로그래밍 방식 커스터마이징 훅**: 서브클래스에서 `configure(Configuration)`를 오버라이드해 최종 `SqlSessionFactory` 빌드 직전 세부 설정 가능

> 💡 **참고**\
> 기존의 `configLocation`과 `environment` 직접 주입 방식도 그대로 호환되며, `configLocation`과 `mapperLocations`·`dataSource`를 함께 지정하면 XML 설정을 읽은 뒤 추가 매퍼와 환경 정보를 병합합니다.

### 2단계: 단일 DB용 `DefaultSqlSessionAgent` 등록
이제 트랜잭션을 자동으로 관리할 `DefaultSqlSessionAgent` 빈을 Java 클래스 또는 XML 중 선호하는 방식으로 하나 등록합니다. 생성자에 트랜잭션 Aspect ID(예: `singleTxAspect`)를 전달하면, 해당 ID의 Aspect가 별도로 정의되어 있지 않더라도 초기화 시 내부적으로 **자동 등록**됩니다.

**방법 A: Java 클래스로 정의 (권장)**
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
        // 컨텍스트에 SqlSessionFactory가 1개뿐이면 생략 가능 (다중 DB 환경에서는 필수 지정)
        setSqlSessionFactoryBeanId("sqlSessionFactory");
        // 필요 시 기본 트랜잭션 격리 수준 지정
        setIsolationLevel(TransactionIsolationLevel.READ_COMMITTED);
    }

}
```
> 💡 컨텍스트에 `SqlSessionFactory` 빈이 하나만 있고 기본 격리 수준을 그대로 쓴다면 생성자에서 `super("singleTxAspect");` 한 줄만 호출해도 충분합니다.

**방법 B: XML로 정의**
```xml
<bean id="singleSqlSession" class="com.aspectran.mybatis.DefaultSqlSessionAgent">
    <argument>singleTxAspect</argument>
    <property name="targetBeanId">singleSqlSession</property>
    <property name="sqlSessionFactoryBeanId">sqlSessionFactory</property>
    <property name="isolationLevelAsString">READ_COMMITTED</property>
</bean>
```

### 3단계: Mapper, DAO, Service 연결해 바로 실행하기
이제 매퍼 인터페이스와 `SqlMapperAccess`를 상속한 DAO(또는 `MapperScanner`/`MapperFactoryBean`), 그리고 이를 호출하는 Service를 작성합니다.

```java
// 1. MyBatis 매퍼 인터페이스 (동일 패키지의 XML 또는 @Select/@Insert 등과 매핑)
package com.example.mapper;

import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface MemberMapper {
    Member selectMember(Long id);
    int insertMember(Member member);
}
```
```java
// 2. DAO 구현 (단일 SqlSession 주입 시 별도의 SqlMapperProvider 빈 불필요)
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
// 3. Service / Translet에서 호출: 별도 트랜잭션 코드 없이 Activity 단위로 자동 커밋/롤백
@Component
public class MemberService {

    private final MemberMapper memberDao;

    @Autowired
    public MemberService(SimpleMemberDao memberDao) {
        this.memberDao = memberDao;
    }

    public Member registerAndFetch(Member newMember) {
        memberDao.insertMember(newMember); // 첫 SQL 실행 시 지연 오픈(Lazy Opening)으로 세션 시작
        return memberDao.selectMember(newMember.getId()); // 동일 트랜잭션/세션 공유 후 Activity 종료 시 자동 커밋
    }
}
```

> 💡 **여기까지가 기본 구성의 전부입니다!**\
> 웹 요청(Translet)이나 `InstantActivity`가 `MemberService.registerAndFetch()`를 호출하면, `singleSqlSession`의 `SqlSessionAdvice`가 자동으로 트랜잭션을 열고 정상 종료 시 `commit()`, 예외 발생 시 `rollback()` 후 세션을 닫습니다.

## 3. DAO 및 Mapper 구현 상세

Aspectran은 매퍼 인터페이스를 간결하게 호출할 수 있도록 `SqlMapperAccess` 추상 클래스와, DAO 보일러플레이트 없이 매퍼 프록시를 바로 등록할 수 있는 `MapperFactoryBean` 및 `MapperScanner`를 제공합니다.

### 매퍼 인터페이스 정의와 두 `@Mapper` 애노테이션의 차이
```java
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface MemberMapper {
    Member selectMember(Long id);
    int insertMember(Member member);
}
```
Aspectran MyBatis 통합에서는 패키지 경로가 다른 두 가지 `@Mapper` 애노테이션이 쓰일 수 있으므로 상황에 맞게 구분해 사용하면 됩니다:
*   **`org.apache.ibatis.annotations.Mapper`** (MyBatis 표준): XML 매퍼(`mapperLocations`)나 `SqlSessionFactoryBean`의 `mapperPackages`(기본 `mapperAnnotation = null`이므로 패키지 내 모든 인터페이스 등록)와 함께 사용합니다. `MapperScanner`에서 이 애노테이션을 스캔 대상으로 쓰려면 `annotationClass` 프로퍼티를 `org.apache.ibatis.annotations.Mapper`로 지정하면 됩니다.
*   **`com.aspectran.mybatis.mapper.Mapper`** (Aspectran 마커 애노테이션): `MapperScanner`의 기본 필터 애노테이션(`annotationClass` 기본값)입니다. 인터페이스뿐 아니라 메서드/필드/파라미터에도 적용할 수 있으며, `SqlSessionFactoryBean`의 `mapperAnnotation` 필터로도 사용할 수 있습니다.

### DAO 구현 (`SqlMapperAccess` 활용)
`SqlMapperAccess`를 상속받으면 `mapper()`, `batchMapper()`, `reuseMapper()`(및 직접 `SqlSession`에 접근하는 `session()`, `batchSession()`, `reuseSession()`) 메서드를 통해 상황에 맞는 실행 모드를 즉시 호출할 수 있습니다. 제네릭 타입 파라미터(`SqlMapperAccess<MemberMapper>`)로부터 매퍼 타입을 자동 추론하며, 복잡한 상속 구조 등으로 자동 추론이 어려운 경우에는 `super(provider, MemberMapper.class)` 또는 `super(sqlSession, MemberMapper.class)` 생성자를 사용해 매퍼 클래스를 명시적으로 지정할 수 있습니다.

*   **단일 `SqlSession` 직접 주입 (간단한 앱 권장)**: `SqlMapperProvider` 별도 빈 없이 `DefaultSqlSessionAgent`, `RoutingSqlSessionAgent`, `MultiDataSourceSqlSessionAgent` 등 원하는 `SqlSession` 빈을 DAO 생성자에서 `super(sqlSession)`으로 직접 전달할 수 있습니다. (`batchMapper()` / `reuseMapper()` 호출 시에는 `UnsupportedOperationException`이 발생하며, 특정 배치 블록이 필요할 때는 6장의 `SqlSessionTransactionTemplate`으로 `REQUIRES_NEW` + `ExecutorType.BATCH` 전환이 가능합니다.)
*   **다중 `ExecutorType` 주입 (`SqlMapperProvider` 활용)**: 한 DAO 내에서 `SIMPLE`·`BATCH`·`REUSE` 실행 모드를 동시에 전환하려면 `MultiExecutorSqlMapperProvider` 또는 커스텀 `SqlMapperProvider`를 생성자에서 `super(provider)`로 전달합니다. (8장 참고)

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

### 중첩 DAO 패턴 (Nested DAO Pattern)
MyBatis 매퍼마다 별도의 최상위 `MemberDao.java` 파일을 하나씩 만드는 대신, 매퍼 인터페이스 내부에 **`@Component class Dao extends SqlMapperAccess<...>`를 중첩 클래스로 정의**할 수 있습니다. (자바 문법상 인터페이스 내부 클래스는 자동으로 `public static` 중첩 클래스가 됩니다.)

이 패턴을 사용하면 **매퍼 계약(인터페이스)과 실행 구현(DAO)을 한 파일에서 응집력 있게 관리**할 수 있어 프로젝트 파일 수가 절반으로 줄고 유지보수가 훨씬 간결해집니다. (실제 Aspectran의 [`CategoryMapper`](https://github.com/aspectran/jpetstore/blob/master/src/main/java/app/jpetstore/common/db/mapper/CategoryMapper.java) 등에서도 이 패턴을 표준으로 사용합니다.)

```java
// 1. 매퍼 인터페이스 안에 중첩 Dao 클래스를 함께 선언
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

        // 단일 SqlSession을 쓰면 SqlSession 주입, 다중 ExecutorType을 쓰면 SqlMapperProvider 주입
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
// 2. Service에서는 중첩 클래스 타입(MemberMapper.Dao) 또는 인터페이스(MemberMapper)로 주입받아 호출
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

> 💡 **참고**\
> 서비스에서 `MemberMapper.Dao` 대신 `MemberMapper` 타입으로 직접 주입받아도 동일하게 동작하지만, 여러 매퍼 DAO가 나열된 생성자에서 **`MemberMapper.Dao`처럼 타입명을 명시하면 "MyBatis 프록시가 아니라 Aspectran DAO 빈이 주입된다"는 의도가 코드에 분명하게 드러납니다.**

### `MapperScanner`와 `MapperFactoryBean`을 통한 선언적 매퍼 프록시 등록
`SqlMapperAccess`를 상속한 DAO를 일일이 작성하지 않고, 매퍼 인터페이스 자체를 빈으로 노출하거나 패키지 단위로 일괄 스캔해 중앙 레지스트리로 사용할 수 있습니다.
*   **[`MapperFactoryBean`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/mapper/MapperFactoryBean.java)**: 지정된 단일 매퍼 인터페이스에 대해 Aspectran `SqlSessionProvider`와 연동되는 스레드 세이프한 동적 프록시를 생성해 빈으로 제공합니다 (`sqlSessionProvider` 주입). 서비스에서는 일반 빈처럼 `@Autowired private MemberMapper memberMapper;` 형태로 바로 주입받아 호출할 수 있습니다.
*   **[`MapperScanner`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/mapper/MapperScanner.java)**: 지정된 `basePackages` 아래의 매퍼 인터페이스를 스캔(`@com.aspectran.mybatis.mapper.Mapper` 또는 `annotationClass`로 지정한 커스텀 애노테이션 필터링, `null`이면 모든 인터페이스 포함)해 MyBatis `Configuration`에 등록하고, AOP 어드바이스가 연동된 매퍼 프록시를 내부 맵에 캐싱합니다 (`sqlSessionProvider` 또는 `sqlSessionProviderBeanId` 지정 가능). 서비스나 컴포넌트에서는 `MapperScanner` 빈을 주입받아 `mapperScanner.getMapper(MemberMapper.class)` 형태로 즉시 매퍼를 꺼내 사용할 수 있습니다.

```xml
<!-- 패키지 단위 일괄 스캔 레지스트리 -->
<bean id="mapperScanner" class="com.aspectran.mybatis.mapper.MapperScanner">
    <property name="sqlSessionProviderBeanId">singleSqlSession</property>
    <property name="basePackages" type="array">
        <value>com.example.mapper</value>
    </property>
    <!-- MyBatis 표준 @Mapper를 사용한다면 아래와 같이 지정 (생략 시 com.aspectran.mybatis.mapper.Mapper 사용) -->
    <!-- <property name="annotationClass">org.apache.ibatis.annotations.Mapper</property> -->
</bean>

<!-- 개별 매퍼 인터페이스를 빈으로 직접 등록할 때 -->
<bean id="memberMapper" class="com.aspectran.mybatis.mapper.MapperFactoryBean">
    <argument>com.example.mapper.MemberMapper</argument>
    <property name="sqlSessionProvider">#{singleSqlSession}</property>
</bean>
```

## 4. 자동 등록 vs 명시적 Aspect 정의 (`SqlSessionAdvice`)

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

> 💡 **커스텀 Aspect와 `@Transactional` / `SqlSessionTransactionTemplate` 호환성**\
> 개발자가 XML이나 `@Aspect` 클래스로 독자적인 Aspect를 정의하여 `AspectRuleRegistry`에 이미 동일한 `txAspectId`가 존재하더라도, `AbstractSqlSessionProvider` 초기화 시 `SqlSessionAdviceRegister.registerTransactionSupport()`가 호출되어 `TransactionContext` 어드바이스 팩토리와 `MyBatisTransactionalInterceptor`가 자동으로 등록됩니다. 또한 Activity 단위 커스텀 Aspect가 생성한 `SqlSessionAdvice` 역시 조회 시점에 `TransactionContext.trackAdviceIfAbsent(...)`로 자동 추적되므로, 커스텀 Aspect 환경에서도 `@Transactional`, `SqlSessionTransactionTemplate`, `setRollbackOnly()`를 문제없이 함께 사용할 수 있습니다.

### 세션 오픈 전략 및 주요 옵션
명시적 Aspect 정의 시, 세션 오픈 전략을 상황에 맞게 선택할 수 있는 유연성을 제공합니다. **주의할 점은 지연 로딩을 사용하더라도 트랜잭션 컨텍스트(`Activity`의 `AdviceBean` 등록)를 활성화하기 위해 `@Before` 메서드는 반드시 정의되어야 합니다.**

*   **지연 오픈 (Lazy Opening - 권장)**: `@Before` 메서드에서 `super.open()` 호출을 생략합니다. 트랜잭션 컨텍스트만 활성화하고 실제 DB 연결은 첫 SQL 실행 시점(`getSqlSession()`)까지 미룹니다.
*   **즉시 오픈 (Eager Opening)**: `@Before` 메서드에서 **반드시 `super.open()`을 호출**합니다. 비즈니스 로직 실행 전에 DB 연결 상태를 즉시 확인(Fail-Fast)해야 할 때 유용합니다.
*   **`SqlSessionAdvice` / `AbstractSqlSessionProvider` 주요 제어 옵션**:
    *   `isolationLevel` / `isolationLevelAsString`: `NONE`, `READ_UNCOMMITTED`, `READ_COMMITTED`, `REPEATABLE_READ`, `SERIALIZABLE` 지정
    *   `autoCommit`: 각 SQL 문 실행 후 자동 커밋 여부 (`readOnly = true`일 때는 항상 `false`로 동작)
    *   `readOnly` 및 `readOnlyRollbackOnClose`: JDBC `Connection.setReadOnly(true)` 적용 및 읽기 전용 세션 종료 시 강제 롤백(`rollback(true)`) 수행 후 커넥션 풀 반환 전 `setReadOnly(false)` 복원
    *   `rollbackOnly` 및 `timeoutSeconds`: `SqlSessionAdvice.setRollbackOnly()`로 트랜잭션을 강제 롤백 전용으로 마킹하거나 `timeoutSeconds`로 MyBatis 문장 타임아웃(`Statement.setQueryTimeout`) 및 트랜잭션 경과 제한을 적용
    *   `commit(boolean force)` / `rollback(boolean force)`: 변경 쿼리 감지 여부와 무관하게 강제 커밋·롤백 수행
    *   `close(boolean arbitrarily)`: 사용자 코드가 `SqlSession.close()`를 조기 호출하면 동일 컨텍스트 내 지연 재오픈을 방지해 `IllegalStateException`을 발생시킴 (내부 종료 단계에서 `SqlSession.close()`가 실패하더라도 `sqlSession` 및 `opened` 상태는 `try-finally`로 확실히 정리됨)
    *   `autoParameters` (`AbstractSqlSessionAgent.setAutoParameters(true)`): `selectOne("statement")` 등 파라미터가 없는 호출 시 현재 `ActivityData`를 파라미터로 자동 전달

### SqlSession 클래스 정의 (Java)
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

## 5. `@Transactional` 선언적 트랜잭션과 `@Hint`의 역할 구분

Aspectran에서는 서비스/메서드 단위의 **`@Transactional`**(`com.aspectran.mybatis.tx.Transactional`)과 실행 컨텍스트 힌트를 전달하는 **`@Hint(type = "transactional", ...)`**를 함께 제공합니다. 두 어노테이션은 겉으로 비슷한 옵션을 제공하지만 **트랜잭션 경계를 직접 여는지 여부**에서 근본적인 역할 차이가 있습니다.

### 서비스/메서드 단위 선언적 트랜잭션 (`@Transactional`)
[`@Transactional`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/tx/Transactional.java)은 서비스 클래스나 개별 메서드에 선언하여 **경량 `TransactionScope` 기반의 독립적인 트랜잭션 경계**를 적용합니다. `SqlSessionAdviceRegister`(또는 커스텀 Aspect 환경의 `registerTransactionSupport()`)가 `ActivityContext`에 `MyBatisTransactionalInterceptor`(`BeanMethodInterceptor`)를 자동 등록하므로 별도의 XML Aspect 설정 없이 바로 동작합니다.

*   **컨트롤러 예외 처리와의 격리**: 메서드가 반환될 때 커밋하고 예외를 던지면 즉시 롤백합니다. 따라서 컨트롤러가 서비스 예외를 `try-catch`로 잡아 포워드·뷰 렌더링을 진행하더라도 서비스 내부의 부분 변경이 커밋되지 않습니다.
*   **무(`No-Activity`) 컨텍스트 지원**: 내부적으로 `InstantActivity`를 생성하지 않고 스레드 로컬 `TransactionScope`를 사용하므로, 웹 요청(`Activity`) 밖의 스케줄러·배치·단위 테스트에서도 그대로 동작합니다.
*   **지원 속성**:
    *   `propagation`: `TransactionPropagation` (`REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`)
    *   `readOnly`: 읽기 전용 모드 및 Replica 라우팅 우선 적용 (기본값 `false`)
    *   `timeoutSeconds`: 트랜잭션 제한 시간(초, 기본값 `-1`)
    *   `executorType`: MyBatis `ExecutorType` 오버라이드 (`SIMPLE`, `REUSE`, `BATCH`)
    *   `isolationLevel`: `TransactionIsolationLevel` 오버라이드
    *   `rollbackFor` / `noRollbackFor`: Checked 예외 포함 롤백/커밋 예외 규칙 지정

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
        // 두 번째 INSERT에서 SQLIntegrityConstraintViolationException이 발생하면
        // 컨트롤러가 예외를 try-catch로 잡더라도 insertAccount() 종료 시 즉시 롤백됩니다.
    }

    @Transactional(readOnly = true, timeoutSeconds = 5)
    public Account getAccount(String userId) {
        return accountDao.getAccount(userId);
    }

    @Transactional(propagation = TransactionPropagation.REQUIRES_NEW, executorType = ExecutorType.BATCH)
    public void insertAuditBatch(List<AuditLog> logs) {
        // 외부 트랜잭션과 분리된 신규 BATCH 트랜잭션 경계
        for (AuditLog log : logs) {
            accountDao.insertAuditLog(log);
        }
    }
}
```

> ⚠️ **주의 (같은 빈 내부 자기 호출 — Self-Invocation)**\
> `@Transactional`은 Aspectran의 빈 프록시(`BeanMethodInterceptor`)를 통해 동작하므로, 동일 클래스 내부에서 `this.otherMethod()`처럼 직접 호출하면 프록시를 거치지 않아 `@Transactional`이 적용되지 않습니다. 동일 빈 내부에서 새로운 전파 경계(`REQUIRES_NEW` 등)나 블록 단위 경계가 필요할 때는 6장의 `SqlSessionTransactionTemplate`을 사용하세요.

### `@Hint`를 통한 선언적 제어 (`@Hint(type = "transactional", ...)`)
Aspectran의 힌트 메커니즘을 사용하면 트랜잭션 경계를 새로 열지 않고도 서비스나 DAO 메서드에 실행 의도를 선언하여, 읽기 전용 논리 경계 내에서 의도치 않은 데이터 변경이 발생하지 않도록 차단하거나 멀티 데이터소스 라우팅 키를 지정할 수 있습니다.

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
*   `transactional` 힌트의 `readOnly: true`는 쓰기 연산을 차단할 뿐만 아니라, `RoutingSqlSessionAgent`와 함께 사용할 때 Replica(읽기 전용) Aspect 선택 우선순위를 보장하며 `propagated = false` 옵션으로 직계 호출에만 힌트를 제한할 수 있습니다.
*   `transactional` 힌트의 `target` / `tenant` 속성 또는 `routing` 힌트의 `key` 속성은 `MultiDataSourceSqlSessionAgent`가 런타임 데이터소스를 결정할 때 참조됩니다.

### `@Transactional` vs `@Hint(type = "transactional", ...)` vs `SqlSessionTransactionTemplate` 비교

| 구분 | `@Transactional` | `@Hint(type = "transactional", ...)` | `SqlSessionTransactionTemplate` |
| :--- | :--- | :--- | :--- |
| **트랜잭션 경계 생성** | **예** (메서드 단위 경량 `TransactionScope`) | **아니오** (기존 Activity 또는 외부 경계에 힌트만 전달) | **예** (코드 블록 단위 경량 `TransactionScope`) |
| **컨트롤러 `try-catch` 격리** | **안전** (메서드 종료 시 즉시 커밋/롤백) | 외부 Activity AOP 사용 시 컨트롤러가 예외를 잡으면 커밋될 수 있음 | **안전** (블록 종료 시 즉시 커밋/롤백) |
| **`Activity` 없이 단독 호출** | 가능 (`TransactionScope` 자체 동작) | 불가 (`Activity` 힌트 스택 필요) | 가능 (`TransactionScope` 자체 동작) |
| **주요 강점 / 용도** | **일반 Service 계층의 표준 트랜잭션 선언** (`propagation`, `readOnly`, `rollbackFor`, `executorType`, `isolationLevel`) | 경계를 새로 열지 않는 읽기 전용 가드, `propagated = false` 프레임 격리, `target`/`tenant` 라우팅 힌트, 커스텀 Aspect 연동 | 외부 I/O 구간 분리, 동일 클래스 내부 `REQUIRES_NEW` / `BATCH` 전환 등 **세밀한 블록 제어** |

> 💡 **권장 가이드**\
> 일반적인 비즈니스 서비스 메서드의 트랜잭션(`readOnly`, `timeoutSeconds`, 전파, 롤백 규칙)에는 **`@Transactional`을 표준으로 사용**하고, **`@Hint(type = "transactional", ...)`은 트랜잭션 경계를 새로 열지 않고 라우팅 타깃(`target`/`tenant`)이나 읽기 전용 가드만 부여해야 할 때(또는 커스텀 Activity Aspect와 연동할 때)** 사용하세요.

## 6. 프로그래밍 방식 트랜잭션 관리 (`SqlSessionTransactionTemplate`)

Aspectran의 기본 Activity AOP 트랜잭션은 요청(`Activity`) 전체를 하나의 트랜잭션 경계로 관리합니다. 반면 **외부 HTTP/API 호출 전후로 DB 트랜잭션을 짧게 끊어야 하거나**, **하나의 요청 안에서 본 트랜잭션의 롤백 여부와 무관하게 감사 로그를 반드시 커밋해야 하는 경우**, 또는 **메서드 내부 특정 코드 블록 단위의 전파(Propagation) 제어가 필요한 경우**에는 [`SqlSessionTransactionTemplate`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/tx/SqlSessionTransactionTemplate.java)을 사용합니다.

### 주요 구성 요소 (`com.aspectran.mybatis.tx`)
*   **`SqlSessionTransactionTemplate`**: `InstantActivitySupport`를 상속하지만, 매번 무거운 `InstantActivity`를 새로 생성하지 않고 **`TransactionContext`의 경량 스레드 로컬 `TransactionScope` 스택**을 사용해 트랜잭션 경계를 관리합니다. 선택적으로 `MyBatisExceptionTranslator`를 연결해 커밋 시점 예외까지 일관되게 변환할 수 있습니다.
*   **`TransactionDefinition`**: 불변(Immutable) 설정 객체로 `TransactionDefinition.defaults()`, `readOnly()`, `requiresNew()` 또는 `builder()`로 생성합니다.
    *   `propagation`: `TransactionPropagation` (`REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`)
    *   `readOnly`: `true`일 경우 현재 `TransactionScope`(및 활성 `Activity`가 있다면 읽기 전용 힌트 스택)에 읽기 전용을 적용하여 쓰기 차단 및 Replica 라우팅 적용
    *   `timeoutSeconds`: 트랜잭션 타임아웃(초)
    *   `executorType` / `isolationLevel`: 해당 트랜잭션 블록에 한해 MyBatis `ExecutorType`이나 `TransactionIsolationLevel`을 선택적으로 오버라이드
    *   `rollbackFor` / `noRollbackFor`: Checked 예외 포함 커스텀 롤백/커밋 규칙 지정
*   **`TransactionStatus`**: 콜백 내부에 전달되어 `isNewTransaction()`, `isReadOnly()`, `setRollbackOnly()`, `isRollbackOnly()`, `flush()`를 제공합니다. `setRollbackOnly()` 호출 시 중첩 `REQUIRED` 내부 블록이라 하더라도 외부 트랜잭션까지 롤백 전파(`TransactionContext`)를 마킹할 수 있습니다.

### 간편한 `rollbackOnly` 제어 API
비즈니스 로직상 예외를 던지지 않고 트랜잭션을 롤백 전용으로 마킹해야 할 때는 실행 방식(`@Transactional`, `SqlSessionTransactionTemplate`, Activity AOP)과 무관하게 아래 편의 API를 일관되게 사용할 수 있습니다.
*   **`TransactionStatus.setRollbackOnly()`**: `SqlSessionTransactionTemplate` 콜백 내부에서 사용합니다.
*   **`SqlSessionTransactionTemplate.setRollbackOnly()` / `isRollbackOnly()`**: 주입받은 템플릿 인스턴스를 통해 현재 활성 `TransactionScope` 또는 `Activity` 트랜잭션을 마킹합니다.
*   **`SqlSessionProvider.setRollbackOnly()` / `isRollbackOnly()`**: 서비스나 DAO에 주입된 `DefaultSqlSessionAgent`·`RoutingSqlSessionAgent` 등 `SqlSessionProvider` 빈에서 직접 호출할 수 있습니다. (`AbstractSqlSessionAgent`는 활성 `TransactionScope`가 있으면 스코프를, 없으면 현재 `SqlSessionAdvice`를 마킹합니다.)
*   **`TransactionContext.setRollbackOnly()` / `setRollbackOnly(ActivityContext)` / `isRollbackOnly()`**: `@Transactional` 메서드나 유틸리티 코드 안에서 별도 파라미터 전달 없이 현재 스레드의 트랜잭션을 즉시 롤백 전용으로 표시합니다.

```java
@Transactional
public void processOrderSafely(Order order) {
    orderDao.insertOrder(order);
    if (!inventoryClient.reserve(order)) {
        // 예외를 던지지 않고도 반환 시 커밋 대신 롤백 수행
        TransactionContext.setRollbackOnly();
    }
}
```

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

    public Long placeOrder(Order order) {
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

        return txTemplate.execute(orderTxDef, status -> {
            orderMapper.insertOrder(order);
            return order.getId();
        });
    }
}
```

### `REQUIRED` vs `REQUIRES_NEW` 실무 주의사항 및 `BATCH`/`REUSE` 전환 패턴

실무에서 `SqlSessionTransactionTemplate`을 사용할 때 `REQUIRED`와 `REQUIRES_NEW`의 차이를 정확히 이해하지 못하면 **롤백 전파 범위**나 **`ExecutorType` 전환**, **커넥션 풀 고갈** 문제로 이어지기 쉽습니다.

*   **`REQUIRED` (기본값) — 기존 트랜잭션 합류와 세션 속성 제약**:
    *   현재 스레드 `TransactionScope`나 `Activity`에 아직 활성 트랜잭션이 없다면 새 경량 `TransactionScope`를 열어 트랜잭션을 시작합니다.
    *   반면 **외부에 이미 활성 `TransactionScope`나 `SqlSessionAdvice`(예: 바깥 `@Transactional`, `REQUIRED` 블록, 또는 웹 요청 `Activity` AOP)가 열려 있는 상태**라면 새 세션을 만들지 않고 기존 트랜잭션에 합류합니다. 이때 내부 `REQUIRED` 블록에서 `status.setRollbackOnly()`를 호출하거나 예외를 던지면 외부 트랜잭션까지 함께 롤백(`TransactionContext.markRollbackOnly`)됩니다.
    *   **중요 (`ExecutorType`/`IsolationLevel` 전환 불가)**: 이미 `SIMPLE` 모드로 열린 `SqlSession`에 합류하는 경우에는 내부 `REQUIRED` 블록에 `executorType(ExecutorType.BATCH)`나 `isolationLevel(...)`을 지정해도 이미 열린 MyBatis `Executor`/JDBC `Connection`의 실행 모드를 중간에 변경할 수 없습니다.
*   **`REQUIRES_NEW` — 완전 분리된 신규 세션 경계 (감사 로그 및 실행기 전환)**:
    *   현재 스레드의 `TransactionScope`나 `Activity` 트랜잭션 존재 여부와 무관하게 **항상 독립된 새 `TransactionScope`와 새 `SqlSessionAdvice`(별도 DB 커넥션)** 를 생성하여 독립적으로 커밋·롤백합니다. (`InstantActivity`를 새로 띄우지 않고 스레드 로컬 `TransactionScope` 스택에 push/pop 하므로 경량으로 동작합니다.)
    *   따라서 **외부 트랜잭션이 실패해도 반드시 남아야 하는 감사 로그·이력 기록**이나, **이미 `SIMPLE` 세션이 열린 요청 내부에서 특정 대량 작업만 `ExecutorType.BATCH`(또는 특수한 `REUSE`)·별도 격리 수준으로 실행해야 할 때**는 반드시 `REQUIRES_NEW`로 경계를 분리해야 합니다.
    *   **실무 주의사항 (커넥션 풀 및 읽기 격리)**: `REQUIRES_NEW` 실행 중에는 외부 `Activity`/스코프가 점유한 커넥션 외에 **추가 DB 커넥션을 동시에 하나 더 점유**합니다. 커넥션 풀의 `maximumPoolSize`가 작고 동시 요청이 많으면 커넥션 풀 데드락(Connection Starvation)이 발생할 수 있으므로, 외부 트랜잭션을 시작하기 전에 호출하거나 풀 크기를 여유 있게 산정해야 합니다. 또한 외부 트랜잭션에서 아직 커밋하지 않은 변경 데이터는 `REQUIRES_NEW` 내부에서 조회되지 않습니다.

```java
// 대부분의 앱은 단일 SimpleSqlSession(DefaultSqlSessionAgent)만 기본으로 두고,
// 기존 요청(SIMPLE 트랜잭션) 내부에서 배치가 필요할 때만 REQUIRES_NEW + BATCH로 전환할 수 있습니다.
TransactionDefinition batchDef = TransactionDefinition.builder()
        .propagation(TransactionPropagation.REQUIRES_NEW)
        .executorType(ExecutorType.BATCH)
        .timeoutSeconds(30)
        .build();

MyBatisBatchExecutor batchExecutor = new MyBatisBatchExecutor(500);
txTemplate.executeWithoutResult(batchDef, status -> {
    // 이 블록 내부에서는 새로 열린 TransactionScope의 BATCH SqlSessionAdvice가 우선 적용되므로
    // 기본 simpleSqlSession과 memberMapper를 그대로 호출해도 BATCH 모드로 실행됩니다.
    batchExecutor.executeBatch(simpleSqlSession, items, (session, item) ->
            memberMapper.insertMember(item)
    );
});
```

> 💡 **팁**\
> `SimpleSqlSession` 하나만 기본으로 두고 위와 같이 필요한 블록에서만 `REQUIRES_NEW` + `ExecutorType.BATCH`(대량 청크 시 `MyBatisBatchExecutor` 병행) 또는 `ExecutorType.REUSE`로 전환하면, 별도의 `BatchSqlSession`·`ReuseSqlSession` 빈을 상시 유지할 필요 없이 애플리케이션 구성을 단순화할 수 있습니다.

## 7. 다중 `SqlSessionFactory` 및 엔터프라이즈 라우팅

### 다중 `SqlSessionFactory` 환경 구성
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

### 다이나믹 라우팅 (Read-Write Splitting 및 Replica Pooling)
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
    *   `replicaSqlSessionFactoryBeanId`: 단일 물리 Read Replica `SqlSessionFactory` 빈 ID를 지정합니다.
    *   `replicaSqlSessionFactoryBeanIds`: 복수의 Replica `SqlSessionFactory` 빈 ID 배열을 지정하면 요청(`Activity`)마다 **라운드 로빈(Round-Robin)** 으로 부하를 분산합니다.
    *   `fallbackToPrimaryOnReplicaUnavailable`(기본값 `true`): 선택된 Replica의 `DataSource`가 종료(`isClosed()`)되었거나 조회에 실패하면 풀 내 다음 정상 Replica로 자동 장애 조치(Failover)하며, 모든 Replica가 비가용 상태일 경우 Primary `SqlSessionFactory`로 안전하게 폴백합니다.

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

### N개 멀티 데이터소스 및 멀티 테넌시 라우팅 (`MultiDataSourceSqlSessionAgent`)
단일 Primary-Replica 구조를 넘어 테넌트별 데이터베이스 분리(Database-per-Tenant), 수평 샤딩(Sharding), 업무 도메인별 다중 DB 라우팅이 필요한 엔터프라이즈 환경에서는 [`MultiDataSourceSqlSessionAgent`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/MultiDataSourceSqlSessionAgent.java)를 사용합니다.

#### 라우팅 키 해석 우선순위
기본 전략(`AbstractSqlSessionProvider::resolveDefaultRoutingKey`)은 다음 순서로 현재 `Activity`의 라우팅 키를 결정하며, `setRoutingKeyResolver(RoutingKeyResolver)`로 HTTP 헤더·세션·파라미터 기반의 커스텀 전략을 교체할 수도 있습니다.
1. `@Hint(type = "transactional", value = "target: <key>")` 또는 `tenant: <key>`
2. `@Hint(type = "routing", value = "key: <key>")`
3. [`TenantContext`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/routing/TenantContext.java)`#getCurrentTenant()` (ThreadLocal 바인딩)

#### XML 설정 및 사용 예시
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

## 8. `ExecutorType`별 트랜잭션 관리

MyBatis는 세 가지 실행 모드(`SIMPLE`, `BATCH`, `REUSE`)를 지원합니다. Aspectran에서는 각 모드별로 별도의 `SqlSessionAgent`를 정의하고, `SqlMapperProvider`를 통해 이를 통합하여 사용할 수 있습니다. *(단, 단순 CRUD 위주의 앱이라면 6장에서 설명한 것처럼 `SimpleSqlSession` 하나만 두고 필요 시에만 `SqlSessionTransactionTemplate`으로 `BATCH`/`REUSE` 전환하는 방식이 더 간결합니다.)*

### `ExecutorType`별 `SqlSessionAgent` 정의
각 실행 모드(`ExecutorType`)의 특성에 맞춰 `SqlSessionAgent`를 상속받은 클래스를 정의합니다.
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

### `SqlMapperProvider` 구현 및 `MultiExecutorSqlMapperProvider`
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

## 9. 데이터 접근 예외 변환 및 MyBatis Auditing

### 벤더 중립적 예외 변환 (`com.aspectran.mybatis.exception`)
MyBatis는 내부적으로 모든 JDBC 오류를 `PersistenceException`이나 저수준 `SQLException`으로 래핑하므로, 비즈니스 서비스가 특정 DB 드라이버나 MyBatis 예외에 직접 결합되기 쉽습니다. `aspectran-with-mybatis`는 이를 일관된 비체크 예외 계층으로 변환합니다.
*   **예외 계층**: [`MyBatisDataAccessException`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/exception/MyBatisDataAccessException.java)을 루트로 하여 `MyBatisDataIntegrityViolationException`(SQLState `23*` 및 제약 위반), `MyBatisOptimisticLockingException`, `MyBatisPessimisticLockingException`(SQLState `40*` / 데드락 등), `MyBatisQueryTimeoutException`, `MyBatisTooManyResultsException`, `MyBatisSystemException` 제공.
*   **[`DefaultMyBatisExceptionTranslator`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/exception/DefaultMyBatisExceptionTranslator.java)**: `SqlSessionTransactionTemplate.setExceptionTranslator(...)`에 주입하면 비즈니스 로직 실행 및 **커밋 시점 예외**까지 자동 변환하며, `DefaultMyBatisExceptionTranslator.INSTANCE.execute(...)`로 단독 호출에도 활용할 수 있습니다.

```java
// 1. 단건 호출 시 벤더 중립적 예외로 감싸기
try {
    DefaultMyBatisExceptionTranslator.INSTANCE.execute(() -> {
        memberMapper.insertMember(member);
        return null;
    });
} catch (MyBatisDataIntegrityViolationException ex) {
    // UNIQUE 제약 조건 위반 등 SQLState 23* 오류를 일관된 타입으로 처리
    throw new DuplicateEmailException("이미 등록된 이메일입니다.", ex);
}

// 2. SqlSessionTransactionTemplate에 전역 설정 (커밋 시점 예외까지 변환)
txTemplate.setExceptionTranslator(DefaultMyBatisExceptionTranslator.INSTANCE);
```

### MyBatis Auditing (`com.aspectran.mybatis.auditing`)
테이블마다 공통으로 들어가는 **생성일시(`created_at`)·생성자(`created_by`)·수정일시(`updated_at`)·수정자(`updated_by`)** 컬럼을 서비스 코드에서 매번 `set...()` 하지 않아도, `INSERT`·`UPDATE` SQL 실행 직전에 [`AuditingInterceptor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/auditing/AuditingInterceptor.java)가 파라미터 객체의 감사 필드를 자동으로 채워 줍니다.

*   **애노테이션**: `@CreatedDate`, `@LastModifiedDate`, `@CreatedBy`, `@LastModifiedBy` (`Instant`, `LocalDateTime`, `LocalDate`, `LocalTime`, `OffsetDateTime`, `ZonedDateTime`, `java.util.Date`, `java.sql.Timestamp`, `java.sql.Date`, `Long` 등 다양한 시간/타입 지원). 상위 클래스(예: `BaseAuditEntity`)에 선언된 필드까지 자동으로 탐색합니다.
*   **지원 파라미터 형식**: 단일 POJO뿐만 아니라 `Collection`, 배열, 그리고 MyBatis `@Param` 파라미터 맵(내부 별칭 키 `param1` 등과 동일 객체 인스턴스 중복 제거 처리 포함) 모두 지원.
*   **자동 구성**: `AuditorAware<?>` 또는 `DateTimeProvider`(또는 `AuditingHandler`)를 빈으로 등록해 두면 `SqlSessionFactoryBean`(`autoConfigureAuditing = true`)이 초기화 시 자동으로 `AuditingInterceptor`를 MyBatis `Configuration`에 추가합니다. *(만약 작성자 정보 없이 날짜만 자동으로 채우고 싶을 때도 `DateTimeProvider` 빈이나 `AuditingHandler` 빈 중 하나를 등록해 두어야 자동 감지되어 활성화됩니다.)*

#### 단계별 사용 예시

**1) 도메인 객체와 현재 사용자 제공자(`AuditorAware`) 정의**
```java
// 1. 감사 대상 도메인 객체 (리플렉션으로 필드를 직접 채우므로 setter가 없어도 동작)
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

// 2. 현재 사용자 제공 빈 등록 (등록만 하면 SqlSessionFactoryBean이 자동 감지)
@Component
@Bean("auditorAware")
public class CurrentUserAuditorAware implements AuditorAware<String> {
    @Override
    public Optional<String> getCurrentAuditor() {
        return Optional.ofNullable(UserContext.getCurrentUsername());
    }
}
```

**2) MyBatis Mapper XML에 감사 컬럼 바인딩 추가 (중요)**\
JPA와 달리 MyBatis는 SQL을 개발자가 직접 작성하므로, `INSERT`·`UPDATE` SQL 문 안에 감사 필드(`#{createdAt}`, `#{updatedAt}`, `#{createdBy}`, `#{updatedBy}`)를 반드시 바인딩해 두어야 DB에 반영됩니다.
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

**3) 서비스 코드에서 사용**
```java
// 등록 시: INSERT 직전에 createdAt, createdBy, updatedAt, updatedBy가 자동 주입됨
AuditedDocument doc = new AuditedDocument();
doc.setTitle("신규 문서");
documentMapper.insertDocument(doc);

// 수정 시: UPDATE 직전에 updatedAt, updatedBy가 최신 값으로 자동 갱신됨
doc.setTitle("수정된 문서");
documentMapper.updateDocument(doc);
```

*   **실무 참고 (`modifyOnCreation` 및 기존 값 보존)**: `AuditingHandler`의 `modifyOnCreation` 기본값은 `true`이므로 최초 `INSERT` 시 `updatedAt`과 `updatedBy`도 함께 채워집니다. 최초 등록 시 수정일시·수정자를 `null`로 비워 두고 싶다면 `AuditingHandler` 빈을 등록해 `modifyOnCreation = false`로 설정하면 됩니다. 또한 `@CreatedDate`·`@CreatedBy` 필드에 이미 값이 채워져 있는 상태로 `INSERT`를 호출하면 기존 값을 덮어쓰지 않고 보존합니다.

## 10. 엔터프라이즈 데이터 액세스 유틸리티 (페이징 · 정렬 · 배치 · 스트리밍)

실무에서 자주 쓰이지만 매번 직접 구현하기 번거로운 **안전한 동적 정렬·페이징**, **OOM을 방지하는 청크 배치**, **리소스 누수 없는 커서 스트리밍**을 바로 사용할 수 있습니다.

### 페이징 및 SQL 인젝션 방지 정렬 (`com.aspectran.mybatis.pagination`)
`aspectran-with-mybatis`는 개발 목적과 아키텍처에 따라 **두 가지 페이징 방식(`PageQuery` vs `PageRequest`/`Page`/`Slice`)**을 모두 제공하며, 필요에 따라 선택하거나 상호 변환해 사용할 수 있습니다.

*   **웹 화면 중심 올인원 컨텍스트 (`PageQuery`)**:
    *   `PageQuery.of(translet, 10)` 한 줄로 요청(`Translet`)의 `page`(1부터 시작)·`size` 파라미터를 안전하게 파싱(잘못된 문자열 입력 시 기본값 폴백)합니다.
    *   `withParam("name", value)` 체이닝으로 검색 조건을 함께 담아 매퍼 XML(`#{params.name}`, `#{offset}`, `#{size}`/`#{limit}`, `#{orderByClause}`)에 그대로 전달할 수 있습니다.
    *   `withSort(sort, allowedColumns)`로 SQL 인젝션이 차단된 정렬 구문을 붙이고, `pageQuery.fetch(contentFetcher, totalSupplier)`를 호출하면 부분 페이지에서 불필요한 `COUNT(*)` 쿼리를 생략한 뒤 `List<T>`를 반환하면서 `totalElements`·`totalPages`를 자동으로 채워 줍니다. (`toPageable()`, `toPage(content)`, `fetchPage(...)`로 0-based `Page<T>` 변환도 지원)
*   **불변 0-based 도메인 모델 (`Sort`, `Pageable`, `PageRequest`, `Slice`, `Page`)**: `PageRequest.of(page, size, sort)`로 요청을 생성하고, `MyBatisPageSupport.fetchPage(pageable, contentFetcher, totalSupplier)`를 사용하면 첫 페이지 또는 마지막 페이지에서 데이터 개수가 페이지 크기보다 적을 때 **불필요한 `COUNT(*)` 쿼리를 생략**합니다. 더보기(Infinite Scroll) UI에서는 `Slice`와 `sliceLimit`(`pageSize + 1`)으로 카운트 쿼리 없이 다음 페이지 유무를 판별할 수 있습니다.
*   **SQL 인젝션 방지 (`MyBatisSortSupport`)**: MyBatis 동적 SQL에서 `${orderByClause}`를 사용할 때 외부 입력 문자열이 그대로 삽입되면 SQL 인젝션 취약점이 됩니다. `MyBatisSortSupport.toOrderByClause(sort, allowedColumns)` 또는 `columnMappings`는 허용된 컬럼 화이트리스트/매핑 테이블과 식별자 정규식(`^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$`)을 검증한 뒤 안전한 `ORDER BY` 표현식(`ORDER BY` 키워드는 제외한 컬럼·방향 목록)만 생성합니다. 허용되지 않거나 위험한 문자가 포함된 정렬 키가 들어오면 즉시 `IllegalArgumentException`을 발생시킵니다.
*   **`MyBatisPageSupport.applyPaginationParameters(params, pageable, allowedColumns)`**: MyBatis 파라미터 `Map`에 `offset`, `limit`, `sliceLimit`, `pageNumber`, `pageSize`, 검증된 `orderByClause`를 한 번에 바인딩합니다.

#### 두 페이징 방식의 차이 및 선택 기준

| 비교 항목 | `PageQuery` 방식 | `PageRequest` + `Page` / `Slice` 방식 |
| :--- | :--- | :--- |
| **페이지 번호 기준** | **1-based** (`1, 2, ...`, 웹 UI와 직관적으로 일치) | **0-based** (`0, 1, ...`, Spring Data / `with-jpa`와 동일) |
| **객체 성격** | **가변(Mutable) 컨텍스트** (`params` + 결과 메타 함께 보관) | **불변(Immutable) 모델** (요청 `Pageable`과 결과 `Page`/`Slice` 분리) |
| **`Translet` 직접 파싱** | `PageQuery.of(translet, 10)` 기본 내장 | 컨트롤러에서 직접 파싱해 `PageRequest.of(...)` 생성 |
| **검색 조건 전달** | `withParam(...)`으로 `PageQuery` 자체를 매퍼에 직접 전달 | 별도 `Map<String, Object>` 등에 `applyPaginationParameters(...)`로 조합 |
| **서비스 반환 타입** | 주로 `List<T>` (`pageQuery` 객체에 `totalElements`/`totalPages` 갱신) | `Page<T>` 또는 `Slice<T>` (콘텐츠와 메타데이터를 한 객체로 반환) |
| **적합한 사용처** | JSP/Thymeleaf 등 **서버 렌더링 웹 화면**, 빠른 CRUD | **REST API(JSON 응답)**, **무한 스크롤(`Slice`)**, JPA와 일관된 도메인 계층 |

> 💡 **팁**\
> `PageQuery`로 요청을 받더라도 `pageQuery.toPageable()`이나 `pageQuery.fetchPage(...)`를 호출하면 언제든 불변 `Page<T>` 모델로 전환할 수 있으므로 두 방식은 배타적이지 않습니다.

#### 페이징 & 안전 정렬 전체 사용 예시

**1) 웹 요청(`Translet`) + `PageQuery` 방식 (가장 간결한 웹 UI 패턴)**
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
    translet.setAttribute("pageInfo", pageQuery); // 뷰에서는 ${pageInfo.number}(1-based), ${pageInfo.totalPages} 그대로 사용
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
<!-- OrderMapper.xml (PageQuery를 파라미터로 직접 전달받을 때) -->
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

**2) `PageRequest` + `MyBatisPageSupport` 방식 (`Page` / `Slice` 반환)**
```xml
<!-- MyBatis Mapper XML (MemberMapper.xml) -->
<!-- 전체 목록 페이지 조회 (MyBatisPageSupport.applyPaginationParameters가 채워준 파라미터 활용) -->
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

<!-- 더보기(Slice) UI용: pageSize + 1건(sliceLimit)만 조회해 COUNT(*) 쿼리 생략 -->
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
// Service / DAO에서의 Page, Slice, 컬럼 매핑 활용
// API 필드명("createdAt", "memberName")과 실제 SQL 컬럼("m.created_at", "m.name") 매핑
private static final Map<String, String> SORT_COLUMN_MAPPINGS = Map.of(
        "id", "m.id",
        "memberName", "m.name",
        "createdAt", "m.created_at"
);

// 1. Page 조회: 첫/마지막 페이지에 데이터가 pageSize보다 적으면 COUNT(*) 쿼리를 자동 생략
public Page<Member> searchMembers(String keyword, int pageNumber, int pageSize, String sortField) {
    Sort sort = Sort.by(
            Sort.Order.desc(sortField).with(Sort.NullHandling.NULLS_LAST),
            Sort.Order.asc("id")
    );
    Pageable pageable = PageRequest.of(pageNumber, pageSize, sort);

    Map<String, Object> params = new HashMap<>();
    params.put("keyword", keyword);
    // 허용되지 않은 sortField(예: "id; DROP TABLE member")가 들어오면 IllegalArgumentException 발생
    MyBatisPageSupport.applyPaginationParameters(params, pageable, SORT_COLUMN_MAPPINGS);

    return MyBatisPageSupport.fetchPage(
            pageable,
            p -> memberMapper.selectMemberPage(params),
            () -> memberMapper.countMembers(params)
    );
}

// 2. 무한 스크롤(Slice) 조회: COUNT(*) 없이 sliceLimit(pageSize + 1)으로 다음 페이지 유무 판별
public Slice<Member> getMemberFeed(int pageNumber, int pageSize) {
    Pageable pageable = PageRequest.of(pageNumber, pageSize, Sort.by(Sort.Direction.DESC, "created_at"));

    Map<String, Object> params = new HashMap<>();
    // 컬럼명을 그대로 화이트리스트로 허용할 때는 가변 인자 사용 가능
    MyBatisPageSupport.applyPaginationParameters(params, pageable, "id", "name", "created_at");

    List<Member> fetchedRows = memberMapper.selectMemberSlice(params);
    return MyBatisPageSupport.toSlice(fetchedRows, pageable);
}
```

### 청크 단위 배치 및 안전한 커서 스트리밍 (`com.aspectran.mybatis.batch`)
일반적인 웹 요청(수 건~수십 건 CRUD)에서는 기본 매퍼와 `PageQuery`/`Page`만으로 충분합니다. 반면 **엑셀 대량 업로드처럼 수천~수십만 건을 한 번에 저장**하거나 **수만 건을 CSV 파일 등으로 내보내기 위해 조회**할 때는, 메모리에 전체 데이터를 쌓지 않고 일정 단위로 끊어 전송(청크 배치)하거나 소량씩 흘려보내며 소비(커서 스트리밍)해야 합니다.
*   **[`MyBatisBatchExecutor`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/batch/MyBatisBatchExecutor.java)**: 대량 `INSERT`·`UPDATE`·`DELETE` 시 JDBC 배치 버퍼와 1차 세션 캐시가 한없이 커져 OOM이 발생하는 문제를 방지합니다. `batchSize`(기본 `500`) 청크마다 `flushStatements()`를 호출해 누적 영향 행 수를 집계하고 `clearCacheOnFlush = true`일 경우 `clearCache()`로 메모리를 해제합니다. 활성 `SqlSession` 기반 메서드(`insert`, `update`, `delete`, `executeBatch`)와 독립 `SqlSessionFactory` 배치 트랜잭션 실행 메서드를 모두 제공합니다.
*   **[`MyBatisStreamSupport`](https://github.com/aspectran/aspectran/blob/master/with-mybatis/src/main/java/com/aspectran/mybatis/batch/MyBatisStreamSupport.java)**: 일반 `selectList()`는 모든 행을 메모리의 `List`에 올린 뒤 반환하지만, MyBatis `Cursor<T>`는 DB에서 소량씩 읽어 한 건씩 소비할 수 있습니다. 다만 `Cursor`는 열린 JDBC `ResultSet`/커넥션을 물고 있으므로 **반드시 트랜잭션(`Activity` 또는 `SqlSessionTransactionTemplate`)이 열려 있는 동안 소비**해야 하며, 종료 시 `close()`를 누락하면 커넥션 누수가 발생합니다. `consumeCursor`, `mapCursor`, `consumeStream`, `mapStream`은 `try-with-resources`로 감싸 안전한 종료를 보장합니다.

#### 청크 배치 및 커서 스트리밍 사용 예시

**1) `MyBatisBatchExecutor` 활용 예시 (활성 세션 및 단독 팩토리)**
```java
MyBatisBatchExecutor batchExecutor = new MyBatisBatchExecutor(500);

// 방법 A: 활성 BATCH SqlSession(또는 REQUIRES_NEW + ExecutorType.BATCH 블록 내부)에서 실행
long insertedCount = batchExecutor.executeBatch(batchSession, members, (session, member) ->
        session.getMapper(MemberMapper.class).insertMember(member)
);

// 방법 B: 독립된 SqlSessionFactory로 바로 배치 트랜잭션 열고 커밋·닫기까지 일괄 처리
long savedCount = batchExecutor.executeBatch(sqlSessionFactory, MemberMapper.class, members,
        MemberMapper::insertMember);
```

**2) `MyBatisStreamSupport` 활용 예시 (대량 데이터 스트리밍)**
```java
// 매퍼 메서드 선언: Cursor<Member> selectAllAsCursor();
// Cursor는 DB 커넥션/ResultSet이 열려 있는 동안(트랜잭션 경계 내) 소비해야 합니다.
long activeUserCount = MyBatisStreamSupport.mapStream(
        memberMapper.selectAllAsCursor(),
        stream -> stream
                .filter(Member::isActive)
                .peek(this::exportToCsvRow)
                .count()
); // 블록 종료 시 MyBatisStreamSupport가 Cursor와 내부 ResultSet을 자동으로 close() 보장
```

## 11. SQL 실행 모니터링 및 헬스 체크 (`com.aspectran.mybatis.metrics`)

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

```java
// 단일 팩토리 점검
MyBatisHealthStatus status = MyBatisHealthCheck.check(sqlSessionFactory);
if (!status.isHealthy()) {
    logger.warn("DB health check failed: {}", status.getErrorMessage());
}

// 컨텍스트 내 모든 SqlSessionFactory 일괄 점검 (운영 헬스 엔드포인트용)
Map<String, MyBatisHealthStatus> allStatuses = MyBatisHealthCheck.checkAll(activityContext);
```

## 12. Spring 연동(`mybatis-spring` / `mybatis-spring-boot-starter`)과의 비교

Spring 생태계에 익숙한 개발자가 Aspectran MyBatis를 검토할 때, `mybatis-spring` 및 Spring 트랜잭션 인프라와 기능이 어떻게 대응되고 설계 철학이 어디서 다른지 이해하면 프로젝트 성격에 맞는 합리적인 선택을 내릴 수 있습니다. Aspectran의 `aspectran-with-mybatis`는 Spring처럼 거대한 자동 구성 스타터 생태계를 복제하기보다, **SQL 중심의 엔터프라이즈 백엔드에 필수적인 기능을 경량 구조와 투명한 생명주기로 제공하는 것**에 초점을 맞추고 있습니다.

### 핵심 기능 1:1 매핑 비교

| 비교 영역 | Spring (`mybatis-spring` + Spring Tx) | Aspectran (`aspectran-with-mybatis`) | 비고 |
| :--- | :--- | :--- | :--- |
| **기본 선언적 트랜잭션** | 서비스/메서드 단위 `@Transactional` + `SqlSessionHolder` 동기화 | `Activity` 단위 AOP (`SqlSessionAdvice`) + 서비스/메서드 단위 `@Transactional` (`MyBatisTransactionalInterceptor`) + `@Hint` | Activity 범위 공유(Lazy Opening)와 서비스 메서드 단위 경량 `TransactionScope` 경계를 상황에 맞게 병행 가능 |
| **트랜잭션 전파·경계 제어** | `@Transactional(propagation = ...)`, `TransactionTemplate` | `@Transactional(propagation = ..., rollbackFor = ...)` + `SqlSessionTransactionTemplate` + `TransactionDefinition` + `TransactionPropagation` (6종) | `REQUIRES_NEW`, `NOT_SUPPORTED`, `MANDATORY`, `NEVER`, `executorType`/`isolationLevel` 오버라이드, `rollbackFor`/`noRollbackFor`, `timeoutSeconds`, `setRollbackOnly()` 지원 |
| **부트스트랩 및 매퍼 스캔** | `SqlSessionFactoryBean`, `@MapperScan` / `MapperFactoryBean`, `mybatis-spring-boot-starter` | `SqlSessionFactoryBean`, `MapperScanner`, `MapperFactoryBean`, `@Mapper` | 와일드카드 `mapperLocations`, `mapperPackages`, `typeAliasesPackage`, `typeHandlersPackage`, `plugins`, `Auditing`/`QueryMonitor` 자동 감지 내장 |
| **Read-Write 분리 및 장애 조치** | `AbstractRoutingDataSource` + `LazyConnectionDataSourceProxy` 수동 조합 필요 | `RoutingSqlSessionAgent` 내장 패턴 라우팅 + **Read-before-Write 자동 승격** + 리플리카 풀(라운드로빈) + Failover/Primary 폴백 | 별도 `DataSource` 래퍼 체인 없이 에이전트 설정만으로 고가용성 읽기 분산 구축 |
| **멀티 데이터소스·멀티 테넌시** | `AbstractRoutingDataSource`와 사용자 정의 `TenantContext` 수동 결합 | `MultiDataSourceSqlSessionAgent` + `TenantContext` + `@Hint` 선언적 타겟/라우팅 키 우선순위 내장 | N개 DB 분리 및 `lenientFallback` 검증을 XML/Java/힌트로 일관되게 제어 |
| **실행 모드(`ExecutorType`) 혼합** | 동일 트랜잭션 내 `SIMPLE`과 `BATCH` 혼용 시 `SqlSessionTemplate` 분리 및 예외 발생 주의 필요 | `Simple`/`Batch`/`Reuse` 에이전트 + `MultiExecutorSqlMapperProvider` + `SqlMapperAccess`(`mapper()`, `batchMapper()`, `reuseMapper()`) | 단건 처리와 대량 배치를 단일 DAO 인터페이스 계약 안에서 간결하게 병행 |
| **페이징 및 안전한 정렬** | Spring Data (`Page`/`Pageable`/`Sort`) 또는 MyBatis PageHelper 등 외부 플러그인 연동 | 내장 `PageQuery`(1-based), `Page`/`Slice`/`Pageable`/`Sort`, `MyBatisPageSupport` (카운트 생략 최적화), `MyBatisSortSupport` | Allowlist 및 컬럼 매핑 검증으로 동적 `${orderByClause}` SQL 인젝션 원천 차단 |
| **MyBatis Auditing** | Spring Data JDBC 또는 커스텀 MyBatis `Interceptor` 직접 작성 | `AuditingInterceptor`, `AuditingHandler`, `@CreatedDate`/`@LastModifiedDate`/`@CreatedBy`/`@LastModifiedBy`, `AuditorAware`, `DateTimeProvider` | POJO뿐 아니라 컬렉션, 배열, MyBatis `@Param` Map(별칭 중복 제거 포함)까지 자동 감사 필드 주입 |
| **예외 변환** | `@Repository` AOP + `MyBatisExceptionTranslator` → Spring `DataAccessException` | `DefaultMyBatisExceptionTranslator` → `MyBatisDataAccessException` 계층 | `SqlSessionTransactionTemplate`에서 커밋 시점 지연 제약/롤백 예외까지 일관되게 변환 |
| **대량 배치 및 스트리밍** | `SqlSession` 배치 모드 직접 제어 또는 Spring Batch `MyBatisBatchItemWriter` / `MyBatisCursorItemReader` | `MyBatisBatchExecutor` (청크 flush + `clearCache`), `MyBatisStreamSupport` (`Cursor`/`Stream` 리소스 안전 소비) | 외부 배치 프레임워크 없이 OOM·`ResultSet` 누수 방지 패턴 기본 제공 |
| **관측성 및 헬스 체크** | Spring Boot Actuator + Micrometer + 외부 SQL 로거(p6spy 등) | `MyBatisQueryMonitor` (`MyBatisQueryStatistics`), `MyBatisQueryMonitorInterceptor`, `MyBatisHealthCheck` (`MyBatisHealthStatus`) | 테스트·요청 단위 N+1 `SELECT` 횟수 assertion, 슬로우 쿼리 추적, 전체 `SqlSessionFactory` 일괄 헬스 체크 내장 |

### 설계 철학 차이 및 Aspectran의 강점

1.  **이중 경계 선택지 (`Activity` AOP + 경량 `TransactionScope` 기반 `@Transactional` / 템플릿)**: Spring에서는 프록시 자기 호출(`this.innerMethod()`) 시 `@Transactional`이 우회되거나 `SIMPLE`과 `BATCH` 실행기가 한 트랜잭션에 섞일 때 `ExecutorType` 불일치 오류가 나기 쉽습니다. Aspectran에서는 서비스 메서드에 `@Transactional`을 선언해 경량 `TransactionScope`로 컨트롤러 `try-catch`와 격리된 트랜잭션 경계를 적용할 수 있고, 동일 빈 내부의 세밀한 블록 제어나 `REQUIRES_NEW` + `BATCH` 전환이 필요할 때는 `SqlSessionTransactionTemplate`으로 명시적인 경계를 열 수 있어 프록시 우회 함정을 깔끔하게 피할 수 있습니다.
2.  **`SqlMapperAccess` 기반 다중 `ExecutorType` 통합**: `MultiExecutorSqlMapperProvider`와 `SqlMapperAccess`를 통해 일반 CRUD(`mapper()`), 대량 배치(`batchMapper()`), `PreparedStatement` 재사용(`reuseMapper()`)을 하나의 DAO 클래스 안에서 자연스럽게 결합할 수 있습니다.
3.  **래퍼 체인 없는 고가용성 라우팅과 SQL 인젝션 방어**: `RoutingSqlSessionAgent`가 Read-before-Write 승격, 다중 리플리카 라운드로빈, 커넥션 풀 종료 감지를 통한 Failover·Primary 폴백을 내장하고, `MyBatisSortSupport`가 동적 정렬 파라미터를 화이트리스트로 검증하므로 외부 라이브러리 조합 없이도 운영 안정성을 확보할 수 있습니다.
4.  **초경량 부트스트랩과 최소 의존성**: Spring Boot Auto-Configuration의 무거운 기동 비용 없이도 `aspectran-core`와 `mybatis` 최소 의존성만으로 매퍼 스캔, Auditing, 쿼리 모니터링, 헬스 체크를 빠르게 구동할 수 있습니다.

### `mybatis-spring` / Spring 생태계 대비 미지원 또는 직접 연동이 필요한 영역

Spring 생태계와 비교해 다음 영역은 지원 범위가 다르거나 애플리케이션 수준에서 직접 연결해야 합니다.

*   **JTA / XA 2단계 커밋(2PC) 글로벌 분산 트랜잭션 미내장**: `aspectran-with-mybatis`는 단일 DB 또는 라우팅된 DB별 `JdbcTransactionFactory`(`Connection`) 트랜잭션 관리에 최적화되어 있으며, 다수 이기종 리소스를 묶는 Atomikos/Narayana 계열의 JTA 2PC 분산 트랜잭션 매니저는 내장하지 않습니다. (컨테이너 JTA를 사용할 경우 `ManagedTransactionFactory` 등 별도 트랜잭션 팩토리 구성이 필요합니다.)
*   **외부 MyBatis 서드파티 생태계(Spring Boot Starter / MyBatis-Plus / PageHelper 등) 자동 통합 부재**: Spring Boot Starter의 방대한 `application.yml` 자동 구성 프로퍼티나 Spring Batch의 Job/Step 메타데이터 인프라, Spring Security의 `SecurityContextHolder` 자동 바인딩(`AuditorAware`), Micrometer/OpenTelemetry 자동 메트릭 레지스트리 등록은 포함되지 않습니다. 인증 컨텍스트에 맞는 `AuditorAware` 빈을 등록하거나 `MyBatisHealthCheck`·`MyBatisQueryMonitor` 결과를 운영 엔드포인트·메트릭 수집기에 직접 연결해 사용해야 합니다.

> 📌 **요약**\
> 이미 방대한 Spring Boot 스타터, Spring Batch, Spring Security 자동 연동 생태계에 강하게 의존하는 팀이라면 Spring 기반 스택이 자연스럽습니다. 반대로 **낮은 런타임 오버헤드와 명확한 `Activity` 생명주기 제어**, 외부 래퍼·플러그인 조합 없이 내장된 **Read-Write 분리·리플리카 풀 Failover·멀티 테넌시·`SqlMapperAccess` 다중 Executor 통합·SQL 인젝션 방지 정렬·N+1/슬로우 쿼리 모니터링**을 중시한다면 `aspectran-with-mybatis`가 엔터프라이즈 애플리케이션에서도 충분히 실용적인 대안을 제공합니다.
