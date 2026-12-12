---
subheadline: Case Study
title: "Adopting Aspectran SSE in Aspectow Console: A Foreground Streaming Architecture Complementing Web Push"
teaser: "A practical case study on how we applied Aspectran 9.9.0's protocol-neutral SSE infrastructure to Aspectow Console, resolving air-gapped notification delays and multi-tab state synchronization."
categories:
  - use-cases
tags: [Aspectran, Aspectow, SSE, Server-Sent Events, SseEmitter, SseEmitterGroup, Web Push, Real-time Notifications, Use Case]
published: true
mermaid: true
---

{% capture info_message %}
**Use Case:** This post presents a practical case study of integrating Aspectran 9.9.0's **protocol-neutral Server-Sent Events (SSE) infrastructure** (`SseEmitter`, `SseEmitterGroup`, `SseEmitterRegistry`) into **Aspectow Console**'s real-time notification system, detailing the architectural rationale, server/client implementation patterns, and operational safeguards.
{% endcapture %}
{% include alert.liquid info=info_message %}

When building real-time notification systems, teams often choose between **Web Push (VAPID / Service Worker)** or placing every delivery responsibility onto a single always-open **WebSocket / SSE** channel. In real-world enterprise operations consoles, however, these two mechanisms deliver the best user experience when they complement each other rather than compete.

Aspectow Console already had **database-backed in-app notification history (`asc_notification_history`)** and **Service Worker-based Web Push (`WebPushManager`)**. Yet three practical gaps remained—air-gapped or push-disabled environments, multi-tab unread count synchronization, and immediate foreground responsiveness. To close these gaps cleanly, we integrated Aspectran 9.9.0's new SSE support as an **optional foreground real-time channel**.
<!--more-->

## 1. Motivation: Three Practical Gaps Web Push Alone Could Not Fill

Prior to adding SSE, Aspectow Console's notification client operated through a hybrid setup:

*   **Server side**: Saves in-app notification records in the database and dispatches Web Push asynchronously via `WebPushDispatcher` to FCM/APNs endpoints.
*   **Client side ([notification-client.js](https://github.com/aspectran/aspectow/blob/main/console-demo/app/webapps/console/assets/js/notification-client.js))**:
    *   Receives Service Worker `message` events (`PUSH_NOTIFICATION_RECEIVED`, `UNREAD_COUNT_UPDATED`)
    *   Runs local IndexedDB polling (zero network traffic) as an iOS WebKit fallback
    *   Polls `/notification/count` via REST on `visibilitychange`, `pageshow`, and `focus` events

While this worked well for background and mobile notifications, three gaps persisted on active foreground screens:

1.  **Delays in Air-Gapped or Push-Disabled Environments**: Even when `aspectow.console.notification.webPush.enabled=false` is set due to corporate firewall rules or when a user declines browser notification permissions, in-app notifications are still recorded in the database. However, foreground tabs did not immediately update the top-bar badge (`#notif-badge`) or open history modal until the user switched tabs or triggered a `focus` event.
2.  **Cross-Tab State Drift for the Same User**: Marking a notification as read (`POST /notification/read`) or clearing history (`POST /notification/clear`) in one browser tab left other open tabs displaying stale unread counts until manually refreshed.
3.  **Replacing One-Off REST Polling with Low-Cost Push**: Since Web Push handles background delivery when tabs are closed, active foreground tabs are better served by a lightweight, one-way SSE stream than repeated HTTP polling.

## 2. Aspectran SSE Infrastructure Architecture

Before wiring Aspectow Console, Aspectran 9.9.0 introduced a **protocol-neutral SSE infrastructure running identically across Servlet, Undertow (Aspectow Enterprise), and Netty (Aspectow Edge)**.

```mermaid
flowchart TB
    App["Application Layer<br/>(NotificationActivity / NotificationServiceImpl)"]
    Group["SseEmitterGroup&lt;Long&gt;<br/>Per-User Multi-Tab Grouping &amp; Single Serialization"]
    Emitter["SseEmitter / SseEventBuilder<br/>Stream Control &amp; SSE Frame Encoding"]
    SPI["Core Streaming SPI<br/>(StreamingResponder / StreamingResponse / ResponseStream)"]
    Registry["WebService-Owned SseEmitterRegistry<br/>Global Capacity Limits, 15s Heartbeat &amp; Graceful Shutdown"]
    Runtime["Runtime Adapters<br/>Servlet (AsyncContext) / Undertow (StreamSinkChannel) / Netty (Channel)"]

    App --> Group
    App --> Emitter
    Group --> Emitter
    Emitter --> SPI
    SPI --> Runtime
    Registry --> Runtime
```

A core architectural principle here is the strict **separation of responsibilities between the framework's `SseEmitterRegistry` and the application's `SseEmitterGroup`**:

*   **`SseEmitterRegistry` (`com.aspectran.web.service`) — Framework Infrastructure**:
    *   Each `WebService` context creates and manages its own `DefaultSseEmitterRegistry` instance internally.
    *   It enforces global context capacity limits (`web.sse.maxEmitters`), runs shared-scheduler idle heartbeats (`web.sse.heartbeatInterval`), isolates blocking Servlet writes (`web.sse.asyncHeartbeat`), and drains all open SSE streams on shutdown (`prepareShutdown()` -> `completeAll()`) **transparently without application code involvement**.
*   **`SseEmitterGroup<K>` (`com.aspectran.web.sse`) — Application Grouping Utility**:
    *   Focuses strictly on grouping emitters by business key (`userId`, room ID, or topic), enforcing per-key connection caps (`OverflowPolicy`), serializing shared event frames once across all recipients, and reclaiming empty key buckets automatically on completion.

## 3. Server-Side Implementation in Aspectow Console

### 3.1. Dual-Switch Configuration (`NotificationSupport` & `web.sse`)

To allow operators to toggle the foreground SSE channel independently per environment, we added a control property to `NotificationSupport`:

```java
public static final String SSE_ENABLED_PROPERTY = "aspectow.console.notification.sse.enabled";

public boolean isSseEnabled() {
    if (sseEnabled != null) {
        return isNotificationEnabled() && sseEnabled;
    }
    return isNotificationEnabled() && getBooleanProperty(SSE_ENABLED_PROPERTY, true);
}
```

*   When the master notification switch (`aspectow.console.notification.enabled`) is `false`, SSE is disabled alongside it.
*   When notifications are enabled, SSE defaults to `true`, so **air-gapped deployments without Web Push get real-time foreground updates out of the box**.

At the context level (`aspectran-config.apon`), `web.sse` configures the 15-second heartbeat and asynchronous heartbeat dispatch:

```apon
web: {
    uriDecoding: utf-8
    defaultServletName: none
    trailingSlashRedirect: true
    legacyHeadHandling: true
    proxyAddressForwarding: false
    sse: {
        heartbeatInterval: 15000
        asyncHeartbeat: true
    }
    acceptable: {
        +: /**
    }
}
```

### 3.2. `NotificationServiceImpl`: `SseEmitterGroup` and Transaction Boundaries

`NotificationServiceImpl` holds only an `SseEmitterGroup<Long>` keyed by `userId`, allowing up to five concurrent tabs per user:

```java
private static final int MAX_SSE_EMITTERS_PER_USER = 5;

private final SseEmitterGroup<Long> emitterGroup =
        new SseEmitterGroup<>(MAX_SSE_EMITTERS_PER_USER, SseEmitterGroup.OverflowPolicy.CLOSE_OLDEST);
```

With `OverflowPolicy.CLOSE_OLDEST`, opening a sixth tab cleanly completes and evicts the oldest emitter so no user can accumulate unbounded open streams.

#### Safe Stream Initialization (`subscribeStream`)
When accepting a subscription, `SseEmitterGroup.add(key, emitter, initializer)` handles initial state delivery safely:

```java
@Override
public SseEmitter subscribeStream(Long userId) {
    if (userId == null) {
        throw new IllegalArgumentException("User ID must not be null");
    }
    try {
        return emitterGroup.add(userId, new SseEmitter(0L), emitter -> {
            long unreadCount = getUnreadNotificationCount(userId);
            emitter.send(SseEmitter.event()
                    .name("connected")
                    .data(Map.of("unreadCount", unreadCount)));
        });
    } catch (IOException e) {
        throw new UncheckedIOException("Failed to initialize SSE notification stream for user ID: " + userId, e);
    }
}
```

If querying the unread count or sending the initial `connected` event throws an exception before the controller returns the emitter, `SseEmitterGroup` immediately removes it from the bucket and calls `completeWithError()`, preventing orphaned emitters.

#### Publishing Outside the DB Transaction (`dispatchNotification`)
When dispatching notifications, we kept a strict boundary between **database persistence** and **network I/O (SSE / Web Push)**:

```mermaid
sequenceDiagram
    participant Caller as Notification Trigger (Monitor / Scheduler / Action)
    participant Tx as DB Transaction (executeInActivity)
    participant SSE as SseEmitterGroup (In-Memory SSE)
    participant Push as WebPushDispatcher (FCM / APNs)

    Caller->>Tx: recordNotificationAndFindPushTargets()
    Note over Tx: Insert history + query unread counts + load push subscriptions
    Tx-->>Caller: Return DispatchTargets (transaction closed)
    Caller->>SSE: pushSseNotifications(targets)
    Note over SSE: Runs even when webPushEnabled=false
    opt webPushEnabled && subscriptions exist
        Caller->>Push: dispatchAsync() / sendToSubscriptions()
    end
```

1.  Inside `recordNotificationAndFindPushTargets(...)`, in-app history records are inserted per authorized user, and for users with active SSE subscribers (`emitterGroup.hasKey(userId)`), the updated `unreadCount` is collected into `DispatchTargets`.
2.  **Only after `executeInActivity(...)` completes** does `dispatchNotification` call `pushSseNotifications(...)`, avoiding holding DB connections during network writes or emitting phantom events on rollback.
3.  Even when `isWebPushEnabled()` is `false`, `DispatchTargets` retains `notificationIdsByUser` and `unreadCountsByUser` so **foreground SSE delivery works seamlessly without Web Push**.

#### Multi-Tab Read/Clear Sync
When a user marks notifications as read or clears history in one tab, `publishUnreadCount(userId)` pushes an `unread-count` event to every active SSE tab owned by that user:

```java
private void publishUnreadCount(Long userId, long unreadCount) {
    if (!hasActiveSseSubscribers(userId)) {
        return;
    }
    emitterGroup.send(userId, event -> event
            .name("unread-count")
            .data(Map.of("unreadCount", Math.max(0L, unreadCount))));
}
```

In `@Destroy`, `emitterGroup.completeAll()` cleans up any remaining group state when the module shuts down.

### 3.3. `NotificationActivity`: Static Return Type and Clean Auth Rejection

Because Aspectran's `AnnotatedConfigParser` binds `StreamingResponse` based on the action method's **static return type**, `/notification/stream` must declare `SseEmitter` as its return type while explicitly scheduling a JSON 401/403 response and returning `null` when unauthorized or disabled:

```java
@RequestToGet("/stream")
public SseEmitter stream(@NonNull Translet translet) {
    UserInfo userInfo = getCurrentUser(translet);
    if (userInfo == null) {
        translet.response(new CustomTransformResponse(new FailureResponse().unauthorized()));
        return null;
    }
    if (!isNotificationEnabled() || !isSseEnabled()) {
        translet.response(new CustomTransformResponse(
                new FailureResponse("Notification SSE stream is disabled").forbidden()));
        return null;
    }
    return notificationService.subscribeStream(userInfo.getUserId());
}
```

Returning a non-`text/event-stream` 401/403 response causes standard browser `EventSource` clients to transition straight to `EventSource.CLOSED` instead of entering an endless reconnect loop.

## 4. Client-Side Implementation: Deduplication and Foreground Lifecycle

On the frontend ([notification-client.js](https://github.com/aspectran/aspectow/blob/main/console-demo/app/webapps/console/assets/js/notification-client.js)), we focused on two safeguards so SSE coexists cleanly with Web Push without wasting browser or server connections.

### 4.1. `notificationId`-Based Push + SSE Deduplication

While a tab is open in the foreground, both a **Web Push message (via Service Worker)** and an **SSE `notification` event** can arrive for the same alert. Both paths route into a shared `applyIncomingNotification(payload, source)` helper backed by `isDuplicatePush(payload)`:

```javascript
function applyIncomingNotification(payload, source) {
    if (isDuplicatePush(payload)) {
        return;
    }
    hasNewNotification = true;
    if (payload && typeof payload.unreadCount === 'number') {
        updateBadge(payload.unreadCount);
    } else {
        updateBadge(Math.max(1, unreadCount + 1));
        refreshUnreadCount();
    }
    animateBell();
    refreshHistoryIfModalOpen();
}
```

Whichever channel arrives first records the `notificationId` in a short-lived deduplication window (`recentNotificationKeys`), ensuring the second arrival is ignored without double-incrementing the badge or replaying the bell animation.

### 4.2. 20-Second `visibilitychange` Grace Timer

Keeping SSE open indefinitely on hidden background tabs wastes server descriptors, yet closing immediately on every brief window switch causes unnecessary reconnect churn. Aspectow Console balances this with `SSE_BACKGROUND_DISCONNECT_DELAY_MS = 20000` (20 seconds):

*   **`visibilitychange` -> `hidden`**: Schedules a 20-second disconnect timer instead of closing immediately; if the tab remains hidden after 20 seconds, `closeSse()` releases the connection.
*   **`visibilitychange` -> `visible`**: Cancels any pending disconnect timer. If the stream had already closed, it calls `connectSse()` and `refreshUnreadCount()` to reconcile any changes missed while backgrounded.
*   **`pagehide` / `beforeunload`**: Closes the `EventSource` immediately when leaving the page.
*   **`onerror`**: Cleans up `eventSource` when `readyState === EventSource.CLOSED` (such as after 401/403 rejection), while leaving transient network drops (`CONNECTING`) to the browser's built-in reconnect backoff.

## 5. Multi-Runtime Compatibility and Verification

Thanks to Aspectran's protocol-neutral streaming abstraction, the same notification implementation runs unchanged across runtimes:

*   **Servlet (Undertow Servlet / Jetty)**: Requires only `asyncSupported=true` on `TowServlet` / `JettyServlet`, with `AbstractServletWebService` enabling `asyncHeartbeat=true` by default to isolate blocking `OutputStream` writes.
*   **Netty (Aspectow Edge)**: `heartbeatInterval: 15000` in `aspectran-config.apon` keeps idle connections alive ahead of `NettyIdleStateHandler`'s writer-idle timeout.
*   **Graceful Shutdown**: On server stop, `WebService.prepareShutdown()` stops `SseEmitterRegistry` first and completes all active `/notification/stream` connections so shutdown never stalls waiting on long-lived SSE sockets.

Backend behavior is verified in `NotificationServiceSseTest`, covering `isSseEnabled()` toggling, initial `connected` delivery on `subscribeStream()`, SSE delivery when `webPushEnabled = false`, `unread-count` sync across `markAsRead`/`markAllAsRead`/`clearNotificationHistory`, `CLOSE_OLDEST` eviction beyond five tabs per user, and cleanup in `destroy()`.

## 📚 Official Documentation

For the full Aspectran SSE API reference, `StringifyContext` serialization options, `web.sse` configuration settings, and runtime-specific setup details, check the official guides:

*   **[Aspectran SSE (Server-Sent Events) Guide](/en/docs/guides/aspectran-sse-guide/)**
*   **[Aspectran Basic Configuration Guide](/en/docs/guides/aspectran-configuration/)**
*   **[Documentation Index](/en/docs/)**
