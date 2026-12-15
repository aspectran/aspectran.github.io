---
title: Guide to Standard REST Response Handling in Aspectran
subheadline: Practical Guides
---

Aspectran provides a standardized response model to maintain consistency in RESTful web services and to allow developers to intuitively and precisely control HTTP status codes, headers, and data transformation.

This guide covers all aspects of designing APIs that comply with Aspectran's standard specifications using `RestResponse` and its implementations.

## 1. Core Concepts

REST response handling in Aspectran goes beyond simply returning raw data; it aims to encapsulate the success status (`success`), data payload (`data`), and error information (`error`) into a single standardized format for predictable client communication.

### 1.1 Response Container: ResponsePayload
Every standard REST response (`SuccessResponse`, `FailureResponse`) is internally wrapped in a `com.aspectran.web.support.rest.response.ResponsePayload` object. This object has a consistent structure so that clients can process responses predictably:

*   **success**: A boolean (`boolean`) indicating whether the operation was successful. (Always present)
*   **data**: The actual data object (`Object`) to be delivered to the client as a result of the operation.
    *   Successful responses (`success: true`): Included in serialization when `data` is non-null. When `null`, the `data` field is omitted, returning simply `{"success": true}`.
    *   Failed responses (`success: false`): Only included in special cases where data is required (e.g., partial success results or debugging metadata).
*   **error**: An `ErrorPayload` object containing detailed error information when an operation fails.
    *   `code`: A unique code identifying the error (`String`, required).
    *   `message`: A detailed descriptive error message (`String`, optional).

The `ResponsePayload.toEntity()` method constructs a conditional entity map to avoid unnecessary `null` serialization and produce clean JSON/APON/XML structures:

| Response State | success | data Field | error Field | Resulting Payload Example (JSON) |
| :--- | :--- | :--- | :--- | :--- |
| **Success (with data)** | `true` | Included (`Object`) | Omitted | `{"success": true, "data": {...}}` |
| **Success (without data)** | `true` | Omitted | Omitted | `{"success": true}` |
| **Failure (error code/message)** | `false` | Omitted (default) | Included (`ErrorPayload`) | `{"success": false, "error": {"code": "...", "message": "..."}}` |
| **Failure (data + error)** | `false` | Included (`Object`) | Included (`ErrorPayload`) | `{"success": false, "data": {...}, "error": {...}}` |

### 1.2 Data Protection Mechanism

`RestResponse` and `ResponsePayload` include a built-in **data protection mechanism (`protect()`)** to ensure that sensitive information—such as authentication tokens, temporary passwords, personally identifiable information (PII), or financial payment details—is not exposed in plaintext within server logs or debugging strings (`toString()`).

*   **Separation of HTTP Serialization and String Representation**:
    *   Even when `protect()` is active, the `toEntity()` method invoked during actual HTTP transmission **preserves the original data completely without alteration**. Clients receive the intended business payload normally.
    *   In contrast, `toString()` calls used for logging or debugging automatically mask the data field as **`data=[PROTECTED]`**.
*   **Automatic State Propagation**:
    *   Calling `.protect()` on `SuccessResponse` or `FailureResponse` instantly propagates the protection flag to the underlying `ResponsePayload`.
    *   Subsequent calls to `setData()` maintain the protected state seamlessly.

### 1.3 Class Hierarchy

Aspectran's REST response architecture is designed with the following class hierarchy for flexible extensibility and consistent transformation logic:

```
com.aspectran.core.activity.response.transform.CustomTransformer (Interface)
 └─ com.aspectran.web.activity.response.RestResponse (Interface)
     └─ com.aspectran.web.activity.response.AbstractRestResponse (Abstract Class)
         └─ com.aspectran.web.activity.response.DefaultRestResponse (Class)
             ├─ com.aspectran.web.support.rest.response.SuccessResponse (Class)
             └─ com.aspectran.web.support.rest.response.FailureResponse (Class)
```

*   **RestResponse**: The core interface defining the fluent API specification for manipulating RESTful HTTP responses. It extends `CustomTransformer` to seamlessly integrate with Aspectran's self-transformation mechanism.
*   **AbstractRestResponse**: An abstract class providing common implementations for status codes, header maps, media types, and the intelligent content negotiation algorithm (`determineAcceptContentType`).
*   **DefaultRestResponse**: The default implementation with built-in serialization logic for JSON, APON, XML, and Plain Text formats. When given a `ResponsePayload`, it calls `toEntity()` to automatically convert it into the standard payload structure.
*   **SuccessResponse**: Used for returning successful results with 2xx status codes. It internally instantiates `ResponsePayload(true, data)`, defaulting to HTTP status `200 OK`.
*   **FailureResponse**: Used for returning error causes with 4xx or 5xx status codes. It internally instantiates `ResponsePayload(false)` and an `ErrorPayload`, allowing error codes and messages to be specified via constructor overloads (`new FailureResponse("ERROR_CODE", "message")`) or fluent chaining methods (`setError(...)`).

## 2. How to Apply

There are two primary ways to deliver a response to a client using `RestResponse` in Aspectran.

### 2.1 Using as an Action Method Return Value (Recommended)
This is the most recommended approach, where the return type of the action method is declared as `RestResponse` (or `SuccessResponse`, `FailureResponse`).

#### Self-Transformation
`RestResponse` implements the `CustomTransformer` interface. When an action's result is of type `CustomTransformer`, the Aspectran engine allows the **object itself to execute its own defined transformation logic (`transform(Activity)`)**, even without an explicit `@Transform` annotation or `<transform>` configuration in XML. This delegates the responsibility of determining the response format and serialization to the response object itself.

```java
@Request("/api/data")
// No @Transform or @Dispatch configuration required!
public RestResponse getData() {
    return new SuccessResponse(dataService.findAll());
}
```

#### Internal Mechanism
Aspectran processes the returned `RestResponse` through a two-step mechanism:

1.  **Configuration Parsing Time**:
    *   During context initialization, `AnnotatedConfigParser` inspects the return type of the action method.
    *   If the return type is a subtype of `CustomTransformer` (such as `RestResponse`), it automatically assigns `CustomTransformResponse` as the response rule for the corresponding Translet.
2.  **Runtime Response Phase**:
    *   When the action method completes and returns a `RestResponse` instance, this object is stored in the `ActionResult` of the current `ProcessResult`.
    *   Subsequently, when `CustomTransformResponse.respond(Activity)` is invoked, `findTransformer()` traverses the execution results backwards to dynamically retrieve the `CustomTransformer` instance.
    *   Finally, `RestResponse.transform(Activity)` is executed, completing the actual HTTP response serialization based on intelligent content negotiation.

### 2.2 Explicit Transformation via Translet

In environments where the method return type is `void` or where the response cannot be directly controlled via a return value (such as in an Aspect, Interceptor, or Advice), call the `translet.transform(RestResponse)` method. Calling this immediately triggers the transformation and response process using the provided response object.

```java
@Before
public void checkAuth(Translet translet) {
    if (!isAuthenticated()) {
        // Immediately execute transformation process with a 403 Forbidden error response
        translet.transform(new FailureResponse().forbidden().setError("FORBIDDEN", "Authentication required."));
    }
}
```

### 2.3 Response Lifecycle and Debug Logging

Aspectran provides standardized debug logs for each stage of the framework lifecycle to facilitate consistent request flow tracing:

*   `Translet {...}` : Request preparation and mapping phase
*   `Advice {...}` : AOP interceptor and advice execution phase
*   `Action {...}` : Business action method execution phase
*   `Response {...}` : Final response transformation and transmission phase

#### Framework Response Metadata Logging
When responding via `RestResponse`, `CustomTransformResponse` outputs the following rule metadata at the DEBUG log level:

```
DEBUG [TOW task-2] Response {type=transform, format=custom, transformer=com.aspectran.web.support.rest.response.SuccessResponse} - c.a.c.a.r.t.CustomTransformResponse.respond(86)
```

The framework core safely records only metadata about **which response rule and Transformer class were executed**, rather than printing the response payload itself. This design serves several critical operational purposes:
*   **Security and Privacy (PII Protection)**: Prevents sensitive data such as authentication tokens, passwords, and personally identifiable information from being permanently logged in plain text.
*   **Performance and I/O Optimization**: Prevents massive string allocation overhead (GC pressure) and disk I/O bottlenecks when dealing with large datasets or binary responses.
*   **Log Cleanliness (Noise Reduction)**: Prevents massive response bodies from flooding log streams and obscuring important error stack traces or operational diagnostics.

#### Application-Level Response Logging Pattern
When you need to inspect response payload data during API development or debugging, you can log it directly within the business action method or use a common Aspect.

To avoid confusion with framework lifecycle logs (`Response {...}`), it is recommended to use the **`Result`** prefix, which pairs naturally with the input parameter log (`Parameters {...}`):

```java
@Request("/sample/api/v1/countingNumbers")
public RestResponse countingNumbers(Translet translet) {
    if (logger.isDebugEnabled()) {
        logger.debug("Parameters {}", translet.getAllParameters());
    }

    // Business logic
    Map<String, Object> data = Map.of("comment", "Counting numbers", "list", List.of(1, 2, 3));
    RestResponse response = new SuccessResponse(data);

    if (logger.isDebugEnabled()) {
        // Use "Result" prefix to distinguish from framework "Response" logs
        logger.debug("Result {}", response);
    }
    return response;
}
```

Applying this pattern results in a clean, unambiguous log stream:
```
DEBUG ... Action {method=app.apigateway.server.api.sample.SampleActivity.countingNumbers(Translet)} - c.a.core.activity.CoreActivity.execute(654)
DEBUG ... Parameters {start=1, end=3} - a.a.s.a.sample.SampleActivity.countingNumbers(40)
DEBUG ... Result {success=true, data={comment=Counting numbers, list=[1, 2, 3]}} - a.a.s.a.sample.SampleActivity.countingNumbers(77)
DEBUG ... Response {type=transform, format=custom, transformer=com.aspectran.web.support.rest.response.SuccessResponse} - c.a.c.a.r.t.CustomTransformResponse.respond(86)
```

If you need to log response payloads across multiple APIs centrally, you can implement an `@After` advice in a shared Aspect (such as `ApiCommonAspect`) to inspect `translet.getProcessResult()` and log selectively based on URL patterns or custom annotations.

## 3. Supported Content Types

Aspectran's `DefaultRestResponse` automatically transforms data into various media types based on client requirements without requiring third-party library configuration.

| Media Type | Extension | Description |
| :--- | :--- | :--- |
| `application/json` | `.json` | Standard JSON format (`JsonWriter`, JSONP `callback` support, `*+json` vendor types, default media type) |
| `application/apon` | `.apon` | Aspectran Parameters Object Notation (APON, concise text-based format) |
| `application/xml` | `.xml` | Standard XML format (`XmlTransformResponse`, `*+xml` vendor types, root tag via `name`) |
| `text/plain` | `.txt` | Plain text output of the data's string representation |

> 💡 **Note**\
> `DefaultRestResponse` focuses on serializing structured data (JSON, APON, XML) and plain text (`text/plain`) for RESTful APIs, including extended vendor media types such as `application/problem+json` and `application/problem+xml` (`*+json`, `*+xml`). When rendering HTML views or web pages, use Aspectran's Template View Dispatchers (JSP, Pebble, FreeMarker, Thymeleaf, etc.) instead of `RestResponse`.

### Content Negotiation Priority Algorithm
`AbstractRestResponse.determineAcceptContentType(Activity)` resolves the optimal media type using a 4-step precedence order:

1.  **URL Path Extension (`favorPathExtension`)**:
    *   If the request path ends with an extension like `.json`, `.apon`, `.xml`, or `.txt`, it is normalized to lowercase (case-insensitive) and matched first. (Default: `true`)
    *   Because `ignoreUnknownPathExtensions` defaults to `true`, unrecognized extensions are ignored by default and negotiation proceeds to the `Accept` header step. A `406 Not Acceptable` error is thrown only if `ignoreUnknownPathExtensions` is explicitly set to `false`.
2.  **HTTP Accept Header (`ignoreAcceptHeader`)**:
    *   If no extension is present or no type was resolved by extension, the client's `Accept` header specificity and quality values are analyzed and matched against the server's supported media types (`supportedContentTypes`). The server's evaluation precedence is `application/json` -> `application/apon` -> `application/xml` -> `text/plain`.
    *   When the client omits the `Accept` header, it is internally resolved as `MediaType.ALL` (`*/*`), so `defaultContentType` is selected if configured, or `application/json` (the first priority) otherwise.
3.  **Default Media Type (`defaultContentType`)**:
    *   If the client specified an `Accept` header that matches none of the supported types, the instance's `defaultContentType` or the Translet setting `response.defaultContentType` (`RestResponse.RESPONSE_DEFAULT_CONTENT_TYPE`) is applied as a fallback, provided it is included in the supported types.
4.  **406 Not Acceptable**:
    *   If no compatible media type can be resolved through any of the above steps, HTTP status code `406 Not Acceptable` is returned.

In addition, if the resolved media type does not specify a `charset`, `determineResponseContentType()` checks `translet.getDefinitiveResponseEncoding()` and appends it to the `Content-Type` header automatically. If an `indent` parameter is present on the media type (e.g., `application/json;indent=2`), it sets the indentation width up to `MAX_INDENT` (8) when `prettyPrint` is enabled.

## 4. HTTP Status Code Control (Fluent API)

`AbstractRestResponse` provides various methods to intuitively configure HTTP status codes. These methods support **Method Chaining**, resulting in concise and readable code.

### 4.1 Success Responses (2xx Success)
*   `ok()`: **200 OK**. Indicates the request succeeded. (Default)
*   `created()`: **201 Created**. Indicates a new resource was created.
*   `created(String location)`: **201 Created**. Automatically adds the URI of the created resource to the `Location` response header.
*   `accepted()`: **202 Accepted**. Indicates the request has been accepted for processing, but processing has not completed.
*   `noContent()`: **204 No Content**. Indicates success, but there is no entity body to return.

### 4.2 Redirection (3xx Redirection)
*   `movedPermanently()`: **301 Moved Permanently**. Resource URI has changed permanently.
*   `seeOther()`: **303 See Other**. Directs client to get the resource at another URI.
*   `notModified()`: **304 Not Modified**. Cached resource has not been modified.
*   `temporaryRedirect()`: **307 Temporary Redirect**. Temporary redirection to another URI.

### 4.3 Client Errors (4xx Client Errors)
*   `badRequest()`: **400 Bad Request**. Malformed request syntax or invalid parameters.
*   `unauthorized()`: **401 Unauthorized**. Missing or invalid authentication credentials.
*   `forbidden()`: **403 Forbidden**. Server understood request but refuses authorization (e.g., insufficient permissions).
*   `notFound()`: **404 Not Found**. Requested resource could not be found.
*   `methodNotAllowed()`: **405 Method Not Allowed**. HTTP method is not supported for the requested resource.
*   `notAcceptable()`: **406 Not Acceptable**. Cannot generate response content matching the Accept header.
*   `conflict()`: **409 Conflict**. Request conflicts with current state of the target resource.
*   `preconditionFailed()`: **412 Precondition Failed**. Target resource precondition failed.
*   `unsupportedMediaType()`: **415 Unsupported Media Type**. Payload media type is not supported.
*   `unprocessableEntity()`: **422 Unprocessable Entity**. Request syntax is valid, but the server cannot process it due to semantic or validation errors.
*   `tooManyRequests()`: **429 Too Many Requests**. Too many requests were sent in a given amount of time (rate limiting).

### 4.4 Server Errors (5xx Server Errors)
*   `internalServerError()`: **500 Internal Server Error**. Unexpected server-side error encountered.
*   `serviceUnavailable()`: **503 Service Unavailable**. The server is temporarily unable to handle the request due to overload or maintenance.

### 4.5 General Status Code Methods
*   `setStatus(int status)`: Sets the integer HTTP status code directly.
*   `setStatus(HttpStatus status)`: Sets the status using `com.aspectran.web.support.http.HttpStatus` enum constant.
*   `getStatus()`: Returns the currently configured integer HTTP status code.

## 5. Data, Header, and Serialization Methods

In addition to status codes, methods are provided to finely control the response data and serialization behavior:

*   `setData(Object data)`: Explicitly sets the object for the `data` field in the payload (or sets the raw response data directly when using `DefaultRestResponse`).
*   `setData(String name, Object data)`: Assigns a root key `name` along with the response data. In `DefaultRestResponse`, it sets the root XML element or wraps the root JSON object; in `SuccessResponse` and `FailureResponse`, it preserves the standard `ResponsePayload` structure while setting both the root key name and the inner `data`. (When you need to return raw JSON/APON/XML without the `{"success": ..., "data": ...}` wrapper, return `new DefaultRestResponse(data)` or `new DefaultRestResponse("rootName", data)` directly instead of `SuccessResponse`.)
*   `setHeader(String name, String value)`: Sets an HTTP response header (overwrites any existing value).
*   `addHeader(String name, String value)`: Adds an HTTP response header value (supports multiple values for the same header name).
*   `prettyPrint(boolean prettyPrint)`: Determines whether to format output data (JSON, APON, XML) with indentation and line breaks.
*   `nullWritable(boolean nullWritable)`: Determines whether to include fields with `null` values during serialization. (Default: `false`)
*   `stringifyContext(StringifyContext stringifyContext)`: Explicitly specifies advanced serialization configuration via `StringifyContext`.
*   `defaultContentType(MediaType defaultContentType)`: Dynamically overrides the default media type for the instance.
*   `favorPathExtension(boolean)` / `ignoreAcceptHeader(boolean)` / `ignoreUnknownPathExtensions(boolean)`: Overrides content negotiation settings per instance.
*   `protect()`: Protects the response data payload from being exposed in logs or string representations (`toString()`). The actual HTTP payload sent to the client remains intact, while logs output `data=[PROTECTED]` to prevent plaintext leakage.
*   `protect(boolean protect)`: Explicitly sets whether to protect the response data payload.
*   `isProtected()`: Returns a boolean indicating whether the response data payload is currently protected.

## 6. Practical Examples

Practical examples demonstrating Aspectran's `${...}` path variable mapping and standard REST response classes.

### Example 1: Basic Success Response (200 OK)
Returning a retrieved entity or DTO encapsulated in a standard response.

```java
@Request("/api/user/${userId}")
public RestResponse getUser(String userId) {
    User user = userService.getUserById(userId);
    if (user == null) {
        return new FailureResponse()
                .notFound()
                .setError("USER_NOT_FOUND", "User not found: " + userId);
    }
    
    // Return data encapsulated in standard ResponsePayload with a 200 OK status code
    return new SuccessResponse(user);
}
```

**Response Data Sample (JSON):**
```json
{
  "success": true,
  "data": {
    "userId": "user-01",
    "username": "aspectran",
    "email": "user@aspectran.com"
  }
}
```

**Response Data Sample (APON - Requested via /api/user/user-01.apon):**
```apon
success: true
data: {
  userId: user-01
  username: aspectran
  email: user@aspectran.com
}
```

**Response Data Sample (XML - Requested via /api/user/user-01.xml):**

When no root name is specified on `new SuccessResponse(user)`, `<success>` and `<data>` elements are serialized directly without a wrapper. If you need a valid XML document wrapped in a single `<response>` root element, specify a root name such as `new SuccessResponse().setData("response", user)`.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<response>
  <success>true</success>
  <data>
    <userId>user-01</userId>
    <username>aspectran</username>
    <email>user@aspectran.com</email>
  </data>
</response>
```

### Example 2: Resource Creation and Location Header (201 Created)
Informing the client of the location URI of a newly created resource.

```java
@RequestToPost("/api/orders")
public RestResponse createOrder(Order order) {
    orderService.placeOrder(order);
    
    // Set 201 Created status code and automatically add the Location header
    return new SuccessResponse(order)
            .created("/api/orders/" + order.getOrderId());
}
```

**Response Header and Body Sample (HTTP):**
```http
HTTP/1.1 201 Created
Location: /api/orders/ORD-1004
Content-Type: application/json;charset=UTF-8

{
  "success": true,
  "data": {
    "orderId": "ORD-1004",
    "item": "Aspectran Pro License",
    "status": "COMPLETED"
  }
}
```

### Example 3: Validation Failure and Error Handling (400 Bad Request)
Returning a detailed error code and user-friendly message when input validation fails.

```java
@RequestToPost("/api/register")
public RestResponse register(User user) {
    if (StringUtils.isEmpty(user.getEmail())) {
        return new FailureResponse()
                .badRequest() // Set HTTP 400 status code
                .setError("REQUIRED_FIELD", "Email is a required field.");
    }
    
    userService.register(user);
    return new SuccessResponse("Registered successfully");
}
```

**Response Data Sample (JSON - Validation Failure):**
```json
{
  "success": false,
  "error": {
    "code": "REQUIRED_FIELD",
    "message": "Email is a required field."
  }
}
```

### Example 4: Authentication and Access Control (401 Unauthorized, 403 Forbidden)
Controlling secure access with clear status codes and reasons for denial.

```java
@Request("/api/admin/settings")
public RestResponse getAdminSettings(UserInfo userInfo) {
    if (userInfo == null) {
        // User not logged in (401 Unauthorized)
        return new FailureResponse()
                .unauthorized()
                .setError("UNAUTHORIZED", "Authentication is required.");
    }
    if (!userInfo.hasRole("ADMIN")) {
        // User lacks administrative privileges (403 Forbidden)
        return new FailureResponse()
                .forbidden()
                .setError("ACCESS_DENIED", "Admin privileges are required.");
    }
    
    return new SuccessResponse(configService.getAdminConfig());
}
```

**Response Data Sample (JSON - Insufficient Privileges):**
```json
{
  "success": false,
  "error": {
    "code": "ACCESS_DENIED",
    "message": "Admin privileges are required."
  }
}
```

### Example 5: Dynamic Request Body Handling (Using APON Parameters)
Injecting a client's JSON request body directly into Aspectran's `com.aspectran.utils.apon.Parameters` object. This pattern allows flexible handling of variable or dynamic request payloads without defining dedicated DTO classes for every scenario, streamlining validation and standard response construction.

```java
@RequestToPost("/api/todos")
public RestResponse createTodo(Parameters parameters) {
    String title = parameters.getString("title");
    if (StringUtils.isEmpty(title)) {
        return new FailureResponse()
                .badRequest()
                .setError("INVALID_TITLE", "Todo title is required.");
    }

    Todo todo = new Todo();
    todo.setTitle(title);
    todo.setCompleted(parameters.getBoolean("completed", false));
    todo.setOrder(parameters.getInt("order", 0));

    todoService.addTodo(todo);

    return new SuccessResponse(todo)
            .created("/api/todos/" + todo.getId());
}
```

**Sample Request Data (JSON Body):**
```json
{
  "title": "Documenting Aspectran",
  "completed": false,
  "order": 1
}
```

**Sample Response Data (JSON - 201 Created):**
```json
{
  "success": true,
  "data": {
    "id": 101,
    "title": "Documenting Aspectran",
    "completed": false,
    "order": 1
  }
}
```

### Example 6: Formatting and Custom Header Control
Formatting response data for readability and setting cache-control alongside custom metadata headers.

```java
@Request("/api/system/stats")
public RestResponse getSystemStats() {
    Map<String, Object> stats = statsService.getGlobalStats();
    
    return new SuccessResponse(stats)
            .prettyPrint(true) // Enable indentation and line breaks for readability
            .nullWritable(false) // Omit null fields
            .setHeader("Cache-Control", "no-cache, no-store, must-revalidate")
            .addHeader("X-Node-Id", "node-01")
            .addHeader("X-Response-Time", String.valueOf(System.currentTimeMillis()));
}
```

### Example 7: Protecting Sensitive Data and Safe Logging (Using protect())
When an endpoint returns sensitive data (such as security tokens, temporary passwords, or financial payment info) that should be sent to the client but must never be exposed as plaintext in server logs or common aspect loggers, chain the `protect()` method.

```java
@RequestToPost("/api/auth/token")
public RestResponse issueToken(AuthRequest authRequest) {
    TokenInfo tokenInfo = authService.generateToken(authRequest);

    // Chain .protect() to mask the data payload during string representation/logging
    RestResponse response = new SuccessResponse(tokenInfo).protect();

    if (logger.isDebugEnabled()) {
        // Calling response.toString() safely outputs data=[PROTECTED]
        logger.debug("Result {}", response);
    }
    return response;
}
```

**Actual HTTP Response Received by Client (JSON Body):**
The client receives the intact business data serialized normally via `toEntity()`.
```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-IDcBQ...",
    "tokenType": "Bearer",
    "expiresIn": 3600
  }
}
```

**Server Log Stream (Debug Log):**
In server action logs or common aspect loggers, the data payload is masked as `[PROTECTED]`, preventing plaintext exposure.
```
DEBUG ... Result {success=true, data=[PROTECTED]} - a.a.s.a.auth.AuthActivity.issueToken(52)
DEBUG ... Response {type=transform, format=custom, transformer=com.aspectran.web.support.rest.response.SuccessResponse} - c.a.c.a.r.t.CustomTransformResponse.respond(86)
```

### Example 8: Backend API Relay (Using RestRequest)
Using `RestRequest` (`@since 8.6.0`, built on Apache HttpComponents 5) to invoke external microservices or internal cluster node APIs and relaying the result directly as the current server's response. `RestRequest` offers convenient builder methods such as `.json(object)`, `.parameter(name, value)`, `.bearerToken(token)`, `.basicAuth(username, password)`, `.accept(...)`, and `.requestConfig(...)`. Calling `retrieve()` returns a `SuccessResponse` for 2xx responses and a `FailureResponse` for other status codes (wrapping JSON bodies in `JsonString` and propagating safe response headers while filtering out hop-by-hop/transport headers), providing seamless client-server symmetry.

```java
@Request("/relay/weather")
public RestResponse relayWeatherRequest(CloseableHttpClient httpClient) {
    String targetUrl = "https://internal-api.example.com/weather/today";
    
    try {
        RestRequest restRequest = new RestRequest(httpClient);
        
        // The result of RestRequest.retrieve() is already a SuccessResponse or FailureResponse
        RestResponse response = restRequest.get()
                                           .url(targetUrl)
                                           .accept(MediaType.APPLICATION_JSON)
                                           .retrieve();
        
        // Return the received standard response directly as the Translet response
        return response; 
    } catch (IOException e) {
        return new FailureResponse()
                .internalServerError()
                .setError("RELAY_ERROR", "Failed to communicate with remote server: " + e.getMessage());
    }
}
```

### Example 9: Global Exception Handling via Aspect
Intercepting exceptions thrown across the application via an `@ExceptionThrown` advice in an aspect and transforming them into standard `FailureResponse` objects ensures predictable and consistent error structures for API consumers.

In Aspectran, `@ExceptionThrown` advice methods do not receive the exception as an injected method parameter; instead, retrieve the raised exception via `translet.getRaisedException()` (or `translet.getRootCauseOfRaisedException()` for the root cause). Also, unlike `@Request` action methods, returning a `RestResponse` from an `@ExceptionThrown` method does not automatically register `CustomTransformResponse`, so you must explicitly call **`translet.transform(response)`** to reserve the response and mark the exception as handled.

```java
@Component
@Aspect
@Joinpoint(pointcut = "+: /**")
public class GlobalRestExceptionAdvice {

    private static final Logger logger = LoggerFactory.getLogger(GlobalRestExceptionAdvice.class);

    @ExceptionThrown(IllegalArgumentException.class)
    public void handleIllegalArgument(Translet translet) {
        Throwable ex = translet.getRaisedException();
        logger.warn("Invalid client argument: {}", ex.getMessage());
        
        RestResponse response = new FailureResponse()
                .badRequest()
                .setError("INVALID_PARAMETER", ex.getMessage());
        
        translet.transform(response);
    }

    @ExceptionThrown(Exception.class)
    public void handleGeneralException(Translet translet) {
        Throwable ex = translet.getRaisedException();
        logger.error("Unhandled server exception occurred", ex);
        
        RestResponse response = new FailureResponse()
                .internalServerError()
                .setError("INTERNAL_SERVER_ERROR", "An internal server error occurred.");
        
        translet.transform(response);
    }

}
```

## 7. Best Practices

1.  **Use Standard Classes**: Avoid manually constructing response bodies using `Map.of("success", true, "data", ...)` or defining custom DTOs for `success` fields. Always use `SuccessResponse` and `FailureResponse` to strictly follow the `ResponsePayload` standard specification.
2.  **Clean Empty Success Responses**: When no data payload is needed (e.g., delete operations or state toggles), return `new SuccessResponse()` or `new SuccessResponse().noContent()` to minimize payload overhead.
3.  **Establish a Project-wide Error Code Convention**: Manage error codes (`ErrorPayload.code`) as centralized constants (enums or static constants) across the project for clear client-side error handling.
4.  **Align Frontend Communication Contracts**: Web frontends and API consumers should inspect the top-level `res.success` boolean field (`if (res.success) { ... }`) to branch execution, and access `res.error.code` and `res.error.message` upon failure.
5.  **Leverage Content Negotiation**: When clients append `.json`, `.apon`, or `.xml` extensions, Aspectran automatically performs format serialization, allowing a single action method to serve multi-format APIs effortlessly.
6.  **Secure Response Logging and Separation of Concerns**: Framework `Response` logs safely output only metadata (`{type=transform, format=custom, transformer=...}`). When logging response payloads directly for application or API debugging, use the `Result` prefix to prevent ambiguity with framework logs, and ensure sensitive data such as PII or authentication tokens are masked or omitted from logs.
7.  **Apply `protect()` for Sensitive Endpoints**: APIs issuing security tokens, one-time passwords (OTP), personal identifiers, or financial accounts should enable protection by calling `new SuccessResponse(data).protect()`. Even if the response object is printed in common aspect loggers or debug statements (`logger.debug("Result {}", response)`), the payload is automatically masked as `[PROTECTED]`, achieving both developer convenience and data protection.
