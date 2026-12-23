---
title: Aspectow AppMon 개요 및 아키텍처 가이드
subheadline: Aspectow AppMon
mermaid: true
---

Aspectow AppMon은 Aspectran 프레임워크 기반 애플리케이션의 실시간 이벤트, 시스템 메트릭, 세션 및 로그 스트리밍을 정밀하게 관찰하고 시각화하는 고성능 경량 모니터링 솔루션입니다.

## 1. 개요

Aspectow AppMon은 분산 환경 및 마이크로서비스 환경에서 구동되는 Aspectran 기반 애플리케이션을 위한 경량(Lightweight) 실시간 모니터링 및 가시성(Observability) 플랫폼입니다. 애플리케이션의 런타임 성능에 미치는 오버헤드를 1% 미만으로 극소화하면서, 운영 중에 발생하는 다양한 활동(Activity/Translet), 세션 라이프사이클, 로그, JVM 및 WAS 시스템 메트릭을 웹 대시보드를 통해 실시간 스트리밍으로 관찰할 수 있도록 설계되었습니다.

AppMon은 **Aspectow Console에 내장(Embedded)**되어 중앙 집중형 전사 통합 관제 환경으로 구동될 수도 있으며, Console 설치 없이 **특정 단일 서버나 독립 클러스터에 AppMon을 단독(Standalone) 솔루션으로 배포**하여 가볍고 민첩하게 운용할 수도 있습니다.

```mermaid
flowchart TD
    subgraph DataSources["1. 데이터 소스 (Target Applications)"]
        direction TB
        DS_JVM["JVM 리소스<br/>(Heap, Non-Heap, CPU, Threads)"]
        DS_WAS["WAS / 컨테이너<br/>(Undertow, Netty Worker Pool)"]
        DS_DB["커넥션 풀<br/>(HikariCP MBean)"]
        DS_ACT["Aspectran 활동<br/>(Translet Execution, Latency, Error)"]
        DS_SESS["사용자 세션<br/>(Create, Destroy, Login, GeoIP)"]
        DS_LOG["시스템/애플리케이션 로그<br/>(File System Tailing)"]
    end

    subgraph AppMonEngine["2. AppMon 코어 수집 및 영속성 엔진"]
        direction TB
        EX_METRIC["MetricExporter<br/>(CpuUsage, Heap, ThreadPool, HikariPool)"]
        EX_EVENT["EventExporter<br/>(ActivityEventReader, SessionEventReader)"]
        EX_LOG["LogExporter<br/>(Tailer & ReversedLinesFileReader)"]
        EX_CHART["ChartDataExporter<br/>(Time-series Aggregator)"]
        
        TRACKER["UserTrackingListener<br/>(Always-On GeoIP & User Resolver)"]
        COUNTER["In-Memory Counters<br/>(Total / Period Delta / Aux)"]
        PERSIST["PersistManager & Scheduler<br/>(Pre-aggregation 3-Tier DB Engine)"]
    end

    subgraph RelayLayer["3. 실시간 통신 및 중계 계층 (Relay Engine)"]
        direction TB
        WS_RELAY["WebsocketMessageRelayer<br/>(Full-Duplex Streaming, Ping/Pong)"]
        POLL_RELAY["PollingMessageRelayer<br/>(Long-Polling Fallback)"]
        REMOTE_RELAY["NodeMessageRelayHandler<br/>(Distributed Gateway Node Bridge)"]
    end

    subgraph PersistenceLayer["4. 영속성 저장소 (RDBMS)"]
        direction TB
        DB_RAW["appmon_event_count<br/>(5분 원본 고해상도)"]
        DB_HOURLY["appmon_event_count_hourly<br/>(1시간 사전 집계 요약본)"]
        DB_LAST["appmon_event_count_last<br/>(최종 증분 및 재기동 복원)"]
    end

    subgraph DashboardUI["5. AppMon 실시간 웹 대시보드"]
        direction TB
        UI_CANVAS["Canvas Traffic Flow<br/>(Black Hole & Prism Dynamics)"]
        UI_SPARK["Inline Sparkline & Popover<br/>(30-point Trend & Min/Max/Avg)"]
        UI_SESSION["Real-time Session Roster<br/>(Flag Icon, IP, Username, Activity)"]
        UI_LOG["Console Box<br/>(Real-time Tail & Reverse Infinite Scroll)"]
        UI_CHART["Multi-scale Analysis Chart<br/>(5m, 1D, 1W, 1M, 1Y)"]
    end

    DS_JVM --> EX_METRIC
    DS_WAS --> EX_METRIC
    DS_DB --> EX_METRIC
    DS_ACT --> EX_EVENT
    DS_SESS --> TRACKER --> EX_EVENT
    DS_LOG --> EX_LOG

    EX_EVENT --> COUNTER
    COUNTER --> PERSIST
    PERSIST --> DB_RAW
    PERSIST --> DB_HOURLY
    PERSIST --> DB_LAST

    EX_METRIC --> WS_RELAY & POLL_RELAY
    EX_EVENT --> WS_RELAY & POLL_RELAY
    EX_LOG --> WS_RELAY & POLL_RELAY
    EX_CHART --> WS_RELAY & POLL_RELAY
    REMOTE_RELAY --> WS_RELAY

    WS_RELAY & POLL_RELAY --> DashboardUI
```

## 2. 주요 특징

*   **극저지연 실시간 스트리밍 (Real-Time Push)**: WebSocket 연결을 기본으로 사용하여 서버 내부 상태를 지연 없이 UI로 스트리밍하며, 프록시나 방화벽 제약이 있는 환경에서는 Long-Polling 기법으로 자동 폴백(Fallback)되어 신뢰성을 보장합니다.
*   **비침투적(Non-intrusive) 경량 통합**: 대상 애플리케이션의 비즈니스 코드를 전혀 수정하지 않고, Aspectran 빈(Bean) 정의 및 AOP 설정만으로 모니터링 엔진을 손쉽게 플러그인합니다.
*   **상시 사용자 추적 및 지오로케이션 (Always-On User Tracking & Geolocation)**: 관리자가 대시보드를 켜두지 않은 평상시에도 24시간 365일 신규 세션 생성 시 클라이언트 IP를 자동 추출하고 ISO 2자리 국가 코드를 변환하여 세션에 주입합니다.
*   **비침투적 사용자명 추출 (Non-intrusive Username Resolution)**: 복잡한 엔티티(`UserSession`, `Account` 등)로 세션에 보관된 사용자 식별자를 선언적 프로퍼티 경로(`usernameAttribute`) 또는 `SessionUserResolver` 확장을 통해 코드 변경 없이 유연하게 파싱합니다. 또한 세션이 없는 무상태(Stateless) 요청도 `IP + User-Agent` 기반 익명 키(`clientKey`)로 30초간 임시 추적합니다.
*   **고성능 시각화 엔진**:
    *   **Canvas 기반 트래픽 플로우 (Traffic Flow)**: 델타 타임(Delta-time) 기반 물리 엔진과 중앙 **블랙홀(Black Hole) + 프리즘 레인 분산(Prism Lane Dispersion)** 알고리즘을 적용하여, 처리 지연 시간에 비례한 체류·회전 효과와 깔끔한 수평 레인 정렬을 구현합니다.
    *   **인라인 스파크라인(Sparkline), 상세 팝오버 및 일괄 확장 패널**: 각 메트릭의 최근 30개 시점 미니 트렌드를 인라인으로 표시하고, 클릭 시 듀얼 시계열(실선/점선)과 Min/Max/Avg 통계를 담은 플로팅 카드를 제공하며, 노드 메트릭 바 전체 차트를 인라인 패널로 일괄 펼치기/접기할 수 있습니다.
    *   **역방향 무한 스크롤 로그 뷰어 (`loadPrevious`)**: 실시간 로그 테일링 도중 상단으로 스크롤 시 현재 파일뿐만 아니라 아카이브된 롤링 로그까지 역방향으로 추가 로드하여 시스템 장애 전후의 맥락을 끊김 없이 분석합니다.
*   **사전 집계(Pre-aggregation) 3계층 영속성 아키텍처**:
    *   대규모 트래픽 누적 시에도 대시보드 조회 속도가 저하되지 않도록 5분 단위 원본(`appmon_event_count`), 1시간 단위 요약본(`appmon_event_count_hourly`), 최종 상태(`appmon_event_count_last`)로 계층화하고 범용 보조 지표 컬럼(`aux`)을 통해 조회 대상 레코드를 90% 이상 절감합니다.
*   **자가 완비형 자체 인증 (Standalone Token-Based Auth)**: 독립형 모드 구동 시 `AppMonAuthCheckAspect`와 암호화 PBToken(`TimeLimitedPBTokenIssuer`)을 통해 안전한 세션 쿠키 인증 및 토큰 자동 갱신을 자체 수행하며, 프레임워크 구조/컴포넌트 뷰어(`/framework/anatomy`, `/framework/components`)도 기본 제공합니다.

## 3. 핵심 아키텍처 및 3계층 식별 체계

Aspectow AppMon은 대규모 분산 클라우드 환경 및 멀티 노드 아키텍처를 원활하게 관제하기 위해 **`Group` (서버 그룹) - `Node` (물리/논리 노드) - `App` (애플리케이션)**으로 이어지는 3계층 논리 식별 체계를 핵심 모델로 채택하고 있습니다.

```mermaid
graph TD
    subgraph GroupLayer["Group 계층 (논리적 서버 클러스터)"]
        G1["Group 1 (예: Production Cluster)"]
        G2["Group 2 (예: Staging Cluster)"]
    end

    subgraph NodeLayer["Node 계층 (물리/가상 서버 인스턴스)"]
        G1 --> N1["Node 1 (192.168.1.10)"]
        G1 --> N2["Node 2 (192.168.1.11)"]
        G2 --> N3["Node 3 (192.168.2.20)"]
    end

    subgraph AppLayer["App 계층 (애플리케이션 컨텍스트)"]
        N1 --> A1["App: root (게이트웨이)"]
        N1 --> A2["App: jpetstore (쇼핑몰)"]
        N2 --> A3["App: root"]
        N2 --> A4["App: jpetstore"]
        N3 --> A5["App: petclinic (병원)"]
    end

    style G1 fill:#2563eb,stroke:#1d4ed8,color:#fff
    style G2 fill:#2563eb,stroke:#1d4ed8,color:#fff
    style N1 fill:#0891b2,stroke:#0e7490,color:#fff
    style N2 fill:#0891b2,stroke:#0e7490,color:#fff
    style N3 fill:#0891b2,stroke:#0e7490,color:#fff
    style A1 fill:#059669,stroke:#047857,color:#fff
    style A2 fill:#059669,stroke:#047857,color:#fff
    style A3 fill:#059669,stroke:#047857,color:#fff
    style A4 fill:#059669,stroke:#047857,color:#fff
    style A5 fill:#059669,stroke:#047857,color:#fff
```

### 주요 엔진 컴포넌트

*   **`AppMonManager`**: AppMon 엔진의 전체 생명주기(Lifecycle)를 총괄하며, 설정된 애플리케이션 정보(`AppInfoHolder`), 노드 클러스터(`NodeManager`), 메시지 릴레이(`MessageRelayManager`), 영속성 엔진(`PersistManager`)을 통합 조율합니다.
*   **`AppInfoHolder` & `AppInfo`**: 모니터링 대상 애플리케이션 컨텍스트들의 메타데이터와 이벤트, 메트릭, 로그 등의 설정 항목을 보관하고 조회합니다.
*   **`ExporterManager`**: 특정 애플리케이션(`appId`) 및 Exporter 타입(`LOG`, `METRIC`, `EVENT`, `DATA`) 단위로 등록된 `Exporter` 인스턴스들의 생명주기 및 전용 스케줄러를 관리하고 데이터를 수집합니다.
*   **`Exporter`**: 특정 성격의 데이터 소스(로그, 메트릭, 이벤트, 시각화 차트)를 책임지는 최상위 수집 단위입니다.
    *   **`Reader`**: `Exporter` 내부에서 실제 저수준 리소스(JMX, JVM Native, OS 프로시저, 서블릿 컨텍스트, 파일 시스템)를 읽어내는 구체적인 구현체입니다.
*   **`UserTrackingListener`**: 세션 생성 시 클라이언트 IP 주소(`user.ipAddress`)와 ISO 국가 코드(`user.countryCode`)를 세션 속성에 상시 주입하는 핵심 리스너입니다.
*   **`CounterPersistSchedule` & `PersistManager`**: 인메모리 카운터에 기록된 지표를 주기적(기본 5분)으로 사전 집계 테이블에 영속화하는 스케줄러 및 관리자입니다.
*   **`MessageRelayer` & `MessageRelayManager`**: 클라이언트 웹 브라우저와의 실시간 데이터 통신 세션(`RelaySession`)을 관리하며, WebSocket 및 Polling 방식으로 브로드캐스트 및 유니캐스트 패킷을 중계합니다.
*   **`NodeMessageRelayHandler`**: 멀티 노드 환경에서 게이트웨이 노드를 통해 원격 노드의 모니터링 패킷을 브릿징(Bridging)하는 분산 릴레이 핸들러입니다.

### 그룹 뷰 (Group View) 기반 클러스터 통합 관제

AppMon은 3계층 식별 체계를 UI 레벨에서도 그대로 구현하여, 개별 물리/가상 서버를 깊이 있게 관찰하는 **단일 노드 뷰(Node View)**와 그룹 내 모든 노드를 하나의 화면으로 통합 관제하는 **그룹 뷰(Group View)**를 탭 클릭 한 번으로 전환합니다:

*   **통합 트래픽 및 활동 카운터 합산**: 그룹에 속한 모든 노드의 실시간 요청 총알과 `Active Activity` / `Current Period Count` / `Cumulative Total` 수치를 단일 트랙으로 통합 집계합니다.
*   **중복 제거 글로벌 활성 사용자 & 노드 필터**: 여러 노드에 분산된 세션을 사용자 고유 키(`userKey`) 기준으로 중복 제거하여 클러스터 전체의 정확한 `Active Users`를 산출하며, 세션 목록 상단의 `Session Node Filter`(`All`, 노드별 버튼)로 특정 노드의 세션만 즉시 격리 조회할 수 있습니다.
*   **그룹 스코프 차트 & 인터리빙 로그 콘솔**: 서버의 그룹 롤업 데이터(`scope: group`)와 연동해 클러스터 차원의 시계열 차트를 렌더링하며, 그룹 내 모든 노드의 로그 스트림 앞에 노드 식별 뱃지(`.node-badge`)를 붙여 단일 콘솔에 인터리빙 출력합니다.
*   **동적 클러스터 멤버십 반영**: 오토스케일링이나 노드 재기동으로 `Node Joined` / `Node Left` 이벤트가 발생하면, 그룹 뷰가 해당 노드의 세션과 카운터를 자동으로 정리하고 노드 필터를 실시간 갱신합니다.

## 4. 수집 엔진 및 리더(Readers) 카탈로그

AppMon은 시스템 하드웨어 자원부터 WAS 워커 스레드, 데이터베이스 커넥션, 애플리케이션 트랜잭션, 사용자 세션, 파일 로그까지 포괄하는 풍부한 기본 Reader를 제공합니다.

| Exporter 타입 | Reader 클래스 이름 | 수집 대상 및 주요 지표 | 샘플링 주기 (권장) |
| :--- | :--- | :--- | :--- |
| **`metric`** | [`CpuUsageReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/jvm/CpuUsageReader.java) | JVM 프로세스 CPU 사용률, 호스트 OS 전체 CPU 사용률, 가용 프로세서 코어 수, System Load Average | 500ms ~ 1000ms |
| **`metric`** | [`HeapMemoryUsageReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/jvm/HeapMemoryUsageReader.java) | JVM 힙 메모리 현재 사용량(Used), 최대 할당 한도(Max), 커밋된 메모리(Committed) | 500ms ~ 1000ms |
| **`metric`** | [`UndertowThreadPoolMetricsReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/undertow/UndertowThreadPoolMetricsReader.java) | Undertow Worker 스레드 풀 활성 스레드(Active), 최대 스레드(Max), 풀 크기(Pool Size) (`jboss.threads.eqe.statistics` 속성 필요) | 500ms ~ 1000ms |
| **`metric`** | [`NettyThreadPoolMetricsReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/netty/NettyThreadPoolMetricsReader.java) | Netty EventLoop/Executor 스레드 풀 상태, 활성 요청/스레드, Java 가상 스레드(`VT`) 및 작업 대기 큐 지표 | 500ms ~ 1000ms |
| **`metric`** | [`HikariPoolMBeanReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/jdbc/HikariPoolMBeanReader.java) | HikariCP 커넥션 풀 상태 (Used/Active Connections, Idle Connections, Total Connections, Awaiting Connections) | 500ms ~ 2000ms |
| **`event`** | [`ActivityEventReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/event/activity/ActivityEventReader.java) | Aspectran Activity/Translet 실행 추적, 응답 시간(Latency), 성공/실패 카운트, 무상태 클라이언트 식별(`clientKey`) | 이벤트 발생 즉시 |
| **`event`** | [`SessionEventReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/event/session/SessionEventReader.java) | 세션 생성/소멸/추방/상주, 활성 세션 및 고유 사용자 수, 실시간 로그인 상태 변경, 클라이언트 IP 및 지오로케이션 | 세션 생명주기 즉시 |
| **`log`** | [`LogExporter`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/log/LogExporter.java) | Apache Commons IO `Tailer` + `LogTailerListener` 기반 실시간 로그 배치 테일링 및 `ReversedLinesFileReader` 기반 역방향 탐색(`loadPrevious`, 아카이브 포함) | 200ms ~ 500ms |
| **`data`** | [`ChartDataExporter`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/event/ChartDataExporter.java) | 시계열 분석 차트(`5m`, `1D`, `1W`, `1M`, `1Y` 및 `live`/`hour`/`day`/`month`/`year`)를 위한 사전 집계 통계 데이터 생성 및 전송 | 온디맨드 갱신 |

## 5. 실시간 대시보드 시각화 UX/UI 아키텍처

AppMon 대시보드는 단순한 숫자 텍스트 나열을 탈피하여, 시스템 내부의 부하와 사용자 흐름을 운영자가 직관적으로 체감할 수 있는 감각적인 프런트엔드 시각화 기술을 채택하고 있습니다.

### 5.1 Canvas 기반 동역학적 트래픽 플로우 (Traffic Flow & Black Hole Dynamics)
*   모든 HTTP 요청(Activity)은 화면 왼쪽에서 오른쪽으로 날아가는 고유한 **'총알(Bullet)'** 객체로 HTML5 Canvas에 렌더링됩니다 (`TrafficPainter`).
*   **델타 타임(Delta-time) 렌더링 및 Page Visibility 최적화**: 프레임 드롭 없이 초당 수천 건의 동시 요청 상황에서도 브라우저 CPU 점유율을 안정적으로 유지하며, 동시 총알 상한(`maxBullets`, 기본 500개)을 초과하는 대량 트래픽에서는 100ms 버킷 단위로 도착 카운트를 코얼레싱(Coalescing)합니다. 또한 브라우저 탭이 비활성화(`document.hidden`)되면 애니메이션 루프를 즉시 중단해 자원을 절약합니다.
*   **블랙홀(Black Hole) 체류 및 회전 동역학**:
    *   유입된 총알은 중앙의 **블랙홀(처리 영역)**로 빨려 들어가 서버 처리 응답 시간(`elapsedTime`)에 비례한 프레임 수(4~50프레임) 동안 내부에서 궤도 회전하며 체류합니다.
    *   블랙홀에 체류 중인 총알이 증가할수록 외부 강착 오라(Aura)와 회전 속도가 고조되어 시스템의 동시 처리 병목을 직관적으로 체감할 수 있습니다.
    *   *(참고: 트랙 폭이 매우 좁거나 `enableBlackHole: false`인 경우에는 총알 비행 속도가 최대 60%까지 감속되는 직선 비행 폴백 모드로 동작합니다.)*
*   **프리즘 레인 분산 (Prism Lane Dispersion)**: 블랙홀에서 사출(Ejection)된 총알은 좌우 프리즘 유리막을 통과하며 황금비(`0.61803398875`) 기반 저변위 수열로 Y축 레인을 고르게 분산시킨 뒤, 우측 결승선까지 수평 평행 비행하며 처리 완료 상태를 유지합니다.
*   **핫스팟 및 하얀 핵(Hot Core)**: 활동 지수(Activity Intensity)가 `0.3`을 초과하는 헤비 트래픽 클라이언트의 요청은 블랙홀 사출 이후 총알 중심부에 **빛나는 하얀 핵(Hot Core)**이 생성되어 특정 유저나 봇의 과도한 호출을 즉시 식별할 수 있습니다.
*   **상태별 색상 인코딩**:
    *   **초록색(Green)**: 정상 속도로 완료된 요청.
    *   **노란색(Yellow)**: `timeIntensity > 0.5`(**2,500ms 초과**)에 해당하는 경고(Warning) 지연 요청.
    *   **빨간색(Red)**: 처리 중 미처리 익셉션 또는 5xx 오류가 발생한 에러 요청.

### 5.2 인라인 스파크라인(Sparkline), 상세 팝오버 및 일괄 확장 패널
*   **실시간 인라인 스파크라인**: CPU, 힙 메모리, 스레드 풀, 커넥션 풀 등 각 지표 우측에 **최근 30회 샘플**의 실시간 미니 트렌드 라인과 최신 포인트 도트(Dot)를 인라인으로 표시합니다.
*   **임계치 경고 색상 전환**: CPU 메트릭(`cpu`) 사용률이 **85% 이상**에 도달하면 스파크라인의 색상이 기본 청색(`#0284c7`)에서 적색 경고 색상(`#ef4444`)으로 즉시 전환됩니다.
*   **원클릭 상세 팝오버 & 전체 메트릭 차트 일괄 확장 패널**:
    *   개별 메트릭 카드를 클릭하면 플로팅 상세 팝오버 카드가 활성화되며, 메트릭 바 우측(`btn-toggle-charts`) 또는 컨트롤 바(`metrics-charts-toggle`) 버튼을 클릭하면 해당 노드(또는 그룹 내 모든 노드)의 전체 메트릭 상세 차트 카드를 인라인 패널로 한 번에 펼쳐 실시간 비교할 수 있습니다 (`app-metrics`에는 앱 스코프 뱃지 표시).
    *   **듀얼 시계열(Dual Time-series) 표현**:
        *   **CPU**: 프로세스 CPU 사용률(실선) + 시스템 전체 CPU 사용률(점선)
        *   **Heap Memory**: 현재 사용량(실선) + 최대 할당 한도 또는 커밋된 메모리(점선)
        *   **Thread Pool / Connection Pool**: 활성 스레드/사용 커넥션 수(실선) + 전체 풀 크기/최대 커넥션 수(점선)
    *   **실시간 통계 요약 및 상세 스펙 칩**: 수집된 최근 30개 샘플의 **최솟값(Min), 최댓값(Max), 평균값(Avg)**과 함께 CPU 코어/로드, 정밀 KB 크기, 큐 대기 작업 수, 풀 이름 등 세부 속성을 하단에 표시합니다.

### 5.3 역방향 무한 스크롤 로그 콘솔 (`loadPrevious`) 및 다중 콘솔 제어
*   실시간 로그 스트리밍 창에서 사용자가 스크롤을 맨 위(`scrollTop === 0`)로 올릴 때 **'이전 로그 더 보기(`.load-previous`)'** 버튼이 활성화됩니다.
*   클라이언트는 현재 수신된 가장 오래된 라인 수를 기준으로 `command:loadPrevious` APON 명령을 서버에 발행하고, 서버의 `LogExporter`는 현재 로그 파일에서 지정된 라인 수(`lastLines`, 예: 300라인)만큼 거슬러 올라가며 필요 시 아카이브 디렉토리(`archivedDir`)의 롤링 로그(`.log`, `.log.gz`)까지 탐색해 역방향으로 전송합니다.
*   클라이언트는 수신된 과거 로그(`log/p`)를 상단에 역방향 추가(Prepend)하면서도 사용자가 읽고 있던 화면 위치가 아래로 밀려나지 않도록 **스크롤 앵커링(Scroll Anchoring)**을 유지합니다.
*   또한 콘솔 상태 바에서 실시간 자동 스크롤(`Tailing Switch`), 로그 출력 일시 정지/재개(`Pause/Resume`), 화면 지우기(`Clear`), 반폭/전폭 전환(`Wide Switch`), 콘솔 창 최대화/복원(`Expand`) 기능을 제공합니다.

### 5.4 3단계 활동 수치, 주기 타이머 및 세션·차트 인터랙션
*   **Active Activity**: 현재 서버에서 동시에 처리 중인 실시간 트랜잭션 수입니다.
*   **Current Period Count**: 현재 샘플링 주기(기본 5분) 동안 유입된 누적 요청 수와 오류 발생 건수입니다 (`+94` 또는 `2 / 94` 형태).
*   **Cumulative Total**: 서버 구동 이후 또는 DB 복원 지점부터 이어진 전체 누적 요청 합계입니다.
*   **집계 주기 카운트다운 타이머**: 수치 하단에 `counterPersistInterval * 60`초 기준(기본 5분 = `280/300`)으로 집계 주기의 진행 경과를 표시합니다. 주기 끝에 도달하면 집계 데이터를 DB에 저장하고 차트에 반영한 뒤 구간 카운터를 리셋합니다.
*   **세션 패널 & 다차원 분석 차트 UX**:
    *   세션 패널에서는 `Active Users` 클릭 시 상세 **세션 테이블 뷰**로 전환할 수 있으며, 피크 대비 활성 비율 게이지 바, 거부 세션(`Rejected`) 경고 뱃지, 인터랙티브 `Uptime ↔ 시작 일시` 토글, 모바일 `Knob Bar`를 제공합니다.
    *   분석 차트(`DashboardChart`)는 `5m`(Live) 외에 **`1D`, `1W`, `1M`, `1Y`** 기간 프리셋과 스마트 날짜 내비게이터(`Today`, 네이티브 Date Picker), 네이티브 줌 컨트롤(더블 클릭/더블 탭 확대), 옵션 메뉴(`View as table`, UTF-8 BOM `Download CSV`, 테마 배경색 합성 `Download PNG`)를 지원합니다.

## 6. 세션 모니터링 및 사용자 추적 아키텍처

AppMon은 **상시 세션 추적(Always-On User Tracking)**과 **온디맨드 실시간 브로드캐스트(On-Demand Live Broadcasting)**를 유기적으로 결합한 정교한 세션 모니터링 아키텍처를 제공합니다.

### 6.1 생명주기 분리: 상시 동작(Always-On) vs 온디맨드(On-Demand)

*   **상시 세션 추적 (`UserTrackingListener`)**:
    *   서버 기동 시 `SessionEventReader.init()`에서 대상 컨텍스트(`contextName`)의 `SessionManager`에 **영구 상시 등록**됩니다.
    *   관리자가 AppMon 웹 UI를 보고 있지 않은 평상시에도 24시간 365일 모든 신규 세션에 클라이언트 IP 주소와 국가 코드를 안전하게 주입합니다.
    *   이를 통해 관리자가 나중에 접속하여 전체 활성 세션 목록(`getAllActiveSessions`)을 조회하더라도 모든 세션의 위치/IP 정보가 누락 없이 완전하게 표시됩니다.
    *   내장된 중복 등록 방지 가드(`registeredTrackingListeners`)를 통해 동일한 타겟(`tow.server/demo` 또는 `netty.server/demo`)을 여러 `app`에서 참조하더라도 리스너는 정확히 단 1회만 등록됩니다.
*   **온디맨드 실시간 브로드캐스트 (`SessionEventReadingListener`)**:
    *   관리자가 특정 앱의 대시보드에 접속(`subscribe`)할 때만 등록되고, 구독자가 0명이 되면 해제(`stop()`)되어 런타임 리소스 낭비를 최소화합니다.

### 6.2 국가 코드 해석 (`IPCountryResolver`)

AppMon은 플러그형 인터페이스인 `IPCountryResolver`를 통해 클라이언트 IP 주소로부터 ISO 3166-1 alpha-2 국가 코드(예: `KR`, `US`, `JP`)를 자동 판별합니다:

```java
package com.aspectran.aspectow.appmon.common.support;

public interface IPCountryResolver {
    @Nullable
    String resolveCountryCode(String ipAddress);
}
```

AppMon은 기본 내장 구현체로 MaxMind GeoIP2/GeoLite2 MMDB 파일(`MEMORY_MAPPED` zero-copy 방식 및 `ConcurrentLruCache` 적용)을 사용하는 [`MaxMindIPCountryResolver`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/common/support/MaxMindIPCountryResolver.java)를 제공합니다. 이를 `appmon-rules.xml`에 빈으로 등록하거나 KISA WHOIS OpenAPI 연동 구현체 등 커스텀 `IPCountryResolver` 빈을 등록해 두면, AppMon이 세션 생성 및 무상태 요청 처리 시 자동으로 국가를 조회해 `user.countryCode`에 주입하며 대시보드 세션 목록에 해당 국가의 국기 아이콘이 렌더링됩니다.

### 6.3 비침투적 사용자명 추출 (`usernameAttribute` & `SessionUserResolver`)

실제 엔터프라이즈 웹 애플리케이션은 단순 문자열이 아니라 `UserSession`, `Account`, `Principal` 같은 커스텀 객체 단위로 세션에 로그인 정보를 보관합니다. AppMon은 애플리케이션 코드를 전혀 수정하지 않고도 사용자명을 추출할 수 있도록 3단계 우선순위 체계를 지원합니다:

1.  **커스텀 리졸버 (`userResolver`)**: `event.parameters.userResolver` 또는 컨텍스트에 등록된 `SessionUserResolver` 빈/클래스를 우선 호출합니다:
    ```java
    public interface SessionUserResolver {
        @Nullable
        String resolveUsername(@NonNull String contextName, @NonNull Session session);

        @Nullable
        default String resolveUsername(@NonNull Session session) {
            return resolveUsername("", session);
        }
    }
    ```
2.  **선언적 프로퍼티 경로 탐색 (`usernameAttribute`)**: JavaBean 프로퍼티 경로(예: `user.account.username`)를 선언하면 세션 내 객체의 중첩 게터(`session.getAttribute("user").getAccount().getUsername()`)를 자동 탐색합니다:
    ```apon
    event: {
        id: session
        target: tow.server/jpetstore
        parameters: {
            usernameAttribute: user.account.username
        }
    }
    ```
3.  **기본값 폴백 (Default Fallback)**: 세션에 설정된 `user.name` 속성이 존재할 경우 이를 기본 조회합니다.

### 6.4 실시간 로그인 상태 변경 감지

사용자가 비로그인 상태로 서핑하다가 로그인하여 세션에 인증 객체(예: `"user"`)가 추가되거나 갱신될 때, `SessionEventReader`가 `attributeAdded` / `attributeUpdated` 이벤트를 즉시 감지하여 AppMon 대시보드로 실시간 세션 갱신 이벤트를 전송함으로써 게스트 상태에서 특정 사용자명으로의 전환을 실시간 반영합니다.

### 6.5 무상태(Stateless) 및 비로그인 클라이언트 추적 (`tempResident`)

세션을 생성하지 않는 REST API 호출이나 정적/무상태 요청에 대해서도 `ActivityEventAdvice`가 클라이언트 IP와 `User-Agent` 헤더를 조합한 MD5 해시 기반의 익명 식별 키(`anon:...` 형식의 `clientKey`)와 국가 코드를 추출하여 전달합니다. 대시보드의 `DashboardViewer`는 이를 받아 30초 비활성 만료 타이머가 적용된 **임시 세션 카드(`tempResident`)**로 실시간 표시함으로써, HTTP 세션 유무와 무관하게 실시간 접속 클라이언트 현황을 관찰할 수 있습니다.

## 7. 사전 집계(Pre-aggregation) 데이터 영속성 아키텍처

AppMon은 수백만 건의 트랜잭션이 누적되더라도 대시보드 조회 속도를 수십 밀리초(ms) 단위로 일정하게 유지하기 위해 **사전 집계(Pre-aggregation) 3계층 영속성 아키텍처**를 채택하고 있습니다.

```mermaid
flowchart TD
    subgraph Ingest["실시간 수집 계층"]
        MEM["In-Memory Event Counter<br/>(Total, Period Delta, Aux)"]
    end

    subgraph TieredStorage["3계층 데이터 저장소 (Tiered Storage)"]
        direction TB
        T1["1. 원본 계층: appmon_event_count<br/>- 주기: 5분 단위 원본 레코드<br/>- 용도: 5m (Live) 정밀 뷰"]
        T2["2. 요약 계층: appmon_event_count_hourly<br/>- 주기: 1시간 단위 사전 집계 요약 레코드<br/>- 용도: Hour, 1D, 1W, 1M, 1Y 장기 시계열 뷰<br/>- 효과: 쿼리 처리 대상 로우 약 91.7% 감소"]
        T3["3. 최종 상태: appmon_event_count_last<br/>- 주기: 이벤트별 최신 지표 1건 유지<br/>- 용도: 애플리케이션 재기동 시 카운터 복원 및 정합성 보장"]
    end

    subgraph Query["대시보드 차트 질의"]
        Q_5MIN["5m Live View (최근 최대 100포인트)"]
        Q_LONG["1D / 1W / 1M / 1Y & Hour View"]
    end

    MEM -- "5분 스케줄 (CounterPersistSchedule)" --> T1
    MEM -- "Rollup & Upsert" --> T2
    MEM -- "Update Last State" --> T3

    T1 --> Q_5MIN
    T2 --> Q_LONG
```

### 7.1 핵심 컬럼 구조 및 복합 기본키 (PK)

이벤트 카운트 테이블은 `node_id`, `app_id`, `event_id`, `datetime`으로 구성된 복합 기본 키(PK)와 그룹 단위 집계를 위한 `group_id` 복합 인덱스(`*_ix_group`)를 사용하여 최적화된 형태로 데이터를 식별합니다:

*   **`node_id`** (`varchar(50)`): 서버 노드 식별자 (예: `appmon-node1`, `node01`)
*   **`group_id`** (`varchar(50)`): 서버 그룹 식별자 (예: `group1`, `cluster-prod`)
*   **`app_id`** (`varchar(50)`): 모니터링 대상 애플리케이션 ID (예: `jpetstore`, `console`)
*   **`event_id`** (`varchar(50)`): 지표 이벤트 식별자 (`activity`, `session`)
*   **`datetime`**: 데이터 수집 시점의 타임스탬프 (UTC)

### 7.2 Gauge와 Counter의 하이브리드 기록 원리 (`total`, `delta`, `aux`)

*   **`total` (Gauge)**: 이벤트 시작 시점부터 현재까지의 전체 누적 합계 (자동차의 적산 거리계). 시스템 재시작 시에도 정합성을 유지하는 기준이 됩니다.
*   **`delta` (Counter)**: 직전 수집 주기(기본 5분) 동안 발생한 신규 이벤트 횟수 (자동차의 구간 거리계). TPS 및 분당 요청 수를 시각화하는 핵심 지표입니다.
*   **`aux` (복합 보조 지표 — Counter / Gauge)**: 이벤트 유형(`event_id`)에 따라 의미가 유연하게 전환되는 보조 지표(Auxiliary Metric)입니다:
    *   **`activity` 이벤트**: 직전 수집 주기 동안 발생한 **오류 횟수(Errors)** (Counter)
    *   **`session` 이벤트**: 수집 시점의 **현재 활성 사용자 수(Active Users)** 스냅샷 (Gauge)

### 7.3 성능 최적화 및 롤업(Rollup) 무결성 유지
데이터가 주기적으로(기본 5분) 영속화될 때, `CounterPersistSchedule`은 원본 레코드를 `appmon_event_count`에 삽입하는 동시에, 시간 단위를 절삭(`truncatedTo(ChronoUnit.HOURS)`)하여 요약 테이블(`appmon_event_count_hourly`)에 MySQL/MariaDB(`ON DUPLICATE KEY UPDATE`), PostgreSQL(`ON CONFLICT ... DO UPDATE`), Oracle/H2(`MERGE INTO`) 구문으로 업서트(Upsert)합니다.

이때 `delta`는 지속 합산하며, `aux`는 이벤트 성격에 따라 분기 집계합니다: `activity` 이벤트는 구간 오류 건수를 누적 합산(`aux + #{aux}`)하고, `session` 이벤트는 Gauge 값이 과다 합산되지 않도록 해당 시간대의 **최댓값(`GREATEST(aux, #{aux})`)**만 유지하여 Peak Active Users를 정확하게 보존합니다. 또한 `1D`, `1W`, `1M`, `1Y` 기간 조회 시에는 `getChartDataByRange` / `getGroupChartDataByRange`를 통해 `appmon_event_count_hourly`의 특정 날짜 범위만 고속 조회하므로 수백만 건의 원본 행을 풀스캔할 필요가 없습니다.

## 8. 실시간 통신 및 중계(Relay) 아키텍처

AppMon은 단일 서버 관제뿐 아니라 다중 노드로 구성된 분산 환경을 완벽히 지원하기 위해 독자적인 텍스트 기반 스트리밍 프로토콜과 중계(Relay) 아키텍처를 갖추고 있습니다.

### 8.1 서버-클라이언트 푸시 메시지 구조
서버에서 클라이언트로 브로드캐스트되는 모든 지표 패킷은 노드·애플리케이션·타입 프리픽스와 콜론(`:`) 구분자를 사용하는 정형화된 형식을 따릅니다:

```text
{nodeId}:{appId}:{exporterType}[/{subType}]:{exporterName}:{content}
```

*   **실시간 로그 스트리밍**: `node01:jpetstore:log:app:[INFO] User logged in...`
*   **과거 로그 역방향 로드**: `node01:jpetstore:log/p:app:[WARN] Cache refreshed...` (클라이언트는 이를 인지하여 상단에 Prepend)
*   **시계열 차트 데이터**: `node01:jpetstore:data/chart:activity:{"labels":[...],"data1":[...],"data2":[...]}`
*   **세션 변경 이벤트**: `node01:jpetstore:event:session:{"numberOfActives":12,"numberOfUsers":10,"createdSessions":[...]}`
*   **비포커스 앱 활동 인디케이터**: `node01:jpetstore:event:_indicate:`
*   **시스템 메트릭**: `node01:root:metric:heap:{"name":"heap","title":"Heap","heading":true,"format":"{usedKB}/{maxKB}","data":{"usedKB":"512MB","maxKB":"2GB"}}`

### 8.2 클라이언트 제어 명령 구조 (APON Inline Protocol)
클라이언트가 서버에 내리는 요청은 APON 인라인 형식(세미콜론 구분)을 사용하며, 선택적으로 `[nodeId]` 접두 구문도 파싱합니다(`CommandOptions`):

```text
command:{commandName};nodeId:{nodeId};{optionKey1}:{value1};...
```

*   **구독 요청 (`subscribe`)**: `command:subscribe;timeZone:Asia/Seoul;nodeToSubscribe:node01;appsToSubscribe:jpetstore;nodeId:node01`
*   **연결 수립 확정 (`established`)**: `command:established;nodeToSubscribe:node01;appsToSubscribe:jpetstore;nodeId:node01`
*   **과거 로그 로드 (`loadPrevious`)**: `command:loadPrevious;nodeId:node01;appId:jpetstore;logId:app;loadedLines:300`
*   **차트 리프레시 (`refresh`)**: `command:refresh;nodeId:node01;appId:jpetstore;type:data/chart;period:day;baseDate:2026-12-23;scope:group`
*   **포커스 전환 (`focus`)**: `command:focus;nodeId:node01;appId:jpetstore`
*   **하트비트 생존 확인 (`ping`)**: `command:ping` → 서버 응답: `node01::pong:{securityToken}`

### 8.3 분산 게이트웨이 브릿지 중계 (`NodeMessageRelayHandler`)
다중 서버 환경에서 외부 망에 노출된 메인 게이트웨이 노드만 클라이언트 브라우저와 웹소켓을 맺고, 내부망에 위치한 복수 워커 노드(`Node-2`, `Node-3` 등)의 지표는 게이트웨이의 `NodeMessageRelayHandler`가 Redis Pub/Sub 백본 채널을 통해 수집하여 일괄 중계합니다. 이때 구독 확정(`{nodeId}::subscribed:alive`)이나 클러스터 멤버십 이벤트(`{nodeId}::node:joined:...`, `{nodeId}::node:statusChanged:...`, `{nodeId}::node:left`) 등 시스템 제어 패킷은 `{nodeId}::...` 형태로 전달되므로, 클라이언트는 단 하나의 웹소켓 세션만으로 클러스터 전체 노드를 통합 관제할 수 있습니다.

## 9. 보안 및 접근 제어 아키텍처

AppMon은 구동 환경에 따라 최적화된 이중화 보안 체계를 제공합니다.

### 9.1 단독(Standalone) 모드: 자체 암호화 토큰 인증 및 웹 보안 헤더
Console 없이 AppMon을 단독으로 구동할 때 활성화되는 자체 보안 아키텍처입니다:

*   **`@Profile("appmon.standalone")` 기반 AOP 가드**:
    *   [`AppMonAuthCheckAspect`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/common/auth/aspect/AppMonAuthCheckAspect.java)가 모든 요청(`+: /**`, `-: /auth-expired`)을 가로채어 인증 여부를 선행 검증합니다.
*   **시간 제한형 PBToken 암호화 토큰 (`TimeLimitedPBTokenIssuer`)**:
    *   [`AppMonTokenIssuer`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/common/auth/AppMonTokenIssuer.java)는 만료 시간(기본 30분)과 데모 모드 플래그를 암호화 서명하여 고유 토큰을 생성합니다.
    *   생성된 토큰은 [`AppMonCookieIssuer`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/common/auth/AppMonCookieIssuer.java)를 통해 현재 애플리케이션 컨텍스트 경로에 맞춘 보안 세션 쿠키(`HttpOnly`, `Path: contextPath`)로 브라우저에 안전하게 주입됩니다.
*   **슬라이딩 세션 갱신 (Sliding Session Expiration)**:
    *   유효한 토큰을 가진 사용자가 요청을 보낼 때마다 `AppMonAuthCheckAspect`가 잔여 시간을 검증하고, 유효한 경우 만료 시한을 자동으로 연장하여 지속적인 관제 편의성을 보장합니다.
*   **선언적 웹 보안 응답 헤더 (`web-security.xml`)**:
    *   `appmon.no-web-security` 프로필이 비활성화된 기본 상태(`!appmon.no-web-security`)에서는 [`web-security.xml`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/resources/com/aspectran/aspectow/appmon/config/rules/web-security.xml)이 HTML 응답(`Accept=text/html`)에 `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `X-XSS-Protection`, `Referrer-Policy`, `Content-Security-Policy(CSP)` 헤더를 자동 주입합니다.

### 9.2 Console 내장(Embedded) 모드: 전사 통합 RBAC 및 보안 연동
*   Aspectow Console과 함께 구동될 때는 Console의 통합 계정 관리(`UserAuthAspect`) 및 역할·권한 기반 접근 제어(`AccessControlAspect`) 시스템에 종속됩니다.
*   `/appmon/**` 경로는 **`MONITOR_VIEW`** 권한 또는 **`SUPER_ADMIN`**, **`ADMIN`**, **`DEMO`** 역할을 보유한 사용자에게만 접근이 허용되며, Console의 세션 IP 바인딩(`STRICT` / `RELAXED` / `NONE`) 하이재킹 방어 및 Remember-Me 토큰 회전 보안 체계와 유기적으로 결합됩니다.

## 10. 운영 모드 비교 (Standalone vs Console Embedded)

Aspectow AppMon은 조직의 인프라 규모와 요구사항에 따라 두 가지 형태로 유연하게 배포될 수 있습니다.

| 비교 항목 | 단독 모드 (Standalone AppMon) | Console 내장 모드 (Embedded AppMon) |
| :--- | :--- | :--- |
| **적합한 환경** | 단일 서비스, 개발/스테이징 환경, 경량 마이크로서비스 | 전사 통합 관제 센터, 멀티 테넌트 엔터프라이즈 환경 |
| **Console 필요 여부** | 불필요 (독립 구동) | 필수 (Aspectow Console 내장 엔진으로 동작) |
| **필수 프로필** | `appmon.standalone` 필수 활성화 | `console.ui` 또는 `console.custom-ui` 프로필로 통합 구동 |
| **사용자 인증/권한** | `TimeLimitedPBTokenIssuer` 기반 자체 세션 쿠키 인증 | Console RBAC(`MONITOR_VIEW`, `SUPER_ADMIN`/`ADMIN`/`DEMO`), IP 바인딩, 감사 로그, Remember-Me |
| **설정 위치** | 대상 애플리케이션의 `/config/appmon/` 디렉토리 | Console 및 개별 노드의 통합 설정 관리(`/config/console/`) |
| **데이터베이스** | 내장 H2 또는 전용 단독 RDBMS (`!appmon.ext-persistence`) | Console 공유 DB 또는 외부/하이브리드 DB(`appmon.ext-persistence`) |
| **내장 부가 기능** | `/framework/anatomy`, `/framework/components` 뷰어 기본 포함 | Console의 Cluster, Scheduler, Build, Vault 등 전사 도구와 통합 |
| **배포 복잡도** | 매우 낮음 (JAR/WAR에 포함하여 즉시 구동) | 중간 (Console 및 노드 관리 체계 수립 필요) |

## 11. Console 없이 AppMon 단독(Standalone) 설치 및 설정 가이드

Console 구축 없이 특정 애플리케이션 서버에 AppMon만 단독으로 구동하고자 할 때는 프로젝트의 **`/config/appmon/`** 디렉토리에 설정 파일들을 구성합니다.

### 11.1 설정 디렉토리 구성 (`/config/appmon/`)

*   **`appmon-config.apon`**: 수집 대상 애플리케이션(`app`), 이벤트, 메트릭, 로그 및 카운터 저장 주기를 정의하는 메인 설정 파일
*   **`node-config.apon`**: 서버 그룹(`group`), 노드(`node`) 및 클러스터 모드(`direct` / `gateway`) 정의 파일
*   **`appmon-rules.xml` & `node-rules.xml`**: `AppMonConfigResolver` 및 `NodeConfigResolver`를 통해 설정 파일들을 로드하고 `NodeManagerFactoryBean`을 등록하는 Aspectran XML 규칙 파일
*   **`appmon.db-{dbType}.properties`**: DB 접속 정보 오버라이드 파일 (예: 내장 H2의 경우 `appmon.db-h2.properties`에 `aspectow.appmon.config.db.h2.path` 경로 지정, 외부 DB 사용 시 `appmon.db-mariadb.properties` 등 작성)

### 11.2 APON 메인 설정 (`appmon-config.apon`) 예시

`appmon-config.apon` 파일에는 모니터링할 애플리케이션(`app`), 수집 이벤트, 메트릭, 로그 및 저장 주기를 정의합니다.

```apon
# DB 카운터 저장 주기 (분 단위, 예: 1분)
counterPersistInterval: 1

# Long-Polling 설정 (WebSocket 미지원 환경)
pollingConfig: {
    pollingInterval: 3000   # 폴링 주기(ms)
    sessionTimeout: 30000   # 세션 만료 시간(ms)
}

# 모니터링 대상 애플리케이션 정의
app: {
    id: jpetstore
    title: JPetStore Webapp
    event: {
        id: activity
        target: jpetstore
        parameters: {
            +: /**
        }
    }
    event: {
        id: session
        target: tow.server/jpetstore
        parameters: {
            # 코드 수정 없이 세션 객체에서 사용자명을 선언적으로 추출
            usernameAttribute: user.account.username
        }
    }
    metric: {
        id: cpu
        title: CPU Usage
        description: 시스템 및 JVM CPU 사용량을 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.CpuUsageReader
        sampleInterval: 1000
        heading: true
        unit: %
    }
    metric: {
        id: heap
        title: Heap Usage
        description: JVM Heap 메모리 사용량을 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.HeapMemoryUsageReader
        sampleInterval: 500
        heading: true
    }
    # Undertow 서버를 사용하는 경우 (jboss.threads.eqe.statistics 활성화 필요)
    metric: {
        id: undertow-tp
        title: Undertow Thread Pool
        description: Undertow 워커 스레드 풀을 모니터링합니다.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.undertow.UndertowThreadPoolMetricsReader
        target: tow.server
        sampleInterval: 500
        heading: true
    }
    # Netty 서버를 사용하는 경우
    # metric: {
    #     id: netty-tp
    #     title: Netty Thread Pool
    #     description: Netty 워커 스레드 풀 및 동시 요청 처리 상태를 모니터링합니다.
    #     reader: com.aspectran.aspectow.appmon.engine.exporter.metric.netty.NettyThreadPoolMetricsReader
    #     target: netty.server
    #     sampleInterval: 30
    #     exportInterval: 900
    #     heading: true
    # }
    log: {
        id: app
        file: /logs/jpetstore.log
        sampleInterval: 300
        lastLines: 300
    }
}
```

### 11.3 주요 APON 파라미터 명세

*   **`counterPersistInterval`**: 이벤트 카운터의 집계 데이터를 DB에 저장하는 주기(분 단위, 기본값: 5분). `0` 설정 시 DB 저장 비활성화.
*   **`pollingConfig`**: Long-Polling 접속 동작을 설정합니다 (`pollingInterval`, `sessionTimeout`).
*   **`app`**: 모니터링할 개별 애플리케이션 단위 (`id`, `title`, `hidden` — `true` 설정 시 기본 대시보드 탭에서 숨기며 URL로 명시적 구독 시 접근 가능).
    *   **`event`**:
        *   `id`: 이벤트 종류 (`activity`, `session`).
        *   `target`: 대상 컨텍스트 식별자 또는 서버 컨텍스트 경로 (`tow.server/<contextName>` 또는 `netty.server/<contextName>`).
        *   `sampleInterval`: 이벤트 샘플링/브로드캐스트 주기(ms).
        *   `reader` / `counter`: 커스텀 `EventReader` / `EventCounter` 구현 클래스명.
        *   `parameters`:
            *   `activity`인 경우: Pointcut `+`/`-` 경로 필터 (예: `+: /**`, `-: /nodes/**/ping`).
            *   `session`인 경우: `usernameAttribute` (프로퍼티 경로, 예: `user.account.username`), `userResolver` (커스텀 `SessionUserResolver` 구현 클래스명 또는 빈 ID).
    *   **`metric`**:
        *   `id`, `title`, `description`: 메트릭 식별자 및 표시 제목/설명.
        *   `reader`: 수집을 담당하는 `MetricReader` 구현 클래스 풀네임.
        *   `target`: 대상 서버 빈 ID (`tow.server`, `netty.server` 등), `parameters`: 추가 인자 (예: HikariCP `poolName`).
        *   `sampleInterval` / `exportInterval`: 샘플링 및 주기적 강제 내보내기 간격(ms).
        *   `heading` (`true`/`false`): 대시보드 상단 노드 메트릭 바에 기본 노출할지 여부.
        *   `format` / `unit`: 표시 포맷 문자열(예: `{usedKB}/{maxKB}`) 및 단위(예: `%`).
    *   **`log`**:
        *   `id`, `title`, `file`: 로그 식별자, 제목 및 테일링 대상 로그 파일 경로.
        *   `archivedDir` / `charset`: 롤링 아카이브 로그 디렉토리(기본값: 로그 파일 하위 `archived`) 및 문자 인코딩.
        *   `sampleInterval`, `lastLines`: 파일 변경 감시 주기(ms) 및 초기 로드 / `loadPrevious` 1회 조회 라인 수.
        *   `maxBatchSize`, `flushDelayMillis`: 로그 라인 배치 버퍼 크기(기본 100라인) 및 플러시 지연 시간(기본 30ms).

### 11.4 단계별 설치 및 구동 가이드

#### 1단계: 수집 대상 애플리케이션 정의 (`/config/appmon/appmon-config.apon`)
`appmon-config.apon` 파일에 모니터링할 `app`, `event`, `metric`, `log` 대상을 정의합니다.

#### 2단계: 노드 클러스터 정의 (`/config/appmon/node-config.apon`)
단일 노드 또는 Direct 모드에서는 `node-config.apon`에 `mode: direct`로 서버 그룹(`group`)과 노드(`node`)를 정의하고, Redis 기반 분산 클러스터를 구성할 때는 `mode: gateway`로 설정합니다.

```apon
# Direct 모드 예시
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

#### 3단계: XML 룰 구성 (`appmon-rules.xml` & `node-rules.xml`)
`appmon-rules.xml`에서 `AppMonConfigResolver`를 통해 설정 파일을 지정하고, `node-rules.xml`을 append 합니다.

```xml
<!-- appmon-rules.xml 예시 -->
<aspectran>
    <bean class="com.aspectran.aspectow.appmon.engine.config.AppMonConfigResolver">
        <properties profile="!prod">
            <item name="configLocation">/config/appmon/appmon-config.apon</item>
        </properties>
        <properties profile="prod">
            <item name="configLocation">/config/appmon/appmon-config-prod.apon</item>
        </properties>
    </bean>

    <!-- 선택 사항: 내장 MaxMind GeoIP2 국가 코드 해석기 빈 등록 -->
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

    <append file="/config/appmon/node-rules.xml"/>
</aspectran>
```

`node-rules.xml`에서는 `NodeConfigResolver`로 `node-config.apon` 경로를 로드하고 `NodeManagerFactoryBean`을 등록합니다. `gateway` 모드를 사용할 때는 `RedisConnectionPoolConfig`(`aspectow.redis.uri`)와 `RemoteCommandManager`를 추가로 구성합니다.

```xml
<!-- node-rules.xml 예시 -->
<aspectran>
    <bean class="com.aspectran.aspectow.node.config.NodeConfigResolver">
        <properties>
            <item name="configLocation">/config/appmon/node-config.apon</item>
        </properties>
    </bean>

    <bean id="nodeManager" class="com.aspectran.aspectow.node.manager.NodeManagerFactoryBean" lazyDestroy="true"/>
</aspectran>
```

#### 4단계: 데이터베이스 접속, WAS 통계 및 프로필 설정

독립형(Standalone) AppMon을 구동하려면 실행 프로필(Profiles), 데이터베이스 접속 정보, 그리고 WAS별 시스템 속성을 바르게 설정해야 합니다.

*   **독립형 필수 프로필 (`appmon.standalone`)**: Console 없이 AppMon을 독립 솔루션으로 구동하려면 **반드시 `appmon.standalone` 프로필 지정이 필수**입니다.
*   **기본 프로필 및 H2 DB**: 기본 구성(`aspectran-config.apon`)에서는 `appmon.standalone`과 내장 `h2` 프로필이 디폴트로 활성화되어 별도 DB 설정 없이 즉시 개발 및 시연 환경을 구동할 수 있습니다.
*   **선택 확장 프로필**:
    *   `gateway`: Redis Pub/Sub 기반 다중 노드 클러스터 관제 활성화
    *   `appmon.custom-ui`: 내장 Thymeleaf 템플릿 대신 `/webapps/appmon/WEB-INF/thymeleaf/` 커스텀 뷰 사용
    *   `appmon.ext-persistence`: 내장 MyBatis 영속성 대신 외부 또는 하이브리드 DB 영속성 계층 연결
    *   `appmon.no-web-security`: 기본 웹 보안 응답 헤더(`web-security.xml`) 비활성화
    *   `cdn-assets`: 대시보드 번들 CSS/JS를 CDN에서 로드
*   **Undertow Thread Pool 지표 수집 속성**: `UndertowThreadPoolMetricsReader`를 사용할 때는 `aspectran-config.apon`의 `system.properties` 또는 JVM 옵션으로 `jboss.threads.eqe.statistics=true` 및 `jboss.threads.eqe.statistics.active-count=true`를 활성화해야 합니다.
*   **RDBMS 변경 및 프로퍼티 파일 추가**: `h2` 대신 다른 데이터베이스(MariaDB, MySQL, PostgreSQL, Oracle 등)를 연동하려면, 해당 DB 프로필(예: `mariadb`)을 지정하고 프로젝트의 `/config/appmon/` 디렉토리에 맞는 프로퍼티 파일(**`appmon.db-mariadb.properties`**)을 추가로 작성해야 합니다.

독립형 AppMon은 일반적으로 `appmon` 컨텍스트 이름으로 구동되므로, 다음과 같이 Java 시스템 속성(System Property)을 통해 실행 프로필과 접속 프로퍼티를 전달합니다.

```bash
# 독립형(appmon.standalone) 모드에서 MariaDB 연동 구동 예시
-Daspectran.profiles.base.appmon=appmon.standalone,mariadb -Dappmon.db-mariadb.url=jdbc:mariadb://127.0.0.1:3306/appmon_db -Dappmon.db-mariadb.username=appmon -Dappmon.db-mariadb.password=your-password
```

## 12. 결론 및 향후 확장성

Aspectow AppMon은 애플리케이션의 런타임 성능을 저해하지 않는 극단적인 경량성과 비침투성을 유지하면서도, 시각적 동역학 트래픽 플로우와 정밀한 시계열 차트, 사전 집계 영속성 아키텍처를 결합하여 차세대 애플리케이션 가시성을 제공합니다.

단독 배포를 통한 민첩한 진단부터 Aspectow Console과 결합된 전사 통합 관제에 이르기까지 일관된 3계층 모델과 유연한 APON 선언적 설정을 바탕으로 어떤 복잡한 엔터프라이즈 환경에서도 신뢰할 수 있는 모니터링 허브의 역할을 수행합니다.
