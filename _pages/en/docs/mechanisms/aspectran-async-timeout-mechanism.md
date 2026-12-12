---
title: "Deep Dive into Asynchronous Request Processing and Execution Timeout Mechanisms"
subheadline: Mechanisms
mermaid: true
---

Aspectran allows individual translets to declare **asynchronous execution (`async`)** and **request execution timeouts (`timeout`)** via request mapping annotations (`@Request`, `@RequestToGet`, `@RequestToPost`, etc.) and [`TransletRule`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/rule/TransletRule.java).

This document provides an in-depth analysis of how `async` and `timeout` configurations are interpreted by the core execution engine ([`CoreActivity`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/CoreActivity.java)) and orchestrated across Aspectran's three web runtimes (**Servlet**, **Netty**, and **Undertow**)—covering thread models, atomic race prevention, unified `504 Gateway Timeout` responses, AOP exception handling, resource cleanup, and streaming (`SseEmitter`) handoff.

## 1. Core Design Principles and the Timeout-First Model

### 1.1. Semantics of `async` and `timeout`

Request mapping annotations ([`@Request`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/annotation/Request.java)) and XML/APON `<translet>` definitions expose two properties:

*   **`async`** (`boolean`, default `false`): In Servlet environments, specifies whether to detach request execution from the synchronous container thread using `AsyncContext.start(...)`. Because Netty and Undertow dispatch every incoming request onto worker thread pools or virtual threads at the front-end handler (`NettyHttpHandler`, `LightRequestHandler`), `async` primarily governs Servlet execution behavior.
*   **`timeout`** (`long`, default `-1L`): Specifies the maximum execution time in milliseconds allowed for processing a single request. `TransletRule.getTimeout()` is interpreted as follows:
    *   `null` or `< 0`: No execution timeout configured (defers to the server or container default)
    *   `0L`: Explicitly unlimited (no timeout)
    *   `> 0L`: Triggers a request execution timeout after the specified number of milliseconds

### 1.2. Timeout-First Policy

Historically, `timeout` was only honored in Servlet environments when `async = true` was also specified. To guarantee identical behavior across all runtimes, Aspectran now enforces a **timeout-first policy**:

*   **Servlet (`DefaultServletWebService`)**: Enters `asyncPerform()` automatically whenever `activity.isAsync()` is `true` **or whenever `timeout > 0L` is configured** (for non-streaming endpoints), provided `request.isAsyncSupported()` is `true`. In other words, declaring `@RequestToGet(value = "/heavy", timeout = 3000)` works even without `async = true`. If `timeout > 0L` is set on a Servlet/filter chain where `asyncSupported` is `false`, a warning is logged and execution falls back to the synchronous path.
*   **Netty (`DefaultNettyService`) / Undertow (`DefaultTowService`)**: Always arms a request execution timeout timer whenever `timeout > 0L`, regardless of `async`.

### 1.3. Socket Idle Timeout vs. Request Execution Timeout

Container-level idle settings such as Netty's `NettyIdleStateHandler` (`idleTimeout`) or Undertow's `TowOptions.IDLE_TIMEOUT` monitor **socket I/O inactivity**, not **individual Translet (Action) execution time**.

*   If an Action blocks on an external API call or database lock and triggers a socket idle timeout, the TCP connection drops abruptly without an HTTP `504` response or AOP exception handling.
*   Over multiplexed HTTP/2 connections, socket-level idle timers cannot isolate a single slow stream while other streams remain active on the same connection.
*   Consequently, per-request execution timeouts are managed independently at the service layer (`DefaultServletWebService`, `DefaultNettyService`, `DefaultTowService`) for each `Activity`.

### 1.4. Runtime Implementation Comparison

| Aspect | Servlet ([`DefaultServletWebService`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/service/DefaultServletWebService.java)) | Netty ([`DefaultNettyService`](https://github.com/aspectran/aspectran/blob/master/with-netty/src/main/java/com/aspectran/netty/service/DefaultNettyService.java)) | Undertow ([`DefaultTowService`](https://github.com/aspectran/aspectran/blob/master/with-undertow/src/main/java/com/aspectran/undertow/service/DefaultTowService.java)) |
| :--- | :--- | :--- | :--- |
| **Entry & Dispatch** | Calls `asyncPerform()` when `(isAsync() \|\| (hasTimeout && !declaredStreaming)) && request.isAsyncSupported()` | `NettyHttpHandler` dispatches all requests to `requestExecutor` | Calls `exchange.dispatch(SameThreadExecutor.INSTANCE, ...)` when `timeout > 0L` to take ownership of `endExchange()` |
| **Timer Mechanism** | `AsyncContext.setTimeout(timeout)` + `AsyncListener#onTimeout` | `ctx.executor().schedule(..., timeout, MILLISECONDS)` (EventLoop) | `exchange.getIoThread().executeAfter(..., timeout, MILLISECONDS)` (I/O Thread) |
| **Response Ownership** | `AtomicBoolean responseHandled` + `AtomicBoolean completed` | `NettyActivity.tryMarkResponseCommitted()` (`AtomicBoolean`) | `TowActivity.tryMarkResponseCommitted()` (`AtomicBoolean`) |
| **HTTP Timeout Response** | `504 Gateway Timeout` if uncommitted + `asyncContext.complete()` | `504 Gateway Timeout` if uncommitted (`Connection: close` on HTTP/1.1 only) | `504 Gateway Timeout` if `!exchange.isResponseStarted()`, else closes connection/stream |
| **Worker Thread Interrupt** | `workerThread.interrupt()` + `Thread.interrupted()` cleanup | `workerThread.interrupt()` (skipped if EventLoop) + `Thread.interrupted()` cleanup | `workerThread.interrupt()` (skipped if I/O thread) + `Thread.interrupted()` cleanup |
| **Streaming Handoff** | Declared `ResponseType.STREAM` defers `startAsync()` & timeout to `openStream()` | Guarded by `!activity.isStreaming()` in timer callback | Guarded by `!activity.isStreaming()` in timer callback |

## 2. Core Execution Engine Mechanisms (`aspectran-core`)

### 2.1. Metadata Retention in `CoreActivity` and `forward()` Protection

During `CoreActivity#prepare(String, MethodType, TransletRule)`, the `async` and `timeout` settings from `TransletRule` are stored on the `CoreActivity`.

A critical detail is **preserving the entry translet's timeout across internal forwards (`ForwardResponse`)**. When `CoreActivity#forward()` recursively calls `prepare()` and `perform()` on the target translet, `forwarding` is `true`:

```java
if (!forwarding) {
    this.async = transletRule.isAsync();
    this.timeout = transletRule.getTimeout();
}
```

Because of this `if (!forwarding)` guard, forwarding to a target translet without its own timeout never overwrites the original entry translet's `async` or `timeout` metadata.

### 2.2. Full `perform()` Boundary Model

Rather than timing only `produce()`, Aspectran enforces the request execution timeout across the **entire `perform()` lifecycle** (`before` -> `produce()` -> `response()` -> recursive `forward()` -> `after`/`finally` -> `finish().commit()`). Three architectural constraints motivate this unified boundary:

1.  **Template Rendering and Serialization Cost**: Actual view rendering (`DispatchResponse`) and JSON/XML serialization (`TransformResponse`) occur inside `response()`, not `produce()`. Heavy serialization loops or lazy-loading persistence queries triggered during rendering must remain within the request timeout budget.
2.  **Single Budget Across Recursive `forward()`**: Because `forward()` calls `perform()` recursively, arming a single timer at the service layer keeps the total end-to-end execution budget consistent without creating nested or conflicting timers.
3.  **Streaming Flush Behavior During `response()`**: While `NettyResponseAdapter` buffers response bytes in a `ByteBuf` until `finish().commit()`, `HttpServletResponseAdapter` and `TowResponseAdapter` write directly to container streams that can flush to the socket inside `response()` once buffers fill. Covering the entire `perform()` flow matches Servlet's `AsyncContext.setTimeout()` boundary 100%.

### 2.3. `ActivityTimeoutException` and AOP Lifecycle Guarantees

When a timeout timer expires, the service layer:

1.  Calls `activity.markTimedOut(msg)`, setting the `volatile boolean timedOut` flag and creating an [`ActivityTimeoutException`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ActivityTimeoutException.java) instance on `AbstractActivity`.
2.  Invokes `workerThread.interrupt()` so `Thread.sleep`, `LockSupport`, `BlockingQueue`, and interrupt-aware HTTP/DB drivers wake up and abort early.

However, if application code catches and swallows `InterruptedException` inside an Action and returns normally, leaving it unchecked could allow `executeAfterAdvices()` (such as committing a database transaction) to run even after the client received a `504` timeout.

To prevent this, `CoreActivity#perform()` invokes `checkTimedOut()` at every pipeline boundary:

```mermaid
flowchart TD
    Start["Enter perform()"] --> Parse["parseRequest()"]
    Parse --> C1{"checkTimedOut()"}
    C1 -- "OK" --> Before["executeBeforeAdvices()"]
    Before --> C2{"checkTimedOut()"}
    C2 -- "OK" --> Produce["produce() (Action execution)"]
    Produce --> C3{"checkTimedOut()"}
    C3 -- "OK" --> Resp["response() (View / Transform)"]
    Resp --> C4{"checkTimedOut()"}
    C4 -- "OK" --> Fwd["forward() (if applicable)"]
    Fwd --> C5{"checkTimedOut()"}
    C5 -- "OK" --> After["executeAfterAdvices() (e.g., DB Commit)"]

    C1 & C2 & C3 & C4 & C5 -- "isTimedOut()" --> ThrowTimeout["Throw ActivityTimeoutException"]
    ThrowTimeout --> Catch["catch (Exception) -> setTimeoutRaisedException()"]
    Catch --> Thrown["processExceptionRules() (THROWN advice, e.g., DB Rollback)"]
    Thrown --> Finally["executeFinallyAdvices() (Resource cleanup)"]
    Finally --> HandleEx["handleRaisedException() (Skip error view if isTimedOut)"]
    HandleEx --> Finish["finish() (Clean RequestScope/files, skip commit())"]
```

*   **Blocking `after` Advice**: Even if an Action swallows `InterruptedException`, the immediately following `checkTimedOut()` throws `ActivityTimeoutException`, preventing `executeAfterAdvices()` from executing.
*   **Consistent `thrown` & `finally` Execution**: In the `catch` block, whenever `isTimedOut()` is `true`, `setTimeoutRaisedException()` normalizes the raised exception to `ActivityTimeoutException` regardless of what exception emerged. This guarantees that `@ExceptionThrown(ActivityTimeoutException.class)` rules, transaction rollback advice, and `executeFinallyAdvices()` execute consistently across all runtimes.
*   **Suppressing Duplicate Commits**: Both `handleRaisedException()` and `finish()` check `isTimedOut()` so they skip error view rendering and `getResponseAdapter().commit()`, while still destroying `RequestScope` beans and cleaning up temporary upload files (`cleanupFileParameters()`).

### 2.4. Coordination with Streaming Responses (`ResponseType.STREAM` / `SseEmitter`)

Long-lived streaming responses ([`StreamingResponse`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/response/stream/StreamingResponse.java)) integrate cleanly with request timeouts through two rules:

1.  **Timeout Fallback**: `StreamingResponse#respond(Activity)` passes `StreamingResponder.getTimeout()` to `ResponseAdapter#openStream(timeout)` when explicitly set; when `null`, it falls back to `activity.getTimeout()` (`TransletRule.getTimeout()`). Thus, returning `new SseEmitter()` on `@RequestToGet(value = "/sse", timeout = 30000)` applies the 30-second stream timeout uniformly across Servlet, Netty, and Undertow.
2.  **Execution Timer Disarming**: Once `openStream()` succeeds and `activity.isStreaming()` becomes `true`, any pending request execution timeout callback (`onTimeout`, `handleExecutionTimeout`) is neutralized by `!activity.isStreaming()`, handing timeout control over to the `ResponseStream` stream timer.

## 3. Runtime-Specific Execution and Concurrency Control

### 3.1. Servlet Runtime (`DefaultServletWebService`)

`DefaultServletWebService` uses Servlet `AsyncContext` and `AsyncListener` to manage asynchronous execution and timeouts:

1.  **Separating Declared Streaming Endpoints**: Endpoints declared with `ResponseType.STREAM` (`declaredStreaming`) open `AsyncContext` and configure the stream timeout inside `HttpServletResponseAdapter#openStream()` before the container dispatch returns. Because containers such as Jetty 12 do not reschedule an initial `AsyncContext` timer if `setTimeout()` is called again after `ServletChannelState.unhandle()`, `service()` intentionally avoids pre-entering `asyncPerform()` when `declaredStreaming` is `true`.
2.  **Triple Atomic Guards (`workerThreadRef`, `responseHandled`, `completed`)**:
    *   `AsyncListener#onTimeout`, `AsyncListener#onError`, and the worker runnable inside `asyncContext.start(...)` can race concurrently.
    *   `onTimeout` proceeds only if `!activity.isStreaming() && responseHandled.compareAndSet(false, true)` succeeds, marking `activity.markTimedOut(...)`, interrupting `workerThread`, sending `HttpServletResponse.SC_GATEWAY_TIMEOUT` (`504`) if `!response.isCommitted()`, and calling `asyncEvent.getAsyncContext().complete()` once under `completed.compareAndSet(false, true)`.
    *   Explicitly calling `complete()` in `onTimeout` is essential; otherwise, the Servlet specification causes the container to emit a generic HTTP `500` error.
    *   When a delayed worker exits `asyncContext.start(...)`, its `finally` block clears the interrupt flag via `Thread.interrupted()` and only calls `completeAsyncContext()` if `!activity.isStreaming()` and `completed.compareAndSet(false, true)` succeeds.

### 3.2. Netty Runtime (`DefaultNettyService` + `NettyResponseAdapter`)

Because `NettyHttpHandler` dispatches every request onto `requestExecutor`, `DefaultNettyService#perform()` schedules the timeout check directly on the Netty channel's EventLoop (`ctx.executor()`):

```mermaid
sequenceDiagram
    participant E as EventLoop (ctx.executor)
    participant W as Worker Thread (requestExecutor)
    participant A as NettyActivity / NettyResponseAdapter

    E->>W: processRequest()
    W->>W: activity.prepare() (timeout > 0)
    W->>E: schedule(handleExecutionTimeout, timeout ms)
    W->>W: activity.perform()

    alt Normal completion wins
        W->>A: tryMarkResponseCommitted() (CAS: false -> true)
        W->>E: timeoutFuture.cancel(false)
        A-->>E: writeAndFlush(FullHttpResponse)
        W->>W: finally: request.release()
    else Timeout expires first
        E->>A: !activity.isStreaming() && tryMarkResponseCommitted()
        E->>A: activity.markTimedOut(...)
        E->>W: workerThread.interrupt()
        E-->>E: writeAndFlush(504 Gateway Timeout)
        W->>W: finally: Thread.interrupted(), releaseBuffer()
        W->>W: NettyHttpHandler finally: request.release()
    end
```

1.  **Atomic Commit Ownership**: `NettyActivity` and `NettyResponseAdapter` share a single `AtomicBoolean responseCommitted` (`tryMarkResponseCommitted()`), ensuring that normal `commit()`, `openStream()`, `sendError()`, and `handleExecutionTimeout()` never write competing responses.
2.  **`ByteBuf` and `FullHttpRequest` Leak Prevention**:
    *   If a worker thread times out after writing partial data into `NettyResponseAdapter`'s internal buffer and skips `commit()`, `releaseBuffer()` runs in `perform()`'s `finally` block to release the uncommitted `ByteBuf` via `ReferenceCountUtil.safeRelease()`.
    *   The timeout task never touches or releases `FullHttpRequest`; `request.release()` remains exclusively in `NettyHttpHandler#processRequest()`'s `finally` block so double-release (`IllegalReferenceCountException`) cannot happen.
3.  **HTTP/2 Connection Preservation**: When sending `504`, `sendError()` sets `Connection: close` only for HTTP/1.1 requests and omits it on `Http2StreamChannel` so multiplexed HTTP/2 connections remain intact.

### 3.3. Undertow Runtime (`DefaultTowService` + `TowResponseAdapter`)

In Undertow, `Connectors.executeRootHandler()` automatically invokes `exchange.endExchange()` as soon as `LightRequestHandler#handleRequest()` returns if `exchange.isDispatched()` is `false`. `DefaultTowService` coordinates three safeguards to handle timeouts safely:

1.  **Decoupling Lifecycle with `SameThreadExecutor`**:
    ```java
    if (timeout != null && timeout > 0L) {
        exchange.dispatch(SameThreadExecutor.INSTANCE, () -> performWithTimeout(activity, timeout));
    }
    ```
    This marks the exchange as dispatched (preventing premature automatic `endExchange()`) while running `performWithTimeout()` inline on the current worker thread without an extra thread hop.
2.  **I/O Thread Timer and Atomic Ownership**: `exchange.getIoThread().executeAfter(...)` schedules `handleExecutionTimeout()`, which races cleanly against normal completion (`endExchangeSafely()` when `!activity.isStreaming() && !timedOut.get()`) via `TowActivity#tryMarkResponseCommitted()`.
3.  **Started-Response Handling and Blocking Exchange Safety**:
    *   If `!exchange.isResponseStarted()`, the timeout handler writes `HttpStatus.GATEWAY_TIMEOUT` (`504`) and ends the exchange.
    *   If the Action already overflowed the output buffer so headers/body bytes went out (`exchange.isResponseStarted()`), status codes can no longer be changed; instead, `IoUtils.safeClose(exchange.getConnection())` aborts the connection (or HTTP/2 stream).
    *   If the exchange entered blocking mode (`exchange.isBlocking()`, such as while reading a POST body), calling `endExchange()` from the I/O thread would throw Undertow's `blockingIoFromIOThread` error. Therefore, `finishExchangeFromTimeout()` offloads `endExchangeSafely()` to `exchange.getConnection().getWorker()`.

## 4. Development and Operational Considerations

*   **Enable `asyncSupported` in Servlet Deployments**: Any endpoint using `timeout > 0L` on Servlet runtimes (Undertow Servlet mode, Jetty, etc.) requires `asyncSupported = true` on `WebActivityServlet` and every Servlet filter in its chain (such as `WebActivityFilter`).
*   **Handling Timeout Exceptions in AOP**: Use `@ExceptionThrown(ActivityTimeoutException.class)` for custom timeout cleanup or auditing. Because the timeout timer has already claimed response ownership and sent `504`, avoid attempting to write a response body from exception handlers when `isTimedOut()` is `true`.
*   **Write Interrupt-Cooperative Code**: In long-running loops or blocking operations, checking `Thread.currentThread().isInterrupted()` and propagating `InterruptedException` (or exiting early) ensures worker threads release promptly on timeout.
*   **Timeout Precedence on Streaming Endpoints**: Endpoints returning `SseEmitter` are governed by stream timeouts (`SseEmitter(timeout)` > `@Request(timeout = ...)` > `web.sse.defaultTimeout`), so long-lived SSE streams should explicitly specify `new SseEmitter(0L)` or a sufficiently large timeout.
