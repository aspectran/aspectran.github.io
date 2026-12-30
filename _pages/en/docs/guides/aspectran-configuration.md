---
title: Aspectran Basic Configuration Guide
subheadline: Core Guides
---

When first learning Aspectran, the term "Basic Configuration" can feel somewhat abstract. Aspectran's configuration system is divided into **two distinct layers**:

1. **Bootstrap & Runtime Environment Configuration (`aspectran-config.apon` / `AspectranConfig`)** — *Covered in this guide*\
   The top-level entry configuration that defines **how the application starts up and which runtime environment it runs in**. Before loading XML/APON rule files, it configures system properties, the base directory and component scan scope of `ActivityContext`, profiles, auto-reloading, session policies, and runtime options for each execution mode (Web, Shell, Daemon, Embed, and Scheduler).
2. **Business & Processing Rules Configuration (`aspectran-rules.xml` etc. specified via `context.rules`)**\
   Defines the **Beans, Translets, AOP Aspects, and Schedules** to be registered inside `ActivityContext` once bootstrapping is complete.

In short, "Basic Configuration" refers to the **application bootstrap configuration** that sits apart from rule files (`aspectran-rules.xml`) containing business logic.

At application startup, you can construct and configure `com.aspectran.core.context.config.AspectranConfig` programmatically in Java code, though it is standard practice to provide an `aspectran-config.apon` file in APON (Aspectran Parameters Object Notation) format.

```java
// Example of configuring AspectranConfig programmatically in Java
AspectranConfig config = new AspectranConfig();
config.touchContextConfig()
    .setName("root")
    .addContextRule("classpath:config/aspectran-rules.xml")
    .addBasePackage("com.example.app")
    .touchAsyncConfig().setEnabled(true);
```

The `aspectran-config.apon` file is loaded into an `AspectranConfig` object and consists of the following 8 main sections:

*   `system`: Defines JVM system properties and encryption settings.
*   `logging`: Configures Zero-XML logging output (file, console, scheduler, and access logs), log directories, and logger/logging-group level overrides.
*   `context`: Configures `ActivityContext`, the core container of the application (rule files, bean scan paths, profiles, async execution, auto-reloading, etc.).
*   `scheduler`: Settings for the built-in Quartz job scheduler.
*   `embed`: Settings when running Aspectran embedded inside another Java application (`aspectran-embed`).
*   `shell`: Settings for the interactive CLI shell environment (`aspectran-shell`).
*   `daemon`: Settings for the background daemon process environment (`aspectran-daemon`).
*   `web`: Settings for the web application environment (`aspectran-web`).

## 1. System Settings (`system`)

You can add system-level properties. This is mainly used to define values that affect external libraries or JVM system properties.

> ⚠️ **Warning**\
> Although the demo application specifies an encryption key directly for convenience, **you should never store passwords in plaintext here in a production environment.** You must use secure methods such as external configuration files, environment variables, or a Vault.

```apon
system: {
    properties: {
        aspectran.encryption.password: "demo!"
        aspectran.encryption.algorithm: PBEWithMD5AndTripleDES
        jboss.threads.eqe.statistics: true
        jboss.threads.eqe.statistics.active-count: true
    }
}
```

- **`properties`**: The key-value pairs defined here are registered as system properties via `System.setProperty()`. This includes PBE encryption properties (`aspectran.encryption.password`, `aspectran.encryption.algorithm`, `aspectran.encryption.salt`), reserved path/logging properties (`aspectran.basePath`, `aspectran.workPath`, `aspectran.tempPath`, `aspectran.commandsPath`, `aspectran.logsDir`, `aspectran.archivedLogsDir`, `aspectran.logCharset`), as well as properties controlling third-party libraries.

#### Precedence of System Properties and Encryption Configuration Reloading

Aspectran follows these principles when setting system properties:

1.  **Respect Command-line Precedence**: If a property is already set via the `-D` option during Java execution, that value takes precedence over the one defined in `aspectran-config.apon`.
2.  **First-started Wins**: When multiple services (e.g., DaemonService, WebService) are started sequentially, the values set by the first-started service (typically the root service) are locked into the system environment. Subsequent services cannot overwrite these established values.
3.  **Intelligent Encryption Reloading**: When encryption-related properties like `aspectran.encryption.password` are first injected into the system, `PBEncryptionUtils.reload()` is automatically called. This ensures that the framework's encryption utility is immediately synchronized with the latest configuration.

> ⚠️ **Note**\
> It is recommended that all services within a single JVM process share the same encryption settings. If different settings are configured for different services, the system will operate based on the settings of the first service that was started.

## 2. Logging Settings (`logging`)

Declares Aspectran's built-in logging configuration (`LoggingConfig`). Without writing separate Logback XML files, you can concisely configure standard rolling file output (`SIFT`), console output (`CONSOLE`), scheduler logs (`SIFT-SCHEDULER`), web access logs (`SIFT-ACCESSLOG`), and per-logging-group level overrides. (For a detailed guide, refer to the [Aspectran Logging Configuration Guide](/en/docs/guides/aspectran-logging/).)

> 💡 **Placement Note**\
> The `logging:` block is generally placed immediately after `system:` to keep JVM-global and foundational settings grouped at the top. However, if a project requires a very long `logging:` configuration, placing it at the bottom of `aspectran-config.apon` is better for readability. (APON parsing is independent of top-level section order.)

```apon
logging: {
    console: false
    logsDir: /logs
    level: {
        com.example.app: debug
        org.apache.ibatis: error
    }
    groups: {
        jpetstore: {
            com.example.jpetstore: trace
        }
    }
    profiles: {
        dev: {
            level: {
                com.aspectran: debug
            }
        }
        prod: {
            console: false
            level: {
                com.aspectran: info
            }
        }
    }
}
```

- **`config`**: Optionally specifies the path to an external Logback XML configuration file (e.g., `/config/logging/logback.xml`, `classpath:...`, `file:...`). When specified, Aspectran loads that XML once (supporting `<aspectranProfile>`) after resolving system properties, `logsDir`, and active profiles, then applies additional overrides from `level` and `groups` below.
- **`logsDir`**: Specifies the directory path where active log files will be created (default: `basePath/logs`). If the `-Daspectran.logsDir` system property is specified, the system property takes precedence.
- **`archivedLogsDir`**: Specifies the directory path where rolled archive log files will be stored (defaults to `${logsDir}/archived` if omitted). Eager directory validation and creation are performed only when explicitly specified.
- **`charset`**: Specifies the character encoding for file and console log encoders (default: `UTF-8`, synchronized with the `aspectran.logCharset` system property).
- **`defaultGroup`**: Specifies the default group name to use when no explicit logging group is active (default: `root`).
- **`console`**: Configures whether the console appender (`CONSOLE`) is enabled. Supports both boolean shorthand (`console: true` / `console: false`) and a nested block `{ enabled: true, pattern: "...", target: "System.out" }`. Passing `-Daspectran.logging.console=true` on the JVM command line overrides this setting.
- **`file`**: Defines policy settings (`LoggingFileConfig`) for the primary application log (`SIFT`, `${logsDir}/${LOGGING_GROUP}.log`).
    - **`enabled`**: Whether file logging is enabled (default: `true`).
    - **`maxFileSize`**: Maximum size of a single log file before rolling (default: `10MB`).
    - **`maxHistory`**: Number of archived rollovers/periods to retain (default: `30`).
    - **`totalSizeCap`**: Total disk size cap across all archive files (default: `1GB`).
    - **`pattern`**: Log output layout pattern.
    - **`fileNamePattern`**: Custom archive rollover filename pattern.
- **`scheduler`**: Defines settings (`LoggingChannelConfig`) for the dedicated scheduler log channel (`SIFT-SCHEDULER`, `${logsDir}/${LOGGING_GROUP}-scheduler.log`). Default logger is `com.aspectran.core.scheduler.activity` (`DEBUG`) with `additivity` set to `false`, so scheduler logs go only to the dedicated file and not to the console. (Supports `enabled`, `level`, `loggers`, `maxFileSize`, `maxHistory`, `totalSizeCap`, `pattern`, and `additivity`.)
- **`accesslog`**: Defines settings (`LoggingChannelConfig`) for the dedicated server access log channel (`SIFT-ACCESSLOG`, `${logsDir}/${LOGGING_GROUP}-access.log`). Default loggers are `com.aspectran.netty.accesslog`, `io.undertow.accesslog`, and `org.eclipse.jetty.server.RequestLog` (`INFO`) with `additivity` set to `false`, so access logs go only to the dedicated file and not to the console.
- **`level`**: Maps logger/package names (or `"root"`) to log levels (`TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR`, `OFF`, or `INHERIT`/`NULL` to restore inheritance).
- **`groups`**: Declares initial logger level overrides (`LoggingGroupTurboFilter`) scoped per logging group (`LOGGING_GROUP`) in a group name → `{ loggerName: level }` structure.
- **`profiles`**: Declares per-profile `logging` override blocks merged conditionally according to the active profiles (`dev`, `prod`, etc.). Profile keys accept both simple profile names (`dev`, `prod`) and Aspectran profile expressions (`"dev, local"`, `"(demo, !prod)"`, `"!prod"`, etc.), with matching blocks merged onto the base `logging:` settings in declaration order.

## 3. Context Settings (`context`)

Defines the settings required to create the `ActivityContext`, which constitutes the core logic of the application. This section is like the heart of Aspectran, and most application settings are concentrated here.

```apon
context: {
    name: root
    base: /app
    rules: [
        /config/aspectran-rules.xml
    ]
    encoding: UTF-8
    resources: [
        /lib/ext
    ]
    scan: [
        app.root
    ]
    profiles: {
        default: [
            dev
        ]
    }
    async: {
        enabled: true
    }
    autoReload: {
        reloadMode: soft
        scanIntervalSeconds: 5
        enabled: false
    }
    singleton: true
}
```

- **`name`**: Specifies a unique name for the `ActivityContext`.
- **`base`**: Specifies the base directory path of the application. If not already set by the launcher or runtime environment, it is validated and canonicalized during `ActivityContext` initialization; if omitted, it falls back to the `aspectran.basePath` system property or a temporary directory.
- **`rules`**: Specifies the path to the core rule files written in XML or APON format. You can specify a single string or an array of multiple files, using the `classpath:` prefix to load from the classpath. These files define major rules such as **Bean, Translet, Aspect, and Schedule**.
- **`encoding`**: Specifies the default character encoding used by the context (e.g., `UTF-8`).
- **`resources`**: Adds directory paths for the application classloader (`SiblingClassLoader`) to locate libraries (JAR files) or resources. For example, `resources: [ /lib/ext ]` adds the `/lib/ext` directory under the application's base path to the classpath.
  > 💡 **Note**\
  > When running the application in an IDE (Integrated Development Environment), Aspectran automatically ignores this `resources` setting to prevent `ClassCastException` due to classloader conflicts. This avoids duplicate loading of classes from the IDE's classpath and classes contained in JAR files under `resources`.
- **`scan`**: Specifies the base packages for component scanning. Aspectran discovers classes annotated with `@Component`, `@Bean`, `@Aspect`, etc., in the specified packages and automatically registers them as beans.
- **`profiles`**: Sets up profiles as string arrays (`[ ... ]`) to distinguish the application's execution environment.
    - **`base`**: Specifies base profiles that are always active regardless of the environment.
    - **`active`**: Specifies the currently active profiles as an array. (Note: While JVM command-line options use comma-separated strings like `-Daspectran.profiles.active=prod,metrics`, APON files specify them as arrays.)
    - **`default`**: Specifies the default profiles to be activated when no `active` profiles are set.
- **`async`**: Configures `@Async` annotation support and the asynchronous task executor (`AsyncTaskExecutor`).
    - **`enabled`**: When set to `true`, enables the asynchronous task executor during context initialization (default: `false`).
- **`autoReload`**: Allows dynamic reloading of modified configuration files or classes without restarting the server during development.
    - **`reloadMode`**: Specifies the reload strategy: `soft` (default; reloads while reusing the existing `SiblingClassLoader`) or `hard` (creates a fresh `SiblingClassLoader` instance to fully reload classes as well).
    - **`scanIntervalSeconds`**: Specifies the interval in seconds for scanning files for changes (default: `10` seconds if omitted).
    - **`enabled`**: Enables or disables the auto-reload feature (`true` or `false`).
- **`singleton`**: Prevents the application from starting concurrently if an instance is already running in the same base directory. Setting it to `true` enforces a file lock to prevent duplicate execution.
- **`parameters`**: Allows defining Aspectran rules (`AspectranParameters`) inline in APON format directly inside `aspectran-config.apon` without a separate rule file (`rules`).

## 4. Scheduler Settings (`scheduler`)

Defines the settings required to manage scheduled tasks within the application.

```apon
scheduler: {
    startDelaySeconds: 3
    waitOnShutdown: true
    enabled: false
}
```

- **`startDelaySeconds`**: Specifies the time in seconds to wait before the scheduler starts executing the first job after it has started.
- **`waitOnShutdown`**: Sets whether to wait for currently executing scheduled jobs to complete when the application shuts down.
- **`enabled`**: Sets whether to enable the scheduler feature. Scheduling will only work if this is set to `true`.

## 5. Shell Application Settings (`shell`)

Defines the environment for running Aspectran as a standalone shell (Command-Line Interface) application.

- **`style`**: Defines color style presets (`primary`, `secondary`, `success`, `danger`, `warning`, `info`) for the shell prompt and console output messages.
- **`greetings`**: Defines the welcome message to be displayed when the shell starts.
- **`prompt`**: Defines the format of the shell command-line prompt.
- **`commands`**: Registers the full class paths of command classes to be used in the shell environment as an array. Only the commands registered here can be used in that shell.
- **`session`**: Defines the shell session management settings.
    - **`routeId`**: A unique route ID to be included as a suffix in the session ID. Used as a routing key for L7 load balancers' Sticky Sessions. If not configured (`null`), a clean session ID without suffix is issued. (e.g., if `routeId` is `rn0`, the `.rn0` suffix is appended to the session ID).
    - **`maxActiveSessions`**: Specifies the maximum number of sessions that can be active at the same time.
    - **`maxIdleSeconds`**: The maximum time in seconds that a regular session can remain inactive. The session may expire after this time.
    - **`maxIdleSecondsForNew`**: The maximum idle time in seconds for a new session. If no attributes are added within this time after session creation, it expires.
    - **`scavengingIntervalSeconds`**: Specifies the execution interval in seconds for the scavenger thread that cleans up expired sessions.
    - **`evictionIdleSeconds`**: After a regular session expires, it is **permanently deleted** from the store after this grace period.
    - **`evictionIdleSecondsForNew`**: After a new session expires, it is permanently deleted after this grace period.
    - **`saveOnCreate`**: Sets whether to persist a session immediately upon creation.
    - **`removeUnloadableSessions`**: Sets whether to automatically remove corrupted session data that cannot be restored (deserialized) from the store.
    - **`clusterEnabled`**: Sets whether distributed session clustering mode is enabled.
    - **`fileStore`**: Used to store session data in a file-based store.
        - **`storeDir`**: Specifies the directory path where session files will be stored.
        - **`gracePeriodSeconds`**: Specifies the grace period in seconds before scavenging old session files.
        - **`deleteUnrestorableFiles`**: Sets whether to delete session files that cannot be restored.
        - **`nonPersistentAttributes`**: Specifies an array of session attribute names to exclude from file persistence.
    - **`enabled`**: Sets whether the session management feature is enabled.
- **`historyFile`**: Specifies the file path to save the shell command history.
- **`verbose`**: Sets whether to enable verbose mode.
- **`acceptable`**: Defines include (`+`) and exclude (`-`) wildcard patterns for Translet request names in the shell, evaluated sequentially from top to bottom (e.g., `-: /**` to deny all requests or allow only specific patterns).

#### Shell Built-in Commands

These are the default commands provided by the Aspectran framework, and developers can also implement and add their own commands. To use the built-in commands below, you must explicitly add the full class path of the command to the `commands` array above.

| Command | Description |
| :--- | :--- |
| `aspect` | `com.aspectran.shell.command.builtins.AspectCommand`<br/>Views registered Aspect rules or changes their active/inactive state. |
| `job` | `com.aspectran.shell.command.builtins.JobCommand`<br/>Views scheduled Job rules or changes their active/inactive state. |
| `log` | `com.aspectran.shell.command.builtins.LogCommand`<br/>Inspects runtime logging engine status and dynamically updates or resets logger and per-group log levels. |
| `translet` | `com.aspectran.shell.command.builtins.TransletCommand`<br/>Views registered Translet rules or executes them directly. |
| `sysinfo` | `com.aspectran.shell.command.builtins.SysInfoCommand`<br/>Prints system information such as JVM system properties, classpath, and memory usage. |
| `encrypt` | `com.aspectran.shell.command.builtins.PBEncryptCommand`<br/>Encrypts a string using Password-Based Encryption (PBE). |
| `decrypt` | `com.aspectran.shell.command.builtins.PBDecryptCommand`<br/>Decrypts a string encrypted with PBE. |
| `restart` | `com.aspectran.shell.command.builtins.RestartCommand`<br/>Restarts the shell service to reload all settings. |
| `help` | `com.aspectran.shell.command.builtins.HelpCommand`<br/>Displays a list of commands or help for a specific command. |
| `history` | `com.aspectran.shell.command.builtins.HistoryCommand`<br/>Views or deletes the command input history. |
| `clear` | `com.aspectran.shell.command.builtins.ClearCommand`<br/>Clears the console screen. |
| `echo` | `com.aspectran.shell.command.builtins.EchoCommand`<br/>Prints the input message as is. |
| `verbose` | `com.aspectran.shell.command.builtins.VerboseCommand`<br/>Sets whether to print a detailed description of a Translet before its execution. |
| `evaluate` | `com.aspectran.shell.command.builtins.EvaluateCommand`<br/>Evaluates an AsEL (Aspectran Expression Language) expression. |
| `quit` | `com.aspectran.shell.command.builtins.QuitCommand`<br/>Exits the shell. |
| `jetty` | `com.aspectran.jetty.shell.command.JettyCommand`<br/>Controls the embedded Jetty server (start/stop/restart/status). |
| `netty` | `com.aspectran.netty.shell.command.NettyCommand`<br/>Controls the embedded Netty server (start/stop/restart/status). |
| `undertow` | `com.aspectran.undertow.shell.command.UndertowCommand`<br/>Controls the embedded Undertow server (start/stop/restart/status). |

## 6. Daemon Application Settings (`daemon`)

Defines the environment for running Aspectran as a background daemon process.

- **`executor`**: Defines thread pool settings for executing daemon tasks.
    - **`maxThreads`**: Specifies the maximum number of threads.
- **`polling`**: Defines the file-based command polling behavior of the daemon.
    - **`pollingInterval`**: Specifies the polling interval in milliseconds for checking new command files.
    - **`maxThreads`**: Specifies the maximum number of threads in the pool for executing polled commands.
    - **`requeuable`**: Sets whether a task can be re-queued on failure.
    - **`enabled`**: Enables or disables the file polling feature (`true` or `false`).
- **`commands`**: Registers the full class paths of command classes to be used in the daemon environment as an array. Only commands registered here can be used in that daemon.
- **`session`**: Defines daemon session management settings. This setting has the same sub-items as the `shell`'s `session` setting.
- **`acceptable`**: Defines include (`+`) and exclude (`-`) wildcard patterns for Translet request names in the daemon, evaluated sequentially from top to bottom.

#### Daemon Built-in Commands

These are the default commands provided by the Aspectran framework, and developers can also implement and add their own commands. To use the built-in commands below, you must explicitly add the full class path of the command to the `commands` array above.

| Command | Description |
| :--- | :--- |
| `component` | `com.aspectran.daemon.command.builtins.ComponentCommand`<br/>Views detailed information or controls the state of components like Aspect, Translet, and Job. |
| `log` | `com.aspectran.daemon.command.builtins.LogCommand`<br/>Inspects runtime logging status and controls logger/group log levels via local or remote commands. |
| `invokeAction` | `com.aspectran.daemon.command.builtins.InvokeActionCommand`<br/>Directly executes a method of a specified Bean. |
| `translet` | `com.aspectran.daemon.command.builtins.TransletCommand`<br/>Executes a registered Translet. |
| `pollingInterval` | `com.aspectran.daemon.command.builtins.PollingIntervalCommand`<br/>Dynamically changes the command polling interval for file-based commands. |
| `sysinfo` | `com.aspectran.daemon.command.builtins.SysInfoCommand`<br/>Prints JVM system information. |
| `restart` | `com.aspectran.daemon.command.builtins.RestartCommand`<br/>Restarts the daemon service. |
| `quit` | `com.aspectran.daemon.command.builtins.QuitCommand`<br/>Stops the daemon. |
| `jetty` | `com.aspectran.jetty.daemon.command.JettyCommand`<br/>Controls the embedded Jetty server. |
| `netty` | `com.aspectran.netty.daemon.command.NettyCommand`<br/>Controls the embedded Netty server. |
| `undertow` | `com.aspectran.undertow.daemon.command.UndertowCommand`<br/>Controls the embedded Undertow server. |

## 7. Web Application Settings (`web`)

Defines the environment for running Aspectran as a web application.

- **`uriDecoding`**: Specifies the character encoding to use for URI decoding.
- **`defaultServletName`**: Specifies the name of the default servlet to handle static resources, etc. If set to `none`, requests not handled by Aspectran will not be passed to the default servlet.
- **`trailingSlashRedirect`**: Sets whether to automatically redirect by adding a slash (`/`) to the end of a URI if it is missing.
- **`legacyHeadHandling`**: Sets whether to treat HEAD requests like GET requests for compatibility with legacy systems.
- **`proxyAddressForwarding`**: Sets whether to respect `X-Forwarded-*` headers (`X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Forwarded-Port`, `X-Forwarded-Path`) passed from a reverse proxy to extract the original client IP address, protocol, host, port, and path information.
  > ⚠️ **Security Warning (Header Spoofing / IP Spoofing Risk)**
  > 
  > Setting `proxyAddressForwarding: true` causes the application to trust incoming `X-Forwarded-*` headers.
  > 
  > If this option is enabled without being deployed behind a trusted reverse proxy or load balancer (such as Nginx, HAProxy, or AWS ALB), external malicious clients can spoof headers like `X-Forwarded-For` to bypass IP-based access control lists (ACLs), or spoof `X-Forwarded-Host`/`X-Forwarded-Proto` to launch Host header attacks, cache poisoning, or unintended redirects.
  > 
  > Therefore, **this option must only be enabled in environments where trusted proxy servers are configured to strip or overwrite incoming `X-Forwarded-*` headers from untrusted clients.**
- **`sse`**: Defines Server-Sent Events (SSE) runtime settings (`WebSseConfig`) managed per `WebService` context by `SseEmitterRegistry`:
    - **`enabled`**: Enables or disables automatic `SseEmitter` tracking and idle heartbeat delivery (default: `true`). When set to `false`, capacity checks and registry tracking are bypassed.
    - **`heartbeatInterval`**: Sets the idle threshold in milliseconds before sending a heartbeat frame to an active emitter (default: `15000`). Setting `0` or a negative value disables automatic heartbeats.
    - **`heartbeatComment`**: Sets the SSE comment text sent in heartbeat frames. Leaving it empty (default) produces `:\n\n`; setting `"ping"` produces `:ping\n\n`.
    - **`defaultTimeout`**: Sets the context-wide default emitter timeout in milliseconds when `SseEmitter.getTimeout()` is `null` (default: unset).
    - **`maxEmitters`**: Sets the maximum number of concurrent active emitters allowed per `WebService` context (`0` or negative for unlimited; default: `0`).
    - **`overflowPolicy`**: Sets the policy applied when `maxEmitters` is reached: `REJECT` (throws `IllegalStateException`, default) or `CLOSE_OLDEST` (completes and evicts the oldest emitter).
    - **`asyncHeartbeat`**: Sets whether heartbeat writes are dispatched asynchronously via virtual threads (default: `false`; defaults to `true` in Servlet runtimes where blocking `OutputStream` writes could stall the shared heartbeat scheduler).
- **`acceptable`**: Defines include (`+`) and exclude (`-`) wildcard patterns for Translet request URLs in the web environment, evaluated sequentially from top to bottom. `+: /**` allows all requests.

## 8. Embedded Application Settings (`embed`)

Defines the environment when running Aspectran embedded as a library inside an existing Java application (`aspectran-embed`).

- **`session`**: Defines session management settings for the embedded environment, sharing the same sub-items (`SessionManagerConfig`) as `shell` and `daemon`.
- **`acceptable`**: Defines Translet request name patterns to be allowed (`+`) or denied (`-`) in the embedded environment.

## 9. Full Configuration Example

The following is a complete example of an `aspectran-config.apon` file that includes all the sections described above.

```apon
{% raw %}system: {
    properties: {
        aspectran.encryption.password: demo!
        aspectran.encryption.algorithm: PBEWithMD5AndTripleDES
        jboss.threads.eqe.statistics: true
        jboss.threads.eqe.statistics.active-count: true
    }
}
logging: {
    console: false
    level: {
        app.root: debug
        org.apache.ibatis: error
    }
}
context: {
    name: root
    rules: /config/aspectran-rules.xml
    encoding: UTF-8
    resources: [
        /lib/ext
    ]
    scan: [
        app.root
    ]
    profiles: {
        default: [
            dev
        ]
    }
    async: {
        enabled: true
    }
    autoReload: {
        reloadMode: soft
        scanIntervalSeconds: 5
        enabled: false
    }
    singleton: true
}
scheduler: {
    startDelaySeconds: 3
    waitOnShutdown: true
    enabled: false
}
embed: {
    session: {
        enabled: true
    }
    acceptable: {
        +: /**
    }
}
shell: {
    style: {
         primary: GRAY
         secondary: green
         success: cyan
         danger: red
         warning: YELLOW
         info: BLUE
    }
    greetings: (
        |
        |{{WHITE  }}     ___                         __
        |{{CYAN   }}    /   |  ___  ____  ___  ___  / /____   ___  ____
        |{{GREEN  }}   / /| | / __|/ __ |/ _ |/ __|/ __/ __|/ __ |/ __ |
        |{{YELLOW }}  / ___ |(__  ) /_/ /  __/ /  / / / /  / /_/ / / / /
        |{{RED    }} /_/  |_|____/ .___/|___/|___/|__/_/   |__(_(_/ /_/
        |{{gray   }}=========== /_/ =============================================
        |{{MAGENTA}}:: Built with Aspectran :: {{RED}}#{class:com.aspectran.core.AboutMe^version}{{reset}}
        |
        |{{gray   }}To see a list of all built-in commands, type {{GREEN}}help{{reset}}.
        |{{gray   }}To get help for a specific command, type {{GREEN}}command_name -h{{reset}}.
        |{{gray   }}To list all available translets, type {{CYAN}}translet -l{{reset}}.
        |{{gray   }}To run a translet, type {{CYAN}}translet <translet_name>{{gray}} or just {{CYAN}}translet_name{{reset}}.
    )
    prompt: "{{green}}aspectran-demo>{{reset}} "
    commands: [
        com.aspectran.undertow.shell.command.UndertowCommand
        com.aspectran.shell.command.builtins.TransletCommand
        com.aspectran.shell.command.builtins.AspectCommand
        com.aspectran.shell.command.builtins.JobCommand
        com.aspectran.shell.command.builtins.LogCommand
        com.aspectran.shell.command.builtins.PBEncryptCommand
        com.aspectran.shell.command.builtins.PBDecryptCommand
        com.aspectran.shell.command.builtins.SysInfoCommand
        com.aspectran.shell.command.builtins.EchoCommand
        com.aspectran.shell.command.builtins.HistoryCommand
        com.aspectran.shell.command.builtins.ClearCommand
        com.aspectran.shell.command.builtins.VerboseCommand
        com.aspectran.shell.command.builtins.HelpCommand
        com.aspectran.shell.command.builtins.RestartCommand
        com.aspectran.shell.command.builtins.QuitCommand
    ]
    session: {
        routeId: shell
        maxActiveSessions: 1
        maxIdleSeconds: 1800
        scavengingIntervalSeconds: 600
        fileStore: {
            storeDir: /work/_sessions/shell
        }
        enabled: true
    }
    historyFile: /logs/history.log
    verbose: true
    acceptable: {
        -: /**
    }
}
daemon: {
    executor: {
        maxThreads: 5
    }
    polling: {
        pollingInterval: 5000
        requeuable: true
        enabled: true
    }
    commands: [
        com.aspectran.undertow.daemon.command.UndertowCommand
        com.aspectran.daemon.command.builtins.InvokeActionCommand
        com.aspectran.daemon.command.builtins.TransletCommand
        com.aspectran.daemon.command.builtins.ComponentCommand
        com.aspectran.daemon.command.builtins.LogCommand
        com.aspectran.daemon.command.builtins.SysInfoCommand
        com.aspectran.daemon.command.builtins.PollingIntervalCommand
        com.aspectran.daemon.command.builtins.RestartCommand
        com.aspectran.daemon.command.builtins.QuitCommand
    ]
    session: {
        routeId: daemon
        enabled: true
    }
    acceptable: {
        -: /**
    }
}
web: {
    uriDecoding: utf-8
    defaultServletName: none
    trailingSlashRedirect: true
    legacyHeadHandling: true
    proxyAddressForwarding: false
    sse: {
        enabled: true
        heartbeatInterval: 15000
        heartbeatComment: ""
        defaultTimeout: 60000
        maxEmitters: 1000
        overflowPolicy: REJECT
        asyncHeartbeat: false
    }
    acceptable: {
        +: /**
    }
}{% endraw %}
```
