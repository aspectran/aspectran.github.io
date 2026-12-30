---
title: Aspectran Logging Configuration Guide
subheadline: Core Guides
---

Built on SLF4J and Logback, Aspectran provides a modern logging architecture that lets you configure rolling file output, console logging, isolated scheduler/access log channels, context- and path-based logging group separation, and runtime dynamic log-level control purely through the `logging:` block in `aspectran-config.apon`—without maintaining boilerplate `logback.xml` files.

For an in-depth explanation of the internal mechanics and SPI architecture, refer to [Deep Dive into the Aspectran Logging Mechanism](/en/docs/mechanisms/aspectran-logging-mechanism/).

## 1. Core Design Philosophy & Key Features

*   **Zero-XML Declarative Configuration**: Simply adding `aspectran-logging` to your dependencies automatically configures Logback from a concise `logging:` block in `aspectran-config.apon`, without requiring a standalone `logback.xml` or `-Dlogback.configurationFile`.
*   **Boot-Time Buffering**: Log events emitted early during JVM startup—before `basePath`, `logsDir`, system properties, and profiles are resolved—are captured in a bounded in-memory ring buffer (`BootLogBufferAppender`) and replayed once `DefaultCoreService` finalizes the logging configuration. This prevents premature creation of empty directories or log files under default paths (such as `app/logs`).
*   **Channel-Level Isolation**:
    *   **Primary Application Log (`SIFT`)**: `${logsDir}/${LOGGING_GROUP}.log`
    *   **Scheduler Log (`SIFT-SCHEDULER`)**: `${logsDir}/${LOGGING_GROUP}-scheduler.log` (`additivity: false`)
    *   **Web Access Log (`SIFT-ACCESSLOG`)**: `${logsDir}/${LOGGING_GROUP}-access.log` (`additivity: false`)
    *   Because scheduler and access logs do not propagate to the `root` logger by default (`additivity: false`), enabling console output (`CONSOLE`) keeps standard output focused exclusively on application logs.
*   **Context-Based Automatic Grouping & Lightweight `ThreadLocal`**: Multi-context web deployments and `LoggingGroupHelper` scopes track the active logging group via an allocation-free `ThreadLocal<String>`, preserving group context reliably across asynchronous tasks (`SimpleAsyncTaskExecutor`) and Undertow's asynchronous access log pipeline.
*   **Seamless Coexistence with Standard Logback XML**: Fully compatible with `-Dlogback.configurationFile`, `logback-test.xml`/`logback.xml` on the classpath, or an external XML file referenced via `logging.config`. Standard XML files can also reuse the built-in fragments bundled in `aspectran-logging` via `<include resource="..."/>`.

## 2. Quick Start in `aspectran-config.apon` (`logging`)

For most applications, the built-in defaults (`file`, `scheduler`, and `accesslog` enabled automatically; `10MB` rolling threshold; `30` history files; `1GB` total cap; `UTF-8` encoding) are sufficient, requiring only a few lines in `aspectran-config.apon`:

```apon
system: {
    properties: {
        aspectran.properties.encoding: UTF-8
    }
}
logging: {
    console: false
    level: {
        com.example.myapp: debug
        org.apache.ibatis: error
    }
}
context: {
    name: root
    rules: [
        /config/aspectran-rules.xml
    ]
    profiles: {
        default: [
            dev
        ]
    }
}
```

The `logging:` block is typically placed immediately after `system:` to keep foundational settings grouped at the top of the file. If a project requires an unusually long `logging:` configuration, placing it at the bottom of `aspectran-config.apon` is recommended for better readability.

In production, keep `console: false` (or omit it) to write only to log files. During development, pass `--debug` to `shell.sh --debug` or `daemon.sh --debug`, which enables `-Daspectran.logging.console=true` to turn on console output immediately.

## 3. `logging:` Configuration Reference

`com.aspectran.core.context.config.LoggingConfig` supports the following parameters.

### 3.1. Top-Level Parameters (`LoggingConfig`)

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `config` | String | `null` | Optional path to an external Logback XML file (`/config/...`, `classpath:...`, `file:...`). Loaded once after system properties, active profiles, and `logsDir` are resolved (supports `<aspectranProfile>`), followed by `level`/`groups` overrides |
| `logsDir` | String | `basePath/logs` | Directory where active log files are written |
| `archivedLogsDir` | String | `${logsDir}/archived` | Directory for rolled archive log files (eagerly validated/created only when explicitly specified) |
| `charset` | String | `UTF-8` | Character encoding for log encoders (synchronized with `aspectran.logCharset`) |
| `defaultGroup` | String | `root` | Fallback group name when no logging group is active on the current thread |
| `console` | Boolean / Object | `false` | Enables/configures the `CONSOLE` appender (accepts `true`/`false` shorthand or a nested block) |
| `file` | `LoggingFileConfig` | Enabled | Primary rolling application log channel (`SIFT`) settings |
| `scheduler` | `LoggingChannelConfig` | Enabled | Dedicated scheduler log channel (`SIFT-SCHEDULER`) settings |
| `accesslog` | `LoggingChannelConfig` | Enabled | Dedicated HTTP access log channel (`SIFT-ACCESSLOG`) settings |
| `level` | Map | Built-in defaults | Logger/package name (or `"root"`) to log level mapping |
| `groups` | Map | Empty | Initial per-logging-group (`LOGGING_GROUP`) logger level overrides |
| `profiles` | Map | Empty | Per-profile logging override blocks merged conditionally according to active profiles (`dev`, `prod`, etc.) |

### 3.2. Console Output (`console`)

Use `console: true` or `console: false` for simple toggling, or a nested block to customize the pattern or target stream:

```apon
logging: {
    console: {
        enabled: true
        target: System.out
        pattern: "%highlight(%-5level) %d{HH:mm:ss.SSS} [%loggingGroup] [%thread] %msg%n"
    }
}
```

*   `enabled`: Whether console output is enabled (defaults to `true` when specified as a block with `enabled` omitted).
*   `target`: Output stream (`System.out` or `System.err`).
*   `pattern`: Console layout pattern (default: `%highlight(%-5level) %d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %msg - %logger{30}.%M\(%line\)%n`).

### 3.3. Primary Rolling File Output (`file`)

By default, general log events (under `root`) are routed by `LoggingGroupDiscriminator` through the `SIFT` appender to `${logsDir}/${LOGGING_GROUP}.log`.

```apon
logging: {
    file: {
        enabled: true
        maxFileSize: 50MB
        maxHistory: 60
        totalSizeCap: 5GB
        pattern: "%-5level %d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %msg - %logger{30}.%M\(%line\)%n"
        fileNamePattern: "${aspectran.archivedLogsDir}/${LOGGING_GROUP}.%d{yyyy-MM-dd}.%i.log.gz"
    }
}
```

*   `enabled`: Whether file logging is enabled (default: `true`). Set to `false` in console-only container deployments.
*   `maxFileSize`: Maximum size per active log file before rolling (default: `10MB`).
*   `maxHistory`: Maximum number of archived rollovers/periods to retain (default: `30`).
*   `totalSizeCap`: Total disk size cap across all archived files (default: `1GB`).
*   `pattern`: File log layout pattern.
*   `fileNamePattern`: Archive rollover file naming pattern (using `.gz` or `.zip` enables automatic compression; supports `${LOGGING_GROUP}`).

### 3.4. Dedicated Log Channels (`scheduler`, `accesslog`)

Scheduler activity logs and HTTP access logs use dedicated `SiftingAppender` channels with `additivity: false` so they stay isolated from primary application logs.

```apon
logging: {
    scheduler: {
        enabled: true
        level: debug
        maxFileSize: 20MB
        maxHistory: 14
        additivity: false
    }
    accesslog: {
        enabled: true
        level: info
        loggers: [
            io.undertow.accesslog
            com.aspectran.netty.accesslog
            org.eclipse.jetty.server.RequestLog
        ]
        maxFileSize: 100MB
        maxHistory: 30
        totalSizeCap: 10GB
        additivity: false
    }
}
```

*   **`scheduler` Defaults**: Target logger `com.aspectran.core.scheduler.activity`, level `DEBUG`, pattern `%-5level %d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %msg%n`, `additivity: false`, output file `${logsDir}/${LOGGING_GROUP}-scheduler.log`.
*   **`accesslog` Defaults**: Target loggers `com.aspectran.netty.accesslog`, `io.undertow.accesslog`, `org.eclipse.jetty.server.RequestLog`, level `INFO`, pattern `%msg%n`, `additivity: false`, output file `${logsDir}/${LOGGING_GROUP}-access.log`.
*   Setting `enabled: false` skips creating the corresponding channel appender and logger bindings.

### 3.5. Logger Levels (`level`) and Group Overrides (`groups`)

```apon
logging: {
    level: {
        root: info
        com.aspectran: info
        org.quartz: info
        org.apache.ibatis: error
        com.example.demo: debug
    }
    groups: {
        jpetstore: {
            com.example.jpetstore.mapper: trace
        }
        petclinic: {
            org.hibernate.SQL: debug
        }
    }
}
```

*   Supported level strings: `TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR`, `OFF`, and `ALL` (mapped to `TRACE`).
*   To reset a logger back to parent inheritance, use `INHERIT`, `INHERITED`, `RESET`, or `NULL`.
*   Rules declared under `groups:` are evaluated via `LoggingGroupTurboFilter`. For example, `com.example.jpetstore.mapper` logs at `TRACE` only while handling requests belonging to the `jpetstore` group, without affecting `root` or other contexts.

### 3.6. Profile-Specific Logging Overrides (`profiles`)

To maintain a single `aspectran-config.apon` while adapting log levels, console output, or file retention across environments (`dev`, `prod`, `demo`, etc.), declare a `logging.profiles` block:

```apon
logging: {
    console: false
    level: {
        org.apache.ibatis: error
        com.example.myapp.mapper: error
    }
    profiles: {
        dev: {
            level: {
                com.aspectran: debug
                com.example.myapp: debug
            }
        }
        prod: {
            console: false
            file: {
                maxHistory: 90
            }
            level: {
                root: info
                com.aspectran: info
                com.example.myapp: info
            }
        }
        "(demo, !prod)": {
            console: true
            level: {
                com.aspectran: debug
            }
        }
    }
}
```

*   **Profile Expressions Supported**: Keys accept both simple profile names (`dev`, `prod`) and Aspectran profile expressions (`"dev, local"` for OR, `"(demo, !prod)"` for AND + NOT, `"!prod"` for NOT), evaluated against the active profiles resolved from `context.profiles` and JVM options (`-Daspectran.profiles.active=...`).
*   **Sequential Merge Semantics**: Starting from the base `logging:` settings, Aspectran evaluates each entry under `profiles:` in declaration order and overlays only the properties specified in matching blocks:
    *   `console`, `file`, `scheduler`, and `accesslog` update only the fields declared inside the matching profile block (`enabled`, `maxHistory`, `level`, `pattern`, etc.) while preserving unspecified base fields.
    *   `level` and `groups` retain existing entries and add or overwrite keys declared in the matching profile block.
*   **Switching Profiles at Startup**: For example, setting `context.profiles.default: [dev]` applies the `dev` logging settings by default during local runs, while passing `-Daspectran.profiles.active=prod` on startup switches immediately to the `prod` logging settings.

### 3.7. Configuration Precedence

1.  **JVM System Properties (`-D...`)**: `-Daspectran.logsDir`, `-Daspectran.archivedLogsDir`, `-Daspectran.logCharset`, and `-Daspectran.logging.console` always take highest precedence.
2.  **`logging:` in `aspectran-config.apon`**: Applied for any setting not overridden by JVM system properties.
3.  **Framework Built-in Defaults (`LoggingDefaults`)**: Supplies sensible defaults for any omitted option.

> 💡 **Separation from `debugMode`**\
> The context builder property `com.aspectran.core.context.builder.debugMode` exists solely to cross-validate XML rules against APON conversion syntax and does not control logging levels or console output. To enable console logging from launch scripts (`shell.sh --debug`, `daemon.sh --debug`), use `-Daspectran.logging.console=true`.

## 4. Logging Group Isolation & Asynchronous Propagation

### 4.1. Automatic Multi-Context Isolation (`ContextBasedLoggingGroupHandler`)
When deploying multiple web contexts (`root`, `jpetstore`, `petclinic`, `console`, etc.) on an Undertow server (`ServletRequestHandlerFactory`), `ContextBasedLoggingGroupHandler` is automatically attached to the handler chain based on each `TowServletContext`'s `loggingGroup`, `WebService` `context.name`, or `contextPath`.

As a result, multi-context deployments automatically route request and access logs into separate files—such as `logs/jpetstore.log`, `logs/petclinic.log`, and `logs/jpetstore-access.log`—without needing repetitive `PathBasedLoggingGroupHandlerWrapper` entries in `tow-server.xml`.

Add `PathBasedLoggingGroupHandlerWrapper` selectively only when specific sub-paths inside a context require a finer-grained group (for example, `/examples/rest/gs-rest-service/**` → `examples2`). When `PathBasedLoggingGroupHandler` sets a group first, `ContextBasedLoggingGroupHandler` preserves it without overwriting.

### 4.2. Programmatic Control (`LoggingGroupHelper`) & `%loggingGroup` Pattern
In business logic, WebSocket handlers, schedulers, or background workers, use the `AutoCloseable` scope helper to switch logging groups safely:

```java
try (LoggingGroupHelper.Scope scope = LoggingGroupHelper.scope("billing")) {
    logger.info("This message is written to billing.log.");
    processBilling();
} // Restores the previous thread logging group upon exiting the block.
```

To include the resolved group name directly in log output lines, use the `%loggingGroup` conversion word registered by `aspectran-logging`:

```
%-5level %d{yyyy-MM-dd HH:mm:ss.SSS} [%loggingGroup] [%thread] %msg%n
```

### 4.3. Context Building & Asynchronous Task Propagation
*   **Context Build Phase**: When `context.name` is specified, `HybridActivityContextBuilder` wraps rule parsing and bean scanning inside `LoggingGroupHelper.scope(contextName)`.
*   **Asynchronous Methods (`@Async` / `SimpleAsyncTaskExecutor`)**: `SimpleAsyncTaskExecutor` captures `LoggingGroupHelper.get()` at task submission time and restores it around worker execution so async logs stay in the caller's log group.

## 5. Logback XML Configuration & Built-in Include Resources

For legacy compatibility, custom Logback appenders (database, Syslog, custom filters, etc.), or unit test setups (`logback-test.xml`), XML-based configuration remains fully supported.

### 5.1. Reusing Built-in `aspectran-logging` XML Fragments
The `aspectran-logging` JAR bundles four `<included>` XML resources that can be composed in any `logback.xml`:

*   `com/aspectran/logging/logback/logback-file.xml`
*   `com/aspectran/logging/logback/logback-console.xml`
*   `com/aspectran/logging/logback/logback-scheduler.xml`
*   `com/aspectran/logging/logback/logback-accesslog.xml` (unifies Netty, Undertow, and Jetty access loggers)

These fragments use `${...:-default}` property placeholders, allowing you to override individual values with `<property>` declarations at the top of your XML file:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<configuration>

    <property name="LOGGING_ASPECTRAN_LEVEL" value="debug"/>
    <property name="LOGGING_FILE_MAX_SIZE" value="20MB"/>

    <include resource="com/aspectran/logging/logback/logback-file.xml"/>
    <include resource="com/aspectran/logging/logback/logback-scheduler.xml"/>
    <include resource="com/aspectran/logging/logback/logback-accesslog.xml"/>
    <include resource="com/aspectran/logging/logback/logback-console.xml"/>

    <logger name="com.aspectran.daemon.command.polling.DefaultFileCommander" level="trace"/>
    <logger name="com.example.myapp" level="debug"/>

</configuration>
```

#### Overridable XML Properties

| Property | Default | Description |
| :--- | :--- | :--- |
| `LOGGING_DEFAULT_GROUP` | `root` | Default group name for `LoggingGroupDiscriminator` |
| `LOGGING_ROOT_LEVEL` | `info` | Default level for the `root` logger |
| `LOGGING_ASPECTRAN_LEVEL` | `info` | Default level for the `com.aspectran` logger |
| `LOGGING_FILE_MAX_SIZE` | `10MB` | Fallback max file size for primary, scheduler, and access logs |
| `LOGGING_FILE_MAX_HISTORY` | `30` | Fallback archive retention count |
| `LOGGING_FILE_TOTAL_SIZE_CAP` | `1GB` | Fallback total archive size cap |
| `LOGGING_PATTERN` | Standard pattern | Layout pattern for `SIFT` file logs |
| `LOGGING_CONSOLE_PATTERN` | Highlighted pattern | Layout pattern for `CONSOLE` logs |
| `LOGGING_SCHEDULER_LEVEL` / `_MAX_SIZE` / `_MAX_HISTORY` / `_TOTAL_SIZE_CAP` / `_PATTERN` / `_ADDITIVITY` | `debug` / fallback / `false` | Per-channel overrides for the scheduler channel |
| `LOGGING_ACCESSLOG_LEVEL` / `_MAX_SIZE` / `_MAX_HISTORY` / `_TOTAL_SIZE_CAP` / `_PATTERN` / `_ADDITIVITY` | `info` / fallback / `false` | Per-channel overrides for the access log channel |
| `aspectran.logsDir` / `aspectran.archivedLogsDir` / `aspectran.logCharset` | `basePath/logs` / `${logsDir}/archived` / `UTF-8` | Directories and charset (synchronized with system properties or `aspectran-config.apon`) |

### 5.2. `logging.config` vs. Standard Logback Discovery (`logback.xml`, `logback-test.xml`)
*   **Using `logging.config` (Recommended XML Approach)**: Specifying the XML path via `logging.config` in `aspectran-config.apon` instead of `-Dlogback.configurationFile` keeps the boot buffer active until `system.properties`, `aspectran.logsDir`, active profiles, and `logging.*` properties are resolved, then loads the XML once cleanly.
    *   **`<aspectranProfile name="...">` Conditional Blocks**: Inside external XML files and any files loaded via `<include>`, wrap `<property>`, `<appender>`, `<logger>`, `<root>`, or `<include>` elements in `<aspectranProfile name="...">` to activate them conditionally. The `name` attribute supports full Aspectran profile expressions such as `"dev"`, `"prod"`, `"dev, local"`, `"(demo, dev)"`, or `"!prod"`.
    *   **Profile Context Properties**: When executing external XML, `ASPECTRAN_PROFILES_BASE`, `ASPECTRAN_PROFILES_DEFAULT`, and `ASPECTRAN_PROFILES_ACTIVE` are automatically registered for `${...}` property substitution.
*   **Standard Logback Discovery (`-Dlogback.configurationFile`, `logback-test.xml`, `logback.xml`)**: When detected on JVM startup, `AspectranLogbackConfigurator` yields to Logback's default Joran configuration, and `DefaultCoreService` subsequently applies profile-resolved `logging.level` and `logging.groups` overrides on top of the existing appenders.
*   **Unit Testing (`src/test/resources/logback-test.xml`)**: For JUnit tests that exercise `HybridActivityContextBuilder` or individual beans directly without starting `DefaultCoreService`, include only `<include resource="com/aspectran/logging/logback/logback-console.xml"/>` for console-only test output, or combine all four fragments for full integration behavior.

```xml
<!-- Using <aspectranProfile> inside external XML referenced by logging.config -->
<configuration>
    <aspectranProfile name="dev">
        <property name="LOGGING_ASPECTRAN_LEVEL" value="debug"/>
        <include resource="com/aspectran/logging/logback/logback-console.xml"/>
    </aspectranProfile>
    <aspectranProfile name="prod">
        <property name="LOGGING_ASPECTRAN_LEVEL" value="info"/>
    </aspectranProfile>
    <include resource="com/aspectran/logging/logback/logback-file.xml"/>
</configuration>
```

## 6. Runtime Dynamic Log Control & Operational Integration

You can inspect active logging state and update or reset logger and logging-group levels at runtime without restarting the application.

### 6.1. Built-in Shell Command (`log`)
Register `com.aspectran.shell.command.builtins.LogCommand` under `shell.commands` in `aspectran-config.apon` to use the `log` command in the interactive shell:

```text
# Inspect active engine mode (PROGRAMMATIC / EXTERNAL_XML), directories, appenders, and replayed boot events
aspectran> log status

# List loggers with explicit levels or initial baselines (use list-all, --list-all, or -la to include all inherited loggers)
aspectran> log list
aspectran> log -l com.example
aspectran> log list-all com.example
aspectran> log -la com.example
aspectran> log --list-all com.example

# Inspect a logger (Initial / Configured / Effective), update at runtime, switch to inherit, or reset to initial baseline
aspectran> log get com.example.myapp
aspectran> log set com.example.myapp trace
aspectran> log set com.example.myapp inherit
aspectran> log reset com.example.myapp

# Apply or clear targeted debug logging for a specific LOGGING_GROUP
aspectran> log group list
aspectran> log group set jpetstore com.example.jpetstore debug
aspectran> log group reset jpetstore
aspectran> log group reset
```

### 6.2. Built-in Daemon Command (`LogCommand`) & Java SPI (`LoggingContextManager`)
Register `com.aspectran.daemon.command.builtins.LogCommand` under `daemon.commands` to execute the same operations (`status`, `list`, `get`, `set`, `reset`, `group-list`, `group-set`, `group-reset`) in JSON or text format through the file commander (`.apon`) or remote management endpoints. Each logger entry in JSON output includes `initialLevel`, `configuredLevel`, and `effectiveLevel`.

Inside application code, obtain the active `LoggingContextManager` SPI implementation via `LoggingContextManagerSupport.find(...)` to query or mutate logger states programmatically. Calling `setLoggerLevel(loggerName, "INHERIT")` clears the explicit level so the logger inherits from its parent, whereas `resetLoggerLevel(loggerName)` restores the startup baseline (`initialLevel`) when present or reverts to inheritance otherwise.

### 6.3. Aspectow Console Integration (Framework Logging Manager)
In Aspectow-managed clusters, `LoggingControlService` in `aspectow-node` and the **Framework Logging (`/framework/logging`)** view in `aspectow-console` integrate directly with `LoggingContextManager`:

*   Inspect logging state from an active representative node per application group, and dynamically update levels, switch loggers to `INHERIT`, or `Reset` back to their initial baseline either across the entire node group (`group`) or on a single targeted node (`node`).
*   Compare `Initial`, `Configured`, and `Effective` levels side by side for each logger, with runtime deviations automatically highlighted by a **`Modified`** badge.
*   Use the **Group Overrides** panel to turn on fine-grained tracing for a specific `LOGGING_GROUP` (context or tenant) in production without impacting the global noise level across other contexts.
