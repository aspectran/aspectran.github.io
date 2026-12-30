---
title: "Deep Dive into the Aspectran Logging Mechanism"
subheadline: Mechanisms
---

Aspectran provides a sophisticated and robust logging architecture designed to maintain isolated log files for various application modules, REST API route prefixes, and background schedulers within a single server JVM process. This document provides an in-depth analysis of Aspectran's logging abstraction foundation, its Boot-Time Buffering and single-pass programmatic assembly engine, lightweight `ThreadLocal<String>`-based `LoggingGroupHelper` and `LoggingGroupDiscriminator`, `LoggingGroupTurboFilter`, and the dynamic logging group routing mechanism integrated across multiple server engines including Netty, Undertow, and Jetty. (For user-facing configuration and operational usage, refer to the [Aspectran Logging Configuration Guide](/en/docs/guides/aspectran-logging/).)

## 1. Standard Logging Technology: SLF4J and Logback

Aspectran adopts **SLF4J (Simple Logging Facade for Java)** as its logging abstraction layer and defaults to **Logback** as its primary implementation. This ensures application code remains completely decoupled from any specific logging library while funneling logs from diverse third-party libraries through a single unified logging pipeline.

### 1.1. Integrated Bridge Dependency Architecture (`aspectran-logging`)
The `aspectran-logging` module bundles Logback core libraries alongside essential SLF4J bridge adapters for legacy logging frameworks:

```xml
<dependencies>
    <dependency>
        <groupId>${project.groupId}</groupId>
        <artifactId>aspectran-core</artifactId>
        <version>${project.version}</version>
    </dependency>
    <dependency>
        <groupId>ch.qos.logback</groupId>
        <artifactId>logback-classic</artifactId>
        <version>${logback.version}</version>
    </dependency>
    <!-- Bridge libraries routing third-party logging into SLF4J -->
    <dependency>
        <groupId>org.slf4j</groupId>
        <artifactId>jcl-over-slf4j</artifactId>
        <version>${slf4j.version}</version>
        <scope>runtime</scope>
    </dependency>
    <dependency>
        <groupId>org.slf4j</groupId>
        <artifactId>jul-to-slf4j</artifactId>
        <version>${slf4j.version}</version>
        <scope>runtime</scope>
    </dependency>
    <dependency>
        <groupId>org.slf4j</groupId>
        <artifactId>log4j-over-slf4j</artifactId>
        <version>${slf4j.version}</version>
        <scope>runtime</scope>
    </dependency>
    <dependency>
        <groupId>org.apache.logging.log4j</groupId>
        <artifactId>log4j-to-slf4j</artifactId>
        <version>${log4j-to-slf4j.version}</version>
        <scope>runtime</scope>
    </dependency>
</dependencies>
```

Thanks to this configuration, log statements originating from third-party libraries using Spring, Apache Commons Logging, Java Util Logging (JUL), or Log4j 1/2 are consistently governed by Aspectran's centralized logging policies.

## 2. Core Discrimination Engine: `LoggingGroupDiscriminator`

The core innovation of Aspectran's logging system is the `com.aspectran.logging.LoggingGroupDiscriminator` class. Implementing Logback's `Discriminator` interface, this class dynamically determines which logical **Logging Group** a log event belongs to at the exact millisecond the event occurs.

### 2.1. Four-Tier Group Name Decision Precedence
When a log event arrives, `LoggingGroupDiscriminator` determines the logging group key using the following 4-tier hierarchy:

1.  **`LoggingGroupHelper.get()` (`ThreadLocal<String>`) - Highest Priority**:
    *   Immediately inspects the logging group name bound to the dedicated `ThreadLocal<String>` managed directly by `com.aspectran.utils.logging.LoggingGroupHelper`.
    *   Because this is a **Zero-Allocation** lookup path that avoids copying SLF4J MDC's internal `HashMap` (`Copy-on-Write`) on every request or async restoration, it prevents contention and allocation bottlenecks in high-throughput web and async pipelines.
2.  **External SLF4J MDC (`LOGGING_GROUP`) - Fallback Priority**:
    *   Only when the dedicated `ThreadLocal` is unset does it fall back to inspecting the `LOGGING_GROUP` key from the log event's MDC map (`event.getMDCPropertyMap().get(key)`). This preserves backward compatibility with third-party libraries and external XML-driven MDC integration.
3.  **`ActivityContext` Name**:
    *   If neither of the first two tiers yields a group name, it queries `ActivityContext.getName()` from the `CoreService` associated with the current thread via `CoreServiceHolder.acquire()`.
    *   This provides automatic context-level isolation with zero extra configuration when multiple independent Aspectran contexts run side-by-side in a single JVM process.
4.  **Configuration Default (`defaultValue`)**:
    *   If none of the above yields a group name, the fallback configured via `LoggingConfig.defaultGroup` or the Logback configuration (`root`) is used as the final group name.

The exact same 4-tier decision logic applies to Aspectran's Logback pattern converter (`com.aspectran.logging.logback.LoggingGroupConverter`, token `%loggingGroup` and fallback syntax `%loggingGroup{defaultGrp}`), allowing patterns to print the group name cleanly without `%X{LOGGING_GROUP}` overhead.

### 2.2. Lightweight Thread-Local Context Helper: `LoggingGroupHelper`
To manipulate logging groups in a nesting-safe and allocation-free manner from application or framework code, Aspectran provides `com.aspectran.utils.logging.LoggingGroupHelper`:

*   **Nesting-Safe `Scope` API (`AutoCloseable`)**: Entering a try-with-resources block saves the previous group value internally and restores that exact state on `close()`, ensuring nested subtasks temporarily switching groups never clobber the outer task's logging group.

```java
// Recommended approach: nesting-safe Scope via try-with-resources
try (LoggingGroupHelper.Scope scope = LoggingGroupHelper.scope("petclinic")) {
    // All logs emitted within this block are isolated into petclinic.log
    doBusinessLogic();
} // Automatically restores whichever logging group was active prior to this block

// Explicit set/clear approach (e.g., async completion callbacks)
try {
    LoggingGroupHelper.set("petclinic");
    doBusinessLogic();
} finally {
    LoggingGroupHelper.clear();
}
```

> 💡 **Performance Advantage Over MDC**: Older versions of `LoggingGroupHelper` called `MDC.put()`/`MDC.remove()` directly, incurring frequent `HashMap` copy overhead when restoring context across async tasks. Using a single `ThreadLocal<String>` reference swap eliminates extra heap allocations even when async servers like Undertow switch thread contexts multiple times per request.

### 2.3. Propagation Across Context Building and Async Tasks (`SimpleAsyncTaskExecutor`)
*   **Context Build Isolation (`HybridActivityContextBuilder.doBuild()`)**:
    *   Even during rule parsing and component scanning—before `ActivityContext` has finished initializing and been registered with `CoreServiceHolder`—wrapping execution with `LoggingGroupHelper.scope(contextName)` ensures early context startup logs go straight into that context's group log file.
*   **Async Methods & Tasks (`SimpleAsyncTaskExecutor`)**:
    *   `SimpleAsyncTaskExecutor.execute()` (used by `@Async` and background tasks) captures the caller thread's `LoggingGroupHelper.get()` on submission and wraps worker execution in `try (LoggingGroupHelper.Scope ignored = LoggingGroupHelper.scope(loggingGroup))`, consistently routing async logs into the caller's logging group file.

## 3. Boot-Time Buffering and Single-Pass Logback Configuration Engine

Aspectran includes a built-in **Boot-Time Buffering + Single-Pass Commit Engine** that configures Logback from `logging:` in `aspectran-config.apon` without requiring `logback.xml` or `-Dlogback.configurationFile`. This eliminates premature creation of empty log files under fallback paths during early SLF4J initialization and prevents log loss caused by multiple `reset()` cycles.

### 3.1. Decoupled SPI Design in `aspectran-core` (`com.aspectran.core.context.logging`)
To drive bootstrap configuration and runtime control without coupling `aspectran-core` to Logback at compile time, two `ServiceLoader`-based SPIs are defined:

*   **`LoggingConfigurator`**: Invoked via `LoggingConfiguratorSupport.configure(...)` inside `DefaultCoreService.configure()` once `system.properties`, `logsDir`, `EnvironmentProfiles`, and `LoggingConfig` are all finalized, assembling the logging backend in a single deterministic pass. `AbstractActivityContextBuilder` resolves `contextName` via `resolveContextName()`, creates `EnvironmentProfiles` once via `getOrCreateEnvironmentProfiles()`, and consumes that exact instance in `HybridActivityContextBuilder.doBuild()` via `consumeEnvironmentProfiles()`. In addition, direct calls to `setBaseProfiles`, `setDefaultProfiles`, and `setActiveProfiles` throw `IllegalStateException` when the builder is managed by a `CoreService` or configured via `configure(ContextConfig)` (allowed only in standalone builder mode), guaranteeing that logging setup and context building always share an identical profile state.
*   **`LoggingContextManager`**: Enables Shell/Daemon built-in commands (`LogCommand`) and Aspectow management modules (`LoggingControlService`, `LoggingActivity`) to inspect active loggers, change levels, manage per-group overrides, and query runtime status (`LoggingStatus`, `LoggerInfo`) without backend lock-in.

### 3.2. Execution Flow of `AspectranLogbackConfigurator` and `BootLogBufferAppender`
1.  **Early Binding Detection (`AspectranLogbackConfigurator`)**:
    *   Registered via `META-INF/services/ch.qos.logback.classic.spi.Configurator` with `@ConfiguratorRank(ConfiguratorRank.CUSTOM_NORMAL_PRIORITY)`.
    *   When invoked by `ContextInitializer.autoConfig`, it first checks (`hasStandardLogbackConfig`) whether a standard Logback XML source exists (`-Dlogback.configurationFile`, `-Dlogback.modelConfigurationFile`, or `logback-test.xml`/`logback.xml` on the classpath).
    *   If a standard XML configuration exists, it returns `ExecutionStatus.INVOKE_NEXT_IF_ANY` to yield to Logback's default `DefaultJoranConfigurator`.
    *   In Zero-XML environments without standard XML configs, it sets the `root` logger level to `Level.TRACE`, attaches only `BootLogBufferAppender`, and returns `ExecutionStatus.DO_NOT_INVOKE_NEXT_IF_ANY` so no file appenders are opened prematurely.
    *   If `-Daspectran.logging.console=true` is set, a temporary bootstrap console appender (`ASPECTRAN-BOOT-CONSOLE`, `ThresholdFilter=DEBUG`) is attached immediately so startup messages appear on stdout right away.
2.  **Bounded Ring-Buffer Capture & Safety Flush (`BootLogBufferAppender`)**:
    *   Calls `prepareForDeferredProcessing()` on each captured `ILoggingEvent` to freeze thread names, MDC snapshots, and formatted arguments, storing up to `10,000` events (`DEFAULT_MAX_CAPACITY`) alongside the active `LoggingGroupHelper.get()` group name at emission time.
    *   If a fatal error terminates the JVM before reaching `DefaultCoreService.configure()`, a registered `ShutdownHook` (`aspectran-boot-log-flush`) flushes un-replayed buffer events to `System.err` so diagnostic startup errors are never lost.
3.  **Single-Pass Commit & Replay (`LogbackLoggingConfigurator`)**:
    *   Before applying settings, `loggingConfig.resolve(profiles)` merges matching profile blocks from `logging.profiles` onto the base `LoggingConfig` in declaration order.
    *   **Zero-XML Mode (`PROGRAMMATIC`)**: Drains and stops `BootLogBufferAppender`, constructs `SIFT`, `CONSOLE`, `SIFT-SCHEDULER`, `SIFT-ACCESSLOG`, package levels, and `LoggingGroupTurboFilter` in a **single pass** via `LogbackAppenderFactory.configure(loggerContext, loggingConfig)`, and replays buffered events wrapped in their captured `LoggingGroupHelper.scope(group)`. (If `BOOT_CONSOLE` already echoed events, `CONSOLE` is temporarily detached during replay to prevent duplicate console lines.)
    *   **External XML Mode (`logging.config` → `EXTERNAL_XML`)**: Populates Joran context properties (`aspectran.logsDir`, `logging.*`, and `ASPECTRAN_PROFILES_BASE`/`_DEFAULT`/`_ACTIVE` via `applyXmlProperties`), executes **`AspectranJoranConfigurator`** **once**, applies `logging.level`/`logging.groups` overrides, and replays the boot buffer.
        *   `AspectranJoranConfigurator` registers `AspectranProfileAction` → `AspectranProfileModel` → `AspectranProfileModelHandler` as a Phase 1 (`ProcessingPhase.FIRST`, registered before `sealModelFilters`) handler with `SimpleRuleStore.addTransparentPathPart("aspectranProfile")`, and propagates `<aspectranProfile name="...">` support into `<include>`d XML files via `makeAnotherInstance()`.
    *   **Standard XML Coexistence Mode (`-Dlogback.configurationFile`, `logback-test.xml`, `logback.xml`)**: Preserves the existing XML-configured appenders untouched and merges profile-resolved `logging.level` and `logging.groups` from `aspectran-config.apon` on top.
    *   **Child/Derived Service Boundary Policy (`rootService == false`)**: Never resets JVM-global `LoggerContext` appenders; instead, safely merges profile-resolved non-conflicting package levels and `groups` rules via `mergeChildConfiguration()`.

## 4. Dynamic Log Sifting via Logback `SiftingAppender` and Built-in Resources

`LoggingGroupDiscriminator` achieves its full power when paired with Logback's `SiftingAppender`. The `SiftingAppender` creates separate subordinate appenders on-the-fly based on the key returned by the discriminator and routes log events accordingly.

### 4.1. Zero-XML Assembly (`LogbackAppenderFactory`) & Built-in XML Fragments
*   **Programmatic Assembly (`LogbackAppenderFactory`)**: Without any XML, assembles `SIFT` (application logs), `CONSOLE` (optional stdout/stderr), `SIFT-SCHEDULER` (scheduler channel, `additivity=false`), and `SIFT-ACCESSLOG` (unifying Netty `com.aspectran.netty.accesslog`, Undertow `io.undertow.accesslog`, and Jetty `org.eclipse.jetty.server.RequestLog` with `additivity=false`) using standard `LoggingDefaults` (`10MB`, `30`, `1GB`, `UTF-8`).
*   **Built-in Includable XML Resources (`aspectran-logging`)**: When XML configuration (`logback-test.xml` or `logging.config`) is desired, standard fragments—`com/aspectran/logging/logback/logback-file.xml`, `logback-scheduler.xml`, `logback-accesslog.xml`, and `logback-console.xml`—can be composed via `<include resource="..."/>` and customized using `${LOGGING_*}` property overrides.

### 4.2. Standard `logback-file.xml` Structure

```xml
<?xml version="1.0" encoding="UTF-8"?>
<included>

    <appender name="SIFT" class="ch.qos.logback.classic.sift.SiftingAppender">
        <!-- 1. Extract logging group key via LoggingGroupDiscriminator -->
        <discriminator class="com.aspectran.logging.LoggingGroupDiscriminator">
            <key>LOGGING_GROUP</key>
            <defaultValue>${LOGGING_DEFAULT_GROUP:-root}</defaultValue>
        </discriminator>
        <sift>
            <!-- 2. Dynamically create a RollingFileAppender based on the resolved group (${LOGGING_GROUP}) -->
            <appender name="FILE-${LOGGING_GROUP}" class="ch.qos.logback.core.rolling.RollingFileAppender">
                <!-- 3. Dynamic group-isolated log file path -->
                <file>${aspectran.logsDir:-${aspectran.basePath:-app}/logs}/${LOGGING_GROUP}.log</file>
                <rollingPolicy class="ch.qos.logback.core.rolling.SizeAndTimeBasedRollingPolicy">
                    <fileNamePattern>${aspectran.archivedLogsDir:-${aspectran.logsDir:-${aspectran.basePath:-app}/logs}/archived}/${LOGGING_GROUP}.%d{yyyy-MM-dd}.%i.log</fileNamePattern>
                    <maxFileSize>${LOGGING_FILE_MAX_SIZE:-10MB}</maxFileSize>
                    <maxHistory>${LOGGING_FILE_MAX_HISTORY:-30}</maxHistory>
                    <totalSizeCap>${LOGGING_FILE_TOTAL_SIZE_CAP:-1GB}</totalSizeCap>
                </rollingPolicy>
                <encoder class="ch.qos.logback.classic.encoder.PatternLayoutEncoder">
                    <charset>${aspectran.logCharset:-UTF-8}</charset>
                    <pattern>${LOGGING_PATTERN:-%-5level %d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %msg - %logger{30}.%M\(%line\)%n}</pattern>
                </encoder>
            </appender>
        </sift>
    </appender>

    <root level="${LOGGING_ROOT_LEVEL:-info}">
        <appender-ref ref="SIFT"/>
    </root>

    <logger name="com.aspectran" level="${LOGGING_ASPECTRAN_LEVEL:-info}"/>
    <logger name="org.quartz" level="info"/>
    <logger name="org.apache.ibatis" level="error"/>

</included>
```

When a new logging group (e.g., `petclinic`, `jpetstore`) is first encountered at runtime, separate rolling files (`logs/petclinic.log`, `logs/jpetstore.log`) are generated dynamically without requiring prior static XML declarations, each with independent rotation policies.

## 5. Flexible Path and Charset Resolution Strategy

Production deployments often require log files to be stored outside the application root directory (`basePath`) or mounted to high-speed NVMe storage volumes. Aspectran combines system properties, `logging:` settings in `aspectran-config.apon`, and nested fallback property expansion:

*   **System Properties & `LoggingConfig` Integration**:
    *   `aspectran.logsDir` (`logging.logsDir`): Directory where active log files are written (default: `basePath/logs`).
    *   `aspectran.archivedLogsDir` (`logging.archivedLogsDir`): Directory where rolled/compressed archived logs are stored. When omitted, `${logsDir}/archived` is registered as the default property, while eager `mkdirs()` on startup is only performed if explicitly specified so empty archive directories are not created prematurely.
    *   `aspectran.logCharset` (`logging.charset`): Character encoding charset for log output (default: `UTF-8`).
    *   `aspectran.logging.console` (`logging.console`): Flag enabling console output (takes effect immediately starting from boot buffering).
*   **Nested Fallback Expression**:
    `${aspectran.logsDir:-${aspectran.basePath:-app}/logs}`
    1.  If the system property `aspectran.logsDir` is explicitly defined, its absolute/relative path takes highest precedence.
    2.  If unset, it resolves to `${aspectran.basePath}/logs`.
    3.  If `aspectran.basePath` is also unset, it safely falls back to `app/logs`.

## 6. Per-Group Dynamic Log Level Control (`LoggingGroupTurboFilter`)

When multiple contexts or tenants coexist within a single JVM, raising a global logger level to `DEBUG` floods log files belonging to unrelated groups. Aspectran solves this with a Logback `TurboFilter` (`com.aspectran.logging.logback.LoggingGroupTurboFilter`) that scopes level overrides strictly to specific `LOGGING_GROUP` values.

*   **Lookup Structure**: Maintains a `ConcurrentMap<String, ConcurrentMap<String, Level>>` mapping group name → logger/package → `Level`, walking the logger hierarchy (exact logger name up through parent package prefixes) to find the most specific group override.
*   **Zero-Overhead Fast-Path**: When no group overrides are registered, `decide(...)` returns `FilterReply.NEUTRAL` immediately, incurring virtually zero overhead on the normal logging hot path.
*   **Startup & Runtime Control**: Initial rules can be declared under `logging.groups` in `aspectran-config.apon`, and live overrides can be added, modified, or cleared at runtime via `log group set` in Shell/Daemon or the Logging Manager UI in Aspectow Console.

## 7. Context- and Path-Based Logging Group Integration Across Server Engines

When hosting multiple contexts or microservice modules (`jpetstore`, `petclinic`, `todos`, etc.) inside a single server instance, Aspectran provides dedicated handlers that resolve the deployed context name or incoming HTTP URI path and physically isolate logs.

### 7.1. Undertow Environment: Context-Based Automatic Isolation (`ContextBasedLoggingGroupHandler`) and Async Safety
Undertow's `ServletRequestHandlerFactory` automatically resolves group names from each deployed `TowServletContext`'s `loggingGroup`, `WebService` context name (`contextName`), or `contextPath`, and installs **`ContextBasedLoggingGroupHandler`** into the request handler chain.

*   **Precedence & Cooperation with `PathBasedLoggingGroupHandlerWrapper`**:
    *   If `PathBasedLoggingGroupHandler` runs earlier and binds a group for a sub-path override (e.g., `/examples/rest/gs-rest-service/**` → `examples2`), the group is already present on the exchange attachment (`ExchangeLoggingGroupHelper`), so `ContextBasedLoggingGroupHandler` respects and preserves it without overwriting.
    *   All other requests are matched against deployed context paths (longest `contextPath` first, root `/` last) and bound to their corresponding context logging group (`jpetstore`, `petclinic`, `console`, `root`, etc.).
    *   Thus, standard multi-context servlet deployments enjoy automatic per-context log separation without maintaining repetitive `PathBasedLoggingGroupHandlerWrapper` rules in `tow-server.xml`.
*   **Async AccessLog Safety (`LoggingGroupCompletionListener`)**:
    *   Undertow emits HTTP access logs asynchronously inside its completion listener chain (`ExchangeCompletionListener`), where `nextListener.proceed()` is not guaranteed to finish emitting synchronously before returning.
    *   Accordingly, `LoggingGroupCompletionListener` restores the thread's logging group via `ExchangeLoggingGroupHelper.setFrom(exchange)` before invoking `nextListener.proceed()`, and does not prematurely call `clear()` afterward. Because `LoggingGroupHelper` now uses a zero-allocation `ThreadLocal<String>`, async access log leakage into the `root` group is prevented without performance penalties.

```xml
<!-- Optional: add only when sub-paths within a context require separate logging groups -->
<bean id="tow.server.handler.loggingGroupHandlerWrapper"
      class="com.aspectran.undertow.server.handler.logging.PathBasedLoggingGroupHandlerWrapper"
      scope="prototype">
    <properties profile="!prod">
        <item name="pathPatternsByGroupName" type="map">
            <entry name="examples2">
                +: /examples/rest/gs-rest-service/**
            </entry>
        </item>
    </properties>
</bean>
```

### 7.2. Netty Environment: `com.aspectran.netty.server.handler.logging.PathBasedLoggingGroupHandler`
Intercepts inbound HTTP requests in Netty's channel pipeline to bind logging groups:

*   **Configuration Example (`netty-server.xml` / `netty-config.apon`)**:

```xml
<bean id="netty.server.handler.loggingGroupHandler"
      class="com.aspectran.netty.server.handler.logging.PathBasedLoggingGroupHandler"
      scope="prototype">
    <properties>
        <item name="pathPatternsByGroupName" type="map">
            <entry name="petclinic">
                +: /petclinic/**
            </entry>
            <entry name="jpetstore">
                +: /jpetstore/**
            </entry>
            <entry name="api">
                +: /api/**
                -: /api/health-check
            </entry>
        </item>
    </properties>
</bean>
```

*   **How it Works**: Extending Netty's `ChannelInboundHandlerAdapter`, when an HTTP request arrives, the handler parses the URI path, matches it against declared patterns, extracts the target group name (e.g., `petclinic`), binds it to the channel attributes and `LoggingGroupHelper`, and passes execution down the pipeline. When channel processing concludes, the context is safely released.

### 7.3. Jetty Environment: `com.aspectran.jetty.server.handler.PathBasedLoggingGroupHandler`
Wraps the handler chain in embedded Jetty servlet environments:

*   **Class Structure**: Extends Jetty's `Handler.Wrapper`.
*   **How it Works**:
    1.  When a client request reaches Jetty, `handle(Request, Response, Callback)` intercepts it.
    2.  Compares the request path against wildcard patterns defined in `pathPatternsByGroupName`.
    3.  Sets the logging group into the thread-local context via `LoggingGroupHelper.set(loggingGroup)` and delegates to downstream servlet handlers.
    4.  When processing completes and the `Callback` fires, it clears the context via `LoggingGroupHelper.clear()`.

## 8. Logging Group Integration in Scheduler and Daemon Runtimes

Log isolation is supported equally for background scheduler tasks and daemon processes:

*   **Scheduled Tasks (`SchedulerService`)**:
    *   When [`ActivityLauncherJob`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/scheduler/activity/ActivityLauncherJob.java) is triggered by Quartz, it queries `SchedulerService.getLoggingGroup()` and injects it via `LoggingGroupHelper.set()`.
    *   This ensures scheduled batch logs never contaminate web request logs and are cleanly segregated into dedicated files (e.g., `root-scheduler.log`).
*   **Daemon Processes (`DaemonService`)**:
    *   The unique logging group configured for the daemon isolates overall process lifecycle logs and individual command executions.

## 9. Conclusion and Architectural Significance

Aspectran's logging architecture transcends simple SLF4J/Logback usage to deliver a next-generation enterprise logging system combining **Zero-XML declarative bootstrapping, context-based automatic log isolation, and zero-downtime runtime per-group control**.

*   **Boot-Time Buffering & `LogbackAppenderFactory`**: Assembles the entire logging pipeline in a single pass purely from `aspectran-config.apon` without XML boilerplate, while coexisting smoothly with standard Logback XML files.
*   **Lightweight `ThreadLocal<String>` & Context-Based Automatic Separation**: Zero-allocation thread binding combined with Undertow's `ContextBasedLoggingGroupHandler` eliminates repetitive path rules and prevents async logging leakage simultaneously.
*   **`LoggingGroupTurboFilter` & `LoggingContextManager` SPI**: Guarantees consistent log segregation across **Netty, Jetty, and Undertow**, while empowering operators to enable targeted precision debugging for any running service or logging group on the fly.
