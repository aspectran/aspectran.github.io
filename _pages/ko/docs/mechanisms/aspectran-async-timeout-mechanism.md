---
title: "비동기 요청 처리 및 실행 타임아웃(Timeout) 메커니즘 심층 분석"
subheadline: 메커니즘
mermaid: true
---

Aspectran은 요청 매핑 어노테이션(`@Request`, `@RequestToGet`, `@RequestToPost` 등)과 [`TransletRule`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/rule/TransletRule.java)을 통해 개별 트랜슬릿 단위의 **비동기 실행(`async`)**과 **요청 실행 타임아웃(`timeout`)**을 선언할 수 있습니다.

이 문서는 선언된 `async` 및 `timeout` 설정이 코어 실행 엔진([`CoreActivity`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/CoreActivity.java))과 3대 웹 런타임(**Servlet**, **Netty**, **Undertow**)에서 어떻게 해석되고, 어떤 스레드 모델과 원자적 경합 제어를 거쳐 `504 Gateway Timeout`, AOP 예외 처리, 리소스 정리, 그리고 스트리밍(`SseEmitter`) 연계까지 일관되게 동작하는지 내부 메커니즘을 상세히 분석합니다.

## 1. 핵심 설계 원칙과 `timeout` 우선 모델

### 1.1. `async`와 `timeout` 속성의 의미

요청 매핑 어노테이션([`@Request`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/annotation/Request.java))과 XML/APON `<translet>` 규칙에는 다음 두 속성을 지정할 수 있습니다.

*   **`async`** (`boolean`, 기본값 `false`): Servlet 환경에서 동기 컨테이너 스레드 점유를 해제하기 위해 `AsyncContext.start(...)` 기반의 비동기 디스패치로 전환할지 지정합니다. Netty와 Undertow는 기본적으로 앞단 핸들러(`NettyHttpHandler`, `LightRequestHandler`)가 모든 요청을 워커 스레드 풀 또는 가상 스레드로 분리 실행하므로, `async` 플래그는 주로 Servlet 환경의 실행 모델 제어에 의미를 가집니다.
*   **`timeout`** (`long`, 기본값 `-1L`): 개별 요청 처리에 허용되는 최대 실행 시간(밀리초)을 지정합니다. `TransletRule.getTimeout()` 값은 다음과 같이 해석됩니다.
    *   `null` 또는 `< 0`: 요청 실행 타임아웃 미설정 (컨테이너/서버 기본값 사용)
    *   `0L`: 명시적 무제한 (타임아웃 없음)
    *   `> 0L`: 지정된 밀리초 경과 시 실행 타임아웃 발동

### 1.2. `timeout` 우선 원칙 (Timeout-First Policy)

과거에는 Servlet 환경에서만 `async = true`일 때 `timeout`이 적용되었으나, 현재 Aspectran은 **런타임 간 일관성을 위해 `timeout` 우선 원칙**을 따릅니다.

*   **Servlet (`DefaultServletWebService`)**: `activity.isAsync()`가 `true`인 경우뿐만 아니라, **`async = true`가 없더라도 `timeout > 0L`이 설정되어 있으면**(일반 요청 기준, 스트리밍 제외) `request.isAsyncSupported()`가 지원되는 한 자동으로 비동기 모드(`asyncPerform()`)로 진입하여 타임아웃을 적용합니다. 만약 `timeout > 0L`인데 서블릿 또는 필터 체인에 `asyncSupported=true`가 설정되어 있지 않으면 경고 로그를 남기고 동기 경로로 폴백합니다.
*   **Netty (`DefaultNettyService`) / Undertow (`DefaultTowService`)**: `async` 선언 여부와 무관하게 `timeout > 0L`이면 항상 요청 실행 타임아웃 타이머를 활성화합니다.

### 1.3. 소켓 유휴 타임아웃과 요청 실행 타임아웃의 차이

Netty의 `NettyIdleStateHandler`(`idleTimeout`)나 Undertow의 `TowOptions.IDLE_TIMEOUT`은 **소켓 I/O 레벨의 유휴 시간**을 감시하는 장치이며, **개별 Translet(Action) 실행 시간 제한**을 대체할 수 없습니다.

*   Action 메서드가 외부 API 호출이나 DB 락 대기로 블로킹될 때 소켓 유휴 타임아웃이 발동하면, HTTP `504` 응답이나 AOP 예외 처리 없이 TCP 연결 자체가 끊어질 수 있습니다.
*   HTTP/2 멀티플렉싱 환경에서는 동일 TCP 연결 위에서 다른 스트림이 데이터를 주고받는 동안 특정 스트림의 느린 Action만 선별해 타임아웃시킬 수 없습니다.
*   따라서 요청 단위 실행 타임아웃은 서비스 계층(`DefaultServletWebService`, `DefaultNettyService`, `DefaultTowService`)이 각 요청(`Activity`) 단위로 독립 타이머를 두어 관리합니다.

### 1.4. 런타임별 구현 비교

| 구분 | Servlet ([`DefaultServletWebService`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/service/DefaultServletWebService.java)) | Netty ([`DefaultNettyService`](https://github.com/aspectran/aspectran/blob/master/with-netty/src/main/java/com/aspectran/netty/service/DefaultNettyService.java)) | Undertow ([`DefaultTowService`](https://github.com/aspectran/aspectran/blob/master/with-undertow/src/main/java/com/aspectran/undertow/service/DefaultTowService.java)) |
| :--- | :--- | :--- | :--- |
| **진입 및 디스패치** | `(isAsync() \|\| (hasTimeout && !declaredStreaming)) && request.isAsyncSupported()` 시 `asyncPerform()` | `NettyHttpHandler`가 모든 요청을 `requestExecutor`로 분리 실행 | `timeout > 0L` 시 `exchange.dispatch(SameThreadExecutor.INSTANCE, ...)`로 `endExchange()` 제어권 분리 |
| **타이머 구현** | `AsyncContext.setTimeout(timeout)` + `AsyncListener#onTimeout` | `ctx.executor().schedule(..., timeout, MILLISECONDS)` (EventLoop) | `exchange.getIoThread().executeAfter(..., timeout, MILLISECONDS)` (I/O Thread) |
| **응답 선점 제어** | `AtomicBoolean responseHandled` + `AtomicBoolean completed` | `NettyActivity.tryMarkResponseCommitted()` (`AtomicBoolean`) | `TowActivity.tryMarkResponseCommitted()` (`AtomicBoolean`) |
| **만료 시 HTTP 응답** | 미커밋 시 `504 Gateway Timeout` + `asyncContext.complete()` | 미커밋 시 `504 Gateway Timeout` (`Connection: close`는 HTTP/1.1만) | `!exchange.isResponseStarted()` 시 `504 Gateway Timeout`, 시작됨 시 연결/스트림 강제 종료 |
| **워커 스레드 제어** | `workerThread.interrupt()` + 완료 시 `Thread.interrupted()` 정리 | `workerThread.interrupt()` (EventLoop 제외) + `Thread.interrupted()` 정리 | `workerThread.interrupt()` (I/O Thread 제외) + `Thread.interrupted()` 정리 |
| **스트리밍 전환 시** | 선언된 스트림(`ResponseType.STREAM`)은 `openStream()`에 위임 | `activity.isStreaming()` 참이면 타이머 핸들러 즉시 무효화 | `activity.isStreaming()` 참이면 타이머 핸들러 즉시 무효화 |

## 2. 코어 실행 엔진 메커니즘 (`aspectran-core`)

### 2.1. `CoreActivity`의 메타데이터 보관 및 `forward()` 보호

요청이 들어와 `CoreActivity#prepare(String, MethodType, TransletRule)`가 호출되면 `TransletRule`의 `async`와 `timeout` 값이 `CoreActivity` 필드에 저장됩니다.

이때 중요한 메커니즘 중 하나는 **서버 내부 포워딩(`ForwardResponse`) 시의 타임아웃 보존**입니다. `CoreActivity#forward()`는 대상 트랜슬릿을 실행하기 위해 `prepare()`와 `perform()`을 재귀 호출하는데, 이때 `forwarding` 플래그가 `true`로 설정됩니다.

```java
if (!forwarding) {
    this.async = transletRule.isAsync();
    this.timeout = transletRule.getTimeout();
}
```

이 가드 덕분에 포워딩 대상 트랜슬릿에 별도 `timeout`이 선언되어 있지 않더라도, 최초 진입 트랜슬릿에 설정된 전체 요청 타임아웃(`activity.getTimeout()`)이 덮어써지지 않고 끝까지 유지됩니다.

### 2.2. `perform()` 전체 포함 타임아웃 경계

Aspectran은 비즈니스 액션(`produce()`)만 따로 떼어 타임아웃을 감시하지 않고, **`perform()` 전체 라이프사이클(`before` -> `produce()` -> `response()` -> 재귀 `forward()` -> `after`/`finally` -> `finish().commit()`)을 단일 타임아웃 경계로 감시**합니다. 이 설계에는 세 가지 구조적 근거가 있습니다.

1.  **뷰 렌더링과 직렬화 포함**: 실제 템플릿 렌더링(`DispatchResponse`)과 JSON/XML 직렬화(`TransformResponse`)는 `produce()`가 아니라 `response()` 단계에서 실행됩니다. 대용량 직렬화나 영속성 컨텍스트의 지연 로딩(lazy-loading) 쿼리 지연 역시 요청 실행 시간 예산 안에 포함되어야 합니다.
2.  **재귀 `forward()`의 단일 예산 관리**: `forward()`가 `perform()`을 재귀 호출하더라도 서비스 계층에서 단일 타이머가 전체 `perform()`을 감싸므로, 중첩 타이머 없이 최초 요청의 총 실행 시간 상한을 정확하게 지킬 수 있습니다.
3.  **런타임별 스트림 플러시 특성 수용**: `NettyResponseAdapter`는 `finish().commit()` 전까지 내부 `ByteBuf`에만 버퍼링하지만, `HttpServletResponseAdapter`와 `TowResponseAdapter`는 버퍼 크기를 초과하는 출력 시 `response()` 도중에 이미 소켓 전송과 네트워크 블로킹이 시작됩니다. 따라서 Servlet의 `AsyncContext.setTimeout()`과 동일하게 `perform()` 전체를 타임아웃 범위로 통일해야 전 런타임의 동작이 일치합니다.

### 2.3. `ActivityTimeoutException`과 AOP 수명 주기 보장

타임아웃 타이머가 만료되면 서비스 계층은 다음 순서로 상태를 전환합니다.

1.  `activity.markTimedOut(msg)`를 호출해 `AbstractActivity` 내부의 `timedOut` 플래그(`volatile boolean`)와 [`ActivityTimeoutException`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ActivityTimeoutException.java) 인스턴스를 기록합니다.
2.  실행 중인 워커 스레드에 `workerThread.interrupt()`를 호출해 `Thread.sleep`, `LockSupport`, `BlockingQueue`, 인터럽트를 지원하는 DB/HTTP 드라이버가 조기에 깨어나도록 유도합니다.

문제는 **애플리케이션 Action 코드가 `InterruptedException`을 내부 `try-catch`로 삼켜버리고 정상 반환하는 경우**입니다. 이를 방치하면 타임아웃이 이미 만료되어 클라이언트에게 `504` 응답을 보낸 뒤에도 `executeAfterAdvices()`(예: DB 트랜잭션 커밋)가 실행될 수 있습니다.

`CoreActivity#perform()`은 이를 차단하기 위해 실행 파이프라인의 모든 핵심 경계마다 `checkTimedOut()`을 호출합니다.

```mermaid
flowchart TD
    Start["perform() 진입"] --> Parse["parseRequest()"]
    Parse --> C1{"checkTimedOut()"}
    C1 -- "정상" --> Before["executeBeforeAdvices()"]
    Before --> C2{"checkTimedOut()"}
    C2 -- "정상" --> Produce["produce() (Action 실행)"]
    Produce --> C3{"checkTimedOut()"}
    C3 -- "정상" --> Resp["response() (뷰/변환)"]
    Resp --> C4{"checkTimedOut()"}
    C4 -- "정상" --> Fwd["forward() (필요 시)"]
    Fwd --> C5{"checkTimedOut()"}
    C5 -- "정상" --> After["executeAfterAdvices() (예: DB Commit)"]

    C1 & C2 & C3 & C4 & C5 -- "isTimedOut()" --> ThrowTimeout["ActivityTimeoutException 발생"]
    ThrowTimeout --> Catch["catch (Exception) -> setTimeoutRaisedException()"]
    Catch --> Thrown["processExceptionRules() (THROWN advice, 예: DB Rollback)"]
    Thrown --> Finally["executeFinallyAdvices() (리소스 정리)"]
    Finally --> HandleEx["handleRaisedException() (isTimedOut 시 에러 뷰 생략)"]
    HandleEx --> Finish["finish() (RequestScope/임시파일 정리, commit() 생략)"]
```

*   **`after` 어드바이스 차단**: `produce()` 또는 `response()`에서 인터럽트를 삼켰더라도 직후의 `checkTimedOut()`이 `ActivityTimeoutException`을 던지므로 `executeAfterAdvices()`로 진입하지 않습니다.
*   **`thrown` / `finally` 어드바이스 보장**: `catch` 블록은 `isTimedOut()`이 참이면 잡힌 예외의 종류와 무관하게 `setTimeoutRaisedException()`으로 예외를 `ActivityTimeoutException`으로 정규화합니다. 덕분에 `@ExceptionThrown(ActivityTimeoutException.class)` 규칙이나 DB 롤백 어드바이스(`SqlSessionAdvice` 등), 그리고 `executeFinallyAdvices()`가 모든 런타임에서 일관되게 실행됩니다.
*   **중복 응답 방지**: `handleRaisedException()`과 `finish()`는 `isTimedOut()` 상태를 확인하고 예외 뷰 렌더링 및 `getResponseAdapter().commit()`을 건너뛰며, `RequestScope` 빈 소멸과 업로드 임시 파일 정리(`cleanupFileParameters()`)만 안전하게 수행합니다.

### 2.4. 스트리밍 응답(`ResponseType.STREAM` / `SseEmitter`)과의 연계

장기 연결 스트리밍 응답([`StreamingResponse`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/response/stream/StreamingResponse.java))은 일반 요청 실행 타임아웃과 충돌하지 않도록 두 가지 규칙으로 연계됩니다.

1.  **타임아웃 폴백**: `StreamingResponse#respond(Activity)`는 `StreamingResponder.getTimeout()`이 명시되어 있으면 그 값을 우선 사용하고, `null`이면 `activity.getTimeout()`(`TransletRule.getTimeout()`)을 전달합니다. 따라서 `new SseEmitter()`처럼 기본 생성자를 사용하더라도 `@RequestToGet(value = "/sse", timeout = 30000)`으로 스트림 타임아웃을 제어할 수 있습니다.
2.  **타이머 전환 가드**: `openStream()`이 성공하여 `activity.isStreaming()`이 `true`가 되면, 요청 실행 타임아웃 핸들러(`onTimeout`, `handleExecutionTimeout`)는 `!activity.isStreaming()` 가드에 의해 즉시 무효화되고 이후 타임아웃 관리는 `ResponseStream`의 스트림 전용 타이머로 이관됩니다.

## 3. 런타임별 상세 동작 및 동시성 제어

### 3.1. Servlet 환경 (`DefaultServletWebService`)

`DefaultServletWebService`는 서블릿 컨테이너의 `AsyncContext`와 `AsyncListener`를 사용하여 비동기 실행과 타임아웃을 제어합니다.

1.  **스트리밍 선언 엔드포인트 예외 처리**: `ResponseType.STREAM`이 선언된 엔드포인트(`declaredStreaming`)는 `HttpServletResponseAdapter#openStream()` 내부에서 `startAsync()`와 스트림 타임아웃(`SseEmitter.getTimeout()` 또는 `web.sse.defaultTimeout`)을 설정해야 합니다. Jetty 12 등 일부 컨테이너에서는 디스패치 반환(`unhandle()`) 이후에 `asyncContext.setTimeout()`을 다시 호출해도 초기 타이머가 재스케줄되지 않는 특성이 있으므로, `declaredStreaming` 요청은 `service()` 단계에서 미리 `asyncPerform()`으로 진입하지 않고 `openStream()`에서 컨테이너 `AsyncContext`를 직접 시작하도록 분리되어 있습니다.
2.  **3중 원자 가드 (`workerThreadRef`, `responseHandled`, `completed`)**:
    *   `AsyncListener#onTimeout`과 `onError`, 그리고 `asyncContext.start(...)` 내부 워커 스레드는 비동기로 경합할 수 있습니다.
    *   `onTimeout`은 `!activity.isStreaming() && responseHandled.compareAndSet(false, true)`를 선점한 경우에만 `activity.markTimedOut(...)`, `workerThread.interrupt()`, 미커밋 시 `HttpServletResponse.SC_GATEWAY_TIMEOUT`(504) 전송을 수행하고, `completed.compareAndSet(false, true)` 가드로 `asyncEvent.getAsyncContext().complete()`를 정확히 1회 호출합니다.
    *   `onTimeout`이 `complete()`를 호출하지 않으면 서블릿 스펙상 컨테이너가 자체 500 에러를 내보내므로, 명시적으로 `504` 응답 후 `complete()`를 호출하는 것이 핵심입니다.
    *   워커 스레드가 뒤늦게 종료되면 `finally` 블록에서 `Thread.interrupted()`로 인터럽트 상태를 초기화하고, `completed.compareAndSet(false, true)`가 참일 때만 `completeAsyncContext()`를 호출해 중복 완료 예외를 방지합니다.

### 3.2. Netty 환경 (`DefaultNettyService` + `NettyResponseAdapter`)

Netty는 `NettyHttpHandler`가 이미 모든 요청을 `requestExecutor` 워커 스레드로 넘겨 실행하므로, `DefaultNettyService#perform()`은 EventLoop(`ctx.executor()`)에 타임아웃 작업을 예약하는 방식으로 동작합니다.

```mermaid
sequenceDiagram
    participant E as EventLoop (ctx.executor)
    participant W as Worker Thread (requestExecutor)
    participant A as NettyActivity / NettyResponseAdapter

    E->>W: processRequest()
    W->>W: activity.prepare() (timeout > 0)
    W->>E: schedule(handleExecutionTimeout, timeout ms)
    W->>W: activity.perform()

    alt 정상 완료가 먼저인 경우
        W->>A: tryMarkResponseCommitted() (CAS: false -> true)
        W->>E: timeoutFuture.cancel(false)
        A-->>E: writeAndFlush(FullHttpResponse)
        W->>W: finally: request.release()
    else 타임아웃 만료가 먼저인 경우
        E->>A: !activity.isStreaming() && tryMarkResponseCommitted()
        E->>A: activity.markTimedOut(...)
        E->>W: workerThread.interrupt()
        E-->>E: writeAndFlush(504 Gateway Timeout)
        W->>W: finally: Thread.interrupted(), releaseBuffer()
        W->>W: NettyHttpHandler finally: request.release()
    end
```

1.  **단일 커밋 권리 선점**: `NettyActivity`의 `AtomicBoolean responseCommitted`를 `NettyResponseAdapter`와 공유하여, 정상 `commit()`, 스트림 `openStream()`, 예외 `sendError()`, 그리고 타임아웃 `handleExecutionTimeout()` 중 단 하나만 `tryMarkResponseCommitted()`를 통해 응답을 쓸 수 있습니다.
2.  **`ByteBuf` 및 `FullHttpRequest` 메모리 누수 방지**:
    *   워커 스레드가 응답 버퍼에 데이터를 쓰는 도중 타임아웃되어 `commit()`이 생략되면 `NettyResponseAdapter#releaseBuffer()`가 `finally` 블록에서 미커밋 `ByteBuf`를 `ReferenceCountUtil.safeRelease()`로 안전하게 해제합니다.
    *   인바운드 `FullHttpRequest.release()`는 EventLoop 타임아웃 스레드가 건드리지 않고 오직 `NettyHttpHandler#processRequest()`의 `finally` 블록에서만 1회 실행되므로 이중 해제(`IllegalReferenceCountException`)가 발생하지 않습니다.
3.  **HTTP/2 연결 보존**: 타임아웃 `504` 응답을 보낼 때 HTTP/1.1에서는 `Connection: close`를 붙여 파이프라인 오염을 막지만, `Http2StreamChannel`인 경우에는 `Connection` 헤더를 추가하지 않아 동일 HTTP/2 연결의 다른 스트림을 훼손하지 않습니다.

### 3.3. Undertow 환경 (`DefaultTowService` + `TowResponseAdapter`)

Undertow의 `LightRequestHandler`는 `towService.service(exchange)`가 반환할 때 `exchange.isDispatched()`가 `false`이면 `Connectors.executeRootHandler()`가 즉시 `exchange.endExchange()`를 호출하는 특성을 가집니다. 따라서 `DefaultTowService`는 다음 세 가지 보호 장치를 사용합니다.

1.  **`SameThreadExecutor` 기반 제어권 분리**:
    ```java
    if (timeout != null && timeout > 0L) {
        exchange.dispatch(SameThreadExecutor.INSTANCE, () -> performWithTimeout(activity, timeout));
    }
    ```
    추가 스레드 홉 없이 현재 워커 스레드에서 그대로 `performWithTimeout()`을 실행하되, `exchange`를 dispatched 상태로 전환해 컨테이너의 자동 `endExchange()`를 막습니다.
2.  **I/O 스레드 타이머와 선점 경합**: `exchange.getIoThread().executeAfter(...)`로 타이머를 등록하고, 정상 종료(`!activity.isStreaming() && !timedOut.get()` 시 `endExchangeSafely()`)와 타임아웃 핸들러(`handleExecutionTimeout`)가 `TowActivity#tryMarkResponseCommitted()`로 경합합니다.
3.  **응답 시작 여부 분기와 블로킹 Exchange 안전 종료**:
    *   `!exchange.isResponseStarted()`이면 `HttpStatus.GATEWAY_TIMEOUT`(504) 에러 응답을 기록하고 `endExchange()`를 호출합니다.
    *   Action이 버퍼를 초과해 이미 응답 헤더와 본문 일부를 보낸 상태(`exchange.isResponseStarted()`)라면 상태 코드를 바꿀 수 없으므로 `IoUtils.safeClose(exchange.getConnection())`로 연결(HTTP/2의 경우 해당 스트림)을 중단합니다.
    *   POST 본문 읽기 등으로 `exchange.isBlocking()` 상태가 된 경우 I/O 스레드에서 직접 `endExchange()`를 호출하면 Undertow가 `blockingIoFromIOThread` 예외를 발생시키므로, `finishExchangeFromTimeout()`이 워커 스레드 풀(`exchange.getConnection().getWorker().execute(...)`)로 종료 작업을 위임합니다.

## 4. 개발 및 운영 시 고려사항

*   **Servlet 환경에서 `asyncSupported` 설정 필수**: `timeout > 0L`을 사용하는 엔드포인트가 Servlet(Undertow Servlet 모드, Jetty 등)에서 동작하려면 `WebActivityServlet`과 요청 경로상의 모든 필터(`WebActivityFilter` 등)에 `asyncSupported = true`가 설정되어 있어야 합니다.
*   **타임아웃 전용 예외 처리**: 비즈니스 로직에서 타임아웃 시 별도의 정리나 로깅이 필요하면 `@ExceptionThrown(ActivityTimeoutException.class)`를 선언합니다. 다만 `504` 응답은 타임아웃 타이머가 이미 선점하여 전송하므로, 예외 규칙 내부에서 응답 본문을 다시 쓰려 하지 않도록 주의해야 합니다.
*   **인터럽트 협조적 코드 작성**: 실행 시간 제한이 중요한 장시간 루프나 외부 호출에서는 `Thread.currentThread().isInterrupted()` 확인 및 `InterruptedException` 재전파(또는 조기 반환)를 구현하면 타임아웃 발생 시 백그라운드 워커 스레드 자원을 즉시 회수할 수 있습니다.
*   **스트리밍 엔드포인트의 타임아웃**: `SseEmitter`를 반환하는 엔드포인트는 일반 요청 타임아웃이 아니라 스트림 타임아웃(`SseEmitter(timeout)` > `@Request(timeout = ...)` > `web.sse.defaultTimeout`)으로 동작하므로, 장기 유지 스트림에는 `new SseEmitter(0L)`로 명시하거나 `timeout`을 충분히 크게 설정합니다.
