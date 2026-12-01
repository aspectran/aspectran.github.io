---
title: Aspectow Console Screen & Feature Guide
subheadline: Aspectow Console
---

## 1. Overview & Overall Console Layout

Aspectow Console is an integrated operations and governance system that unifies real-time monitoring, cluster orchestration, distributed scheduling, security asset vaults, and developer diagnostics across Aspectran framework-based applications into a single visual web interface. This guide details each screen's specific capabilities, UI components, operation procedures, and production management practices.

### Console Layout Structure

*   **Left Navigation Sidebar**: A hierarchical navigation menu organized into Management, Security, Framework, Utilities, and Governance sections. Menus activate dynamically based on the logged-in user's role and assigned permissions.
*   **Top Navigation Header**: Displays breadcrumbs, global search, and active environment profiles alongside the **Notification Bell (🔔) button** showing unread alert counts, the **Notification Center Modal Trigger** for managing alerts and thresholds, and the **PWA Install (`Install`) button** for one-click desktop app installation.
*   **Bottom-Right User Profile & Logout**: Displays the authenticated user's nickname, username, avatar, and logout button.

## 2. Home Dashboard

The central command dashboard presented immediately upon login, offering an instant overview of overall system health and quick entry points into key subsystems.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-home-dashboard.png" alt="Aspectow Console Home Dashboard" %}

### Welcome Headline & Status

The top section displays the `Aspectow Management Console` title and welcome message, communicating the operational health status of the entire ecosystem.

### Core Module Shortcut Cards

*   **Live Monitoring Card**: Direct entry point to `Aspectow AppMon` for inspecting real-time traffic, JVM heap utilization, thread pools, and active sessions.
*   **Cluster Operations Card**: Navigates to cluster node health grids, remote command centers, and distributed scheduler management.
*   **Security & Vault Card**: Accesses PBE-encrypted security tokens and system encryption configurations.
*   **Developer Tools Card**: Launches interactive runtime developer utilities including AsEL testers, wildcard matchers, and APON converters.

## 3. Cluster Operations & Management Views

A suite of centralized operational screens designed to oversee and control distributed server instances and scheduled tasks across clusters.

### 3.1. Cluster Nodes Management

Monitors the real-time heartbeat and availability of all active cluster nodes and dispatches bulk lifecycle commands.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-cluster-nodes.png" alt="Cluster Nodes Management Screen" %}

#### Header Control Bar

*   **Total Node Count Badge**: Displays the total count of connected cluster nodes in real time (e.g., `0 Nodes`).
*   **Node Search Field**: Instantly filters nodes by name, host IP address, or node ID.
*   **Bulk Control Button**: Available to administrators holding `NODE_MANAGE`, `SUPER_ADMIN`, or `DEMO` privileges to launch multi-node batch command dialogs.
*   **Refresh Button**: Manually queries and refreshes the live status of all cluster nodes.

#### Cluster Group Tabs

When operating in Gateway cluster mode, navigation tabs are generated automatically for each configured server group. The `All Nodes` tab displays the entire cluster, while individual `Group Title` tabs isolate nodes belonging to specific functional tiers. Group tabs feature live badges indicating node counts.

#### Node Information Cards

Each node is rendered as an independent card providing detailed runtime telemetry and operational action buttons:
*   **Node Title & ID Badge**: Human-readable name and monospace node identifier.
*   **Status Dot & Status Text**: Visual status indicator (green `LIVE`: running normally; orange `PAUSED`/`STOPPING`: paused or shutting down; red `DEAD`: disconnected/down).
*   **Console Badge**: A distinct cyan `Console` badge highlights nodes currently operating as the management control plane.
*   **Host Address & Service Port**: Host IP address and listening service port.
*   **Node Group**: Group assignment in Gateway mode.
*   **Metrics Button**: Opens a dedicated real-time AppMon monitoring popup window for the selected node.
*   **Commands Button**: Navigates to the Remote Command Center with the target node pre-selected.
*   **Actions Dropdown Menu**:
    *   **Pause Node** (Visible when `LIVE`): Temporarily halts transaction acceptance on the target node.
    *   **Resume Node** (Visible when `PAUSED`): Restores the paused node to active service.
    *   **Restart Service (Hot)**: Smoothly recreates the `ActivityContext` without terminating the JVM process, hot-reloading bean configurations and classes.
    *   **Restart Server (Cold)**: Fully terminates OS daemon processes and cold-reboots the JVM. The console automatically polls `/cluster/build/health/{nodeId}` until the node recovers to `LIVE` status.
    *   **Audit Trail**: Opens the build and deployment audit trail popup (`cluster/build/audit/?nodeId=...`) for authorized operators.

#### Bulk Control Modal

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-cluster-nodes-bulk-control.png" alt="Cluster Nodes Bulk Control Modal" %}

Allows selecting multiple nodes to execute lifecycle actions concurrently with one click:
*   **1. Select Target Nodes**:
    *   `Select All` / `Deselect All` buttons easily toggle checkboxes across the cluster or specific groups.
    *   **Exclude Console Checkbox**: Automatically excludes management console nodes from batch commands to prevent accidental termination of the control plane.
    *   **Group-Level Selection**: Selects or deselects entire worker groups via parent folder checkboxes.
*   **2. Action Cards**:
    *   **PAUSE**: Suspends traffic intake and background workers across selected nodes (management nodes excluded).
    *   **RESUME**: Restores selected paused nodes to active traffic processing.
    *   **RESTART SERVICE (Hot)**: Recreates `ActivityContext` instances without dropping JVMs to apply configuration updates cleanly.
    *   **RESTART SERVER (Cold)**: Completely restarts daemon processes across selected nodes, tracking post-reboot health checks automatically.

### 3.2. Build & Deployment Management

Asynchronously executes remote Git source updates, Maven builds, configuration synchronization, and webapp deployments across cluster nodes, accompanied by live ANSI terminal streaming.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-deploy-main.png" alt="Build & Deployment Screen" %}

#### Header Control Bar

*   **Target Selector**:
    *   `All Service Nodes` (Default): Targets all business service nodes excluding the console.
    *   `All Nodes in Cluster`: Targets all nodes including the console.
    *   `Specific Group`: Targets a designated server group (e.g., `api-group`, `batch-group`).
    *   `Individual Node`: Targets a single specific node.
*   **Manage Nodes Button**: Opens the cluster node management popup window (`cluster/nodes/popup/`).
*   **Audit Trail Button**: Opens the build audit trail window (`cluster/build/audit/`) to query and download historical build runs.
*   **Quick Action Bar**: One-click execution shortcuts for common operational scripts (`Full Build & Deploy`, `1. Pull`, `2. Maven Build`, `3. Config Deploy`, `4. Webapps Deploy`).

#### Left Control & Metadata Panel

*   **Script Execution Options**:
    *   **Standard Deploy**: Full build and deployment (`5-pull_build_deploy.sh`), fast deployment skipping builds (`6-pull_deploy.sh`).
    *   **Single Step**: Git Pull (`1-pull.sh`), Maven Build (`2-build.sh`), Config Deploy (`3-deploy_config.sh`), Webapps Deploy (`4-deploy_webapps.sh`).
    *   **Selective Deploy**: Config only (`7-pull_deploy_config_only.sh`), Webapps only (`8-pull_deploy_webapps_only.sh`), Config + Webapps (`9-pull_deploy_config_webapps_only.sh`).
*   **Pipeline Flow Preview**: Displays visual badges representing sequential execution stages (e.g., `Git Pull` → `Maven Build` → `Config Deploy` → `Webapps Deploy`).
*   **Git Branch / Tag (Optional)**: Specifies a target branch (e.g., `main`, `release/v2.0`), tag (`v1.2.0`), or commit hash. Defaults to the latest commit on the current branch.
*   **Execution Controls**: `Execute Script` starts the asynchronous pipeline; while running, `Abort / Cancel` activates to transmit safe cancellation signals.
*   **Current Execution Summary**:
    *   Individual Node View: Displays Execution ID, Target Node, Git Branch, Before/After Commit Hashes, Start Time, Real-time Duration, and Exit Code.
    *   All Nodes View: Provides comparative card summaries showing execution states across the cluster.

#### Right Live Terminal Panel

*   **Dynamic Node Tab Bar**: Generates an aggregated `All Nodes` tab and dedicated per-node tabs (`node1`, `node2`), updating real-time state badges (`RUNNING`, `SUCCESS`, `FAILED`) dynamically.
*   **Terminal Utilities**:
    *   **Daemon Logs Dropdown**: Loads the last 200 lines of `daemon-stderr.log` or `daemon-stdout.log` directly into the terminal to diagnose restart anomalies.
    *   **Auto-scroll Toggle**: Controls automatic scrolling to the latest log output.
    *   **Clear Terminal**: Empties terminal output for the active tab.
    *   **Download Logs**: Downloads the active tab's full text log as a `.log` file.
*   **ANSI Color Terminal**: Parses ANSI color codes in real time to render readable logs with distinct success (green), error (red), warning (yellow), and info (blue) highlights.

#### Build & Deployment Audit Trail Modal

Clicking `Audit Trail` opens the verification popup window (`cluster/build/audit/`) to audit past pipelines and cryptographic integrity.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-audit-trail.png" alt="Build & Deployment Audit Trail Screen" %}

*   **Header Toolbar**:
    *   **Go to Build Console**: Returns to the live build console while preserving the current Execution ID.
    *   **Print Report**: Formats and triggers the browser print dialog, hiding navigation elements for clean reporting.
    *   **Export CSV Report**: Exports filtered audit records as a spreadsheet-compatible CSV file.
*   **Search & Filter Controls**: Filters records by target node, status (`SUCCESS`, `FAILED`, `RUNNING`, `CANCELLED`), or keyword (Execution ID, script name, commit hash, requester username).
*   **Audit History Table**: Displays Execution ID, target node, script name, operator, status badge, Git commit diffs (before → after hash with branch), timestamp, duration, and SHA-256 verification badges.
*   **Detailed Verification Modal (`Detail` Button)**:
    *   **Integrity Check Banner**: Validates log records cryptographically, displaying a green `Cryptographically Valid & Untampered` badge.
    *   **Audit Attributes**: Outlines Execution ID, target node, script name, operator, status, exit code, start/finish times, exact duration in seconds, Git branch, before/after commit hashes, commit message, full SHA-256 digest, and error summaries.
*   **Terminal Log Viewer (`Logs` Button)**: Restores the complete historical terminal output from the database into an ANSI color terminal viewer with a **Download Full Log** option.

> **Deep Dive**: For internal pipeline architectures, detached restarts (`DetachedRestartRunner`), multi-node locking, and release practices, refer to the [Aspectow Console Build and Deployment Guide](/en/docs/aspectow/console/build-and-deployment/).

### 3.3. Remote Command Center

Dispatches interactive CLI and shell commands directly to cluster nodes without requiring external SSH access.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-remote-commands.png" alt="Remote Commands Center Screen" %}

#### Layout Structure

Consists of a 350px fixed-width **Command History Panel** on the left and **Target Selector, Command Editor, and Console Output Panels** on the right.

#### Target Selector

Selects destination nodes: `All Active Nodes` broadcasts commands across the cluster concurrently, while individual node selection directs execution exclusively to that target.

#### Command Editor

Supports multi-line shell or Aspectran management scripts, dispatched asynchronously across the message bus upon clicking `Execute`.

#### Live Console Output

Streams command execution output into tabbed views per node:
*   **Standard Output**: Rendered in clean white/light text.
*   **Standard Error**: Failures and stderr messages are highlighted distinctly in red text.

#### Command History Panel

Stores executed command history with timestamps, target nodes, outcome badges, and syntax previews. Clicking an item restores the command text and target configuration to the editor for quick re-execution.

### 3.4. Scheduler Management

Monitors and controls distributed batch jobs and Aspectran Scheduler services. Features a toggle between a cluster-wide **Dashboard View** and an intensive **Detail View**.

#### Dashboard View

Provides macro-level visibility into scheduler services and cluster-wide logging.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-dashboard.png" alt="Scheduler Manager Dashboard View" %}

*   **Summary Metric Counters**: Summarizes Active Schedules, Active Jobs, Isolated Items, and Target Nodes across the cluster.
*   **Node Card Grid**: Displays cards for each node showing titles, groups, health indicators (Live/Dead/Connecting), and running job counts. Clicking a card navigates to its Detail View with pulsing animations.
*   **Cluster-Wide Scheduler Console**: A dark-themed terminal streaming scheduler start, stop, execution, and error events from **all nodes across the cluster** in real time, with pause, clear, and full-screen controls.

#### Detail View

Focuses on monitoring and dynamically controlling scheduler services on a specific node.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-detail-view.png" alt="Scheduler Manager Detail View Screen" %}

*   **Scheduler Service Card**: Displays service names, total jobs, active Cron counts, and Running/Paused state badges.
*   **Isolation Mode Indicator**: Clarifies whether jobs run exclusively on the target node or coordinate across distributed cluster locks.
*   **Scheduled Jobs Table**: Details job names, trigger types (Cron vs Simple Interval), Cron expressions (e.g., `0 0/5 * * * ?`), next fire times, last execution times, and manual trigger states.
*   **Job Action Controls**:
    *   `Pause` / `Resume`: Suspends or resumes automated job execution.
    *   `Job Details`: Opens modal dialogs showing job parameters and execution histories.
*   **Node-Specific Scheduler Console**: Tails live scheduler log streams filtered exclusively to the active node.

#### Bulk Scheduler Control Modal

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-bulk-control.png" alt="Scheduler Manager Bulk Control Modal" %}

Applies batch controls to distributed schedules or jobs across multiple nodes:
*   **1. Select Target Nodes**: Selects/deselects all nodes or specific groups.
*   **2. Service Name (Optional)**: Specifies target scheduler services (empty applies across all).
*   **3. Target Type & ID**: Selects `Schedule` or `Job` scope and inputs target IDs (e.g., `SyncBackupSchedule`).
*   **4. Action**:
    *   **ENABLE**: Concurrently activates target schedules or jobs on selected nodes.
    *   **DISABLE**: Concurrently pauses target schedules or jobs on selected nodes.

## 4. Live Telemetry & Observability (Aspectow AppMon)

Provides real-time application telemetry, JVM resource monitoring, session analysis, and log tailing via the embedded AppMon engine.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/appmon-v4-dashboard-dark.png" alt="AppMon Live Monitoring Dashboard" %}

### 4.1. Navigation Tabs

*   **Node Group Tabs**: Switches logically separated server clusters or tiers.
*   **Application Tabs**: Navigates between individual webapps, preserving telemetry synchronization seamlessly.

### 4.2. Resource Metrics & Operational Health

*   **Heap Status**: Monitors current and maximum JVM heap allocation to identify GC pressure and memory leaks.
*   **Undertow Thread Pool**: Tracks active worker threads against maximum pool capacity to evaluate concurrent workload pressure.
*   **Activity Status**: Displays Active Activities (concurrent requests, e.g., `11`), Current Period Count (requests in active 5-minute interval, e.g., `+94`), and Cumulative Total (total requests since boot, e.g., `12,883,893`).
*   **5-Minute Aggregation Timer**: Displays interval progress (e.g., `280/300`), persisting summaries to the database upon reaching `300/300`.

### 4.3. Canvas-Based Traffic Visualization

Visualizes incoming requests (Activities) as animated "bullets" traveling from left to right:
*   **Latency Deceleration**: Higher request latency decelerates bullet animation by up to 60%, visually exposing bottlenecks.
*   **Dwell Time & Hot Core**: Heavy requests remain lodged against the right boundary longer; intensive requests feature a distinctive white **Hot Core** center.
*   **Status Color Coding**: Green (Normal), Yellow (Latency > 500ms), Red (Errors).

### 4.4. Session Tracking & Geolocation

*   **IP-Based Geolocation**: Resolves client IPs to display ISO country flags in real time.
*   **Session Activity Counters**: Lists active sessions with real-time transaction counters to detect abusive traffic.

### 4.5. Multi-Dimensional Charts & Log Streaming

*   **Time-Series Trends**: Analyzes traffic patterns across 5-minute, hourly, daily, monthly, and yearly aggregations.
*   **Socket-Based Log Tailing**: Streams live server logs with pause, clear, and full-screen utilities.
*   **Reverse Infinite Scrolling (Previous Logs)**: Scrolling to the top reveals a "Load Previous Logs" button to navigate historical log contexts without interrupting live streams.

## 5. Framework Diagnostics

A dedicated operational section designed to inspect framework component runtime configurations, diagnostic parameters, core engines, and internal architectural blueprints across the Aspectran ecosystem.

### 5.1. Framework Components Viewer

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-framework-components.png" alt="Framework Components Viewer" %}

An interactive diagnostic utility that inspects and visualizes live runtime configurations, operating parameters, and connectivity specifications for core framework components registered in `ActivityContext` and `BeanRegistry`.

Powered by `ComponentInspectorService` within `aspectow-node`, it safely extracts specification data via runtime reflection and a structured component inspector (`ComponentInspector`) architecture without imposing unwanted hard dependencies on external modules or interrupting service.

#### Header Controls & Target Selector

*   **Target Group (Cluster Target Node Group Selector)**:
    *   `Local Node`: Directly inspects framework components of the local node currently running the management console.
    *   `Remote Target Group`: In cluster environments (Gateway Mode, etc.), selecting a specific server group issues inspection queries across the asynchronous remote command bus (`RemoteCommandManager`), collecting and centralizing component specifications for remote diagnosis.
*   **Refresh Button**: Re-queries target node components, invalidating caches and updating the view with live specifications.
*   **Status Pill Badge**: Displays telemetry retrieval states (`READY`, `LOADING`, `ERROR`) in real time.

#### Multi-Context Tab Navigation (Context Tabs)

Fully supports hierarchical and multi-context Aspectran topologies. All loaded `ActivityContext` instances (e.g., `root`, subcontexts) are listed dynamically as top-level tabs. Clicking a tab instantly switches the catalog to components registered within that context scope.

#### Left Component Catalog Panel

*   **Live Component Filter**: Filters components instantly by name, bean ID, or category via the search input (`Filter components...`).
*   **Component List Cards**:
    *   **Component Type & Icon**: Displays visual icons matched to component types (database, renderer, scheduler, session, security, etc.).
    *   **Display Name & Bean ID**: Renders friendly names alongside monospace bean registration IDs.
    *   **Category Badge**: Categorizes components into distinct badges (`Core`, `Web`, `Data`, `Session`, `Schedule`, `Template`, etc.).
    *   **Active Selection State**: Highlights the selected component and synchronizes it with the detail specification panel on the right.

#### Right Detail Specification Panel & Component Visualizers

The header bar displays the component title, category badge, and a **Raw Data toggle button** to effortlessly switch between structured visual views and raw JSON data.

*   **Common General Properties**:
    *   Presents fundamental bean lifecycle metadata in a structured table, including Component ID, fully qualified bean implementation class path (`className`), bean scope (`singleton`, `prototype`, `request`, `session`), Lazy Init activation flags, and factory method declarations.
*   **Dedicated Visualizers for 14 Core Components**:
    1.  **Multipart Form Data Parser (`MultipartFormDataParser`)**:
        *   Visualizes core parameters of web file upload processors.
        *   **Temporary Upload Directory (`Temp File Dir`)**: Filesystem path utilized during file upload processing.
        *   **Capacity Limit Metrics**: Explicitly renders maximum request size (`Max Request Size`), maximum single file size (`Max File Size`), and in-memory buffer threshold (`Max In-Memory Size`) formatted into human-readable byte sizes (e.g., `10 MB`, `100 MB`, `256 KB`, or `Unlimited`).
        *   **Extension Whitelist / Blacklist**: Renders allowed file extensions (`Allowed Extensions`) and blocked file extensions (`Denied Extensions`) as green/red tag badges to audit file upload security policies immediately.
    2.  **MyBatis SQL Session Factory (`SqlSessionFactory`)**:
        *   Diagnoses MyBatis mappers and database integration environments.
        *   **Environment & DataSource**: MyBatis Environment ID (`Environment ID`), transaction factory, and data source class specifications.
        *   **Mapper Metric Counter Cards**: Displays total mapped statement counts, type alias totals, and registered type handler counts on summary cards.
        *   **Engine Execution Flags**: Visualizes executor modes (`Executor Type`: `SIMPLE`, `REUSE`, `BATCH`), second-level cache flags (`Cache Enabled`), and lazy loading flags (`Lazy Loading Enabled`) via toggle badges.
    3.  **Template Renderer (`TemplateRenderer`)**:
        *   Validates configurations across template view engines (FreeMarker, Pebble, Thymeleaf).
        *   **Engine Implementation Details**: Renderer implementation class and default character encoding (`Default Encoding`, e.g., `UTF-8`).
        *   **Template Rule Metrics**: Total registered template rules count (`Template Rules Count`) and cache enablement state.
        *   **Registered Template Rules List**: Renders all defined template rule names as inline tag badges for rapid inspection.
    4.  **Scheduler Service (`SchedulerService`)**:
        *   Monitors internal execution states across Quartz-based background scheduling engines.
        *   **Lifecycle Badges**: Reflects actual runtime states (`ACTIVE`, `BUSY`, `PAUSED`) in real time.
        *   **Threads & JobStores**: Worker thread pool size (`Thread Pool Size`), JobStore implementation class, and cumulative completed jobs count (`Executed Jobs Count`).
        *   **Registered Schedule Rules Table**: Summarizes all registered schedule rules (ID, trigger type `Cron` vs `Simple Interval`, Cron expressions, and execution queue states) in an organized table.
    5.  **Session Manager & Cache (`SessionManager` & `SessionCache`)**:
        *   Inspects static configuration specifications, cache thresholds, and persistence store properties for HTTP and web session management. Real-time dynamic session monitoring is handled by `AppMon`, while the Component Viewer focuses on declarative specifications across node groups.
        *   **Core Specification Highlights**: Converts default session idle timeout (`Default Max Idle Seconds`) into human-readable durations (`30m`, `1h`), visualizing max active session limits per node (`Max Active Sessions Limit`), clustering modes (`Cluster` vs `Standalone`), and store types on top summary cards.
        *   **Session Policy & Cache Specification Grid**: Details session cache implementations (`DefaultSessionCache`), store implementations (`FileSessionStore`, `RedisSessionStore`, `In-Memory`), new unauthenticated session idle timeouts (`Max Idle for New Sessions`), background scavenging intervals (`Scavenging Interval`), cache eviction idle times (`Cache Eviction Idle Time`), save-on-create flags (`Save On Create`), and unloadable session cleanup policies (`Remove Unloadable Sessions`).
        *   **Store Locations & Connection URIs**: Renders absolute filesystem storage directories (`Store Dir`) or securely masked Redis connection URIs (`Store URI`).
    6.  **Locale Resolver (`LocaleResolver`)**:
        *   Verifies multilingual resolution and timezone policies.
        *   **Default Context**: System default locale (`Default Locale`, e.g., `ko_KR`, `en_US`) and default timezone (`Default TimeZone`).
        *   **Supported Locales List**: Lists all formally supported locales as tag badges.
        *   **Cookie Resolver Specifications**: For cookie-based resolvers, details cookie name (`Cookie Name`), maximum lifetime (`Max-Age`), target path (`Path`), domain (`Domain`), `Secure` flags, and `HttpOnly` security attributes.
    7.  **CORS Processor (`CorsProcessor`)**:
        *   Validates Cross-Origin Resource Sharing (CORS) security rules.
        *   **Allowed Origins (`Allowed Origins`)**: List of allowed domains and wildcard patterns.
        *   **Allowed HTTP Methods (`Allowed Methods`)**: Visualizes supported request methods (`GET`, `POST`, `PUT`, `DELETE`, `OPTIONS`) with color-coded badges.
        *   **Header Policies**: Lists client allowed headers (`Allowed Headers`) and exposed response headers (`Exposed Headers`).
        *   **Security Credentials**: Outlines credential allowance policies (`Allow Credentials`: `true`/`false`) and browser preflight cache validity periods (`Max Age`).
    8.  **Redis Client & Connection Pool (`RedisConnectionPoolConfig` & `RedisURI`)**:
        *   Diagnoses Lettuce-based Redis connectivity and pooling infrastructure.
        *   **Endpoint Specifications**: Host, port number, and target database index.
        *   **Connection Pool Parameters**: Maximum total connections (`Max Total`), minimum idle connections (`Min Idle`), and maximum idle connections (`Max Idle`).
        *   **Security & Masked URI**: Indicates SSL/TLS activation and securely displays connection URIs with masked credentials (`redis://:********@host:port/db`).
    9.  **Framework Core Registries (`ActivityContext`, `BeanRegistry`, `TransletRegistry`, `AspectRegistry`, etc.)**:
        *   Aggregates statistical metrics covering context identifiers, active profiles, singleton/prototype counts, total translets, and aspect definitions.
*   **Raw Data Viewer Mode**:
    *   Clicking `Raw Data` instantly converts parsed component specifications into syntax-highlighted JSON code blocks for in-depth debugging or integration script development.

### 5.2. Framework Anatomy Viewer

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-framework-anatomy.png" alt="Framework Anatomy Viewer" %}

Performs deep architectural analysis and visualization on rules loaded into `ActivityContext`—the core heart of Aspectran.

Powered by `AnatomyDataService` within `aspectow-node`, it completely deserializes in-memory rule objects (`*Rule`) into Aspectran's native **APON (Aspectran Parameters Object Notation)** data format, providing transparent visibility into the operational blueprint of the application.

#### Header Controls & Target Selector

*   **Target Group (Cluster Target Node Group Selector)**:
    *   `Local Node`: Queries internal anatomy data from the `ActivityContext` running on the local console node.
    *   `Remote Target Group`: In cluster environments, selecting a remote node group dispatches anatomy data collection queries over the asynchronous remote command bus (`RemoteCommandManager`), collecting and centralizing results for remote analysis.
*   **Refresh Button**: Re-collects anatomy data from target nodes in real time to refresh the screen.
*   **Status Pill Badge**: Displays data retrieval and parsing states (`READY`, `LOADING`, `ERROR`) via LED status badges.

#### Multi-Context Tab Navigation (Context Tabs)

Supports multi-context architectures where multiple `ActivityContext` instances run hierarchically or independently within a single JVM. All loaded context names are rendered as top tabs, allowing instantaneous switching between isolated rule registries.

#### Left Hierarchical Rules Catalog Panel

*   **Live Rules Filter**: Quickly searches rules by rule name, bean ID, class name, or translet path via the search input (`Filter items...`).
*   **Category Accordion Trees**: Anatomy data is categorized across core framework domains, with total rule count badges displayed alongside each category header:
    *   Categories expand and collapse smoothly, and clicking individual rule items synchronizes immediately with the detail viewer on the right.

#### 8 Core Anatomy Data Categories

1.  **Configuration (Framework Environment Configuration)**:
    *   Visualizes root and sub-configurations utilized to bootstrap the application in APON structures.
    *   `Full Configuration`: Integrated system-wide configuration tree.
    *   `System Config`: System-level infrastructure and global parameters.
    *   `Context Config`: Root context, profile, and parameter rules.
    *   `Scheduler Config`: Scheduler service bootstrapping and thread pool parameters.
    *   `Web Config`: Web module, session, servlet/Netty integrations, and request handler configurations.
    *   `Daemon Config` / `Shell Config` / `Embed Config`: Runtime-specific operational configurations.
    *   Sensitive parameters (passwords, secret keys) are masked automatically using regex filters for safe display.
2.  **Translet Rules (Request Routing Rules)**:
    *   Audits request routing blueprints registered in `TransletRuleRegistry`.
    *   URL path patterns, allowed HTTP request methods (`GET`, `POST`, etc.), and parameter mapping specifications.
    *   Action execution pipelines: action sequencing, bean method invocations, and parameter binding.
    *   Response and view forwarding rules: view templates (Thymeleaf, FreeMarker, Pebble), redirect targets, and REST transform specifications.
3.  **Bean Rules (Component Bean Rules)**:
    *   Analyzes lifecycle and configuration rules registered in `DefaultBeanRegistry`.
    *   Covers ID-based beans (`id`), type-based beans (`type`), and dynamically configurable beans (`configurable`).
    *   Unique identifiers, fully qualified implementation class paths (`className`), scopes (`singleton`, `prototype`, `request`, `session`), and Lazy Init flags.
    *   Constructor arguments (`constructor`), property injection specifications (`property`), factory methods (`factoryMethod`), and Init/Destroy lifecycle callbacks.
4.  **Event Listeners**:
    *   Inspects event listener mappings registered in `EventListenerRegistry`.
    *   Maps listener methods (`ListenerMethod`) reacting to context lifecycle events and bean events across target classes.
5.  **Aspect Rules (AOP Aspect Rules)**:
    *   Dissects Aspect-Oriented Programming (AOP) aspect definitions registered in `AspectRuleRegistry`.
    *   Pointcut target translet patterns and bean method execution criteria.
    *   Advice execution timings: `Before`, `After`, `Around`, and `Finally` invocation triggers.
    *   Exception handling rules (`Exception Rule`) and pre/post transaction flow control rules.
6.  **Schedule Rules (Batch Scheduling Rules)**:
    *   Reviews batch and background job specifications registered in `ScheduleRuleRegistry`.
    *   Schedule IDs, trigger types (`Cron` vs `Simple Interval`), and Cron expression intervals.
    *   Target jobs executed upon trigger firing and parameters injected into each job.
7.  **Template Rules**:
    *   Inspects template definitions registered in `DefaultTemplateRenderer`.
    *   Template names, source file resource paths, template engine specifications, and inline template content.
8.  **Type Converters**:
    *   Audits data type conversion mappings registered in `TypeConverterRegistry`.
    *   Details custom `TypeConverter` implementations transforming strings and arbitrary objects into target Java types.

#### Right APON Detail Viewer Panel

*   **APON Syntax Highlighting**: Selecting any rule from the left catalog renders its raw definition with syntax highlighting in **APON (Aspectran Parameters Object Notation)**—Aspectran's readable, structured object notation.
*   **Copy to Clipboard Button**: Copies the entire displayed APON text to the local clipboard for easy portability into local configuration files (`.xml`, `.apon`) or test suites.

## 6. Security & Vault Asset Management

Centrally registers and secures sensitive credentials using Aspectran's built-in PBE (Password-Based Encryption) engine, governing system-wide encryption configurations.

### 6.1. Vault Management

A centralized management view for securing credentials within Aspectran's PBE-encrypted Vault. Sensitive assets (database credentials, API keys) are stored as isolated encrypted tokens adhering to framework specifications, eliminating plaintext exposure risks.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-vault-management.png" alt="Vault Management Screen" %}

#### Header Control Bar

*   **Total Tokens Badge**: Displays the total count of registered security tokens.
*   **Search Field**: Searches tokens by label or keywords in real time.
*   **Page Size Select**: Sets items per page (Auto, 10, 20, 30, 50, 100).
*   **Hide Expired Toggle**: Toggles visibility of expired tokens.
*   **New Token Button**: Launches the security token creation modal.

#### System Encryption Configuration Card

A header card verifying active system encryption configurations:
*   **PBE Algorithm**: Active cryptographic algorithm (e.g., `PBEWithHmacSHA256AndAES_256`).
*   **Key Parameters**: Key lengths, iteration counts, and salt generator states.

#### Token Detailed List

Displays token labels, encrypted key/value previews, creation dates, expiration timestamps, and status badges (Active/Expired), offering Copy Key, View Details, and Revoke actions.

#### New Token Generation Modal

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-vault-new-token.png" alt="Vault Management New Token Modal" %}

Creates new security tokens and encrypts single or multi-line credentials via PBE:
*   **Label**: Unique identifier (e.g., `DB_PASSWORD`, `API_SECRET_KEY`).
*   **Token Type**:
    *   `SIMPLE`: Raw encrypted string storage.
    *   `PERSISTENT`: Persistent security token backed by APON structures.
    *   `TIME_LIMITED`: APON-backed token enforced with expiration dates.
*   **Plain Text Value**: Multi-line plaintext credential input encrypted via PBE upon saving.
*   **Description**: Purpose and administrative notes.
*   **Expiration (Minutes)**: Validity duration in minutes (`0` issues permanent tokens).
*   **Security Constraints & Modification Policy**: Clicking `Save & Encrypt` immediately encrypts and records data. For security hygiene, issued tokens are **strictly immutable regarding Token Type, expiration, and plaintext values (Read-only)**; only labels and descriptions may be updated.

### 6.2. Vault Tool

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-vault-tool.png" alt="Vault Interactive Tool Screen" %}

An interactive testing laboratory allowing developers and operators to encrypt or decrypt sensitive strings:

*   **Execution Form**: Configures algorithm, password, salt, and mode (Encrypt/Decrypt) to test text transformations.
*   **Results & Execution History**: Provides one-click copying of computed results and maintains an execution history list (timestamp, mode, algorithm) allowing past executions to be restored easily.

## 7. Developer Utilities

Interactive utilities designed to test expressions, pattern matching, and data transformations directly within runtime contexts.

### 7.1. Wildcard Tester

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-wildcard-tester.png" alt="Wildcard Pattern Tester Tool" %}

Tests Aspectran wildcard path matching in real time. The **Wildcard Guide** button links directly to official documentation.
*   **Pattern Input**: Input patterns (e.g., `/users/**/details`, `*.do`).
*   **Test Paths**: Multiple test path inputs.
*   **Match Results**: Demonstrates success/mismatch outcomes and extracted path variable bindings.

### 7.2. AsEL Expression Tester

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-asel-tester.png" alt="AsEL Expression Tester Tool" %}

Evaluates Aspectran Expression Language expressions interactively. The **AsEL Guide** button provides syntax references.
*   **Expression Input**: Inputs expressions (e.g., `#{sysProps['user.home']}`, `@{beanId.methodName()}`).
*   **Context Variables**: Sample context variable inputs.
*   **Evaluation Result**: Displays evaluated values, returned Java types, and execution durations (ms).

### 7.3. APON Converter

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-apon-converter.png" alt="APON Data Converter Tool" %}

Performs bidirectional conversions between APON and JSON formats. The **APON Guide** button opens documentation.
*   **APON Panel (Left)**: Inputs APON and converts it to JSON via `Parse to JSON`.
*   **JSON Panel (Right)**: Inputs JSON and converts it to APON formatting (`PRETTY`, `SINGLE_LINE`, `COMPACT`) via `APON`.
*   **Quick Tools**: `Clear All` and `Load Sample` utilities.

> **Note**: The **Vault Tool** is detailed in [6.2. Vault Tool](#62-vault-tool) and is also directly accessible via Developer Tools in the top navigation.

## 8. User Account Governance & Security Auditing

Oversees administrator accounts, RBAC permissions, login histories, and security audit trails.

### 8.1. User Account Governance

#### User Accounts Table

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-user-management.png" alt="User Management Screen" %}

*   **User Directory & Filtering**: Lists and searches console accounts (Username, Nickname, Email, Status, Roles).
*   **Role Permissions Button**: Available to administrators with `USER_MANAGE` or `SUPER_ADMIN` authority to configure RBAC permission mappings.
*   **New User Button**: Opens the user creation modal.

#### User Creation & Modification Modal

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-user-management-modal.png" alt="User Management Modal Screen" %}

*   **Profile Properties**:
    *   `Username`: Unique account identifier (read-only in edit mode).
    *   `Password`: Required for creation; leave blank in edit mode to retain existing passwords. Includes visibility toggle.
    *   `Nickname`: Display alias shown in headers and profiles.
    *   `Email`: Notification address and identity verification.
    *   `Status`: Status selection (`NORMAL`, `LOCKED`, `EXPIRED`). Setting a `LOCKED` account back to `NORMAL` resets `failedAttempts` to 0 immediately.
*   **Allowed IPs Restrictions (`Allowed IPs`)**:
    *   Defines allowed IP patterns (`allowedIps`) per operator account.
    *   Supports single IPs (`192.168.1.50`), wildcards (`192.168.1.*`), and comma/space-separated lists (empty allows unrestricted access).
    *   Logins from non-matching IPs are rejected immediately and logged to security audit trails.
*   **Role Assignments**:
    *   `SUPER_ADMIN`: Full unrestricted system authority.
    *   `ADMIN`: General administration (cluster nodes, remote commands, CI/CD).
    *   `VIEWER`: Read-only access to monitoring and build status.
    *   `DEMO`: Sandboxed demonstration role (state modifications blocked).
    *   `BUILDER`: Dedicated authority for build and deployment pipelines.

#### Role Permissions Management Modal

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-role-permissions-modal.png" alt="Role Permissions Modal Screen" %}

*   **Role Selector Dropdown**: Selects roles (`SUPER_ADMIN`, `ADMIN`, `BUILDER`, `VIEWER`, `DEMO`) to inspect and modify permissions.
*   **Granular Permissions List**:
    *   `MONITOR_VIEW`: Read-only access to AppMon live dashboards, metrics, and log tailing.
    *   `MONITOR_CONTROL`: Authority to modify monitoring configurations and manage sessions.
    *   `USER_MANAGE`: Authority to manage users and edit role-permission mappings.
    *   `NODE_MANAGE`: Full node lifecycle controls (pause, resume, hot/cold restarts).
    *   `COMMAND_EXECUTE`: Authority to execute interactive CLI and shell scripts in Remote Commands.
    *   `BUILD_VIEW`: Read-only access to build dashboards, live terminal streams, and audit trails.
    *   `BUILD_EXECUTE`: Authority to trigger and abort remote Git checkouts, Maven builds, and deployments.
*   **Dynamic Persistence**: Saving updates `asc_role_permission` records immediately without requiring server restarts.

### 8.2. Login History Auditing

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-login-history.png" alt="Login History Audit Screen" %}

Tracks authentication timestamps, client IP addresses, ISO country flags, login success/failure status, denial reasons, and browser User-Agent strings.

### 8.3. Security Audit Logging

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-audit-log.png" alt="Security Audit Log Screen" %}

Tracks high-risk administrative operations in real time across the console:
*   **Audited Events**: Account creation/modification/lockout, role permission changes, Vault token creation/revocation, blocked IP access attempts, and authentication failures.
*   **Filtering**: Queries audit logs by operator, action keywords, outcome (Success/Failed), and date ranges.
*   **Audit Detail Modal**: Inspects operator IDs, client IPs, target resources, pre/post data payloads, and execution notes in JSON format.

## 9. Real-Time Notification Center & PWA Management

Aspectow Console provides a **Progressive Web App (PWA)** desktop-native experience coupled with a **W3C/IETF-standard Web Push and in-app notification infrastructure** to ensure critical server alerts reach operators even when browser tabs are closed.

### 9.1. Header Notification Controls & PWA Installation

Located on the right side of the navigation header:
*   **Notification Bell Button (🔔)**:
    *   A persistent header button featuring the `bi-bell` icon.
    *   **Unread Counter Badge**: Displays a red badge with the unread alert count (e.g., `3`, or `99+` if exceeding 99).
    *   **Real-Time Synchronization**: Animates and increments badge counts immediately upon receiving push payloads or background evaluation events.
    *   Clicking opens the 2-tab `#notificationModal` dialog.
*   **PWA Desktop App Installation (`Install`) Button**:
    *   Detects PWA installability on Chromium browsers (Chrome, Edge), displaying an `Install` button with a download icon.
    *   Clicking triggers the browser installation dialog. Once installed, Aspectow Console launches in an independent **standalone window** without browser omniboxes or tab bars.
    *   Can be pinned to the Windows Taskbar, macOS Dock, or Start Menu for one-click access like a dedicated desktop application.

### 9.2. Notification Center Modal (`#notificationModal`)

The integrated notification center modal (`#notificationModal`), opened by clicking the bell icon on the navigation header, consists of two operational tabs: **Notifications** and **Settings**.

#### Notifications Tab (Event Timeline Feed)

Displays recent system alerts and major operational events in reverse-chronological order in a timeline card format:

*   **Severity Visual Icons**:
    *   Green Check (`RESOLVED`): Resource utilization returned below threshold or cluster node reconnected (Joined).
    *   Blue Information (`INFO`): Successful build and deployment completion, remote batch command success.
    *   Yellow Warning (`WARN`): Scheduler batch job failure/exception, unauthorized IP access, account lockout.
    *   Red Critical (`CRITICAL`): Cluster node offline (Node Down), CPU/memory threshold breach, build failure.
*   **Category and NEW Badges**:
    *   Displays originating event source badges (`MONITORING`, `SCHEDULER`, `BUILD`, `SECURITY`, `COMMAND`).
    *   Unread notifications are highlighted with a distinct blue `NEW` badge and a subtle soft-blue background for effortless identification.
*   **Intuitive Relative Timestamps and Local Time Tooltips**:
    *   Displays human-friendly relative elapsed times in the top-right of each card (e.g., `just now`, `5m ago`, `3h ago`, `2d ago`, `45d ago`).
    *   Hovering over the relative timestamp (`title`) reveals the full date and time converted to the browser's local timezone (e.g., "Nov 23, 2026, 9:45:10 PM") in an instant tooltip.
*   **Smart Deep Linking Navigation**:
    *   Clicking an alert card immediately marks it as **Read** (decrementing the unread badge count) and automatically navigates to the relevant administrative view:
        *   Node Offline Alert ➔ Cluster Nodes (`/cluster/nodes/`)
        *   CPU/Memory Alert ➔ AppMon Live Monitoring (`/appmon/dashboard/?nodeId={nodeId}`)
        *   Scheduler Failure ➔ Distributed Scheduler (`/cluster/scheduler/`)
        *   Build Outcome ➔ Build & Deployment (`/cluster/build/`)
        *   Security Anomaly ➔ Security Audit Log (`/user/audit-log`)
*   **Batch Utilities**:
    *   **Mark All as Read**: Marks all unread alerts as read at once and resets the header bell badge count to 0.
    *   **Clear**: Permanently deletes accumulated notification history from the database after a confirmation prompt.

#### Settings Tab (Notification Preferences & Threshold Configuration)

Customizes device-specific push notification reception, resource alert thresholds, and event sources:

*   **Web Push Master Switch (This Device)**:
    *   Toggling on invokes the browser's `Notification.requestPermission()` to obtain push permissions and registers an encrypted push endpoint with the browser push service (FCM/APNs) using the server's VAPID public key.
    *   Provides clear configuration guidance if push permissions are blocked in the browser.
*   **Monitoring Alert Thresholds**:
    *   `CPU Usage Alert Threshold (%)`: Numeric input in the 50–99% range (default: 85%).
    *   `Memory Usage Alert Threshold (%)`: Numeric input in the 50–99% range (default: 85%).
    *   **State Machine-Based Throttling & One-Time Auto-Recovery Notification (`RESOLVED`)**: Fires an alert immediately when the threshold is exceeded, suppresses repeated alerts while the state persists, and fires exactly one `[RESOLVED]` notification once metrics return to the normal range.
*   **5 Domain Event Category Toggles**:
    *   `Cluster Node Offline (Node Down)`: Immediate notification on abnormal node termination.
    *   `Scheduler Job Failure / Exception`: Immediate notification on distributed scheduler job failure.
    *   `Build & Deployment Completion / Failure`: Notification on build and deployment success or failure.
    *   `Security Audit & Login Anomaly`: Notification on security anomalies such as account lockout or unauthorized IP access.
    *   `Remote Batch Commands Completion`: Notification on remote batch command execution completion.
*   **Send Test Notification**: Sends an immediate test Web Push message to the current device to verify native OS notification delivery.
*   **Save Settings**: Persists modified preferences and thresholds permanently in the database (`asc_user_notification_setting`).

#### Role-Based Access Control (RBAC) Dynamic Settings UI

The notification settings interface dynamically adapts to the user's assigned permissions, automatically hiding unauthorized settings:

*   Without `MONITOR_VIEW` or `MONITOR_CONTROL`: The monitoring threshold section (CPU/Memory) and cluster node status switches are hidden.
*   Build Engineer (`BUILDER`) holding only `BUILD_VIEW`: Monitoring, scheduler, security, and command switches are hidden, and **only the build and deployment toggle is cleanly displayed**.
*   `NODE_MANAGE` permission: Reveals the scheduler failure toggle.
*   `USER_MANAGE` permission: Reveals the security anomaly and account lockout toggle.
*   `COMMAND_EXECUTE` permission: Reveals the remote batch command toggle.
*   An informational notice box is automatically shown if a restricted role has 0 receivable event categories.

### 9.3. Administrator Notification & Device Subscription Management (`/admin/notification`)

A dedicated administrative view for operators holding `USER_MANAGE` permissions or the `SUPER_ADMIN` role to monitor and manage system-wide notification infrastructure and all registered user client endpoints:

*   **Active Device Subscriptions Table**:
    *   Displays a real-time list of all user browser and mobile device push subscriptions (`asc_push_subscription`) registered in the system.
*   **"This Device" Automatic Identification Badge**:
    *   Automatically identifies the administrator's currently connected terminal upon page load, applying a green `[This Device]` badge and subtle row highlight. This prevents accidental deletion of the active session's own device.
*   **User-Agent-Based Device / OS / Browser Parsing**:
    *   Parses raw User-Agent strings into friendly hardware icons (`bi-laptop`, `bi-phone`, `bi-tablet`) alongside human-readable names (e.g., `macOS • Chrome`, `Android (Galaxy) • Chrome`, `iOS (iPhone) • Safari`). The full raw string remains accessible via hover tooltip (`title`).
*   **Direct Device Ping (Targeted 1:1 Test Push)**:
    *   Enables sending an instant 1:1 test push to a specific device via the airplane icon button in the Action column.
    *   If the target device's push token is expired or the app has been uninstalled (404/410 Gone), the system automatically purges the invalid subscription.
*   **Activity Status Badges and Precise Relative Timestamps**:
    *   Provides visual status badges based on recent activity elapsed days:
        *   🟢 **Active**: Activity within the last 7 days (accompanied by relative times like `just now`, `5m ago`, `2d ago`)
        *   🟡 **Idle**: Activity between 7 and 30 days
        *   🔴 **Stale**: Inactive for more than 30 days (highlighting abandoned devices)
    *   The badge is paired with a full timestamp converted to the browser's local timezone.
*   **Bulk Pruning of Inactive Devices (`Prune Inactive (30d+)`)**:
    *   Provides a one-click cleanup button above the table to batch-delete expired subscriptions abandoned for over 30 days from the database.
*   **Global UTC Persistence and Client Local Timezone Automatic Conversion**:
    *   All timestamps on the server and database are consistently managed in standard UTC and accurately converted on the frontend to the browser's local timezone and locale.
