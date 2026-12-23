---
title: Aspectow AppMon Overview & Architecture Guide
subheadline: Aspectow AppMon
mermaid: true
---

Aspectow AppMon is a high-performance, lightweight monitoring solution for observing, tracking, and visualizing real-time events, system metrics, sessions, and log streams in Aspectran framework-based applications.

## 1. Overview

Aspectow AppMon is a lightweight real-time monitoring and observability platform tailored for Aspectran-based applications operating in distributed and microservice environments. Engineered to impose less than 1% runtime overhead on the monitored applications, AppMon empowers operators and developers to stream and inspect application activities (Activity/Translet), session lifecycles, live logs, JVM internals, and web container (WAS) metrics in real time via an intuitive web dashboard.

AppMon can be deployed **embedded within Aspectow Console** to provide an enterprise-grade, centralized operations and control center, or it can be deployed as an **independent standalone solution on target application servers or dedicated nodes** without installing Console, enabling lightweight and agile operational monitoring.

```mermaid
flowchart TD
    subgraph DataSources["1. Data Sources (Target Applications)"]
        direction TB
        DS_JVM["JVM Resources<br/>(Heap, Non-Heap, CPU, Threads)"]
        DS_WAS["WAS / Containers<br/>(Undertow, Netty Worker Pool)"]
        DS_DB["Connection Pools<br/>(HikariCP MBean)"]
        DS_ACT["Aspectran Activities<br/>(Translet Execution, Latency, Errors)"]
        DS_SESS["User Sessions<br/>(Create, Destroy, Login, GeoIP)"]
        DS_LOG["System & App Logs<br/>(File System Tailing)"]
    end

    subgraph AppMonEngine["2. AppMon Core Collector & Persistence Engine"]
        direction TB
        EX_METRIC["MetricExporter<br/>(CpuUsage, Heap, ThreadPool, HikariPool)"]
        EX_EVENT["EventExporter<br/>(ActivityEventReader, SessionEventReader)"]
        EX_LOG["LogExporter<br/>(Tailer & ReversedLinesFileReader)"]
        EX_CHART["ChartDataExporter<br/>(Time-series Aggregator)"]
        
        TRACKER["UserTrackingListener<br/>(Always-On GeoIP & User Resolver)"]
        COUNTER["In-Memory Counters<br/>(Total / Period Delta / Aux)"]
        PERSIST["PersistManager & Scheduler<br/>(Pre-aggregation 3-Tier DB Engine)"]
    end

    subgraph RelayLayer["3. Real-Time Communication & Relay Layer"]
        direction TB
        WS_RELAY["WebsocketMessageRelayer<br/>(Full-Duplex Streaming, Ping/Pong)"]
        POLL_RELAY["PollingMessageRelayer<br/>(Long-Polling Fallback)"]
        REMOTE_RELAY["NodeMessageRelayHandler<br/>(Distributed Gateway Node Bridge)"]
    end

    subgraph PersistenceLayer["4. Persistent Storage (RDBMS)"]
        direction TB
        DB_RAW["appmon_event_count<br/>(5-min High-Resolution Raw Data)"]
        DB_HOURLY["appmon_event_count_hourly<br/>(1-hour Pre-aggregated Summary)"]
        DB_LAST["appmon_event_count_last<br/>(Latest State & Restart Recovery)"]
    end

    subgraph DashboardUI["5. AppMon Real-Time Web Dashboard"]
        direction TB
        UI_CANVAS["Canvas Traffic Flow<br/>(Black Hole & Prism Dynamics)"]
        UI_SPARK["Inline Sparkline & Popover<br/>(30-point Trend & Min/Max/Avg)"]
        UI_SESSION["Real-Time Session Roster<br/>(Flag Icon, IP, Username, Activity)"]
        UI_LOG["Console Box<br/>(Real-Time Tail & Reverse Infinite Scroll)"]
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

## 2. Key Features

*   **Ultra-Low Latency Real-Time Streaming (Push)**: Uses native WebSocket connections to stream internal server events and metrics without polling delay. For environments behind restrictive firewalls or corporate proxies, it automatically falls back to an intelligent Long-Polling transport.
*   **Non-Intrusive Lightweight Integration**: Integrates into target applications via Aspectran Bean definitions and declarative AOP interceptors without modifying existing business logic or domain code.
*   **Always-On User Tracking & Geolocation**: Operates 24/7/365 to capture client IP addresses and resolve two-letter ISO country codes upon session creation, even when no operator is viewing the dashboard.
*   **Non-Intrusive Username Resolution**: Automatically extracts login identities from complex session attributes (`UserSession`, `Account`, etc.) using declarative property expressions (`usernameAttribute`) or custom `SessionUserResolver` extensions. Also tracks sessionless/stateless requests temporarily for 30 seconds via an IP + User-Agent anonymous key (`clientKey`).
*   **High-Performance Visualization Engine**:
    *   **Canvas-Based Dynamic Traffic Flow**: Employs a physics-based delta-time rendering engine with a central **Black Hole & Prism Lane Dispersion** algorithm, delivering latency-proportional orbital residence and clean horizontal lane alignment.
    *   **Inline Sparklines, Interactive Popovers & Expanded Charts Panel**: Embeds dynamic 30-sample trend lines with automated red alert coloring when thresholds are breached (e.g., CPU >= 85%), delivers detailed dual time-series curves (solid vs. dashed) with real-time Min/Max/Avg statistics via floating popovers, and expands all node metric charts inline at once.
    *   **Reverse Infinite Scrolling Log Console (`loadPrevious`)**: Seamlessly prepends historical log lines from both active log files and archived rolling logs when scrolling to the top while preserving scroll anchoring and continuing real-time tailing.
*   **Pre-Aggregation 3-Tier Storage Architecture**:
    *   Stores data across three distinct tiers—5-minute raw (`appmon_event_count`), 1-hour pre-aggregated summary (`appmon_event_count_hourly`), and last recorded state (`appmon_event_count_last`)—using a flexible auxiliary column (`aux`) to reduce long-term dashboard query loads by over 90%.
*   **Self-Contained Standalone Authentication**: When operating without Aspectow Console, AppMon enforces secure session authentication through `AppMonAuthCheckAspect` and password-based encrypted tokens (`TimeLimitedPBTokenIssuer`) with automatic sliding expiration, and also includes built-in framework diagnostic viewers (`/framework/anatomy`, `/framework/components`).

## 3. Core Architecture & 3-Tier Hierarchy

To effectively monitor complex distributed clusters and multi-server environments, Aspectow AppMon organizes monitoring targets into a structured 3-tier hierarchy: **`Group` (Server Group) - `Node` (Physical/Virtual Server) - `App` (Application Context)**.

```mermaid
graph TD
    subgraph GroupLayer["Group Tier (Logical Server Cluster)"]
        G1["Group 1 (e.g., Production Cluster)"]
        G2["Group 2 (e.g., Staging Cluster)"]
    end

    subgraph NodeLayer["Node Tier (Physical / Virtual Host Instance)"]
        G1 --> N1["Node 1 (192.168.1.10)"]
        G1 --> N2["Node 2 (192.168.1.11)"]
        G2 --> N3["Node 3 (192.168.2.20)"]
    end

    subgraph AppLayer["App Tier (Application Context)"]
        N1 --> A1["App: root (Gateway)"]
        N1 --> A2["App: jpetstore (Webapp)"]
        N2 --> A3["App: root"]
        N2 --> A4["App: jpetstore"]
        N3 --> A5["App: petclinic (Service)"]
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

### Key Engine Components

*   **`AppMonManager`**: The central orchestrator that coordinates the lifecycle of the monitoring system, wiring together application configuration (`AppInfoHolder`), cluster node topologies (`NodeManager`), real-time communication relays (`MessageRelayManager`), and persistent storage (`PersistManager`).
*   **`AppInfoHolder` & `AppInfo`**: Holds and serves metadata and configurations for all monitored application contexts, including events, metrics, and logs.
*   **`ExporterManager`**: Manages a collection of `Exporter` instances and their dedicated background schedulers for a specific application (`appId`) and exporter category (`LOG`, `METRIC`, `EVENT`, `DATA`).
*   **`Exporter`**: The top-level data collection unit dedicated to a specific type of resource.
    *   **`Reader`**: The concrete low-level implementation that extracts metrics or events from underlying subsystems (JMX, JVM Native, OS statistics, servlet contexts, or the file system).
*   **`UserTrackingListener`**: An always-on session listener that permanently injects client IP addresses (`user.ipAddress`) and resolved country codes (`user.countryCode`) into session attributes upon creation.
*   **`CounterPersistSchedule` & `PersistManager`**: Background schedulers and managers that periodically (default: every 5 minutes) persist in-memory event counters into database pre-aggregation tables.
*   **`MessageRelayer` & `MessageRelayManager`**: Manages active client browser relay sessions (`RelaySession`) and routes unicast and broadcast data packets via WebSocket or Long-Polling.
*   **`NodeMessageRelayHandler`**: Bridges and multiplexes telemetry packets from internal remote worker nodes through a public-facing gateway node in multi-server cluster environments.

### Cluster-Wide Integrated Monitoring via Group View

AppMon mirrors its 3-tier hierarchy directly at the UI level, enabling seamless one-click switching between **Single Node View** (deep inspection of an individual server) and **Group View** (consolidated cluster-wide monitoring across all member nodes):

*   **Aggregated Traffic Flow & Counters**: Converges request bullets and `Active Activity` / `Current Period Count` / `Cumulative Total` counters across all active nodes in the group into a unified stream.
*   **Deduplicated Global Active Users & Node Filtering**: Deduplicates distributed sessions across nodes by `userKey` to calculate true cluster-wide `Active Users`, and exposes a `Session Node Filter` (`All`, per-node buttons) to isolate sessions belonging to any specific node.
*   **Group-Scoped Charts & Interleaved Logs**: Renders cluster-wide time-series charts using server-side group rollups (`scope: group`) and interleaves log streams from all member nodes in a single console with `[nodeId]` badges (`.node-badge`).
*   **Dynamic Cluster Membership Sync**: Automatically cleans up stale node sessions/counters and refreshes node filter controls in real time whenever `Node Joined` or `Node Left` cluster events occur.

## 4. Collection Engine & Readers Catalog

AppMon provides a comprehensive suite of built-in readers spanning system hardware metrics, container worker threads, database connection pools, application activities, user sessions, and disk logs.

| Exporter Type | Reader Class Name | Monitored Target & Key Metrics | Recommended Sampling Interval |
| :--- | :--- | :--- | :--- |
| **`metric`** | [`CpuUsageReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/jvm/CpuUsageReader.java) | JVM process CPU usage, host system CPU usage, available processor cores, system load average | 500ms ~ 1000ms |
| **`metric`** | [`HeapMemoryUsageReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/jvm/HeapMemoryUsageReader.java) | JVM Heap memory used, maximum allocatable heap, committed heap | 500ms ~ 1000ms |
| **`metric`** | [`UndertowThreadPoolMetricsReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/undertow/UndertowThreadPoolMetricsReader.java) | Undertow worker thread pool active threads, maximum threads, pool size (requires `jboss.threads.eqe.statistics` properties) | 500ms ~ 1000ms |
| **`metric`** | [`NettyThreadPoolMetricsReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/netty/NettyThreadPoolMetricsReader.java) | Netty EventLoop/Executor thread pool status, active requests/threads, Java Virtual Threads (`VT`), queued tasks | 500ms ~ 1000ms |
| **`metric`** | [`HikariPoolMBeanReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/metric/jdbc/HikariPoolMBeanReader.java) | HikariCP pool status (Used/Active connections, Idle connections, Total connections, Awaiting connections) | 500ms ~ 2000ms |
| **`event`** | [`ActivityEventReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/event/activity/ActivityEventReader.java) | Aspectran Activity/Translet executions, response latency, success/failure counts, stateless client key (`clientKey`) | Instant on execution |
| **`event`** | [`SessionEventReader`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/event/session/SessionEventReader.java) | Session creation/destruction/eviction/residency, active sessions & distinct users, live authentication changes, client IP & geolocation | Instant on lifecycle event |
| **`log`** | [`LogExporter`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/log/LogExporter.java) | Real-time batched tailing via Apache Commons IO `Tailer` + `LogTailerListener` and reverse historical retrieval (`loadPrevious`, including archives) via `ReversedLinesFileReader` | 200ms ~ 500ms |
| **`data`** | [`ChartDataExporter`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/engine/exporter/event/ChartDataExporter.java) | Pre-aggregated time-series statistical datasets (`5m`, `1D`, `1W`, `1M`, `1Y` and `live`/`hour`/`day`/`month`/`year`) for dashboard charts | On-demand refresh |

## 5. Real-Time Dashboard Visualization & UX Architecture

The AppMon dashboard transcends static numerical readouts by leveraging dynamic frontend rendering technologies that allow operators to visually sense system load and user activity.

### 5.1 Canvas-Based Dynamic Traffic Flow (Black Hole & Prism Dynamics)
*   Every incoming HTTP request (`Activity`) is rendered on an HTML5 Canvas as an animated **'Bullet'** traveling from left to right (`TrafficPainter`).
*   **Delta-Time Physics & Page Visibility Optimization**: Ensures smooth animations without dropped frames even during traffic spikes, coalescing arrival counts into 100ms buckets when concurrent bullets exceed `maxBullets` (default: 500). Integrates with `document.hidden` to suspend animation loops when the browser tab is hidden.
*   **Black Hole Residence & Rotational Dynamics**:
    *   Bullets enter the central **Black Hole (processing zone)** and orbit inside for a frame count proportional to server `elapsedTime` (`transitFrames`: 4–50 frames).
    *   As trapped bullets accumulate inside the Black Hole, its accretion aura and rotation speed intensify, visually highlighting server concurrency pressure.
    *   *(Fallback: On narrow tracks where `finishLine <= 120` or when `enableBlackHole: false`, bullets decelerate by up to 60% in straight-line flight according to latency.)*
*   **Prism Lane Dispersion**: Upon ejection from the Black Hole, bullets pass through left/right prism glass gates using a golden-ratio (`0.61803398875`) low-discrepancy lane distribution and travel in clean horizontal parallel lanes to the right finish line.
*   **Hotspots & Hot Core Identification**: Requests from heavy clients with an Activity Intensity exceeding `0.3` generate a glowing **white hot core (Hot Core)** after exiting the Black Hole, enabling instant detection of abnormal traffic surges or aggressive clients.
*   **Color-Coded Health Status**:
    *   **Green**: Requests completed within normal response time thresholds.
    *   **Yellow**: Warning requests where `timeIntensity > 0.5` (**over 2,500ms** latency).
    *   **Red**: Failed requests resulting in unhandled exceptions or 5xx HTTP errors.

### 5.2 Inline Sparklines, Detail Popovers & Expanded Charts Panel
*   **Real-Time Sparklines**: Displays a compact **30-sample** trend line and latest value dot directly beside each resource metric (CPU, Heap, Thread Pools, Connection Pools).
*   **Dynamic Alert Thresholds**: When the CPU metric (`cpu`) reaches **85% or higher**, the sparkline dynamically shifts from blue (`#0284c7`) to alert red (`#ef4444`).
*   **Interactive Popovers & Inline Expanded Charts Panel**:
    *   Clicking any metric card opens a floating popover displaying high-resolution dual time-series curves, while clicking the expand toggle (`btn-toggle-charts` / `metrics-charts-toggle`) unfolds all metric detail cards inline beneath the metrics bar for simultaneous comparison (with scope badges on `app-metrics`).
    *   **Dual Time-Series Representation**:
        *   **CPU**: Process CPU usage (solid line) vs. System CPU usage (dashed line).
        *   **Heap Memory**: Current used memory (solid line) vs. Maximum limit or Committed memory (dashed line).
        *   **Thread Pool / Connection Pool**: Active threads / Used connections (solid line) vs. Total pool size / Max connections (dashed line).
    *   **Real-Time Statistical Summary & Spec Chips**: Computes **Min, Max, and Avg** over the recent 30 samples alongside detail chips for CPU cores/load, exact KB sizes, queued tasks, and pool names.

### 5.3 Reverse Infinite Scroll Log Console (`loadPrevious`) & Multi-Console Controls
*   When an operator scrolls to the very top of the log console (`scrollTop === 0`), a **"Load Previous Logs" (`.load-previous`)** button is exposed.
*   The client issues a `command:loadPrevious` APON command with the earliest loaded line count, and the server's `LogExporter` reads backward by `lastLines` (e.g., 300 lines) across both the active log file and archived rolling logs (`.log`, `.log.gz` in `archivedDir`).
*   The client prepends the historical lines (`log/p`) while maintaining precise **Scroll Anchoring**, ensuring the operator's viewing position remains stable.
*   Console status bar controls also support auto-scroll toggling (`Tailing Switch`), output `Pause/Resume`, `Clear`, half/full-width toggling (`Wide Switch`), and fullscreen `Expand/Compress`.

### 5.4 3-Tier Activity Counters, Interval Timer & Session/Chart UX
*   **Active Activity**: Number of concurrent translets currently executing in the server.
*   **Current Period Count**: Cumulative requests and error counts accumulated during the current sampling interval (e.g., `+94` or `2 / 94`).
*   **Cumulative Total**: Total requests processed since startup or restored from the database.
*   **Period Countdown Timer**: Displays interval progress based on `counterPersistInterval * 60` seconds (default 5 minutes = `280/300`). Upon reaching the end of the interval, accumulated counters are persisted to the database, charts are updated, and the period counter resets.
*   **Session Panel & Multi-Dimensional Chart UX**:
    *   Clicking `Active Users` switches the session roster to an interactive **Session Table View**; the panel also features a Peak Ratio progress bar, `Rejected` alert badge, `Uptime ↔ Start Time` toggle, and mobile `Knob Bar`.
    *   `DashboardChart` supports `5m` (Live) alongside **`1D`, `1W`, `1M`, `1Y`** presets, a smart Date Navigator (`Today`, native Date Picker), native zoom controls (double-click/double-tap), and export options (`View as table`, UTF-8 BOM `Download CSV`, and theme-composited `Download PNG`).

## 6. Session Monitoring & User Tracking Architecture

AppMon integrates **Always-On User Tracking** with **On-Demand Live Broadcasting** into a unified, resource-efficient session monitoring engine.

### 6.1 Lifecycle Separation: Always-On vs. On-Demand

*   **Always-On User Tracking (`UserTrackingListener`)**:
    *   Permanently registered to the target context's `SessionManager` during `SessionEventReader.init()` at server startup.
    *   Runs 24/7/365 in the background to inject client IP addresses and country codes into all newly created sessions, even when no administrators are viewing the UI.
    *   Ensures that when an operator connects later and calls `getAllActiveSessions`, full IP and geographical metadata are immediately available without omissions.
    *   Built-in duplicate registration guards (`registeredTrackingListeners`) guarantee that even if multiple `app` blocks target the same context (`tow.server/demo` or `netty.server/demo`), the listener is registered only once.
*   **On-Demand Live Broadcasting (`SessionEventReadingListener`)**:
    *   Registered only when an operator subscribes to an application's dashboard and unregistered when active subscribers drop to zero (`stop()`), conserving runtime CPU and memory.

### 6.2 Country Code Resolution (`IPCountryResolver`)

AppMon resolves ISO 3166-1 alpha-2 country codes (e.g., `KR`, `US`, `JP`) from client IP addresses using the pluggable `IPCountryResolver` interface:

```java
package com.aspectran.aspectow.appmon.common.support;

public interface IPCountryResolver {
    @Nullable
    String resolveCountryCode(String ipAddress);
}
```

AppMon ships with [`MaxMindIPCountryResolver`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/common/support/MaxMindIPCountryResolver.java) as a built-in implementation backed by MaxMind GeoIP2/GeoLite2 MMDB files (using `MEMORY_MAPPED` zero-copy lookups and `ConcurrentLruCache`). Registering this bean—or a custom `IPCountryResolver` such as a KISA WHOIS OpenAPI implementation—in `appmon-rules.xml` causes AppMon to automatically resolve and inject `user.countryCode`, displaying country flags on the session roster.

### 6.3 Non-Intrusive Username Extraction (`usernameAttribute` & `SessionUserResolver`)

Production enterprise systems frequently store user credentials inside complex domain models rather than simple strings. AppMon provides a 3-tier hierarchy to extract usernames without altering application code:

1.  **Custom Resolver (`userResolver`)**: Preferentially executes a custom bean or class implementing `SessionUserResolver`:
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
2.  **Declarative Property Path Navigation (`usernameAttribute`)**: Evaluates JavaBean nested property paths (e.g., `user.account.username`) to dynamically traverse getters (`session.getAttribute("user").getAccount().getUsername()`):
    ```apon
    event: {
        id: session
        target: tow.server/jpetstore
        parameters: {
            usernameAttribute: user.account.username
        }
    }
    ```
3.  **Default Fallback**: Reads the standard `user.name` session attribute if present.

### 6.4 Real-Time Authentication State Detection

When an unauthenticated guest logs in and authentication objects (e.g., `"user"`) are injected or modified in the session, `SessionEventReader` intercepts `attributeAdded` / `attributeUpdated` events and broadcasts an updated session packet, reflecting login transitions in real time.

### 6.5 Stateless & Sessionless Client Tracking (`tempResident`)

For REST API calls or stateless requests that do not create an HTTP session, `ActivityEventAdvice` generates an anonymous MD5-hashed `clientKey` (`anon:...`) from the client's IP address and `User-Agent` header along with the resolved country code. `DashboardViewer` tracks these clients as temporary session cards (`tempResident`) with a 30-second inactivity expiration timer, providing full visibility even for sessionless traffic.

## 7. Pre-Aggregation Data Persistence Architecture

To guarantee constant query latency in milliseconds across millions of accumulated events, AppMon utilizes a **Pre-Aggregation 3-Tier Storage Architecture**.

```mermaid
flowchart TD
    subgraph Ingest["Real-Time Ingestion Tier"]
        MEM["In-Memory Event Counter<br/>(Total, Period Delta, Aux)"]
    end

    subgraph TieredStorage["Tiered Storage Architecture"]
        direction TB
        T1["1. Raw Tier: appmon_event_count<br/>- Resolution: 5-minute raw records<br/>- Purpose: 5m (Live) detailed view"]
        T2["2. Summary Tier: appmon_event_count_hourly<br/>- Resolution: 1-hour pre-aggregated records<br/>- Purpose: Hour, 1D, 1W, 1M, 1Y long-term charts<br/>- Benefit: ~91.7% fewer records queried"]
        T3["3. Last State: appmon_event_count_last<br/>- Resolution: 1 latest record per event<br/>- Purpose: In-memory counter restoration on restart"]
    end

    subgraph Query["Dashboard Queries"]
        Q_5MIN["5m Live View (Latest 100 Points)"]
        Q_LONG["1D / 1W / 1M / 1Y & Hour View"]
    end

    MEM -- "5-min Schedule (CounterPersistSchedule)" --> T1
    MEM -- "Rollup & Upsert" --> T2
    MEM -- "Update Last State" --> T3

    T1 --> Q_5MIN
    T2 --> Q_LONG
```

### 7.1 Core Schema & Composite Primary Key

The event count tables utilize a composite primary key consisting of `node_id`, `app_id`, `event_id`, and `datetime`, backed by a composite `group_id` index (`*_ix_group`) for group-level aggregations:

*   **`node_id`** (`varchar(50)`): Server node identifier (e.g., `appmon-node1`, `node01`).
*   **`group_id`** (`varchar(50)`): Server group identifier (e.g., `group1`, `cluster-prod`).
*   **`app_id`** (`varchar(50)`): Monitored application identifier (e.g., `jpetstore`, `console`).
*   **`event_id`** (`varchar(50)`): Metric event identifier (`activity`, `session`).
*   **`datetime`**: Data collection timestamp in UTC.

### 7.2 Gauge and Counter Hybrid Recording (`total`, `delta`, `aux`)

*   **`total` (Gauge)**: Cumulative total since event monitoring began (analogous to an automobile's total odometer). Ensures metric continuity across server restarts.
*   **`delta` (Counter)**: Incremental events generated during the previous sampling interval (default: 5 minutes, analogous to a trip meter). Used to compute TPS and request rate curves.
*   **`aux` (Composite Auxiliary Metric — Counter / Gauge)**: A flexible metric column whose semantics adapt to `event_id`:
    *   **`activity` events**: Incremental **error occurrences** during the interval (Counter).
    *   **`session` events**: Snapshot of **Active Users** at collection time (Gauge).

### 7.3 Performance Optimization & Rollup Integrity
At each persistence cycle (default: 5 minutes), `CounterPersistSchedule` inserts a raw row into `appmon_event_count` while simultaneously truncating the timestamp to the hour (`truncatedTo(ChronoUnit.HOURS)`) and upserting into `appmon_event_count_hourly` via `ON DUPLICATE KEY UPDATE` (MySQL/MariaDB), `ON CONFLICT ... DO UPDATE` (PostgreSQL), or `MERGE INTO` (Oracle/H2).

During hourly rollup, `delta` is always summed, while `aux` branches by event semantics: `activity` events accumulate errors (`aux + #{aux}`), whereas `session` events retain the hourly peak via `GREATEST(aux, #{aux})` to preserve accurate Peak Active Users. Periodic views (`1D`, `1W`, `1M`, `1Y`) query bounded ranges (`getChartDataByRange` / `getGroupChartDataByRange`) against `appmon_event_count_hourly`, avoiding full scans over millions of raw rows.

## 8. Real-Time Communication & Relay Architecture

AppMon implements a streamlined text protocol and distributed relay architecture to efficiently handle both single-instance and multi-node cluster deployments.

### 8.1 Server-to-Client Push Message Format
Telemetry packets pushed from the server to web clients follow a colon-delimited structure including node, application, and exporter identifiers:

```text
{nodeId}:{appId}:{exporterType}[/{subType}]:{exporterName}:{content}
```

*   **Real-Time Log Stream**: `node01:jpetstore:log:app:[INFO] User logged in...`
*   **Historical Log Prepend**: `node01:jpetstore:log/p:app:[WARN] Cache refreshed...` (Client prepends to console box)
*   **Time-Series Chart Data**: `node01:jpetstore:data/chart:activity:{"labels":[...],"data1":[...],"data2":[...]}`
*   **Session Lifecycle Event**: `node01:jpetstore:event:session:{"numberOfActives":12,"numberOfUsers":10,"createdSessions":[...]}`
*   **Unfocused App Indicator**: `node01:jpetstore:event:_indicate:`
*   **System Metric**: `node01:root:metric:heap:{"name":"heap","title":"Heap","heading":true,"format":"{usedKB}/{maxKB}","data":{"usedKB":"512MB","maxKB":"2GB"}}`

### 8.2 Client Command Protocol (APON Inline)
Commands sent from client browsers to the server utilize APON inline syntax (semicolon-separated) and also support an optional `[nodeId]` prefix shorthand (`CommandOptions`):

```text
command:{commandName};nodeId:{nodeId};{optionKey1}:{value1};...
```

*   **Subscribe Request (`subscribe`)**: `command:subscribe;timeZone:Asia/Seoul;nodeToSubscribe:node01;appsToSubscribe:jpetstore;nodeId:node01`
*   **Connection Establishment (`established`)**: `command:established;nodeToSubscribe:node01;appsToSubscribe:jpetstore;nodeId:node01`
*   **Load Previous Logs (`loadPrevious`)**: `command:loadPrevious;nodeId:node01;appId:jpetstore;logId:app;loadedLines:300`
*   **Refresh Chart Data (`refresh`)**: `command:refresh;nodeId:node01;appId:jpetstore;type:data/chart;period:day;baseDate:2026-12-23;scope:group`
*   **Switch Focus (`focus`)**: `command:focus;nodeId:node01;appId:jpetstore`
*   **Heartbeat Ping (`ping`)**: `command:ping` → Server response: `node01::pong:{securityToken}`

### 8.3 Distributed Gateway Bridge (`NodeMessageRelayHandler`)
In multi-server architectures, client browsers establish a single WebSocket connection to a public gateway node. Telemetry from internal private worker nodes (`Node-2`, `Node-3`) is collected by the gateway's `NodeMessageRelayHandler` over a Redis Pub/Sub backbone and multiplexed over the existing client connection. System control packets such as subscription confirmations (`{nodeId}::subscribed:alive`) and cluster membership events (`{nodeId}::node:joined:...`, `{nodeId}::node:statusChanged:...`, `{nodeId}::node:left`) use the `{nodeId}::...` format, allowing seamless cluster-wide monitoring through a single WebSocket session.

## 9. Security & Access Control Architecture

AppMon provides tailored dual security mechanisms depending on its operational mode.

### 9.1 Standalone Mode: Token-Based Authentication & Web Security Headers
Active when running AppMon independently without Aspectow Console:

*   **`@Profile("appmon.standalone")` AOP Guard**:
    *   [`AppMonAuthCheckAspect`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/common/auth/aspect/AppMonAuthCheckAspect.java) intercepts requests (`+: /**`, `-: /auth-expired`) to verify credentials prior to execution.
*   **Time-Limited PBToken Authentication (`TimeLimitedPBTokenIssuer`)**:
    *   [`AppMonTokenIssuer`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/common/auth/AppMonTokenIssuer.java) signs and generates encrypted password-based tokens encapsulating expiration windows (default: 30 minutes) and demo flags.
    *   Tokens are transmitted as secure HTTP cookies (`HttpOnly`, `Path: contextPath`) matching the application's context path via [`AppMonCookieIssuer`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/java/com/aspectran/aspectow/appmon/common/auth/AppMonCookieIssuer.java).
*   **Sliding Session Expiration**:
    *   Valid incoming requests automatically refresh and slide the token expiration window, enabling uninterrupted monitoring sessions during active operation.
*   **Declarative Web Security Headers (`web-security.xml`)**:
    *   When `appmon.no-web-security` is not active (`!appmon.no-web-security`), [`web-security.xml`](https://github.com/aspectran/aspectow/blob/main/appmon/src/main/resources/com/aspectran/aspectow/appmon/config/rules/web-security.xml) automatically injects `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `X-XSS-Protection`, `Referrer-Policy`, and `Content-Security-Policy (CSP)` headers for HTML requests (`Accept=text/html`).

### 9.2 Console Embedded Mode: Integrated Enterprise RBAC
*   When running embedded within Aspectow Console, AppMon delegates authentication (`UserAuthAspect`) and authorization (`AccessControlAspect`) to Console's centralized security framework.
*   Access to `/appmon/**` requires the **`MONITOR_VIEW`** permission or **`SUPER_ADMIN`**, **`ADMIN`**, or **`DEMO`** role, seamlessly integrating Console's Session IP Binding (`STRICT` / `RELAXED` / `NONE`) hijacking protection, Remember-Me token rotation, and audit logging.

## 10. Operational Mode Comparison (Standalone vs. Console Embedded)

Aspectow AppMon adapts to diverse architectural requirements through two primary deployment topologies:

| Evaluation Aspect | Standalone AppMon | Embedded in Aspectow Console |
| :--- | :--- | :--- |
| **Target Environment** | Single services, dev/staging servers, lightweight microservices | Centralized enterprise operations centers, multi-tenant clouds |
| **Console Prerequisite** | None (Fully autonomous) | Requires Aspectow Console |
| **Active Profile** | Requires `appmon.standalone` | Runs under `console.ui` or `console.custom-ui` profile |
| **Authentication & RBAC** | Self-contained `TimeLimitedPBTokenIssuer` session cookies | Console RBAC (`MONITOR_VIEW`, `SUPER_ADMIN`/`ADMIN`/`DEMO`), IP binding, audit trails, Remember-Me |
| **Configuration Path** | Monitored application's `/config/appmon/` directory | Unified Console management and node configurations (`/config/console/`) |
| **Database** | Embedded H2 or dedicated external RDBMS (`!appmon.ext-persistence`) | Shared Console database or external/hybrid DB (`appmon.ext-persistence`) |
| **Built-in Utilities** | Includes `/framework/anatomy` and `/framework/components` viewers | Integrated with Console Cluster, Scheduler, Build, and Vault tools |
| **Deployment Overhead** | Minimal (Included directly in application archive) | Moderate (Requires Console cluster setup) |

## 11. Standalone Installation & Configuration Guide (Without Console)

To deploy AppMon as an independent monitoring solution on an application server, configuration files are placed under the project's **`/config/appmon/`** directory.

### 11.1 Configuration Directory Structure (`/config/appmon/`)

*   **`appmon-config.apon`**: Main configuration file defining target applications (`app`), events, metrics, logs, and counter persistence intervals.
*   **`node-config.apon`**: Server group (`group`), node (`node`), and cluster mode (`direct` / `gateway`) definitions.
*   **`appmon-rules.xml` & `node-rules.xml`**: Aspectran XML rule files configuring `AppMonConfigResolver`, `NodeConfigResolver`, and `NodeManagerFactoryBean`.
*   **`appmon.db-{dbType}.properties`**: Property override files for DB connections (e.g., `appmon.db-h2.properties` setting `aspectow.appmon.config.db.h2.path` for embedded H2, or `appmon.db-mariadb.properties` for external RDBMS).

### 11.2 APON Main Configuration (`appmon-config.apon`) Example

The `appmon-config.apon` file specifies target applications, events, metrics, logs, and persistence schedules:

```apon
# DB persistence interval (in minutes, e.g., 1 minute)
counterPersistInterval: 1

# Long-Polling configuration for non-WebSocket environments
pollingConfig: {
    pollingInterval: 3000   # Polling interval (ms)
    sessionTimeout: 30000   # Session expiration (ms)
}

# Monitored application definition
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
            # Declaratively extract username from session objects without code changes
            usernameAttribute: user.account.username
        }
    }
    metric: {
        id: cpu
        title: CPU Usage
        description: Monitors system and JVM CPU utilization.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.CpuUsageReader
        sampleInterval: 1000
        heading: true
        unit: %
    }
    metric: {
        id: heap
        title: Heap Usage
        description: Monitors JVM Heap memory consumption.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.HeapMemoryUsageReader
        sampleInterval: 500
        heading: true
    }
    # For Undertow server (requires jboss.threads.eqe.statistics properties)
    metric: {
        id: undertow-tp
        title: Undertow Thread Pool
        description: Monitors Undertow worker thread pool resources.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.undertow.UndertowThreadPoolMetricsReader
        target: tow.server
        sampleInterval: 500
        heading: true
    }
    # For Netty server
    # metric: {
    #     id: netty-tp
    #     title: Netty Thread Pool
    #     description: Monitors Netty worker thread pool and concurrent request processing.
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

### 11.3 Key APON Parameter Specifications

*   **`counterPersistInterval`**: Interval in minutes for saving aggregated event counters to the DB (default: 5 minutes; setting to `0` disables persistence).
*   **`pollingConfig`**: Configures Long-Polling connection timeouts and intervals (`pollingInterval`, `sessionTimeout`).
*   **`app`**: Monitored application configuration unit (`id`, `title`, `hidden` — setting `hidden: true` hides the app from default tabs while still permitting explicit subscription).
    *   **`event`**:
        *   `id`: Event type (`activity`, `session`).
        *   `target`: Target context identifier (`tow.server/<contextName>` or `netty.server/<contextName>`).
        *   `sampleInterval`: Sampling/broadcast interval in milliseconds.
        *   `reader` / `counter`: Custom `EventReader` / `EventCounter` implementation class names.
        *   `parameters`:
            *   For `activity`: Pointcut `+`/`-` path filters (e.g., `+: /**`, `-: /nodes/**/ping`).
            *   For `session`: `usernameAttribute` (JavaBean property path), `userResolver` (custom `SessionUserResolver` class or bean ID).
    *   **`metric`**:
        *   `id`, `title`, `description`: Metric identifier, display title, and description.
        *   `reader`: Fully qualified class name of `MetricReader` implementation.
        *   `target`: Target server bean ID (`tow.server`, `netty.server`, etc.); `parameters`: custom arguments (e.g., HikariCP `poolName`).
        *   `sampleInterval` / `exportInterval`: Sampling and forced periodic export intervals in milliseconds.
        *   `heading` (`true`/`false`): Whether to display the metric in the top node metrics bar.
        *   `format` / `unit`: Display format template (e.g., `{usedKB}/{maxKB}`) and unit label (e.g., `%`).
    *   **`log`**:
        *   `id`, `title`, `file`: Log identifier, title, and file path for real-time tailing.
        *   `archivedDir` / `charset`: Rolling archive directory (defaults to `archived` under the log file's parent directory) and character encoding.
        *   `sampleInterval`, `lastLines`: File polling interval (ms) and initial/reverse-scroll line count.
        *   `maxBatchSize`, `flushDelayMillis`: Batch buffer size (default: 100 lines) and flush delay (default: 30ms).

### 11.4 Step-by-Step Installation & Setup

#### Step 1: Define Target Applications (`/config/appmon/appmon-config.apon`)
Define monitored `app`, `event`, `metric`, and `log` targets in `appmon-config.apon`.

#### Step 2: Define Node Clusters (`/config/appmon/node-config.apon`)
Define server groups (`group`) and server nodes (`node`) with `mode: direct` for standalone/direct setups, or `mode: gateway` when building a Redis-backed distributed cluster:

```apon
# Direct mode example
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

#### Step 3: Configure XML Rules (`appmon-rules.xml` & `node-rules.xml`)
In `appmon-rules.xml`, configure `AppMonConfigResolver` to load the APON configuration and append `node-rules.xml`:

```xml
<!-- Example appmon-rules.xml -->
<aspectran>
    <bean class="com.aspectran.aspectow.appmon.engine.config.AppMonConfigResolver">
        <properties profile="!prod">
            <item name="configLocation">/config/appmon/appmon-config.apon</item>
        </properties>
        <properties profile="prod">
            <item name="configLocation">/config/appmon/appmon-config-prod.apon</item>
        </properties>
    </bean>

    <!-- Optional: Register built-in MaxMind GeoIP2 Country Resolver Bean -->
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

In `node-rules.xml`, load `node-config.apon` via `NodeConfigResolver` and register `NodeManagerFactoryBean`. When using `gateway` mode, additionally configure `RedisConnectionPoolConfig` (`aspectow.redis.uri`) and `RemoteCommandManager`:

```xml
<!-- Example node-rules.xml -->
<aspectran>
    <bean class="com.aspectran.aspectow.node.config.NodeConfigResolver">
        <properties>
            <item name="configLocation">/config/appmon/node-config.apon</item>
        </properties>
    </bean>

    <bean id="nodeManager" class="com.aspectran.aspectow.node.manager.NodeManagerFactoryBean" lazyDestroy="true"/>
</aspectran>
```

#### Step 4: Database Connection, WAS Statistics & Profile Configuration

To run standalone AppMon, configure execution profiles, DB connection parameters, and required WAS system properties:

*   **Mandatory Standalone Profile (`appmon.standalone`)**: Running AppMon without Console **requires activating the `appmon.standalone` profile**.
*   **Default Profile & Embedded H2 DB**: In the default configuration (`aspectran-config.apon`), `appmon.standalone` and embedded `h2` profiles are active by default, allowing immediate startup without external database setups.
*   **Optional Feature Profiles**:
    *   `gateway`: Enables Redis Pub/Sub multi-node cluster monitoring.
    *   `appmon.custom-ui`: Overrides built-in Thymeleaf templates with custom views under `/webapps/appmon/WEB-INF/thymeleaf/`.
    *   `appmon.ext-persistence`: Replaces the built-in MyBatis persistence layer with an external or hybrid DB setup.
    *   `appmon.no-web-security`: Disables default web security response headers (`web-security.xml`).
    *   `cdn-assets`: Loads bundled dashboard CSS/JS assets from CDN.
*   **Undertow Thread Pool Statistics Properties**: When using `UndertowThreadPoolMetricsReader`, enable `jboss.threads.eqe.statistics=true` and `jboss.threads.eqe.statistics.active-count=true` in `aspectran-config.apon` (`system.properties`) or via JVM arguments.
*   **External RDBMS Support**: To connect to MariaDB, MySQL, PostgreSQL, or Oracle, activate the corresponding profile (e.g., `mariadb`) and create the matching property file (**`appmon.db-mariadb.properties`**) under `/config/appmon/`.

Standalone AppMon typically runs under the `appmon` context name. Supply execution profiles and database connection parameters via Java system properties:

```bash
# Example running standalone (appmon.standalone) with MariaDB
-Daspectran.profiles.base.appmon=appmon.standalone,mariadb -Dappmon.db-mariadb.url=jdbc:mariadb://127.0.0.1:3306/appmon_db -Dappmon.db-mariadb.username=appmon -Dappmon.db-mariadb.password=your-password
```

## 12. Conclusion & Future Extensibility

Aspectow AppMon delivers modern application observability by marrying non-intrusive lightweight instrumentation with dynamic Canvas physics rendering, high-resolution time-series sparklines, and pre-aggregated 3-tier persistence.

From agile single-node troubleshooting to enterprise-wide multi-cluster telemetry powered by Aspectow Console, AppMon's consistent 3-tier model and declarative APON configurations serve as a reliable, high-performance monitoring hub across any enterprise environment.
