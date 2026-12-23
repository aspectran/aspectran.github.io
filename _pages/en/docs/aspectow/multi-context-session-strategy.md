---
title: Multi-context Session Configuration Strategy and Patterns
subheadline: Aspectow
---

Aspectow supports multi-context environments across Undertow (Enterprise), Netty (Edge), and Eclipse Jetty (Jetty Edition), enabling multiple web contexts to run concurrently within a single server instance. In such environments, how user states (sessions) are managed and shared is a crucial part of the application's architectural design.

This document describes the session management patterns that can be implemented through combinations of three core components (`SessionManager`, `ServletSessionConfig`/`NettySessionConfig`, `SessionStore`) and outlines important precautions during configuration.

For a more detailed explanation of the architecture and core components of the Aspectran Session Manager, please refer to the [Aspectran Session Manager: Deep Dive](/en/docs/guides/aspectran-session-manager/) document.

## 1. Three Patterns of Session Management

In a multi-context environment, sessions can be configured into three patterns based on the scope of sharing:

### Pattern 1: Complete Isolation
Each context has its own `SessionManager` and `SessionConfig`.
*   **Sharing Scope**: None. Each context has a different session ID, and data is managed separately.
*   **Characteristics**: Most secure as there is no interference between contexts, and session policies (timeouts, etc.) can be set freely for each app.

### Pattern 2: Session ID Sharing
Multiple contexts share the **same cookie settings (`ServletSessionConfig` in Undertow or `NettySessionConfig` in Netty)**, but each has its own `SessionManager`.
*   **Sharing Scope**: Only the Session ID (cookie) is shared. The browser sends the same session cookie for all related contexts.
*   **Data Characteristics**: Even if the session ID is the same, session data for each context is independent. That is, attributes stored in Context A cannot be read from Context B.
*   **Traceability**: When `routeId` is configured for L7 Sticky Session routing, you can track which node/route processes the request via the session ID suffix (`.routeId`).

### Pattern 3: Session Data Sharing
Multiple contexts share **a single `SessionManager` instance**.
*   **Sharing Scope**: Both Session ID and session data are shared.
*   **Implementation**: Configure multiple contexts to reference a single `SessionManager` bean defined at the server or parent level.
*   **Characteristics**: A true shared session where login information in one context can be immediately accessed by another. Note that all contexts will use the same session lifecycle and storage.

## 2. Essential Precautions (Best Practices)

### ⚠️ Never Overlap Storage Paths or Redis Keyspaces (When using multiple managers)
When using **different `SessionManager` instances (as in Pattern 1 or 2)**, they must **never point to the same physical directory or the same Redis keyspace** for their `SessionStore`.

*   **Risk**: Each `SessionManager` has a built-in `HouseKeeper` that cleans up expired session entries. If storage locations overlap, different managers will compete to delete or modify the same session files or keys, leading to data loss and file lock errors.
*   **Solution**: For file-based stores (`FileSessionStoreFactoryBean`), always specify a unique **`storeDir`** per context/manager (e.g., `%{system:aspectran.workPath:/work}/_sessions/root`, `_sessions/console`); when using Redis sessions (`DefaultLettuceSessionStoreFactoryBean`), isolate contexts across distinct Redis database indices (e.g., `%{system:redis.uri}/10` vs. `/11`).

### ⚠️ Configure `routeId` for L7 Load Balancer Integration (Recommended)
When `routeId` is configured on `SessionIdGenerator`, the generated session ID includes the suffix (`.routeId`). In multi-node clustered environments, this provides significant benefits when paired with L7 load balancers (HAProxy, Nginx, AWS ALB, etc.):
*   **L7 Sticky Session Routing**: The load balancer parses the session ID suffix and reliably routes subsequent requests to the exact node that owns and created the session.
*   **Constraint**: The `routeId` cannot contain a period (`.`). If omitted (`null`), a clean session ID is generated using `SecureRandom` cryptographic random numbers and an atomic counter without any suffix.

### ⚠️ Beware of Session Cookie Interference and Continuous Regeneration (Mandatory)
When using **independent `SessionManager` instances (as in Pattern 1 or 2) while sharing the same cookie name (`JSESSIONID`) and cookie path (`Path=/`)**, you may encounter a "Session Ping-Pong" phenomenon where sessions fail to persist and are constantly regenerated.

#### 1) Core Mechanism and Problem
*   **Browser Behavior (RFC 6265)**: Browsers share cookies across different ports on the same host (e.g., `localhost`). Furthermore, if multiple cookies have the same name, the browser **prioritizes those with a longer (more specific) path** by placing them at the beginning of the `Cookie` header.
*   **Server Behavior**: When a request comes in, the session manager first looks for a session ID in the cookies sent by the browser. If it fails to identify a valid session ID due to browser cookie interference, the session manager generates and issues a new session ID for the current request.

#### 2) Concrete Scenario: Port 8080 vs. Port 8081 Conflict
Imagine two projects running in a local development environment:
*   **Project A (Port 8080)**: Uses the `/appmon` path with the cookie setting `Path=/appmon`.
*   **Project B (Port 8081)**: Uses the `/appmon` path but with the cookie setting `Path=/`.

Accessing these sites interchangeably leads to the following:
1.  A user visits the 8080 site, and the browser stores `JSESSIONID=ID_8080; Path=/appmon`.
2.  When the user visits the `/appmon` path on the 8081 site, the browser sends the **8080 cookie (`Path=/appmon`) first** in the header because its path is more specific.
3.  The 8081 server's session manager attempts to find a session ID from the header but fails to identify a valid session for the current context because of the incorrect ID (from 8080) pushed to the front by path priority.
4.  Failing to find a valid session, the 8081 server **generates a new session ID** and sends it to the browser.
5.  However, since the old cookie with the more specific path remains in the browser with higher priority, the server will continue to create a new session on every subsequent request. (Session Ping-Pong phenomenon)

#### 3) Solutions
*   **Unique Cookie Names (Recommended)**: Assign a unique cookie name to each context or project (e.g., `JSESSIONID`, `JSESSIONID_console`, `JSESSIONID_appmon`). Aspectow Console and AppMon use `JSESSIONID_console` / `JSESSIONID_appmon` paired with matching context paths (`Path=/console`, `Path=/appmon`) by default, and also expose system properties (`-Dtow.context.console.session.cookieName=JSESSIONID_8092`, or `-Dnetty.context.console.session.cookieName=...` for Edge) so multi-port deployments on the same host remain cleanly isolated.
*   **Match Cookie Paths**: Do not explicitly force the cookie path (`path` / `cookiePath` in Netty) to `/`. Instead, let it match the actual `contextPath` of each context.
*   **Shared Session Manager**: If the design requires data sharing, configure all contexts to share a single `SessionManager` instance as described in Pattern 3.

### ⚠️ Default Behavior when Unconfigured
In servlet-based contexts such as Undertow or Jetty, omitting `SessionManager` falls back to the servlet container's built-in in-memory session manager. In contrast, **Netty-based `Aspectow Edge`** is a non-servlet runtime, so you must explicitly attach `NettySessionManager` to any context requiring session support. Configure Aspectran's `SessionManager` whenever fine-grained lifecycle control, file/Redis persistence, or clustering is needed.

## 3. Configuration Example (Pattern 2: Session ID Sharing, Data Isolation)

In this pattern, session stores are separated per context to ensure data isolation, but they are configured to share the same Session ID. This is primarily used in special cases where consistent **user tracking** across multiple contexts is required. (Note that Undertow's `ServletSessionConfig` uses `name` for the cookie name property, whereas Netty's `NettySessionConfig` uses `cookieName`.)

```xml
<!-- Shared session cookie configuration (usually set to a top-level path) -->
<bean id="tow.server.servletSessionConfig" class="io.undertow.servlet.api.ServletSessionConfig">
    <property name="path" value="/"/>
    <property name="name" value="JSESSIONID"/>
</bean>

<!-- SessionManager for Context A: Shares Session ID but stores data in a separate directory -->
<bean id="tow.appmon.sessionManager" class="com.aspectran.undertow.server.session.TowSessionManager">
    <property name="sessionManagerConfig">
        <bean class="com.aspectran.core.context.config.SessionManagerConfig">
            <argument>
                routeId: %{system:aspectow.node.route}
                maxActiveSessions: 1000
                maxIdleSeconds: 1800
            </argument>
        </bean>
    </property>
    <property name="sessionStore">
        <bean class="com.aspectran.core.component.session.FileSessionStoreFactoryBean">
            <property name="storeDir">%{system:aspectran.workPath:/work}/_sessions/appmon</property> <!-- Separate path is mandatory -->
        </bean>
    </property>
</bean>
```

## 4. Conclusion

While Aspectow's session configuration is flexible, the principle that **"one storage directory (`storeDir`) or Redis DB space must be managed by only one SessionManager instance"** must be strictly followed. If session sharing is required, clearly decide whether to share only the ID (Pattern 2) or the data as well via a single manager instance (Pattern 3) during the design phase.
