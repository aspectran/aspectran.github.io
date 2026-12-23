---
title: AppMon Message Protocol Specification
teaser:
subheadline: Aspectow AppMon
---

Defines message formats and communication protocols for real-time telemetry data transmission and control packets between AppMon server and client.
This protocol adopts a human-readable text-based structure and declarative APON (Aspectran Parameters Object Notation) inline format, ensuring easy debugging and high scalability across Gateway bridges and multi-node environments.

## 1. Server-to-Client Data Message Structure (Push/Broadcast)

All data and metric messages pushed from server to client consist of key fields separated by node prefixes and colons (`:`).

```text
{nodeId}:{appId}:{exporterType}[/{subType}]:{exporterName}:{content}
```

### 1.1 Field Definitions

| Field | Description | Remarks |
| :--- | :--- | :--- |
| **nodeId** | Identifier of the physical/logical server node generating data | e.g., `node01`, `appmon-node1` |
| **appId** | Identifier of the monitored target application | e.g., `jpetstore`, `root`, `console` |
| **exporterType** | Base type classification of telemetry data | `log`, `event`, `data`, `metric` |
| **subType** | (Optional) Specific subtype or state indicator | Located after `/`. e.g., `p` (previous log), `chart` (chart data) |
| **exporterName** | Unique resource name within the specified type | e.g., `activity`, `session`, `app`, `cpu`, `heap` |
| **content** | Actual telemetry data payload | Text, JSON, or control payload |

### 1.2 Client Parsing & Mapping Rules

1.  **Node Identifier Extraction**: Extracts the leading `{nodeId}:` prefix to identify the originating node and routes the remaining payload (`{appId}:{exporterType}[/{subType}]:{exporterName}:{content}`) to that node's viewer or the metrics viewer.
2.  **Application & Type Analysis**: Extracts `appId` from the first field and locates the `/` character in `exporterType` to separate the base type (`pureType`) from `subType`.
3.  **Key Generation (exporterKey)**: Constructs a unique **exporterKey** matching `{appId}:{pureType}:{exporterName}` (for metrics, `{nodeId}:{appId}:metric:{metricId}` is used as `historyKey`), which uniquely identifies UI elements (console boxes, tracks, sessions, charts, metric cards).
4.  **Data Processing**: Executes UI rendering logic (e.g., prepending past logs, refreshing charts, animating traffic bullets) based on `pureType` and `subType`.

## 2. Exporter Type Specifications

### 2.1 Log (Log)
Delivers real-time log streams and historical log records as plain text.

*   **Real-time Log (LOG)**: Standard log without subtype.
    *   Format: `node01:jpetstore:log:app:Log line content...`
*   **Previous Log (PREVIOUS)**: Uses subtype `p`.
    *   Format: `node01:jpetstore:log/p:app:Historical log content...`
    *   Clients prepend this content to the top of the log box.

### 2.2 Visual Data (Data)
Delivers statistical aggregation data for chart rendering.

*   **Chart Data (CHART)**: Uses subtype `chart` with JSON payload.
    *   Format: `node01:jpetstore:data/chart:activity:{"labels":[...],"data1":[...],"data2":[...],"rolledUp":false}`

### 2.3 Event (Event)
Delivers system status changes, transaction activities, or user session events as JSON payloads.

*   **Activity Event (Activity)**: `node01:jpetstore:event:activity:{"activities":{"total":1234,"interim":12,"errors":0},"startTime":1766473800000,"elapsedTime":15,...}`
*   **Session Event (Session)**: `node01:jpetstore:event:session:{"numberOfActives":10,"numberOfUsers":8,"createdSessions":[...],...}`
*   **Unfocused App Indicator (`_indicate`)**: Lightweight activity pulse relayed for unfocused application tabs when another application is currently focused.
    *   Format: `node01:jpetstore:event:_indicate:`

### 2.4 Metric (Metric)
Delivers single metric values as JSON payloads.

*   Format: `node01:root:metric:heap:{"name":"heap","title":"Heap","heading":true,"format":"{usedKB}/{maxKB}","data":{"usedKB":"512MB","maxKB":"2GB",...}}`

## 3. Client-to-Server Command Structure (Pull/Request)

Protocol used by clients to request specific operations or data from the server. Formatted as semicolon-delimited (`;`) `key:value` pairs based on **APON (Aspectran Parameters Object Notation)** inline syntax.

The server's `CommandOptions` class parses this string into parameter objects and executes tasks according to the `command` key value.

### 3.1 Command Transmission Format
```text
command:{commandName};nodeId:{nodeId};{optionKey1}:{value1};{optionKey2}:{value2}
```
*(Note: `CommandOptions` also supports the shorthand prefix syntax `[nodeId]command:{commandName};...`.)*

### 3.2 Key Commands & Parameter Specifications

| Command (`command`) | Description | Available Parameters |
| :--- | :--- | :--- |
| **`subscribe`** | Subscribes to monitoring events for specified nodes/apps | `nodeId`, `nodeToSubscribe`, `appsToSubscribe`, `timeZone` |
| **`established`** | Signals connection establishment and finalizes subscription/scheduler sync | `nodeId`, `nodeToSubscribe`, `appsToSubscribe` |
| **`unsubscribe`** | Unsubscribes from monitoring events (used internally/for gateway control) | `nodeId`, `appId` |
| **`refresh`** | Explicitly re-requests latest data for charts, metrics, events, or logs | `nodeId`, `appId`, `period`, `baseDate`, `scope`, `type`, `withLogs`, `dateUnit`, `dateOffset`, `timeZone` |
| **`loadPrevious`** | Requests historical log data at the top of log boxes | `nodeId`, `appId`, `logId`, `loadedLines` |
| **`focus`** | Switches dashboard focus to a specific node/app | `nodeId`, `appId` |
| **`ping`** | Checks WebSocket liveness and requests refreshed pong security tokens | `nodeId` |

### 3.3 Modern Command Examples

*   **Monitoring Event Subscription (`subscribe`)**:
    ```text
    command:subscribe;timeZone:Asia/Seoul;nodeToSubscribe:node01;appsToSubscribe:jpetstore;nodeId:node01
    ```
    *(Description: Subscribes to telemetry events for jpetstore on node01 while sending client time zone)*

*   **Connection Establishment Handshake (`established`)**:
    ```text
    command:established;nodeToSubscribe:node01;appsToSubscribe:jpetstore;nodeId:node01
    ```
    *(Description: Confirms physical WebSocket readiness and finalizes active subscription)*

*   **Load Previous Logs (`loadPrevious`)**:
    ```text
    command:loadPrevious;nodeId:node01;appId:jpetstore;logId:app;loadedLines:300
    ```
    *(Description: Requests historical log lines prior to the 300 lines already loaded for jpetstore app log on node01)*

*   **Refresh Analytics Chart Data (`refresh` - Periodic Query & Group View)**:
    ```text
    command:refresh;nodeId:node01;appId:jpetstore;type:data/chart;period:day;baseDate:2026-12-23;scope:group
    ```
    *(Description: Requests daily (`day`) chart data for jpetstore on 2026-12-23 with cluster-wide `group` scope. Supported `period` values are `live`, `day`, `week`, `month`, `year`; `dateUnit` and `dateOffset` are used for legacy/live-offset queries)*

*   **Heartbeat Liveness Ping (`ping`)**:
    ```text
    command:ping
    ```
    *(Description: Sends periodic ping packets to keep connection alive and refresh security tokens)*

## 4. Control Messages & Gateway Bridge Packets

When exchanging heartbeat liveness checks, subscription confirmations, and node cluster events between server and client, system control messages prefixed with a control indicator (`:`) are used. Appended to the node identifier, actual runtime packets are transmitted in the **`{nodeId}::...`** format.

### 4.1 Actual Control Packet Transmission Traces

*   **Ping / Pong Packets**:
    *   **Client Request (`Ping`)**: `command:ping`
    *   **Server Response (`Pong`)**: `node1::pong:J5qdjrezDfBoF7xjTihK_RLBDeeNHzxlFMsnpg2_czbcqyhVNiq3FaQI7ewzTLesyUmrdjjfUM0`
    *   Description: Pong response returned from node1 containing a newly issued security session token (valid for 30 minutes)

*   **Subscription Confirmation (`Subscribed`)**:
    *   **Server Response**: `node1::subscribed:alive`
    *   Description: Confirms monitoring subscription for node1 is complete and the node is active

*   **Cluster Dynamic Node Join Event (`Node Joined`)**:
    *   **Server Broadcast**: `node2::node:joined:{"id":"node2","group":"group1","title":"Node 2"}`
    *   Description: Event broadcast to clients when a new node joins dynamically in Gateway mode

*   **Node Status Change Event (`Node Status Changed`)**:
    *   **Server Broadcast**: `node2::node:statusChanged:{"id":"node2","group":"group1","status":"offline"}`
    *   Description: Notification packet broadcast to clients when a node's `status` changes

*   **Cluster Node Left Event (`Node Left`)**:
    *   **Server Broadcast**: `node2::node:left`
    *   Description: Notification packet broadcast when a node leaves the cluster or disconnects
