---
title: Aspectow Console Configuration Guide
subheadline: Aspectow Console
---

## 1. Overview and Configuration Structure

Aspectow Console is configured flexibly using declarative APON (Aspectran Parameter Object Notation) configuration files and Aspectran XML rule files based on the Aspectran framework.

The Console's configuration is modularized into node and cluster management (`node-config.apon`), database connection settings (`aspectow-console.db-*.properties`), Redis clustering parameters (`redis.properties`), embedded AppMon telemetry settings (`appmon-config.apon`), and Aspectran bean rule definitions (`node-rules.xml`, `db.xml`).

### Key Configuration File Locations (`/config/console/`)

*   **`console-rules.xml`**: The top-level Aspectran XML rule file that aggregates node management rules (`node-rules.xml`), AppMon monitoring rules (`appmon-rules.xml`), notification/Web Push rules (`notification-rules.xml`), and console-wide environment properties.
*   **`node-config.apon`**: The core node configuration file defining cluster IDs, communication modes (`direct` / `gateway`), cryptographic secrets, and heartbeat pulse intervals.
*   **`node-rules.xml`**: The Aspectran XML rule file registering essential components including `NodeConfigResolver`, `NodeManagerFactoryBean`, `RemoteNodeManager`, `RemoteCommandManager`, and `RemoteSchedulerManager`.
*   **`appmon-config.apon`**: The configuration file defining monitored applications (`app`), events, metrics, logs, and aggregation intervals for the embedded AppMon observability engine.
*   **`appmon-rules.xml`**: The Aspectran XML rule file initializing the AppMon collector engine and database persistence schedulers.
*   **`notification-rules.xml`**: The Aspectran XML rule file registering real-time in-app alerts, the W3C-standard `WebPushManager`, the `MonitoringAlertEvaluator`, and asynchronous dispatch services.
*   **`aspectow-console.db-*.properties`**: Database connection property files supporting H2, MariaDB, MySQL, Oracle, and Supabase.
*   **`redis-*.properties`**: Redis connection pool configuration files utilized as the Pub/Sub messaging bridge in Gateway cluster mode.

## 2. Node and Cluster Configuration (`node-config.apon`)

`node-config.apon` is the primary file used by `NodeManager` to define cluster membership and establish communication modes.

### APON Configuration Example

```apon
# Cluster-wide settings
cluster: {
    id: console-demo-cluster1
    mode: gateway  # Choose direct or gateway mode
    secret: {
        password: "your-node-management-password"
        salt: "optional-encryption-salt"
    }
    pulseInterval: 50000
    scheduler: {
        releasedOnUnlock: false
    }
    endpoint: {
        mode: auto  # auto, websocket, or polling
    }
}

# Server group definitions (Required for gateway mode)
group: {
    id: backend-api
    title: Backend API Service Group
    description: Dedicated server group for backend REST APIs.
}

# Static node declarations (Optional: dynamically auto-registered in Autoscaling mode)
node: {
    id: node01
    group: backend-api
    title: Backend API Server 01
    endpoint: {
        mode: auto
    }
}
node: {
    id: node02
    group: backend-api
    title: Backend API Server 02
    endpoint: {
        mode: auto
    }
}
```

### Parameter Reference

#### `cluster` Section (Global Cluster Settings)

*   **`id`** (`string`, Required): Unique cluster identifier. Nodes sharing this ID form a unified cluster.
*   **`mode`** (`string`, Required): Specifies the cluster communication pipeline.
    *   `direct`: Nodes communicate directly with each other and the Console via HTTP/WebSocket.
    *   `gateway`: Relays management packets through a Redis Pub/Sub message bus; ideal for dynamic autoscaling and private network topologies.
*   **`secret`** (`object`, Optional): Shared password (`password`) and salt (`salt`) used to authenticate and encrypt inter-node and Console control packets.
*   **`pulseInterval`** (`integer`, Optional): Heartbeat polling and pulse interval in milliseconds (default: `50000`ms).
*   **`scheduler.releasedOnUnlock`** (`boolean`, Optional): Whether a node automatically yields ownership of scheduler jobs upon releasing cluster locks.
*   **`endpoint.mode`** (`string`, Optional): Endpoint discovery and streaming mode (`auto`, `websocket`, `polling`).

#### `group` Section (Server Group Definitions)

Defines logical server groups displayed as tabs on the Console UI in `gateway` mode.
*   **`id`**: Unique group identifier (e.g., `backend-api`, `frontend-web`).
*   **`title`**: Human-readable label displayed on the Console UI tab (e.g., `Backend API Service Group`).
*   **`description`**: Detailed description of the group's role.

#### `node` Section (Individual Node Declarations)

Declares statically managed nodes. In dynamic autoscaling environments, nodes self-register automatically without requiring static declarations.
*   **`id`**: Unique identifier for the individual node (e.g., `node01`).
*   **`group`**: ID of the group the node belongs to.
*   **`title`**: Descriptive title displayed on the node's UI card.

## 3. Embedded AppMon Telemetry Configuration (`appmon-config.apon`)

Aspectow Console embeds the AppMon monitoring engine as a first-class citizen. Application targets (`app`), events, metrics, logs, and pre-aggregation intervals are configured in `/config/console/appmon-config.apon`.

### APON Configuration Example (`appmon-config.apon`)

```apon
# Database counter persistence interval in minutes (e.g., 1 minute)
counterPersistInterval: 1

# Long-Polling configuration (for environments lacking WebSocket support)
pollingConfig: {
    pollingInterval: 3000
    sessionTimeout: 30000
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
            # Extract authenticated username from HTTP session without code changes
            usernameAttribute: user.account.username
        }
    }
    metric: {
        id: heap
        title: Heap Usage
        description: Monitors JVM Heap memory consumption.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.HeapMemoryUsageReader
        sampleInterval: 500
    }
    # When running on Undertow
    metric: {
        id: undertow-tp
        title: Undertow Thread Pool
        description: Monitors the Undertow worker thread pool.
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.undertow.UndertowThreadPoolMetricsReader
        target: tow.server
        sampleInterval: 500
    }
    # When running on Netty
    # metric: {
    #     id: netty-tp
    #     title: Netty Thread Pool
    #     description: Monitors the Netty worker thread pool and concurrent requests.
    #     reader: com.aspectran.aspectow.appmon.engine.exporter.metric.netty.NettyThreadPoolMetricsReader
    #     target: netty.server
    #     sampleInterval: 500
    # }
    log: {
        id: app
        file: /logs/jpetstore.log
        sampleInterval: 300
        lastLines: 300
    }
}
```

### Parameter Reference

*   **`counterPersistInterval`**: Interval (in minutes) at which event counters are aggregated and flushed to the Console database (default: `5`). Set to `0` to disable database persistence.
*   **`pollingConfig`**: Configures Long-Polling behavior for fallback clients (`pollingInterval`, `sessionTimeout`).
*   **`app`**: Monitored application scope.
    *   **`event`**:
        *   `id`: Event type (`activity`, `session`).
        *   `target`: Target context identifier or server context path (`tow.server/<contextName>` or `netty.server/<contextName>`).
        *   `parameters`:
            *   For `activity`: Pointcut path inclusion (`+`) and exclusion (`-`) filters.
            *   For `session`: `usernameAttribute` (property path, e.g., `user.account.username`), `userResolver` (custom `SessionUserResolver` class or bean ID).
    *   **`metric`**: `reader` (fully qualified class name implementing `MetricReader`), `parameters` (custom properties).
    *   **`log`**: `file` (absolute path of the target log file to tail), `lastLines` (initial lines loaded upon UI connection).

### 3.1. Session Tracking and Geolocation (Country Code) Resolution

AppMon provides built-in tracking for user session events:

*   **Automatic Remote IP Extraction**: Uses Aspectran's `WebUtils` to resolve accurate client IP addresses safely without coupling to specific WAS vendor APIs.
*   **Country Code Resolution (`IPCountryResolver`)**: To display 2-letter ISO country codes on the Active Sessions dashboard, register an `IPCountryResolver` bean in `appmon-rules.xml`:
    ```xml
    <bean id="ipCountryResolver" class="com.aspectran.aspectow.demo.root.common.WhoisIPCountryResolver"/>
    ```
*   **Non-Intrusive Username Extraction**: Configuring `usernameAttribute: user.account.username` in `appmon-config.apon` enables extracting usernames from complex session attributes without modifying business logic.

## 4. Selecting a Cluster Communication Mode (Direct vs Gateway)

Aspectow Console supports two distinct communication architectures tailored to infrastructure scale and network topology:

### Direct Communication Mode (`mode: direct`)

The Console server connects directly to the IP addresses and port endpoints of worker nodes via HTTP and WebSocket.

*   **Characteristics & Benefits**: Eliminates dependencies on external message brokers (Redis), enabling rapid, lightweight setups for single instances and small clusters.
*   **Recommended For**: Static IP environments, private single-datacenter intranets, and small-scale server pools.

### Gateway Communication Mode (`mode: gateway`)

The Console and worker nodes exchange control packets through Redis Pub/Sub channels.

*   **Characteristics & Benefits**: Bypasses network isolation issues when worker nodes reside behind NATs or private firewalls, and seamlessly handles dynamic node registration and departure during cloud autoscaling.
*   **Recommended For**: Kubernetes clusters, AWS Auto Scaling Groups, and multi-region distributed deployments.

## 5. Redis Clustering Configuration (`redis.properties`)

When using `gateway` communication mode, Redis connection details are configured using a single standardized `RedisURI` string via **`aspectow.redis.uri`**.

### Configuration Examples (`redis-dev.properties` / `redis-prod.properties`)

```properties
# Development environment (redis-dev.properties)
aspectow.redis.uri=redis://127.0.0.1:6379/0

# Production environment with authentication and database index (redis-prod.properties)
aspectow.redis.uri=redis://:your-redis-password@10.0.0.3:6379/5
```

### `aspectow.redis.uri` Syntax Guide

*   **Standard Syntax**: `redis://{host}:{port}/{dbIndex}` (e.g., `redis://localhost:6379/0`)
*   **With Password Authentication**: `redis://:{password}@{host}:{port}/{dbIndex}` (e.g., `redis://:mySecretPassword@redis-server:6379/2`)
*   **With Username and Password**: `redis://{username}:{password}@{host}:{port}/{dbIndex}`

The Console and worker nodes parse this URI through `RedisConnectionPoolConfig`, initializing a Lettuce connection pool to drive the Pub/Sub messaging bus.

## 6. Console Database Connection & Profile Configuration (`aspectow-console.db-*.properties`)

Aspectow Console persists administrator accounts, RBAC permissions, Vault credentials, Remember-Me persistent tokens (`asc_persistent_login`), security audit trails, build and deployment execution histories, AppMon telemetry summaries (5-minute, hourly, daily, monthly, yearly pre-aggregations), user notification preferences (`asc_user_notification_setting`), device push subscriptions (`asc_push_subscription`), in-app notification logs (`asc_notification_history`), and cluster-wide VAPID keys (`asc_vapid_key`).

### 6.1. Database Architecture: Shared Database Standard

All metadata managed by Aspectow Console represents **cluster-wide state**. Therefore, Aspectow Console establishes a **Shared Database architecture as its standard pattern**:

*   **Decentralized Persistence**: Each node directly records its own build runs, exit codes, console outputs, and SHA-256 integrity digests directly into the shared database via local transactions (`startAudit` / `completeAudit`).
*   **Single Source of Truth**: Whether operators access the console via a load balancer or individual nodes restart, all UI views and REST/WebSocket endpoints query consistent, up-to-date cluster state from the shared database.

### 6.2. Default Profile and Embedded H2 Configuration

The default configuration (`aspectran-config.apon`) activates the `h2` profile, enabling instant development and trial runs without installing external databases.

#### Shared H2 Database in Multi-Node Single-Host Environments (`AUTO_SERVER=TRUE`)

When launching multiple Aspectran nodes on a single development machine, Aspectow supports H2's **`AUTO_SERVER=TRUE`** mode, allowing multiple instances to share a single H2 database file without running an independent H2 Server daemon.

While standard embedded H2 locks database files to a single JVM, `AUTO_SERVER=TRUE` instructs the first node to open an internal TCP server, allowing subsequent nodes to connect concurrently.

```properties
# Shared H2 database connection example
aspectow.console.config.db.h2.path_explicit=~/aspectow-console-demo;AUTO_SERVER=TRUE
```

### 6.3. Switching to Enterprise RDBMS

To connect to external enterprise databases (MariaDB, MySQL, PostgreSQL, Oracle, Supabase), activate the target DB profile (e.g., `mariadb`) and supply the corresponding property file (**`aspectow-console.db-mariadb.properties`**) in `/config/console/`.

The `consoleDBProperties` bean in `db.xml` dynamically loads the appropriate properties based on the active profile.

```xml
<!-- db.xml example -->
<bean id="consoleDBProperties" class="com.aspectran.core.support.PropertiesFactoryBean">
    <properties profile="mariadb">
        <item name="locations" type="array">
            <value>classpath:com/aspectran/aspectow/console/config/db/aspectow-console.db-mariadb.properties</value>
            <value>/config/console/aspectow-console.db-mariadb.properties</value>
        </item>
    </properties>
</bean>
```

#### MariaDB Property File Example (`/config/console/aspectow-console.db-mariadb.properties`)

```properties
aspectow-console.db-mariadb.url=jdbc:mariadb://127.0.0.1:3306/aspectow_console?characterEncoding=UTF-8
aspectow-console.db-mariadb.username=console_user
aspectow-console.db-mariadb.password=ENC(EncryptedPasswordHere)
```

#### Passing System Properties at Startup

Activate the Console DB profile via Java system properties:

```bash
# MariaDB startup example
-Daspectran.profiles.base.console=mariadb -Daspectow-console.db-mariadb.url=jdbc:mariadb://127.0.0.1:3306/aspectow_console -Daspectow-console.db-mariadb.username=console_user -Daspectow-console.db-mariadb.password=your-password
```

## 7. Aspectran XML Rules and Bean Definitions (`console-rules.xml`, `node-rules.xml`, `appmon-rules.xml`)

Aspectow Console encapsulates its modular rule architecture under a top-level orchestrator (`console-rules.xml`), cleanly housing node management rules (`node-rules.xml`) and AppMon observability rules (`appmon-rules.xml`).

### 7.1. Top-Level Console Rule Orchestrator (`console-rules.xml`)

`console-rules.xml` binds all management rules and global environment properties together. It appends (`<append>`) `node-rules.xml`, `appmon-rules.xml`, and `notification-rules.xml`, configuring console-wide environment variables in its `<environment>` block.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <!-- Console Global Environment Properties -->
    <environment>
        <!-- Remember-Me automated login toggle (supports boolean or string, default: false) -->
        <property name="aspectow.console.auth.rememberMe.enabled" valueType="boolean">true</property>
        <!-- Remember-Me token validity duration (integer seconds or duration string like "30d", "7d", "24h", default: 30 days) -->
        <property name="aspectow.console.auth.rememberMe.tokenValiditySeconds">30d</property>
        <!-- Target URL for the portal return link on the login view -->
        <property name="aspectow.console.portalUrl">%{system:aspectow.console.portalUrl}</property>
    </environment>

    <!-- Node Management and Control Rules -->
    <append file="/config/console/node-rules.xml"/>

    <!-- Embedded AppMon Observability Rules -->
    <append file="/config/console/appmon-rules.xml"/>

    <!-- Real-Time Notification & Web Push Rules -->
    <append file="/config/console/notification-rules.xml"/>

</aspectran>
```

#### Console Environment Properties Reference

*   **`aspectow.console.auth.rememberMe.enabled`** (`boolean` or `string`, Optional):
    *   **Description**: Governs whether the Remember-Me (Stay signed in) feature is enabled on the login screen.
    *   **Type Support**: Specify either as typed boolean (`<property ... valueType="boolean">true</property>`) or string (`<property ...>true</property>`).
    *   **Default Behavior**:
        *   Unspecified (default): Automatically disabled (**`false`**) in standard production environments for security hygiene.
        *   When the `demo` profile is active, it defaults to **`true`** for demonstration convenience.
    *   **Security Mechanisms**: When enabled, uses database-backed Persistent Token Rotation (`asc_persistent_login`) with token theft detection and IP/User-Agent validation rather than vulnerable plain cookies.
*   **`aspectow.console.auth.rememberMe.tokenValiditySeconds`** (`integer` or `string`, Optional):
    *   **Description**: Sets Remember-Me token lifetime, controlling both browser cookie `Max-Age` and database expiration. (The alias `aspectow.console.auth.rememberMe.tokenValidity` is also recognized).
    *   **Flexible Formatting (`DurationUtils`)**:
        *   **Duration Strings**: Supports human-readable expressions via Aspectran's `DurationUtils`, such as `"30d"` (30 days), `"7d"` (7 days), `"24h"` (24 hours), or `"1800s"` (1800 seconds).
        *   **Integer Seconds**: Plain numbers (`2592000`) or typed integers (`valueType="int"`) are parsed in seconds.
    *   **Default**: Defaults to **`30d`** (30 days = `2,592,000` seconds).
*   **`aspectow.console.portalUrl`** (`string`, Optional):
    *   **Description**: Sets the destination URL for the "Back to Main" link displayed on the login page in portal-integrated architectures.
    *   **Expression Support**: Supports dynamic injection via system properties (e.g., `%{system:aspectow.console.portalUrl}`). If unset, the link is hidden.

Referencing `/config/console/console-rules.xml` in `aspectran-config.apon` loads node management, AppMon monitoring, notification engines, and global console properties in a single step.

### 7.2. Node Management Rules (`node-rules.xml`)

Node managers and remote command coordinators are registered as Aspectran beans in `node-rules.xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <!-- Profile-driven APON Configuration Loader -->
    <bean class="com.aspectran.aspectow.node.config.NodeConfigResolver">
        <properties profile="!prod">
            <item name="configLocation">/config/console/node-config.apon</item>
        </properties>
        <properties profile="prod">
            <item name="configLocation">/config/console/node-config-prod.apon</item>
        </properties>
    </bean>

    <!-- Redis Connection Pool Configuration -->
    <bean id="redisConnectionPoolConfig" class="com.aspectran.aspectow.node.redis.RedisConnectionPoolConfig">
        <argument>
            <bean class="com.aspectran.core.support.PropertiesFactoryBean">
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

    <!-- Node Manager Factory Bean -->
    <bean id="nodeManager" class="com.aspectran.aspectow.node.manager.NodeManagerFactoryBean" lazyDestroy="true">
        <properties>
            <item name="redisConnectionPoolConfig">#{redisConnectionPoolConfig}</item>
        </properties>
    </bean>

    <!-- Remote Node Manager -->
    <bean id="remoteNodeManager" class="com.aspectran.aspectow.node.management.nodes.RemoteNodeManager"/>

    <!-- Remote Command Manager -->
    <bean id="remoteCommandManager" class="com.aspectran.aspectow.node.management.commands.RemoteCommandManager"/>

    <!-- Remote Scheduler Manager -->
    <bean id="remoteSchedulerManager" class="com.aspectran.aspectow.node.management.scheduler.RemoteSchedulerManager"/>

</aspectran>
```

This bean configuration registers `RemoteNodeManager`, `RemoteCommandManager`, and `RemoteSchedulerManager`, bridging UI actions to the node message bus and asynchronous execution pipelines.

### 7.3. Embedded AppMon Telemetry Rules (`appmon-rules.xml`) and Standalone Operation

The embedded AppMon engine dynamically resolves its telemetry configuration based on active execution profiles (`!prod`/`prod`) in `appmon-rules.xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <bean class="com.aspectran.aspectow.appmon.engine.config.AppMonConfigResolver">
        <properties profile="!prod">
            <item name="configLocation">/config/console/appmon-config.apon</item>
        </properties>
        <properties profile="prod">
            <item name="configLocation">/config/console/appmon-config-prod.apon</item>
        </properties>
    </bean>

    <!-- Country Code Resolver Bean (Optional) -->
    <bean id="ipCountryResolver" class="com.aspectran.aspectow.demo.root.common.WhoisIPCountryResolver"/>

</aspectran>
```

#### Difference from Standalone AppMon Operation
* **Aspectow Console Environments**: Uses `console-rules.xml` to activate both node control (`node-rules.xml`) and AppMon telemetry (`appmon-rules.xml`) simultaneously.
* **Standalone AppMon Environments**: When operating as a dedicated telemetry collector without the Console UI, specifying **`appmon-rules.xml` directly** without `console-rules.xml` minimizes footprint and overhead.

### 7.4. Real-Time Notification & Web Push Rules (`notification-rules.xml`)

`notification-rules.xml` declaratively manages the lifecycle and environment parameters for real-time in-app alerts, W3C Web Push dispatches, and cluster-wide `MonitoringAlertEvaluator` schedulers.

Following the node manager's architectural pattern, core notification beans are defined declaratively in XML rather than relying on automatic package component scanning (`@Component`), providing complete flexibility to add or omit components in enterprise environments.

#### XML Rule Definition Example (`/config/console/notification-rules.xml`)

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <environment>
        <!-- Master toggle for the entire notification subsystem (header bell, in-app history, background evaluators) -->
        <property name="aspectow.console.notification.enabled" valueType="boolean">true</property>
        <!-- Master toggle for external Web Push (set to false in air-gapped environments to block FCM/APNs dispatches) -->
        <property name="aspectow.console.notification.webPush.enabled" valueType="boolean">true</property>
        <!-- VAPID JWT Subject contact URI (RFC 8292 standard mailto: or https: URI) -->
        <property name="aspectow.console.notification.webPush.subject">mailto:admin@aspectow.com</property>
    </environment>

    <!-- Manager for Web Push encryption and HTTP/2 outbound dispatches -->
    <bean id="webPushManager" class="com.aspectran.aspectow.console.notification.WebPushManager"/>

    <!-- Integrated service for in-app DB persistence, user settings, and asynchronous dispatches -->
    <bean id="notificationService" class="com.aspectran.aspectow.console.notification.NotificationServiceImpl"/>

    <!-- System monitoring alert evaluator (scheduler for node health and resource thresholds) -->
    <bean id="monitoringAlertEvaluator" class="com.aspectran.aspectow.console.notification.alert.MonitoringAlertEvaluator"/>

</aspectran>
```

#### Environment Properties Reference

*   **`aspectow.console.notification.enabled`** (`boolean`, Optional):
    *   **Description**: Governs the entire notification subsystem, including the header bell (🔔) button, the notification center modal, in-app database persistence, and background resource monitoring schedulers.
    *   **Safe-by-Default Policy (Opt-In)**: Defaults to **`false`** if omitted. Notification components are activated only when explicitly set to `true`, preventing unexpected thread pool creation or network access if configuration files are missing.
    *   **UI Integration**: When set to `false` (or when the rule file is omitted), the server-side Thymeleaf template (`default.html`) completely skips rendering the 🔔 button and `#notificationModal` markup, and client scripts (`notification-client.js`) exit gracefully.
*   **`aspectow.console.notification.webPush.enabled`** (`boolean`, Optional):
    *   **Description**: Toggles outbound HTTP/2 Web Push dispatches to browser vendor push gateways (Google FCM `fcm.googleapis.com`, Apple APNs `web.push.apple.com`, Mozilla Autopush). Defaults to **`false`**.
    *   **Selective Web Push Deactivation**: Setting this property to `false` safely bypasses outbound push delivery to FCM/APNs while keeping internal in-app alerts (header bell badges, unread counter, and modal history) fully operational within corporate intranets.
*   **`aspectow.console.notification.webPush.subject`** (`string`, Optional):
    *   **Description**: The VAPID Subject URI declaring administrator contact details to push gateways per RFC 8292.
    *   **Format**: A `mailto:admin@example.com` email URI or an `https://example.com/contact` HTTPS URL.

#### Declarative Two-Tier Graceful Degradation for Air-Gapped Networks

For financial institutions and government environments where outbound internet (port 443) access is restricted, operational modes can be tuned via bean definitions and properties in `notification-rules.xml`:

| Operational Mode | `webPushManager` | `notificationService` | `monitoringAlertEvaluator` | `webPush.enabled` | Detailed Operational Specification |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **All Features Enabled (Default)** | O | O | O | `true` | Full operation: Web Push + In-app alerts + Real-time monitoring alerts |
| **In-App Notifications Only (Air-Gapped)** | **Removed** (or Kept) | O | O | **`false`** | External push dispatches skipped; console 🔔 badge, modal history, and metric alerts fully active |
| **Exclude Metric Alerts Only** | O | O | **Removed** | `true` | Periodic CPU/memory evaluation thread disabled; CI/CD, scheduler, and security push alerts active |
| **Complete Notification System Disabled** | **Removed** | **Removed** | **Removed** | **`false`** | Notification subsystem completely off; header 🔔 button hidden, zero thread pools allocated |
