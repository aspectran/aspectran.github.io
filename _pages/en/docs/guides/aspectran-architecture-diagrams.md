---
format: fluid article
sidebar: toc
title: Aspectran Architecture Diagrams
subheadline: Architecture
mermaid: true
---

Aspectran is a lightweight, high-performance JVM framework that provides a single, unified programming model across diverse execution environments—including Web, Command-Line Shell, Background Daemon, and Embedded systems—based on a Request-Oriented Architecture and environment abstraction mechanisms.

This document brings together diagrams that visualize Aspectran's internal architecture and core operating principles across nine complementary perspectives (layered structures, request processing pipelines, conceptual models, package dependencies, runtime lifecycles, and AOP mechanisms). Each diagram focuses on specific architectural facets, helping developers and system architects develop a comprehensive understanding of the framework's design philosophy and component interactions.

## Overview of Core Components

*   **Adapters**: Standardize inputs and outputs across disparate execution environments—Web, CLI Shell, Background Daemon, and Embedded API—into uniform interfaces, delivering incoming requests to the `Activity` and returning responses in a consistent manner.
*   **Activity**: The execution engine that governs the entire lifecycle of an individual request. It manages the whole process from entry point, context resolution, and translet lookup/execution to view rendering, response delivery, and resource cleanup.
*   **Translet**: A declarative unit of execution rules for handling a request. It specifies under what conditions and in what sequence `Action`s are executed, as well as which `View` template or format receives the final results.
*   **Actions**: The atomic units that carry out concrete business operations. Actions invoke methods on Java Beans (`InvokeAction`), execute annotation-driven action methods (`MethodAction`), include and execute other translets (`IncludeAction`), or branch execution conditionally (`ChooseAction`).
*   **Core Components**: Foundational infrastructure services powering the framework, including the IoC/DI Bean Container, AOP Proxy Engine, AsEL (Aspectran Expression Language), Session Manager, and Scheduler.
*   **View & Response**: Represents and delivers the outcome of executed actions into user-facing responses:
    *   **View Dispatcher**: Integrates with template engines (FreeMarker, Pebble, Thymeleaf, JSP) to render dynamic server-side UI views (`<dispatch>`).
    *   **Data Transformation**: Automatically serializes results into modern REST API and data exchange formats including JSON, XML, APON, and Plain Text (`<transform>`).
    *   **Redirect & Forward**: Supports client-side HTTP redirects (`RedirectResponse`) and internal server-side forwarding (`ForwardResponse`).
*   **Services**: Lifecycle-managed (`ServiceLifeCycle`) containers that bootstrap the framework within specific runtime environments. Rooted in `CoreService`, specialized implementations like `WebService` (`ServletWebService`, `TowService`, `NettyService`), `ShellService`, and `DaemonService` assemble and run the system.

## 1. Modular Layered Architecture

This diagram shows all the components of Aspectran divided into functional layers. External requests (HTTP, CLI, Daemon Trigger, Embed API) enter and become standardized through the Adapter Layer, initiate request lifecycles and pipeline orchestration within the integrated Activity & Translet Layer, and organically connect to Core Layer infrastructure (ActivityContext) and the View & Response Layer in a cohesive 4-layer architecture.

*   **Adapter Layer**: Abstracts environment and protocol differences (Web, Shell, Daemon, Embedded) into unified request specifications.
*   **Activity & Translet Layer**: Harmoniously integrates the execution engine (`Activity`) that governs request lifecycles with `Translet` blueprints that encapsulate processing rules, orchestrating and managing the execution of business actions (`Actions`).
*   **Core Layer (ActivityContext)**: Centered on `ActivityContext`—the heart of the framework—providing foundational infrastructure including the IoC/DI Bean Container, AOP Engine, AsEL expression language, Session Manager, and Scheduler.
*   **View & Response Layer**: The output tier that delivers business logic outcomes to clients. It encompasses template-driven dynamic UI rendering (`ViewDispatcher`), data format serialization for RESTful APIs (`TransformResponse` - JSON, XML, APON, Plain Text), and response flow control (`Redirect & Forward`).

```mermaid
flowchart TB
  %% Styles
  classDef layer stroke:#2a4b8d,stroke-width:1px
  classDef core stroke:#1e7f5c,stroke-width:1px
  classDef adapter stroke:#b23a3a,stroke-width:1px
  classDef note stroke:#aaa

  %% Entrypoints
  Clients((External Requests)):::note
  DaemonTrig["Daemon Trigger"]:::note

  Clients ---|HTTP| Web
  Clients ---|CLI| Shell
  Clients ---|Embed API| Embed
  DaemonTrig --> DaemonAdp

  %% Adapter Layer
  subgraph Adapters[Adapter Layer]
    Web["Web Adapter"]:::adapter
    Shell["Shell Adapter"]:::adapter
    DaemonAdp["Daemon Adapter"]:::adapter
    Embed["Embed Adapter"]:::adapter
  end

  %% Activity & Translet Layer
  subgraph ActivityProcessing[Activity & Translet Layer]
    Activity["Activity (Lifecycle & Execution Engine)"]
    Translet["Translet (Request / Content / Response Rules)"]
    Actions["Actions (Invoke, Method, Include, Choose, ...)"]
    Activity -->|orchestrates & executes| Translet
    Translet -->|executes steps| Actions
  end

  %% Core Capabilities
  subgraph Core[Core Layer / ActivityContext]
    ActCtx["ActivityContext (Central Hub)"]:::core
    Beans["IoC/DI Bean Container"]:::core
    AOP["AOP Engine"]:::core
    AsEL["AsEL"]:::core
    SessionMgr["Session Manager"]:::core
    Sched["Scheduler"]:::core
    ActCtx --- Beans & AOP & AsEL & SessionMgr & Sched
  end

  %% View & Response Layer
  subgraph ViewLayer[View & Response Layer]
    ViewDispatcher["View Dispatcher<br>(Thymeleaf, FreeMarker, Pebble, JSP)"]:::layer
    TransformResponse["Data Transformer<br>(JSON, XML, APON, Plain Text)"]:::layer
    RedirectForward["Flow Controller<br>(Redirect, Forward)"]:::layer
  end

  %% Wiring
  Adapters -->|dispatch request| Activity
  Activity -.->|accesses context| ActCtx
  Actions --> Beans
  Actions --> AsEL
  Actions --> AOP
  Actions --> SessionMgr
  Actions --> Sched
  Actions -->|dispatch view| ViewDispatcher
  Actions -->|serialize data| TransformResponse
  Actions -->|redirect / forward| RedirectForward

  %% Notes
  Note1["Adapter: Abstracts execution environments"]:::note
  Note2["Activity & Translet: Orchestrates request lifecycles and execution pipelines"]:::note
  Note3["View & Response: UI templates, REST API data serialization, flow control"]:::note
  Note1 --> Adapters
  Note2 --> ActivityProcessing
  Note3 --> ViewLayer
```

## 2. Detailed Layered Structure

A comprehensive view of the subsystem groups within the `Aspectran Runtime` container and their runtime interactions. The `Services` tier bootstraps and supervises environment-specific services (`CoreServices`, `SchedulerServices`, `WebServices`, `DaemonServices`, `ShellServices`, `EmbedServices`). Incoming requests channeled through adapters transition through Activity -> Translet -> Actions, tapping into core capabilities (Beans, AOP, AsEL, Session, Scheduler) before being routed to various response channels such as view dispatching, data transformations, and redirects.

```mermaid
flowchart TB
  subgraph Runtime["Aspectran Runtime"]
    subgraph Core["Core"]
      Beans["IoC Container (Beans)"]
      AOP["AOP (Aspects, Proxies)"]
      AsEL["AsEL (Expression Language)"]
      Scheduler["Scheduler"]
      SessionMgr["Session Manager"]
    end

    subgraph ActivityLayer["Activity Processing"]
      Activity["Activity"]
      Translet["Translet (Request/Content/Response)"]
      Actions["Actions (Invoke, Method, Include, Choose, ...)"]
    end

    subgraph ViewLayer["View & Response"]
      ViewDispatcher["ViewDispatcher (Thymeleaf/FreeMarker/Pebble/JSP)"]
      TransformResponse["TransformResponse (JSON/XML/APON/Text)"]
      RedirectForward["Redirect & Forward"]
    end

    subgraph Adapters["Execution Adapters"]
      Web["Web Adapter"]
      Shell["Shell Adapter"]
      DaemonAdp["Daemon Adapter"]
      Embed["Embed Adapter"]
    end

    subgraph Services["Services"]
      ServicesHub["Services"]
      CoreSvc["Core Services"]
      SchedSvc["Scheduler Services"]
      WebSvc["Web Services"]
      DaemonSvc["Daemon Services"]
      ShellSvc["Shell Services"]
      EmbedSvc["Embed Services"]
    end
  end

  Client["Client (HTTP/CLI)"]
  DaemonTrig["Daemon Trigger"]
  Embedded["Embedded API"]

  Client -->|HTTP| Web
  Client -->|CLI| Shell
  DaemonTrig -->|Startup/Signal| DaemonAdp
  Embedded --> Embed

  Web --> Activity
  Shell --> Activity
  DaemonAdp --> Activity
  Embed --> Activity

  Activity -->|exec plan| Translet
  Translet -->|steps| Actions

  Actions --> Beans
  Actions --> AsEL
  Actions --> AOP
  Actions --> SessionMgr
  Actions --> Scheduler

  Actions -->|dispatch| ViewDispatcher
  Actions -->|transform| TransformResponse
  Actions -->|redirect/forward| RedirectForward

  ServicesHub -.-> CoreSvc
  ServicesHub -.-> SchedSvc
  ServicesHub -.-> WebSvc
  ServicesHub -.-> DaemonSvc
  ServicesHub -.-> ShellSvc
  ServicesHub -.-> EmbedSvc

  classDef title stroke:#567,stroke-width:1px,color:#123
  classDef group stroke:#999,stroke-width:1px
  class Core,ActivityLayer,ViewLayer,Adapters,Services group
  class Runtime title
```

## 3. Pipeline-Centric View

A data-flow-oriented diagram illustrating how requests traverse the processing pipeline until a final response is generated. Requests originating from diverse entrypoints (HTTP, CLI, Daemon, Embedded, Scheduler) pass through environment-specific execution activities (`ServletWebActivity`, `NettyActivity`, `TowActivity`, `ShellActivity`, `DaemonActivity`, `AspectranActivity`) into an integrated pipeline (`RequestAdapter` → `Activity` → `Translet` → `Advice/Actions` → `ResponseAdapter`).

*   `DefaultCoreService` instantiates `ActivityContext`, feeding beans, AOP aspects, translet rules, messages, and profile configurations into the pipeline.
*   `SchedulerService` drives scheduled/periodic executions via `ActivityLauncherJob` directly into the `JobActivity` pipeline.

```mermaid
flowchart LR
  %% Clients / Triggers
  subgraph Entrypoints[Entrypoints]
    HTTP[HTTP Clients]
    CLI[Shell]
    Daemon[Daemon]
    Embedded[Embedded API]
    Scheduler[Scheduler Triggers]
  end

  %% Environment Adapters -> Activities
  subgraph Adapters[Execution Activities]
    WA["ServletWeb / Netty / TowActivity"]
    SA[ShellActivity]
    DA[DaemonActivity]
    EA[AspectranActivity]
  end

  %% Core Service & Context
  subgraph Core[Core Layer]
    DCS[DefaultCoreService]
    AC[ActivityContext]
    Beans[Beans / IoC Container]
    AOP[Aspects / Advice]
    Translets[Translet Rules]
    Msg[Messages]
    Env[Profiles & Properties]
  end

  %% Pipeline
  subgraph Pipeline[Request Processing Pipeline]
    Req[RequestAdapter]
    Act[Activity]
    TL[Translet Execution]
    Adv[Advice]
    Res[ResponseAdapter]
  end

  %% Extensions
  subgraph Ext[Extensions]
    Sch[SchedulerService]
    AJ[ActivityLauncherJob]
  end

  %% Flows from entrypoints to adapters
  HTTP --> WA
  CLI --> SA
  Daemon --> DA
  Embedded --> EA
  Scheduler --> Sch

  %% Adapters run pipeline
  WA & SA & DA & EA --> Req

  %% Core service builds context
  DCS --> AC
  AC --> Beans & AOP & Translets & Msg & Env

  %% Pipeline interacts with context
  Req --> Act --> TL
  TL -- uses --> Beans & Adv
  Adv -- triggers --> AOP
  Act --> Res

  %% Scheduler triggers Activities
  Sch --> AJ -->|JobActivity| Act

  %% Styling
  classDef core stroke:#2a4b8d,stroke-width:1px;
  classDef pipe stroke:#aa7a00,stroke-width:1px;
  classDef adapt stroke:#1e7f5c,stroke-width:1px;
  classDef ext stroke:#5a3e9b,stroke-width:1px;

  class DCS,AC,Beans,AOP,Translets,Msg,Env core
  class Req,Act,TL,Adv,Res pipe
  class WA,SA,DA,EA adapt
  class Sch,AJ ext
```

## 4. Simplified Pipeline View

A streamlined diagram focusing on the core request processing flow, abstracting away secondary details. It presents the four foundational pillars (`Entrypoints` → `Execution Activities` → `Request Pipeline` → `Core Context`), allowing developers to build an intuitive mental model of Aspectran's request-response lifecycle.

```mermaid
flowchart LR
  subgraph Entrypoints[Entrypoints]
    HTTP[HTTP]
    CLI[Shell]
    DTRIG[Daemon Trigger]
    EMB[Embedded API]
  end

  subgraph Adpt[Execution Activities]
    WA["ServletWeb / Netty / TowActivity"]
    DA[DaemonActivity]
    SA[ShellActivity]
    EA[AspectranActivity]
  end

  subgraph Pipe[Request Pipeline]
    Req[RequestAdapter]
    Act[Activity]
    TL[Translet Execution]
    Adv[Advice]
    Res[ResponseAdapter]
  end

  subgraph Ctx[Core Context]
    Beans[Beans]
    AOP[AOP]
    EL[AsEL]
    Sess[SessionMgr]
    Sch[Scheduler]
  end

  HTTP --> WA
  CLI --> SA
  DTRIG --> DA
  EMB --> EA

  WA & SA & DA & EA --> Req

  Req --> Act --> TL

  TL -- uses --> Beans & EL & Sess & Sch
  TL -- triggers --> Adv
  Adv --> AOP
  Act --> Res
```

## 5. Core Concept Map

A structured map visualizing the five foundational pillars of Aspectran (`Activity`, `Translet`, `Bean`, `Action`, `Aspect`) alongside the presentation tier (`Template / View`), highlighting their relationships and individual responsibilities.

*   **Activity**: The execution engine and lifecycle management context for every request.
*   **Translet**: The declarative blueprint specifying request processing rules.
*   **Bean**: Components whose lifecycles and dependency graphs are managed by the IoC/DI container.
*   **Action**: Concrete business logic units executed in sequence or conditionally within a Translet.
*   **Aspect**: Modular cross-cutting concern logic applied transparently across Activities and Beans.
*   **Template / View**: The output tier that dynamically renders action results for presentation.

```mermaid
flowchart TB
  A[Aspectran Core Concepts]

  A --> ACT[Activity]
  ACT --> ACT1[Execution engine for all requests]
  ACT --> ACT2[Request lifecycle management context]
  ACT --> ACT3[Unified handling across Web, Shell, Daemon, etc.]

  A --> TR[Translet]
  TR --> TR1["Processing rule blueprint (request, response, actions, etc.)"]
  TR --> TR2[Referenced & executed by Activity]
  TR --> TR3[Reusable unit of service]

  A --> BEAN["Bean (IoC/DI)"]
  BEAN --> BEAN1[Lifecycle managed by container]
  BEAN --> BEAN2["Dependency Injection (DI)"]
  BEAN --> BEAN3[Scopes: singleton, prototype, request, session]

  A --> ACTN[Action]
  ACTN --> ACTN1[Rules defined as steps inside a Translet]
  ACTN --> ACTN2[Executes business logic]
  ACTN --> ACTN3["Drives follow-up steps & view rendering via hierarchical results"]

  A --> ASP["Aspect (AOP)"]
  ASP --> ASP1["Separates cross-cutting concerns (logging, transactions, security)"]
  ASP --> ASP2[Optimized AOP proxy performance]
  ASP --> ASP3[Supports asynchronous execution]

  A --> TPL[Template / View]
  TPL --> TPL1[Renders Translet processing results]
  TPL --> TPL2[Supports FreeMarker, Pebble, Thymeleaf, JSP, etc.]
  TPL --> TPL3[Builds dynamic UI/UX responses]

  ACT -- references --> TR
  TR -- execution plan --> ACTN
  ACTN -- injects / invokes --> BEAN
  ASP -- applies to --> ACT
  ASP -- applies to --> BEAN
  ACTN -- delivers results --> TPL

  classDef concept stroke:#ff5544,stroke-width:3px
  class ACT,TR,BEAN,ACTN,ASP,TPL concept
```

## 6. Core Package Relationships

Shows package-level dependency hierarchies and runtime interactions among primary classes. Upper execution environment modules (`daemon`, `shell`, `web`, `embed`) bind to the core engine through `core.service`, which coordinates the scheduler (`core.scheduler`), activity (`core.activity`), and context (`core.context`) packages.

*   `CoreService` creates `Activity` instances to process requests.
*   `Activity` utilizes `ActivityContext` resources to execute configured `Translet`s.

```mermaid
graph TD
  subgraph ExecEnv [Execution Environments]
    direction LR
    DAEMON[com.aspectran.daemon]
    SHELL[com.aspectran.shell]
    WEB[com.aspectran.web]
    EMBED[com.aspectran.embed]
  end

  subgraph CorePkgs [Core Packages]
    direction TB
    CORE_SVC[com.aspectran.core.service]
    CORE_SCH[com.aspectran.core.scheduler]
    CORE_ACT[com.aspectran.core.activity]
    CORE_CTX[com.aspectran.core.context]
  end

  DAEMON & SHELL & WEB & EMBED --> CORE_SVC

  CORE_SVC --> CORE_SCH
  CORE_SVC --> CORE_ACT
  CORE_SVC --> CORE_CTX
  CORE_SCH --> CORE_ACT
  CORE_SCH --> CORE_CTX
  CORE_ACT --> CORE_CTX

  subgraph KeyClasses [Key Class Interactions]
    direction LR
    cs[CoreService]
    act[Activity]
    tr[Translet]
    ac[ActivityContext]

    cs -- creates --> act
    act -- executes --> tr
    act -- uses --> ac
  end

  CORE_SVC -.-> cs
  CORE_ACT -.-> act & tr
  CORE_CTX -.-> ac

  class DAEMON,SHELL,WEB,EMBED,CORE_SVC,CORE_SCH,CORE_ACT,CORE_CTX pkg
```

## 7. Request Lifecycle Sequence

A step-by-step sequence diagram tracing chronological interactions among major components from initial request arrival to final response delivery:

1.  **Request Entry (Steps 1–3)**: The client request arrives at the execution adapter (Web/Shell, etc.), requests activity processing from CoreService, and initializes an `Activity` instance.
2.  **Rule Resolution & Execution (Steps 4–5)**: The `Activity` resolves the matching `Translet` rule for the request path and initiates execution.
3.  **Action & Bean Invocation (Steps 6–9)**: Actions defined within the Translet execute, invoking business bean methods and aggregating execution results (`ActionResult`).
4.  **Response & View Dispatching (Steps 10–12)**: When response dispatching (`dispatch`) is configured, control passes to `ViewDispatcher` to select and execute the appropriate template engine (when data serialization is configured, `TransformResponse` serializes to JSON/XML/APON).
5.  **Completion & Response (Steps 13–15)**: Upon translet completion, the `Activity` finalizes the response and delivers it back to the client via the adapter.

```mermaid
sequenceDiagram
    autonumber

    actor Client
    participant Adapter as "Execution Adapter<br>(Web/Shell...)"
    participant CoreService as "Core Service"
    participant Activity as "Activity"
    participant Translet as "Translet"
    participant Action as "Action"
    participant Bean as "Business Bean"
    participant ViewDispatcher as "View Dispatcher"

    Client->>Adapter: Request
    Adapter->>CoreService: Request activity execution
    CoreService->>Activity: Create & initialize Activity
    
    activate Activity
    Activity->>Activity: Resolve Translet for request
    Activity->>+Translet: Execute Translet
    
    Translet->>+Action: Execute Actions
    Action->>+Bean: Invoke business logic
    Bean-->>-Action: Return business logic result
    Action-->>-Translet: Return Action result (ActionResult)
    
    alt When view rendering is required (dispatch)
        Translet->>+ViewDispatcher: Delegate view rendering
        ViewDispatcher->>ViewDispatcher: Select & execute template engine
        ViewDispatcher-->>-Translet: Return rendered view (response)
    end
    
    Translet-->>-Activity: Translet execution completed
    
    Activity->>Adapter: Build final response
    deactivate Activity
    
    Adapter->>Client: Deliver final response
```

## 8. Bean Lifecycle & Scopes

Details how the Aspectran IoC container creates, manages, and destroys Beans, outlining scope lifecycle policies across the application lifetime:

*   **Application Startup**: During container boot, bean definitions and metadata are registered via XML, APON configuration files, and annotation-driven component scanning.
*   **Singleton Bean Lifecycle**: Singleton beans progress through `Instantiation` → `Dependency Injection (DI)` → `Initialization Callbacks (InitializableBean, @Initialize)` and remain available for reuse throughout the runtime.
*   **Application Runtime Scopes**:
    *   `request` scope: Created when an `Activity` starts and destroyed when the request completes.
    *   `session` scope: Created alongside user sessions and destroyed when sessions expire.
    *   `prototype` scope: Instantiated anew each time requested from the container.
*   **Application Shutdown**: On shutdown signals, `Destruction Callbacks (DisposableBean, @Destroy)` execute to cleanly release managed resources.

```mermaid
graph TD
    subgraph "Application Startup"
        A[Application Startup] --> B{IoC Container Init};
        B --> C["Scan Bean Metadata<br>(XML/APON) and<br>Auto Component Scan"];
    end

    subgraph "Singleton Bean Lifecycle"
        C --> D{Create Singleton Beans};
        D --> E["1. Instantiation"];
        E --> F["2. Dependency Injection (DI)"];
        F --> G["3. Execute Init Callbacks<br>(e.g., InitializableBean, @Initialize)"];
        G --> H((Ready for Use));
    end

    subgraph "Application Runtime"
        H --> I{Application Running};
        I -- "On Request" --> J{"'request' scoped beans<br>created & destroyed"};
        I -- "On Session" --> K{"'session' scoped beans<br>created & destroyed"};
        I -- "On Invocation" --> L{"'prototype' scoped beans<br>created (destruction not managed)"};
    end

    subgraph "Application Shutdown"
        I --> M{Application Shutdown};
        M --> N["4. Execute Destroy Callbacks<br>(e.g., DisposableBean, @Destroy)"];
        N --> O((Singleton Beans Destroyed));
    end

    style H stroke:#155724
    style O stroke:#721c24
```

## 9. AOP Mechanism

A sequence diagram detailing how Aspectran's AOP proxy intercepts method invocations to transparently inject cross-cutting concerns (e.g., transactions, logging, security). It comprehensively depicts both the normal execution path and the exception handling (Exception Thrown) flow.

### Execution Flow Overview

1.  **Pre-Processing (Before Advice)**: When a client calls a target bean, the dynamic proxy intercepts the invocation and executes matching `Before` advice on the Aspect first (e.g., initiating transactions, validating parameters, logging request start).
2.  **Target Method Execution**: Upon successful pre-processing, the proxy delegates execution to the actual target bean method to perform core business logic.
3.  **Branch 1: Normal Execution (Normal Flow)**
    *   **After Advice**: When business logic completes successfully, `After` advice executes to perform post-processing tasks or commit transactions.
    *   **Finally Advice**: Always executes regardless of success or failure to safely release managed resources (e.g., closing database sessions).
    *   The final result returns to the client.
4.  **Branch 2: Exception Handling (Exception Thrown Flow)**
    *   **After Skipped**: If an exception occurs during business logic execution, `After` advice is immediately skipped.
    *   **Thrown Advice**: Runs **before the Finally stage** to safely handle transaction rollbacks, log error details, and issue administrative alerts while resources remain open.
    *   **Finally Advice**: Runs after rollback handling to ensure database connections and session resources are reliably closed.
    *   Propagates the exception up the call stack (Exception Re-throw) or returns a designated error response.

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Proxy as "AOP Proxy"
    participant Aspect as "Aspect"
    participant Target as "Target Bean"

    Client->>Proxy: Method Call
    activate Proxy
    Proxy->>Aspect: Execute Before Advice
    note right of Aspect: Pre-processing logic (e.g., start transaction, validation, logging)
    
    Aspect->>Target: Invoke original method
    note right of Target: Execute core business logic
    
    alt Normal Execution Flow
        Target-->>Aspect: Return business logic result
        Aspect->>Aspect: Execute After Advice
        note right of Aspect: Post-processing logic (e.g., commit transaction, format result)
        Aspect->>Aspect: Execute Finally Advice
        note right of Aspect: Resource cleanup (e.g., close session/connection)
        Aspect-->>Proxy: Return final result
        Proxy-->>Client: Return final result
    else Exception Thrown Flow
        Target-->>Aspect: Exception Thrown
        note over Aspect: After Advice is skipped
        Aspect->>Aspect: Execute Thrown Advice
        note right of Aspect: Exception handling (e.g., rollback transaction, error logging)
        Aspect->>Aspect: Execute Finally Advice
        note right of Aspect: Resource cleanup (e.g., safe close of connection/session after rollback)
        Aspect-->>Proxy: Propagate exception or return error response
        Proxy-->>Client: Propagate exception or return error response
    end
    deactivate Proxy
```

These diagrams will be a useful guide to understanding Aspectran's design philosophy and internal workings, serving as a dependable reference for architecting robust, scalable systems.
