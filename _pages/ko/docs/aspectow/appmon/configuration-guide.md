---
title: Aspectow AppMon 구성 가이드
subheadline: Aspectow AppMon
---

Aspectow AppMon은 선언적 APON(Aspectran Parameter Object Notation) 파일과 Aspectran XML 룰(Rule) 파일을 통해 모니터링 대상 애플리케이션, 이벤트, SQL 프로파일링, 시스템 메트릭, 로그 스트리밍 및 클러스터 통신 구성을 유연하게 제어합니다.

## 1. 개요 및 구성 파일 체계

AppMon은 구동 방식에 따라 설정 파일이 배치되는 기준 디렉토리가 구분됩니다.

*   **단독 모드(Standalone AppMon)**: Console 없이 AppMon을 독립 솔루션으로 구동할 때는 **`/config/appmon/`** 디렉토리 아래에 설정 파일을 배치합니다.
*   **Console 내장 모드(Embedded AppMon)**: Aspectow Console에 내장된 AppMon 엔진은 **`/config/console/`** 디렉토리에서 Console 설정과 함께 통합 관리됩니다. (Console 전체 구성은 [Aspectow Console 구성 가이드](/ko/docs/aspectow/console/configuration-guide/)를 함께 참고하십시오.)

### 주요 구성 파일 (`/config/appmon/` 기준)

*   **`appmon-config.apon`**: 수집 대상 애플리케이션(`app`), 이벤트(`activity`, `session`), SQL 프로파일링(`profiling.sql`), 메트릭(`metric`), 로그(`log`), 카운터 영속화 주기(`counterPersistInterval`) 및 Long-Polling(`pollingConfig`)을 정의하는 메인 설정 파일입니다.
    *   실행 프로필과 서버 엔진 조합에 따라 `appmon-config-prod.apon`, `appmon-config-undertow.apon`, `appmon-config-undertow-prod.apon` 등으로 분리하여 환경별 설정을 분기할 수 있습니다.
*   **`appmon-rules.xml`**: `AppMonConfigResolver`를 통해 프로필별 `appmon-config*.apon` 경로를 지정하고, 선택적으로 GeoIP2 국가 코드 해석기(`MaxMindIPCountryResolver`) 및 UI 포털 URL(`aspectow.appmon.portalUrl`)을 등록하는 Aspectran XML 규칙 파일입니다.
*   **`node-config.apon` / `node-config-gateway.apon`**: 클러스터 식별자, 통신 모드(`direct` / `gateway`), 서버 그룹(`group`) 및 노드(`node`)를 정의합니다.
*   **`node-rules.xml` / `node-rules-gateway.xml`**: `NodeConfigResolver`, `NodeManagerFactoryBean`, (Gateway 모드 시) `RedisConnectionPoolConfig`와 `RemoteCommandManager`를 등록하는 Aspectran XML 규칙 파일입니다.
*   **`appmon.db-{dbType}.properties`**: 단독 모드에서 내장 H2 경로(`aspectow.appmon.config.db.h2.path`)나 외부 RDBMS(`mariadb`, `mysql`, `postgresql`, `oracle`) 접속 정보를 오버라이드하는 프로퍼티 파일입니다.

## 2. APON 메인 설정 (`appmon-config.apon`)

`appmon-config.apon`은 모니터링할 애플리케이션과 각 수집기 파이프라인을 정의합니다.

### APON 설정 파일 구조 예시

```apon
# Long-Polling 설정 (WebSocket 미지원 환경에서만 사용)
pollingConfig: {
    pollingInterval: 3000   # 클라이언트 폴링 주기(ms)
    sessionTimeout: 30000   # 비활성 폴링 세션 만료 시간(ms)
}

# DB 카운터 저장 주기 (분 단위, 기본값: 5분, 0 설정 시 DB 저장 비활성화)
counterPersistInterval: 5

# 모니터링 대상 애플리케이션 정의
app: {
    id: jpetstore
    title: JPetStore Webapp
    event: {
        id: activity
        target: jpetstore
        pointcut: {
            +: /**
            -: /assets/**
        }
        profiling: {
            sql: {
                slowActivityMillis: 500
                slowSqlMillis: 200
                poolWaitWarnMillis: 100
                sqlCountThreshold: 30
                repeatThreshold: 5
                enabled: true
            }
        }
    }
    event: {
        id: session
        target: tow.server/jpetstore   # Netty 서버 사용 시 netty.server/jpetstore
        parameters: {
            # 코드 수정 없이 세션 객체에서 사용자명을 선언적으로 추출
            usernameAttribute: user.account.username
        }
    }
    metric: {
        id: cpu
        title: CPU
        description: JVM 프로세스 및 시스템 CPU 사용량을 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.CpuUsageReader
        sampleInterval: 1000
        heading: true
        unit: %
    }
    metric: {
        id: heap
        title: Heap
        description: JVM Heap 메모리 사용량을 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.HeapMemoryUsageReader
        sampleInterval: 500
        heading: true
    }
    # Undertow 서버를 사용하는 경우 (jboss.threads.eqe.statistics 활성화 필요)
    metric: {
        id: undertow-tp
        title: Undertow TP
        description: Undertow 워커 스레드 풀을 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.undertow.UndertowThreadPoolMetricsReader
        target: tow.server
        sampleInterval: 500
        heading: true
    }
    # Netty 서버를 사용하는 경우
    # metric: {
    #     id: netty-tp
    #     title: Netty TP
    #     description: Netty 워커 스레드 풀 및 동시 요청 처리 상태를 모니터링합니다.
    #     reader: com.aspectran.aspectow.appmon.engine.exporter.metric.netty.NettyThreadPoolMetricsReader
    #     target: netty.server
    #     sampleInterval: 30
    #     exportInterval: 900
    #     heading: true
    # }
    metric: {
        id: jpetstore-cp
        title: JPetStore CP
        description: HikariCP JDBC 커넥션 풀 사용 현황을 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jdbc.HikariPoolMBeanReader
        parameters: {
            poolName: jpetstore
        }
        sampleInterval: 50
        exportInterval: 900
    }
    metric: {
        id: jpetstore-sql
        title: JPetStore SQL
        description: SQL 실행 빈도, 지연 시간 및 슬로우 쿼리 통계를 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jdbc.SqlStatisticsMetricReader
        parameters: {
            statistics: jpetstore
        }
        sampleInterval: 1000
        exportInterval: 1000
    }
    log: {
        id: app
        title: JPetStore App
        file: /logs/jpetstore.log
        archivedDir: /logs/archived
        charset: UTF-8
        sampleInterval: 300
        lastLines: 300
        enabled: false
    }
    log: {
        id: access
        title: JPetStore Access
        file: /logs/jpetstore-access.log
        lastLines: 100
        sampleInterval: 300
        enabled: false
    }
}
```

### 최상위 파라미터 명세 (`AppMonConfig`)

*   **`counterPersistInterval`** (`int`, 기본값: `5`): 이벤트 카운터(`activity`, `session`) 집계 데이터를 데이터베이스에 영속화하는 주기(분 단위)입니다. `0`으로 설정하면 DB 저장을 비활성화하고 메모리 카운터만 유지합니다.
*   **`pollingConfig`** (`object`, 선택): WebSocket을 사용할 수 없는 환경에서 Long-Polling 폴백 통신 동작을 제어합니다 (`PollingConfig`).
    *   `pollingInterval` (`int`, ms): 클라이언트가 새 메시지를 폴링하는 간격입니다 (예: `3000`).
    *   `sessionTimeout` (`int`, ms): 비활성 Long-Polling 세션을 만료시키는 타임아웃입니다 (예: `30000`).
*   **`app`** (또는 `apps`, 반복 선언 가능): 모니터링할 개별 애플리케이션 단위입니다 (`AppInfo`).
    *   `id` (`string`, 필수): 애플리케이션 고유 식별자 (예: `jpetstore`, `console`).
    *   `title` (`string`): 대시보드 탭 및 UI에 표시할 애플리케이션 제목.
    *   `hidden` (`boolean`, 기본값: `false`): `true`로 설정하면 대시보드 기본 탭 목록에서 숨기며, URL 쿼리 등으로 명시적으로 구독할 때만 접근할 수 있습니다.
    *   `node` / `group` (`string`, 런타임/내부 바인딩용): 클러스터 환경에서 노드의 그룹 및 노드 ID를 바인딩합니다.

### `event` 블록 파라미터 명세 (`EventInfo`)

각 `app` 블록 하위에 하나 이상의 `event` 블록을 선언하여 활동(`activity`) 및 세션(`session`) 이벤트를 수집합니다.

*   **`id`** (`string`, 필수): 이벤트 식별자. 기본 내장 리더가 인식하는 표준 ID는 **`activity`**와 **`session`**입니다.
*   **`title` / `description`** (`string`, 선택): 이벤트 표시 제목 및 설명.
*   **`target`** (`string`):
    *   `activity` 이벤트: 대상 Aspectran 컨텍스트 이름 (예: `jpetstore`, `root`, `console`).
    *   `session` 이벤트: 웹 서버 빈 이름과 컨텍스트 이름을 슬래시(`/`)로 결합한 경로 (예: `tow.server/jpetstore`, `netty.server/console`).
*   **`pointcut`** (`object`, `activity` 이벤트용): `ActivityEventReader`가 추적할 요청/트랜슬릿 경로 필터를 정의합니다 (`PointcutParameters`: `type`, `+`, `-`, `include`, `exclude`).
    *   예시: `+: /**`, `-: /nodes/**/ping`, `-: /nodes/**/polling/**`
    *   *(참고: 하위 호환성을 위해 `parameters` 블록 내부의 `+`/`-` 키도 인식하지만, 경고 로그가 출력되므로 전용 `pointcut` 블록 사용을 권장합니다.)*
*   **`parameters`** (`object`, 선택):
    *   `session` 이벤트:
        *   `usernameAttribute`: 세션 속성 내 복합 객체에서 사용자명을 추출하기 위한 JavaBean 프로퍼티 경로 (예: `user.account.username`, `USER_INFO.username`).
        *   `userResolver`: 커스텀 `SessionUserResolver` 구현 클래스 풀네임 또는 빈 ID.
*   **`profiling`** (`object`, `activity` 이벤트용): 요청 단위 심층 프로파일링 옵션 컨테이너입니다 (`ProfilingConfig`). 하위에 `sql` 블록(`SqlProfilingConfig`)을 지원합니다.
*   **`sampleInterval`** (`int`, ms, 선택): 이벤트 브로드캐스트/샘플링 간격.
*   **`reader` / `counter`** (`string`, 선택): 기본 `EventReader` / `EventCounter` 대신 커스텀 구현 클래스명을 지정할 때 사용합니다.

### `metric` 블록 파라미터 명세 (`MetricInfo`)

각 `app` 블록 하위에 `metric` 블록을 선언하여 JVM, WAS, 커넥션 풀, SQL 통계를 수집합니다.

*   **`id`** (`string`, 필수): 메트릭 고유 식별자 (예: `cpu`, `heap`, `undertow-tp`, `netty-tp`).
*   **`title` / `description`** (`string`): 메트릭 카드 및 팝오버에 표시할 제목과 설명.
*   **`reader`** (`string`, 필수): `MetricReader` 구현 클래스 풀네임.
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.CpuUsageReader`
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.HeapMemoryUsageReader`
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.undertow.UndertowThreadPoolMetricsReader` (`target: tow.server` 지정)
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.netty.NettyThreadPoolMetricsReader` (`target: netty.server` 지정)
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.jdbc.HikariPoolMBeanReader` (`parameters: { poolName: <poolName> }` 지정)
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.jdbc.SqlStatisticsMetricReader` (`parameters: { statistics: <statisticsName> }` 지정)
*   **`target`** (`string`, 선택): 대상 서버나 리소스 빈 ID (`tow.server`, `netty.server` 등).
*   **`parameters`** (`object`, 선택): Reader에 전달할 추가 설정 파라미터 (`poolName`, `statistics` 등).
*   **`sampleInterval`** (`int`, ms): 메트릭 값을 샘플링하는 주기.
*   **`exportInterval`** (`int`, ms): 값 변화가 없더라도 주기적으로 강제 내보내기/집계를 수행할 간격.
*   **`heading`** (`boolean`, 기본값: `false`): `true`로 설정하면 대시보드 상단 노드 메트릭 바에 기본 노출합니다 (`false`인 메트릭은 메트릭 바를 확장하거나 앱 컨텍스트 상세 영역에 표시).
*   **`format` / `unit`** (`string`, 선택): 대시보드 출력 포맷 문자열(예: `{usedKB}/{maxKB}`) 및 단위(예: `%`).

### `log` 블록 파라미터 명세 (`LogInfo`)

각 `app` 블록 하위에 `log` 블록을 선언하여 파일 기반 로그를 실시간 테일링하고 역방향 조회(`loadPrevious`)를 제공합니다.

*   **`id`** (`string`, 필수): 로그 스트림 식별자 (예: `app`, `access`).
*   **`title`** (`string`, 선택): 콘솔 박스 헤더에 표시할 제목 (미지정 시 파일명 표시).
*   **`file`** (`string`, 필수): 테일링 대상 로그 파일 경로 (상대 경로는 Aspectran `basePath` 기준 해석).
*   **`archivedDir`** (`string`, 선택): 롤링/아카이브된 과거 로그 파일이 보관되는 디렉토리 경로 (기본값: 로그 파일이 위치한 디렉토리 하위 `archived` 등 로거 설정에 맞춰 지정).
*   **`charset`** (`string`, 선택): 로그 파일 문자 인코딩 (예: `UTF-8`).
*   **`sampleInterval`** (`long`, ms): 로그 파일 변경 감시 주기 (예: `300`).
*   **`lastLines`** (`int`): 대시보드 초기 연결 시 및 `loadPrevious` 1회 요청 시 뒤에서부터 읽어올 라인 수 (예: `300`).
*   **`maxBatchSize`** (`int`): 즉시 플러시하기 전까지 배치 버퍼에 모을 최대 로그 라인 수 (코드 기본값 미지정 시 내부 기본값 100라인 적용).
*   **`flushDelayMillis`** (`long`, ms): 버퍼링된 로그 라인을 클라이언트로 플러시하기 전 대기 지연 시간 (코드 기본값 미지정 시 내부 기본값 30ms 적용).
*   **`enabled`** (`boolean`, 기본값: `true`): 로그 테일링 및 브로드캐스트 초기 활성화 여부. `false`로 설정해도 대시보드 헤더 토글 버튼으로 런타임에 켜고 끌 수 있습니다.

## 3. SQL 프로파일링 및 JDBC/MyBatis 연동 설정

AppMon의 요청 단위 SQL 프로파일링은 `event`(`id: activity`)의 `profiling.sql` 블록에서 설정하며, 대상 애플리케이션의 `DataSource`를 `TracingDataSource`로 래핑하여 JDBC 실행과 커넥션 대기 시간, 오류, 파라미터를 수집합니다.

### 3.1 `profiling.sql` 파라미터 상세 명세 (`SqlProfilingConfig`)

기동 시 `SqlProfilingConfig.validateAndNormalize()`가 각 임계치와 버퍼 상한을 검증하고, 허용 범위를 벗어난 값은 경고 로그와 함께 안전 범위로 클램핑(Clamping)합니다.

| 파라미터 | 타입 | 기본값 | 허용 범위 | 설명 |
| :--- | :---: | :---: | :---: | :--- |
| `enabled` | `boolean` | `false` | `true` / `false` | 요청 단위 SQL 프로파일링 초기 활성화 여부. `false`로 시작해도 대시보드 상단 토글로 런타임 활성화 가능 |
| `slowActivityMillis` | `long` | `1000` | `>= 0` | SQL 또는 커넥션 대기가 포함된 요청의 전체 소요 시간이 이 값(ms) 이상이면 `slow-activity`로 캡처 |
| `slowSqlMillis` | `long` | `200` | `>= 0` | 단일 SQL 실행 시간이 이 값(ms) 이상이면 `slow-sql`로 판정 |
| `poolWaitWarnMillis` | `long` | `100` | `>= 0` | 요청 내 커넥션 획득 대기 합계가 이 값(ms) 이상이면 `pool-wait`로 캡처 |
| `sqlCountThreshold` | `int` | `50` | `>= 1` | 한 요청에서 실행된 총 SQL 횟수가 이 값 이상이면 `excessive-sql`로 캡처 |
| `repeatThreshold` | `int` | `10` | `>= 2` | 동일 `SELECT` 구문이 한 요청에서 이 횟수 이상 반복 실행되면 `n-plus-one`으로 캡처 |
| `maxSqlLength` | `int` | `1000` | `64 ~ 10000` | 정규화 후 저장할 SQL 문자열 최대 길이(초과 시 절삭) |
| `maxStatementGroups` | `int` | `50` | `1 ~ 500` | 한 트레이스 내 보관할 최대 SQL 그룹 수(초과분은 `others`로 합산) |
| `maxTraceBytes` | `int` | `65536` | `4096 ~ 1048576` | 단일 `event/trace` JSON 페이로드의 최대 UTF-8 바이트 크기 |
| `traceBufferSize` | `int` | `100` | `1 ~ 1000` | 서버 인메모리 링 버퍼에 보관할 최근 트레이스 최대 개수 |
| `maxTracesPerSecond` | `int` | `5` | `>= 1` | 평상시 이상 트레이스의 초당 최대 발행 건수(초과 시 `dropped` 카운트 증가) |
| `replayTraces` | `int` | `20` | `0 ~ traceBufferSize` | 새 대시보드 클라이언트 접속 시 재전송(Replay)할 최근 트레이스 개수 |
| `captureDurationSeconds` | `int` | `120` | `10 ~ 600` | 대시보드 `All SQL` / `Params` 임시 캡처 모드의 자동 만료 시간(초) |
| `captureAllMaxTracesPerSecond` | `int` | `20` | `1 ~ 200` | `All SQL` 임시 캡처 모드 활성화 중 적용할 초당 최대 발행 건수 |
| `maxParamLength` | `int` | `128` | `16 ~ 2048` | `Params` 캡처 모드 시 개별 바인드 파라미터 문자열의 최대 길이 |
| `maxParamsPerStatement` | `int` | `32` | `1 ~ 200` | `Params` 캡처 모드 시 SQL 구문당 수집할 최대 파라미터 개수 |
| `maxParamSamplesPerGroup` | `int` | `5` | `1 ~ 20` | 동일 SQL 그룹 내 보관할 최대 파라미터 샘플 세트 수 |
| `stripComments` | `boolean` | `true` | `true` / `false` | SQL 정규화 시 주석(`--`, `/* ... */`) 제거 여부 |

### 3.2 대상 애플리케이션 `TracingDataSource` 및 MyBatis 연동

대시보드에서 요청별 SQL 실행 시간, 커넥션 풀 대기 시간, 오류 상세 및 MyBatis 매퍼 `statementId`를 정확히 수집하려면 대상 애플리케이션의 데이터소스 설정에서 `TracingDataSource`로 기존 `DataSource`를 감싸고, MyBatis 사용 시 `AppMonMyBatisInterceptor`를 플러그인으로 등록합니다.

```xml
<!-- 대상 애플리케이션 DB 설정 예시 (예: jpetstore-db.xml) -->
<bean id="dataSource" class="com.aspectran.aspectow.appmon.engine.support.jdbc.TracingDataSource" lazyDestroy="true">
    <argument>
        <bean class="com.zaxxer.hikari.HikariDataSource">
            <argument>
                <bean class="com.zaxxer.hikari.HikariConfig">
                    <!-- JDBC 접속 프로퍼티 및 풀 설정 -->
                    <property name="poolName">jpetstore</property>
                    <property name="registerMbeans" valueType="boolean">true</property>
                </bean>
            </argument>
        </bean>
    </argument>
    <property name="closeTarget" valueType="boolean">true</property>
    <property name="statisticsEnabled" valueType="boolean">true</property>
    <property name="statisticsName">jpetstore</property>
    <property name="slowThresholdMillis" valueType="long">200</property>
</bean>

<!-- MyBatis 사용 시 statementId 태깅을 위한 인터셉터 등록 -->
<bean id="sqlSessionFactory" class="com.aspectran.mybatis.SqlSessionFactoryBean" lazyDestroy="true">
    <property name="dataSource">#{dataSource}</property>
    <!-- mapperPackages 등 기존 설정 유지 -->
    <property name="plugins" type="array">
        <bean class="com.aspectran.aspectow.appmon.engine.support.mybatis.AppMonMyBatisInterceptor"/>
    </property>
</bean>
```

*   `statisticsEnabled`와 `statisticsName`을 설정하면 `appmon-config.apon`의 `SqlStatisticsMetricReader`(`parameters: { statistics: jpetstore }`)가 동일 이름으로 등록된 `SqlExecutionStatistics`를 조회해 초당 SQL 실행 건수, 평균/최대 지연 시간, 슬로우/실패 카운트 메트릭을 함께 시각화합니다.
*   **`AppMonMyBatisInterceptor`의 역할**: `TracingDataSource`는 JDBC 계층에서 동작하므로 순수 SQL 문장, 실행 시간, 커넥션 대기 시간, 오류, 바인드 파라미터는 수집할 수 있지만 어느 MyBatis 매퍼 메서드(`namespace.id`)에서 호출되었는지는 알 수 없습니다. `AppMonMyBatisInterceptor`를 등록하면 MyBatis `Executor`(`update`, `query`, `queryCursor`) 실행 시 다음과 같이 동작합니다:
    1. 현재 스레드에 SQL 프로파일링 스코프가 활성 상태인지(`SqlTrace.isActive()`) 먼저 확인하고, 비활성 요청이면 즉시 `invocation.proceed()`만 수행해 평상시 오버헤드를 최소화합니다.
    2. 스코프가 활성화된 경우 `MappedStatement.getId()`를 `SqlTrace.enterStatement(statementId)`로 스레드 로컬 스택에 push하고, 실행 완료 후(`finally`) `SqlTrace.exitStatement()`로 정리합니다.
    3. 이어서 `TracingDataSource`가 JDBC 쿼리를 기록할 때 `SqlTrace.currentStatementId()`를 함께 태깅하므로, 대시보드의 `SQL Traces` 상세 뷰에 논리 매퍼 ID(예: `com.example.mapper.OrderMapper.insertOrder`)가 표시되고 동일 매퍼 ID와 SQL 기준으로 실행 통계가 정확히 그룹핑됩니다.
    *(참고: MyBatis 2차 캐시(`<cache />`) 히트로 JDBC를 거치지 않는 조회는 `TracingDataSource`가 호출되지 않으므로 SQL 트레이스에 기록되지 않습니다.)*
*   운영 보안상 일반 이상 징후 트레이스에서는 SQL 내 리터럴(`'...'`, 숫자)을 마스킹(`?`)하여 수집하며, 관리자 권한 세션에서 **`All SQL`** 또는 **`Params`** 임시 캡처 모드를 활성화한 경우에만 설정된 `captureDurationSeconds`(기본 120초) 동안 전체 SQL 또는 실제 바인드 파라미터가 캡처됩니다. 데모(`demo`) 세션에서는 토글 제어와 파라미터 수신이 서버 측에서 완전히 차단·마스킹됩니다.

## 4. 세션 사용자 추적 및 위치(국가 코드) 변환 설정

AppMon은 애플리케이션 비즈니스 로직을 수정하지 않고도 접속 사용자의 위치와 계정명을 파악할 수 있도록 다음 설정을 지원합니다.

### 4.1 국가 코드 변환 (`MaxMindIPCountryResolver`)

세션 생성 시 추출한 클라이언트 IP를 ISO 3166-1 alpha-2 국가 코드로 변환하려면 `appmon-rules.xml`에 `MaxMindIPCountryResolver` 빈을 등록하거나, `IPCountryResolver` 인터페이스를 구현한 커스텀 빈(예: KISA WHOIS API 연동 구현체)을 등록합니다.

```xml
<bean class="com.aspectran.aspectow.appmon.common.support.MaxMindIPCountryResolver">
    <properties profile="!prod">
        <item name="databasePath">#{basePath}/config/appmon/mmdb/GeoIP2-Country-Test.mmdb</item>
    </properties>
    <properties profile="prod">
        <item name="databasePath">/path/to/GeoLite2-Country.mmdb</item>
    </properties>
</bean>
```

### 4.2 비침투적 사용자명 추출 (`usernameAttribute` & `SessionUserResolver`)

세션 이벤트(`id: session`)의 `parameters`에 아래 항목을 지정하면 애플리케이션 코드를 수정하지 않고도 로그인 사용자 식별자를 자동으로 추출하며, 우선순위는 **`userResolver` → `usernameAttribute` → 기본 속성(`user.name`)** 순입니다.

1.  **선언적 프로퍼티 경로 (`usernameAttribute`)**
    첫 번째 점(`.`) 앞의 이름으로 `session.getAttribute(...)`를 조회한 뒤, 나머지 점(`.`) 경로를 JavaBean 게터 체인(`BeanUtils.getProperty`)으로 탐색합니다. 점이 없는 단일 키(예: `loginId`)라면 해당 속성 객체의 `toString()` 값을 그대로 사용합니다.

    ```apon
    # 예 1) 1단계 중첩 객체: session.getAttribute("USER_INFO").getUsername()
    event: {
        id: session
        target: netty.server/console
        parameters: {
            usernameAttribute: USER_INFO.username
        }
    }

    # 예 2) 다단계 중첩 객체: session.getAttribute("user").getAccount().getUsername()
    event: {
        id: session
        target: tow.server/jpetstore
        parameters: {
            usernameAttribute: user.account.username
        }
    }

    # 예 3) 단순 문자열 속성: session.getAttribute("loginId").toString()
    event: {
        id: session
        target: tow.server/portal
        parameters: {
            usernameAttribute: loginId
        }
    }
    ```

2.  **커스텀 리졸버 (`userResolver` & `SessionUserResolver`)**
    복합 조건 분기나 별도 객체 조합처럼 프로퍼티 경로만으로 표현하기 어려운 경우에는 `com.aspectran.aspectow.appmon.common.support.SessionUserResolver` 구현체를 작성하여 연동합니다.

    ```java
    package com.example.monitoring;

    import com.aspectran.aspectow.appmon.common.support.SessionUserResolver;
    import com.aspectran.core.adapter.SessionAdapter;
    import org.jspecify.annotations.NonNull;
    import org.jspecify.annotations.Nullable;

    public class CustomSessionUserResolver implements SessionUserResolver {

        @Override
        @Nullable
        public String resolveUsername(@NonNull String contextName, @NonNull SessionAdapter sessionAdapter) {
            if ("admin".equals(contextName)) {
                Object admin = sessionAdapter.getAttribute("ADMIN_PRINCIPAL");
                return (admin != null ? admin.toString() : null);
            }
            Object member = sessionAdapter.getAttribute("MEMBER_ID");
            return (member != null ? member.toString() : null);
        }

    }
    ```

    구현체를 적용할 때는 `userResolver` 파라미터로 **Aspectran 빈 ID** 또는 **클래스 풀네임**을 지정합니다. (`userResolver`를 생략하더라도 컨텍스트에 `SessionUserResolver` 타입의 빈이 등록되어 있으면 자동으로 탐지해 사용합니다.)

    > [!NOTE]
    > `SessionUserResolver`는 `Activity` 추적 경로(Undertow·Netty·Servlet/Jetty 등의 `SessionAdapter`)뿐만 아니라 `SessionEventReader` 경로(코어 `Session` 또는 `SessionSnapshot`을 감싼 **읽기 전용** `SessionAdapter`)에서도 공통으로 호출됩니다. 따라서 구현체 내부에서는 `getAttribute(...)`, `getAttributeNameSet()`, `getId()` 같은 **표준 읽기 메서드만** 사용해야 하며, `setAttribute`/`invalidate` 등 상태 변경 메서드를 호출하거나(`UnsupportedOperationException` 발생 가능) `getAdaptee()`를 특정 컨테이너 세션 타입으로 캐스팅해서는 안 됩니다.

    ```apon
    event: {
        id: session
        target: tow.server/myapp
        parameters: {
            # 빈 ID(예: customSessionUserResolver) 또는 클래스 풀네임 지정
            userResolver: com.example.monitoring.CustomSessionUserResolver
        }
    }
    ```

3.  **기본값 폴백 (`user.name`)**: 별도 지정이 없거나 위 단계에서 값이 `null`이면 세션의 `user.name` 속성을 마지막으로 조회합니다. 비로그인 상태의 세션에 추후 로그인 속성이 추가·갱신(`attributeAdded` / `attributeUpdated`)되면 `SessionEventReader`가 이를 즉시 감지해 대시보드의 게스트 세션을 해당 사용자명으로 실시간 업데이트합니다.

## 5. AppMon XML 룰 구성 (`appmon-rules.xml` & `node-rules.xml`)

### 5.1 `appmon-rules.xml` (단독 모드 기준)

`AppMonConfigResolver`는 실행 프로필(`!prod`/`prod`, `!undertow`/`undertow`) 조합에 맞춰 적절한 APON 설정 파일을 로드하며, `gateway` 프로필 유무에 따라 노드 클러스터 규칙 파일을 분기 포함할 수 있습니다.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <!-- AppMon UI에서 메인 포털이나 홈으로 돌아가는 링크 URL (선택) -->
    <environment>
        <property name="aspectow.appmon.portalUrl">%{system:aspectow.appmon.portalUrl}</property>
    </environment>

    <bean class="com.aspectran.aspectow.appmon.engine.config.AppMonConfigResolver">
        <!-- Netty (기본값) -->
        <properties profile="(!prod, !undertow)">
            <item name="configLocation">/config/appmon/appmon-config.apon</item>
        </properties>
        <properties profile="(prod, !undertow)">
            <item name="configLocation">/config/appmon/appmon-config-prod.apon</item>
        </properties>

        <!-- Undertow -->
        <properties profile="(!prod, undertow)">
            <item name="configLocation">/config/appmon/appmon-config-undertow.apon</item>
        </properties>
        <properties profile="(prod, undertow)">
            <item name="configLocation">/config/appmon/appmon-config-undertow-prod.apon</item>
        </properties>
    </bean>

    <!-- 선택 사항: MaxMind GeoIP2 국가 코드 해석기 -->
    <!--
    <bean class="com.aspectran.aspectow.appmon.common.support.MaxMindIPCountryResolver">
        <properties profile="!prod">
            <item name="databasePath">#{basePath}/config/appmon/mmdb/GeoIP2-Country-Test.mmdb</item>
        </properties>
        <properties profile="prod">
            <item name="databasePath">/path/to/GeoLite2-Country.mmdb</item>
        </properties>
    </bean>
    -->

    <append file="/config/appmon/node-rules.xml" profile="!gateway"/>
    <append file="/config/appmon/node-rules-gateway.xml" profile="gateway"/>

</aspectran>
```

### 5.2 노드 클러스터 설정 (`node-config.apon` & `node-rules.xml`)

단일 노드 또는 Direct 통신 모드에서는 `node-config.apon`에 `mode: direct`로 서버 그룹(`group`)과 노드(`node`)를 정의합니다.

```apon
# Direct 모드 예시 (/config/appmon/node-config-direct.apon)
cluster: {
    id: appmon-cluster1
    mode: direct
}
group: {
    id: group1
    title: Group 1
}
node: {
    id: appmon-node1
    group: group1
    title: Localhost
    endpoint: {
        mode: auto
    }
}
```

```xml
<!-- Direct 모드 node-rules.xml 예시 -->
<aspectran>
    <bean class="com.aspectran.aspectow.node.config.NodeConfigResolver">
        <properties>
            <item name="configLocation">/config/appmon/node-config-direct.apon</item>
        </properties>
    </bean>

    <bean id="nodeManager" class="com.aspectran.aspectow.node.manager.NodeManagerFactoryBean" lazyDestroy="true"/>
</aspectran>
```

Redis Pub/Sub 기반 다중 노드 클러스터(`mode: gateway`)를 구성할 때는 `node-rules-gateway.xml`에서 `RedisConnectionPoolConfig`(`aspectow.redis.uri`)와 `RemoteCommandManager`를 추가로 등록합니다.

```xml
<!-- Gateway 모드 node-rules-gateway.xml 예시 -->
<aspectran>
    <bean class="com.aspectran.aspectow.node.config.NodeConfigResolver">
        <properties>
            <item name="configLocation">/config/appmon/node-config-gateway.apon</item>
        </properties>
    </bean>

    <bean id="redisConnectionPoolConfig" class="com.aspectran.aspectow.node.redis.RedisConnectionPoolConfig">
        <argument type="properties">
            <entry name="aspectow.redis.uri">%{system:aspectow.redis.uri}</entry>
        </argument>
    </bean>

    <bean id="nodeManager" class="com.aspectran.aspectow.node.manager.NodeManagerFactoryBean" lazyDestroy="true">
        <properties>
            <item name="redisConnectionPoolConfig">#{redisConnectionPoolConfig}</item>
        </properties>
    </bean>

    <bean id="remoteCommandManager" class="com.aspectran.aspectow.node.management.commands.RemoteCommandManager"/>
</aspectran>
```

## 6. 단독(Standalone) 모드 실행 프로필 및 데이터베이스 설정

Console 없이 AppMon을 단독으로 구동할 때는 실행 프로필(Profiles), 데이터베이스 접속 정보, WAS별 시스템 속성을 올바르게 지정해야 합니다.

### 6.1 실행 프로필 (Profiles)

*   **`appmon.standalone` (필수)**: Console 없이 AppMon을 독립 웹 애플리케이션으로 구동할 때 반드시 활성화해야 하는 프로필입니다. 자체 인증(`AppMonAuthCheckAspect`), 토큰 발급(`AppMonTokenIssuer`), 단독 대시보드 규칙이 활성화됩니다.
*   **`gateway`**: Redis Pub/Sub 기반 다중 노드 클러스터 관제를 활성화합니다.
*   **`appmon.custom-ui`**: `appmon` JAR 내장 Thymeleaf 템플릿 대신 `/webapps/appmon/WEB-INF/thymeleaf/` 경로의 커스텀 뷰를 사용합니다.
*   **`appmon.ext-persistence`**: 내장 MyBatis 영속성 대신 외부 또는 하이브리드 DB 영속성 계층을 연결할 때 사용합니다.
*   **`appmon.no-web-security`**: 기본 웹 보안 응답 헤더(`web-security.xml`) 자동 주입을 비활성화합니다.
*   **`cdn-assets`**: 대시보드 번들 CSS/JS를 로컬 서빙 대신 CDN에서 로드합니다.

### 6.2 Undertow Thread Pool 지표 수집용 시스템 속성

`UndertowThreadPoolMetricsReader`를 사용할 때는 `aspectran-config.apon`의 `system.properties` 또는 JVM 시작 옵션에 다음 두 속성을 반드시 활성화해야 합니다.

```apon
system: {
    properties: {
        jboss.threads.eqe.statistics: true
        jboss.threads.eqe.statistics.active-count: true
    }
}
```

### 6.3 데이터베이스 접속 설정 및 RDBMS 전환

기본 구성(`aspectran-config.apon`)에서는 `appmon.standalone`과 내장 `h2` 프로필이 기본 활성화되므로, `/config/appmon/appmon.db-h2.properties`에 DB 파일 경로만 지정하면 별도 RDBMS 설치 없이 즉시 구동됩니다.

```properties
# /config/appmon/appmon.db-h2.properties
aspectow.appmon.config.db.h2.path=~/aspectow-appmon-demo
```

`h2` 대신 외부 데이터베이스(`mariadb`, `mysql`, `postgresql`, `oracle`)를 연동하려면 해당 DB 프로필(예: `mariadb`)을 활성화하고 `/config/appmon/appmon.db-{dbType}.properties` 파일을 추가하거나, Java 시스템 속성으로 접속 정보를 전달합니다.

```bash
# 독립형(appmon.standalone) 모드에서 MariaDB 연동 구동 예시 (appmon 컨텍스트 기준)
-Daspectran.profiles.base.appmon=appmon.standalone,mariadb -Dappmon.db-mariadb.url=jdbc:mariadb://127.0.0.1:3306/appmon_db -Dappmon.db-mariadb.username=appmon -Dappmon.db-mariadb.password=your-password
```

### 6.4 Console 내장(Embedded) 모드와의 구성 차이

Aspectow Console에 AppMon을 내장하여 구동할 때는 `appmon.standalone` 프로필 대신 Console의 `console.ui`(또는 `console.custom-ui`) 프로필이 사용되며, `console-rules.xml`이 `/config/console/appmon-rules.xml`과 `/config/console/node-rules.xml`을 함께 포함하여 Console DB 및 Redis 풀, 통합 RBAC 권한과 연동됩니다. Console 환경에서의 통합 설정 방법은 [Aspectow Console 구성 가이드](/ko/docs/aspectow/console/configuration-guide/)를 참고하십시오.
