---
title: Aspectow AppMon Configuration Guide
subheadline: Aspectow AppMon
---

Aspectow AppMon uses declarative APON (Aspectran Parameter Object Notation) files and Aspectran XML rule files to flexibly configure monitored applications, events, SQL profiling, system metrics, log streaming, and cluster communication.

## 1. Overview & Configuration File Structure

Depending on how AppMon is deployed, configuration files are placed under a distinct base directory:

*   **Standalone Mode (Standalone AppMon)**: When running AppMon as an independent monitoring solution without the Console, configuration files are placed under **`/config/appmon/`**.
*   **Console Embedded Mode (Embedded AppMon)**: When embedded inside Aspectow Console, the AppMon engine is managed alongside Console configurations under **`/config/console/`**. (For overall Console setup, also refer to the [Aspectow Console Configuration Guide](/en/docs/aspectow/console/configuration-guide/).)

### Key Configuration Files (under `/config/appmon/`)

*   **`appmon-config.apon`**: The main configuration file defining monitored applications (`app`), events (`activity`, `session`), SQL profiling (`profiling.sql`), metrics (`metric`), logs (`log`), counter persistence intervals (`counterPersistInterval`), and Long-Polling settings (`pollingConfig`).
    *   Depending on active execution profiles and server engine combinations, you can split environment-specific settings into `appmon-config-prod.apon`, `appmon-config-undertow.apon`, `appmon-config-undertow-prod.apon`, and so on.
*   **`appmon-rules.xml`**: An Aspectran XML rule file that selects the profile-specific `appmon-config*.apon` path via `AppMonConfigResolver`, and optionally registers a GeoIP2 country code resolver (`MaxMindIPCountryResolver`) and UI portal URL (`aspectow.appmon.portalUrl`).
*   **`node-config.apon` / `node-config-gateway.apon`**: Defines cluster identifiers, communication mode (`direct` / `gateway`), server groups (`group`), and nodes (`node`).
*   **`node-rules.xml` / `node-rules-gateway.xml`**: Aspectran XML rule files that register `NodeConfigResolver`, `NodeManagerFactoryBean`, and (in Gateway mode) `RedisConnectionPoolConfig` and `RemoteCommandManager`.
*   **`appmon.db-{dbType}.properties`**: Property override files in standalone mode for customizing the embedded H2 database path (`aspectow.appmon.config.db.h2.path`) or connecting external RDBMS instances (`mariadb`, `mysql`, `postgresql`, `oracle`).

## 2. Main APON Configuration (`appmon-config.apon`)

`appmon-config.apon` defines the monitored applications and each telemetry collection pipeline.

### APON Configuration File Example

```apon
# Long-Polling configuration (used only when WebSocket is not supported)
pollingConfig: {
    pollingInterval: 3000   # Client polling interval (ms)
    sessionTimeout: 30000   # Inactive polling session expiration (ms)
}

# DB counter persistence interval in minutes (default: 5 minutes; 0 disables persistence)
counterPersistInterval: 5

# Monitored application definitions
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
        target: tow.server/jpetstore   # Use netty.server/jpetstore when running Netty
        parameters: {
            # Declaratively extract username from session objects without code changes
            usernameAttribute: user.account.username
        }
    }
    metric: {
        id: cpu
        title: CPU
        description: Shows JVM process and system CPU usage
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.CpuUsageReader
        sampleInterval: 1000
        heading: true
        unit: %
    }
    metric: {
        id: heap
        title: Heap
        description: Shows JVM Heap memory usage status
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.HeapMemoryUsageReader
        sampleInterval: 500
        heading: true
    }
    # For Undertow server (requires jboss.threads.eqe.statistics properties)
    metric: {
        id: undertow-tp
        title: Undertow TP
        description: Monitors the Undertow worker thread pool
        reader: com.aspectran.aspectow.appmon.engine.exporter.metric.undertow.UndertowThreadPoolMetricsReader
        target: tow.server
        sampleInterval: 500
        heading: true
    }
    # For Netty server
    # metric: {
    #     id: netty-tp
    #     title: Netty TP
    #     description: Metrics of Netty thread pool resources
    #     reader: com.aspectran.aspectow.appmon.engine.exporter.metric.netty.NettyThreadPoolMetricsReader
    #     target: netty.server
    #     sampleInterval: 30
    #     exportInterval: 900
    #     heading: true
    # }
    metric: {
        id: jpetstore-cp
        title: JPetStore CP
        description: Shows the JDBC connection pool usage status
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
        description: Shows SQL execution rate, latency and slow queries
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

### Top-Level Parameter Specifications (`AppMonConfig`)

*   **`counterPersistInterval`** (`int`, default: `5`): Interval (in minutes) at which aggregated event counters (`activity`, `session`) are persisted to the database. Setting this to `0` disables DB persistence and retains counters in memory only.
*   **`pollingConfig`** (`object`, optional): Configures fallback Long-Polling behavior when WebSocket is unavailable (`PollingConfig`).
    *   `pollingInterval` (`int`, ms): Interval at which clients poll the server for new messages (e.g., `3000`).
    *   `sessionTimeout` (`int`, ms): Timeout after which an inactive Long-Polling session expires (e.g., `30000`).
*   **`app`** (or `apps`, repeatable): Individual monitored application unit (`AppInfo`).
    *   `id` (`string`, required): Unique application identifier (e.g., `jpetstore`, `console`).
    *   `title` (`string`): Display title shown in dashboard tabs and UI headers.
    *   `hidden` (`boolean`, default: `false`): When `true`, hides the application from default dashboard tabs while still allowing access when explicitly subscribed (e.g., via URL parameters).
    *   `node` / `group` (`string`, internal/runtime binding): Binds the node and group identifiers in clustered environments.

### `event` Block Parameter Specifications (`EventInfo`)

Declare one or more `event` blocks under each `app` block to collect activity (`activity`) and session (`session`) events.

*   **`id`** (`string`, required): Event identifier. Standard IDs recognized by built-in readers are **`activity`** and **`session`**.
*   **`title` / `description`** (`string`, optional): Display title and description for the event.
*   **`target`** (`string`):
    *   `activity` event: Target Aspectran context name (e.g., `jpetstore`, `root`, `console`).
    *   `session` event: Web server bean ID combined with the context name separated by `/` (e.g., `tow.server/jpetstore`, `netty.server/console`).
*   **`pointcut`** (`object`, for `activity` events): Defines request/translet path inclusion and exclusion filters for `ActivityEventReader` (`PointcutParameters`: `type`, `+`, `-`, `include`, `exclude`).
    *   Example: `+: /**`, `-: /nodes/**/ping`, `-: /nodes/**/polling/**`
    *   *(Note: For backward compatibility, `+`/`-` keys inside `parameters` are still recognized with a warning log, so using the dedicated `pointcut` block is recommended.)*
*   **`parameters`** (`object`, optional):
    *   `session` event:
        *   `usernameAttribute`: JavaBean property path for extracting a username from a complex object stored in the session (e.g., `user.account.username`, `USER_INFO.username`).
        *   `userResolver`: Fully qualified class name or bean ID of a custom `SessionUserResolver`.
*   **`profiling`** (`object`, for `activity` events): Container for request-scoped deep profiling options (`ProfilingConfig`). Supports the nested `sql` block (`SqlProfilingConfig`).
*   **`sampleInterval`** (`int`, ms, optional): Event sampling/broadcast interval.
*   **`reader` / `counter`** (`string`, optional): Specifies custom `EventReader` / `EventCounter` implementation class names instead of the built-in defaults.

### `metric` Block Parameter Specifications (`MetricInfo`)

Declare `metric` blocks under each `app` block to collect JVM, WAS, connection pool, and SQL execution statistics.

*   **`id`** (`string`, required): Unique metric identifier (e.g., `cpu`, `heap`, `undertow-tp`, `netty-tp`).
*   **`title` / `description`** (`string`): Title and description displayed on metric cards and popovers.
*   **`reader`** (`string`, required): Fully qualified class name implementing `MetricReader`.
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.CpuUsageReader`
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.jvm.HeapMemoryUsageReader`
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.undertow.UndertowThreadPoolMetricsReader` (specify `target: tow.server`)
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.netty.NettyThreadPoolMetricsReader` (specify `target: netty.server`)
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.jdbc.HikariPoolMBeanReader` (specify `parameters: { poolName: <poolName> }`)
    *   `com.aspectran.aspectow.appmon.engine.exporter.metric.jdbc.SqlStatisticsMetricReader` (specify `parameters: { statistics: <statisticsName> }`)
*   **`target`** (`string`, optional): Target server or resource bean ID (`tow.server`, `netty.server`, etc.).
*   **`parameters`** (`object`, optional): Additional parameters passed to the reader (`poolName`, `statistics`, etc.).
*   **`sampleInterval`** (`int`, ms): Sampling interval for reading metric values.
*   **`exportInterval`** (`int`, ms): Forced periodic export/aggregation interval even when values have not changed.
*   **`heading`** (`boolean`, default: `false`): When `true`, displays the metric directly in the top node metrics bar (metrics with `false` are shown when the metrics bar is expanded or in app-specific metric details).
*   **`format` / `unit`** (`string`, optional): Display format string (e.g., `{usedKB}/{maxKB}`) and unit label (e.g., `%`).

### `log` Block Parameter Specifications (`LogInfo`)

Declare `log` blocks under each `app` block to tail file-based logs in real time and support reverse log paging (`loadPrevious`).

*   **`id`** (`string`, required): Log stream identifier (e.g., `app`, `access`).
*   **`title`** (`string`, optional): Title shown in the console box header (defaults to the file path/name if omitted).
*   **`file`** (`string`, required): Path to the target log file for tailing (relative paths are resolved against Aspectran's `basePath`).
*   **`archivedDir`** (`string`, optional): Directory path where rolled/archived log files are stored (align with your logger configuration, e.g., an `archived` subdirectory under the log folder).
*   **`charset`** (`string`, optional): Character encoding of the log file (e.g., `UTF-8`).
*   **`sampleInterval`** (`long`, ms): File change polling interval (e.g., `300`).
*   **`lastLines`** (`int`): Number of trailing lines to read on initial dashboard connection and per `loadPrevious` request (e.g., `300`).
*   **`maxBatchSize`** (`int`): Maximum number of log lines buffered before an immediate flush (defaults internally to 100 lines when omitted).
*   **`flushDelayMillis`** (`long`, ms): Delay before flushing buffered log lines to connected clients (defaults internally to 30ms when omitted).
*   **`enabled`** (`boolean`, default: `true`): Initial enabled state for log tailing and broadcasting. Even if set to `false`, it can be toggled on or off at runtime from the dashboard header.

## 3. SQL Profiling & JDBC/MyBatis Integration

AppMon's request-scoped SQL profiling is configured in the `profiling.sql` block of an `activity` event, and collects JDBC execution timings, connection pool wait times, errors, and bind parameters by wrapping the target application's `DataSource` with `TracingDataSource`.

### 3.1 `profiling.sql` Parameter Specifications (`SqlProfilingConfig`)

At startup, `SqlProfilingConfig.validateAndNormalize()` validates all thresholds and buffer limits, clamping out-of-range values to safe bounds with a warning log.

| Parameter | Type | Default | Allowed Range | Description |
| :--- | :---: | :---: | :---: | :--- |
| `enabled` | `boolean` | `false` | `true` / `false` | Initial enabled state for request-scoped SQL profiling. Even when `false`, it can be enabled at runtime via the dashboard toggle |
| `slowActivityMillis` | `long` | `1000` | `>= 0` | Captures a trace with reason `slow-activity` when an activity containing SQL or connection wait takes at least this duration (ms) |
| `slowSqlMillis` | `long` | `200` | `>= 0` | Flags a single SQL execution as `slow-sql` when its elapsed time reaches or exceeds this value (ms) |
| `poolWaitWarnMillis` | `long` | `100` | `>= 0` | Captures a trace with reason `pool-wait` when total connection acquisition wait time in a request reaches or exceeds this value (ms) |
| `sqlCountThreshold` | `int` | `50` | `>= 1` | Captures a trace with reason `excessive-sql` when total SQL executions in a single request reach or exceed this count |
| `repeatThreshold` | `int` | `10` | `>= 2` | Captures a trace with reason `n-plus-one` when the same `SELECT` statement executes at least this many times in one request |
| `maxSqlLength` | `int` | `1000` | `64 ~ 10000` | Maximum length of normalized SQL strings stored in traces (truncated beyond this limit) |
| `maxStatementGroups` | `int` | `50` | `1 ~ 500` | Maximum distinct statement groups per trace (excess statements are aggregated under `others`) |
| `maxTraceBytes` | `int` | `65536` | `4096 ~ 1048576` | Maximum UTF-8 byte size for a single serialized `event/trace` JSON payload |
| `traceBufferSize` | `int` | `100` | `1 ~ 1000` | Maximum recent traces retained in the server's in-memory ring buffer |
| `maxTracesPerSecond` | `int` | `5` | `>= 1` | Maximum abnormal SQL traces emitted per second during normal operation (excess drops increment `dropped`) |
| `replayTraces` | `int` | `20` | `0 ~ traceBufferSize` | Number of recent buffered traces replayed to newly connected dashboard clients |
| `captureDurationSeconds` | `int` | `120` | `10 ~ 600` | Auto-expiration duration (in seconds) for temporary `All SQL` / `Params` capture modes |
| `captureAllMaxTracesPerSecond` | `int` | `20` | `1 ~ 200` | Per-second trace emission limit applied while temporary `All SQL` capture mode is active |
| `maxParamLength` | `int` | `128` | `16 ~ 2048` | Maximum string length per captured bind parameter in `Params` capture mode |
| `maxParamsPerStatement` | `int` | `32` | `1 ~ 200` | Maximum bind parameters captured per SQL execution in `Params` capture mode |
| `maxParamSamplesPerGroup` | `int` | `5` | `1 ~ 20` | Maximum parameter sample sets retained per statement group |
| `stripComments` | `boolean` | `true` | `true` / `false` | Whether to strip SQL comments (`--`, `/* ... */`) during normalization |

### 3.2 Target Application `TracingDataSource` & MyBatis Integration

To collect per-request SQL timings, connection pool wait times, exception summaries, and MyBatis mapper `statementId` tags, wrap the target application's `DataSource` with `TracingDataSource` and register `AppMonMyBatisInterceptor` on `SqlSessionFactoryBean` when using MyBatis.

```xml
<!-- Example target application DB config (e.g., jpetstore-db.xml) -->
<bean id="dataSource" class="com.aspectran.aspectow.appmon.engine.support.jdbc.TracingDataSource" lazyDestroy="true">
    <argument>
        <bean class="com.zaxxer.hikari.HikariDataSource">
            <argument>
                <bean class="com.zaxxer.hikari.HikariConfig">
                    <!-- JDBC connection properties and pool settings -->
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

<!-- Register interceptor for statementId tagging when using MyBatis -->
<bean id="sqlSessionFactory" class="com.aspectran.mybatis.SqlSessionFactoryBean" lazyDestroy="true">
    <property name="dataSource">#{dataSource}</property>
    <!-- Existing settings such as mapperPackages -->
    <property name="plugins" type="array">
        <bean class="com.aspectran.aspectow.appmon.engine.support.mybatis.AppMonMyBatisInterceptor"/>
    </property>
</bean>
```

*   Enabling `statisticsEnabled` and `statisticsName` allows `SqlStatisticsMetricReader` (`parameters: { statistics: jpetstore }`) in `appmon-config.apon` to query the matching `SqlExecutionStatistics` instance and visualize SQL throughput, average/max latency, slow query counts, and failure counts.
*   **Role of `AppMonMyBatisInterceptor`**: Because `TracingDataSource` operates at the JDBC layer, it captures raw SQL text, execution times, connection waits, errors, and bind parameters, but cannot know which MyBatis mapper method (`namespace.id`) initiated the call. Registering `AppMonMyBatisInterceptor` intercepts MyBatis `Executor` methods (`update`, `query`, `queryCursor`) and works as follows:
    1. It first checks whether an SQL profiling scope is active on the current thread (`SqlTrace.isActive()`). When inactive, it immediately proceeds (`invocation.proceed()`) with virtually zero overhead.
    2. When active, it pushes `MappedStatement.getId()` onto the thread-local stack via `SqlTrace.enterStatement(statementId)` and pops it in a `finally` block via `SqlTrace.exitStatement()`.
    3. When `TracingDataSource` subsequently records the JDBC execution, it attaches `SqlTrace.currentStatementId()`, so the dashboard's `SQL Traces` detail view displays the logical mapper ID (e.g., `com.example.mapper.OrderMapper.insertOrder`) and `ActivitySqlCollector` accurately groups statements and N+1 counts by mapper ID and SQL pattern.
    *(Note: Queries served directly from MyBatis second-level cache (`<cache />`) do not invoke `TracingDataSource` and therefore do not generate SQL traces.)*
*   For production safety, normal anomaly traces mask SQL literals (`'...'`, numbers) as `?`. Unmasked SQL or actual bind parameter values are captured only when an administrator enables the temporary **`All SQL`** or **`Params`** capture modes (automatically expiring after `captureDurationSeconds`, default 120 seconds). Demo sessions (`demo`) are strictly blocked from toggling capture modes and all parameter values are stripped/masked on the server side.

## 4. Session User Tracking & Geolocation (Country Code) Resolution

AppMon supports resolving client geolocation and authenticated usernames without modifying application business code.

### 4.1 Country Code Resolution (`MaxMindIPCountryResolver`)

To resolve client IP addresses collected at session creation into ISO 3166-1 alpha-2 country codes, register `MaxMindIPCountryResolver` in `appmon-rules.xml` or provide a custom bean implementing `IPCountryResolver` (such as a KISA WHOIS API integration).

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

### 4.2 Non-Intrusive Username Extraction (`usernameAttribute` & `SessionUserResolver`)

By configuring the `parameters` block of a `session` event, AppMon automatically resolves the logged-in user identifier without touching application code. The resolution precedence is **`userResolver` → `usernameAttribute` → default attribute (`user.name`)**.

1.  **Declarative Property Path (`usernameAttribute`)**
    Looks up `session.getAttribute(...)` using the token before the first dot (`.`), and then traverses nested JavaBean getters (`BeanUtils.getProperty`) along the remaining dot-separated path. If the value contains no dots (e.g., `loginId`), `toString()` is called directly on the attribute object.

    ```apon
    # Example 1) Single-level nested object: session.getAttribute("USER_INFO").getUsername()
    event: {
        id: session
        target: netty.server/console
        parameters: {
            usernameAttribute: USER_INFO.username
        }
    }

    # Example 2) Multi-level nested object: session.getAttribute("user").getAccount().getUsername()
    event: {
        id: session
        target: tow.server/jpetstore
        parameters: {
            usernameAttribute: user.account.username
        }
    }

    # Example 3) Plain string attribute: session.getAttribute("loginId").toString()
    event: {
        id: session
        target: tow.server/portal
        parameters: {
            usernameAttribute: loginId
        }
    }
    ```

2.  **Custom Resolver (`userResolver` & `SessionUserResolver`)**
    When username extraction requires context-specific branching or combining multiple session attributes that cannot be expressed as a property path, implement `com.aspectran.aspectow.appmon.common.support.SessionUserResolver`.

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

    Configure `userResolver` in APON using either an **Aspectran bean ID** or the **fully qualified class name**. (Even if `userResolver` is omitted, any `SessionUserResolver` bean registered in the context is automatically detected and used.)

    > [!NOTE]
    > `SessionUserResolver` is invoked uniformly from both `Activity` tracking (passing the runtime `SessionAdapter`, such as Undertow, Netty, or Servlet/Jetty `HttpSessionAdapter`) and `SessionEventReader` (passing a lightweight **read-only** `SessionAdapter` wrapping a core `Session` or `SessionSnapshot`). Therefore, implementations must rely only on standard read-only `SessionAdapter` methods (such as `getAttribute(...)`, `getAttributeNameSet()`, and `getId()`), must not call mutating operations like `setAttribute` or `invalidate` (which throw `UnsupportedOperationException` on read-only adapters), and must not cast `getAdaptee()` to a container-specific session type.

    ```apon
    event: {
        id: session
        target: tow.server/myapp
        parameters: {
            # Specify bean ID (e.g., customSessionUserResolver) or fully qualified class name
            userResolver: com.example.monitoring.CustomSessionUserResolver
        }
    }
    ```

3.  **Default Fallback (`user.name`)**: If no resolver or attribute yields a value, AppMon checks the `user.name` session attribute. When an initially anonymous session later authenticates and adds or updates the target attribute (`attributeAdded` / `attributeUpdated`), `SessionEventReader` detects the change and updates the guest session on the dashboard in real time.

## 5. AppMon XML Rule Configuration (`appmon-rules.xml` & `node-rules.xml`)

### 5.1 `appmon-rules.xml` (Standalone Mode)

`AppMonConfigResolver` selects the matching APON configuration file based on profile combinations (`!prod`/`prod`, `!undertow`/`undertow`), and conditionally appends direct or gateway node cluster rules depending on the `gateway` profile.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <!-- Optional link URL for returning from the AppMon UI to a main portal or home site -->
    <environment>
        <property name="aspectow.appmon.portalUrl">%{system:aspectow.appmon.portalUrl}</property>
    </environment>

    <bean class="com.aspectran.aspectow.appmon.engine.config.AppMonConfigResolver">
        <!-- Netty (Default) -->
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

    <!-- Optional: MaxMind GeoIP2 Country Code Resolver -->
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

### 5.2 Node Cluster Configuration (`node-config.apon` & `node-rules.xml`)

For single-node or Direct communication mode, define server groups (`group`) and nodes (`node`) with `mode: direct` in `node-config.apon`:

```apon
# Direct mode example (/config/appmon/node-config-direct.apon)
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
<!-- Direct mode node-rules.xml example -->
<aspectran>
    <bean class="com.aspectran.aspectow.node.config.NodeConfigResolver">
        <properties>
            <item name="configLocation">/config/appmon/node-config-direct.apon</item>
        </properties>
    </bean>

    <bean id="nodeManager" class="com.aspectran.aspectow.node.manager.NodeManagerFactoryBean" lazyDestroy="true"/>
</aspectran>
```

When building a Redis Pub/Sub multi-node cluster (`mode: gateway`), register `RedisConnectionPoolConfig` (`aspectow.redis.uri`) and `RemoteCommandManager` in `node-rules-gateway.xml`:

```xml
<!-- Gateway mode node-rules-gateway.xml example -->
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

## 6. Standalone Execution Profiles & Database Configuration

When running AppMon standalone without the Console, configure execution profiles, database connections, and required WAS system properties properly.

### 6.1 Execution Profiles

*   **`appmon.standalone` (Required)**: Must be active when running AppMon as an independent web application without Aspectow Console. Enables built-in token authentication (`AppMonAuthCheckAspect`, `AppMonTokenIssuer`) and standalone dashboard rules.
*   **`gateway`**: Enables Redis Pub/Sub multi-node cluster monitoring.
*   **`appmon.custom-ui`**: Uses custom Thymeleaf templates from `/webapps/appmon/WEB-INF/thymeleaf/` instead of the templates bundled inside the `appmon` JAR.
*   **`appmon.ext-persistence`**: Replaces the built-in MyBatis persistence layer with an external or hybrid DB setup.
*   **`appmon.no-web-security`**: Disables automatic injection of default web security response headers (`web-security.xml`).
*   **`cdn-assets`**: Loads bundled dashboard CSS/JS assets from CDN instead of local serving.

### 6.2 System Properties for Undertow Thread Pool Metrics

When using `UndertowThreadPoolMetricsReader`, enable the following two properties in `aspectran-config.apon` (`system.properties`) or via JVM startup flags:

```apon
system: {
    properties: {
        jboss.threads.eqe.statistics: true
        jboss.threads.eqe.statistics.active-count: true
    }
}
```

### 6.3 Database Connection & External RDBMS Switching

In the default setup (`aspectran-config.apon`), `appmon.standalone` and the embedded `h2` profile are active by default, so specifying the DB file path in `/config/appmon/appmon.db-h2.properties` is sufficient to start immediately without installing an external RDBMS.

```properties
# /config/appmon/appmon.db-h2.properties
aspectow.appmon.config.db.h2.path=~/aspectow-appmon-demo
```

To connect an external database (`mariadb`, `mysql`, `postgresql`, `oracle`), activate the corresponding DB profile (e.g., `mariadb`) and either provide `/config/appmon/appmon.db-{dbType}.properties` or pass Java system properties at startup:

```bash
# Example running standalone (appmon.standalone) with MariaDB (for the appmon context)
-Daspectran.profiles.base.appmon=appmon.standalone,mariadb -Dappmon.db-mariadb.url=jdbc:mariadb://127.0.0.1:3306/appmon_db -Dappmon.db-mariadb.username=appmon -Dappmon.db-mariadb.password=your-password
```

### 6.4 Configuration Differences in Console Embedded Mode

When AppMon runs embedded inside Aspectow Console, the Console's `console.ui` (or `console.custom-ui`) profile is used instead of `appmon.standalone`, and `console-rules.xml` includes `/config/console/appmon-rules.xml` and `/config/console/node-rules.xml` together to integrate with the Console database, Redis pool, and unified RBAC authorization. For full embedded setup instructions, refer to the [Aspectow Console Configuration Guide](/en/docs/aspectow/console/configuration-guide/).
