---
title: "Aspectran SSE (Server-Sent Events) 가이드"
subheadline: 핵심 가이드
---

Aspectran은 클라이언트에게 단방향 실시간 이벤트 스트림을 안정적으로 푸시할 수 있도록 **Server-Sent Events(SSE)** 기능을 내장하고 있습니다. Aspectran의 SSE 아키텍처는 특정 서블릿 API에 종속되지 않는 **프로토콜 중립 스트리밍 SPI** 위에 설계되어, **Servlet**, **Undertow(Aspectow Enterprise)**, **Netty(Aspectow Edge)** 런타임 모두에서 동일한 애플리케이션 코드로 동작합니다.

이 가이드에서는 `SseEmitter`를 이용한 기본 이벤트 전송부터 `SseEventBuilder`의 직렬화 규칙, `SseEmitterGroup`을 활용한 그룹 브로드캐스트, 컨텍스트 단위로 자동 관리되는 `SseEmitterRegistry`와 `web.sse` 설정, **SSE 스트리밍과 HTTP 세션 수명 주기의 분리**, 그리고 런타임별 동작 특성과 Graceful Shutdown 메커니즘까지 SSE 개발에 필요한 모든 내용을 상세히 다룹니다.

## 1. 아키텍처 및 핵심 구성 요소

Aspectran의 SSE 지원은 애플리케이션 개발자가 사용하는 공개 SSE API, 웹 서비스 수명 주기와 연동되는 내부 레지스트리, 그리고 하위 서버 런타임과의 연결을 추상화하는 Core 스트리밍 SPI의 세 계층으로 구성됩니다.

```
[애플리케이션 컨트롤러 / 서비스]
  ├─ SseEmitter          (개별 SSE 스트림 제어 및 이벤트 전송)
  ├─ SseEventBuilder     (SSE 프레임 포맷팅 및 JSON 직렬화)
  └─ SseEmitterGroup<K>  (키 기반 그룹핑 및 다중 대상 브로드캐스트)
          │
          ▼
[프레임워크 Core 스트리밍 SPI (com.aspectran.core.activity.response.stream)]
  ├─ StreamingResponder  (스트리밍 응답 계약 인터페이스)
  ├─ StreamingResponse   (ResponseType.STREAM 실행 엔진)
  └─ ResponseStream      (런타임별 스레드 안전 출력 채널 추상화)
          │
          ▼
[WebService 및 런타임 어댑터]
  ├─ AbstractWebService / SseEmitterRegistry  (용량 제한, 공유 하트비트, Graceful Shutdown)
  └─ HttpServletResponseAdapter / TowResponseAdapter / NettyResponseAdapter
```

### 1.1. Core 스트리밍 SPI (`com.aspectran.core.activity.response.stream`)

*   **`StreamingResponder`**: 액션 메서드가 장기 연결 스트리밍 응답을 반환하기 위한 계약 인터페이스입니다. 스트림 타임아웃(`getTimeout()`), 헤더 준비(`prepare(ResponseAdapter)`), 스트림 바인딩(`initialize(ResponseStream)`), 초기화 오류 처리(`onInitError(Throwable)`) 메서드를 정의합니다.
*   **`StreamingResponse`**: `ResponseType.STREAM`에 해당하는 `Response` 구현체입니다. 컨텍스트 초기화 시 `AnnotatedConfigParser`가 액션 메서드의 반환 타입을 검사하여 `StreamingResponder` 하위 타입(`SseEmitter` 등)인 경우 자동으로 `StreamingResponse` 규칙을 등록합니다.
*   **`ResponseStream`**: 서버별 실제 출력 채널(Servlet `AsyncContext` + `ServletOutputStream`, Undertow `StreamSinkChannel`, Netty `Channel`)을 감싸는 스레드 안전(Thread-safe) 스트림 추상화입니다. 요청을 처리한 액티비티가 종료된 이후에도 백그라운드 스레드에서 안전하게 `write()`, `flush()`, `complete()`, `completeWithError()`를 호출할 수 있습니다.

### 1.2. 공개 SSE API (`com.aspectran.web.sse`)

*   **`SseEmitter`**: `StreamingResponder`를 구현한 핵심 클래스입니다. 개발자는 액션 메서드에서 `SseEmitter` 인스턴스를 생성해 반환하기만 하면 되며, 백그라운드 스레드에서 이벤트를 비동기 전송하고 완료/타임아웃/오류 콜백을 제어할 수 있습니다.
*   **`SseEventBuilder`** (기본 구현체: **`DefaultSseEventBuilder`**): SSE 규격에 맞게 `id:`, `event:`, `retry:`, `:comment`, `data:` 필드를 조합하고 UTF-8 바이트 프레임으로 인코딩하는 빌더입니다.
*   **`SseEmitterGroup<K>`**: 사용자 ID, 채팅방 ID, 구독 토픽 등 애플리케이션 고유의 키(`K`)로 `SseEmitter`를 묶어 관리하고, 단일 직렬화 기반의 멀티캐스트/브로드캐스트와 키별 동시 연결 제한을 제공하는 유틸리티입니다.

### 1.3. 프레임워크 내부 레지스트리 (`com.aspectran.web.service`)

*   **`SseEmitterRegistry`** (기본 구현체: **`DefaultSseEmitterRegistry`**): 각 `WebService` 컨텍스트가 내부적으로 생성하고 수명 주기를 직접 관리하는 프레임워크 전용 레지스트리입니다. 글로벌 최대 연결 수(`maxEmitters`) 제한, 공유 스케줄러 기반의 유휴 하트비트(Heartbeat) 전송, 서버 종료 시 모든 활성 SSE 연결의 일괄 완료(`completeAll()`)를 자동으로 수행합니다.

> 💡 **설계 의도: `SseEmitterRegistry`와 `SseEmitterGroup`의 역할 분리**\
> `SseEmitterRegistry`는 `WebService` 소속의 프레임워크 내부 인프라로서 서버 전체 용량 보호, 유휴 연결 유지, Graceful Shutdown을 **투명하게 자동 처리**합니다. 따라서 애플리케이션 개발자는 레지스트리를 직접 생성하거나 등록할 필요 없이 `SseEmitter`만 반환하면 되며, 비즈니스 키별 그룹 전송이 필요할 때만 `SseEmitterGroup<K>`를 사용하면 됩니다.

## 2. SSE 엔드포인트 작성 및 `SseEmitter` 활용

### 2.1. 기본 엔드포인트 작성

Aspectran에서는 액션 메서드의 반환 타입을 `SseEmitter`로 선언하기만 하면 `@Transform`이나 별도의 응답 어노테이션을 붙이지 않아도 자동으로 스트리밍 응답(`ResponseType.STREAM`)으로 처리됩니다.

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
        // 1. 타임아웃 지정 (밀리초, 0 이하는 무제한, null은 서버/컨텍스트 기본값)
        SseEmitter emitter = new SseEmitter(30_000L);

        // 2. 연결 반환 전 초기 이벤트 전송 가능 (내부 버퍼링 후 스트림 오픈 시 일괄 전송)
        emitter.send(SseEmitter.event()
                .name("connected")
                .data("stream opened"));

        // 3. 백그라운드 스레드(예: 가상 스레드)에서 비동기 이벤트 전송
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

### 2.2. 내부 처리 라이프사이클

액션 메서드가 `SseEmitter`를 반환하면 `StreamingResponse.respond(Activity)`는 다음 순서로 스트리밍 채널을 엽니다.

1.  **사전 용량 검사 (`ResponseAdapter.prepareStream`)**: 응답 헤더를 커밋하기 전에 `WebService.getSseEmitterRegistry().checkCapacity()`를 호출합니다. `maxEmitters` 한도에 도달하고 `OverflowPolicy.REJECT` 정책이 설정된 경우 헤더 커밋 전에 `IllegalStateException`을 발생시킵니다.
2.  **응답 헤더 준비 (`SseEmitter.prepare`)**: SSE 표준에 필요한 응답 헤더를 설정합니다.
    *   `Content-Type`: `text/event-stream` (`SseEmitter.TEXT_EVENT_STREAM`)
    *   Encoding: `UTF-8`
    *   `Cache-Control`: `no-cache`
    *   `X-Accel-Buffering`: `no` (Nginx 등 리버스 프록시의 버퍼링 방지)
3.  **타임아웃 결정 및 스트림 오픈 (`ResponseAdapter.openStream`)**: `emitter.getTimeout()` 값을 확인합니다. 값이 `null`이면 `SseEmitterRegistry.getDefaultTimeout()`(`web.sse.defaultTimeout`)을 조회하고, 그마저 `null`이면 `Activity.getTimeout()` 또는 서버 기본값을 적용하여 `ResponseStream`을 엽니다.
4.  **스트림 초기화 및 조기 전송 플러시 (`SseEmitter.initialize`)**: `ResponseStream`의 타임아웃/오류/종료 콜백을 바인딩하고, 액션 메서드 반환 전에 호출된 `send()` 버퍼(`earlySendAttempts`)를 순서대로 `write()` 및 `flush()`합니다.
5.  **레지스트리 자동 등록 (`ResponseAdapter.onStreamInitialized`)**: `WebService.getSseEmitterRegistry().register(emitter)`를 호출하여 자동 하트비트 및 종료 드레인 대상에 등록합니다. emitter가 완료되면 자동으로 등록 해제됩니다.

### 2.3. 생성자 및 타임아웃 규칙

| 생성자 | 의미 |
| :--- | :--- |
| `new SseEmitter()` | 타임아웃을 `null`로 설정합니다. 스트림 오픈 시 `web.sse.defaultTimeout` -> `Activity.getTimeout()` -> 컨테이너 기본값 순으로 폴백됩니다. |
| `new SseEmitter(Long timeout)` | 밀리초 단위 타임아웃을 명시합니다. `0` 또는 음수를 전달하면 타임아웃을 비활성화하며, 양수를 전달하면 해당 시간(ms) 후 컨테이너 타임아웃이 발생합니다. |

### 2.4. 데이터 전송 API (`send`)

`SseEmitter`는 다양한 형태의 전송 메서드를 제공합니다. 모든 `send(...)` 메서드는 내부 락을 통해 스레드 안전하게 직렬화되며, 전송 도중 `IOException`이 발생하면 자동으로 `completeWithError(failure)`를 호출해 정리한 뒤 예외를 다시 던집니다.

*   **`send(Object object)`**: `CharSequence`는 평문 `data:`로, 그 외 객체는 JSON으로 직렬화하여 전송합니다.
*   **`send(Object object, MediaType mediaType)`**: `MediaType.APPLICATION_JSON` 또는 `MediaType.TEXT_PLAIN` 등 직렬화 힌트를 명시적으로 지정합니다.
*   **`send(SseEventBuilder builder)`**: `SseEventBuilder`로 조립한 이벤트를 빌드하여 전송합니다.
*   **`send(Consumer<SseEventBuilder> eventConsumer)`**: `emitter` 자신의 `StringifyContext`가 바인딩된 빌더를 생성해 커스터마이저에 전달한 뒤 전송합니다.
*   **`send(byte[] frame)`**: 사전에 인코딩된 UTF-8 SSE 프레임 바이트 배열을 직접 전송합니다. 빈 배열(`length == 0`)은 무시됩니다.

> ⚠️ **조기 전송과 완료 후 전송**\
> `initialize(ResponseStream)` 호출 전에 수행한 `send(...)`는 내부 리스트(`earlySendAttempts`)에 복사·보관되었다가 스트림이 열릴 때 즉시 전송됩니다. 반면 `complete()`, `completeWithError()`, 타임아웃 또는 클라이언트 연결 종료 이후에 `send(...)`를 호출하면 `IllegalStateException("SseEmitter has already completed")`가 발생합니다.

### 2.5. 완료, 오류 및 수명 주기 콜백

`SseEmitter`는 세 가지 수명 주기 콜백을 제공하며, 각각 **다중 리스너 등록**을 지원하고 각 콜백은 **최대 한 번만 실행**되도록 보장됩니다. 이미 해당 상태에 도달한 뒤에 콜백을 등록하면 등록 시점에 즉시 1회 호출됩니다.

*   **`onTimeout(Runnable callback)`**: 설정된 타임아웃이 만료되었을 때 호출됩니다.
*   **`onError(Consumer<Throwable> callback)`**: 스트림 초기화 오류, 쓰기 오류 또는 `completeWithError(cause)`로 종료될 때 호출됩니다.
*   **`onCompletion(Runnable callback)`**: 정상 완료(`complete()`), 오류, 타임아웃, 클라이언트 연결 끊김 등 **어떤 사유로든 스트림이 종료될 때** 반드시 호출됩니다. 리소스 정리(스레드 중단, 외부 구독 해제 등)를 수행하는 기본 지점으로 활용합니다.

```java
SseEmitter emitter = new SseEmitter(60_000L);
AtomicBoolean active = new AtomicBoolean(true);

emitter.onTimeout(() -> active.set(false));
emitter.onError(ex -> active.set(false));
emitter.onCompletion(() -> {
    active.set(false);
    // 외부 리스너 해제 등 정리 작업 수행
});
```

### 2.6. 개별 연결의 하트비트 제어 및 상태 조회

*   **`setHeartbeatEnabled(boolean)` / `isHeartbeatEnabled()`**: 기본적으로 모든 emitter는 `true`입니다. 특정 엔드포인트에서 프레임워크의 자동 하트비트를 끄고 애플리케이션이 직접 제어하려면 `emitter.setHeartbeatEnabled(false)`를 호출합니다.
*   **`sendHeartbeat()` / `sendHeartbeat(byte[] frame)`**: 애플리케이션 코드에서 수동으로 주석 하트비트(`:\n\n` 또는 사용자 정의 프레임)를 전송할 때 사용합니다. 일반 `send()`와 달리 스트림이 아직 초기화되지 않았거나 이미 완료된 상태에서는 예외를 던지지 않고 `false`를 반환합니다.
*   **`isInitialized()` / `isCompleted()` / `getLastSentTimeNanos()`**: 스트림 바인딩 여부, 완료 여부, 마지막 초기화 또는 전송 시각(`System.nanoTime()`)을 확인할 수 있습니다.

## 3. `SseEventBuilder`와 직렬화 규칙

`SseEventBuilder` (구현체 `DefaultSseEventBuilder`)는 W3C Server-Sent Events 명세에 맞춰 이벤트 프레임을 구성합니다.

### 3.1. 빌더 메서드와 출력 포맷

```java
byte[] frame = SseEmitter.event()
        .id("evt-1001")
        .name("order-updated")
        .reconnectTime(5000L)
        .comment("order status changed")
        .data(orderDto)
        .build();
```

위 코드는 다음과 같은 UTF-8 SSE 프레임을 생성합니다(각 이벤트는 빈 줄 `\n\n`으로 구분).

```text
id:evt-1001
event:order-updated
retry:5000
:order status changed
data:{"orderId":1001,"status":"PAID"}

```

*   **`id(String id)`**: `id:` 필드를 추가합니다. 클라이언트의 `Last-Event-ID` 기준 값이 됩니다.
*   **`name(String eventName)`**: `event:` 필드를 추가합니다. 브라우저 `EventSource.addEventListener(eventName, ...)`와 매칭됩니다.
*   **`reconnectTime(long reconnectTimeMillis)`**: `retry:` 필드를 추가해 클라이언트의 자동 재연결 대기 시간(밀리초)을 지정합니다.
*   **`comment(String comment)`**: `:`로 시작하는 SSE 주석 줄을 추가합니다. 개행이 포함된 경우 각 줄 앞에 `:`가 붙습니다.
*   **`data(Object object)` / `data(Object object, MediaType mediaType)`**: 페이로드를 직렬화하여 `data:` 줄을 추가합니다.
*   **`build()`**: 구성된 프레임을 빈 줄로 종결한 UTF-8 `byte[]`를 반환합니다. 아무 필드도 추가되지 않았으면 빈 배열(`new byte[0]`)을 반환합니다.

### 3.2. 페이로드 직렬화 및 보안 처리

`DefaultSseEventBuilder`는 외부 라이브러리 의존성 없이 Aspectran의 `JsonWriter`를 사용하여 다음과 같이 동작합니다.

1.  **JSON vs 평문 판별**:
    *   `mediaType`이 JSON(`mediaType.isJson()`)이거나, `mediaType == null`이면서 `object`가 `CharSequence`가 아닌 경우 `JsonWriter`로 JSON 직렬화합니다. 기본적으로 SSE `data:` 라인 규격에 맞추기 위해 한 줄짜리 compact JSON(`prettyPrint = false`)으로 출력됩니다.
    *   `mediaType`이 비-JSON(`MediaType.TEXT_PLAIN` 등)이거나 `CharSequence`인 경우 `object.toString()` 결과를 그대로 사용합니다.
2.  **멀티라인 자동 분할**: `data`나 `comment` 문자열에 `\r\n`, `\r`, `\n`이 포함되어 있으면 줄 단위로 분할하여 모든 줄에 `data:` 또는 `:` 접두사를 자동으로 붙입니다.
3.  **제어 문자(개행) 인젝션 방지**: `id:`와 `event:` 필드 값에 `\r` 또는 `\n`이 들어있으면 `sanitizeFieldValue()`가 개행 문자를 모두 제거하여 임의의 SSE 필드가 주입되는 것을 방지합니다.

### 3.3. `StringifyContext` 적용 방법과 주의사항

날짜 포맷, `null` 필드 출력 여부(`nullWritable`) 등 JSON 직렬화 규칙을 커스터마이징하려면 `StringifyContext`를 사용합니다.

*   **인스턴스 바인딩 방식 (권장)**: `emitter.setStringifyContext(stringifyContext)`를 설정한 뒤 다음 중 하나로 이벤트를 전송합니다.
    *   `emitter.send(payload)`
    *   `emitter.send(event -> event.id("1").name("update").data(payload))`
    *   `emitter.send(emitter.createEventBuilder().name("update").data(payload))`
*   **정적 팩토리 직접 전달 방식**: `SseEmitter` 인스턴스 없이 사전 인코딩 프레임을 만들 때는 `SseEmitter.event(stringifyContext)`를 사용합니다.

> ⚠️ **`SseEmitter.event()` 정적 메서드 사용 시 주의**\
> `SseEmitter.event()`는 정적(static) 팩토리 메서드이므로 특정 `SseEmitter` 인스턴스에 설정된 `stringifyContext`를 참조하지 못합니다. 또한 `.data(payload)`가 호출되는 시점에 즉시 JSON 문자열로 변환됩니다. 따라서 `emitter.setStringifyContext(ctx)`를 설정한 경우에는 `emitter.send(SseEmitter.event().data(payload))` 대신 **`emitter.send(event -> event.data(payload))`** 또는 **`emitter.createEventBuilder()`**를 사용해야 설정한 `StringifyContext`가 반영됩니다.

### 3.4. `Last-Event-ID`를 활용한 재연결 복구

클라이언트(`EventSource`)가 `id:`가 포함된 이벤트를 수신한 뒤 연결이 끊어져 자동 재접속하면, HTTP 요청 헤더에 `Last-Event-ID`를 실어 보냅니다. Aspectran에서는 재연결 시 유실 이벤트 복구 로직이 도메인 저장소와 비즈니스 규칙에 의존하므로 프레임워크가 자동 재생을 수행하지 않으며, 대신 컨트롤러에서 오타 없이 헤더를 읽을 수 있도록 `SseEmitter.LAST_EVENT_ID_HEADER` (`"Last-Event-ID"`) 상수를 제공합니다.

```java
@RequestToGet("/sse/events")
public SseEmitter subscribe(Translet translet) throws IOException {
    String lastEventId = translet.getRequestAdapter().getHeader(SseEmitter.LAST_EVENT_ID_HEADER);
    SseEmitter emitter = new SseEmitter(0L);

    if (lastEventId != null) {
        // lastEventId 이후 누락된 이벤트를 저장소/버퍼에서 조회해 순차 전송
        for (EventRecord missed : eventStore.findAfter(lastEventId)) {
            emitter.send(e -> e.id(missed.id()).name(missed.type()).data(missed.payload()));
        }
    }
    return emitter;
}
```

## 4. `SseEmitterGroup<K>`를 활용한 그룹 관리 및 브로드캐스트

여러 사용자에게 개별 알림을 보내거나 특정 채팅방/토픽 단위로 이벤트를 브로드캐스트할 때는 `com.aspectran.web.sse.SseEmitterGroup<K>`를 빈(Bean) 또는 서비스 필드로 선언해 사용합니다.

### 4.1. 주요 특징

*   **자동 정리 및 메모리 누수 방지**: `add(key, emitter)` 시 `emitter.onCompletion(() -> remove(key, emitter))`를 자동으로 등록합니다. 연결이 완료·만료·실패로 닫히면 해당 emitter가 제거되고, 빈 키 버킷(`KeyBucket`)은 즉시 회수됩니다.
*   **단일 직렬화(Single Serialization)**: `send(key, ...)` 및 `broadcast(...)`는 대상 emitter가 100개이더라도 `SseEventBuilder`를 단 한 번만 평가하여 UTF-8 `byte[]` 프레임을 만든 뒤 모든 대상에게 공유 전달합니다.
*   **부분 실패 격리(Partial Failure Isolation)**: 여러 대상에게 전달하는 도중 특정 emitter에서 쓰기 실패(`IOException` 또는 `IllegalStateException`)가 발생해도 예외를 삼키고 디버그 로그만 남긴 뒤 나머지 emitter에 계속 전달합니다. 반환값 `int`는 실제로 전송에 성공한 emitter 수입니다.

### 4.2. 키별 동시 연결 제한 (`OverflowPolicy`)

한 사용자나 키가 브라우저 탭을 과도하게 열어 연결을 독점하는 것을 방지하기 위해 키당 최대 emitter 수를 제한할 수 있습니다.

*   **`new SseEmitterGroup<>()`**: 키당 연결 수 무제한
*   **`new SseEmitterGroup<>(int maxEmittersPerKey)`**: 초과 시 `OverflowPolicy.REJECT` 적용 (`IllegalStateException` 발생)
*   **`new SseEmitterGroup<>(int maxEmittersPerKey, OverflowPolicy overflowPolicy)`**:
    *   `SseEmitterGroup.OverflowPolicy.REJECT`: 새 `add()` 호출 시 `IllegalStateException`을 던져 거부합니다.
    *   `SseEmitterGroup.OverflowPolicy.CLOSE_OLDEST`: 해당 키에서 가장 오래된 emitter를 버킷에서 꺼내 `complete()`로 종료한 뒤 새 emitter를 받아들입니다.

### 4.3. `Initializer`를 이용한 안전한 초기 상태 전송

그룹에 emitter를 등록한 직후 초기 스냅샷이나 놓친 이벤트를 보내다가 예외가 발생하면, 컨트롤러가 `SseEmitter`를 반환하기 전에 고아 emitter가 그룹에 남을 수 있습니다. `add(key, emitter, initializer)` 오버로드를 사용하면 초기화 콜백 중 예외가 발생할 때 그룹에서 자동 `remove`하고 `emitter.completeWithError(cause)`까지 정리한 뒤 예외를 전파합니다.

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

### 4.4. `SseEmitterGroup` 주요 관리 메서드

| 메서드 | 설명 |
| :--- | :--- |
| `add(K key, SseEmitter emitter)` | 키에 emitter를 등록하고 완료 콜백을 연결합니다. 이미 완료된 emitter는 무시합니다. |
| `add(K key, SseEmitter emitter, Initializer<E> initializer)` | 등록 직후 초기화를 수행하며, 실패 시 자동 제거 및 `completeWithError` 처리합니다. |
| `remove(K key, SseEmitter emitter)` | emitter를 완료시키지 않고 그룹에서만 제거합니다. |
| `send(K key, ...)` | 특정 키의 모든 emitter에 데이터, `Consumer<SseEventBuilder>`, 또는 `byte[]`를 전송합니다. |
| `broadcast(...)` | 모든 키의 전체 emitter에 데이터, `Consumer<SseEventBuilder>`, 또는 `byte[]`를 브로드캐스트합니다. |
| `complete(K key)` / `completeAll()` | 특정 키 또는 전체 emitter를 `complete()`로 종료하고 그룹에서 비웁니다. |
| `size()` / `size(K key)` / `isEmpty()` / `hasKey(K key)` | 전체 또는 키별 활성 emitter 수와 존재 여부를 조회합니다. |
| `getKeys()` / `getEmitters()` / `getEmitters(K key)` | 현재 활성 키 또는 emitter 목록의 불변 스냅샷을 반환합니다. |
| `setStringifyContext(StringifyContext)` / `createEventBuilder()` | 그룹 공용 프레임 생성 시 사용할 `StringifyContext`를 설정·활용합니다. |

## 5. `SseEmitterRegistry`와 `web.sse` 전역 설정

### 5.1. 컨텍스트별 자동 관리 구조

`AbstractWebService`는 각 웹 서비스 인스턴스(컨텍스트별 독립, 파생 서비스 포함)마다 자체 `DefaultSseEmitterRegistry`를 생성하고 `WebService`의 시작·정지 수명 주기와 함께 관리합니다.

*   외부에는 조회·용량 점검·등록 계약을 담은 `com.aspectran.web.service.SseEmitterRegistry` 인터페이스만 노출하며(`webService.getSseEmitterRegistry()`), `DefaultSseEmitterRegistry`의 생성자와 수명 주기/설정 제어는 `com.aspectran.web.service` 패키지 내부로 캡슐화되어 있습니다.
*   컨텍스트 재로딩(`restart()`) 시에도 기존 레지스트리가 정상 중지(`stop()`)된 뒤 깔끔하게 다시 시작(`start()`)될 수 있도록 설계되어 있습니다.

### 5.2. `aspectran-config.apon` 설정 (`web.sse`)

`aspectran-config.apon`의 `web` 섹션 아래 `sse` 블록(`com.aspectran.core.context.config.WebSseConfig`)을 통해 컨텍스트 단위로 SSE 동작을 세밀하게 제어할 수 있습니다.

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

| 설정 키 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | 컨텍스트 SSE 레지스트리 자동 추적 및 하트비트 기능 활성화 여부. `false`로 설정하면 용량 검사 및 레지스트리 등록을 수행하지 않습니다. |
| `heartbeatInterval` | `long` | `15000` (15초) | 유휴 emitter에 하트비트를 보내기까지의 비활성 기준 시간(밀리초). `0` 이하로 설정하면 자동 하트비트를 비활성화합니다. |
| `heartbeatComment` | `string` | `""` (빈 문자열) | 하트비트 프레임에 실을 SSE 주석 텍스트. 기본 빈 문자열은 `:\n\n`을 생성하며, `"ping"` 지정 시 `:ping\n\n`을 전송합니다. |
| `defaultTimeout` | `long` | 미설정 (`null`) | `new SseEmitter()`처럼 emitter 타임아웃이 `null`일 때 적용할 컨텍스트 기본 타임아웃(밀리초). |
| `maxEmitters` | `int` | `0` (무제한) | 해당 `WebService` 컨텍스트에서 동시에 허용할 최대 활성 `SseEmitter` 수 (`0` 이하는 무제한). |
| `overflowPolicy` | `string` | `"REJECT"` | `maxEmitters` 초과 시 적용할 정책 (`REJECT`: `IllegalStateException` 발생, `CLOSE_OLDEST`: 가장 오래된 emitter를 완료시켜 축출). |
| `asyncHeartbeat` | `boolean` | `false` (Servlet 런타임은 기본 `true`) | 하트비트 쓰기를 별도 실행기(미지정 시 가상 스레드)로 비동기 디스패치할지 여부. |

### 5.3. 공유 스케줄러 기반 하트비트 동작 원리

`DefaultSseEmitterRegistry`는 연결마다 별도 타이머 스레드를 만들지 않고 컨텍스트당 하나의 데몬 스케줄러(`SseHeartbeat-<contextName>-`)를 지연 생성해 공유합니다.

1.  **지연 시작(Lazy Start)**: `heartbeatInterval > 0`이고 `isHeartbeatEnabled() == true`인 emitter가 최초로 등록될 때 스케줄러가 시작됩니다.
2.  **체크 주기 계산**: 스케줄러 점검 주기는 `Math.clamp(heartbeatIntervalMillis / 2L, 100L, 5000L)` 밀리초(최소 100ms, 최대 5초)로 자동 산정됩니다.
3.  **유휴 연결 선별 전송**: 각 틱마다 이미 초기화된 활성 emitter의 `System.nanoTime() - emitter.getLastSentTimeNanos()`를 비교하여, 실제로 `heartbeatIntervalMillis` 이상 아무 데이터도 보내지 않은 유휴 연결에만 하트비트를 전송합니다. 최근에 일반 이벤트를 보낸 활성 연결은 불필요한 하트비트를 건너뜁니다.
4.  **장애 연결 자동 정리**: 하트비트 전송 중 `IOException` 또는 `IllegalStateException`이 발생하면(예: 클라이언트가 이미 소켓을 닫은 경우) 해당 emitter를 완료 처리하고 레지스트리에서 즉시 제거합니다.

## 6. 런타임별 동작 특성 및 Graceful Shutdown

### 6.1. Servlet 환경 (`aspectran-web-servlet`)

*   **`asyncSupported` 필수 설정**: `HttpServletResponseAdapter`는 `HttpServletRequest.startAsync()`를 사용하여 스트림을 엽니다. 서블릿 컨테이너 설정(`TowServlet`/`TowFilter`, `JettyServlet`/`JettyFilter`, 또는 `web.xml`)에서 `WebActivityServlet`과 요청 경로에 걸친 모든 서블릿 필터에 비동기 지원(`asyncSupported`)이 활성화되어 있지 않으면 `IllegalStateException`이 발생합니다.
*   **이미 시작된 `AsyncContext`의 타임아웃 처리**: 트랜슬릿에 `async="true"`가 선언되었거나 선행 서블릿 필터 등이 이미 `AsyncContext`를 시작해 컨테이너로 디스패치가 반환된 상태(`request.isAsyncStarted() == true`)에서는, 서블릿 컨테이너(예: Undertow Servlet)에 따라 `AsyncContext.setTimeout(long)` 호출 시 `IllegalStateException`이 발생할 수 있습니다. Aspectran은 이 경우 기존 `AsyncContext`에 설정된 타임아웃을 우선 존중하여 예외를 전파하지 않고 디버그 로그만 남긴 뒤 스트림을 정상 오픈합니다.
*   **비동기 하트비트 기본 활성화**: Servlet 스트림의 `write()` / `flush()`는 블로킹 I/O로 동작하므로, 느린 클라이언트 한 명 때문에 공유 하트비트 스케줄러 스레드가 멈추지 않도록 `AbstractServletWebService`는 `web.sse.asyncHeartbeat`가 명시되지 않은 경우 기본값을 `true`로 설정하여 가상 스레드 풀을 통해 하트비트를 격리 실행합니다.

**Undertow 서블릿 컨텍스트 (`TowServlet`) 설정 예:**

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

**Jetty 서블릿 컨텍스트 (`JettyServlet` 및 `JettyFilter`) 설정 예:**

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

> 💡 **서블릿 필터 사용 시 주의**\
> `WebActivityFilter` 등 서블릿 필터(`TowFilter`, `JettyFilter`, 또는 `web.xml`의 `<filter>`)를 함께 등록한 경우, 필터에도 동일하게 `asyncSupported`를 `true`로 설정해야 비동기 SSE 요청이 정상 처리됩니다.

**외부 서블릿 컨테이너(`web.xml`) 배포 시 설정 예:**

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

### 6.2. Undertow 환경 (`aspectran-with-undertow`)

*   **논블로킹 채널 스트리밍**: `TowResponseAdapter`는 Undertow의 `StreamSinkChannel` 기반 논블로킹 쓰기/드레인 모델(`TowResponseStream`)로 동작합니다.
*   **사전 드레인 연동**: `AbstractTowServer.shutdown()` 실행 시 `GracefulShutdownHandler`가 새 요청을 거부한 뒤 `awaitShutdown()`으로 들어가기 **직전**에 `requestHandlerFactory.prepareShutdown()`(`WebService.prepareShutdown()`)을 호출합니다. Jetty 서버(`JettyServer.prepareWebServicesForShutdown()`) 역시 동일하게 `WebService.prepareShutdown()`을 선행 호출하므로, 오래 열려 있는 SSE 연결이 서버 종료 대기를 가로막지 않고 즉시 정상 종료됩니다.

### 6.3. Netty 환경 (`aspectran-with-netty`)

*   **HTTP/1.1 및 HTTP/2 스트리밍**: `NettyResponseAdapter`는 HTTP/1.1의 경우 `Transfer-Encoding: chunked` 모드로, HTTP/2의 경우 네이티브 스트림 프레임으로 SSE 데이터를 전송합니다.
*   **유휴 타임아웃(Idle Timeout)과의 연동**: 스트림이 열리면 `NettyIdleStateHandler.streamOpened()`가 호출되어 읽기 유휴 감지가 아닌 **쓰기 유휴(writer-idle) 기준**으로 전환됩니다. 따라서 클라이언트가 초기 요청 이후 아무 데이터를 보내지 않더라도, `web.sse.heartbeatInterval`을 서버 `idleTimeout`보다 짧게 유지하면 연결이 끊기지 않고 안정적으로 유지됩니다.

### 6.4. Graceful Shutdown 전체 흐름

서버나 웹 컨텍스트가 종료될 때 `AbstractWebService`는 다음 순서로 SSE 및 스트리밍 연결을 안전하게 드레인합니다.

1.  **사전 드레인 (`prepareShutdown()` / `doStopping()`)**:
    *   `DefaultSseEmitterRegistry.stop()`을 호출하여 하트비트 스케줄러와 비동기 하트비트 실행기를 즉시 중단하고, 레지스트리에 등록된 모든 `SseEmitter`에 대해 `completeAll()`을 실행합니다.
    *   각 emitter의 `complete()`가 호출되면 연결된 `ResponseStream.complete()`가 실행되어 HTTP 청크 종결 프레임(예: Netty `LastHttpContent.EMPTY_LAST_CONTENT`, Undertow 채널 종료, Servlet `AsyncContext.complete()`)을 기록하고 클라이언트에 정상 종료를 알립니다.
2.  **안전망 정리 (`activeStreams`)**: 레지스트리 등록 이전이나 비-SSE 스트리밍 등 `WebService`에 추적된 나머지 활성 `ResponseStream`도 순회하며 `complete()`로 마무리를 보장합니다.
3.  **컨테이너 종료**: 열려 있던 모든 스트리밍 요청이 닫힌 뒤 Undertow/Jetty/Netty의 정상 종료 단계가 깔끔하게 마무리됩니다.

## 7. SSE 스트리밍과 HTTP 세션 수명 주기

SSE 연결은 수 분에서 수 시간 동안 열려 있는 장기 응답(Long-lived response)인 반면, HTTP 세션을 열람·갱신하는 애플리케이션 요청 트랜잭션은 초기 컨트롤러 및 어드바이스(`after` / `finally`) 실행이 끝나는 시점에 완료되어야 합니다. Aspectran은 런타임이 세션을 잘못 붙잡고 있지 않도록 **초기 요청 트랜잭션과 스트리밍 응답 수명을 분리**하여 관리합니다.

### 7.1. 왜 초기 요청 종료 시 세션을 완료해야 하는가

서블릿 컨테이너나 HTTP 서버의 기본 요청 수명 주기에서는 비동기 스트림(`AsyncContext` 또는 `HttpServerExchange`)이 완전히 닫힐 때까지 요청이 "진행 중"인 것으로 간주됩니다. 만약 SSE가 열린 전체 시간 동안 세션의 활성 요청 카운터(`active requests`)가 `1` 이상으로 유지되면 다음과 같은 부작용이 발생합니다.

1.  **유휴 세션 자동 만료(Idle Timeout) 무력화**: Aspectran `ManagedSession`과 Jetty 세션 핸들러는 `requests == 0`이 되어야 비활성 타이머(`SessionInactivityTimer`)를 다시 시작합니다. 사용자가 브라우저 탭을 열어 둔 채 장시간 아무 조작 없이 자리를 비워도 `maxInactiveInterval`에 따른 세션 만료가 동작하지 않게 됩니다.
2.  **`SessionStore` 영속화 지연**: `ManagedSession.complete()`와 `AbstractSessionCache.release()`는 `requests == 0`일 때만 `SessionStore`에 세션을 저장합니다. SSE가 열린 동안 다른 일반 페이지 요청으로 세션 속성을 변경하더라도, SSE 연결이 닫히기 전까지는 파일·DB·Redis 등 외부 저장소에 변경 내용이 반영되지 않습니다.
3.  **클러스터링 환경의 불일치 및 조기 삭제 위험**: `requests > 0`인 동안에는 `ManagedSession.access()`의 `refreshSession()`이 실행되지 않아 다른 노드의 세션 변경을 읽어오지 못합니다. 또한 저장소의 `expiry` 시각이 제때 갱신되지 않으므로, 다른 노드의 `HouseKeeper`가 저장소 기준 만료 시각만 보고 해당 세션을 만료된 것으로 판단해 삭제할 위험이 생깁니다.
4.  **메모리 캐시 축출 방해 및 활성 세션 슬롯 점유**: 캐시 축출(`evictionIdleSecs`) 또한 `requests <= 0`인 세션만 대상으로 삼으므로, 유휴 SSE 연결이 메모리 캐시 및 `maxActiveSessions` 한도를 계속 점유합니다.

### 7.2. 런타임별 세션 조기 완료 메커니즘

Aspectran은 `StreamingResponse.respond()` 직후가 아니라 **`after` / `finally` 어드바이스까지 모두 실행된 `removeCurrentActivity()` 시점**에 세션을 조기 완료(`complete()`)합니다. 덕분에 어드바이스에서 세션을 안전하게 참조할 수 있으며, 스트림이 열린 직후부터 세션의 활성 요청 카운터는 즉시 `0`으로 복귀합니다.

| 실행 환경 | 구현 주체 및 메커니즘 | 동작 보장 |
| :--- | :--- | :--- |
| **Netty** (`aspectran-with-netty`) | `NettyActivity.removeCurrentActivity()` | `StreamingResponder` 반환 및 어드바이스 종료 직후 `NettySessionAdapter.complete()`를 호출해 즉시 `requests = 0` 처리 |
| **Undertow 네이티브** (`aspectran-with-undertow`) | `TowActivity.removeCurrentActivity()` + `TowSessionManager` | `isOriginalActivity() && isStreaming()`일 때 `TowSessionManager.completeActiveSession(exchange)` 호출. `SESSION_COMPLETED` 마커로 이후 `exchange` 종료 시 `LightRequestHandler`의 `ExchangeCompletionListener`가 세션을 재조회(`access()`)하거나 중복 완료하지 않도록 멱등성 보장 |
| **Undertow 서블릿** (`aspectran-with-undertow` + `web-servlet`) | `ServletWebActivity.removeCurrentActivity()` + `ServletRequestHandlerFactory` | 서블릿 컨텍스트 배포 시 `ServletContext`의 `ServletWebService.STREAMING_SESSION_COMPLETER_ATTR_NAME` 속성에 완료 훅 등록. 스트리밍 Activity 종료 시 `ServletRequestWrapper`를 언래핑해 얻은 `HttpServerExchange`에 대해 `TowSessionManager.completeActiveSession(exchange)` 실행(`async="true"` 비동기 디스패치 포함) |
| **내장 Jetty 12** (`aspectran-with-jetty` + `web-servlet`) | `JettyWebAppContext` + `JettySessionHandler` | `JettyWebAppContext.deferredInitialize()`에서 `STREAMING_SESSION_COMPLETER_ATTR_NAME`에 `jettySessionHandler::completeActiveSession` 등록. `JettySessionHandler`가 `addSessionStreamWrapper(Request)`를 오버라이드해 `SESSION_COMPLETED_ATTR` 가드를 적용함으로써, 조기 `complete(session)` 호출 후 스트림 종료(`succeeded()` / `failed()`) 시 `ManagedSession.release()`가 중복 차감되지 않도록 보장 |
| **외부 서블릿 컨테이너** (Tomcat / 일반 WAR) | 컨테이너 기본 정책 또는 옵션 제어 | **Tomcat**은 기본 설정(`org.apache.catalina.session.StandardSession.ACTIVITY_CHECK=false`)에서 초기 디스패치 종료 시 `endAccess()`를 호출해 타이머를 복원하며, `-Dorg.apache.catalina.session.StandardSession.ACTIVITY_CHECK=true`로 설정한 경우에만 `AsyncContext` 종료까지 세션을 유지합니다. Aspectran 전용 핸들러를 거치지 않는 **일반 외부 WAR 배포**는 표준 `HttpSession` API에 조기 완료 훅이 없으므로 컨테이너 기본 동작을 따릅니다. |

### 7.3. 세션 만료 이후 SSE 처리 정책 (애플리케이션 선택 영역)

초기 요청 종료 시 세션 `complete()`가 정상적으로 호출되면, 사용자가 오랫동안 다른 페이지나 API를 요청하지 않을 때 서버에서 세션이 정상 만료됩니다. 이때 이미 열려 있는 SSE 스트림과 브라우저 화면을 어떻게 다룰지는 서비스의 UX·보안 요구에 따라 다르므로, Aspectran은 `SseEmitterRegistry`와 `SessionListener`를 프레임워크 차원에서 강제 결합하지 않습니다. 애플리케이션은 다음 두 가지 시나리오 중 목적에 맞는 패턴을 선택해 구현합니다.

#### 패턴 A: 보조 채널형 (알림 배지, 작업 완료 통지 등)

*   **화면 유지 + 지연 인증 확인 (기본 무연동 방식)**: 사용자가 다른 메뉴를 클릭하거나 API를 호출하기 전까지는 현재 화면을 유지하고, 실제 상호작용 시점에만 인증 인터셉터가 세션 만료를 감지해 로그인 화면으로 이동시킵니다. 별도의 세션 리스너 연동이 필요하지 않습니다(단, SSE로 민감한 개인 데이터를 푸시하는 경우에는 아래 즉시 종료 방식을 사용해야 합니다).
*   **세션 만료·로그아웃 즉시 SSE 종료 (개발자 직접 연동)**: 보안 콘솔이나 개인화 대시보드처럼 세션 만료 시 즉시 SSE를 닫아야 한다면, `SseEmitterGroup<String>` 등에 `sessionId`(`translet.getSessionAdapter().getId(false)`) 키로 emitter를 묶어 둔 뒤 `SessionListener.sessionDestroyed(...)`(Aspectran `SessionManager` 기반) 또는 `HttpSessionListener.sessionDestroyed(...)`(서블릿 컨테이너 기반)에서 `emitterGroup.complete(sessionId)`를 호출합니다.
    *   필요 시 `complete()` 직전에 `session-expired` 같은 커스텀 이벤트를 전송해 브라우저가 즉시 `eventSource.close()` 후 로그인 페이지로 이동하도록 안내할 수 있습니다.
    *   `ManagedSession.invalidate()`는 내부 세션 락을 잡은 상태에서 리스너를 호출하므로, 리스너 내부에서 다수 emitter를 닫거나 I/O를 수행할 때는 락 경합을 피하기 위해 비동기 실행기로 위임하는 편이 안전합니다.

> ⚠️ **세션 만료 후 브라우저 `EventSource` 재연결 루프 방지**\
> 브라우저의 표준 `EventSource`는 서버 연결이 닫히면 `retry` 시간(기본 약 3초)마다 자동으로 재접속을 시도합니다. 만약 세션이 만료된 상태에서 SSE 재연결 요청(`/sse/...`)을 받은 인증 어드바이스/인터셉터가 `302 Redirect -> /login`이나 `200 OK (로그인 HTML)`를 반환하면 `EventSource`가 잘못된 응답을 받고 재시도 루프에 빠질 수 있습니다. 따라서 SSE 엔드포인트에서 미인증 상태가 감지되면 리다이렉트 대신 **`401 Unauthorized` (또는 `204 No Content`)**를 명확히 반환하여 브라우저가 자동 재연결을 중단하도록 처리하세요.

#### 패턴 B: 주 기능형 (실시간 모니터링 대시보드 등)

사용자가 별도의 페이지 이동 없이 모니터링 대시보드 화면만 장시간 열어 두고 바라보는 서비스에서는, SSE가 세션을 붙잡지 않는 대신 **명시적인 세션 유지 전략**이 필요합니다.

1.  **클라이언트 주기적 Keep-Alive 요청 (권장)**: 대시보드 탭이 실제로 포그라운드(`document.visibilityState === "visible"`)에 있을 때만 `maxInactiveInterval`보다 짧은 주기로 경량 엔드포인트(`GET /session/ping` 등)를 호출해 세션을 연장합니다. 탭이 닫히거나 백그라운드로 오래 전환되면 세션이 자연스럽게 만료됩니다.
2.  **전용 세션 타임아웃 조정**: 모니터링 전용 모드 또는 전용 계정에 한해 `session.setMaxInactiveInterval(...)`로 충분한 유휴 시간을 부여합니다.
3.  **세션 비의존 토큰 스트림 분리**: 스트림 엔드포인트 자체는 `HttpSession`을 사용하지 않고 단기 서명 토큰/헤더로 인증하며, 토큰 만료 시 클라이언트가 갱신 후 재연결하도록 구성합니다.

## 8. 실전 개발 체크리스트

*   **클라이언트 단절 감지 및 스레드 누수 방지**: 백그라운드 스레드에서 주기적으로 이벤트를 푸시하는 경우, `emitter.send(...)`에서 `IOException` 또는 `IllegalStateException`이 발생하거나 `onCompletion` 콜백이 호출되면 루프를 즉시 탈출하도록 작성해야 합니다.
*   **리버스 프록시 환경 점검**: Aspectran이 `Cache-Control: no-cache`와 `X-Accel-Buffering: no` 헤더를 기본 설정하지만, 앞단 Nginx/ALB/로드밸런서 자체의 `proxy_read_timeout`이나 `idleTimeout`이 하트비트 주기보다 짧으면 프록시가 먼저 연결을 끊을 수 있으므로 `web.sse.heartbeatInterval`보다 충분히 길게 잡아야 합니다.
*   **다중 컨텍스트 환경**: 하나의 서버에 여러 `WebService` 컨텍스트(예: `root`, `admin`, `api`)가 공존하는 경우, 각 컨텍스트는 독립된 `SseEmitterRegistry`와 `web.sse` 설정을 가지므로 `maxEmitters`와 하트비트 정책을 컨텍스트별로 다르게 구성할 수 있습니다.
*   **`StringifyContext` 일관성 유지**: emitter에 커스텀 `StringifyContext`를 지정한 경우 `emitter.send(event -> ...)` 또는 `emitter.createEventBuilder()`를 사용하고, `SseEmitterGroup`으로 브로드캐스트할 때는 `group.setStringifyContext(...)`를 별도로 설정해야 그룹 공유 프레임에도 동일한 JSON 직렬화 규칙이 적용됩니다.
*   **세션 만료 및 재연결 응답 분리**: SSE 요청을 처리한 직후 세션 활성 카운트는 자동으로 `0`이 되므로, 세션 만료 시 SSE까지 즉시 닫아야 한다면 `SessionListener`/`HttpSessionListener`로 `SseEmitterGroup`을 연동하고, 인증 인터셉터가 만료된 SSE 재연결 요청에 리다이렉트 대신 `401 Unauthorized`를 반환하도록 구성하세요.
