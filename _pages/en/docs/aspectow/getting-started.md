---
title: Getting Started with Aspectow
subheadline: Aspectow
---

This guide will walk you through running and managing an Aspectow-based web application from an interactive shell.

## 1. Prerequisites

*   **Java Development Kit (JDK) 21 or higher**: Aspectow runs on Java 21 or a later version.
*   **Git**: Required to clone the sample project.
*   **Apache Maven (3.9.4 or higher)**: Required to build the project and package runtime dependencies.

## 2. Clone the Sample Project

First, clone the Aspectow ToDo web app sample project from GitHub.

```bash
git clone https://github.com/aspectran/aspectow-todo-webapp.git
cd aspectow-todo-webapp
```

## 3. Run the Project

Navigate to the cloned project directory, build the application using Maven, and run it with the shell script.

- `mvn clean package`: Builds the project, generates the application JAR in `app/lib/ext`, and copies runtime dependencies into the `app/lib` directory.
- `./app/bin/shell.sh` or `app\bin\shell.bat`: Starts the Aspectow interactive shell.

**Linux/macOS**
```bash
mvn clean package
./app/bin/shell.sh
```

**Windows**
```shell
mvn clean package
app\bin\shell.bat
```

Once the application starts successfully, you will see a greeting message and the `aspectow` prompt awaiting your command.

> 💡 **Note**\
> The `aspectow-todo-webapp` sample application has `singleton: true` enabled in `app/config/aspectran-config.apon` to prevent multiple instances from running simultaneously. If the application exits or fails to start when you run `shell.sh`, check if another instance or background daemon is already running.

```shell
---------------------------------------------------------------------------------
 Aspectran : 9.10.0
 JVM       : OpenJDK 64-Bit Server VM (build 21.0.x, mixed mode, sharing)
 OS        : Linux amd64
---------------------------------------------------------------------------------
... (omitted) ...

     ___                         __
    /   |  _________  ___  _____/ /_____ _      __
   / /| | / ___/ __ \/ _ \/ ___/ __/ __ \ | /| / /
  / ___ |(__  ) /_/ /  __/ /__/ /_/ /_/ / |/ |/ /
 /_/  |_/____/ .___/\___/\___/\__/\____/|__/|__/    Enterprise Edition
=========== /_/ ==========================================================
:: Built with Aspectran : 9.10.0

To see a list of all built-in commands, type help.
To get help for a specific command, type command_name -h.
To list all available translets, type translet -l.
To run a translet, type translet <translet_name> or just translet_name.


Use the command 'undertow' to control the Undertow Server.
Since Undertow Server is running, have your web browser point to:
   http://localhost:8080/todos
REST API endpoint:
   http://localhost:8080/todos/api

Current profiles: [dev]

aspectow>
```

## 4. Check the Result

As instructed in the greeting message, open your web browser and navigate to the following address to see the ToDo web application.

```
http://localhost:8080/todos
```

If the ToDo list management page appears in your browser, you have successfully run the application. You can also query the built-in JSON-based REST API endpoint (`http://localhost:8080/todos/api`) from a browser or via `curl` to verify the JSON response.

## 5. Shut Down the Application

You can shut down the application by typing the `quit` command at the `aspectow` prompt, which cleanly stops the embedded Undertow server and H2 database.

```shell
aspectow> quit
Are you sure you want to quit [Y/n]?
```

> 💡 **Running in Daemon Mode**\
> To run the application in the background as a daemon for server environments, use `./app/bin/daemon.sh start` to launch and `./app/bin/daemon.sh stop` to stop it.

## 6. Project Directory Structure

The main directory structure of the `aspectow-todo-webapp` project and its `app` runtime directory is as follows. Understanding this layout helps locate source code, configuration files, logs, web resources, and deployment scripts.

```
aspectow-todo-webapp
├── app
│   ├── bin             # Execution scripts (daemon.sh, shell.sh, daemon.bat, shell.bat, etc.)
│   │   └── procrun     # Scripts and configuration files for Apache Commons Procrun (Windows service)
│   ├── cmd             # Directory for file-based asynchronous command processing
│   │   ├── incoming    # Directory for incoming command files (.apon) from external sources
│   │   ├── queued      # Directory where queued command files are moved
│   │   ├── completed   # Directory where successfully completed command files are archived
│   │   ├── failed      # Directory where failed command files are archived
│   │   └── sample      # Sample command files
│   ├── config          # Application and server configuration files (aspectran-config.apon, aspectran-rules.xml, etc.)
│   │   ├── logging     # Logging settings (logback.xml, logback-debug.xml, included/)
│   │   └── server      # Server settings (server.xml and undertow configurations)
│   ├── lib             # Directory where runtime dependency JAR files are copied during Maven build
│   │   └── ext         # Compiled application JAR file
│   ├── logs            # Application, scheduler, and access log files
│   ├── temp            # Temporary file storage
│   ├── webapps         # Web application static assets and view templates directory
│   │   └── root        # Root context (including WEB-INF/templates/)
│   └── work            # Web application working directory (sessions, temporary work data, etc.)
├── setup               # Deployment and service installation scripts for Linux/Windows (app.conf, scripts/)
├── src
│   ├── main            # Application Java sources and resources (DB schemas, MyBatis mappers, web-rules.xml, etc.)
│   └── test            # Directly runnable entry point for local IDE debugging and test resources
└── pom.xml             # Maven build and dependency-copy (maven-dependency-plugin) configuration
```

## 7. Key Aspectran Configuration Files

In the `aspectow-todo-webapp` project, the main configuration files that control the behavior of the Aspectran application are as follows:

*   **`app/config/aspectran-config.apon`**: Defines the overall behavior of the Aspectran context, specifying component scan paths (`com.aspectran.aspectow.demo.todos`), default profiles (`dev`), and shell/daemon command definitions.
*   **`app/config/aspectran-rules.xml`**: Contains the core context settings for the application, importing web rules (`com/aspectran/aspectow/demo/todos/web-rules.xml`) and DB/MyBatis definitions (`com/aspectran/aspectow/demo/todos/db/todos-db.xml`) via `<append resource="..."/>`.
*   **`app/config/server/server.xml`**: Entry server configuration that imports the Undertow web server (`tow-server.xml`), servlet context path (`tow-context-root.xml`), and supporting configurations (`tow-support.xml`).

For more details on each configuration file, refer to the [Aspectran Configuration documentation](/en/docs/guides/aspectran-configuration/).

## 8. Request Handling Flow with Translets

Translet, Activity, and Action, the core concepts of Aspectran, are the main components that handle incoming web requests.

*   **Translet**: A **blueprint of processing rules** mapped to a web request (URL) defining what tasks to perform. These can be concisely declared using Java annotations as seen in `TodoActivity` (`@Component("/todos")`, `@RequestToGet("/")`) and `TodoApiActivity` (`@RequestToGet("/todos/api")`).
*   **Activity**: The **main agent of request processing** that performs the actual work according to the rules defined in the Translet.
*   **Action**: An **individual unit of work** executed within an Activity—for example, fetching to-do items via `TodoService` and forwarding them to a Thymeleaf view (`@Dispatch("todos/list")`) or serializing them as JSON (`@Transform(FormatType.JSON)`).

In short, when a web request comes in, the Translet accepts it and starts an Activity. The Activity then uses Actions to perform the necessary tasks and returns the result to the user.

For more details on each concept, please refer to the [Translet documentation](/en/docs/guides/aspectran-translet/) and the [Action documentation](/en/docs/architecture/aspectran-actions/).

## 9. Direct Execution and Debugging in a Development Environment

In a local development environment, the `src/test/java` directory is more than just a space for unit or integration tests; it can also contain directly executable classes for development and debugging. This is an important feature that demonstrates the flexibility of Aspectran-based development.

When using an IDE (e.g., IntelliJ IDEA, Eclipse), you can run the `main` method of [`src/test/java/com/aspectran/aspectow/demo/todos/AspectowTodoWebapp.java`](https://github.com/aspectran/aspectow-todo-webapp/blob/main/src/test/java/com/aspectran/aspectow/demo/todos/AspectowTodoWebapp.java) directly to launch the embedded Undertow server and interactive shell (`JLineAspectranShell`) without running `mvn package`. You can set breakpoints inside service beans, `TodoActivity`, or `TodoApiActivity` to trace call flows and data processing live as requests arrive. It is also possible to run it directly via the `java` command outside the IDE and connect a remote debugger.

This approach is highly effective for getting immediate feedback and resolving issues for a specific module or feature under development, without going through the entire process of building and deploying the application.

## 10. Development Tips and Best Practices

Consider the following tips and best practices when developing Aspectran web applications like `aspectow-todo-webapp`.

### 10.1. Logging Configuration

To effectively inspect debug logs, update the package path in the appropriate logging configuration file depending on how the application is launched:

*   **IDE Debugging (`src/test/resources/logback-test.xml`)**: Used when launching `AspectowTodoWebapp` from your IDE; debug logging for `com.aspectran.aspectow.demo.todos` is enabled by default (`<logger name="com.aspectran.aspectow.demo.todos" level="debug"/>`).
*   **Shell / Daemon Execution (`app/config/logging/logback.xml`, `logback-debug.xml`)**: Used when launching via `app/bin/shell.sh` or `daemon.sh`. When introducing new application packages, update the `<logger name="..." level="debug"/>` entry in these files to match your own package name.

### 10.2. Real-Time Inspection via the Interactive Shell

At the `aspectow>` prompt, you can inspect runtime rules and server state immediately without restarting the JVM:

*   `translet -l`: Lists all registered Translets, including web pages and REST API endpoints.
*   `undertow status` / `undertow restart`: Checks the status of the embedded Undertow server or quickly restarts the web server alone.

## 11. Next Steps

*   **Experience Aspectow Console & AppMon**: `aspectow-todo-webapp` is a lightweight introductory example focused on standard web application structure. To explore the visual web operations console (**Aspectow Console**) and live telemetry (**AppMon**), run a starter with `aspectow-console` built in (such as [Aspectow Enterprise](https://github.com/aspectran/aspectow-enterprise)) or [Aspectow Demo Console](https://github.com/aspectran/aspectow-demo-console), and read the [Aspectow Console Feature & Screen Guide](/en/docs/aspectow/console/feature-guide/).
*   **Learn Core Concepts**: Read [Aspectow Overview](/en/docs/aspectow/overview/) and [Aspectow Console Overview](/en/docs/aspectow/console-overview/) to understand the self-contained node control system and distributed architecture.
*   **Deploy & Develop Your Own Application**: Review the [Aspectow Deployment & Operations Guide](/en/docs/aspectow/deployment-and-operations/) and start building your application from an Aspectow [starter project](/en/projects/).
