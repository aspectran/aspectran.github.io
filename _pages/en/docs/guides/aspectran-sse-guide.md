---
title: "Aspectran SSE (Server-Sent Events) Guide"
subheadline: Core Guides
---

Aspectran includes built-in **Server-Sent Events (SSE)** support so applications can reliably push one-way, real-time event streams to clients. Aspectran's SSE architecture is built on a **protocol-neutral streaming SPI** independent of any Servlet-specific API, allowing the exact same application code to run across **Servlet**, **Undertow (Aspectow Enterprise)**, and **Netty (Aspectow Edge)** runtimes.

This guide covers everything needed to build production-grade SSE endpoints with Aspectran, including sending events with `SseEmitter`, formatting and JSON serialization rules in `SseEventBuilder`, grouping and broadcasting with `SseEmitterGroup`, context-scoped `SseEmitterRegistry` management and `web.sse` configuration, **decoupling SSE streaming from HTTP session lifecycles**, runtime-specific behavior, and graceful shutdown draining.

## 1. Architecture and Core Components

Aspectran's SSE support is organized into three layers: the public SSE API used by application developers, the internal registry integrated into the web service lifecycle, and the core streaming SPI that abstracts server-specific output channels.

```
[Application Controller / Service]
  ├─ SseEmitter          (Per-stream control and event transmission)
  ├─ SseEventBuilder     (SSE frame formatting and JSON serialization)
  └─ SseEmitterGroup<K>  (Key-based grouping and multi-target broadcast)
          │
          ▼
[Core Streaming SPI (com.aspectran.core.activity.response.stream)]
  ├─ StreamingResponder  (Contract for long-lived streaming responses)
  ├─ StreamingResponse   (Execution engine for ResponseType.STREAM)
  └─ ResponseStream      (Thread-safe runtime output channel abstraction)
          │
          ▼
[WebService & Runtime Adapters]
  ├─ AbstractWebService / SseEmitterRegistry  (Capacity limits, shared heartbeat, graceful shutdown)
  └─ HttpServletResponseAdapter / TowResponseAdapter / NettyResponseAdapter
```

### 1.1. Core Streaming SPI (`com.aspectran.core.activity.response.stream`)

*   **`StreamingResponder`**: Contract interface for objects returned by action methods to produce a long-lived streaming response. It defines `getTimeout()`, `prepare(ResponseAdapter)`, `initialize(ResponseStream)`, and `onInitError(Throwable)`.
*   **`StreamingResponse`**: The `Response` implementation for `ResponseType.STREAM`. During context initialization, `AnnotatedConfigParser` inspects action method return types and automatically registers a `StreamingResponse` rule whenever a method returns a subtype of `StreamingResponder` (such as `SseEmitter`).
*   **`ResponseStream`**: Thread-safe abstraction wrapping the server-specific output channel (Servlet `AsyncContext` + `ServletOutputStream`, Undertow `StreamSinkChannel`, or Netty `Channel`). Background threads can safely invoke `write()`, `flush()`, `complete()`, and `completeWithError()` long after the originating `Activity` finishes.

### 1.2. Public SSE API (`com.aspectran.web.sse`)

*   **`SseEmitter`**: The primary `StreamingResponder` implementation for SSE. Action methods simply create and return an `SseEmitter`, then push events asynchronously from background threads while observing completion, timeout, and error callbacks.
*   **`SseEventBuilder`** (default implementation: **`DefaultSseEventBuilder`**): Fluent builder that assembles `id:`, `event:`, `retry:`, `:comment`, and `data:` fields and encodes them into UTF-8 byte frames.
*   **`SseEmitterGroup<K>`**: Lightweight application-level utility for grouping `SseEmitter` instances by an arbitrary key `K` (such as user ID, room ID, or topic), providing single-serialization multicast/broadcast and per-key concurrency limits.

### 1.3. Framework-Managed Internal Registry (`com.aspectran.web.service`)

*   **`SseEmitterRegistry`** (default implementation: **`DefaultSseEmitterRegistry`**): Context-scoped internal registry created and lifecycle-managed exclusively by the owning `WebService`. It transparently enforces global `maxEmitters` capacity limits, runs a shared-scheduler idle heartbeat, and completes all active SSE connections (`completeAll()`) on shutdown.

> 💡 **Design Note: Role Separation Between `SseEmitterRegistry` and `SseEmitterGroup`**\
> `SseEmitterRegistry` acts as framework infrastructure owned by `WebService` to handle server-wide capacity protection, idle connection keep-alive, and graceful shutdown **automatically**. Application code never needs to instantiate or register emitters with `SseEmitterRegistry`; simply returning an `SseEmitter` from an action method is enough. Use `SseEmitterGroup<K>` only when your application needs to address or broadcast to emitters by business keys.

## 2. Creating SSE Endpoints and Using `SseEmitter`

### 2.1. Basic Endpoint Example

In Aspectran, returning `SseEmitter` from an action method automatically selects `ResponseType.STREAM`—no `@Transform` or extra response annotation is required.

```java
package com.example.app.web;

import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.annotation.RequestToGet;
import com.aspectran.web.sse.SseEmitter;

import java.io.IOException;
import java.util.Map;

@Component
@Bean
public class NotificationActivity {

    @RequestToGet("/sse/notifications")
    public SseEmitter stream() throws IOException {
        // 1. Specify timeout in ms (0 or negative = no timeout, null = server/context default)
        SseEmitter emitter = new SseEmitter(30_000L);

        // 2. Early sends before returning are buffered and flushed when the stream opens
        emitter.send(SseEmitter.event()
                .name("connected")
                .data("stream opened"));

        // 3. Push events asynchronously from a background thread (e.g., virtual thread)
        Thread.ofVirtual().start(() -> {
            try {
                for (int i = 1; i <= 5; i++) {
                    Thread.sleep(1000L);
                    emitter.send(SseEmitter.event()
                            .id(String.valueOf(i))
                            .name("message")
                            .data(Map.of("seq", i, "text", "Hello SSE")));
                }
                emitter.complete();
            } catch (Exception e) {
                emitter.completeWithError(e);
            }
        });

        return emitter;
    }

}
```

### 2.2. Internal Processing Lifecycle

When an action method returns an `SseEmitter`, `StreamingResponse.respond(Activity)` establishes the streaming channel in five steps:

1.  **Pre-Commit Capacity Check (`ResponseAdapter.prepareStream`)**: Before response headers are committed, `WebService.getSseEmitterRegistry().checkCapacity()` is invoked. If `maxEmitters` has been reached under `OverflowPolicy.REJECT`, an `IllegalStateException` is thrown before any streaming headers are sent.
2.  **Response Header Preparation (`SseEmitter.prepare`)**: Applies standard SSE headers:
    *   `Content-Type`: `text/event-stream` (`SseEmitter.TEXT_EVENT_STREAM`)
    *   Encoding: `UTF-8`
    *   `Cache-Control`: `no-cache`
    *   `X-Accel-Buffering`: `no` (prevents buffering by reverse proxies such as Nginx)
3.  **Timeout Resolution & Stream Opening (`ResponseAdapter.openStream`)**: Uses `emitter.getTimeout()`. If `null`, it falls back to `SseEmitterRegistry.getDefaultTimeout()` (`web.sse.defaultTimeout`), then `Activity.getTimeout()`, and finally the container default, and opens a `ResponseStream`.
4.  **Stream Binding & Early-Send Flush (`SseEmitter.initialize`)**: Attaches timeout, error, and close listeners to `ResponseStream`, and writes/flushes any frames buffered in `earlySendAttempts` prior to returning the emitter.
5.  **Automatic Registry Tracking (`ResponseAdapter.onStreamInitialized`)**: Calls `WebService.getSseEmitterRegistry().register(emitter)` so the emitter receives idle heartbeats and participates in graceful shutdown draining. The emitter is automatically unregistered upon completion.

### 2.3. Constructors and Timeout Semantics

| Constructor | Behavior |
| :--- | :--- |
| `new SseEmitter()` | Sets timeout to `null`. Falls back to `web.sse.defaultTimeout` -> `Activity.getTimeout()` -> container default when the stream opens. |
| `new SseEmitter(Long timeout)` | Sets an explicit timeout in milliseconds. A value of `0` or negative disables the timeout; a positive value triggers a container timeout after that duration. |

### 2.4. Sending Events (`send`)

All `send(...)` methods are thread-safe and synchronized internally. If an `IOException` occurs during write/flush, `SseEmitter` automatically calls `completeWithError(failure)` before rethrowing the exception.

*   **`send(Object object)`**: Writes `CharSequence` values as plain text `data:` lines and serializes other objects to JSON.
*   **`send(Object object, MediaType mediaType)`**: Supplies an explicit media type hint such as `MediaType.APPLICATION_JSON` or `MediaType.TEXT_PLAIN`.
*   **`send(SseEventBuilder builder)`**: Builds and sends the event constructed by the given builder.
*   **`send(Consumer<SseEventBuilder> eventConsumer)`**: Creates a builder bound to this emitter's `StringifyContext`, invokes the customizer, and sends the resulting frame.
*   **`send(byte[] frame)`**: Sends pre-encoded UTF-8 SSE frame bytes directly. Empty arrays (`length == 0`) are ignored.

> ⚠️ **Early Sends vs. Post-Completion Sends**\
> Any `send(...)` calls made before `initialize(ResponseStream)` are cloned into `earlySendAttempts` and flushed as soon as the stream opens. Calling `send(...)` after `complete()`, `completeWithError()`, timeout, or client disconnection throws `IllegalStateException("SseEmitter has already completed")`.

### 2.5. Completion, Error, and Lifecycle Callbacks

`SseEmitter` supports registering **multiple listeners** on each lifecycle callback, and guarantees that each registered callback is invoked **at most once**. If a callback is registered after the emitter has already entered that state, it is invoked immediately once.

*   **`onTimeout(Runnable callback)`**: Invoked when the stream times out.
*   **`onError(Consumer<Throwable> callback)`**: Invoked when stream initialization fails, a write error occurs, or `completeWithError(cause)` is called.
*   **`onCompletion(Runnable callback)`**: Invoked whenever the stream terminates for **any reason** (normal completion, error, timeout, or client disconnect). Use this as the primary hook for resource cleanup (stopping background loops, unsubscribing listeners, etc.).

```java
SseEmitter emitter = new SseEmitter(60_000L);
AtomicBoolean active = new AtomicBoolean(true);

emitter.onTimeout(() -> active.set(false));
emitter.onError(ex -> active.set(false));
emitter.onCompletion(() -> {
    active.set(false);
    // Clean up subscriptions or background workers
});
```

### 2.6. Per-Emitter Heartbeat Control and State Inspection

*   **`setHeartbeatEnabled(boolean)` / `isHeartbeatEnabled()`**: Enabled (`true`) by default. Call `emitter.setHeartbeatEnabled(false)` to opt a specific emitter out of framework-managed automatic heartbeats.
*   **`sendHeartbeat()` / `sendHeartbeat(byte[] frame)`**: Sends a comment heartbeat (`:\n\n` or a custom frame) manually. Unlike `send()`, this is a no-op returning `false` if the stream is uninitialized or already completed.
*   **`isInitialized()` / `isCompleted()` / `getLastSentTimeNanos()`**: Inspect whether the emitter is bound to an active stream, whether it has completed, and the `System.nanoTime()` of the last initialization or successful write.

## 3. `SseEventBuilder` and Serialization Rules

`SseEventBuilder` (implemented by `DefaultSseEventBuilder`) constructs standard W3C Server-Sent Events frames.

### 3.1. Builder Methods and Wire Format

```java
byte[] frame = SseEmitter.event()
        .id("evt-1001")
        .name("order-updated")
        .reconnectTime(5000L)
        .comment("order status changed")
        .data(orderDto)
        .build();
```

This produces the following UTF-8 SSE frame (terminated by a blank line `\n\n`):

```text
id:evt-1001
event:order-updated
retry:5000
:order status changed
data:{"orderId":1001,"status":"PAID"}

```

*   **`id(String id)`**: Emits an `id:` field, updating the client's `Last-Event-ID` value.
*   **`name(String eventName)`**: Emits an `event:` field, matched by `EventSource.addEventListener(eventName, ...)` in browsers.
*   **`reconnectTime(long reconnectTimeMillis)`**: Emits a `retry:` field instructing clients how many milliseconds to wait before reconnecting.
*   **`comment(String comment)`**: Emits one or more `:` comment lines (splitting multi-line comments automatically).
*   **`data(Object object)` / `data(Object object, MediaType mediaType)`**: Emits one or more `data:` lines for the serialized payload.
*   **`build()`**: Returns the UTF-8 encoded frame bytes terminated by a blank line, or an empty `byte[0]` if no fields were added.

### 3.2. Payload Serialization and Header Sanitization

`DefaultSseEventBuilder` uses Aspectran's built-in `JsonWriter` with zero external JSON dependencies:

1.  **JSON vs. Plain Text Resolution**:
    *   If `mediaType` is JSON (`mediaType.isJson()`) or `mediaType == null` and `object` is not a `CharSequence`, the payload is serialized to compact single-line JSON (`prettyPrint = false` by default).
    *   If `mediaType` is non-JSON (such as `MediaType.TEXT_PLAIN`) or `object` is a `CharSequence`, `object.toString()` is written directly.
2.  **Multi-Line Splitting**: Strings containing `\r\n`, `\r`, or `\n` are split across lines so every line is prefixed with `data:` (or `:` for comments).
3.  **Line-Break Injection Protection**: Line breaks (`\r`, `\n`) in `id:` and `event:` field values are stripped by `sanitizeFieldValue()` to prevent SSE protocol field injection.

### 3.3. Using `StringifyContext`

To customize JSON serialization options such as date/time formatting or `nullWritable`, configure a `StringifyContext`:

*   **Emitter-Bound Serialization (Recommended)**: Set `emitter.setStringifyContext(stringifyContext)` and send events via:
    *   `emitter.send(payload)`
    *   `emitter.send(event -> event.id("1").name("update").data(payload))`
    *   `emitter.send(emitter.createEventBuilder().name("update").data(payload))`
*   **Static Factory Overload**: When building pre-encoded frames outside an emitter instance, pass it via `SseEmitter.event(stringifyContext)`.

> ⚠️ **Watch Out When Calling Static `SseEmitter.event()`**\
> Because `SseEmitter.event()` is a `static` factory method, it has no access to an emitter instance's `stringifyContext`, and `.data(payload)` serializes to JSON immediately when called. If you configured `emitter.setStringifyContext(ctx)`, use **`emitter.send(event -> event.data(payload))`** or **`emitter.createEventBuilder()`** instead of `emitter.send(SseEmitter.event().data(payload))` so your `StringifyContext` settings are respected.

### 3.4. Reconnection Recovery with `Last-Event-ID`

When an `EventSource` client disconnects after receiving events with `id:` fields and automatically reconnects, it sends the `Last-Event-ID` HTTP request header. Because event replay depends on application-specific storage and retention rules, Aspectran does not replay events automatically; instead, it provides `SseEmitter.LAST_EVENT_ID_HEADER` (`"Last-Event-ID"`) so controllers can inspect the header consistently.

```java
@RequestToGet("/sse/events")
public SseEmitter subscribe(Translet translet) throws IOException {
    String lastEventId = translet.getRequestAdapter().getHeader(SseEmitter.LAST_EVENT_ID_HEADER);
    SseEmitter emitter = new SseEmitter(0L);

    if (lastEventId != null) {
        // Query missed events after lastEventId from your buffer or store
        for (EventRecord missed : eventStore.findAfter(lastEventId)) {
            emitter.send(e -> e.id(missed.id()).name(missed.type()).data(missed.payload()));
        }
    }
    return emitter;
}
```

## 4. Grouping and Broadcasting with `SseEmitterGroup<K>`

When your application needs to push targeted notifications to specific users or broadcast to rooms/topics, declare `com.aspectran.web.sse.SseEmitterGroup<K>` as a bean or service field.

### 4.1. Key Capabilities

*   **Automatic Cleanup & Bucket Reclamation**: Calling `add(key, emitter)` registers an `emitter.onCompletion(() -> remove(key, emitter))` hook. Closed, timed-out, or failed emitters are removed automatically, and empty key buckets (`KeyBucket`) are reclaimed immediately to prevent memory leaks.
*   **Single Serialization**: `send(key, ...)` and `broadcast(...)` evaluate the `SseEventBuilder` only once to create a shared UTF-8 `byte[]` frame and deliver those bytes to all target emitters.
*   **Partial Failure Isolation**: Delivery failure (`IOException` or `IllegalStateException`) on one emitter logs at debug level and never aborts delivery to the remaining emitters. Both `send` and `broadcast` return the `int` count of emitters that received the event successfully.

### 4.2. Per-Key Concurrency Limits (`OverflowPolicy`)

To prevent a single user or key from exhausting connections (e.g., opening too many browser tabs), you can enforce a per-key cap:

*   **`new SseEmitterGroup<>()`**: Unlimited emitters per key.
*   **`new SseEmitterGroup<>(int maxEmittersPerKey)`**: Enforces the limit using `OverflowPolicy.REJECT` (throws `IllegalStateException`).
*   **`new SseEmitterGroup<>(int maxEmittersPerKey, OverflowPolicy overflowPolicy)`**:
    *   `SseEmitterGroup.OverflowPolicy.REJECT`: Rejects the new `add()` call with an `IllegalStateException`.
    *   `SseEmitterGroup.OverflowPolicy.CLOSE_OLDEST`: Evicts and calls `complete()` on the oldest emitter for that key before adding the new one.

### 4.3. Safe Initial State Delivery with `Initializer`

If sending an initial snapshot or missed events throws an exception right after adding an emitter to a group, an unattached emitter could be left behind before the controller returns. Using `add(key, emitter, initializer)` guarantees that if the initializer fails, the emitter is removed from the group and terminated with `emitter.completeWithError(cause)` before rethrowing.

```java
@Component
@Bean
public class NotificationService {

    private final SseEmitterGroup<String> emitters =
            new SseEmitterGroup<>(5, SseEmitterGroup.OverflowPolicy.CLOSE_OLDEST);

    public SseEmitter subscribe(String userId, String lastEventId) {
        SseEmitter emitter = new SseEmitter(0L);
        return emitters.add(userId, emitter, e -> {
            e.send(builder -> builder.name("connected").data("ok"));
            if (lastEventId != null) {
                replayMissedEvents(userId, lastEventId, e);
            }
        });
    }

    public int notifyUser(String userId, String eventName, Object payload) {
        return emitters.send(userId, builder -> builder.name(eventName).data(payload));
    }

    public int broadcastNotice(Object notice) {
        return emitters.broadcast(builder -> builder.name("notice").data(notice));
    }

}
```

### 4.4. `SseEmitterGroup` API Reference

| Method | Description |
| :--- | :--- |
| `add(K key, SseEmitter emitter)` | Adds an emitter under the given key and attaches auto-removal on completion (ignores already-completed emitters). |
| `add(K key, SseEmitter emitter, Initializer<E> initializer)` | Adds the emitter and runs the initializer safely, cleaning up on failure. |
| `remove(K key, SseEmitter emitter)` | Removes the emitter from the key without completing it. |
| `send(K key, ...)` | Sends data, a `Consumer<SseEventBuilder>`, or pre-encoded `byte[]` to all emitters for `key`. |
| `broadcast(...)` | Broadcasts data, a `Consumer<SseEventBuilder>`, or pre-encoded `byte[]` to all emitters across all keys. |
| `complete(K key)` / `completeAll()` | Completes and removes all emitters for `key` or across the entire group. |
| `size()` / `size(K key)` / `isEmpty()` / `hasKey(K key)` | Inspects total or per-key active emitter counts and membership. |
| `getKeys()` / `getEmitters()` / `getEmitters(K key)` | Returns unmodifiable snapshot collections of active keys or emitters. |
| `setStringifyContext(StringifyContext)` / `createEventBuilder()` | Configures and builds shared frames using a `StringifyContext`. |

## 5. `SseEmitterRegistry` and Global `web.sse` Configuration

### 5.1. Context-Scoped Automatic Lifecycle

`AbstractWebService` instantiates and manages its own `DefaultSseEmitterRegistry` per `WebService` context (including derived contexts).

*   Only the `com.aspectran.web.service.SseEmitterRegistry` contract is exposed externally via `webService.getSseEmitterRegistry()`, while `DefaultSseEmitterRegistry` constructors and lifecycle/configuration controls remain encapsulated within `com.aspectran.web.service`.
*   When a context reloads (`restart()`), the registry stops cleanly (`completeAll()`) and restarts alongside the `WebService`.

### 5.2. Configuration in `aspectran-config.apon` (`web.sse`)

Configure context-wide SSE behavior under the `sse` block (`com.aspectran.core.context.config.WebSseConfig`) inside `web` in `aspectran-config.apon`:

```apon
web: {
    uriDecoding: utf-8
    sse: {
        enabled: true
        heartbeatInterval: 15000
        heartbeatComment: ""
        defaultTimeout: 60000
        maxEmitters: 1000
        overflowPolicy: REJECT
        asyncHeartbeat: false
    }
}
```

| Property | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | Enables automatic emitter tracking and heartbeat delivery. When `false`, capacity checks and registration are bypassed. |
| `heartbeatInterval` | `long` | `15000` (15s) | Idle threshold in milliseconds before sending a heartbeat frame. A value `<= 0` disables automatic heartbeats. |
| `heartbeatComment` | `string` | `""` (empty) | Comment text in heartbeat frames. Empty produces `:\n\n`; `"ping"` produces `:ping\n\n`. |
| `defaultTimeout` | `long` | Unset (`null`) | Context default emitter timeout in milliseconds when `SseEmitter.getTimeout()` is `null`. |
| `maxEmitters` | `int` | `0` (unlimited) | Global maximum number of concurrent emitters allowed in this `WebService` context (`<= 0` for unlimited). |
| `overflowPolicy` | `string` | `"REJECT"` | Policy when `maxEmitters` is reached (`REJECT`: throws `IllegalStateException`; `CLOSE_OLDEST`: completes and evicts the oldest emitter). |
| `asyncHeartbeat` | `boolean` | `false` (`true` by default on Servlet) | Whether to dispatch heartbeat writes asynchronously (via virtual threads unless a custom executor is set). |

### 5.3. Shared-Scheduler Idle Heartbeat Mechanism

Rather than spawning a timer thread per connection, `DefaultSseEmitterRegistry` lazily creates one shared daemon scheduler (`SseHeartbeat-<contextName>-`) per context:

1.  **Lazy Startup**: The scheduler starts only when the first emitter with `isHeartbeatEnabled() == true` is registered while `heartbeatIntervalMillis > 0`.
2.  **Adaptive Check Interval**: The tick interval is computed as `Math.clamp(heartbeatIntervalMillis / 2L, 100L, 5000L)` milliseconds (between 100 ms and 5 seconds).
3.  **Idle-Only Delivery**: On each tick, the registry compares `System.nanoTime() - emitter.getLastSentTimeNanos()`. Only initialized, active emitters that have been idle for at least `heartbeatIntervalMillis` receive a heartbeat; busy emitters skip redundant heartbeats.
4.  **Automatic Dead-Client Eviction**: If sending a heartbeat throws `IOException` or `IllegalStateException` (for example, when the client closed the socket), the emitter is completed and unregistered immediately.

## 6. Runtime Behavior and Graceful Shutdown

### 6.1. Servlet Environment (`aspectran-web-servlet`)

*   **`asyncSupported` Requirement**: `HttpServletResponseAdapter` opens the stream via `HttpServletRequest.startAsync()`. If `asyncSupported` is not enabled on `WebActivityServlet` and every Servlet filter in the request chain (`TowServlet`/`TowFilter`, `JettyServlet`/`JettyFilter`, or `web.xml`), an `IllegalStateException` is thrown.
*   **Timeout Handling on Already-Started `AsyncContext`**: When a translet declares `async="true"` or an upstream Servlet filter has already started `AsyncContext` and returned the initial dispatch to the container (`request.isAsyncStarted() == true`), some Servlet containers (such as Undertow Servlet) throw an `IllegalStateException` if `AsyncContext.setTimeout(long)` is invoked afterwards. In that situation, Aspectran honors the timeout already configured on `AsyncContext`, logs the condition at debug level instead of failing the stream, and opens the stream cleanly.
*   **Async Heartbeat Enabled by Default**: Because Servlet `OutputStream` writes are blocking I/O, `AbstractServletWebService` defaults `asyncHeartbeat` to `true` (unless explicitly configured in `web.sse.asyncHeartbeat`) so a slow client cannot stall the shared heartbeat scheduler thread.

**Undertow Servlet Context (`TowServlet`) Example:**

```xml
<bean class="com.aspectran.undertow.server.servlet.TowServlet">
    <argument>webActivityServlet</argument>
    <argument>com.aspectran.web.servlet.WebActivityServlet</argument>
    <property name="mappings" type="array">
        <value>/</value>
    </property>
    <property name="loadOnStartup" valueType="int">1</property>
    <property name="asyncSupported" valueType="boolean">true</property>
</bean>
```

**Jetty Servlet Context (`JettyServlet`) Example:**

```xml
<bean class="com.aspectran.jetty.server.servlet.JettyServlet">
    <argument>webActivityServlet</argument>
    <argument>com.aspectran.web.servlet.WebActivityServlet</argument>
    <property name="mappings" type="array">
        <value>/</value>
    </property>
    <property name="initOrder" valueType="int">1</property>
    <property name="asyncSupported" valueType="boolean">true</property>
</bean>
```

> 💡 **Using Servlet Filters**\
> If your deployment routes requests through `WebActivityFilter` or other Servlet filters (`TowFilter`, `JettyFilter`, or `<filter>` in `web.xml`), you must also set `asyncSupported` to `true` on those filters.

**External Servlet Container (`web.xml`) Example:**

```xml
<servlet>
    <servlet-name>webActivityServlet</servlet-name>
    <servlet-class>com.aspectran.web.servlet.WebActivityServlet</servlet-class>
    <load-on-startup>1</load-on-startup>
    <async-supported>true</async-supported>
</servlet>
<servlet-mapping>
    <servlet-name>webActivityServlet</servlet-name>
    <url-pattern>/</url-pattern>
</servlet-mapping>
```

### 6.2. Undertow Environment (`aspectran-with-undertow`)

*   **Non-Blocking Channel Streaming**: `TowResponseAdapter` uses `TowResponseStream`, backed by Undertow's non-blocking `StreamSinkChannel` write/drain model.
*   **Pre-Drain Integration**: During `AbstractTowServer.shutdown()`, right after `GracefulShutdownHandler` begins rejecting new requests and **before** `awaitShutdown()` blocks, `requestHandlerFactory.prepareShutdown()` (`WebService.prepareShutdown()`) is invoked. `JettyServer.prepareWebServicesForShutdown()` performs the same pre-drain step so long-lived SSE connections complete promptly instead of stalling server shutdown.

### 6.3. Netty Environment (`aspectran-with-netty`)

*   **HTTP/1.1 & HTTP/2 Streaming**: `NettyResponseAdapter` streams SSE frames using `Transfer-Encoding: chunked` over HTTP/1.1 and native stream frames over HTTP/2.
*   **Idle Timeout Coordination**: Once a stream opens, `NettyIdleStateHandler.streamOpened()` switches idle detection to writer-idle tracking. As long as `web.sse.heartbeatInterval` is shorter than the server's `idleTimeout`, idle SSE connections stay alive without closing prematurely even when the client sends no further data.

### 6.4. Graceful Shutdown Sequence

When a server or web context stops, `AbstractWebService` drains SSE and streaming connections in the following order:

1.  **Pre-Drain (`prepareShutdown()` / `doStopping()`)**:
    *   Stops `DefaultSseEmitterRegistry`, canceling the heartbeat scheduler and async heartbeat executor and calling `completeAll()` on every registered `SseEmitter`.
    *   Completing each emitter triggers `ResponseStream.complete()`, writing the runtime's stream termination signal (such as `LastHttpContent.EMPTY_LAST_CONTENT` in Netty, channel completion in Undertow, or `AsyncContext.complete()` in Servlet).
2.  **Fallback Stream Cleanup (`activeStreams`)**: Iterates over any remaining tracked `ResponseStream` instances (including non-SSE streams or streams opened prior to registry completion) and completes them.
3.  **Container Drain**: With all long-lived streams closed, Undertow, Jetty, or Netty completes its graceful shutdown wait cleanly.

## 7. SSE Streaming and HTTP Session Lifecycle

While an SSE connection can stay open for minutes or hours as a long-lived response, the application request transaction that accesses and updates the HTTP session finishes as soon as the initial controller method and its `after` / `finally` advices complete. Aspectran **decouples the initial request's session transaction from the lifetime of the streaming response** so the server runtime does not hold the session open unnecessarily.

### 7.1. Why Sessions Must Complete When the Initial Request Ends

Under default Servlet or HTTP container lifecycles, an asynchronous stream (`AsyncContext` or `HttpServerExchange`) keeps the request marked as "in progress" until the stream closes. If the session's active request counter (`active requests`) remains `>= 1` for the entire lifetime of an open SSE stream, several problems arise:

1.  **Idle Session Expiration Disabled**: Both Aspectran's `ManagedSession` and Jetty's session handler only restart their inactivity timers (`SessionInactivityTimer`) when `requests == 0`. Even if a user leaves a browser tab idle well past `maxInactiveInterval`, automatic idle expiration never triggers.
2.  **Delayed Persistence to `SessionStore`**: `ManagedSession.complete()` and `AbstractSessionCache.release()` only persist session state to `SessionStore` when `requests == 0`. Updates written by other regular page requests while an SSE stream is open are not saved to file, database, or Redis stores until the SSE connection closes.
3.  **Cluster Synchronization and Premature Eviction Risks**: While `requests > 0`, `ManagedSession.access()` skips `refreshSession()`, preventing the node from loading session updates made on other cluster nodes. Furthermore, because the `expiry` timestamp in `SessionStore` is not persisted, a `HouseKeeper` on another node may treat the session as expired based on stored timestamps and delete it prematurely.
4.  **Blocked Memory Cache Eviction & Slot Occupation**: Memory cache eviction (`evictionIdleSecs`) also skips sessions with `requests > 0`, leaving idle SSE sessions pinned in memory and consuming `maxActiveSessions` capacity.

### 7.2. Early Session Completion Across Runtimes

Aspectran completes the active session (`complete()`) not immediately inside `StreamingResponse.respond()`, but inside **`removeCurrentActivity()` after `after` and `finally` advices have finished executing**. This ensures advices can still safely access the session, while returning the active request count to `0` as soon as the SSE stream is handed off to the background.

| Runtime | Component & Mechanism | Behavior Guarantee |
| :--- | :--- | :--- |
| **Netty** (`aspectran-with-netty`) | `NettyActivity.removeCurrentActivity()` | Calls `NettySessionAdapter.complete()` right after the `StreamingResponder` and advices finish, dropping `requests` to `0` immediately. |
| **Undertow Native** (`aspectran-with-undertow`) | `TowActivity.removeCurrentActivity()` + `TowSessionManager` | Calls `TowSessionManager.completeActiveSession(exchange)` when `isOriginalActivity() && isStreaming()`. A `SESSION_COMPLETED` attachment ensures `LightRequestHandler`'s `ExchangeCompletionListener` never re-accesses or double-completes the session when the exchange later closes. |
| **Undertow Servlet** (`aspectran-with-undertow` + `web-servlet`) | `ServletWebActivity.removeCurrentActivity()` + `ServletRequestHandlerFactory` | Registers a `Consumer<HttpServletRequest>` hook under `ServletWebService.STREAMING_SESSION_COMPLETER_ATTR_NAME` on `ServletContext`. When a streaming activity ends (including `async="true"` dispatches), `ServletRequestWrapper` is unwrapped to locate the underlying `HttpServerExchange` and invoke `TowSessionManager.completeActiveSession(exchange)`. |
| **Embedded Jetty 12** (`aspectran-with-jetty` + `web-servlet`) | `JettyWebAppContext` + `JettySessionHandler` | `JettyWebAppContext.deferredInitialize()` binds `jettySessionHandler::completeActiveSession` to `STREAMING_SESSION_COMPLETER_ATTR_NAME`. `JettySessionHandler` overrides `addSessionStreamWrapper(Request)` with a `SESSION_COMPLETED_ATTR` guard so Jetty's later stream completion (`succeeded()` / `failed()`) will not invoke `ManagedSession.release()` a second time. |
| **External Servlet Containers** (Tomcat / Plain WAR) | Container policy or system option | **Tomcat** calls `endAccess()` when the initial dispatch returns under its default setting (`org.apache.catalina.session.StandardSession.ACTIVITY_CHECK=false`), whereas `-Dorg.apache.catalina.session.StandardSession.ACTIVITY_CHECK=true` keeps the session active until `AsyncContext` completes. **Plain external WAR deployments** without Aspectran's session handler follow the container's standard `HttpSession` behavior because the Servlet API exposes no early-completion hook. |

### 7.3. Handling SSE After Session Expiration (Application Policy)

Once the initial request completes the session promptly, the session expires normally if the user performs no other requests for `maxInactiveInterval`. Because how open SSE streams should behave upon session expiration depends on your application's UX and security policy, Aspectran intentionally keeps `SseEmitterRegistry` decoupled from `SessionListener`. Choose the model that fits your use case:

#### Pattern A: Auxiliary Channel (Notification Badges, Background Task Status)

*   **Stay on Screen + Deferred Auth Check (Default, No Listener Wiring)**: Leave the emitter running until the user clicks a link or invokes an API; at that point, your authentication interceptor detects the expired session and redirects to login. No `SessionListener` wiring is needed (however, if sensitive user-specific data is pushed continuously over SSE, use the immediate termination approach below).
*   **Close SSE Immediately on Session Expiration or Logout**: Group emitters by `sessionId` (obtained via `translet.getSessionAdapter().getId(false)` so missing sessions are not created) in an `SseEmitterGroup<String>`, and call `emitterGroup.complete(sessionId)` inside `SessionListener.sessionDestroyed(...)` (for Aspectran's `SessionManager`) or `HttpSessionListener.sessionDestroyed(...)` (for Servlet containers).
    *   Optionally emit a custom event such as `session-expired` right before `complete()` so the browser can call `eventSource.close()` and navigate to the login page.
    *   Because `ManagedSession.invalidate()` invokes `sessionDestroyed` while holding the session lock, offload `emitter.complete()` or outbound I/O to an asynchronous executor when closing multiple emitters to avoid lock contention.

> ⚠️ **Preventing Browser `EventSource` Reconnect Loops After Session Expiration**\
> Standard browser `EventSource` automatically reconnects after `retry` milliseconds (typically ~3 seconds) whenever the server closes the stream. If your auth aspect/interceptor responds to a reconnect request (`/sse/...`) after session expiration with `302 Redirect -> /login` or `200 OK` (login HTML), `EventSource` will treat it unexpectedly and spin in a retry loop. Always return **`401 Unauthorized` (or `204 No Content`)** for unauthenticated SSE requests so the browser stops reconnecting cleanly.

#### Pattern B: Primary Feature (Real-Time Monitoring Dashboards)

When users keep a monitoring dashboard open for extended periods without navigating elsewhere, the SSE stream no longer keeps the session alive automatically, so choose an explicit keep-alive strategy:

1.  **Periodic Foreground Keep-Alive Requests (Recommended)**: Have the dashboard poll a lightweight keep-alive endpoint (`GET /session/ping`) at an interval shorter than `maxInactiveInterval` only while the tab is visible (`document.visibilityState === "visible"`). Once the user closes the tab or leaves it inactive in the background, the session expires naturally.
2.  **Extended Session Timeout**: Call `session.setMaxInactiveInterval(...)` for dedicated monitoring accounts or monitoring mode sessions.
3.  **Stateless Token-Authenticated Streams**: Decouple the monitoring stream from `HttpSession` completely using short-lived signed tokens or headers, letting clients refresh credentials on reconnect.

## 8. Production Best Practices Checklist

*   **Stop Background Producers on Disconnect**: Always exit background push loops when `emitter.send(...)` throws `IOException` or `IllegalStateException`, or when `onCompletion(...)` fires, to avoid leaking threads or work.
*   **Verify Reverse Proxy Timeouts**: Aspectran sets `Cache-Control: no-cache` and `X-Accel-Buffering: no` automatically, but ensure upstream proxies or load balancers (Nginx `proxy_read_timeout`, AWS ALB idle timeout, etc.) are configured higher than `web.sse.heartbeatInterval`.
*   **Per-Context Isolation**: In multi-context servers (e.g., `root`, `admin`, `api`), each `WebService` has its own `SseEmitterRegistry` and `web.sse` settings, allowing distinct `maxEmitters` and heartbeat policies per context.
*   **Consistent `StringifyContext` Usage**: When setting a custom `StringifyContext` on an emitter, use `emitter.send(event -> ...)` or `emitter.createEventBuilder()`. When broadcasting through `SseEmitterGroup`, configure `group.setStringifyContext(...)` on the group as well.
*   **Session Expiration & Reconnect Handling**: Because active session request counts drop back to `0` as soon as the SSE request finishes, wire `SessionListener`/`HttpSessionListener` to `SseEmitterGroup` if expired sessions must close open streams immediately, and ensure your auth interceptor returns `401 Unauthorized` rather than a login redirect on expired SSE reconnects.
