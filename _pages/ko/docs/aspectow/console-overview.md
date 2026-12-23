---
title: Aspectow Console 개요 및 통합 아키텍처
subheadline: Aspectow Console
mermaid: true
---

Aspectow Console은 Aspectran 기반 애플리케이션 서버 생태계의 분산 노드 클러스터, 스케줄러, 실시간 모니터링, 빌드 및 배포 파이프라인, 보안 Vault 및 런타임 진단 도구를 중앙에서 통합 제어하는 차세대 엔터프라이즈 관제 플랫폼입니다.

## 1. Aspectow Console의 탄생 배경과 핵심 비전

### 엔터프라이즈 분산 환경의 도전 과제

현대의 엔터프라이즈 웹 애플리케이션 환경은 단일 모놀리식 서버 중심에서 수십, 수백 개의 마이크로서비스 및 분산 인스턴스(Node Cluster) 환경으로 급격히 진화했습니다. 이러한 대규모 분산 환경에서는 개별 서버의 힙 메모리와 CPU 사용량을 단순 모니터링하는 것만으로는 안정적인 서비스 연속성을 보장할 수 없습니다.

실제 프로덕션 환경의 운영팀은 다음과 같은 복합적인 과제에 끊임없이 직면합니다:

*   **관측성과 제어성의 분리**: 모니터링 대시보드(APM)를 통해 장애 징후를 발견하더라도, 문제 해결을 위해 별도의 터미널(SSH)을 열고 개별 서버에 직접 접속하여 프로세스를 재기동하거나 로그를 확인해야 하는 컨텍스트 스위칭(Context Switching) 오버헤드.
*   **분산 스케줄러의 통제 불능**: 여러 노드에 걸쳐 동작하는 복잡한 배치 스케줄러 작업들의 실행 상태, 실패 이력, 동시 실행 여부를 실시간으로 추적하고 필요 시 특정 잡을 안전하게 일시 정지(Pause)하거나 수동 재실행할 수 있는 중앙 제어점의 부재.
*   **보안 자격증명 및 설정 불일치**: 데이터베이스 접속 비밀번호, 외부 연동 API 키, 암호화 마스터 키 등의 민감 정보가 각 노드의 설정 파일에 평문으로 분산 보관되어 보안 감사에 취약하고 변경 관리가 어려운 점.
*   **분산 빌드 및 배포 이력 관리**: 클러스터 내 특정 노드들에 수행된 핫픽스 빌드, 배포 스크립트 실행 이력, 실행 당시의 Git 커밋 해시 및 콘솔 로그의 체계적인 추적 부재.

### Observability(관측성)와 Controllability(제어성)의 결합

Aspectow Console은 이러한 엔터프라이즈 인프라 운영의 고질적인 분절성을 해결하기 위해 탄생했습니다.

과거에는 모니터링 기능이 `Aspectow AppMon`이라는 전용 솔루션으로 제공되었습니다. 하지만 진정한 엔터프라이즈 관제는 시스템 상태를 '보는 것(Observability)'을 넘어, 발견된 문제에 즉각적으로 '개입하고 통제하는 것(Controllability)'이 유기적으로 결합되어야 합니다.

Aspectow Console은 기존 AppMon의 검증된 고성능 실시간 모니터링 엔진을 1급 구성 요소(First-class Citizen)로 내부에 완전 통합하는 동시에, 분산 노드 라이프사이클 제어, 원격 명령 센터, 분산 빌드 및 배포 오케스트레이션, 보안 Vault 자산 금고, 런타임 프레임워크 진단, 그리고 세밀한 RBAC 거버넌스를 하나의 매끄러운 단일 웹 콘솔 인터페이스로 완성한 **차세대 엔터프라이즈 통합 관리 플랫폼**입니다.

## 2. 시스템 아키텍처 및 핵심 설계 원칙

Aspectow Console은 특정 벤더에 종속되지 않는 고가용성 분산 아키텍처를 구현하기 위해 다음과 같은 4대 핵심 설계 원칙을 준수합니다.

### 2.1. 노드 내장형 관제 아키텍처 (Self-Contained Every-Node Console Architecture)

기존 레거시 WAS 솔루션(예: WebLogic, WebSphere)의 경우 클러스터 관리를 위해 별도의 무거운 중앙 관리 서버(Admin Server / DMGR)를 반드시 구축해야 했습니다. 이 구조는 중앙 관리 서버 장애 시 클러스터 전체의 관제 기능이 마비되는 **단일 장애점(SPOF, Single Point of Failure)**을 안고 있었습니다.

Aspectow Console은 이러한 구조적 한계를 극복하기 위해 **노드 내장형 관제 아키텍처**를 채택합니다:

*   **단일 코드베이스 및 프로필 제어**: 모든 Aspectow 서버 노드는 태생적으로 관제 콘솔 모듈을 내장하고 있습니다. 별도의 콘솔 전용 바이너리를 배포할 필요 없이 실행 프로필(`console.ui` 내장 UI 또는 외부 `/webapps/console`을 사용하는 `console.custom-ui`) 활성화 여부에 따라 완전한 웹 관제 콘솔 서버로 동작하며, UI 프로필을 제외하면 콘솔 웹 화면이 없는 Headless 워커 노드(`*-context-console-headless.xml`)로 즉시 구동됩니다.
*   **SPOF 없는 고가용성 관제**: 특정 노드가 다운되더라도 클러스터 내 살아있는 다른 정상 노드의 웹 인터페이스에 접속하면 동일한 클러스터 상태를 즉시 모니터링하고 제어할 수 있습니다.
*   **초저지연 로컬 데이터 버스**: 콘솔과 서버 엔진이 동일 JVM 메모리 내에서 유기적으로 맞물려 구동되므로, 원격 API 호출에 따른 네트워크 오버헤드 없이 초고속 진단과 메트릭 수집이 가능합니다.

### 2.2. 공유 데이터베이스 기반 단일 상태 관리 (Shared Database Architecture)

Aspectow Console이 다루는 모든 메타데이터(관리자 계정, RBAC 권한, Vault 암호화 자산, Remember-Me 토큰, 분산 빌드 이력 및 감사 로그, 보안 감사 이력, 클러스터 전역 리소스 임계치 정책(`asc_system_setting`), 사용자별 알림 수신 설정 및 기기 푸시 구독 정보, 인앱 알림 내역, 클러스터 전역 VAPID 키 쌍 등)는 **클러스터 전체의 단일 상태(Cluster-wide State)**를 나타냅니다.

따라서 Aspectow Console은 클러스터 내 모든 노드가 단일한 "공유 데이터베이스(Shared Database)"를 바라보는 환경을 표준 아키텍처로 전제합니다:

*   **분산 자율 영속화 (Decentralized Persistence)**: 각 노드는 원격 빌드 실행, 노드 상태 변경, 사용자 감사 로그, 실시간 경보 발생 시의 인앱 알림 이력 등을 중앙 관리자 경유 없이 자신의 로컬 트랜잭션을 통해 공유 DB에 직접 기록합니다.
*   **단일 진실 공급원 (Single Source of Truth)**: 관리자가 로드밸런서를 통해 임의의 노드에 접속하거나 특정 노드가 재기동되더라도, 모든 화면과 REST/WebSocket/SSE 엔드포인트는 항상 공유 DB로부터 최신의 클러스터 상태와 이력을 일관되게 조회합니다.
*   **무설정 클러스터 VAPID 키 동기화**: Web Push 표준 통신에 필요한 VAPID 암호화 키 쌍을 최초 기동 노드가 자동 생성하여 공유 DB(`asc_vapid_key`)에 영속화하고 로컬 파일(`vapid-key.properties`) 백업을 병행 유지하므로, 모든 클러스터 노드가 별도의 키 복사나 수동 설정 없이 100% 동일한 키를 공유하여 인증 불일치(`401 Unauthorized`)를 원천 방지합니다.
*   **다양한 RDBMS 지원**: H2(`AUTO_SERVER=TRUE` 기반 로컬 다중 노드 공유 포함), MariaDB, MySQL, Oracle, PostgreSQL을 공식 지원하며, 각 DB별 최적화된 DDL 스키마와 MyBatis 매퍼가 내장되어 있습니다.

### 2.3. 계층별 시스템 구조 (System Architecture Diagram)

Aspectow Console은 프론트엔드 인터페이스부터 데이터베이스 및 메시징 버스까지 모듈화된 5계층 아키텍처로 구성되어 있습니다.

```mermaid
graph TD
    subgraph UI ["1. Presentation Layer (Console Web UI & PWA)"]
        HTML["Thymeleaf SSR + Vue 3 SPA & Bootstrap 5 UI"]
        WSClient["WebSocket / Long-Polling / SSE Client Stream"]
        PWA["PWA Service Worker (sw.js & Web Push)"]
    end

    subgraph Security ["2. Security & Interceptor Layer"]
        WebSec["web-security.xml (Security Headers & CSP)"]
        UserAuth["UserAuthAspect (Session & Auto-Login)"]
        AccessCtrl["AccessControlAspect (RBAC & IpBindingMode)"]
        RememberMe["RememberMeService (Token Rotation & Theft Detection)"]
    end

    subgraph Core ["3. Core Control & Diagnostics Engine"]
        NodeMgr["RemoteNodeManager (Node Status & Lifecycle)"]
        CmdMgr["RemoteCommandManager (Daemon CLI & RPC)"]
        BuildMgr["RemoteBuildDeployManager (Build & Detached Restart)"]
        SchedMgr["RemoteSchedulerManager (Distributed Jobs & Logs)"]
        AppMonEngine["AppMon Observability Engine (Embedded)"]
        VaultMgr["VaultService & Encryption Tool"]
        NotifMgr["NotificationService, SSE & WebPushManager"]
        Diagnostics["Framework Diagnostics & Developer Tools"]
    end

    subgraph Cluster ["4. Cluster Messaging & Communication Layer"]
        DirectBridge["Direct Mode (Browser Direct WS / Polling)"]
        GatewayBridge["Gateway Mode Bridge (Redis Pub/Sub Bus)"]
    end

    subgraph Persistence ["5. Shared Persistence & State Layer"]
        DB[("Shared Database\n(H2, MariaDB, MySQL, PostgreSQL, Oracle)")]
        RedisPool[("Redis Message Broker\n(Lettuce Connection Pool)")]
    end

    HTML --> WebSec
    WebSec --> UserAuth
    WSClient --> AccessCtrl
    PWA --> NotifMgr
    UserAuth --> RememberMe
    AccessCtrl --> Core

    UI -.->|mode: direct| DirectBridge
    DirectBridge -.-> DirectNodes["Worker Nodes (Direct Endpoint)"]

    NodeMgr --> GatewayBridge
    CmdMgr --> GatewayBridge
    BuildMgr --> GatewayBridge
    SchedMgr --> GatewayBridge

    GatewayBridge --> RedisPool
    RedisPool -.-> GatewayNodes["Worker Nodes (Dynamic Autoscaling)"]

    Core --> DB
    RememberMe --> DB
```

### 2.4. 유연한 클러스터 통신 모드 (`direct` vs `gateway`)

네트워크 토폴로지와 인프라 규모에 최적화할 수 있도록 두 가지 클러스터 통신 파이프라인을 지원합니다.

*   **Direct 통신 모드 (`mode: direct`)**:
    *   `node-config-direct.apon`에 정적으로 선언된 각 노드의 호스트 및 포트로 **브라우저 클라이언트(`ConsoleClient`)가 직접 WebSocket(`/nodes/{nodeId}/websocket/{token}`) 또는 Long-Polling 연결을 수립**합니다.
    *   외부 메시지 브로커(Redis) 설치가 불필요하여 단일 머신, 사내 고정 IP 온프레미스 인프라, 소규모 서버군에 가장 경제적이고 직관적입니다. (단, 다중 노드 간 서버 측 원격 릴레이 기반의 일괄 제어·원격 빌드 배포·분산 잡 락 등은 Redis를 사용하는 `gateway` 모드에서 지원됩니다.)
*   **Gateway 통신 모드 (`mode: gateway`)**:
    *   고성능 Lettuce 비동기 커넥션 풀 기반의 Redis Pub/Sub 메시지 버스를 메시징 백본으로 활용합니다(`NodeMessagePublisher` / `NodeMessageSubscriber`, `ClusterEventSubscriber`).
    *   콘솔 서버가 게이트웨이 역할을 수행하므로 워커 노드가 방화벽, 사설 NAT 서브넷 뒤에 있거나 동적 IP를 사용하는 환경에서도 아웃바운드 Redis 연결만으로 완벽한 원격 제어·노드 자동 등록·분산 스케줄러 락(`RedisScheduledJobLockProvider`)이 가능합니다.
    *   쿠버네티스 파드(Kubernetes Pod)나 AWS Auto Scaling Group과 같이 노드가 동적으로 생성·소멸되는 클라우드 네이티브 환경에 필수적인 통신 모드입니다.

## 3. 주요 기능 영역별 심층 아키텍처

Aspectow Console은 운영자가 서버 생태계를 종합적으로 관제할 수 있도록 8대 핵심 기능 영역을 제공합니다.

### 3.1. 클러스터 노드 라이프사이클 관리 (Node Management)

클러스터에 참여한 모든 노드의 실시간 생존 상태와 가동 현황을 중앙에서 한눈에 파악하고 통제합니다.

*   **실시간 Heartbeat 감시**: `NodeReporter`가 주기적(기본 `10초`, `pulseInterval: 10000ms`, 타임아웃 기본 `60초`)으로 Redis 레지스트리에 발송하는 펄스(Pulse) 패킷과 브라우저 클라이언트의 WebSocket Ping(기본 `50초`)을 통해 노드의 가동 상태(`LIVE`, `PAUSED`, `STOPPING`, `DEAD`)를 실시간 진단합니다.
*   **노드 프로필 및 컨텍스트 전환**: 각 노드의 고유 ID, 타이틀, 호스트 주소, 서비스 포트, 소속 그룹(`gateway` 모드), 콘솔 전용 노드(`console`) 여부를 카드 UI로 표시하며, 개별 노드에서 즉시 **AppMon Metrics 팝업**, **원격 명령 센터**, **빌드 감사 이력 팝업**으로 연동됩니다. (OS, Java 런타임, JVM 상세 스펙은 원격 명령 `sysinfo` 및 AppMon 메트릭에서 조회합니다.)
*   **정밀 라이프사이클 제어 (`ClusterActivity`)**:
    *   **Restart Service (Hot)**: JVM 프로세스를 종료하지 않고 `ActivityContext`를 재생성하여 애플리케이션 빈 규칙과 클래스를 핫 리로드(Hot Reload).
    *   **Restart Server (Cold)**: `DetachedRestartRunner`를 통해 `daemon.sh`/`service.sh restart`를 독립 OS 프로세스 그룹(`nohup` / `cmd.exe start`)으로 실행하여 데몬 프로세스 전체를 안전하게 콜드 재기동하고 `/cluster/build/health/{nodeId}` 헬스체크로 복구 완료(`LIVE`)를 자동 추적.
    *   **Pause / Resume**: `console` 컨텍스트를 제외한 웹 서비스의 신규 요청 인입 및 백그라운드 처리를 일시 정지하거나 정상 재개.
    *   **Bulk Action**: 전체 또는 그룹/개별 노드를 다중 선택한 뒤 위 4대 제어 액션(`pause`, `resume`, `restart-service`, `restart-server`)을 일괄 실행 (`Exclude Console` 보호 옵션 제공).

### 3.2. 통합 분산 빌드 및 배포 오케스트레이션 (Build & Deployment)

Aspectow Console은 단순 뷰어를 넘어 클러스터 내 노드들을 대상으로 직접 빌드와 배포를 수행할 수 있는 CI/CD 오케스트레이션 엔진을 내장하고 있습니다.

*   **화이트리스트 기반 원격 스크립트 실행 (`LocalScriptRunner`)**: 리눅스(`.sh`) 및 윈도우(`.bat`) 환경의 사전 허용된 배포 스크립트(`1-pull` ~ `9-pull_deploy_config_webapps_only`, `daemon.sh`/`daemon.bat`, `service.sh`)를 단일 노드, 그룹, 서비스 노드(`targetServices`), 전체 노드를 대상으로 안전하게 실행합니다. Git 브랜치 및 릴리즈 태그 지정 배포 시 안전한 Ref 사전 검증과 노드 단위 `ReentrantLock` 빌드 동시성 제어를 수행합니다.
*   **프로세스 독립 안전 재시작 (`DetachedRestartRunner`)**: 데몬 재시작 스크립트 실행 시 부모 JVM 종료와 무관하게 생존하는 독립 OS 세션으로 스크립트를 분리 실행해 재기동 중 프로세스가 함께 종료되는 문제를 방지합니다.
*   **실시간 빌드 콘솔 스트리밍 (`WebsocketBuildDeployBridge`)**: 실행 중인 빌드의 표준 출력(StdOut) 및 에러 출력(StdErr)을 WebSocket을 통해 브라우저 화면에 실시간 ANSI 컬러 터미널 및 다중 노드 탭 형태로 스트리밍합니다.
*   **GZIP 로그 압축 및 SHA-256 무결성 감사 (`BuildAuditService`)**: 빌드 실행자, Git 브랜치, 빌드 전/후 Git 커밋 해시, 종료 코드(Exit Code), 소요 시간, 그리고 출력 로그의 SHA-256 무결성 다이제스트를 `asc_build_history`에 영구 보존하며, 상세 콘솔 로그는 `asc_build_log` 테이블에 저장(1KB 초과 시 GZIP 압축 + Base64 인코딩)하여 위변조 검증 및 CSV 리포트 내보내기를 지원합니다.

### 3.3. 원격 명령 센터 (Remote Command Center)

SSH 터미널 접속 없이도 웹 콘솔에서 클러스터 내 지정 노드로 즉각적인 Aspectran 데몬 관리 명령을 실행할 수 있습니다.

*   **데몬 CLI 및 양방향 스트리밍 브릿지**: `DefaultDaemonService` 기반으로 Aspectran 내장 데몬 명령(`sysinfo`, `translet`, `pause`, `resume`, `anatomy`, `components` 등)을 실행하며, `WebsocketCommandBridge` 및 Long-Polling(`PollingCommandBridge`) 브릿지를 통해 단일 노드 또는 전체 활성 노드의 실행 결과를 터미널 스타일 뷰어로 실시간 브로드캐스팅합니다.
*   **권한 통제 및 실행 알림**: 원격 명령 실행 권한은 최상위 관리자(`SUPER_ADMIN`) 및 `COMMAND_EXECUTE` 권한 보유자에게만 엄격히 제한되며(`DEMO` 역할은 `sysinfo` 및 `demo/commands/hello` 트랜슬릿으로 제한), 명령 실행 완료 또는 오류 발생 시 `COMMAND` 카테고리 알림을 통해 인가된 운영자에게 실시간 통보됩니다.

### 3.4. 분산 스케줄러 관리 및 잡 제어 (Scheduler Management)

Aspectran 내장 Quartz 기반 스케줄러 서비스의 분산 잡들을 통합 관제합니다.

*   **대시보드 뷰 & 상세 보기 뷰**: 클러스터 전체 노드의 활성 스케줄·잡·격리 항목 현황과 통합 로그 콘솔을 한눈에 조망하는 **대시보드 뷰**와, 특정 노드에 등록된 `ScheduleRule`/`ScheduledJobRule`(Cron/Simple 트리거 유형, Cron 표현식, `ACTIVE`/`DISABLED` 상태, `isolated` 여부)을 집중 점검하고 `SchedulerLogExporter` 기반으로 실시간 로그 및 과거 로그를 역방향 탐색하는 **상세 보기 뷰**를 제공합니다.
*   **스케줄/잡 동적 활성화·비활성화 및 일괄 제어**: 격리되지 않은(`!isolated`) 스케줄 또는 개별 잡을 실시간으로 활성화(`enable`)·비활성화(`disable`)하며, 다중 노드를 대상으로 특정 스케줄/잡을 일괄 제어(Bulk Control)할 수 있습니다.
*   **Redis 분산 잡 락 (`RedisScheduledJobLockProvider`)**: `gateway` 모드에서는 클러스터 전체에서 동일 스케줄 잡이 여러 노드에서 중복 실행되지 않도록 Redis 기반 분산 락을 자동 적용합니다(단, 시간 오차가 발생할 수 있는 `SIMPLE` 트리거는 `NodeManagerBuilder`에 의해 자동으로 `isolated=true` 모드로 안전하게 격리됩니다).

### 3.5. AppMon 실시간 모니터링 엔진 (Observability Engine)

Console 내부에 1급 구성 요소(`com.aspectran:aspectow-appmon`)로 내장 탑재된 AppMon 엔진을 통해 고성능 실시간 모니터링을 제공합니다.

*   **트래픽 플로우 분석 (Traffic Flow)**: Canvas 기반 실시간 트래픽 시각화, 초당 트랜잭션 수(TPS), 평균 응답 속도(Latency), HTTP 에러율(5xx, 4xx)을 실시간 시각화합니다.
*   **활성 세션 추적 및 지오로케이션**: `WebUtils` 기반으로 안전하게 추출된 클라이언트 IP와 `IPCountryResolver`를 결합하여 현재 접속 중인 사용자의 세션 상태, 활동 카운트 및 접속 국가(ISO 2자리 코드)를 대시보드에 표출합니다.
*   **비침투적 사용자명 추출**: `usernameAttribute: USER_INFO.username`(또는 애플리케이션 세션 구조에 맞춘 프로퍼티 경로) 설정 하나만으로 비즈니스 코드 수정 없이 세션 객체에서 로그인 사용자명을 추출합니다.
*   **시스템 메트릭 및 로그 테일링**: JVM CPU(`CpuUsageReader`), JVM Heap(`HeapMemoryUsageReader`), HikariCP(`HikariPoolMBeanReader`), Undertow/Netty 워커 스레드 풀 메트릭(`UndertowThreadPoolMetricsReader`, `NettyThreadPoolMetricsReader` — WAS 런타임은 Undertow, Netty, Jetty 컨텍스트 모두 지원) 및 지정된 로그 파일의 실시간 테일링·이전 로그 조회를 지원합니다.
*   **시계열 집계 및 저장 구조**: `CounterPersistSchedule`이 설정된 주기(기본 5분, `counterPersistInterval`)마다 원시 카운터(`appmon_event_count`)와 시간별 롤업(`appmon_event_count_hourly`) 및 최신 상태(`appmon_event_count_last`)를 DB에 영속화하며, 일·월·년 단위 장기 차트는 `appmon_event_count_hourly` 테이블에서 SQL `GROUP BY`로 동적 집계하여 대시보드가 지연 없이 응답합니다.

### 3.6. 보안 Vault 및 암호화 자산 관리 (System Vault)

시스템 내 민감 자격증명과 Aspectran PBE(Password-Based Encryption) 암호화 자산을 중앙에서 안전하게 암호화 보관하고 관리합니다.

*   **3종 PBE 기반 암호화 토큰 금고 (`VaultServiceImpl`)**: 단순 원시 암호화 문자열(`SIMPLE`), APON 데이터 구조 기반 영속 토큰(`PERSISTENT`, `PBTokenIssuer`), 만료 시한이 적용된 시한성 토큰(`TIME_LIMITED`, `TimeLimitedPBTokenIssuer`)을 `asc_vault` 테이블에 보관합니다.
*   **마스터 키 거버넌스 및 감사 기록**: 시스템 암호화 비밀번호 조회(`/vault/encryption-password`) 권한은 최상위 관리자(`SUPER_ADMIN`)에게만 허용되며 조회 시 `ENCRYPTION_PASSWORD_VIEW` 감사 로그가 기록됩니다. 또한 토큰 생성·수정·삭제(`VAULT_CREATE`, `VAULT_UPDATE`, `VAULT_DELETE`) 이력 역시 `asc_audit_log`에 실시간 기록됩니다.
*   **대화형 Vault Tool (`/vault/tool`)**: PBE 알고리즘, 비밀번호, Salt 조합을 지정해 텍스트 암호화·복호화를 즉시 테스트하고 실행 이력을 재사용할 수 있는 유틸리티 화면을 함께 제공합니다.

### 3.7. 프레임워크 런타임 진단 및 개발자 도구 (Framework Diagnostics & Developer Tools)

애플리케이션 운영 중 코드 재배포 없이 프레임워크 내부 상태와 표현식·패턴·데이터 포맷을 진단할 수 있는 도구를 제공합니다.

*   **Framework Components (`/framework/components/`)**: `ComponentInspectorService` 기반으로 현재 실행 중인 로컬 노드 및 원격 노드 그룹의 다중 `ActivityContext`에 등록된 핵심 컴포넌트(Multipart, SqlSessionFactory, TemplateRenderer, SchedulerService, SessionManager, LocaleResolver, CorsProcessor, RedisClient 등 14종 전용 뷰 및 Raw JSON)의 런타임 설정 스펙을 검사합니다.
*   **Framework Anatomy (`/framework/anatomy/`)**: `AnatomyDataService`를 통해 현재 서버 및 원격 노드 그룹에 등록된 모든 설정, 트랜슬릿(Translet), 빈(Bean), 이벤트 리스너, 애스펙트(Aspect), 스케줄, 템플릿, 타입 변환기 규칙을 APON 구조로 해부하여 탐색합니다.
*   **Wildcard Tester (`/framework/wildcard/`)**: Aspectran 경로·패턴 매칭(`WildcardPattern`, `WildcardMatcher`, `WildcardMasker`) 결과를 실시간으로 테스트하고 매칭 가중치와 마스킹 결과를 검증합니다.
*   **AsEL Tester (`/framework/asel/`)**: Aspectran 표현식 언어(AsEL, Aspectran Expression Language) 구문을 런타임 컨텍스트에서 즉시 평가하고 테스트합니다.
*   **APON Converter (`/framework/apon/`)**: APON(Aspectran Parameter Object Notation) 데이터의 유효성 검증 및 JSON/XML 상호 변환을 지원합니다.

### 3.8. 프로그레시브 웹 앱(PWA) 및 실시간 알림 시스템 (PWA & Web Push Notifications)

브라우저 창을 닫아두어도 시스템 장애 및 운영 이벤트를 실시간으로 즉시 인지할 수 있는 W3C/IETF 표준 기반의 종합 관제 알림 인프라를 제공합니다.

*   **독립 실행형 PWA 데스크톱/모바일 앱**: Chromium 브라우저 및 iOS(16.4+) Safari를 통해 주소창 없는 독립 창(Standalone Window) 데스크톱 앱으로 설치하여 작업 표시줄에 고정하거나(앱 단축 메뉴 및 미확인 뱃지 연동 포함) 모바일 홈 화면에 추가하여 사용할 수 있습니다.
*   **이중 실시간 전달 채널 (포그라운드 SSE + 백그라운드 Web Push)**:
    *   **포그라운드 SSE 스트림 (`SseEmitterGroup`)**: 콘솔을 열어 둔 상태에서는 Server-Sent Events(SSE)를 통해 알림 도착, 읽음 처리, 전체 삭제, 미확인 뱃지 숫자가 열린 모든 탭에 지연 없이 즉시 동기화됩니다.
    *   **Zero-Dependency 경량 Web Push 자체 구현 (`WebPushManager`)**: 무거운 외부 상용 라이브러리나 유료 SaaS 종속 없이, JDK 21 표준 암호화(EC secp256r1, ECDH, HKDF-SHA256, AES-GCM) 및 HTTP/2 `HttpClient`를 활용하여 RFC 8291 및 RFC 8292(VAPID) 표준을 순수 자체 구현했습니다.
*   **5대 도메인 실시간 이벤트 커버리지**:
    *   `MONITORING`: 클러스터 노드 오프라인(`CRITICAL`), 노드 복구(`RESOLVED`), CPU/메모리 임계치 초과(`CRITICAL`), 리소스 정상 복구(`RESOLVED`).
    *   `SCHEDULER`: 분산 스케줄러 작업 제어 오류/예외(`WARN`).
    *   `BUILD`: 원격 빌드 및 배포 파이프라인 완료(`INFO`), 실패(`CRITICAL`) (서버 재기동 스크립트 제외).
    *   `SECURITY`: 비밀번호 5회 연속 오류로 인한 계정 잠금(`USER_LOCKED`), 비인가 IP 로그인 시도(`LOGIN_FAILED_UNALLOWED_IP`), Remember-Me 토큰 탈취 의심(`REMEMBER_ME_THEFT_DETECTED`).
    *   `COMMAND`: 원격 명령 실행 완료(`INFO`) 및 오류 경고(`WARN`).
*   **연속 초과 판정 및 알람 폭탄(Notification Storm) 방지**: `MonitoringAlertEvaluator`가 30초 주기로 JVM 프로세스 CPU와 Heap 메모리 사용률을 샘플링하여 **연속 2회** 전역 임계치(기본 `85%`, `asc_system_setting`) 이상일 때만 `CRITICAL` 경보를 단 1회 발송하며, 상태 머신(NORMAL ➔ ALERTING ➔ NORMAL)으로 지속 중 중복 발송을 억제(Throttling)하고 정상 범위 복귀 시 `[RESOLVED]` 복구 알림을 1회 발송합니다.
*   **다중 노드 클러스터 안정화**:
    *   **Redis 분산 락 중복 발송 차단**: 노드 오프라인/조인 등 클러스터 멤버십 이벤트 수신 시 Redis 원자적 락(`aspectow:notif:dedup:{eventType}:{targetNodeId}`, TTL 15초)을 통해 클러스터 전체에서 단 1개 노드만 알림을 디스패치합니다(Redis 미연결 시 로컬 메모리 15초 중복 억제 폴백 동작).
    *   **무설정(Zero-config) VAPID 키 공유**: 최초 기동 노드가 타원곡선 키 쌍을 자동 생성하여 `asc_vapid_key` 테이블에 영속화(로컬 파일 `vapid-key.properties` 백업 병행)하고 전 노드가 이를 공유하여 키 불일치(`401 Unauthorized`)를 원천 차단합니다.
    *   **브라우저 자동 자가 치유(Auto Re-subscribe)**: 키 변경 감지 시 클라이언트가 기존 구독을 해제하고 새 키로 자동 재구독하며, 푸시 발송 중 `404`/`410` 응답 수신 시 만료 단말 구독을 자동 정리합니다.
*   **선언적 계층적 비활성화 및 채널 제어 (`notification-rules.xml`)**: `aspectow.console.notification.enabled`(기본 `false`, Opt-in), `aspectow.console.notification.sse.enabled`(알림 활성 시 기본 `true`), `aspectow.console.notification.webPush.enabled`(기본 `false`, Opt-in) 속성과 빈 구성 조합을 통해 외부 통신이 차단된 폐쇄망에서는 인앱 알림·SSE만 유지하고 Web Push만 Skip하거나, 프록시 제약 환경에서 SSE 스트림만 비활성화하거나, 알림 시스템 전체를 완전 비활성화할 수 있습니다.
*   **순수 권한(Permissions) 기반 2단계 필터링 및 관리자 인프라 관제 (`/admin/notification/`)**: 1단계 Security Gate(`MONITORING` ➔ `MONITOR_VIEW`, `COMMAND` ➔ `COMMAND_EXECUTE`, `BUILD` ➔ `BUILD_VIEW`, `SECURITY` ➔ `USER_MANAGE`, `SCHEDULER` ➔ `NODE_MANAGE`)와 2단계 사용자별 수신 설정(`asc_user_notification_setting`)을 결합해 권한 보유자에게만 알림을 발송합니다. 또한 `SUPER_ADMIN` 전용 `/admin/notification/` 화면에서 VAPID 키 조회/긴급 재발급(`REGENERATE`), 브로드캐스트/1:1 기기 핑(Device Ping), 전역 임계치 설정, `Active`/`Idle`/`Stale` 기기 구독 모니터링 및 30일 이상 미활동 기기 일괄 정리(`Prune Inactive`)를 수행합니다.

## 4. 보안 거버넌스 및 접근 통제 체계

Aspectow Console은 인프라 핵심 제어 권한을 다루는 특성에 맞춰 엔터프라이즈 환경에서 요구하는 최고 수준의 보안 방어선을 구축하고 있습니다.

### 4.1. 정교한 RBAC 역할 및 핀포인트 권한 체계

*   **내장 역할 모델**:
    *   `SUPER_ADMIN`: 시스템 전권(노드 제어, 원격 명령, 계정·권한 관리, Vault 및 시스템 암호화 비밀번호 조회, 빌드/배포, `/admin/notification/` 인프라 관리).
    *   `ADMIN`: 일반 운영 권한(`MONITOR_VIEW`, `COMMAND_EXECUTE`, `NODE_MANAGE`, `BUILD_VIEW`, `BUILD_EXECUTE` 보유; 클러스터·스케줄러·Vault 일반 관리·AppMon·프레임워크 진단 접근 가능, 계정 관리 및 `/admin/**`·시스템 암호화 비밀번호 조회 제외).
    *   `BUILDER`: 빌드 및 배포 파이프라인 조회·실행 전담 권한(`BUILD_VIEW`, `BUILD_EXECUTE`).
    *   `VIEWER`: 모니터링 및 빌드 이력 조회(`MONITOR_VIEW`, `BUILD_VIEW`), 프레임워크 진단 등 읽기 전용 권한.
    *   `DEMO`: 시연 목적의 샌드박스 역할(DB상 조회 권한은 부여되어 있으나, `AccessControlAspect` 및 WebSocket 브릿지 코드 레벨에서 계정 변경·빌드 실행/취소·노드 제어·키 재발급 등 모든 상태 변경 행위를 차단).
*   **세분화된 기능 권한 (Granular Permissions)**:
    `NODE_MANAGE`, `COMMAND_EXECUTE`, `BUILD_EXECUTE`, `BUILD_VIEW`, `MONITOR_VIEW`, `MONITOR_CONTROL`, `USER_MANAGE` 등의 단위 권한을 역할별로 유연하게 조합 및 커스텀 구성할 수 있습니다.
*   **알림 수신 및 설정 권한 연동 (Notification Security Gate)**:
    시스템 경보 및 알림 메시지에는 내부 인프라의 민감 정보(원격 명령, 빌드 실패 로그, 보안 감사 등)가 포함되므로, 순수 권한(Permissions) 기반의 Security Gate를 통해 필수 권한 보유자에게만 알림을 디스패치합니다. 알림 설정 모달 UI에서도 사용자가 보유한 권한에 해당하는 이벤트 스위치만 동적으로 노출되며, 전역 CPU/메모리 임계치는 `MONITOR_VIEW` 권한 보유자에게 읽기 전용으로 표시되고 `SUPER_ADMIN`·`DEMO`에게만 `/admin/notification/` 이동 링크(`Configure`)가 제공됩니다.

### 4.2. 계정 보호 및 세션 하이재킹 방어

*   **계정 무차별 대입 방지 (Account Lockout)**: 비밀번호 5회 연속 오류 시 계정이 `LOCKED` 상태로 자동 전환(`USER_LOCKED` 감사 로그 및 `SECURITY` 알림 발송)되어 공격을 차단합니다.
*   **초기 관리자 비밀번호 강제 변경**: 신규 생성 후 1시간 이내의 평문 비밀번호 상태 `SUPER_ADMIN` 계정(초기 `admin` 등)은 로그인 시 `/auth/setup-password`를 통한 비밀번호 변경을 강제합니다.
*   **세션 고정 공격 차단 (Session Fixation Protection)**: 로그인 성공 시 기존 세션을 파기(`sessionAdapter.invalidate()`)하고 새로운 세션 ID를 발급합니다.
*   **사용자별 세션 IP 바인딩 (`IpBindingMode`: `STRICT` / `RELAXED` / `NONE`)**: `AccessControlAspect`가 매 요청마다 계정별 IP 바인딩 정책을 검증합니다.
    *   `STRICT` (기본값): 로그인 시점 IP와 다르면 즉시 세션을 무효화하고 차단합니다.
    *   `RELAXED`: 유동 IP·모바일 환경을 위해 IP가 변경되더라도 `User-Agent`와 국가 코드(`IPCountryResolver` 기준)가 모두 일치할 때만 세션을 유지합니다.
    *   `NONE`: IP 바인딩 검증을 비활성화합니다.
*   **사용자별 허용 IP 화이트리스트 (`allowedIps`)**: 개별 계정 단위로 접속 허용 IP(단일 IP, 와일드카드 `192.168.1.*`, CIDR `10.0.0.0/8`, 쉼표/공백 구분 다중 패턴)를 지정하여 비인가 위치에서의 접근을 차단합니다(`IpAddressUtils.isAllowedIp`).

### 4.3. 영속적 토큰 기반 Remember-Me 보안 아키텍처

세션 만료 후에도 로그인 상태를 유지할 수 있는 Remember-Me 기능에 대해 **Persistent Token Rotation 및 다층 보안 방어선**을 적용하고 있습니다:

*   **Opt-In 선언적 제어**: `RememberMeService`의 코드상 기본값은 보안을 위해 비활성화(`false`)되며(`demo` 프로파일에서는 자동 `true`), `console-rules.xml`의 `aspectow.console.auth.rememberMe.enabled` 프로퍼티로 명시적으로 활성화합니다. (스타터 프로젝트 템플릿에서는 편의를 위해 `true`로 설정되어 있으므로 프로덕션 배치 시 보안 정책에 맞춰 점검이 필요합니다.)
*   **토큰 유효기간 유연화 (`DurationUtils`)**: `aspectow.console.auth.rememberMe.tokenValiditySeconds`(별칭 `tokenValidity`) 설정을 통해 `"30d"`, `"7d"`, `"24h"` 등 직관적인 기간 문자열이나 초 단위 정수를 직접 지정할 수 있습니다(기본값 30일).
*   **Series & Token Rotation + PBE 암호화 쿠키**: DB 기반 `asc_persistent_login` 테이블을 활용하여 자동 로그인 시마다 일회용 암호화 토큰을 새로 갱신(Rotation)하며, 쿠키(`asc_remember_me`)는 `PBEncryptionUtils`로 암호화하고 `HttpOnly: true`, `SameSite: Lax`, `Path: /` 속성을 강제합니다.
*   **토큰 탈취 감지(Theft Detection)**: 탈취자가 훔친 이전 토큰으로 접속을 시도할 경우 토큰 불일치가 감지되어, **해당 사용자의 모든 Remember-Me 토큰을 즉시 강제 폐기**하고 감사 로그(`REMEMBER_ME_THEFT_DETECTED`) 및 `SECURITY` 알림을 발생시킵니다.
*   **IP(`IpBindingMode`) 및 User-Agent 바인딩**: `User-Agent`가 토큰 발급 시점과 다르면 즉시 차단(`REMEMBER_ME_DEVICE_MISMATCH`)하며, IP 변경 여부는 해당 사용자의 `IpBindingMode`(`STRICT`/`RELAXED`/`NONE`) 정책에 따라 검증합니다(`REMEMBER_ME_IP_MISMATCH`).

### 4.4. 보안 감사 로그 (Security Audit Trail)

계정 생성/수정/삭제(`USER_CREATE`, `USER_UPDATE`, `USER_DELETE`), 역할 권한 변경(`ROLE_PERM_UPDATE`), Vault 토큰 생성/수정/삭제(`VAULT_*`) 및 시스템 암호화 비밀번호 조회(`ENCRYPTION_PASSWORD_VIEW`), 계정 잠금(`USER_LOCKED`), 비허용 IP 로그인 차단(`LOGIN_FAILED_UNALLOWED_IP`), Remember-Me 토큰 이상 징후(`REMEMBER_ME_*`) 등 핵심 보안 이벤트가 발생할 때마다 **실행자 ID, 작업 유형, 대상 리소스, 상세 내역, 접속 IP, 타임스탬프**를 `asc_audit_log` 테이블에 실시간 기록하여 침해 사고 조사 및 컴플라이언스 준수를 보장합니다. (원격 빌드/배포 이력은 전용 감사 테이블인 `asc_build_history` 및 `asc_build_log`에 별도로 영구 보존됩니다.)

### 4.5. 선언적 웹 보안 응답 헤더 및 민감 데이터 보호

*   **전용 보안 헤더 설정 (`web-security.xml`)**: `Accept=text/html` 조건에 매칭되는 모든 브라우저 HTML 응답에 6대 보안 헤더(`Content-Type: text/html; charset=utf-8`, `Content-Security-Policy`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `X-XSS-Protection: 1; mode=block`, `Referrer-Policy: strict-origin-when-cross-origin`)를 자동 주입합니다.
*   **프로필 기반 보안 헤더 비활성화 (`console.no-web-security`)**: 상위 리버스 프록시(Nginx, Cloudflare 등)에서 보안 헤더를 전역 일괄 주입하거나 사내 포털의 `<iframe>`에 콘솔을 임베딩해야 하는 환경에서는 `console.no-web-security` 프로필을 통해 내장 보안 헤더 주입을 깔끔하게 비활성화할 수 있습니다.
*   **XSS Sanitizer 및 데이터 마스킹 (`ConsoleWebUtils`)**: `escapeHtml`, `cleanInput` 유틸리티로 XSS를 방어하고, `maskEmail`, `maskIpAddress`, `maskSecret`, `maskSensitiveApon` 및 사용자 목록 응답 시 비밀번호 해시 소거(`null` 처리)로 민감 정보 노출을 원천 차단합니다.

## 5. 유연한 배포 토폴로지 (Deployment Topologies)

Aspectow의 단일 프로젝트 아키텍처와 내장 서버 런타임(Netty, Undertow, Jetty 지원) 덕분에 실행 프로필 조합만으로 다양한 인프라 토폴로지에 유연하게 대응할 수 있습니다.

```mermaid
graph LR
    subgraph DMZ ["Public Subnet / DMZ"]
        LB["Load Balancer"]
        Worker1["Headless Worker Node 1\n(Profiles: mariadb)"]
        Worker2["Headless Worker Node 2\n(Profiles: mariadb)"]
    end

    subgraph Internal ["Internal Management VPC"]
        Bastion["VPN / Bastion Host"]
        AdminConsole["Dedicated Console Server\n(Profiles: mariadb, console.ui)"]
    end

    subgraph Infra ["Infrastructure Services"]
        SharedDB[("Shared Database\n(MariaDB Cluster)")]
        RedisBus[("Redis Message Bus\n(Pub/Sub)")]
    end

    LB --> Worker1
    LB --> Worker2
    Bastion --> AdminConsole

    Worker1 <--> RedisBus
    Worker2 <--> RedisBus
    AdminConsole <--> RedisBus

    Worker1 --> SharedDB
    Worker2 --> SharedDB
    AdminConsole --> SharedDB
```

*   **전용 관리 콘솔 노드 (Dedicated Management Node)**: 내부 보안 VPC에 `aspectow-enterprise` 아티팩트를 배치하고 `console.ui`(또는 외부 커스텀 웹 리소스를 사용하는 `console.custom-ui`) 프로필을 활성화하여 사내 VPN을 통해서만 접근 가능한 단일 전용 관리 서버를 구성합니다.
*   **Headless 워커 노드 (Headless Worker Node)**: 비즈니스 서비스 인스턴스에는 `console.ui` 및 `console.custom-ui` 프로필을 제외하여 구동합니다. `*-context-console-headless.xml` 구성에 따라 콘솔 웹 UI 엔드포인트는 원천 차단되며 순수 노드·모니터링·스케줄러·원격 빌드 에이전트만 동작하여 공격 표면을 최소화합니다.
*   **소규모 올인원 통합 노드 (All-in-One Integrated Node)**: 자원이 제한된 소규모 환경에서는 단일 인스턴스에 비즈니스 서비스와 콘솔 UI를 함께 구동하되, IP 화이트리스트(`allowedIps`), `IpBindingMode`, 포트 분리 방화벽 규칙을 적용하여 안전하게 운용합니다.

## 6. 독립형 AppMon과의 관계 및 공존 전략

Aspectow Console의 탄생으로 기존 `Aspectow AppMon`의 입지가 대체되는 것은 아닙니다. 운영 목적과 시스템 규모에 따라 최적의 배포 조합을 선택할 수 있습니다.

| 구분 | Aspectow AppMon (독립형) | Aspectow Console (통합형) |
| :--- | :--- | :--- |
| **핵심 목적** | 순수 경량 애플리케이션 모니터링 (APM) | 전사적 노드 제어, 배포, 거버넌스 및 통합 관제 |
| **주요 기능** | 트래픽 플로우, 세션 추적, 시스템 메트릭, 로그 테일링 | AppMon 전체 기능 + 노드 제어 + 빌드/배포 + 스케줄러 + Vault + 진단 도구 + PWA/알림 + RBAC |
| **추천 환경** | 관제 권한 없이 특정 단일 앱/클러스터의 상태만 모니터링할 때 | 다중 노드 클러스터를 통합 관리하고 원격 제어가 필요할 때 |
| **배포 및 구성** | `appmon-rules.xml` 단독 지정으로 경량 독립 서버(Netty/Undertow/Jetty) 또는 WAR 구동 | `aspectow-appmon` 모듈을 내장 통합(`console-rules.xml` 내 `appmon-rules.xml` 포함)하여 동일 런타임에서 구동 |
| **상호 운용성** | 독립 엔드포인트로 메트릭·이벤트 수집 및 스트리밍 제공 | 별도 외부 AppMon을 띄우지 않고 내장 AppMon 엔진과 에셋을 Console 대시보드(`AppMonActivity`)로 직접 통합 제공 |

추가적인 상세 가이드는 아래 문서를 통해 확인하실 수 있습니다:

*   화면별 상세 기능 안내: [Aspectow Console 주요 화면 및 기능 가이드](/ko/docs/aspectow/console/feature-guide/)
*   원격 빌드 및 배포 가이드: [Aspectow Console 원격 빌드 및 배포 가이드](/ko/docs/aspectow/console/build-and-deployment/)
*   설정 파일 작성 가이드: [Aspectow Console 구성 가이드](/ko/docs/aspectow/console/configuration-guide/)
*   PWA 및 실시간 알림 가이드: [Aspectow Console PWA 앱 설치 및 알림(Web Push) 사용자 가이드](/ko/docs/aspectow/console/pwa-and-notification-guide/)
*   보안 강화 및 운영 가이드: [Aspectow Console 운영 보안 아키텍처 및 보안 강화 가이드](/ko/docs/aspectow/console/security-architecture/)
