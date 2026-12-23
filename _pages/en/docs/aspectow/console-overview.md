---
title: Aspectow Console Overview & Integrated Architecture
subheadline: Aspectow Console
mermaid: true
---

Aspectow Console is a next-generation enterprise operations platform designed to centrally manage and control distributed node clusters, schedulers, real-time observability, build and deployment pipelines, security vaults, and runtime diagnostic tools across the Aspectran-based application server ecosystem.

## 1. Background & Core Vision

### The Challenge of Distributed Enterprise Environments

Modern enterprise web application environments have rapidly evolved from single monolithic servers into distributed architectures consisting of dozens or hundreds of microservices and node clusters. In these large-scale distributed setups, simply observing heap memory and CPU metrics on individual servers is insufficient to ensure business continuity.

Operational engineering teams in production environments continuously face several intertwined challenges:

*   **Disconnection Between Observability and Controllability**: Even when anomalies are detected on APM dashboards, operators must open separate SSH terminals and log into individual servers to restart processes or tail log files—incurring significant context-switching overhead.
*   **Uncontrollable Distributed Schedulers**: A lack of central control points to track execution states, failure records, and concurrency for batch scheduling tasks spread across multiple nodes, making it difficult to safely pause or manually trigger specific jobs.
*   **Configuration & Credential Drift**: Sensitive assets such as database credentials, external API keys, and master encryption keys are distributed in plaintext across node configuration files, complicating security audits and change management.
*   **Uncoordinated Build and Deployment Histories**: Inability to systematically trace hotfix builds, deployment script execution logs, Git commit hashes, and build terminal outputs across cluster nodes.

### Unifying Observability and Controllability

Aspectow Console was engineered to bridge this operational gap.

Previously, monitoring capabilities were delivered through a dedicated standalone solution known as `Aspectow AppMon`. However, true enterprise operations require more than merely viewing system metrics (Observability)—they demand the ability to immediately intervene and control system state (Controllability).

Aspectow Console completely embeds AppMon's proven, high-performance real-time observability engine as a first-class citizen, while integrating distributed node lifecycle control, remote command execution, build and deployment orchestration, encrypted system vaults, runtime framework diagnostics, and fine-grained RBAC governance into a single, cohesive web interface.

## 2. System Architecture & Core Design Principles

Aspectow Console adheres to four core design principles to deliver a vendor-neutral, highly available distributed architecture.

### 2.1. Self-Contained Every-Node Console Architecture

Legacy WAS products (e.g., WebLogic, WebSphere) required dedicated, heavy administrative servers (Admin Server / DMGR). This model introduced a dangerous **Single Point of Failure (SPOF)**, where an admin server outage paralyzed cluster-wide management.

Aspectow Console overcomes this architectural limitation with a **self-contained node model**:

*   **Single Codebase & Profile Control**: Every Aspectow server node inherently embeds the management console module. Rather than maintaining separate console binaries, nodes operate as full web console servers when the `console.ui` (built-in classpath UI) or `console.custom-ui` (external `/webapps/console` override) profile is active, or as headless worker nodes (`*-context-console-headless.xml`) with all web UI endpoints excluded when neither UI profile is enabled.
*   **High Availability Without SPOF**: If any single node goes down, administrators can connect to the web interface of any surviving node in the cluster to observe and control system state.
*   **Ultra-Low-Latency Local Data Bus**: Because the management console and server engine run collaboratively within the same JVM memory space, diagnostics and metric collection incur zero remote network API overhead.

### 2.2. Shared Database Architecture

All metadata managed by Aspectow Console—administrator accounts, RBAC permissions, encrypted Vault assets, Remember-Me tokens, distributed build histories and audit records, security audit logs, cluster-wide resource alert thresholds (`asc_system_setting`), user notification preferences, device push subscriptions, in-app notification history, and cluster-wide VAPID keys—represents **cluster-wide state**.

Consequently, Aspectow Console establishes a **Shared Database** architecture as its standard deployment pattern:

*   **Decentralized Persistence**: Each node records remote build runs, node state transitions, user audit trails, and real-time alert history directly to the shared database via local transactions without routing through a central coordinator.
*   **Single Source of Truth**: Whether administrators connect through a load balancer to arbitrary nodes or individual instances restart, all web views and REST/WebSocket/SSE endpoints consistently read cluster state and history from the shared database.
*   **Zero-Config Cluster VAPID Key Synchronization**: The first node to boot automatically generates an elliptic-curve VAPID key pair, persists it to the shared database (`asc_vapid_key`), and maintains a local file backup (`vapid-key.properties`), ensuring all cluster nodes share the exact same key without manual file copies or environment variable injection, completely eliminating authentication mismatches (`401 Unauthorized`).
*   **Broad RDBMS Support**: Offers native support for H2 (including `AUTO_SERVER=TRUE` for local multi-node development sharing), MariaDB, MySQL, Oracle, and PostgreSQL, complete with pre-optimized DDL schemas and MyBatis mappers.

### 2.3. System Architecture Diagram

Aspectow Console is organized into a modular 5-tier architecture spanning presentation, security, core engines, messaging, and shared persistence.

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

### 2.4. Flexible Cluster Communication Modes (`direct` vs `gateway`)

Supports two communication pipelines tailored to network topologies and infrastructure scale:

*   **Direct Communication Mode (`mode: direct`)**:
    *   The **browser client (`ConsoleClient`) establishes direct WebSocket (`/nodes/{nodeId}/websocket/{token}`) or Long-Polling connections** to each statically configured node's host and port declared in `node-config-direct.apon`.
    *   Eliminates external message broker dependencies (Redis), making it the most cost-effective and straightforward choice for single-host setups, on-premises static IP networks, and small server clusters. (Server-side multi-node relay features such as cross-node bulk execution, remote build dispatch, and distributed job locking require `gateway` mode with Redis.)
*   **Gateway Communication Mode (`mode: gateway`)**:
    *   Leverages a Redis Pub/Sub message bus backed by a high-performance Lettuce asynchronous connection pool (`NodeMessagePublisher` / `NodeMessageSubscriber`, `ClusterEventSubscriber`).
    *   Because the console server acts as the gateway, outbound-only Redis connections from worker nodes enable full remote management, dynamic node registration, and distributed scheduler locking (`RedisScheduledJobLockProvider`), even behind NAT gateways, firewalls, or dynamic IP allocations.
    *   Essential for cloud-native environments like Kubernetes Pods or AWS Auto Scaling Groups where nodes dynamically scale up and down.

## 3. Core Functional Domains & Deep Architecture

Aspectow Console provides eight primary operational domains for comprehensive infrastructure control:

### 3.1. Cluster Node Lifecycle Management (Node Management)

Provides centralized visibility and control over the real-time health and operational status of all participating cluster nodes.

*   **Real-Time Heartbeat Monitoring**: Collects periodic pulse packets sent by `NodeReporter` to the Redis registry (default: `10s`, `pulseInterval: 10000ms`, default timeout: `60s`) alongside browser WebSocket pings (default: `50s`) to diagnose real-time node states (`LIVE`, `PAUSED`, `STOPPING`, `DEAD`).
*   **Node Profiles & Contextual Navigation**: Displays each node's unique ID, title, host address, service port, assigned group (`gateway` mode), and console-dedicated flag (`console`) as interactive cards, with quick transitions to **AppMon Metrics popups**, the **Remote Command Center**, and **Build Audit History popups**. (Detailed OS, Java runtime, and JVM metrics are inspected via the `sysinfo` remote command and AppMon views.)
*   **Fine-Grained Lifecycle Control (`ClusterActivity`)**:
    *   **Restart Service (Hot)**: Recreates the `ActivityContext` in-JVM without terminating the process, hot-reloading application bean rules and classes.
    *   **Restart Server (Cold)**: Spawns `daemon.sh`/`service.sh restart` into an independent OS session/process group (`nohup` / `cmd.exe start`) via `DetachedRestartRunner` to safely reboot the daemon process, and automatically tracks recovery via `/cluster/build/health/{nodeId}` until the node returns `LIVE`.
    *   **Pause / Resume**: Temporarily suspends or resumes incoming request handling and background execution on web services (excluding the `console` context).
    *   **Bulk Action**: Executes any of the four lifecycle actions (`pause`, `resume`, `restart-service`, `restart-server`) across multiple selected nodes or groups simultaneously, with an `Exclude Console` safety option.

### 3.2. Integrated Distributed Build & Deployment (Build & Deployment)

Aspectow Console embeds a native CI/CD orchestration engine capable of triggering builds and deployments directly on targeted cluster nodes.

*   **Whitelist-Based Remote Script Execution (`LocalScriptRunner`)**: Safely triggers pre-approved Linux (`.sh`) and Windows (`.bat`) deployment scripts (`1-pull` through `9-pull_deploy_config_webapps_only`, `daemon.sh`/`daemon.bat`, `service.sh`) across a single node, group, service nodes (`targetServices`), or all cluster nodes. Enforces safe Git ref validation for branch/tag deployments and node-level `ReentrantLock` concurrency control.
*   **Detached Server Restart (`DetachedRestartRunner`)**: Executes server restart scripts in a detached OS process group so child processes survive parent JVM termination.
*   **Real-Time Build Console Streaming (`WebsocketBuildDeployBridge`)**: Streams standard output (StdOut) and error output (StdErr) to browser views via WebSocket as an interactive ANSI color terminal with multi-node tabs.
*   **GZIP Log Compression & SHA-256 Integrity Audit (`BuildAuditService`)**: Persists operator identity, Git branch, pre- and post-build commit hashes, exit codes, execution duration, and SHA-256 integrity digests into `asc_build_history`, while storing console output in `asc_build_log` (GZIP-compressed + Base64-encoded when exceeding 1 KB) with tamper verification and CSV compliance report export.

### 3.3. Remote Command Center

Executes Aspectran daemon management commands directly on targeted cluster nodes without requiring SSH credentials.

*   **Daemon CLI & Bidirectional Streaming Bridge**: Runs built-in Aspectran daemon commands (`sysinfo`, `translet`, `pause`, `resume`, `anatomy`, `components`, etc.) via `DefaultDaemonService`, broadcasting output across single nodes or all active nodes in real time through `WebsocketCommandBridge` and Long-Polling (`PollingCommandBridge`) emulators.
*   **Access Control & Completion Notifications**: Command execution is restricted strictly to `SUPER_ADMIN` and holders of `COMMAND_EXECUTE` permissions (with `DEMO` users sandboxed to `sysinfo` and the `demo/commands/hello` translet), and command completions or warnings dispatch real-time `COMMAND` notifications to authorized operators.

### 3.4. Distributed Scheduler Management (Scheduler Management)

Centrally oversees distributed batch jobs running across Aspectran's Quartz-based scheduling services.

*   **Dashboard View & Detail View**: Provides a cluster-wide **Dashboard View** summarizing active schedules, active jobs, isolated items, and an aggregated real-time scheduler log console, alongside a node-specific **Detail View** inspecting registered `ScheduleRule`/`ScheduledJobRule` definitions (Cron/Simple trigger types, Cron expressions, `ACTIVE`/`DISABLED` state, `isolated` flag) with live log tailing and reverse historical log browsing powered by `SchedulerLogExporter`.
*   **Dynamic Enable/Disable & Bulk Control**: Dynamically toggles non-isolated (`!isolated`) schedules and individual jobs between enabled (`enable`) and disabled (`disable`) states on single or multiple target nodes via Bulk Control.
*   **Redis Distributed Job Locking (`RedisScheduledJobLockProvider`)**: Automatically enforces cluster-wide Redis locks in `gateway` mode so scheduled jobs run on only one node per trigger cycle (`SIMPLE` triggers are automatically forced into `isolated=true` mode by `NodeManagerBuilder` to prevent multi-node clock-drift collisions).

### 3.5. AppMon Real-Time Observability Engine

Integrated natively as a first-class citizen (`com.aspectran:aspectow-appmon`), AppMon delivers high-performance real-time telemetry.

*   **Traffic Flow Analysis**: Visualizes real-time traffic on an HTML5 Canvas alongside transactions per second (TPS), latency trends, and HTTP error rates (4xx, 5xx).
*   **Active Session Tracking & Geolocation**: Combines secure client IP extraction via `WebUtils` with `IPCountryResolver` to display active session counts, per-session activity counters, and originating countries (ISO 2-letter codes).
*   **Non-Intrusive Username Resolution**: Extracts authenticated usernames from HTTP sessions using declarative configuration (such as `usernameAttribute: USER_INFO.username` or `user.account.username`) without altering application code.
*   **System Telemetry & Log Tailing**: Monitors JVM CPU (`CpuUsageReader`), JVM heap allocation (`HeapMemoryUsageReader`), HikariCP (`HikariPoolMBeanReader`), and Undertow/Netty worker thread pools (`UndertowThreadPoolMetricsReader`, `NettyThreadPoolMetricsReader`, with Undertow, Netty, and Jetty server contexts all supported), plus live log file tailing and reverse log scrolling.
*   **Time-Series Persistence & Dynamic Rollups**: `CounterPersistSchedule` persists short-interval counters (`appmon_event_count`, default 5 minutes via `counterPersistInterval`), hourly rollups (`appmon_event_count_hourly`), and latest state (`appmon_event_count_last`) to the database, while daily, monthly, and yearly charts are dynamically aggregated via SQL `GROUP BY` over `appmon_event_count_hourly` for fast long-term historical queries.

### 3.6. System Vault & Encrypted Asset Management

Centrally and securely stores sensitive infrastructure credentials using Aspectran's Password-Based Encryption (PBE) engine.

*   **Three PBE Token Types (`VaultServiceImpl`)**: Stores raw PBE-encrypted strings (`SIMPLE`), APON-structured persistent tokens (`PERSISTENT` via `PBTokenIssuer`), and expirable APON tokens (`TIME_LIMITED` via `TimeLimitedPBTokenIssuer`) within the `asc_vault` table.
*   **Master Key Governance & Audit Logging**: Viewing the system encryption password (`/vault/encryption-password`) is strictly restricted to `SUPER_ADMIN` and recorded in `asc_audit_log` (`ENCRYPTION_PASSWORD_VIEW`), alongside all Vault CRUD actions (`VAULT_CREATE`, `VAULT_UPDATE`, `VAULT_DELETE`).
*   **Interactive Vault Tool (`/vault/tool`)**: Provides an interactive lab to encrypt and decrypt payloads using selectable PBE algorithms, passwords, and salts with reusable execution history.

### 3.7. Runtime Framework Diagnostics & Developer Tools

Provides developer- and operator-friendly utilities to inspect runtime framework internals and test expressions or patterns without code redeployments.

*   **Framework Components (`/framework/components/`)**: Powered by `ComponentInspectorService`, inspects runtime configuration specs of core components (14 specialized views plus Raw JSON—covering Multipart, SqlSessionFactory, TemplateRenderer, SchedulerService, SessionManager, LocaleResolver, CorsProcessor, RedisClient, etc.) across multiple `ActivityContext` instances on both the local node and remote node groups.
*   **Framework Anatomy (`/framework/anatomy/`)**: Uses `AnatomyDataService` to dissect and inspect all registered configurations, translets, beans, event listeners, aspects, schedules, templates, and type converters in structured APON format across local and remote node groups.
*   **Wildcard Tester (`/framework/wildcard/`)**: Tests Aspectran wildcard pattern matching (`WildcardPattern`, `WildcardMatcher`, `WildcardMasker`), match weights, and masked segments in real time.
*   **AsEL Tester (`/framework/asel/`)**: Evaluates and tests Aspectran Expression Language (AsEL) expressions dynamically against live runtime contexts.
*   **APON Converter (`/framework/apon/`)**: Validates APON (Aspectran Parameter Object Notation) data structures and performs bidirectional conversions with JSON and XML.

### 3.8. Progressive Web App (PWA) & Real-Time Web Push Notifications

Provides a comprehensive notification infrastructure based on W3C and IETF standards to alert operators to critical system events even when browser tabs are closed.

*   **Standalone PWA Desktop & Mobile Experience**: Installs as an independent standalone window application without browser omniboxes on Chromium browsers and iOS (16.4+) Safari, supporting taskbar pinning, app shortcut menus, unread badge sync, and mobile home screen installation.
*   **Dual Real-Time Delivery Channels (Foreground SSE + Background Web Push)**:
    *   **Foreground SSE Stream (`SseEmitterGroup`)**: While the console is open, Server-Sent Events (SSE) synchronize new notifications, read states, bulk clear actions, and unread badge counts instantaneously across all open tabs.
    *   **Zero-Dependency Lightweight Web Push Implementation (`WebPushManager`)**: Pure native implementation of RFC 8291 and RFC 8292 (VAPID) protocols using JDK 21 standard cryptography (EC secp256r1, ECDH, HKDF-SHA256, AES-GCM) and HTTP/2 `HttpClient`, free from heavy external libraries or third-party paid SaaS dependencies.
*   **5 Domain Event Coverage**:
    *   `MONITORING`: Cluster node offline (`CRITICAL`), node recovery (`RESOLVED`), CPU/memory threshold breaches (`CRITICAL`), and resource normalization (`RESOLVED`).
    *   `SCHEDULER`: Distributed scheduler control failures and exceptions (`WARN`).
    *   `BUILD`: Remote build and deployment pipeline completion (`INFO`) or failure (`CRITICAL`) (excluding server restart scripts).
    *   `SECURITY`: Account lockouts triggered by 5 consecutive password failures (`USER_LOCKED`), unallowed IP login attempts (`LOGIN_FAILED_UNALLOWED_IP`), and Remember-Me token theft detection (`REMEMBER_ME_THEFT_DETECTED`).
    *   `COMMAND`: Remote command execution completions (`INFO`) and error warnings (`WARN`).
*   **Sustained Violation Checks & Notification Storm Throttling**: `MonitoringAlertEvaluator` samples local JVM process CPU and heap memory every 30 seconds and fires a single `CRITICAL` alert only after **2 consecutive samples** reach or exceed the global threshold (default `85%` in `asc_system_setting`), suppressing repeated alerts via a state machine (`NORMAL ➔ ALERTING ➔ NORMAL`) until a single `[RESOLVED]` recovery notification is dispatched upon normalization.
*   **Cluster-Wide Reliability**:
    *   **Redis Distributed Lock Deduplication**: Uses atomic Redis locks (`aspectow:notif:dedup:{eventType}:{targetNodeId}`, 15-second TTL) during cluster membership changes to guarantee that exactly one node dispatches the alert across the cluster (falling back to a 15-second local in-memory deduplication lock when Redis is unavailable).
    *   **Zero-Configuration Cluster-Wide VAPID Key Synchronization**: The initial bootstrap node generates an elliptic-curve key pair, persists it to `asc_vapid_key` (alongside a local `vapid-key.properties` backup), and shares it across all nodes to eliminate `401 Unauthorized` mismatches.
    *   **Automatic Browser Re-subscription & Stale Endpoint Pruning**: Detects key rotations on the client to replace outdated push subscriptions automatically, and prunes expired subscriptions returning `404`/`410` responses from push relays.
*   **Declarative Channel Control & Graceful Degradation (`notification-rules.xml`)**: Controls `aspectow.console.notification.enabled` (opt-in, default `false`), `aspectow.console.notification.sse.enabled` (default `true` when notifications are enabled), and `aspectow.console.notification.webPush.enabled` (opt-in, default `false`) alongside selective bean definitions so air-gapped networks can keep in-app/SSE notifications while skipping outbound Web Push, proxy-restricted setups can disable SSE, or the entire subsystem can be disabled.
*   **Permissions-Based Security Gate & Admin Infrastructure Console (`/admin/notification/`)**: Combines a Tier-1 Security Gate (`MONITORING` ➔ `MONITOR_VIEW`, `COMMAND` ➔ `COMMAND_EXECUTE`, `BUILD` ➔ `BUILD_VIEW`, `SECURITY` ➔ `USER_MANAGE`, `SCHEDULER` ➔ `NODE_MANAGE`) with Tier-2 per-user preferences (`asc_user_notification_setting`) so sensitive events reach authorized operators only. Additionally, `SUPER_ADMIN` users manage VAPID keys (inspect and emergency `REGENERATE`), broadcast/1:1 device ping tests, global thresholds, `Active`/`Idle`/`Stale` device subscriptions, and 30d+ stale subscription pruning via `/admin/notification/`.

## 4. Security Governance & Access Control Architecture

Aspectow Console provides defense-in-depth protections designed for enterprise operations handling mission-critical server controls.

### 4.1. Granular RBAC Role and Permission Model

*   **Predefined Role Hierarchy**:
    *   `SUPER_ADMIN`: Unrestricted system authority (node control, remote commands, account & permission management, Vault & encryption password access, CI/CD, and `/admin/notification/` infrastructure management).
    *   `ADMIN`: General operations (`MONITOR_VIEW`, `COMMAND_EXECUTE`, `NODE_MANAGE`, `BUILD_VIEW`, `BUILD_EXECUTE`; access to cluster, scheduler, general Vault, AppMon, and framework diagnostics, excluding user management, `/admin/**`, and system encryption password retrieval).
    *   `BUILDER`: Build and deployment pipeline viewing and execution authority (`BUILD_VIEW`, `BUILD_EXECUTE`).
    *   `VIEWER`: Read-only access to monitoring dashboards, build histories (`MONITOR_VIEW`, `BUILD_VIEW`), and framework diagnostics.
    *   `DEMO`: Sandboxed demonstration role (read permissions are mapped in DB, while all mutating operations—user saves/deletes, build execution/cancellation, node restarts, key regeneration, etc.—are strictly rejected at the code level by `AccessControlAspect` and WebSocket bridges).
*   **Granular Function Permissions**:
    Fine-grained permissions such as `NODE_MANAGE`, `COMMAND_EXECUTE`, `BUILD_EXECUTE`, `BUILD_VIEW`, `MONITOR_VIEW`, `MONITOR_CONTROL`, and `USER_MANAGE` can be combined into custom roles.
*   **Notification Security Gate & Dynamic UI Filtering**:
    Because alert payloads contain sensitive infrastructure data (command outputs, build logs, security audits), a permissions-based Security Gate ensures dispatches reach authorized recipients only. The notification settings modal dynamically displays only the event switches matching the user's assigned permissions, while global CPU/memory thresholds are shown read-only to `MONITOR_VIEW` users (with a `Configure` link to `/admin/notification/` shown to `SUPER_ADMIN` and `DEMO`).

### 4.2. Account Protection & Session Defense

*   **Account Lockout**: 5 consecutive incorrect password attempts automatically transition the account to `LOCKED` (`USER_LOCKED` audit log and `SECURITY` alert).
*   **Forced Initial Admin Password Setup**: Newly created `SUPER_ADMIN` accounts still using a plaintext initial password within 1 hour of creation are forced to change their password via `/auth/setup-password` at login.
*   **Session Fixation Protection**: Invalidates existing sessions (`sessionAdapter.invalidate()`) and issues new session IDs upon successful authentication.
*   **Per-User Session IP Binding (`IpBindingMode`: `STRICT` / `RELAXED` / `NONE`)**: `AccessControlAspect` validates session binding on every request according to the user's configured policy:
    *   `STRICT` (default): Invalidates the session immediately if the request IP differs from the login IP.
    *   `RELAXED`: Permits IP changes on dynamic/mobile networks as long as both `User-Agent` and country code (`IPCountryResolver`) match the login context.
    *   `NONE`: Disables session IP binding validation.
*   **Per-User Allowed IP Whitelisting (`allowedIps`)**: Restricts console access per account to single IPs, wildcards (`192.168.1.*`), CIDRs (`10.0.0.0/8`), or comma/whitespace-separated multi-patterns (`IpAddressUtils.isAllowedIp`).

### 4.3. Persistent Token-Based Remember-Me Architecture

Features a **Persistent Token Rotation mechanism with multi-tier security defense** to keep users authenticated past session timeouts:

*   **Declarative Opt-In Control**: Disabled by default (`false`) in `RememberMeService` (automatically `true` in the `demo` profile) and explicitly enabled via `aspectow.console.auth.rememberMe.enabled` in `console-rules.xml`. (Because starter templates enable it as `true` for convenience, verify this setting according to production security policies.)
*   **Flexible Validity Durations (`DurationUtils`)**: Supports human-readable validity strings such as `"30d"`, `"7d"`, or `"24h"` as well as numeric seconds via `aspectow.console.auth.rememberMe.tokenValiditySeconds` (alias `tokenValidity`, default 30 days).
*   **Series & Token Rotation + PBE-Encrypted Cookie**: Generates a single-use cryptographically random token upon each automated login, updating `asc_persistent_login` and rotating the `PBEncryptionUtils`-encrypted `asc_remember_me` cookie (`HttpOnly: true`, `SameSite: Lax`, `Path: /`).
*   **Theft Detection**: If an attacker attempts access using a stolen, outdated token, token mismatch is flagged, **purging all Remember-Me tokens for that user**, logging an audit event (`REMEMBER_ME_THEFT_DETECTED`), and firing a `SECURITY` alert.
*   **IP (`IpBindingMode`) & User-Agent Verification**: Rejects automated logins if the client `User-Agent` deviates (`REMEMBER_ME_DEVICE_MISMATCH`), and enforces IP checks according to the user's `IpBindingMode` (`STRICT`/`RELAXED`/`NONE`, auditing mismatches as `REMEMBER_ME_IP_MISMATCH`).

### 4.4. Enterprise Security Audit Trail

Key security events—account creation/modification/deletion (`USER_CREATE`, `USER_UPDATE`, `USER_DELETE`), role permission updates (`ROLE_PERM_UPDATE`), Vault CRUD (`VAULT_*`) and system encryption password access (`ENCRYPTION_PASSWORD_VIEW`), account lockouts (`USER_LOCKED`), unallowed IP login rejections (`LOGIN_FAILED_UNALLOWED_IP`), and Remember-Me anomalies (`REMEMBER_ME_*`)—are logged to `asc_audit_log` with **operator ID, action type, target resource, details, client IP, and timestamps**. (Remote build and deployment histories are separately persisted in dedicated compliance tables: `asc_build_history` and `asc_build_log`.)

### 4.5. Declarative Web Security Headers & Sensitive Data Protection

*   **Dedicated Web Security Headers (`web-security.xml`)**: Automatically injects six security headers (`Content-Type: text/html; charset=utf-8`, `Content-Security-Policy`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `X-XSS-Protection: 1; mode=block`, `Referrer-Policy: strict-origin-when-cross-origin`) into browser HTML responses matching `Accept=text/html`.
*   **Profile-Based Header Opt-Out (`console.no-web-security`)**: Cleanly disables built-in header injection when an upstream reverse proxy (Nginx, Cloudflare, etc.) injects global headers or when embedding the console inside a corporate portal `<iframe>`.
*   **XSS Sanitizer & Data Masking (`ConsoleWebUtils`)**: Defends against XSS via `escapeHtml` and `cleanInput`, masks sensitive values via `maskEmail`, `maskIpAddress`, `maskSecret`, and `maskSensitiveApon`, and strips password hashes (`null`) from user list responses.

## 5. Flexible Deployment Topologies

Aspectow's unified codebase architecture and embedded server runtimes (Netty, Undertow, and Jetty) easily accommodate diverse infrastructure topologies via execution profiles.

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

*   **Dedicated Management Node**: Deploys the `aspectow-enterprise` package in an internal secure VPC with the `console.ui` (or `console.custom-ui` for external custom web resources) profile enabled, creating a dedicated console accessible solely via corporate VPN.
*   **Headless Worker Node**: Deploys without `console.ui` or `console.custom-ui` on customer-facing nodes; `*-context-console-headless.xml` blocks console web UI endpoints while running core node, monitoring, scheduler, and remote build agents with minimal attack surface.
*   **Small-Scale All-in-One Integrated Node**: Runs business logic and the console on a single node in resource-constrained environments, secured with IP whitelists (`allowedIps`), `IpBindingMode`, and firewall port separation.

## 6. Relationship with Standalone AppMon

The introduction of Aspectow Console does not deprecate standalone `Aspectow AppMon`. Organizations can choose the best operational model for their needs:

| Dimension | Aspectow AppMon (Standalone) | Aspectow Console (Integrated) |
| :--- | :--- | :--- |
| **Core Purpose** | Pure lightweight application monitoring (APM) | Enterprise-wide node control, CI/CD, governance, and centralized operations |
| **Key Features** | Traffic flow, session tracking, system metrics, log tailing | Full AppMon features + Node Control + Build/Deploy + Scheduler + Vault + Diagnostics + PWA/Alerts + RBAC |
| **Target Setup** | Observing single apps/clusters without server control permissions | Centrally managing multi-node clusters requiring remote operations |
| **Packaging & Config** | Lightweight standalone server (Netty/Undertow/Jetty) or WAR configured with `appmon-rules.xml` alone | Natively embeds `aspectow-appmon` (`appmon-rules.xml` included via `console-rules.xml`) within the same runtime |
| **Interoperability** | Provides metric and event streams via dedicated endpoints | Serves the embedded AppMon engine and assets directly inside Console (`AppMonActivity`) without a separate AppMon instance |

For further architectural and operational details, refer to:

*   Detailed Feature Guide: [Aspectow Console Feature Guide](/en/docs/aspectow/console/feature-guide/)
*   Remote Build & Deployment Guide: [Aspectow Console Remote Build & Deployment Guide](/en/docs/aspectow/console/build-and-deployment/)
*   Configuration Reference: [Aspectow Console Configuration Guide](/en/docs/aspectow/console/configuration-guide/)
*   PWA & Notification Guide: [Aspectow Console PWA Installation & Web Push Notification User Guide](/en/docs/aspectow/console/pwa-and-notification-guide/)
*   Security Architecture Guide: [Aspectow Console Operational Security Architecture & Hardening Guide](/en/docs/aspectow/console/security-architecture/)
