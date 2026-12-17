---
title: Practical Guide to the Aspectran REST Request Client
subheadline: Practical Guides
---

Aspectran provides `RestRequest` and `RestHttpClientBuilder` so you can construct HTTP requests and handle responses cleanly and consistently when calling external microservices, third-party OpenAPIs, or internal backend nodes.

This guide covers in detail how to configure an optimal `CloseableHttpClient` for your deployment environment and safely invoke REST APIs using Apache HttpComponents 5 (`httpclient5`) via `RestRequest` and `RestHttpClientBuilder`.

## 1. Core Concepts and Design Principles

Aspectran's REST client utilities are designed to form natural symmetry with the server-side response model, `RestResponse` (`SuccessResponse`, `FailureResponse`).

### 1.1 Why Aspectran Does Not Pre-create a Global Connection Pool
As a general-purpose web framework, Aspectran **does not pre-create a global (`static`) `CloseableHttpClient` inside `RestRequest`**, ensuring that applications making no outbound HTTP calls do not spin up unnecessary connection pools or background threads (`IdleConnectionEvictor`).

*   **Explicit Lifecycle Ownership**: Whoever creates the connection pool (`InitializableBean` / `DisposableBean` or `try-with-resources`) should call `close()` upon shutdown to cleanly release sockets and threads.
*   **Environment-Specific Tuning**: A service calling a single OpenAPI intermittently and a high-traffic proxy/relay server forwarding requests to a handful of backends require completely different pool sizes and timeout settings.

Instead, starting with Aspectran 9.9.0, the framework provides **`RestHttpClientBuilder`**, a fluent builder helper for assembling API-specific client configurations without boilerplate.

### 1.2 Separation of Responsibilities: RestHttpClientBuilder and RestRequest
*   **`com.aspectran.web.support.rest.request.RestHttpClientBuilder`** (`@since 9.9.0`): A builder helper that assembles `ConnectionConfig`, `RequestConfig`, `PoolingHttpClientConnectionManager`, and `HttpClientBuilder` with defaults tailored for API calls to create a `CloseableHttpClient`. No pool or background thread is allocated until `build()` is invoked.
*   **`com.aspectran.web.support.rest.request.RestRequest`** (`@since 8.6.0`): A per-request fluent client that takes an injected `CloseableHttpClient`, configures an individual HTTP call (method, URL, headers, parameters, JSON body, per-request timeout overrides), executes it via `retrieve()`, and returns a `RestResponse`.

## 2. Configuring HttpClient with RestHttpClientBuilder

You can obtain a builder preconfigured with API-oriented defaults via `RestHttpClientBuilder.create()` or `RestRequest.httpClientBuilder()`.

```java
CloseableHttpClient httpClient = RestHttpClientBuilder.create()
        .connectTimeout(Timeout.ofSeconds(5))
        .responseTimeout(Timeout.ofSeconds(15))
        .maxTotal(50)
        .defaultMaxPerRoute(20)
        .build();
```

### 2.1 Default Settings Overview

Unless explicitly overridden, `RestHttpClientBuilder` applies the following API-client defaults:

| Option | Default | Constant / Method | Description |
| :--- | :--- | :--- | :--- |
| **connectTimeout** | `10s` | `DEFAULT_CONNECT_TIMEOUT` | Timeout for establishing a TCP connection |
| **connectionRequestTimeout** | `5s` | `DEFAULT_CONNECTION_REQUEST_TIMEOUT` | Timeout for leasing a connection from the pool |
| **responseTimeout** | `30s` | `DEFAULT_RESPONSE_TIMEOUT` | Timeout waiting for a response after sending a request |
| **socketTimeout** | `null` (unset) | `socketTimeout(...)` | Low-level socket timeout (`SO_TIMEOUT`) |
| **idleTimeout** | `30s` | `DEFAULT_IDLE_TIMEOUT` | Max idle period before a pooled connection is ineligible for reuse |
| **connectionKeepAlive** | `30s` | `DEFAULT_CONNECTION_KEEP_ALIVE` | Keep-alive duration when no `Keep-Alive` header is sent by the server |
| **timeToLive** | `3m` | `DEFAULT_TIME_TO_LIVE` | Maximum total lifespan (TTL) of a connection after creation |
| **validateAfterInactivity** | `null` (HC5 default 2s) | `validateAfterInactivity(...)` | Inactivity period before re-validating a connection on lease |
| **maxTotal** | `50` | `DEFAULT_MAX_TOTAL` | Maximum total concurrent connections in the pool |
| **defaultMaxPerRoute** | `10` | `DEFAULT_MAX_PER_ROUTE` | Maximum concurrent connections per host (route) |
| **evictExpiredConnections** | `true` | `evictExpiredConnections(boolean)` | Proactively evicts expired connections in a background thread (every 1 minute) |
| **cookieManagementEnabled** | `false` | `cookieManagementEnabled(boolean)` | Disables shared cookie store for server-to-server calls |
| **authCachingEnabled** | `false` | `authCachingEnabled(boolean)` | Disables authentication scheme caching |
| **redirectHandlingEnabled** | `true` | `redirectHandlingEnabled(boolean)` | Automatically follows HTTP redirects |
| **automaticRetriesEnabled** | `true` | `automaticRetriesEnabled(boolean)` | Enables automatic retries for idempotent requests |
| **contentCompressionEnabled** | `true` | `contentCompressionEnabled(boolean)` | Automatically decompresses response content (e.g., gzip) |

### 2.2 Understanding Timeouts and Connection Lifespans

HttpClient 5 timeout options operate at different layers and stages, so it is important to distinguish them when tuning:

*   **`connectTimeout` (Connection Establishment Timeout)**
    *   How long to wait for the TCP 3-way handshake with the remote server to complete.
    *   For calls within an internal network or the same region, `3–5s` is typically sufficient; for external public OpenAPIs, `5–10s` is appropriate.
*   **`connectionRequestTimeout` (Pool Lease Wait Timeout)**
    *   Not network time—this is how long a thread waits for an available connection to be returned to the local `PoolingHttpClientConnectionManager`.
    *   Apache HttpClient's default is `3 minutes`, which is long enough to exhaust web server thread pools when a connection pool saturates. `RestHttpClientBuilder` caps this at **`5 seconds`** by default to fail fast during backend outages.
*   **`responseTimeout` vs `socketTimeout`**
    *   `responseTimeout` is the HTTP-level timeout waiting for response headers/packets after sending a request.
    *   `socketTimeout` is the low-level `SO_TIMEOUT` and defaults to `null` (unset).
    *   ⚠️ **Note**: If a specific request overrides `responseTimeout` to a longer value (e.g., 180s) via `RequestConfig`, setting a shorter `socketTimeout` (e.g., 120s) in `ConnectionConfig` will cause the socket timeout to trigger before `responseTimeout` is reached. Unless you specifically need low-level socket-read protection separate from `responseTimeout`, leave `socketTimeout` unset.
*   **`idleTimeout`, `connectionKeepAlive`, `timeToLive`, and `evictExpiredConnections`**
    *   `connectionKeepAlive`: Determines the connection expiry deadline when the origin server omits a `Keep-Alive: timeout=...` header.
    *   `idleTimeout` (`httpclient5` 5.6+): Checked **at lease time** (when borrowing a connection from the pool) rather than in the background thread; if the connection has been idle longer than `idleTimeout`, it is discarded as stale and replaced with a fresh connection. This helps when servers advertise long `Keep-Alive` values or firewalls silently drop idle sessions.
    *   `timeToLive`: Forces even actively reused connections to be replaced after a fixed total lifetime, ensuring DNS updates take effect and balancing load across backend instances.
    *   `evictExpiredConnections(true)`: Runs a background thread (`IdleConnectionEvictor`) roughly every minute to call `closeExpired()`, proactively closing connections whose Keep-Alive or TTL has expired. (Note: `evictIdleConnections(TimeValue)` is deprecated in Apache HttpClient 5; use `connectionKeepAlive` + `idleTimeout` + `evictExpiredConnections` instead.)

### 2.3 Server-to-Server Optimization Options

*   **`cookieManagementEnabled(false)` (Disabled by Default)**
    *   A single `CloseableHttpClient` instance is shared across many concurrent user request threads. If cookie management is enabled, all threads share a single internal `BasicCookieStore`: when a backend returns a `Set-Cookie` header, **cookies can leak across different users' subsequent requests and introduce lock contention.**
    *   Keep this disabled for normal REST API calls and relays, and enable `cookieManagementEnabled(true)` only when stateful cookies are genuinely required.
*   **`authCachingEnabled(false)` (Disabled by Default)**
    *   Because `RestRequest.bearerToken(...)` and `.basicAuth(...)` attach headers directly on each request, HttpClient-level auth scheme caching is unnecessary.

### 2.4 Advanced Customization Hooks (Escape Hatches)

To support fine-grained tuning beyond the direct builder methods, four customizer hooks are provided. Calling the same hook multiple times composes callbacks in order (`andThen`).

*   `customizeConnectionConfig(Consumer<ConnectionConfig.Builder>)`: Fine-tune `ConnectionConfig.Builder`
*   `customizeRequestConfig(Consumer<RequestConfig.Builder>)`: Fine-tune `RequestConfig.Builder`
*   `customizeConnectionManager(Consumer<PoolingHttpClientConnectionManager>)`: Fine-tune `PoolingHttpClientConnectionManager` directly (e.g., per-route limits via `setMaxPerRoute`, TLS config via `setTlsConfigResolver`, or socket settings)
*   `customizeHttpClient(Consumer<HttpClientBuilder>)`: Extend the underlying `HttpClientBuilder` (e.g., custom `HttpRequestRetryStrategy`, interceptors, or `RoutePlanner`)

You can also invoke `buildConnectionConfig()`, `buildRequestConfig()`, and `buildConnectionManager()` individually if you need intermediate configuration objects directly.

## 3. Recommended Settings by Environment

Optimal settings vary significantly depending on traffic patterns and backend characteristics. Use the table and notes below as a baseline for your environment.

### Summary of Recommended Settings

| Option | 1. Single OpenAPI | 2. Microservices | 3. High-Traffic Relay | 4. Batch / Long-Run | 5. One-Off / Test |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`maxTotal`** | `5` – `10` | `50` | `100` – `200` | `10` – `20` | `5` |
| **`defaultMaxPerRoute`** | `5` – `10` | `10` – `20` | `25` – `50` | `5` – `10` | `5` |
| **`connectTimeout`** | `3s` – `5s` | `3s` – `5s` | `5s` – `10s` | `10s` | `5s` |
| **`connectionRequestTimeout`** | `3s` | `3s` – `5s` | `3s` – `5s` | `10s` – `30s` | `5s` |
| **`responseTimeout`** | `3s` – `5s` | `10s` – `30s` | `30s` – `120s` | `120s` – `300s` | `10s` – `30s` |
| **`idleTimeout` / `keepAlive`** | `15s` – `30s` | `30s` | `30s` | `30s` | `null` (or default) |
| **`timeToLive`** | `5m` | `3m` | `1m` – `3m` | `5m` | `1m` |

### Environment-Specific Considerations

#### 1) Intermittent Calls to a Single External OpenAPI (Behind a Cache)
*   When calls are fronted by a local cache (`ConcurrentLruCache`, etc.) and external requests occur only on cache misses (e.g., IP geolocation or address lookup), there is little benefit to holding keep-alive connections open for minutes.
*   External APIs and intermediate firewalls often drop idle connections after 30–60 seconds. Keeping `idleTimeout` and `connectionKeepAlive` relatively short (**15–30 seconds**) preserves TLS session reuse benefits during bursts while minimizing stale-connection errors.
*   Because only one host is targeted, set `maxTotal` and `defaultMaxPerRoute` equally to `5–10`, and keep `connectTimeout` and `responseTimeout` short (`3–5s`) to protect user-facing latency.

#### 2) Standard Microservices / Internal Network REST Calls
*   `RestHttpClientBuilder`'s defaults (`maxTotal=50`, `defaultMaxPerRoute=10`, `connectTimeout=10s`, `connectionRequestTimeout=5s`, `responseTimeout=30s`) work well out of the box.
*   For intra-IDC/VPC traffic, you can tighten `connectTimeout` to `3s`, and if one or two core services receive heavier load, raise `defaultMaxPerRoute` to `20` or increase the per-route limit for that specific `HttpRoute` via `customizeConnectionManager`.

#### 3) High-Traffic Relay / Backend Proxy Server
*   Pay special attention to **`defaultMaxPerRoute`** and **`connectionRequestTimeout`**:
    *   Even with `maxTotal = 100`, leaving `defaultMaxPerRoute` at `10` means the 11th concurrent request to a single backend host will block even though 90 pool slots remain unused. For relay servers talking to a small number of backend hosts, raise `defaultMaxPerRoute` to `25–50`.
    *   Keep `connectionRequestTimeout` short (**`3–5s`**). When a slow backend fills its route pool, a long lease-wait timeout will stall web server request-processing threads (Undertow/Netty) and cascade the outage.
*   If the relay forwards non-idempotent or write operations where automatic retries could amplify load or duplicate mutations during partial failures, consider `.automaticRetriesEnabled(false)`.

#### 4) Batch Jobs / Long-Running API Integrations
*   Background schedulers and batch workers do not tie up web request threads, so completion often matters more than fast failure. Setting `connectionRequestTimeout` to `10–30s` and `responseTimeout` to `120–300s` is appropriate.
*   Verify that `RestRequest.maxResultLength(...)` accommodates large payloads if needed, or cap it (e.g., `64 * 1024` or a few MB) when calling untrusted or unbounded external endpoints.

#### 5) One-Off Execution / Tests
*   For short-lived scripts or tests rather than long-running beans, wrap the client in `try-with-resources` so it closes immediately after use.
*   If you do not need the background eviction thread even briefly, disable it with `.evictExpiredConnections(false)`.

## 4. Building and Executing Requests with RestRequest

### 4.1 Specifying the HTTP Method

`RestRequest` provides shortcut methods and generic overloads for all standard HTTP methods:

*   **Shortcuts**: `get()`, `post()`, `put()`, `patch()`, `delete()`, `head()`, `options()`, `trace()`
*   **Dynamic**: `method(String)`, `method(org.apache.hc.core5.http.Method)`, `method(com.aspectran.core.context.rule.type.MethodType)`

```java
RestResponse response = new RestRequest(httpClient)
        .post()
        .url("https://api.example.com/v1/orders")
        .json(orderDto)
        .retrieve();
```

### 4.2 URL, Parameters, and Request Body (Parameters vs Content/JSON)

*   **Query / Form Parameters**:
    *   Use `.parameter(String name, Object value)` or `.parameters(Map<String, Object>)`.
    *   If a value is a `String[]`, each element is appended under the same parameter name.
*   **Raw Body and JSON Serialization**:
    *   Set a raw body using `.contentType(MediaType)` (or `String`) paired with `.content(String)`.
    *   Calling `.json(Object)` serializes the object using Aspectran's `JsonWriter` (`nullWritable(false)`) and sets `Content-Type: application/json` automatically. (Passing `null` sets `content(null)` with `application/json`.)
*   **Mutual Exclusivity**:
    *   In `RestRequest.retrieve()`, **`content` and `parameters` are mutually exclusive**: when `content != null`, any configured `parameters` are ignored. If a JSON-body request also requires query parameters, include the query string directly in `.url(...)`.
*   **Request Charset**:
    *   If the request `Content-Type` header specifies a `charset`, that charset is used; otherwise `UTF-8` is used by default.

### 4.3 Headers and Authentication

*   **Headers**:
    *   `.header(String name, String value)`: Sets/overwrites a header (backed by a case-insensitive `LinkedCaseInsensitiveMultiValueMap`).
    *   `.addHeader(String name, String value)`: Appends a header value.
    *   `.headers(MultiValueMap<String, String>)`: Replaces the entire header map.
    *   `.accept(MediaType...)` / `.accept(String...)`: Sets the `Accept` header.
*   **Authentication Helpers**:
    *   `.bearerToken(String token)` → `Authorization: Bearer <token>`
    *   `.basicAuth(String username, String password)` → `Authorization: Basic <base64>` (UTF-8 encoded)
    *   `.xBearerToken(String token)` → `X-Authorization: Bearer <token>`
    *   `.xBasicAuth(String username, String password)` → `X-Authorization: Basic <base64>`
*   **Automatically Stripped Headers**:
    *   When forwarding headers from an incoming request during a relay/proxy call, `retrieve()` automatically removes `Host` and `Content-Length` so HttpClient recalculates them accurately for the target URL and body.

### 4.4 Per-Request Overrides (`requestConfig`)

To override timeouts (e.g., 180s) for a specific call, pass a custom `RequestConfig` via `.requestConfig(RequestConfig)`.

> ⚠️ **Note**\
> When `RestRequest` calls `HttpClientContext.setRequestConfig(requestConfig)`, Apache HttpClient **completely replaces** the `defaultRequestConfig` configured on `HttpClientBuilder`. Always include **`connectionRequestTimeout` and `connectionKeepAlive`** in the custom `RequestConfig` alongside `responseTimeout` so they do not revert to HttpClient's 3-minute defaults.

```java
private static final RequestConfig LONG_REQUEST_CONFIG = RequestConfig.custom()
        .setConnectionRequestTimeout(Timeout.ofSeconds(5))
        .setResponseTimeout(Timeout.ofSeconds(180))
        .setConnectionKeepAlive(TimeValue.ofSeconds(30))
        .build();

RestResponse response = new RestRequest(httpClient)
        .requestConfig(LONG_REQUEST_CONFIG)
        .post()
        .url(targetUrl)
        .json(payload)
        .retrieve();
```

### 4.5 Limiting Response Size (`maxResultLength`)

To protect JVM memory against unexpectedly huge responses from external APIs, limit the maximum number of characters read from the response entity via `.maxResultLength(int)`. (Defaults to `Integer.MAX_VALUE` and is passed to `EntityUtils.toString(entity, StandardCharsets.UTF_8, maxResultLength)`.)

```java
RestResponse response = new RestRequest(httpClient)
        .get()
        .url(apiUrl)
        .maxResultLength(64 * 1024)
        .retrieve();
```

## 5. Response Processing Mechanism (`retrieve`)

`retrieve()` executes the HTTP request and converts the remote response into Aspectran's standard `RestResponse`.

### 5.1 Status-Code Conversion Rules

1.  **Success Responses (`200 OK`, `201 Created`, `202 Accepted`, `204 No Content`)**
    *   Creates a `SuccessResponse` with the remote HTTP status code (`setStatus(statusCode)`).
    *   If an entity is present, reads it as a trimmed UTF-8 string and stores it as the response data.
2.  **Other Status Codes (4xx, 5xx, etc.)**
    *   Creates a `FailureResponse` with the remote HTTP status code.
    *   If an entity is present, stores the trimmed body as the data payload.
    *   `ErrorPayload` mapping:
        *   `404 Not Found`: `code = "-404"`, `message = "The Requested Resource Was Not Found"`
        *   Other status codes: `code = "-" + statusCode`, `message = response.getReasonPhrase()`
    *   If the request `Accept` header was a JSON media type (`isJson()`), automatically calls `failureResponse.setDefaultContentType(MediaType.APPLICATION_JSON)`.

### 5.2 Automatic JSON Detection and `JsonString` Wrapping

When the remote response `Content-Type` is JSON (`application/json`, `*+json`, etc. where `MediaType.isJson()` is true), `retrieve()` wraps the response body string in **`com.aspectran.utils.json.JsonString`** rather than storing a plain `String`.

*   **Benefit**: Returning that `RestResponse` directly from an Aspectran action (`return response;`) serializes the **original JSON object/array structure intact** without double-escaping it as a JSON string literal (`"{\"a\":1}"`).
*   **Parsing the Remote Payload**: Because `SuccessResponse.getData()` and `FailureResponse.getData()` return the internal `ResponsePayload` wrapper, access the remote body via `responsePayload.getData()` and parse it with `JsonToParameters.from(rawData.toString())` or another parser when needed.

### 5.3 Automatic Response Header Propagation and Filtering

`retrieve()` copies response headers from the remote server onto the returned `RestResponse`, automatically excluding the following 12 hop-by-hop and transport headers (`NON_PROPAGATABLE_RESPONSE_HEADERS`, matched case-insensitively):

*   `Connection`, `Keep-Alive`, `Proxy-Authenticate`, `Proxy-Authorization`, `TE`, `Trailer`, `Transfer-Encoding`, `Upgrade`, `Content-Length`, `Content-Type`, `Content-Encoding`, `Content-Range`

## 6. Practical Examples

### Example 1: Managing a Pooled Client Lifecycle as an Aspectran Bean

For an API client shared across multiple activities, register it as an Aspectran bean implementing `InitializableBean` and `DisposableBean` so the connection pool starts and shuts down cleanly with the application lifecycle.

```java
@Component
@Bean(id = "sharedRestClient", lazyInit = true)
public class SharedRestClient implements InitializableBean, DisposableBean {

    private static final int CONNECT_TIMEOUT = 10;
    private static final int CONNECTION_REQUEST_TIMEOUT = 5;
    private static final int RESPONSE_TIMEOUT = 120;
    private static final int IDLE_TIMEOUT = 30;
    private static final int TIME_TO_LIVE = 60;
    private static final int CONNECTION_KEEP_ALIVE = 30;

    private static final int DEFAULT_MAX_PER_ROUTE = 25;
    private static final int MAX_TOTAL = 100;

    private CloseableHttpClient httpClient;

    @Override
    public void initialize() throws Exception {
        if (httpClient != null) {
            throw new IllegalStateException("HttpClient is already initialized");
        }

        httpClient = RestHttpClientBuilder.create()
                .connectTimeout(Timeout.ofSeconds(CONNECT_TIMEOUT))
                .connectionRequestTimeout(Timeout.ofSeconds(CONNECTION_REQUEST_TIMEOUT))
                .responseTimeout(Timeout.ofSeconds(RESPONSE_TIMEOUT))
                .idleTimeout(Timeout.ofSeconds(IDLE_TIMEOUT))
                .timeToLive(TimeValue.ofSeconds(TIME_TO_LIVE))
                .connectionKeepAlive(TimeValue.ofSeconds(CONNECTION_KEEP_ALIVE))
                .defaultMaxPerRoute(DEFAULT_MAX_PER_ROUTE)
                .maxTotal(MAX_TOTAL)
                .build();
    }

    @Override
    public void destroy() throws Exception {
        if (httpClient != null) {
            httpClient.close();
            httpClient = null;
        }
    }

    public RestRequest get() {
        return new RestRequest(httpClient).get();
    }

    public RestRequest post() {
        return new RestRequest(httpClient).post();
    }

}
```

### Example 2: External OpenAPI Integration with a Local LRU Cache

When calling a single external OpenAPI (such as IP country lookup), configure a small pool (`maxTotal=5`, `defaultMaxPerRoute=5`) and short timeouts (`3s`), combined with `ConcurrentLruCache` and `DisposableBean`.

```java
public class WhoisClient implements DisposableBean {

    private static final int TIMEOUT_MILLIS = 3000;

    private final CloseableHttpClient httpClient;
    private final Cache<String, String> cache;
    private final String apiUrl;

    public WhoisClient(String apiUrl) {
        this.apiUrl = apiUrl;
        this.httpClient = RestHttpClientBuilder.create()
                .connectTimeout(Timeout.ofMilliseconds(TIMEOUT_MILLIS))
                .connectionRequestTimeout(Timeout.ofMilliseconds(TIMEOUT_MILLIS))
                .responseTimeout(Timeout.ofMilliseconds(TIMEOUT_MILLIS))
                .idleTimeout(Timeout.ofSeconds(30))
                .connectionKeepAlive(TimeValue.ofSeconds(30))
                .timeToLive(TimeValue.ofMinutes(5))
                .maxTotal(5)
                .defaultMaxPerRoute(5)
                .userAgent("Mozilla/5.0 (compatible; Aspectran-Client/1.0)")
                .build();
        this.cache = new ConcurrentLruCache<>(2048, this::fetchCountryCode);
    }

    public String resolveCountryCode(String ipAddress) {
        return cache.get(ipAddress);
    }

    private String fetchCountryCode(String ipAddress) {
        try {
            RestResponse response = new RestRequest(httpClient)
                    .get()
                    .url(apiUrl + ipAddress)
                    .accept(MediaType.APPLICATION_JSON)
                    .maxResultLength(64 * 1024)
                    .retrieve();

            if (response instanceof SuccessResponse success) {
                Object rawData = success.getData().getData();
                if (rawData != null) {
                    Parameters params = JsonToParameters.from(rawData.toString());
                    Parameters whois = params.getParameters("whois");
                    return (whois != null ? whois.getString("countryCode") : null);
                }
            }
        } catch (IOException e) {
            // Log and fall back
        }
        return null;
    }

    @Override
    public void destroy() throws Exception {
        httpClient.close();
        cache.clear();
    }

}
```

### Example 3: Sending JSON and Branching on the Response

Combine `RestRequest.json(object)` and `.bearerToken(...)` to post data to an external API and handle success or failure branches.

```java
public Parameters syncUserProfile(String token, UserUpdateDto dto) throws IOException {
    RestResponse response = sharedRestClient.post()
            .url("https://api.example.com/v1/users/sync")
            .bearerToken(token)
            .accept(MediaType.APPLICATION_JSON)
            .json(dto)
            .retrieve();

    if (response instanceof SuccessResponse success) {
        Object rawData = success.getData().getData();
        return (rawData != null ? JsonToParameters.from(rawData.toString()) : null);
    }

    FailureResponse failure = (FailureResponse) response;
    ErrorPayload error = failure.getData().getError();
    throw new IllegalStateException("Remote API call failed: HTTP " + failure.getStatus()
            + ", error=" + error);
}
```

### Example 4: Backend API Relay

A relay endpoint pattern that forwards requests to a backend API and passes the resulting `RestResponse` back to the client without re-wrapping.

```java
@Request("/relay/${apiId}")
public RestResponse relay(Translet translet) {
    MethodType methodType = translet.getRequestMethod();
    String targetUrl = resolveTargetUrl(translet);

    try {
        RestRequest request = new RestRequest(httpClient)
                .method(methodType)
                .url(targetUrl)
                .headers(extractForwardHeaders(translet))
                .parameters(translet.getAllParameters());

        return request.retrieve();
    } catch (IOException e) {
        return new FailureResponse()
                .setStatus(HttpStatus.BAD_GATEWAY)
                .setError("RELAY_ERROR", "Failed to call backend server: " + e.getMessage());
    }
}
```

## 7. Best Practices

1.  **Reuse and Explicitly Close `CloseableHttpClient`**: Calling `RestHttpClientBuilder.create().build()` on every request defeats connection pooling and TLS session reuse while accumulating `IdleConnectionEvictor` threads. Manage the client's lifecycle via a bean (`InitializableBean` / `DisposableBean`) or class field and close it on shutdown.
2.  **Keep `connectionRequestTimeout` Short**: A long pool lease wait when the pool is saturated will exhaust the web server's request-processing thread pool. `3–5 seconds` is generally appropriate.
3.  **Check `defaultMaxPerRoute` for Hot Hosts**: Even with a large `maxTotal`, a small `defaultMaxPerRoute` bottlenecks concurrent traffic to a single backend host. Size `defaultMaxPerRoute` according to your backend's capacity.
4.  **Disable Cookie Management for Server-to-Server Calls**: Keep `RestHttpClientBuilder`'s default `cookieManagementEnabled(false)` to prevent cross-user cookie leakage and store lock contention.
5.  **Preserve Pool Policies in Per-Request `RequestConfig` Overrides**: Because `requestConfig(...)` replaces the entire default `RequestConfig`, always include `connectionRequestTimeout` and `connectionKeepAlive` alongside `responseTimeout`.
6.  **Set `maxResultLength` for External Endpoints**: When calling untrusted endpoints or APIs that may return unexpectedly large payloads, set `.maxResultLength(...)` to guard against out-of-memory errors.
