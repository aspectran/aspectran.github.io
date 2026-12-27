---
title: Aspectow Console 구성 가이드
subheadline: Aspectow Console
---

## 1. 개요 및 구성 파일 체계

Aspectow Console은 Aspectran 프레임워크 기반의 선언적 APON(Aspectran Parameter Object Notation) 설정 파일과 Aspectran XML 룰(Rule) 파일을 활용하여 유연하게 환경을 구성할 수 있습니다.

Console의 환경 구성 파일은 크게 노드 및 클러스터 제어 설정(`node-config.apon`), 데이터베이스 접속 구성(`aspectow-console.db-*.properties`), Redis 클러스터링 설정(`redis-*.properties`), Console 내장 AppMon 모니터링 설정(`appmon-config*.apon`), 그리고 Aspectran 빈 정의 XML 파일(`console-rules.xml`, `node-rules.xml`, `appmon-rules.xml`, `notification-rules.xml`)로 분리됩니다.

### 주요 구성 파일 위치 (`/config/console/` 및 내장 리소스)

*   **`console-rules.xml`**: 노드 관리 규칙(`node-rules.xml`), AppMon 모니터링 규칙(`appmon-rules.xml`), 알림 및 Web Push 규칙(`notification-rules.xml`)을 통합 포함하며, Console 전용 환경 프로퍼티를 구성하는 최상위 Aspectran XML 정의 파일
*   **`node-config.apon`**: 클러스터 식별자, 통신 모드(`direct` / `gateway`), 암호화 보안 키, 핑 주기를 정의하는 노드 관리자 핵심 설정 파일
*   **`node-rules.xml`**: `NodeConfigResolver`, `RedisConnectionPoolConfig`, `NodeManagerFactoryBean`, `RemoteNodeManager`, `RemoteCommandManager`, `RemoteSchedulerManager` 등의 핵심 컴포넌트를 등록하는 Aspectran XML 정의 파일
*   **`appmon-config*.apon`**: Console에 내장 탑재된 AppMon 모니터링 엔진의 데이터 수집기(`app`), 이벤트, 메트릭, 로그 및 집계 주기 설정 파일 (`dev`/`prod` 및 `Netty`/`Undertow` 조합에 따라 선택)
*   **`appmon-rules.xml`**: AppMon 모니터링 수집 엔진(`AppMonConfigResolver`) 및 GeoIP 국가 코드 해석기(`MaxMindIPCountryResolver`)를 초기화하는 Aspectran XML 정의 파일
*   **`notification-rules.xml`**: 실시간 인앱 알림, SSE 스트림, W3C 표준 Web Push 매니저(`WebPushManager`), 모니터링 경보 평가기(`MonitoringAlertEvaluator`) 및 비동기 디스패치 서비스를 등록하는 Aspectran XML 정의 파일
*   **`aspectow-console.db-*.properties`**: Console 데이터베이스(지원 프로필: `h2`, `mariadb`, `mysql`, `postgresql`, `oracle` — Supabase는 `postgresql` 호환 프로퍼티로 연동) 접속 정보 오버라이드 프로퍼티 파일 (`db.xml`, `root.xml`, `web.xml`, `web-security.xml` 등 기본 코어 규칙은 `console` 모듈의 클래스패스에 내장되어 자동 로드됨)
*   **`redis-dev.properties` / `redis-prod.properties`**: Gateway 클러스터 모드 구동 시 Pub/Sub 메시지 브릿지로 활용되는 Redis 연결 풀 설정 파일

> 💡 **UI 노드 vs Headless 워커 노드 프로필 (`console.ui` / `console.custom-ui`)**\
> 내장 `root.xml`은 **`console.ui`** 또는 **`console.custom-ui`** 프로필이 활성화된 경우에만 웹 UI(`web.xml`), HTTP 보안/CSP 헤더(`web-security.xml`, `!console.no-web-security`일 때), AsEL 테스트 빈을 로드합니다. 해당 프로필을 지정하지 않으면 웹 콘솔 화면 없이 원격 제어·모니터링 수집만 담당하는 **Headless 워커 노드**로 기동할 수 있습니다.

## 2. 노드 및 클러스터 설정 (`node-config.apon`)

`node-config.apon`은 노드 관리자(`NodeManager`)가 클러스터를 구성하고 통신 모드를 결정하는 핵심 파일입니다.

### APON 설정 파일 구조 예시

```apon
# 클러스터 전역 설정
cluster: {
    id: console-demo-cluster1
    mode: gateway  # direct 또는 gateway 모드 선택
    secret: {
        password: "your-node-management-password"
        # algorithm: PBEWithHmacSHA256AndAES_256
        salt: "optional-encryption-salt"
    }
    pulseInterval: 10000
    pulseTimeout: 60000
    scheduler: {
        lockTimeout: 60
        releasedOnUnlock: false
    }
    endpoint: {
        mode: auto  # auto, websocket, 또는 polling
    }
}

# 서버 그룹 정의 (gateway 모드 시 그룹 탭 렌더링에 활용)
group: {
    id: backend-api
    title: Backend API Service Group
    description: 백엔드 REST API 전용 서버 그룹입니다.
}

# 정적 노드 선언 (선택 사항: Autoscaling 모드 시 자동 등록됨)
node: {
    id: node01
    group: backend-api
    title: Backend API Server 01
    port: 8091
    endpoint: {
        mode: auto
    }
}
node: {
    id: node02
    group: backend-api
    title: Backend API Server 02
    port: 8092
    endpoint: {
        mode: auto
    }
}
```

### 파라미터 상세 명세

#### `cluster` 섹션 (클러스터 전역 설정)

*   **`id`** (`string`, 필수): 클러스터의 고유 식별자입니다. 동일한 클러스터 ID를 공유하는 노드들끼리 그룹화됩니다 (미지정 시 기본값 `cluster1`).
*   **`mode`** (`string`, 필수): 클러스터 통신 방식을 지정합니다.
    *   `direct`: 노드 간 또는 Console과 노드 간에 직접 HTTP/WebSocket 통신을 수행합니다.
    *   `gateway`: Redis Pub/Sub 메시지 버스를 통한 브릿지 패킷 통신을 수행하며, 동적 오토스케일링(Autoscaling) 및 사설망 인프라 제어에 최적화되어 있습니다.
*   **`secret`** (`object`, `gateway` 모드 시 필수): 노드 간 및 Console 제어 패킷의 인증과 PBE 암호화를 위해 공유 비밀번호(`password`), 선택적 알고리즘(`algorithm`), Salt(`salt`)를 설정합니다. `gateway`(또는 오토스케일링) 모드에서는 `secret.password` 또는 JVM 시스템 프로퍼티 `aspectran.encryption.password`가 반드시 설정되어야 하며, 미설정 시 기동 단계에서 예외가 발생합니다.
*   **`pulseInterval`** (`integer`, 선택): 노드의 생존 상태(Heartbeat)를 수집하고 갱신하는 주기(밀리초 단위, 코드 기본값: `10000`ms)입니다.
*   **`pulseTimeout`** (`integer`, 선택): 노드 응답 없음으로 간주하는 타임아웃 임계 시간(밀리초 단위, 코드 기본값: `Math.max(pulseInterval * 6, 60000)`ms)입니다.
*   **`scheduler.lockTimeout`** (`integer`, 선택): 분산 스케줄러 잡의 Redis 락 만료 시간(초 단위, 기본값: `60`초)을 지정합니다.
*   **`scheduler.releasedOnUnlock`** (`boolean`, 선택, 기본값: `false`): 노드가 클러스터 락(Lock)을 해제할 때 스케줄러 잡의 소유권을 자율 반납할지 여부를 설정합니다.
*   **`endpoint.mode`** (`string`, 선택): 엔드포인트 수집 방식을 지정합니다 (`auto`, `websocket`, `polling`).

#### `group` 섹션 (서버 그룹 정의)

`gateway` 모드 구동 시 Console 화면에 노드들을 그룹별 탭(Tab)으로 분리 렌더링하기 위해 그룹 정보를 정의합니다.
*   **`id`**: 그룹 식별자 (예: `backend-api`, `frontend-web`)
*   **`title`**: 콘솔 UI 탭에 출력될 그룹 이름 (예: `Backend API Service Group`)
*   **`description`**: 그룹에 대한 상세 설명

#### `node` 섹션 (개별 노드 정의)

정적으로 관리되는 노드를 선언합니다. 자율 등록(Autoscaling) 모드 구동 시에는 별도의 정적 `node` 선언 없이 노드가 자발적으로 클러스터에 조인할 수 있습니다.
*   **`id`**: 개별 노드의 고유 식별자 (예: `node01`)
*   **`group`**: 노드가 속한 그룹 ID
*   **`title`**: 콘솔 UI 노드 카드에 표시될 친숙한 노드 타이틀명
*   **`host` / `port`** (`string` / `integer`, 선택): 노드의 호스트명(미지정 시 자동 감지) 및 통신 포트 번호 (`direct` 모드 구성 시 명시 가능)
*   **`console` / `pulseInterval`** (`boolean` / `integer`, 선택): 해당 노드의 관제 콘솔 전용 여부(`false` 기본값) 및 개별 노드의 핑 주기 재정의

> 💡 **JVM 시스템 프로퍼티를 통한 노드 ID·역할 동적 주입**\
> 동일한 설정 패키지를 여러 노드에 배포할 때는 JVM 시작 옵션으로 `-Daspectow.node.id=node01`, `-Daspectow.node.group=backend-api`, `-Daspectow.node.console=true`, `-Daspectow.node.route=n0` 등을 전달해 각 인스턴스의 정체성을 선언 파일 수정 없이 동적으로 바인딩할 수 있습니다.

## 3. Console 내장 AppMon 수집 설정 (`appmon-config.apon`)

Aspectow Console에는 모니터링 엔진인 AppMon이 1급 구성 요소로 내장 통합되어 있습니다. `/config/console/appmon-config.apon`(Netty 기본, Undertow 프로필 시 `appmon-config-undertow.apon`, 운영 환경 시 `-prod.apon`) 파일에서 수집 대상 애플리케이션(`app`), 이벤트, 메트릭, 로그 및 집계 주기를 통합 관리합니다.

### APON 설정 파일 구조 예시 (`appmon-config.apon`)

```apon
# Long-Polling 설정 (WebSocket 미지원 환경)
pollingConfig: {
    pollingInterval: 3000
    sessionTimeout: 30000
}

# DB 카운터 저장 주기 (분 단위, 기본값: 5분)
counterPersistInterval: 5

# 모니터링 대상 애플리케이션 정의
app: {
    id: console
    title: Console
    event: {
        id: activity
        target: console
        pointcut: {
            +: /**
            -: /nodes/**/ping        # 내부 헬스체크 핑 요청 제외
            -: /nodes/**/polling/**  # 내부 폴링 요청 제외
        }
    }
    event: {
        id: session
        target: netty.server/console   # Undertow 프로필 시 tow.server/console
        parameters: {
            # 코드 수정 없이 세션 객체에서 사용자명을 선언적으로 추출
            usernameAttribute: USER_INFO.username
        }
    }
    log: {
        id: app
        file: console.log
        sampleInterval: 300
        lastLines: 100
    }
}
app: {
    id: console-root
    title: Root
    event: {
        id: activity
        target: root
        pointcut: {
            +: /**
            -: /nodes/**/ping
            -: /nodes/**/polling/**
        }
    }
    metric: {
        id: cpu
        title: CPU
        description: JVM 프로세스 및 시스템 CPU 사용률을 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.CpuUsageReader
        sampleInterval: 1000
        heading: true
    }
    metric: {
        id: heap
        title: Heap
        description: JVM Heap 메모리 사용량을 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.HeapMemoryUsageReader
        sampleInterval: 500
        heading: true
    }
    # Netty 서버를 사용하는 경우 (기본값)
    metric: {
        id: netty-tp
        title: Netty TP
        description: Netty 워커 스레드 풀 및 동시 요청 처리 상태를 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.netty.NettyThreadPoolMetricsReader
        target: netty.server
        sampleInterval: 30
        exportInterval: 900
        heading: true
    }
    # Undertow 서버를 사용하는 경우 (undertow 프로필 및 appmon-config-undertow.apon)
    # metric: {
    #     id: undertow-tp
    #     title: Undertow TP
    #     description: Undertow 워커 스레드 풀을 모니터링합니다.
    #     reader: com.aspectran.aspectow.appmon.engine.exporter.metric.undertow.UndertowThreadPoolMetricsReader
    #     target: tow.server
    #     sampleInterval: 500
    #     heading: true
    # }
    log: {
        id: app
        file: root.log
        sampleInterval: 300
        lastLines: 30
    }
}
```

### Console 내장 설정 포인트 및 전체 파라미터 레퍼런스

*   **프로필별 파일 분기**: `appmon-rules.xml`이 `!prod`/`prod` 및 `!undertow`/`undertow` 프로필 조합에 따라 `appmon-config.apon`, `appmon-config-prod.apon`, `appmon-config-undertow.apon`, `appmon-config-undertow-prod.apon` 중 하나를 자동 선택합니다.
*   **내부 제어 경로 제외**: `console` 및 `root` 컨텍스트의 `activity` 이벤트는 `pointcut` 블록에서 `/nodes/**/ping`, `/nodes/**/polling/**`을 제외(`-`)해 클러스터 제어 트래픽이 모니터링 수치에 섞이지 않도록 구성합니다.
*   **서버 엔진별 `session` / `metric` 타겟**: Netty 기반 기본 구성에서는 `netty.server/<contextName>`과 `NettyThreadPoolMetricsReader`를, Undertow 프로필에서는 `tow.server/<contextName>`과 `UndertowThreadPoolMetricsReader`를 지정합니다.
*   **전체 APON 스키마 및 SQL 프로파일링 명세**: `counterPersistInterval`, `pollingConfig`, `event` (`pointcut`, `profiling.sql` 포함), `metric`, `log`의 모든 세부 파라미터 및 `TracingDataSource`/`AppMonMyBatisInterceptor` 연동 방법은 **[Aspectow AppMon 구성 가이드](/ko/docs/aspectow/appmon/configuration-guide/)**를 참고하십시오.

### 3.1. 세션 사용자 추적 및 위치(국가 코드) 변환 설정

AppMon은 세션 이벤트에 대한 강력한 내장 추적 기능을 제공합니다:

*   **원격 IP 자동 추출**: WAS 전용 API에 종속되지 않고 Aspectran의 `WebUtils`를 활용하여 세션 생성 시 클라이언트 IP 주소를 안전하게 자동 추출합니다.
*   **국가 코드 변환 (`IPCountryResolver` / `MaxMindIPCountryResolver`)**: Console 활성 세션 대시보드에 클라이언트 접속 국가(ISO 2자리 코드)를 표시하려면, `appmon-rules.xml`에 `MaxMindIPCountryResolver`(GeoLite2/GeoIP2 `.mmdb` 데이터베이스 기반) 또는 커스텀 `IPCountryResolver` 구현 빈을 등록합니다:
    ```xml
    <bean class="com.aspectran.aspectow.appmon.common.support.MaxMindIPCountryResolver">
        <properties profile="dev">
            <item name="databasePath">#{basePath}/config/console/mmdb/GeoIP2-Country-Test.mmdb</item>
        </properties>
    </bean>
    ```
*   **비침투적 사용자명 추출**: `appmon-config.apon`에 `usernameAttribute: USER_INFO.username`과 같이 선언하면, 애플리케이션 코드를 전혀 수정하지 않고도 세션 내 복합 객체로부터 로그인 계정명을 자동 추출하여 실시간 모니터링 화면에 표시합니다.

## 4. 클러스터 통신 모드 선택 가이드 (Direct vs Gateway)

Aspectow Console은 사용자의 네트워크 인프라 환경과 클러스터 시스템 규모에 맞춰 가장 적합한 통신 방식을 선택할 수 있도록 두 가지 클러스터 통신 아키텍처를 제공합니다.

### Direct 통신 모드 (`mode: direct`)

Console 서버가 각 워커 노드의 IP 주소와 포트 엔드포인트로 직접 HTTP 및 WebSocket 통신을 연결하는 방식입니다.

*   **특징 및 장점**: Redis와 같은 외부 메시지 브로커를 추가로 설치할 필요가 없어 가볍고 빠르게 단일 또는 소규모 클러스터를 구축할 수 있습니다.
*   **권장 환경**: 고정 IP 환경, 단일 데이터센터 내부망, 소규모 서버군 환경에 완벽하게 부합합니다.

### Gateway 통신 모드 (`mode: gateway`)

Console과 워커 노드들이 Redis의 Pub/Sub 메시지 버스를 거쳐 관리 패킷을 안전하게 분산 교환하는 방식입니다.

*   **특징 및 장점**: 워커 노드가 방화벽 뒤에 있거나 사설 IP를 사용하더라도 연결 문제가 발생하지 않으며, 클라우드 오토스케일링(Autoscaling) 환경에서 노드가 동적으로 추가되거나 제거될 때 자율적으로 클러스터 상태를 유지합니다.
*   **권장 환경**: 쿠버네티스(Kubernetes), AWS Auto Scaling Group, 멀티 리전(Multi-region) 분산 서버군 환경에 권장됩니다.

## 5. Redis 클러스터링 설정 (`redis-dev.properties` / `redis-prod.properties`)

`gateway` 통신 모드 선택 시 메시지 브릿지로 활용되는 Redis 접속 정보는 Lettuce 기반의 표준 `RedisURI` 형식을 따르는 **`aspectow.redis.uri`**와 함께 **`aspectow.redis.timeout`**, **`aspectow.redis.pool.size`** 프로퍼티로 구성됩니다.

### 설정 프로퍼티 예시 (`redis-dev.properties` / `redis-prod.properties`)

```properties
# 개발 환경 예시 (redis-dev.properties)
aspectow.redis.uri=redis://127.0.0.1:6379/0
aspectow.redis.timeout=5s
aspectow.redis.pool.size=8

# 운영 환경 예시 (비밀번호 인증 및 DB 인덱스가 포함된 redis-prod.properties)
aspectow.redis.uri=redis://:your-redis-password@10.0.0.3:6379/5
aspectow.redis.timeout=5s
aspectow.redis.pool.size=8
```

### 파라미터 및 `aspectow.redis.uri` 작성 형식 가이드

*   **`aspectow.redis.uri`**:
    *   **기본 형식**: `redis://{host}:{port}/{dbIndex}` (예: `redis://localhost:6379/0`)
    *   **비밀번호 인증 필요 시**: `redis://:{password}@{host}:{port}/{dbIndex}` (예: `redis://:mySecretPassword@redis-server:6379/2`)
    *   **사용자 계정 및 비밀번호 포함 시**: `redis://{username}:{password}@{host}:{port}/{dbIndex}`
*   **`aspectow.redis.timeout`** (`duration`, 선택): Redis 커넥션 및 명령 타임아웃을 `"5s"`, `"5000ms"` 등의 기간 문자열로 지정합니다.
*   **`aspectow.redis.pool.size`** (`integer`, 선택): 공유 멀티플렉싱 Lettuce 커넥션 풀의 크기를 지정합니다 (기본값: `8`).

Console 및 워커 노드는 `RedisConnectionPoolConfig`를 통해 이 설정들을 파싱하고 `Lettuce` 클라이언트 커넥션 풀을 동적으로 생성하여 고성능 Pub/Sub 메시징 버스를 활성화합니다. Profile에 따라 `redis-dev.properties` 또는 `redis-prod.properties`를 지정하여 환경별로 안전하게 구분할 수 있습니다.

## 6. Console 데이터베이스 접속 및 프로필 설정 (`aspectow-console.db-*.properties`)

Aspectow Console은 관리자 계정, RBAC 권한, Vault 보안 토큰, Remember-Me 자동 로그인 영속 토큰(`asc_persistent_login`), 보안 감사 로그, 빌드 및 배포 실행 이력·로그(`asc_build_history`, `asc_build_log`), 내장 AppMon의 5분/시간/일/월/년 사전 집계(Pre-aggregation) 통계, 전역 시스템 설정(`asc_system_setting`), 그리고 사용자별 알림 수신 설정(`asc_user_notification_setting`), 단말기 푸시 구독(`asc_push_subscription`), 인앱 알림 이력(`asc_notification_history`), 클러스터 전역 VAPID 키 쌍(`asc_vapid_key`)을 데이터베이스에 보관합니다.

### 6.1. 클러스터 환경에서의 데이터베이스 아키텍처 원칙 (Shared Database Architecture)

Aspectow Console이 관리하는 메타데이터(계정, 권한, 감사 이력, 분산 빌드 로그 등)는 **클러스터 전체의 단일 상태(Cluster-wide State)**를 나타냅니다. 따라서 Aspectow Console은 **클러스터 내 모든 노드가 단일한 "공유 데이터베이스(Shared Database)"를 바라보는 환경을 표준 아키텍처(Standard Architecture)**로 전제합니다.

*   **분산 자율 영속화 (Decentralized Persistence)**: 공유 DB 환경에서는 각 노드가 자신이 실행한 빌드/배포 작업의 시작과 종료, 콘솔 로그, SHA-256 무결성 해시를 자신의 로컬 트랜잭션으로 직접 공유 DB에 기록(`startAudit` / `completeAudit`)합니다.
*   **단일 진실 공급원 (Single Source of Truth)**: 관리자가 로드밸런서를 통해 임의의 노드에 접속하거나 특정 노드가 재기동되더라도, 모든 화면과 REST/WebSocket 엔드포인트는 항상 공유 DB로부터 최신 클러스터 상태와 이력을 일관되게 조회합니다.

### 6.2. 기본 프로필 및 H2 내장 DB 설정

기본 구성(`aspectran-config.apon`)에서는 내장 `h2` 프로필이 디폴트(`profiles.base: h2`)로 활성화되어 있어, 별도의 RDBMS 설치 없이도 즉시 개발 및 시연 환경을 구동할 수 있습니다.

#### 단일 머신 다중 노드 개발 환경에서의 H2 공유 DB 구성 (`AUTO_SERVER=TRUE`)

단일 개발 머신에서 여러 개의 Aspectran 노드를 동시에 구동할 때, 별도의 독립 H2 Server 데몬을 설치하지 않고도 모든 노드가 동일한 H2 데이터베이스 파일을 공유할 수 있도록 내장 `aspectow-console.db-h2.properties`에 **`MODE=MariaDB;AUTO_SERVER=TRUE`**와 초기 스키마 자동 실행(`INIT=RUNSCRIPT FROM 'classpath:com/aspectran/aspectow/console/config/db/aspectow-console-creation.sql'`)이 기본 포함되어 있습니다.

H2의 임베디드 파일 모드는 단일 JVM의 독점 파일 락(Lock)을 요구하지만, `AUTO_SERVER=TRUE`를 통해 가장 먼저 기동된 노드가 내장 TCP 통신 채널을 자동으로 개방하여 이후 기동되는 다른 노드들이 동일한 H2 DB 파일에 동시 접속하여 읽기/쓰기를 수행할 수 있습니다.

```properties
# Console 모듈 내장 H2 기본 프로퍼티 경로 변수 (aspectow.console.config.db.h2.path)
aspectow.console.config.db.h2.path=~/aspectow-console

# 사용자 오버라이드 파일(/config/console/aspectow-console.db-h2.properties)을 통한 경로 커스터마이징 예시
aspectow.console.config.db.h2.path=%{system:aspectow.console.config.db.h2.path_explicit:~/aspectow-console}
```

### 6.3. RDBMS 변경 및 접속 프로퍼티 구성

`h2` 대신 외부 엔터프라이즈 데이터베이스(`mariadb`, `mysql`, `postgresql`, `oracle` — Supabase는 `postgresql` 프로필과 `aspectow-console.db-supabase.properties` 사용)를 연동하려면, 해당 DB 프로필을 활성화하고 접속 정보를 JVM 시스템 프로퍼티로 전달하거나 프로젝트의 `/config/console/` 디렉토리에 오버라이드 파일(예: **`aspectow-console.db-mariadb.properties`**)을 배치합니다.

`console` 모듈에 내장된 `db.xml`의 `consoleDBProperties` 빈은 활성 DB 프로필에 맞춰 `classpath:` 기본 설정 → `*.system.properties` → `/config/console/` 사용자 오버라이드 파일 순으로 자동 병합 로딩합니다.

```xml
<!-- 내장 db.xml의 로드 구조 예시 -->
<bean id="consoleDBProperties" class="com.aspectran.core.support.PropertiesFactoryBean">
    <properties profile="mariadb">
        <item name="locations" type="array">
            <value>classpath:com/aspectran/aspectow/console/config/db/aspectow-console.db-mariadb.properties</value>
            <value>classpath:com/aspectran/aspectow/console/config/db/aspectow-console.db-mariadb.system.properties</value>
            <value>/config/console/aspectow-console.db-mariadb.properties</value>
        </item>
    </properties>
</bean>
```

#### MariaDB 접속 프로퍼티 작성 예시 (`/config/console/aspectow-console.db-mariadb.properties`)

```properties
driver=org.mariadb.jdbc.Driver
url=jdbc:mariadb://127.0.0.1:3306/aspectow_console?characterEncoding=UTF-8
username=console_user
password=ENC(EncryptedPasswordHere)
```

#### 시스템 속성(System Property) 전달 구동

내장 `*.system.properties`가 `%{system:...}` 표현식을 미리 바인딩하고 있으므로, 파일 수정 없이도 Java 실행 시 시스템 속성만으로 DB 프로필 및 접속 정보를 즉시 전환할 수 있습니다.

```bash
# MariaDB 연동 구동 예시
-Daspectran.profiles.base.console=mariadb -Daspectow-console.db-mariadb.url=jdbc:mariadb://127.0.0.1:3306/aspectow_console -Daspectow-console.db-mariadb.username=console_user -Daspectow-console.db-mariadb.password=your-password
```

## 7. Aspectran XML 룰 및 빈 구성 (`console-rules.xml`, `node-rules.xml`, `appmon-rules.xml`)

Aspectow Console 환경에서는 모듈화된 규칙 구성을 위해 최상위 콘솔 규칙 파일(`console-rules.xml`)을 중심으로 노드 제어 규칙(`node-rules.xml`)과 AppMon 모니터링 규칙(`appmon-rules.xml`)을 조화롭게 캡슐화합니다.

### 7.1. 최상위 콘솔 통합 룰 (`console-rules.xml`)

`console-rules.xml`은 Console 환경의 제어 룰들과 전역 환경 프로퍼티를 하나로 묶어 제공하는 대표 규칙 파일입니다. 노드 제어 규칙(`node-rules.xml`), AppMon 모니터링 규칙(`appmon-rules.xml`), 알림 및 Web Push 규칙(`notification-rules.xml`)을 하위로 어펜드(`<append>`)하여 포함하며, 콘솔 전역 환경 변수를 `<environment>` 블록을 통해 선언적으로 구성합니다.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <!-- 콘솔 전역 환경 프로퍼티 구성 -->
    <environment>
        <!-- 자동 로그인(Remember-Me) 활성화 여부 (boolean 또는 string 지원, 기본값: false) -->
        <property name="aspectow.console.auth.rememberMe.enabled" valueType="boolean">true</property>
        <!-- 자동 로그인 토큰 유효 기간 (초 단위 정수 또는 "30d", "7d", "24h" 등의 기간 문자열 지원, 기본값: 30일) -->
        <property name="aspectow.console.auth.rememberMe.tokenValiditySeconds">30d</property>
        <!-- 로그인 화면에서 메인 포털로 복귀할 링크 URL -->
        <property name="aspectow.console.portalUrl">%{system:aspectow.console.portalUrl}</property>
    </environment>

    <!-- 노드 관리 및 제어 룰 포함 -->
    <append file="/config/console/node-rules.xml"/>

    <!-- 내장 AppMon 모니터링 룰 포함 -->
    <append file="/config/console/appmon-rules.xml"/>

    <!-- 실시간 알림 및 Web Push 룰 포함 -->
    <append file="/config/console/notification-rules.xml"/>

</aspectran>
```

#### 콘솔 환경 프로퍼티 상세 명세

*   **`aspectow.console.auth.rememberMe.enabled`** (`boolean` 또는 `string`, 선택 사항):
    *   **설명**: 로그인 화면에서 사용자의 로그인 상태를 장기 유지하는 Remember-Me(자동 로그인) 기능의 활성화 여부를 결정합니다.
    *   **타입 지원**: `valueType="boolean"`을 지정하여 `<property ... valueType="boolean">true</property>` 형태로 지정하거나, 일반 문자열 `<property ...>true</property>` 형태로 지정할 수 있습니다.
    *   **기본 동작**:
        *   속성이 지정되지 않은 경우(기본값): 일반 프로덕션 환경에서는 보안을 위해 자동으로 **`false`**로 비활성화됩니다.
        *   단, 시연 및 테스트 편의를 위해 `demo` 프로파일이 활성화된 환경에서는 별도 설정이 없더라도 자동으로 **`true`**로 동작합니다.
    *   **보안 특성**: 활성화 시 단순 쿠키 방식이 아닌 데이터베이스 기반 Persistent Token Rotation(토큰 순환) 및 토큰 탈취 감지, IP/User-Agent 바인딩 메커니즘(`asc_persistent_login`)이 작동합니다.
*   **`aspectow.console.auth.rememberMe.tokenValiditySeconds`** (`integer` 또는 `string`, 선택 사항):
    *   **설명**: Remember-Me 인증 토큰의 유효 기간을 설정합니다. 브라우저 쿠키의 `Max-Age` 속성 및 DB 토큰 만료 판정 기준 시간으로 함께 적용됩니다. (별칭 `aspectow.console.auth.rememberMe.tokenValidity`도 함께 인식됩니다.)
    *   **유연한 포맷 지원 (`DurationUtils`)**:
        *   **기간 표현식 문자열**: Aspectran의 `DurationUtils` 유틸리티를 통해 `"30d"`(30일), `"7d"`(7일), `"24h"`(24시간), `"1800s"`(1800초)와 같이 사람이 읽기 쉬운 직관적인 기간 문자열을 직접 지정할 수 있습니다.
        *   **초 단위 정수**: 단위 없이 숫자만 입력(`2592000`)하거나 `valueType="int"`로 정수형을 지정할 경우 초(Seconds) 단위로 자동 해석됩니다.
    *   **기본값**: 미설정 시 **`30d`** (30일 = `2,592,000`초)가 기본 적용됩니다.
*   **`aspectow.console.portalUrl`** (`string`, 선택 사항):
    *   **설명**: 독립 포털이나 외부 대시보드가 존재하는 환경에서, 로그인 화면 하단에 표시되는 "Back to Main" 링크의 대상 URL을 지정합니다.
    *   **표현식 지원**: `%{system:aspectow.console.portalUrl}`과 같이 시스템 프로퍼티나 환경 변수 표현식을 사용하여 배포 환경별로 동적 주입할 수 있습니다. 설정값이 비어 있거나 누락된 경우 해당 링크는 UI 화면에 노출되지 않습니다.

`aspectran-config.apon`에는 `/config/console/console-rules.xml` 하나만 명시하면 노드 관리, AppMon 모니터링 컴포넌트, 실시간 알림 시스템, 그리고 콘솔 전역 환경 프로퍼티가 함께 일괄 로드됩니다.

### 7.2. 노드 관리 및 제어 룰 (`node-rules.xml`)

노드 관리자와 원격 제어 매니저들은 `node-rules.xml`을 통해 Aspectran 빈(Bean)으로 활성화됩니다.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <!-- 노드 및 클러스터 APON 설정 파일 로더 -->
    <bean class="com.aspectran.aspectow.node.config.NodeConfigResolver">
        <property name="configLocation">/config/console/node-config.apon</property>
    </bean>

    <!-- Redis 커넥션 풀 설정 -->
    <bean id="redisConnectionPoolConfig" class="com.aspectran.aspectow.node.redis.RedisConnectionPoolConfig">
        <argument>
            <bean class="com.aspectran.core.support.PropertiesFactoryBean">
                <properties>
                    <item name="ignoreInvalidResource" valueType="boolean">false</item>
                </properties>
                <properties profile="prod">
                    <item name="locations" type="array">
                        <value>/config/console/redis-prod.properties</value>
                    </item>
                </properties>
                <properties profile="!prod">
                    <item name="locations" type="array">
                        <value>/config/console/redis-dev.properties</value>
                    </item>
                </properties>
            </bean>
        </argument>
    </bean>

    <!-- 노드 관리자 팩토리 빈 -->
    <bean id="nodeManager" class="com.aspectran.aspectow.node.manager.NodeManagerFactoryBean" lazyDestroy="true">
        <property name="redisConnectionPoolConfig">#{redisConnectionPoolConfig}</property>
    </bean>

    <!-- 원격 노드 제어 매니저 -->
    <bean id="remoteNodeManager" class="com.aspectran.aspectow.node.management.nodes.RemoteNodeManager"/>

    <!-- 원격 명령 제어 매니저 -->
    <bean id="remoteCommandManager" class="com.aspectran.aspectow.node.management.commands.RemoteCommandManager"/>

    <!-- 원격 스케줄러 제어 매니저 -->
    <bean id="remoteSchedulerManager" class="com.aspectran.aspectow.node.management.scheduler.RemoteSchedulerManager"/>

</aspectran>
```

이 빈 구성을 통해 `RemoteNodeManager`, `RemoteCommandManager`, `RemoteSchedulerManager`가 활성화되어 콘솔 웹 화면의 요청을 노드 메시지 버스 및 비동기 처리 파이프라인으로 매끄럽게 연결합니다.

### 7.3. 내장 AppMon 모니터링 룰 (`appmon-rules.xml`) 및 독립 구동

Console에 내장 탑재된 AppMon 모니터링 엔진은 `appmon-rules.xml`을 통해 실행 프로필(`!prod`/`prod`)과 서버 엔진(`!undertow`/`undertow`) 조합에 맞춰 적절한 APON 수집 설정 경로를 동적으로 로드합니다.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <bean class="com.aspectran.aspectow.appmon.engine.config.AppMonConfigResolver">
        <!-- Netty (기본값) -->
        <properties profile="(!prod, !undertow)">
            <item name="configLocation">/config/console/appmon-config.apon</item>
        </properties>
        <properties profile="(prod, !undertow)">
            <item name="configLocation">/config/console/appmon-config-prod.apon</item>
        </properties>

        <!-- Undertow -->
        <properties profile="(!prod, undertow)">
            <item name="configLocation">/config/console/appmon-config-undertow.apon</item>
        </properties>
        <properties profile="(prod, undertow)">
            <item name="configLocation">/config/console/appmon-config-undertow-prod.apon</item>
        </properties>
    </bean>

    <!-- MaxMind GeoIP2 국가 코드 해석기 빈 등록 (선택 사항) -->
    <bean class="com.aspectran.aspectow.appmon.common.support.MaxMindIPCountryResolver">
        <properties profile="dev">
            <item name="databasePath">#{basePath}/config/console/mmdb/GeoIP2-Country-Test.mmdb</item>
        </properties>
    </bean>

</aspectran>
```

#### 독립형 AppMon (Standalone AppMon) 구동 방식과의 차이점
* **Aspectow Console 환경**: `console-rules.xml`을 사용하여 노드 제어 기능(`node-rules.xml`)과 AppMon 모니터링 기능(`appmon-rules.xml`)을 동시에 활성화합니다.
* **Console 없는 독립형 AppMon 환경**: Console UI 컨텍스트 없이 순수 모니터링 수집 노드로 구동할 경우 `console-rules.xml` 없이 **`appmon-rules.xml`만 단독으로 지정하여 실행**함으로써 자원 소모를 최소화하고 가볍게 구동할 수 있습니다. 단독 모드의 디렉토리 구성(`/config/appmon/`)과 실행 프로필(`appmon.standalone`) 설정은 **[Aspectow AppMon 구성 가이드](/ko/docs/aspectow/appmon/configuration-guide/)**를 참고하십시오.

### 7.4. 실시간 알림 및 Web Push 룰 (`notification-rules.xml`)

`notification-rules.xml`은 콘솔 내 실시간 인앱 알림, SSE 포그라운드 동기화, W3C 표준 Web Push 통신, 다중 노드 클러스터 경보 평가기(`MonitoringAlertEvaluator`)의 라이프사이클 및 환경 속성을 선언적으로 관장하는 전용 규칙 파일입니다.

노드 관리자의 아키텍처 패턴을 따라 알림 관련 핵심 빈들을 패키지 컴포넌트 자동 스캔(`@Component`)에 의존하지 않고, XML 규칙 파일에서 선언적으로 정의하여 엔터프라이즈 환경에서의 선별적 기능 추가/삭제를 완벽히 지원합니다.

#### XML 규칙 파일 정의 예시 (`/config/console/notification-rules.xml`)

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <environment>
        <!-- 알림 시스템 전체 활성화 여부 (헤더 🔔 버튼, 인앱 이력, 백그라운드 감시 전체) -->
        <property name="aspectow.console.notification.enabled" valueType="boolean">true</property>
        <!-- 포그라운드 SSE 실시간 알림 및 멀티 탭 미확인 카운트 동기화 활성화 여부 -->
        <property name="aspectow.console.notification.sse.enabled" valueType="boolean">true</property>
        <!-- 외부 Web Push 발송 활성화 여부 (방화벽/폐쇄망 환경 시 false로 설정하여 FCM/APNs 통신 차단) -->
        <property name="aspectow.console.notification.webPush.enabled" valueType="boolean">true</property>
        <!-- VAPID JWT 토큰 연락처 Subject (RFC 8292 표준 mailto: 또는 https: URI) -->
        <property name="aspectow.console.notification.webPush.subject">mailto:admin@aspectran.com</property>
    </environment>

    <!-- 외부 브라우저 Web Push 암호화 및 HTTP/2 발송 전담 매니저 -->
    <bean id="webPushManager" class="com.aspectran.aspectow.console.notification.WebPushManager"/>

    <!-- 인앱 알림 DB 이력 저장, 사용자 설정 관리 및 비동기 디스패치 통합 서비스 -->
    <bean id="notificationService" class="com.aspectran.aspectow.console.notification.NotificationServiceImpl"/>

    <!-- 시스템 모니터링 경보 평가기 (노드 상태 및 리소스 임계치 감시 스케줄러) -->
    <bean id="monitoringAlertEvaluator" class="com.aspectran.aspectow.console.notification.alert.MonitoringAlertEvaluator"/>

</aspectran>
```

#### 환경 프로퍼티 상세 명세

*   **`aspectow.console.notification.enabled`** (`boolean`, 선택 사항):
    *   **설명**: 상단 네비게이션 헤더의 알림 벨(🔔) 버튼, 알림 센터 모달, 인앱 알림 DB 이력 적재 및 백그라운드 리소스 감시 스케줄러를 포함한 알림 시스템 전체의 활성화 여부를 결정합니다.
    *   **명시적 활성화 정책 (Safe by Default / Opt-in)**: 속성이 설정되지 않았을 때의 기본값(defaultValue)은 **`false`**로 안전하게 잠겨 있습니다. 속성에 `true`를 명시한 경우에만 알림 컴포넌트들이 활성화되어, 설정 파일 누락 시 예기치 않은 스레드 생성이나 네트워크 접근을 원천 차단합니다.
    *   **화면 연동**: `false`이거나 규칙 파일이 제외된 경우, 서버사이드 Thymeleaf 템플릿(`default.html`) 단계에서 🔔 버튼과 `#notificationModal` 마크업 자체를 렌더링하지 않으며, 클라이언트 자바스크립트(`notification-client.js`)도 즉시 실행을 중단(Graceful exit)합니다.
*   **`aspectow.console.notification.sse.enabled`** (`boolean`, 선택 사항):
    *   **설명**: 포그라운드에서 브라우저를 열어둔 상태일 때 Server-Sent Events(SSE)를 통해 신규 알림을 즉시 푸시하고 열린 브라우저 탭 간 읽음 상태를 실시간 동기화하는 기능의 활성화 여부를 결정합니다.
    *   **기본값**: `notification.enabled=true`일 때 별도 미지정 시 기본값은 **`true`**입니다(필요 시 `false`로 명시하여 SSE 연결만 끌 수 있음).
*   **`aspectow.console.notification.webPush.enabled`** (`boolean`, 선택 사항):
    *   **설명**: 브라우저/OS 제조사 푸시 서버(Google FCM `fcm.googleapis.com`, Apple APNs `web.push.apple.com`, Mozilla Autopush 등)로의 비동기 HTTP/2 푸시 메시지 발송 기능 활성화 여부를 결정합니다. 기본값은 **`false`**입니다.
    *   **선택적 비활성화 (Selective Web Push Disable)**: 이 속성을 `false`로 설정하면 외부 인터넷 푸시 전송 비동기 작업만 안전하게 건너뛰며(Skip), 내부망 환경에서의 인앱 알림(헤더 벨 뱃지, 미확인 카운트, 모달 알림 내역 DB 저장 및 포그라운드 SSE 스트림)은 100% 정상 작동합니다.
*   **`aspectow.console.notification.webPush.subject`** (`string`, 선택 사항):
    *   **설명**: RFC 8292 VAPID 표준 규격에 따라 푸시 서비스 사업자(FCM, APNs 등)에 웹 서버 관리자 연락처를 알리는 Subject URI입니다.
    *   **형식**: `mailto:admin@example.com` 형태의 이메일 URI 또는 `https://example.com/contact` 형태의 HTTPS URL을 지정합니다.

#### 엔터프라이즈 폐쇄망 대응 2단계 계층적 비활성화 모델

보안 규정상 외부 인터넷(포트 443) 아웃바운드가 차단된 금융권, 공공기관 폐쇄망 환경에서는 `notification-rules.xml`의 빈 선언 및 환경 프로퍼티 조합을 통해 유연하게 운영 모드를 전환할 수 있습니다:

| 운영 모드 | `webPushManager` | `notificationService` | `monitoringAlertEvaluator` | `sse.enabled` | `webPush.enabled` | 동작 상세 명세 |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **모든 기능 활성화 (기본)** | O | O | O | `true` | `true` | Web Push + SSE 실시간 동기화 + 인앱 알림 + 모니터링 경보 전체 정상 작동 |
| **인앱 알림 전용 (폐쇄망/방화벽)** | **제거** (또는 유지) | O | O | `true` | **`false`** | 외부 푸시 서버 전송만 Skip, 콘솔 화면 🔔 뱃지/SSE/모달 내역 및 리소스 경보는 정상 작동 |
| **모니터링 경보만 제외** | O | O | **제거** | `true` | `true` | 주기적 CPU/메모리 감시 스레드 Off, 빌드/배포/스케줄러/보안 알림만 수신 |
| **알림 기능 전체 완전 비활성화** | **제거** | **제거** | **제거** | **`false`** | **`false`** | 알림 시스템 완전 Off. 헤더 🔔 버튼 미노출, 백그라운드 스레드 풀 및 SSE 연결 생성 안 됨 |
