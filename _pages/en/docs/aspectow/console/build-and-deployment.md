---
title: Aspectow Console Remote Build & Deployment Guide
subheadline: Aspectow Console
mermaid: true
---

A comprehensive guide on remotely orchestrating Git source synchronization, Maven compilation, configuration/web application deployment, process-independent safe server restarts (Detached Restart), and compliance audit trails across distributed clusters via Aspectow Console.

## 1. Overview & Remote Build and Deployment Architecture

The **Build & Deployment** module of Aspectow Console is a powerful centralized control plane designed to provide continuous deployment (CD) and uninterrupted lifecycle management for Aspectran-based web applications running across distributed cluster environments.

In traditional enterprise environments, deploying source updates or modifying configurations across remote servers required configuring external tools (such as Jenkins, GitLab CI) or having operators connect via SSH to manually execute shell scripts. Aspectow Console eliminates the need for complex external deployment tools: **operators can orchestrate Git source pulls, Maven compilation, asset/configuration deployments, and process-independent safe server restarts across the entire cluster or targeted node groups directly from the web console with a single click**.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-deploy-main.png" class="border" alt="Aspectow Console Build & Deployment Control Plane" %}

### Unified Remote Deployment Architecture

```mermaid
graph TD
    User["Operator (Browser UI)"] -->|WebSocket / HTTP| Gateway["Console Gateway Node"]

    subgraph "Console Control Plane"
        Gateway --> RBC["RemoteBuildDeployManager"]
        RBC --> BAS["BuildAuditService (RDBMS Audit & Notifications)"]
        RBC --> BRK["BuildDeployBroker (WebSocket / Redis Relay)"]
        WS["WebsocketBuildDeployBridge"] <--> BRK
        RM["BuildMessageBridgeHandler"] -->|Receive Redis Relay| RBC
    end

    subgraph "Target Nodes in Cluster"
        BRK -->|Redis Channel Relay| Node1["Service Node 1<br/>(RemoteBuildDeployManager)"]
        BRK -->|Redis Channel Relay| Node2["Service Node 2<br/>(RemoteBuildDeployManager)"]

        Node1 --> LSR1["LocalScriptRunner<br/>(Execute 1~9-*.sh)"]
        LSR1 -.->|On daemon.sh Restart| DRR1["DetachedRestartRunner<br/>(nohup daemon.sh restart)"]

        Node2 --> LSR2["LocalScriptRunner<br/>(Execute 1~9-*.sh)"]
        LSR2 -.->|On daemon.sh Restart| DRR2["DetachedRestartRunner<br/>(nohup daemon.sh restart)"]
    end

    LSR1 -.->|Real-time StdOut/StdErr Stream| BRK
    LSR2 -.->|Real-time StdOut/StdErr Stream| BRK
    WS -.->|WebSocket Real-Time Relay| User
```

### Core Components

*   **`RemoteBuildDeployManager`**: Receives build dispatch requests, generates a unique `Execution ID` (`bld_...`), resolves target nodes according to cluster topology, and coordinates local execution or Redis relay-based asynchronous remote execution.
*   **`LocalScriptRunner`**: Runs physically on each individual node, enforcing script allowlist validation (`ALLOWED_SCRIPTS` and node-specific `daemon-{nodeId}` / `service-{nodeId}` scripts) and duplicate-run prevention (`ReentrantLock`) before executing scripts (`*.sh` or `*.bat`) and forwarding live output streams to the broker (30-minute maximum timeout).
*   **`DetachedRestartRunner`**: Invoked when `LocalScriptRunner` handles restart script requests such as `daemon.sh` / `service.sh`; completely detaches the OS session and process group so the spawned child process survives parent JVM termination to bring the server back online.
*   **`BuildDeployBroker` & Bridges (`WebsocketBuildDeployBridge` & `BuildMessageBridgeHandler`)**: Centered around `BuildDeployBroker` as the central broadcast hub, `WebsocketBuildDeployBridge` (`/build-deploy/websocket/{token}`) handles real-time logs, status events, and initial backfill (`logBackfill`) with browser clients over WebSockets, while `BuildMessageBridgeHandler` listens for Redis Pub/Sub `build_deploy` relay messages to stream multi-node output cleanly into a single console view.
*   **`BuildAuditService`**: Permanently records all execution metadata—including operator account, target node, Git branch, before/after commit hashes, duration (`durationMs`), exit codes, SHA-256 integrity digest, and full terminal logs (GZIP-compressed when exceeding 1 KB)—in RDBMS storage, and dispatches build outcome notifications via `NotificationService` upon completion.

## 2. Target Scope Selection Strategy

The **Target Node** selector at the top of the Build & Deployment console allows administrators to precisely designate the deployment scope.

| Target Type | Scope | Recommended Use Case |
| :--- | :--- | :--- |
| **All Service Nodes** (Default) | All worker service nodes in the cluster, excluding console gateway nodes | Regular application updates and configuration rollouts to business service instances |
| **All Nodes in Cluster** | All active nodes including console nodes | Full-cluster upgrades (e.g., framework version updates, global configuration propagation) |
| **Specific Group** | Nodes belonging to a designated logical group (`groupId`, e.g., `api-group`, `batch-group`) | Targeted deployments to specific functional server groups |
| **Individual Node** | A single specified cluster node | Canary releases, single-node pre-release verification, or recovering a faulty node |

## 3. Standard Deployment Pipelines & Script Specifications

Aspectow provides a modularized suite of 9 standardized deployment scripts covering source code synchronization, Maven packaging, configuration deployment, and web asset rollout. Select the desired script from the **Execution Action / Script** dropdown menu.

```text
┌─────────────────────────────────────────────────────────────────────────────────┐
│                           5-pull_build_deploy.sh                                │
│                                                                                 │
│   ┌──────────────┐     ┌──────────────┐     ┌──────────────┐     ┌──────────┐   │
│   │ 1. Git Pull  │ ──> │ 2. Build     │ ──> │ 3. Deploy    │ ──> │ 4. Deploy│   │
│   │ (1-pull.sh)  │     │ (2-build.sh) │     │    Config    │     │  Webapps │   │
│   └──────────────┘     └──────────────┘     └──────────────┘     └──────────┘   │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### Standard Script Specifications

| Script Name | Pipeline Category | Description & Execution Workflow |
| :--- | :--- | :--- |
| **`5-pull_build_deploy.sh`** | 🚀 Standard (Recommended) | **Full Build & Deploy**: Executes Git Pull → Maven Compile & Package → `app/config` Deploy → `app/webapps` Deploy in a single automated pipeline. |
| **`6-pull_deploy.sh`** | 🚀 Standard (Fast) | **Fast Deploy**: Skips Maven recompilation; fetches latest Git source and deploys templates/static assets/configurations directly. |
| **`1-pull.sh`** | ⚙️ Single Step | **Git Pull Only**: Pulls latest commits, tags, and branch changes from the remote Git repository. |
| **`2-build.sh`** | ⚙️ Single Step | **Maven Build Only**: Runs Maven to compile source code and package application JARs into `app/lib`. |
| **`3-deploy_config.sh`** | ⚙️ Single Step | **Config Deploy Only**: Deploys configuration files from `.build` (`$REPO_DIR/app/config`) to `app/config`, then restores node-specific configuration overrides preserved under `$RESTORE_DIR/config` (`app-restore/config/`) back over `app/config`. |
| **`4-deploy_webapps.sh`** | ⚙️ Single Step | **Webapps Deploy Only**: Deploys web application files and static resources from `.build` (`$REPO_DIR/app/webapps`) to `app/webapps`, then restores node-specific web assets preserved under `$RESTORE_DIR/webapps` (`app-restore/webapps/`). |
| **`7-pull_deploy_config_only.sh`** | 🛠️ Selective Deploy | **Pull & Deploy Config**: Pulls latest Git changes and deploys configuration files only. |
| **`8-pull_deploy_webapps_only.sh`** | 🛠️ Selective Deploy | **Pull & Deploy Webapps**: Pulls latest Git changes and deploys web application assets only. |
| **`9-pull_deploy_config_webapps_only.sh`** | 🛠️ Selective Deploy | **Pull & Deploy Config + Webapps**: Pulls latest Git changes and deploys both configurations and web assets (without build). |

> 💡 **Development Environment Auto-Detection (`DEV_MODE`)**\
> When both `pom.xml` and `.git` exist in the script execution directory (`$SCRIPT_DIR`), the scripts automatically enable development mode (`DEV_MODE=true`). In this mode, `1-pull.sh`, `3-deploy_config.sh`, and `4-deploy_webapps.sh` safely skip modifications to protect your local working tree, while `2-build.sh` runs `mvn package` directly inside `$SCRIPT_DIR` rather than `.build`.

> 💡 **Tip (Pipeline Flow Preview)**\
> Selecting any script dynamically displays a **Pipeline Flow** card below the selector, visually previewing the step-by-step pipeline stages (e.g., `1. Git Pull` → `2. Maven Build` → `3. Config Deploy` → `4. Webapps Deploy`) with color-coded badges.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-pipeline-preview.png" class="border" alt="Script Selection & Pipeline Flow Preview" %}

## 4. Git Branch & Release Tag Deployment Strategy

In production environments, deploying immutable release version tags (e.g., `v1.2.0`) or rolling out emergency hotfix branches (e.g., `hotfix/auth-patch`) is a frequent operational requirement.

### Specifying Target Branch / Tag

Enter the desired Git reference in the **Git Branch / Tag (Optional)** input field before dispatching the execution.

```bash
# Example Inputs
main                 # Deploy latest commit on main branch
release/v2.1.0       # Deploy release staging branch
v2.1.0               # Deploy immutable release tag (Recommended for production)
hotfix/security-fix  # Deploy emergency patch branch
a1b2c3d4             # Pin and deploy specific commit SHA
```

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-quick-actions-branch.png" class="border" alt="Target Node Selector, Quick Actions & Git Branch Input" %}

### Safe Ref Validation & Working Tree Protection

Aspectow deployment scripts incorporate robust reference verification logic to prevent working tree corruption:

1.  **Metadata Synchronization**: Runs `git fetch --all --tags --prune` to synchronize all remote branches and tags.
2.  **Reference Verification**: Checks whether the input string matches a valid local tag (`refs/tags/*`), local branch (`refs/heads/*`), remote tracking branch (`origin/*`), or commit hash via `git rev-parse --verify`.
3.  **Proactive Failure Guard**: If an operator enters an invalid branch or tag name (e.g., due to a typo), the script immediately aborts (`exit 1`) with an error message (`[ERROR] Branch, tag, or commit '...' not found in repository.`) without altering the local working tree.
4.  **Instant UI Feedback**: The Console UI displays a `FAILED` badge and error summary immediately, protecting system stability from erroneous deployment attempts.

## 5. Interactive Real-Time Web Terminal

Aspectow Console provides an interactive dark-themed terminal that streams standard output (StdOut) and standard error (StdErr) in real time over WebSockets.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-terminal-multinode.png" class="border" alt="Real-time Live Terminal Stream with Dynamic Node Tabs" %}

### 5.1. Real-Time ANSI Color Parsing & Rendering
The web terminal parses ANSI escape color codes in real time, rendering successful steps in green, errors in bold red, warnings in yellow, and operational information in bright blue for optimal readability.

### 5.2. Multi-Node Tabbed Interface
When deploying to multiple cluster nodes, a **Dynamic Node Tabs Bar** is automatically constructed above the terminal:

*   **All Nodes Tab**: Aggregates log streams from all participating nodes into a single consolidated timeline with node tags (`[node1]`, `[node2]`). Ideal for tracking overall cluster progression.
*   **Individual Node Tabs (`[node1]`, `[node2]`, etc.)**: Clicking any individual node tab filters the terminal to show only that node's dedicated output stream. Real-time status badges (`RUNNING`, `SUCCESS`, `FAILED`) update dynamically beside each tab title.

### 5.3. Real-Time Execution Metadata Tracking
The **Current Execution** card on the left panel dynamically computes and displays:
*   **Execution ID**: Unique execution tracking identifier (e.g., `bld_a1b2c3d4e5f67890`)
*   **Git Branch / Tag**: Target branch or tag applied to the run
*   **Before Commit / After Commit**: Commit hashes before and after deployment (short 8-char SHA)
*   **Started At & Duration**: Start timestamp and real-time execution duration ticker (0.1s precision)
*   **Exit Code**: Final process termination code (`0`: Success, `1+`: Error)

### 5.4. Terminal Productivity Features
*   **Auto-scroll Toggle**: Controls whether the terminal window automatically scrolls down as new log lines arrive.
*   **Line Nos & Wrap Toggles**: Toggle line numbers (`Line Nos`) and line wrapping (`Wrap`) dynamically from the terminal header bar, with user preferences persisted automatically in browser `localStorage`.
*   **Clear Terminal**: Clears all current log text from the active tab.
*   **Download Logs**: Exports the complete plain-text log of the current tab (ANSI escape sequences stripped) as `build-{tab}-{execId}.log` (`build-__all__-{execId}.log` on the `All Nodes` tab).
*   **Abort / Cancel**: Sends an immediate abort signal to the running script process on target nodes to safely cancel in-flight deployments.

## 6. Process-Independent Safe Server Restart (Detached Restart)

When an application server needs to be restarted following a build or configuration rollout, standard remote shell executions fail because the child process receives a termination signal when the parent process (the existing JVM) shuts down.

Aspectow Console resolves this via **`DetachedRestartRunner`**:

```text
┌─────────────────────────────────────────────────────────────────────────────────┐
│                           Detached Restart Flow                                 │
│                                                                                 │
│   1. Console Web      ──> [DetachedRestartRunner]                               │
│      Trigger Restart                                                            │
│                                │                                                │
│                                ▼                                                │
│   2. Detach Process   ──> nohup sh -c 'sleep 1 && exec daemon.sh restart'       │
│      from Parent JVM       (Redirect StdIn/StdOut/StdErr to /dev/null)          │
│                                │                                                │
│                                ▼                                                │
│   3. Parent JVM       ──> Flush final WebSocket status -> Graceful Shutdown     │
│                                │                                                │
│                                ▼                                                │
│   4. Detached Child   ──> Survives JVM shutdown -> Starts new Daemon Process    │
│      Process                                                                    │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### Key Engineering Principles

1.  **OS Process Session & Group Detachment**:
    - **Linux/Unix**: Spawns `nohup sh -c 'sleep 1 && exec "{BASE_DIR}/daemon.sh" {action}'` as an independent process group detached from the parent JVM.
    - **Windows**: Spawns a background process via `cmd.exe /c start "" /b "{BASE_DIR}\daemon.bat" {action}`.
    - **Node-Specific Script Priority**: `LocalScriptRunner` prioritizes node-specific scripts such as `daemon-{nodeId}.sh` or `service-{nodeId}.sh` (e.g., `daemon-node1.sh`) whenever present before falling back to the shared `daemon.sh`.
2.  **WebSocket Notification Flush Buffer (`sleep 1`)**:
    - A 1-second delay ensures that final status packets ("Restart process initiated successfully in background") are fully transmitted (flushed) over WebSockets to client browsers before JVM termination begins.
3.  **I/O Null Device Redirection**:
    - Standard input of the child process is redirected to `/dev/null` (or `NUL` on Windows) while standard output and standard error use `DISCARD`, preventing `SIGPIPE` crashes or I/O blocking when the parent JVM closes its pipe descriptors.
4.  **Non-Daemon Environment Safety Guard (`isDaemonService`)**:
    - Evaluates `CoreService.isDaemonService()`: in non-daemon runtimes (such as IDE launches or Shell mode), detached OS process spawning is automatically skipped with a warning (`[WARN] ... not a DaemonService`) to prevent port collisions and duplicate instances.

## 7. Multi-Node Build Lock & Concurrency Control

When deploying to multiple instances hosted on the same machine or sharing a common filesystem, executing simultaneous full builds (`5-pull_build_deploy.sh`) could cause concurrent access collisions on the `.build` directory (such as Git `index.lock` errors or Maven target deletion failures).

Aspectow prevents this by combining **atomic filesystem locking (30-second TTL) with artifact reuse** and an **in-JVM node execution lock**:

1.  **Atomic Directory Locks & Stale Lock Recovery (`.pull.lock`, `.build.lock`)**:
    - `1-pull.sh` and `2-build.sh` atomically create `.pull.lock` / `.build.lock` directories via `mkdir` and record the active PID in `$LOCK_DIR/pid` so the leader node performs the Git pull and Maven build.
    - If a stale lock remains from an abnormally terminated run, liveness checks (`kill -0`) detect and clean it up automatically (`rm -rf "$LOCK_DIR"`).
2.  **Safe Lock Waiting**:
    - Concurrently arriving nodes output `[PULL LOCK] ... Waiting for active pull to complete...` or `[BUILD LOCK] ... Waiting for active build to complete...` and poll every 0.5 seconds until the leader completes.
3.  **30-Second TTL Build Skip & Artifact Reuse**:
    - Upon completion, the leader records a timestamp in `.pull.success` / `.build.success`. Any trailing node arriving within **30 seconds (TTL)** skips redundant Git pulls and Maven compilation (`Skipping redundant Maven compilation.`) and copies the freshly built libraries from `$REPO_DIR/app/lib/*` directly into its own `$DEPLOY_DIR/lib` directory.
4.  **Intra-Node Concurrent Execution Guard (`ReentrantLock`)**:
    - Within each node JVM, `LocalScriptRunner` also acquires a `ReentrantLock` (`buildLock`) and rejects overlapping requests (`Another build or deployment is already running on this node`).

## 8. Troubleshooting & Live Daemon Logs Viewer

If a build fails or a server does not recover after a restart, administrators can immediately inspect the latest 200 lines of daemon logs (including file size and last-modified timestamp) in the terminal via the **Daemon Logs** dropdown menu (`/cluster/build/daemon-log`).

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-daemon-logs.png" class="border" alt="Real-time Daemon Logs Inspection from Terminal Header" %}

*   **`daemon-stderr.log`**: Retrieves the latest 200 lines of standard error logs, displaying JVM boot errors, OutOfMemoryErrors, ClassNotFoundExceptions, or startup crash traces. (The current backend `/cluster/build/daemon-log` reads local log files from the Console node's `LocalScriptRunner`.)
*   **`daemon-stdout.log`**: Retrieves the latest 200 lines of standard output logs, including Aspectran context initialization logs.

### Troubleshooting Matrix

| Symptom / Error Message | Root Cause Analysis | Corrective Action |
| :--- | :--- | :--- |
| `[ERROR] Branch, tag, or commit '...' not found` | Specified branch/tag name does not exist in remote Git repository | Verify Git branch or tag spelling and re-execute. |
| `[ERROR] Maven build failed with exit code 1` | Source compilation error, failed unit test, or dependency resolution failure | Check error logs in the terminal, or run `mvn clean package` directly inside `.build/[APP_NAME]` on the target node. |
| `[BUILD TIMEOUT] Execution timed out` | Execution exceeded the **30-minute** timeout threshold (e.g., slow dependency downloads or hangs; child process tree terminated and marked `TIMEOUT`) | Check network and repository connectivity, then resolve the hang and re-run the script. |
| Node unresponsive / `DEAD` after deployment | Port collision, database connection failure, or invalid configuration | Select **Daemon Logs → daemon-stderr.log** from the terminal header to analyze the JVM startup stack trace. |

## 9. Compliance Build Audit Trail

To satisfy enterprise security and compliance requirements, Aspectow Console permanently stores all execution records in the RDBMS and provides cryptographic integrity verification.

Clicking the **Audit Trail** button in the top right header opens the dedicated **Build Audit Trail** modal window (`cluster/build/audit/`).

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-audit-trail.png" class="border" alt="Build & Deployment Audit Trail Screen" %}

### 9.1. Audit Record Metadata Specification

Every deployment execution generates an immutable audit record in the database (`BuildHistoryMapper`):

*   **Execution ID**: Unique execution identifier (`bld_` + 16 hex characters)
*   **Target Node & Requester**: Target node identifier and operator username
*   **Script Name & Parameters**: Executed script name and parameters (branch/tag, etc.)
*   **Git Commit Before / After**: Git commit hashes before and after deployment
*   **Git Branch & Commit Message**: Active Git branch and latest commit message
*   **Status & Exit Code**: Execution state (`PENDING`, `RUNNING`, `SUCCESS`, `FAILED`, `CANCELLED`, `TIMEOUT`) and process exit code
*   **Started / Finished Time & Duration**: Execution timestamps and duration (stored in milliseconds as `durationMs` and exported as `Duration (ms)` in CSV; displayed as `0.1s` in the audit table and `0.01s` precision in the Detail modal)
*   **SHA-256 Integrity Digest**: Cryptographic hash verifying log and metadata integrity
*   **Full Terminal Output Logs**: Complete verbatim output stream captured during execution (**automatically GZIP + Base64 compressed when exceeding 1,024 bytes**)

### 9.2. Audit Interface Features

*   **Multi-Dimensional Filtering Panel**:
    *   **Target Node**: Filter records by all nodes, active cluster nodes, or offline/historical-only nodes (`Offline / History`).
    *   **Status**: Filter by execution state (`SUCCESS`, `FAILED`, `RUNNING`, `CANCELLED`).
    *   **Build Period**: Quick preset buttons (`Today`, `7D`, `30D`) alongside Start Date / End Date range inputs.
    *   **Keyword Search & Reset**: Full-text search across Execution IDs, script names, commit hashes, and requester usernames, plus a `Reset` button.
*   **Export & Print Reports**:
    *   **Export CSV Report**: Exports filtered audit records (respecting node, status, date range, and keyword filters) into `aspectow_build_audit_report.csv` for compliance auditing and approval reporting.
    *   **Print Report**: Invokes the browser print dialog with navigation bars hidden and high-contrast layout optimized for print.
*   **Live Console Linking (Go to Build Console)**:
    *   Clicking an Execution ID or the `Console` button opens the live Build Console with the exact execution context restored.

### 9.3. Audit Verification Report Modal

Clicking the **Detail** button opens a detailed verification report modal.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-audit-verification-modal.png" class="border" alt="Audit Verification Report Modal" %}

*   **Cryptographic Integrity Proof**:
    *   Recomputes the SHA-256 hash over `executionId | targetNodeId | scriptName | requester | status | exitCode | durationMs | gitCommitBefore | gitCommitAfter | sha256(rawLogContent)` in real time and validates it against the stored database digest.
    *   Banner status reflects the verification outcome:
        *   **`VERIFIED`**: Displays the green **`Cryptographically Valid & Untampered`** badge alongside the full SHA-256 Digest string.
        *   **`PENDING`**: Displays a yellow **`Pending (Execution in progress)`** badge when the build is still running or awaiting finalization.
        *   **`FAILED`**: Displays a red **`Integrity Verification Failed!`** alert if a mismatch is detected.
*   **Detailed Audit Attributes**:
    *   Presents Execution ID, target node, script name, requester, status, exit code, duration, Git branch, commit changes, commit message, and full error summary if failed.

### 9.4. Console Output Stream Modal

Clicking the **Logs** button opens the full terminal log modal.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-audit-log-modal.png" class="border" alt="Console Output Stream Modal" %}

*   **Decompressed Real-Time ANSI Color Terminal & View Controls**:
    *   Decompresses and reconstructs the full console output stream from database storage in a dark-themed terminal viewer, with **`Line Nos`** and **`Word Wrap`** switches (`localStorage`-persisted) in the modal footer.
*   **Download Full Log**:
    *   Exports the ANSI-stripped terminal log text locally as `build-audit-log-{historyId}.log` for offline debugging and long-term archiving.

### 9.5. Real-Time Build Notifications (`NotificationService`)

Upon completion of standard build and deployment scripts (excluding `daemon.sh` / `service.sh` restart scripts), `BuildAuditService.completeAudit()` triggers `NotificationService` to emit `BUILD` category notifications over **SSE and Web Push**:

*   **On Success (`INFO`)**: Dispatches `Build Succeeded` with script name and branch context.
*   **On Failure / Cancellation / Timeout (`CRITICAL`)**: Dispatches `Build Failed` including the failure `errorSummary`.
*   Clicking the notification deep-links straight to `/cluster/build/`.

## 10. Role-Based Access Control (RBAC) & Governance

Build and deployment operations directly affect system runtime and are strictly regulated across both frontend and backend layers by Aspectow Console's RBAC subsystem:

*   **`BUILD_VIEW` Permission**: Grants read-only access to view the build console and inspect past audit records; the `Quick Action Bar` is hidden and execution/cancellation actions are not permitted.
*   **`BUILD_EXECUTE` Permission**: Grants full execution authority, including running scripts (`Execute Script`), quick actions (`Quick Run`), and canceling executions (`Abort / Cancel`).
*   **`SUPER_ADMIN` Role**: Unrestricted administrative authority across all deployment and configuration capabilities.
*   **`DEMO` Role**: Even when the `Quick Action Bar` is displayed for demonstration purposes, all execution and cancellation buttons remain disabled in the UI, and both `AccessControlAspect` and `WebsocketBuildDeployBridge` reject execution or cancellation requests on the server side to protect sandbox environments.
