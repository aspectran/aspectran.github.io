---
title: "Aspectran Daemon: Remote Command Injection and Control via File Commander"
subheadline: Core Guides
---

**File Commander** is a **file-based remote interface** that allows you to inject commands into the Aspectran Daemon and control the system via the filesystem, without exposing separate management APIs or requiring direct SSH interaction. This guide explains the internal operation of File Commander and how to use it to safely manage running servers.

## 1. Design Philosophy and Background

### Why Remote Command Injection?
Controlling a running application server (e.g., Aspectow) traditionally involves building a dedicated management API (like REST) or connecting via SSH to execute shell commands. However, these methods have limitations:
*   **Security Risks**: Exposing management ports externally or managing SSH access permissions can create vulnerabilities.
*   **Integration Complexity**: Implementing complex protocols is often required for external monitoring systems or automation scripts to change specific internal states of the server.

### File Commander's Approach
File Commander starts from the simple concept that **"one file is one command."** By simply creating a file in a designated format within a specific directory, the daemon detects it and executes the internal logic. This reduces coupling between systems and provides a secure control channel using only the filesystem's permission system.

## 2. Internal Operation and Directory Structure

File Commander uses a physically separated directory structure to manage the lifecycle of a command. All state transitions are performed via **file moves across isolated directories (`Files.move()`)**, which fundamentally prevents task loss or duplicate execution.

### Detailed Directory Roles
1.  **`incoming/` (Input Queue)**
    *   The gateway for external injection. The default commands directory is `<basePath>/cmd` (overridable via the `aspectran.commandsPath` system property), and processing begins when a user creates a `.apon` command file inside `incoming/`.
    *   The poller monitors this directory at set intervals and ensures sequential processing by sorting files by name.
2.  **`queued/` (Processing)**
    *   Indicates that the daemon has accepted the command and it is currently executing.
    *   The presence of a file in this directory is a critical status indicator meaning "task in progress or abnormally interrupted."
3.  **`completed/` (Success History)**
    *   Stores the results of all successfully executed commands.
    *   A timestamp prefix in the format `yyyyMMdd'T'HHmmssSSS_` is prepended to the filename for accurate tracking of execution time.
4.  **`failed/` (Failure Reports)**
    *   Stores commands that failed to execute or had syntax errors (execution failures receive the `yyyyMMdd'T'HHmmssSSS_` timestamp prefix, while malformed APON files retain their original filenames).
    *   Rather than just keeping the file, an integrated report combining `result` (failure summary), `error` (stack trace), and `source` (original content) is recorded to aid in post-mortem analysis.

## 3. Core Mechanics: Stability and Reliability

### Step-by-Step Transaction Guarantee
File Commander does not just read files; it goes through the following transaction steps:

1.  **Detection and Isolated Staging**: When moving a file from `incoming/` to `queued/`, it uses Java NIO's `Files.move()` to immediately isolate the target file from the input queue under a unique path, preventing duplicate execution.
2.  **Asynchronous Execution and Immediate Rollback**: Commands are executed asynchronously by `CommandExecutor` (for example, the `AsyncCommandExecutor` thread pool). If execution is rejected because the thread pool is saturated or another isolated command is running, File Commander immediately moves the file back from `queued/` to `incoming/` (`StandardCopyOption.REPLACE_EXISTING`). This rollback mechanism prevents the 'silent loss' problem where commands disappear without being executed.
3.  **Automatic Error Reporting**: If an error occurs during the file parsing stage, an APON report file preserving the failure message in `result`, the detailed stack trace in `error`, and the original content in `source` is written to `failed/`.

### Isolated Command
Commands such as system restart (`restart`) or shutdown (`quit`) can lead to unpredictable results if performed simultaneously with other business logic.
*   Commands where `Command.isIsolated()` is `true` are guaranteed **exclusive execution** within the daemon.
*   If an isolated command arrives while other general tasks are running, it is rolled back to `incoming/` and retried once active tasks finish; similarly, incoming general tasks are rolled back and retried until the isolated command completes.

### Abnormal Termination Recovery (Requeue)
Even if the daemon terminates abruptly, in-flight files remain in the `queued/` directory. When the daemon restarts and `DefaultFileCommander` initializes, it first cleans up leftover `.apon` files in `incoming/` and then runs `requeue()`. When both `daemon.polling.requeuable: true` and the command file's `requeuable` flag (default `true`) are enabled, pending files in `queued/` are restored to `incoming/` for re-execution (otherwise they are deleted). This ensures that essential control commands are not lost after an unexpected shutdown.

## 4. Creating and Registering Custom Commands

Users can define their own commands according to the characteristics of their service.

### Step 1: Implementation
Inherit from `AbstractCommand` and write the control logic in the `execute` method. The following example implements a feature to switch a running server to maintenance mode.

```java
package com.yourpackage;

import com.aspectran.core.activity.request.ParameterMap;
import com.aspectran.daemon.command.AbstractCommand;
import com.aspectran.daemon.command.CommandParameters;
import com.aspectran.daemon.command.CommandRegistry;
import com.aspectran.daemon.command.CommandResult;

public class MaintenanceModeCommand extends AbstractCommand {

    private static final String NAMESPACE = "custom";
    private static final String COMMAND_NAME = "maintenance";

    private final Descriptor descriptor = new CommandDescriptor();

    public MaintenanceModeCommand(CommandRegistry registry) {
        super(registry, true); // Ensure exclusive execution (isolated=true) as it modifies state
    }

    @Override
    public CommandResult execute(CommandParameters parameters) {
        try {
            // Extract mode (on/off) from injected parameters
            ParameterMap params = getParameterMap(parameters);
            String mode = (params != null ? params.getParameter("mode") : null);

            if (mode == null) {
                return failed("The 'mode' parameter is required. (on/off)");
            }

            boolean enable = "on".equalsIgnoreCase(mode);

            // Get a specific service bean from the application and change its state
            MaintenanceService service = getDaemonService().getActivityContext()
                    .getBeanRegistry().getBean(MaintenanceService.class, "maintenanceService");
            service.setMaintenanceMode(enable);

            String status = enable ? "enabled" : "disabled";
            return success("Service maintenance mode has been " + status + ".");
        } catch (Exception e) {
            // Calling failed(..., e) automatically records the stack trace in the 'error' field.
            return failed("Error changing maintenance mode", e);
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
            return "Control service maintenance mode";
        }

    }

}
```

### Step 2: Registration
Register the implemented class in the `aspectran-config.apon` file. The default commands directory is `<basePath>/cmd`; to change it, pass `-Daspectran.commandsPath=/app/cmd` as a JVM system property. For details on daemon configuration, please refer to the [Daemon Application Configuration (daemon)](/en/docs/guides/aspectran-configuration/) section.

```apon
daemon: {
    executor: {
        maxThreads: 5
    }
    polling: {
        pollingInterval: 1000
        maxThreads: 1
        requeuable: true
        enabled: true
    }
    commands: [
        com.aspectran.undertow.daemon.command.UndertowCommand
        com.aspectran.daemon.command.builtins.InvokeActionCommand
        com.aspectran.daemon.command.builtins.TransletCommand
        com.aspectran.daemon.command.builtins.ComponentCommand
        com.aspectran.daemon.command.builtins.SysInfoCommand
        com.aspectran.daemon.command.builtins.PollingIntervalCommand
        com.aspectran.daemon.command.builtins.RestartCommand
        com.aspectran.daemon.command.builtins.QuitCommand
        com.yourpackage.MaintenanceModeCommand  # Register custom command
    ]
}
```

## 5. Practical Command Examples (Samples)

Below are various command examples that can be used immediately in a real production environment (Aspectow). All examples follow the APON format with newlines for readability.

### 5.1 System and Control Settings
You can change the daemon's operational settings in real-time or query system information.

*   **Change Polling Interval** (`10-pollingInterval.apon`)
    ```apon
    command: pollingInterval
    arguments: {
        item: {
            value: 4000
            valueType: long
        }
    }
    ```
*   **Query System Information** (`11-sysinfo.apon`)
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

### 5.2 Undertow Server Control
Manage the state of the web server remotely.

*   **Start Undertow Server** (`20-undertow-start.apon`)
    ```apon
    # Start the Undertow server
    command: undertow
    parameters: {
        item: {
            name: mode
            value: start
        }
        item: {
            name: server
            value: tow.server
        }
    }
    ```
*   **Restart Undertow Server** (`21-undertow-restart.apon`)
    ```apon
    # Restart the Undertow server
    command: undertow
    parameters: {
        item: {
            name: mode
            value: restart
        }
        item: {
            name: server
            value: tow.server
        }
    }
    ```

### 5.3 Business Logic and Translet Execution
Directly invoke specific bean methods or registered Translets (including template-rendering Translets) within the application.

*   **Call Bean Method** (`30-hello-action.apon`)
    ```apon
    command: invokeAction
    bean: helloActivity
    method: helloWorld
    ```
*   **Execute Translet with Parameters** (`31-hello-translet.apon`)
    ```apon
    command: translet
    translet: hello
    parameters: {
        item: {
            name: what
            value: World
        }
    }
    ```

### 5.4 Monitoring Components and Tasks
Get detailed information about the resources registered in the daemon.

*   **Query All Translets and Details**
    ```apon
    # List all (41-translet-list-all.apon)
    command: component
    parameters: {
        item: { name: type, value: translet }
        item: { name: mode, value: list-all }
    }

    # Specific Translet details (43-translet-detail-hello.apon)
    command: component
    parameters: {
        item: { name: type, value: translet }
        item: { name: mode, value: detail }
        item: { type: array, name: targets, value: [ hello ] }
    }
    ```
*   **Query Jobs (Scheduler) and Aspects**
    ```apon
    # List running jobs (60-job-list.apon)
    command: component
    parameters: {
        item: { name: type, value: job }
        item: { name: mode, value: list }
    }

    # Detailed Aspect information (51-aspect-detail-all.apon)
    command: component
    parameters: {
        item: { name: type, value: aspect }
        item: { name: mode, value: detail }
    }
    ```

### 5.5 Lifecycle Management
Restart or shutdown the daemon itself.

*   **Restart Daemon** (`98-restart.apon`)
    ```apon
    command: restart
    ```
*   **Shutdown Daemon** (`99-quit.apon`)
    ```apon
    command: quit
    requeuable: false
    ```

## 6. Operational Considerations

### Preventing Restart Loops
The `requeuable` property of `CommandParameters` defaults to `true` when omitted (and applies when `daemon.polling.requeuable` is set to `true`). However, for the `quit` command that shuts down the system, if this value is `true`, the following situation may occur:
1. `quit` command injected → Daemon is forced to close while attempting to shutdown.
2. Daemon restarts → `requeue` restores the `quit` command to `incoming`.
3. Daemon shuts down again immediately upon startup (infinite loop).

Therefore, it is safer to explicitly set `requeuable: false` when issuing shutdown or destructive control commands.

## 7. Conclusion and Future Extensibility

Aspectran Daemon's File Commander provides a powerful and secure remote control environment through the most universal medium: the filesystem. Isolated directory transitions, automatic rollback, and detailed failure reporting meet the high reliability requirements of enterprise environments.

While maintaining this philosophy, File Commander is poised to evolve into a more professional distributed control system by extending the injection medium beyond the filesystem to **Database (DB)** or **Redis**-based queue services.
