---
title: Introduction to Aspectran Daemon
subheadline: Core Guides
---

## 1. What is Aspectran Daemon?

Aspectran Daemon is a robust **service container and runtime platform** designed to run and reliably manage Aspectran framework-based applications as standalone background processes (daemons or OS system services). Far beyond a simple utility for executing Java background scripts, it is a fully integrated service runtime that interfaces deeply with operating system service managers and provides a headless file-based control interface for injecting real-time commands.

Aspectran Daemon is optimized for operating mission-critical, long-running backend systems—such as large-scale data batch processing, periodic scheduler workflows, system monitoring agents, and background queue workers—24/7 without requiring active web interfaces or interactive CLI shell sessions.

## 2. Core Architectural Philosophy & Features

### Unified Activity Architecture
Following Aspectran's core architectural principle, the daemon environment shares the exact same transaction, AOP, and action execution pipeline via `DaemonActivity` as web environments (`ServletWebActivity`, `TowActivity`, `NettyActivity`) and the shell environment (`ShellActivity`).
* Commands injected via files or background schedulers are executed inside a `DaemonActivity` instance, allowing existing business logic (Translets and Beans) to be reused in daemon environments without modifying a single line of code.

### Headless File-Based Remote Control (File Commander)
Without exposing administrative HTTP ports or requiring SSH terminal sessions, operators can safely instruct and control the active daemon simply by placing APON-formatted command files into a designated directory (default `<basePath>/cmd/incoming`).
* **Isolated Directory Transitions**: Moves command files from `incoming/` to `queued/` upon ingestion, preventing duplicate execution and silent job loss.
* **Asynchronous Execution & Automatic Rollback**: Immediately returns commands back to `incoming/` if worker thread pools are saturated.
* **Post-Mortem Error Reporting**: Automatically writes diagnostic report files containing detailed exception stack traces to `failed/` upon failure.

### Comprehensive OS Service Integration
Integrates with Apache Commons Daemon to provide native service management across diverse enterprise operating environments:
* **Standard Java Process (`DefaultDaemon`)**: Universal script-based execution (`daemon.sh`, `daemon.bat`) across all platforms.
* **Unix/Linux System Daemon (`JsvcDaemon`)**: Binds privileged ports as `root`, drops privileges to a standard user account, and integrates cleanly with `systemd`.
* **Windows System Service (`ProcrunDaemon`)**: Runs natively as a registered Windows Service manageable via Windows Services (`services.msc`).

### Seamless Scheduler and Web Server Integration
Executes Quartz-based periodic background jobs while simultaneously controlling embedded Netty, Undertow, or Jetty web servers on demand for administrative endpoints or auxiliary REST APIs.

## 3. Architecture and Internal Execution Model

Aspectran Daemon comprises the top-level service coordinator (`DaemonService`), the file polling and ingestion engine (`FileCommander`), the thread-pool-based `AsyncCommandExecutor`, and the execution context (`DaemonActivity`).

```
+-------------------------------------------------------------+
|                      OS / File System                       |
|           /app/cmd/incoming  -->  .apon command files       |
+-------------------------------------------------------------+
                              |
                              v (Polling & Move to queued/)
+-------------------------------------------------------------+
|                     DefaultFileCommander                    |
|          incoming/  -->  queued/  -->  completed/ failed/   |
+-------------------------------------------------------------+
                              |
                              v
+-------------------------------------------------------------+
|                     AsyncCommandExecutor                    |
|               ThreadPoolExecutor & CommandRegistry          |
+-------------------------------------------------------------+
         |                                           |
         v (Built-in Commands)                       v (Translet / Action Commands)
+----------------------------+            +-------------------------+
|  Built-in Command Handlers |            |      DaemonActivity     |
|  sysinfo, component        |            |  - DaemonRequestAdapter |
|  pollingInterval, etc.     |            |  - DaemonResponseAdapter|
+----------------------------+            |  - DaemonSessionAdapter |
                                          +-------------------------+
                                                     |
                                                     v
                                          +-------------------------+
                                          |   ActivityContext Core  |
                                          |   Bean, AOP, Scheduler  |
                                          +-------------------------+
```

### Key Components
* **`DaemonService` (`DefaultDaemonService`)**: Manages the complete lifecycle of the daemon (initialize, start, pause, restart, destroy), internal thread pools, and background resources.
* **`FileCommander` (`DefaultFileCommander`)**: Periodically monitors the `incoming/` subdirectory inside the commands directory (default `<basePath>/cmd`, overridable via the `aspectran.commandsPath` system property), detects new command files, and moves them to `queued/` for execution.
* **`AsyncCommandExecutor`**: Dispatches ingested commands asynchronously to background worker threads.
* **`DaemonActivity`**: The execution context for a single command invocation (Translet or Action).
  * `DaemonRequestAdapter`: Converts APON arguments and parameters into Translet request attributes.
  * `DaemonResponseAdapter`: Writes Translet execution output (e.g., `text/plain`) to a provided `Writer` (such as `OutputStringWriter`), which `TransletCommand` captures into the `result` field of the completed command file.
  * `DaemonSessionAdapter`: Manages execution session state for daemon activities.

## 4. Execution Modes & Launcher Classes

Aspectran Daemon provides four runtime modes tailored for different deployment environments.

| Launcher Class | Execution Mode | Target Environment | Key Features |
| :--- | :--- | :--- | :--- |
| **`DefaultDaemon`** | Standalone Java Process (`daemon.sh`, `daemon.bat`) | Any OS, Local Development & Testing | Easiest mode to run and debug using standard `main()` methods |
| **`JsvcDaemon`** | Apache Commons Daemon `Jsvc` (`jsvc-daemon.sh`) | Linux, Unix | Starts as `root`, drops privileges to a standard user, integrates with systemd |
| **`ProcrunDaemon`** | Apache Commons Daemon `Procrun` (`prunsrv`) | Windows Server | Native Windows Service registered in `services.msc` |
| **`SimpleDaemon`** | Lightweight Embedded Launcher | Unit Tests, Embedded Java Hosts | Starts only the core daemon container and scheduler without web/shell engines |

## 5. Built-in Commands Reference

Standard built-in commands available for injection via File Commander:

| Command | Description | Key Parameters & Attributes |
| :--- | :--- | :--- |
| `invokeAction` | Directly invokes a specific bean method (Action). | `bean`: Bean ID (or `class:className`), `method`: Method name, `arguments`: Method arguments, `properties`: Bean properties |
| `translet` | Executes a registered Translet workflow (including template rendering). | `translet`: Translet name (supports method prefixes), `parameters`: Request parameters, `attributes`: Request attributes |
| `component` | Inspects and controls registered Aspects, Translets, Jobs, and Schedules. | `type`: `aspect`/`translet`/`job`/`schedule`, `mode`: `list`/`list-all`/`detail`/`detail-all`/`enable`/`disable`, `targets`: Target names |
| `sysinfo` | Queries JVM memory, classpath, system properties, and GC information and writes it to `result`. | `arguments`: `props`, `cp`, `mem`, `gc` |
| `pollingInterval` | Dynamically updates the File Commander polling interval (ms). | `arguments`: New interval in milliseconds (`long`, minimum `1000` ms) |
| `netty` / `undertow` / `jetty` | Controls embedded web servers (start, stop, restart, status). | `mode`: `start`/`stop`/`restart`/`status`, `server`: Server bean ID (e.g., `netty.server`) |
| `restart` | Hot-reloads all resources and restarts the Aspectran context (runs exclusively as an `isolated` command). | `requeuable`: `false` (to prevent re-execution) or `true` |
| `quit` | Gracefully shuts down the daemon process (runs exclusively as an `isolated` command). | `requeuable`: `false` (prevents restart loops) |

## 6. Headless File-Based Remote Control (File Commander)

File Commander utilizes a physically segregated directory structure to manage command lifecycles under strict transactional guarantees.

### 1) Directory Structure and Responsibilities
* **`incoming/` (Incoming Queue)**: The gateway where external systems or administrators drop `.apon` command files.
* **`queued/` (Processing)**: Indicates that the command has been ingested and is currently executing in a worker thread.
* **`completed/` (Success History)**: Successfully finished command files are archived here with a timestamp prefix (`yyyyMMdd'T'HHmmssSSS_`), and execution output is stored in the `result` field.
* **`failed/` (Failure Reports)**: Failed commands are archived here with a timestamp prefix (malformed files keep their original filename), alongside detailed stack traces in `error` and original content in `source`.

### 2) Core Reliability Guarantees
* **Isolated Directory Transitions**: Files are transitioned via `Files.move()` from `incoming/` to `queued/` for processing and then to `completed/` or `failed/`, physically isolating command states to prevent duplicate execution.
* **Thread Pool Saturation Rollback**: If worker threads are exhausted or another isolated command is running, the file is immediately rolled back from `queued/` to `incoming/` (`StandardCopyOption.REPLACE_EXISTING`) to prevent silent job loss.
* **Isolated Commands**: System-critical commands such as `restart` or `quit` (`Command.isIsolated() == true`) are guaranteed isolated execution after active commands complete.
* **Crash Recovery (Requeue)**: At daemon startup, `DefaultFileCommander` cleans up leftover `.apon` files in `incoming/`, and moves uncompleted `.apon` files in `queued/` back to `incoming/` only when both `polling.requeuable: true` and the command file's `requeuable` flag (default `true`) are enabled.

## 7. Configuration Guide (`aspectran-config.apon`)

Configure the `daemon` section in `aspectran-config.apon` to define runtime behavior:

```apon
daemon: {
    # Worker thread pool for asynchronous command execution
    executor: {
        maxThreads: 5
    }

    # File Commander polling configuration
    # The default commands directory is <basePath>/cmd; override via -Daspectran.commandsPath=...
    polling: {
        pollingInterval: 5000       # Polling interval in milliseconds
        maxThreads: 1               # Internal File Commander worker threads (optional)
        requeuable: true            # Automatic recovery of pending jobs on startup
        enabled: true               # Enable File Commander
    }

    # Registered command handlers
    commands: [
        com.aspectran.netty.daemon.command.NettyCommand
        com.aspectran.undertow.daemon.command.UndertowCommand
        com.aspectran.jetty.daemon.command.JettyCommand
        com.aspectran.daemon.command.builtins.InvokeActionCommand
        com.aspectran.daemon.command.builtins.TransletCommand
        com.aspectran.daemon.command.builtins.ComponentCommand
        com.aspectran.daemon.command.builtins.SysInfoCommand
        com.aspectran.daemon.command.builtins.PollingIntervalCommand
        com.aspectran.daemon.command.builtins.RestartCommand
        com.aspectran.daemon.command.builtins.QuitCommand
    ]

    # Daemon session management
    session: {
        enabled: true
    }

    # Translet exposure filter
    acceptable: {
        -: /**
        +: /batch/**
        +: hello
    }
}
```

## 8. Practical Command Samples (APON)

Example APON command files ready to be placed into `cmd/incoming`:

### 1) Query System Statistics (`11-sysinfo.apon`)
```apon
command: sysinfo 
arguments: {
    item: {
        value: mem
    }
    item: {
        value: props
    }
}
```

### 2) Execute Translet with Parameters (`31-hello-translet.apon`)
```apon
command: translet
translet: hello
parameters: {
    item: {
        name: user
        value: Aspectran
    }
}
```

### 3) Start Embedded Netty Server (`20-netty-start.apon`)
```apon
command: netty
parameters: {
    item: {
        name: mode
        value: start
    }
    item: {
        name: server
        value: netty.server
    }
}
```

### 4) Graceful Daemon Shutdown (`99-quit.apon`)
```apon
command: quit
# Set requeuable to false to prevent infinite restart loops upon requeue recovery
requeuable: false
```

## 9. Implementing Custom Commands

Create custom control commands for domain-specific operations (e.g., emergency cache eviction, on-demand batch triggers):

```java
package com.aspectran.demo.daemon;

import com.aspectran.core.activity.request.ParameterMap;
import com.aspectran.daemon.command.AbstractCommand;
import com.aspectran.daemon.command.CommandParameters;
import com.aspectran.daemon.command.CommandRegistry;
import com.aspectran.daemon.command.CommandResult;

public class CacheEvictCommand extends AbstractCommand {

    private static final String NAMESPACE = "custom";
    private static final String COMMAND_NAME = "cacheEvict";

    private final Descriptor descriptor = new CommandDescriptor();

    public CacheEvictCommand(CommandRegistry registry) {
        super(registry);
    }

    @Override
    public CommandResult execute(CommandParameters parameters) {
        try {
            ParameterMap params = getParameterMap(parameters);
            String cacheName = (params != null ? params.getParameter("cacheName") : null);
            if (cacheName == null) {
                cacheName = "all";
            }

            // Look up cache manager bean from Application Context
            CacheService cacheService = getDaemonService().getActivityContext()
                    .getBeanRegistry().getBean(CacheService.class, "cacheService");
            cacheService.evict(cacheName);

            return success("Cache '" + cacheName + "' successfully evicted.");
        } catch (Exception e) {
            return failed("Failed to evict cache: " + e.getMessage(), e);
        }
    }

    @Override
    public Descriptor getDescriptor() {
        return descriptor;
    }

    private static class CommandDescriptor implements Descriptor {

        @Override
        public String getNamespace() {
            return NAMESPACE;
        }

        @Override
        public String getName() {
            return COMMAND_NAME;
        }

        @Override
        public String getDescription() {
            return "Evicts specified application cache";
        }

    }

}
```

Register the custom command in `aspectran-config.apon` under `daemon.commands`.

## 10. Running in Development Environment (IDE)

Create a test runner class (`DemoDaemon.java`) under `src/test/java` to launch and debug the daemon and scheduler directly in an IDE:

```java
package com.aspectran.demo;

import com.aspectran.core.context.env.EnvironmentProfiles;
import com.aspectran.daemon.DefaultDaemon;
import com.aspectran.utils.ResourceUtils;

import java.io.File;
import java.io.IOException;

import static com.aspectran.core.context.config.AspectranConfig.BASE_PATH_PROPERTY;

public class DemoDaemon {

    public static void main(String[] args) {
        System.setProperty(EnvironmentProfiles.ACTIVE_PROFILES_PROPERTY, "daemon");

        try {
            File baseDir = new File(ResourceUtils.getResourceAsFile(""), "../../app");
            System.setProperty(BASE_PATH_PROPERTY, baseDir.getCanonicalPath()); // for logback

            // Bootstrap DefaultDaemon
            DefaultDaemon.main(new String[] {
                baseDir.getCanonicalPath(),
                "config/aspectran-config.apon"
            });
        } catch (IOException e) {
            e.printStackTrace(System.err);
        }
    }

}
```

## 11. Production Deployment & Service Registration

### 1) Universal Shell Scripts (`daemon.sh` / `daemon.bat`)
Manage background Java processes in Linux/macOS environments. Options such as `--debug` must be passed before the command (`start`, `stop`, `restart`, `status`, `version`, etc.):

```bash
$ cd app/bin
$ ./daemon.sh start          # Start daemon in background
$ ./daemon.sh status         # Check process status
$ ./daemon.sh --debug start  # Start with detailed debug logging
$ ./daemon.sh restart        # Restart daemon
$ ./daemon.sh stop           # Gracefully stop daemon
```

### 2) Unix/Linux System Service via `jsvc` (`jsvc-daemon.sh`)
Using Apache Commons Daemon `jsvc`, bind privileged ports (80/443) as `root`, then drop privileges to a non-privileged user (e.g., `aspectran`):

```bash
$ cd app/bin
$ ./jsvc-daemon.sh start
$ ./jsvc-daemon.sh stop
```

Sample systemd service unit (`aspectran.service`):
```ini
[Unit]
Description=Aspectran Daemon Service
After=network.target

[Service]
Type=forking
ExecStart=/opt/aspectran/app/bin/jsvc-daemon.sh start
ExecStop=/opt/aspectran/app/bin/jsvc-daemon.sh stop
User=aspectran
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

### 3) Windows `Procrun` Service Registration
Register as a native Windows service using the batch scripts and `procrun.options` configuration in `app/bin/procrun/`:
* `install.bat`: Registers the Windows Service under the `SERVICE_NAME` configured in `procrun.options` (defaults to `AspectranService` if unspecified; `prunsrv //IS//...`)
* `uninstall.bat`: Unregisters the Windows Service (`prunsrv //DS//...`)

## 12. Practical Application Scenarios

### 1) Enterprise Batch Scheduler & Data Pipeline
Reliably schedules and executes Quartz-based batch processing routines, transforming large datasets and generating reports periodically.

### 2) Headless Microservices & Background Workers
Processes message queues and database polling workflows in the background without exposing external web ports, providing file-based emergency restart and diagnostics.

### 3) IoT & Edge Gateway System Daemons
Runs as a lightweight Java service on embedded Linux devices, aggregating local telemetry sensor data and dispatching it to central cloud gateways.

## 13. Related Documentation

* [Aspectran Daemon: Remote Command Injection and Control via File Commander](https://aspectran.com/en/docs/guides/aspectran-daemon-file-commander/)
* [Aspectran Scheduler: Task Automation with Translets](https://aspectran.com/en/docs/guides/aspectran-scheduler/)
* [Aspectran User Guide](https://aspectran.com/en/docs/guides/aspectran-user-guide/)
* [Introduction to APON (Aspectran Parameters Object Notation)](https://aspectran.com/en/docs/guides/introduce-apon/)
* [Introduction to Aspectran Shell](https://aspectran.com/en/docs/guides/aspectran-shell-introduction/)
