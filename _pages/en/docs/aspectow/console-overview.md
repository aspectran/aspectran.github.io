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

*   **Single Codebase & Profile Control**: Every Aspectow server node inherently includes management console capabilities. Rather than maintaining separate console binaries, nodes operate either as headless worker nodes or full web console servers simply by toggling the `console.ui` execution profile.
*   **High Availability Without SPOF**: If any single node goes down, administrators can connect to the web interface of any surviving node in the cluster to observe and control system state.
*   **Ultra-Low-Latency Local Data Bus**: Because the management console and server engine run collaboratively within the same JVM memory space, diagnostics and metric collection incur zero remote network API overhead.

### 2.2. Shared Database Architecture

All metadata managed by Aspectow Console—administrator accounts, RBAC permissions, encrypted Vault assets, Remember-Me tokens, distributed build histories, security audit logs, user notification preferences, device push subscriptions, and cluster-wide VAPID keys—represents **cluster-wide state**.

Consequently, Aspectow Console establishes a **Shared Database** architecture as its standard deployment pattern:

*   **Decentralized Persistence**: Each node records remote build runs, node state transitions, user audit trails, and real-time alert history directly to the shared database via local transactions without routing through a central coordinator.
*   **Single Source of Truth**: Whether administrators connect through a load balancer to arbitrary nodes or individual instances restart, all web views and REST/WebSocket endpoints consistently read cluster state and history from the shared database.
*   **Zero-Config Cluster VAPID Key Synchronization**: The first node to boot automatically generates an elliptic-curve VAPID key pair and persists it to the shared database (`asc_vapid_key`), ensuring all cluster nodes share the exact same key without manual file copies or environment variable injection, completely eliminating authentication mismatches (`401 Unauthorized`).
*   **Broad RDBMS Support**: Offers native support for H2, MariaDB, MySQL, Oracle, and PostgreSQL, complete with pre-optimized DDL schemas and MyBatis mappers.

### 2.3. System Architecture Diagram

Aspectow Console is organized into a modular 5-tier architecture spanning presentation, security, core engines, messaging, and shared persistence.

```mermaid
graph TD
    subgraph UI ["1. Presentation Layer (Console Web UI)"]
        HTML["Thymeleaf HTML5 & Bootstrap Responsive UI"]
        WSClient["WebSocket & Long-Polling Client Stream"]
    end

    subgraph Security ["2. Security & Interceptor Layer"]
        UserAuth["UserAuthAspect (Session & Auto-Login)"]
        AccessCtrl["AccessControlAspect (RBAC & IP Binding)"]
        RememberMe["RememberMeService (Token Rotation & Theft Detection)"]
    end

    subgraph Core ["3. Core Control & Diagnostics Engine"]
        NodeMgr["RemoteNodeManager (Lifecycle & Bulk Action)"]
        CmdMgr["RemoteCommandManager (Shell & CLI Stream)"]
        BuildMgr["RemoteBuildDeployManager (Build Orchestration)"]
        SchedMgr["RemoteSchedulerManager (Distributed Jobs)"]
        AppMonEngine["AppMon Observability Engine (Traffic & Sessions)"]
        VaultMgr["Vault & System Encryption Manager"]
        NotifMgr["Notification & WebPush Manager"]
        Diagnostics["Framework Diagnostics & Developer Tools"]
    end

    subgraph Cluster ["4. Cluster Messaging & Communication Layer"]
        DirectBridge["Direct Mode Bridge (HTTP / Direct WS)"]
        GatewayBridge["Gateway Mode Bridge (Redis Pub/Sub Bus)"]
    end

    subgraph Persistence ["5. Shared Persistence & State Layer"]
        DB[("Shared Database\n(H2, MySQL, PostgreSQL, Oracle)")]
        RedisPool[("Redis Message Broker\n(Lettuce Connection Pool)")]
    end

    HTML --> UserAuth
    WSClient --> AccessCtrl
    UserAuth --> RememberMe
    AccessCtrl --> Core
    
    NodeMgr --> Cluster
    CmdMgr --> Cluster
    BuildMgr --> Cluster
    SchedMgr --> Cluster
    
    DirectBridge -.-> DirectNodes["Worker Nodes (Direct TCP/HTTP)"]
    GatewayBridge --> RedisPool
    RedisPool -.-> GatewayNodes["Worker Nodes (Dynamic Autoscaling)"]
    
    Core --> DB
    RememberMe --> DB
```

### 2.4. Flexible Cluster Communication Modes (`direct` vs `gateway`)

Supports two communication pipelines tailored to network topologies and infrastructure scale:

*   **Direct Communication Mode (`mode: direct`)**:
    *   The Console establishes direct HTTP and bidirectional WebSocket connections to worker nodes using their host IPs and ports.
    *   Eliminates external message broker dependencies (Redis), making it the most cost-effective and straightforward choice for single-host setups, on-premises static IP networks, and small server clusters.
*   **Gateway Communication Mode (`mode: gateway`)**:
    *   Leverages a Redis Pub/Sub message bus backed by a high-performance Lettuce asynchronous connection pool.
    *   Enables full remote management via outbound-only connections, even when worker nodes reside behind NAT gateways, firewalls, or dynamic IP allocations.
    *   Essential for cloud-native environments like Kubernetes Pods or AWS Auto Scaling Groups where nodes dynamically scale up and down.

## 3. Core Functional Domains & Deep Architecture

Aspectow Console provides seven primary operational domains for comprehensive infrastructure control:

### 3.1. Cluster Node Lifecycle Management (Node Management)

Provides centralized visibility and control over the real-time health and performance metrics of all participating cluster nodes.

*   **Real-Time Heartbeat Monitoring**: Collects periodic pulse packets (default: 50s) from nodes to detect active, lagging, or unreachable states.
*   **Detailed Node Profiles**: Inspects hostnames, OS specifications, Java runtime versions, JVM heap memory (usage and maximum limits), local ports, and network interfaces.
*   **Fine-Grained Lifecycle Control**:
    *   Graceful Shutdown: Completes in-flight transactions safely before stopping.
    *   Hard Stop / Restart: Immediately terminates and restarts processes during critical emergencies.
    *   Pause / Resume: Halts incoming requests to specific nodes for zero-downtime maintenance.
    *   Bulk Action: Controls nodes simultaneously across groups or the entire cluster.

### 3.2. Integrated Distributed Build & Deployment (Build & Deployment)

Aspectow Console embeds a native CI/CD orchestration engine capable of triggering builds and deployments directly on targeted cluster nodes.

*   **Script-Based Remote Execution**: Triggers deployment shell scripts deployed on node hosts or local scripts remotely.
*   **Real-Time Build Console Streaming**: Streams standard output (StdOut) and error output (StdErr) to browser views via WebSocket as an interactive ANSI color terminal.
*   **SHA-256 Digest Verification & Audit Trail**: Persists operator identity, Git branch, pre- and post-build commit hashes, exit codes, execution duration, and SHA-256 integrity digests of logs into master (`asc_build_history`) and detail (`asc_build_log`) tables.

### 3.3. Remote Command Center

Executes shell and Aspectran CLI commands directly on targeted cluster nodes without requiring SSH credentials.

*   **Bidirectional Streaming Bridge**: Broadcasts command output in real time using WebSocket (`WebsocketCommandBridge`) or Long-Polling terminal emulators.
*   **RCE Security Safeguards**: Command execution is restricted strictly to `SUPER_ADMIN` and holders of `COMMAND_EXECUTE` permissions, with all command lines and client IPs logged to the security audit trail.

### 3.4. Distributed Scheduler Management (Scheduler Management)

Centrally oversees distributed batch jobs running across Aspectran's Quartz-based scheduling services.

*   **Live Job Status Tracking**: Aggregates trigger types (Cron, Simple), next fire times, recent outcomes, and execution states (Running, Paused, Normal) across all nodes.
*   **Manual Triggering & Control**: Dispatches manual trigger packets, emergency job pauses, and resumption commands directly to cluster nodes.

### 3.5. AppMon Real-Time Observability Engine

Integrated natively as a first-class citizen, AppMon delivers high-performance real-time telemetry.

*   **Traffic Flow Analysis**: Visualizes transactions per second (TPS), latency trends, and HTTP error rates (4xx, 5xx) in real time.
*   **Active Session Tracking & Geolocation**: Combines secure client IP extraction via `WebUtils` with `IPCountryResolver` to plot active sessions and originating countries (ISO 2-letter codes) on interactive maps.
*   **Non-Intrusive Username Resolution**: Extracts authenticated usernames from HTTP sessions using simple configuration (`usernameAttribute: user.account.username`) without altering business code.
*   **System Telemetry & Log Tailing**: Monitors JVM heap allocation, Garbage Collection (GC) pauses, Undertow/Netty worker thread pools, and live tails configured server log files.
*   **Hierarchical Pre-Aggregation**: Pre-aggregates metrics into 5-minute, 1-hour, 1-day, 1-month, and 1-year summaries in the database, ensuring fast dashboard load times across long-term historical ranges.

### 3.6. System Vault & Encrypted Asset Management

Centrally and securely stores sensitive infrastructure credentials.

*   **PBE-Encrypted Asset Vault**: Secures database passwords, external integration tokens, and secret keys using Password-Based Encryption (PBE) within the `asc_vault` table.
*   **Master Key Governance**: Read access to master encryption keys is tightly governed, and sensitive credentials are automatically masked across all UI views.

### 3.7. Runtime Framework Diagnostics

Provides developer- and operator-friendly utilities to inspect runtime framework internals without code redeployments.

*   **Context Anatomy**: Visually inspects all registered Aspectran beans, translets, aspects, view dispatchers, and dependency injection graphs.
*   **Asel Evaluator**: Evaluates and tests Aspectran Expression Language (Asel) expressions dynamically against live runtime contexts.
*   **Apon Converter**: Validates APON (Aspectran Parameter Object Notation) data structures and performs bidirectional conversions with JSON and XML.

### 3.8. Progressive Web App (PWA) & Real-Time Web Push Notifications

Provides a comprehensive notification infrastructure based on W3C and IETF standards to alert operators to critical system events even when browser tabs are closed.

*   **Standalone PWA Desktop & Mobile Experience**: Installs as an independent standalone window application without browser omniboxes on Chromium browsers and iOS (16.4+) Safari, ready to be pinned to taskbars or mobile home screens.
*   **Zero-Dependency Lightweight Web Push Implementation**: Pure native implementation of RFC 8291 and RFC 8292 (VAPID) protocols using JDK 21 standard cryptography (EC secp256r1, ECDH, HKDF-SHA256, AES-GCM) and HTTP/2 `HttpClient`, free from heavy external libraries or third-party paid SaaS dependencies.
*   **5 Domain Event Coverage**:
    *   `MONITORING`: Cluster node offline (`CRITICAL`), node recovery (`RESOLVED`), CPU/memory threshold breaches (`WARN`/`CRITICAL`), and resource normalization (`RESOLVED`).
    *   `SCHEDULER`: Distributed scheduler batch job execution failures and exceptions (`WARN`).
    *   `BUILD`: Remote build and deployment pipeline completion (`INFO`) or failure (`CRITICAL`).
    *   `SECURITY`: Account lockouts triggered by 5 consecutive password failures (`USER_LOCKED`), unauthorized IP access, and security anomalies (`WARN`).
    *   `COMMAND`: Remote batch command execution completions (`INFO`/`WARN`).
*   **Notification Storm Throttling & Auto-Recovery Alerts**: Employs an internal state machine (NORMAL ➔ ALERTING ➔ NORMAL) to send exactly one alert upon threshold breach, throttles redundant notifications during prolonged incidents, and fires a single `[RESOLVED]` notification once metrics normalize, minimizing operator fatigue.
*   **Cluster-Wide Reliability**:
    *   **Redis Distributed Lock Deduplication**: Uses atomic Redis locks (`lock:alert:cluster:node-left:{nodeId}`) during cluster membership changes to guarantee that exactly one node dispatches the alert across the cluster.
    *   **Zero-Configuration Cluster-Wide VAPID Key Synchronization**: The initial bootstrap node generates an elliptic-curve key pair and persists it to `asc_vapid_key`, sharing it across all nodes to eliminate `401 Unauthorized` mismatches.
    *   **Automatic Browser Re-subscription on Key Rotation**: Detects key rotations on the client and automatically replaces outdated push subscriptions with new credentials.
*   **Declarative Two-Tier Graceful Degradation for Air-Gapped Networks**: For strictly isolated corporate networks, configuration properties in `notification-rules.xml` allow disabling outbound Web Push while preserving internal in-app alerts (header bell badge, modal history), or disabling the notification subsystem entirely.
*   **Permissions-Based Security Gate**: Evaluates user permissions at the database level so that sensitive infrastructure events are dispatched exclusively to authorized operators.

## 4. Security Governance & Access Control Architecture

Aspectow Console provides defense-in-depth protections designed for enterprise operations handling mission-critical server controls.

### 4.1. Granular RBAC Role and Permission Model

*   **Predefined Role Hierarchy**:
    *   `SUPER_ADMIN`: Unrestricted system authority (node control, remote commands, user accounts, Vault, CI/CD).
    *   `ADMIN`: General operations (monitoring, scheduler control, build/deployment).
    *   `BUILDER`: Build and deployment pipeline execution authority.
    *   `VIEWER`: Read-only access to system health and audit logs.
    *   `DEMO`: Sandboxed demonstration role (all state modifications strictly rejected).
*   **Granular Function Permissions**:
    Fine-grained permissions such as `NODE_MANAGE`, `COMMAND_EXECUTE`, `BUILD_EXECUTE`, `BUILD_VIEW`, `MONITOR_VIEW`, `MONITOR_CONTROL`, and `USER_MANAGE` can be combined into custom roles.
*   **Notification Security Gate & Dynamic UI Filtering**:
    Because alert payloads contain sensitive infrastructure data (command outputs, build logs, security audits), a 2-tier permission verification pipeline ensures dispatches reach authorized recipients only. Furthermore, the notification settings UI dynamically displays only the threshold sliders and event switches matching the user's assigned permissions.

### 4.2. Account Protection & Session Defense

*   **Account Lockout**: 5 consecutive incorrect password attempts lock the account automatically.
*   **Session Fixation Protection**: Invalidates existing sessions and issues new session IDs upon successful authentication.
*   **Session IP Binding**: Binds client IP addresses to sessions, invalidating hijacked cookies immediately if accessed from different IP addresses.
*   **Per-User Allowed IP Whitelisting (`allowedIps`)**: Restricts console access per account to specific IPs or subnet CIDRs/wildcards.

### 4.3. Persistent Token-Based Remember-Me Architecture

Features a **Persistent Token Rotation mechanism with 4-tier security defense** to keep users authenticated past session timeouts:

*   **Declarative Opt-In Control**: Disabled by default in production; enabled explicitly via configuration (`aspectow.console.auth.rememberMe.enabled`) or the `demo` profile.
*   **Flexible Validity Durations (`DurationUtils`)**: Supports human-readable validity strings such as `"30d"`, `"7d"`, or `"24h"`.
*   **Series & Token Rotation**: Generates a single-use cryptographically random token upon each automated login, updating the database (`asc_persistent_login`) and rotating the browser cookie.
*   **Theft Detection**: If an attacker attempts access using a stolen, outdated token, token mismatch is flagged, **purging all Remember-Me tokens for that user** and logging an audit event (`REMEMBER_ME_THEFT_DETECTED`).
*   **IP & User-Agent Verification**: Rejects automated logins if the client IP or `User-Agent` deviates from the original issuance context.

### 4.4. Enterprise Security Audit Trail

All high-risk operations—account creation/modification/deletion, role permission updates, remote command dispatches, Vault queries, and configuration updates—are logged to `asc_audit_log` with **operator ID, action type, target resource, details, client IP, and timestamps**.

## 5. Flexible Deployment Topologies

Aspectow's unified codebase architecture easily accommodates diverse infrastructure topologies via execution profiles.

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

*   **Dedicated Management Node**: Deploys the `aspectow-enterprise` package in an internal secure VPC with the `console.ui` profile enabled, creating a dedicated console accessible solely via corporate VPN.
*   **Headless Worker Node**: Deploys without the `console.ui` profile on customer-facing nodes, blocking console UI endpoints while running core application and scheduler engines with minimal attack surface.
*   **Small-Scale All-in-One Integrated Node**: Runs business logic and the console on a single node in resource-constrained environments, secured with IP whitelists (`allowedIps`) and firewall port separation.

## 6. Relationship with Standalone AppMon

The introduction of Aspectow Console does not deprecate standalone `Aspectow AppMon`. Organizations can choose the best operational model for their needs:

| Dimension | Aspectow AppMon (Standalone) | Aspectow Console (Integrated) |
| :--- | :--- | :--- |
| **Core Purpose** | Pure lightweight application monitoring (APM) | Enterprise-wide node control, CI/CD, governance, and centralized operations |
| **Key Features** | Traffic flow, session tracking, system metrics, log tailing | Full AppMon features + Node Control + Build/Deploy + Scheduler + Vault + RBAC |
| **Target Setup** | Observing single apps without server control permissions | Centrally managing multi-node clusters requiring remote operations |
| **Packaging** | Lightweight WAR/JAR or standalone daemon | WAS-embedded module or dedicated management server |
| **Interoperability** | Provides metric streams via dedicated endpoints | Embeds external standalone AppMon endpoints directly into console views |

For further architectural and operational details, refer to:

*   Detailed Feature Guide: [Aspectow Console Feature Guide](/en/docs/aspectow/console/feature-guide/)
*   Configuration Reference: [Aspectow Console Configuration Guide](/en/docs/aspectow/console/configuration-guide/)
*   PWA & Notification Guide: [Aspectow Console PWA Installation & Web Push Notification User Guide](/en/docs/aspectow/console/pwa-and-notification-guide/)
*   Security Architecture Guide: [Aspectow Console Operational Security Architecture & Hardening Guide](/en/docs/aspectow/console/security-architecture/)
