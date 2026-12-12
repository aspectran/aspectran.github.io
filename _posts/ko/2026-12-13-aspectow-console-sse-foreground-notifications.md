---
subheadline: Case Study
title: "Aspectran SSE 도입과 Aspectow Console 실시간 알림 적용 사례: Web Push를 보완하는 포그라운드 스트리밍 아키텍처"
teaser: "Aspectran 9.9.0에 새롭게 추가된 프로토콜 중립 SSE 인프라를 실제 운영 애플리케이션인 Aspectow Console에 적용하여, 폐쇄망 환경과 다중 탭 동기화 문제를 해결한 설계 과정과 실전 노하우를 공유합니다."
categories:
  - use-cases
tags: [Aspectran, Aspectow, SSE, Server-Sent Events, SseEmitter, SseEmitterGroup, Web Push, Real-time Notifications, Use Case]
published: true
mermaid: true
---

{% capture info_message %}
**적용 사례(Use Case):** 본 포스트는 Aspectran 9.9.0에 새롭게 구현된 **프로토콜 중립 Server-Sent Events(SSE) 인프라**(`SseEmitter`, `SseEmitterGroup`, `SseEmitterRegistry`)를 실제 운영 애플리케이션인 **Aspectow Console**의 실시간 알림 시스템에 적용한 설계 배경, 서버·클라이언트 구현 패턴, 그리고 운영 환경에서의 주의사항을 정리한 사례 연구입니다.
{% endcapture %}
{% include alert.liquid info=info_message %}

실시간 알림 시스템을 구축할 때 많은 팀이 브라우저의 **Web Push(VAPID / Service Worker)** 를 도입하거나, 반대로 **WebSocket / SSE** 같은 상시 연결 채널 하나에 모든 책임을 몰아넣곤 합니다. 하지만 실제 엔터프라이즈 운영 콘솔을 운영해 보면, 두 방식은 서로를 대체하기보다 각자의 영역에서 보완할 때 가장 완성도 높은 사용자 경험을 만들어 냅니다.

Aspectow Console은 이미 **DB 기반 인앱 알림 이력(`asc_notification_history`)** 과 **Service Worker 기반 Web Push(`WebPushManager`)** 를 갖추고 있었습니다. 그러나 사내 폐쇄망 환경, 다중 브라우저 탭 동기화, 포그라운드 화면의 즉각적인 반응성이라는 세 가지 실무 과제를 해결하기 위해, Aspectran 9.9.0에 새로 추가된 SSE 지원 기능을 **선택적 포그라운드 실시간 채널**로 통합했습니다.
<!--more-->

## 1. 도입 배경: Web Push만으로는 채울 수 없던 세 가지 공백

기존 Aspectow Console의 알림 클라이언트는 다음과 같은 하이브리드 방식으로 동작하고 있었습니다.

*   **서버 측**: 알림 이벤트 발생 시 DB에 알림 이력을 저장하고, `WebPushDispatcher`를 통해 FCM/APNs 푸시 엔드포인트로 Web Push를 비동기 발송합니다.
*   **클라이언트 측([notification-client.js](https://github.com/aspectran/aspectow/blob/main/console-demo/app/webapps/console/assets/js/notification-client.js))**:
    *   Service Worker `message` 이벤트(`PUSH_NOTIFICATION_RECEIVED`, `UNREAD_COUNT_UPDATED`) 수신
    *   iOS WebKit 환경 보완을 위한 IndexedDB 로컬 폴링(네트워크 요청 없음)
    *   `visibilitychange` / `pageshow` / `focus` 이벤트 발생 시 `/notification/count` REST 조회

이 구조는 백그라운드와 모바일 환경까지 잘 커버했지만, 포그라운드 운영 화면에서는 다음과 같은 공백이 남아 있었습니다.

1.  **폐쇄망·Web Push 비활성 환경에서의 지연**: 사내 방화벽 정책으로 외부 FCM/APNs 트래픽이 차단되어 `aspectow.console.notification.webPush.enabled=false`로 운영하거나, 사용자가 브라우저 알림 권한을 허용하지 않은 환경에서도 인앱 알림 자체는 계속 쌓입니다. 하지만 포그라운드 화면에서는 탭 전환이나 `focus` 이벤트가 일어나기 전까지 상단 배지(`#notif-badge`)와 알림 모달이 즉시 갱신되지 않았습니다.
2.  **동일 사용자의 다중 탭 간 상태 비동기화**: 한 브라우저 탭에서 알림을 읽음 처리(`POST /notification/read`)하거나 이력을 전체 삭제(`POST /notification/clear`)해도, 같은 사용자가 열어 둔 다른 탭은 별도 새로고침 전까지 이전 미읽음 개수를 그대로 표시했습니다.
3.  **주기적 REST 폴링 대신 저비용 실시간 푸시 필요**: 백그라운드 알림은 Web Push가 담당하므로, 화면을 열어 보고 있는 동안에만 가벼운 단방향 스트림으로 이벤트를 밀어주는 편이 반응성과 서버 효율 모두에서 유리했습니다.

## 2. Aspectran SSE 인프라 아키텍처

Aspectow Console 사례를 구현하기에 앞서, Aspectran 프레임워크 자체에 **Servlet, Undertow(Aspectow Enterprise), Netty(Aspectow Edge) 모두에서 동일하게 동작하는 SSE 인프라**가 구축되었습니다.

```mermaid
flowchart TB
    App["애플리케이션 계층<br/>(NotificationActivity / NotificationServiceImpl)"]
    Group["SseEmitterGroup&lt;Long&gt;<br/>사용자별 다중 탭 그룹핑 · 단일 직렬화 전송"]
    Emitter["SseEmitter / SseEventBuilder<br/>스트림 제어 및 SSE 프레임 생성"]
    SPI["Core Streaming SPI<br/>(StreamingResponder / StreamingResponse / ResponseStream)"]
    Registry["WebService 내장 SseEmitterRegistry<br/>글로벌 용량 제한 · 15초 하트비트 · Graceful Shutdown"]
    Runtime["런타임 어댑터<br/>Servlet (AsyncContext) / Undertow (StreamSinkChannel) / Netty (Channel)"]

    App --> Group
    App --> Emitter
    Group --> Emitter
    Emitter --> SPI
    SPI --> Runtime
    Registry --> Runtime
```

여기서 가장 중요한 설계 원칙은 **프레임워크 `SseEmitterRegistry`와 애플리케이션 `SseEmitterGroup`의 역할 분리**입니다.

*   **`SseEmitterRegistry` (`com.aspectran.web.service`) — 프레임워크 전용 인프라**:
    *   각 `WebService` 컨텍스트가 내부적으로 `DefaultSseEmitterRegistry`를 생성하고 수명 주기를 직접 관리합니다.
    *   컨텍스트 단위 글로벌 연결 상한(`web.sse.maxEmitters`), 공유 스케줄러 기반의 유휴 하트비트(`web.sse.heartbeatInterval`), Servlet 블로킹 격리(`web.sse.asyncHeartbeat`), 서버 종료 시 일괄 드레인(`prepareShutdown()` -> `completeAll()`)을 **애플리케이션 코드 개입 없이 자동으로** 처리합니다.
*   **`SseEmitterGroup<K>` (`com.aspectran.web.sse`) — 애플리케이션 전용 그룹핑 유틸리티**:
    *   비즈니스 키(`userId`, 방 ID, 토픽 등)별 연결 그룹핑, 키당 동시 연결 제한(`OverflowPolicy`), 단일 직렬화 기반 멀티 타깃 전송, 그리고 연결 종료 시 자동 제거 및 빈 버킷 회수에 집중합니다.

## 3. 서버 측 구현: Aspectow Console 적용기

### 3.1. 이중 스위치 기반 설정 (`NotificationSupport` & `web.sse`)

모든 환경에서 SSE를 강제하기보다 운영 환경에 따라 유연하게 켜고 끌 수 있도록 `NotificationSupport`에 제어 프로퍼티를 추가했습니다.

```java
public static final String SSE_ENABLED_PROPERTY = "aspectow.console.notification.sse.enabled";

public boolean isSseEnabled() {
    if (sseEnabled != null) {
        return isNotificationEnabled() && sseEnabled;
    }
    return isNotificationEnabled() && getBooleanProperty(SSE_ENABLED_PROPERTY, true);
}
```

*   알림 시스템 마스터 스위치(`aspectow.console.notification.enabled`)가 꺼지면 SSE도 함께 비활성화됩니다.
*   알림 시스템이 켜져 있으면 SSE는 기본 활성화(`true`)되므로, **Web Push가 꺼진 폐쇄망 환경에서도 별도 설정 없이 포그라운드 실시간 알림이 즉시 동작**합니다.

동시에 컨텍스트 설정(`aspectran-config.apon`)의 `web.sse` 블록에서는 하트비트 주기와 비동기 디스패치를 설정해 프록시 유휴 타임아웃과 Servlet 스레드 블로킹을 예방합니다.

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

### 3.2. `NotificationServiceImpl`: `SseEmitterGroup`과 트랜잭션 경계 분리

`NotificationServiceImpl`은 프레임워크 레지스트리를 전혀 알 필요 없이 `SseEmitterGroup<Long>` 하나만 보유해 `userId` 기준으로 최대 5개의 동시 탭을 관리합니다.

```java
private static final int MAX_SSE_EMITTERS_PER_USER = 5;

private final SseEmitterGroup<Long> emitterGroup =
        new SseEmitterGroup<>(MAX_SSE_EMITTERS_PER_USER, SseEmitterGroup.OverflowPolicy.CLOSE_OLDEST);
```

초과 시 `OverflowPolicy.CLOSE_OLDEST` 정책으로 가장 오래된 탭 연결을 정상 완료(`complete()`)시켜 브라우저 탭을 많이 열어두는 사용자의 리소스 점유를 자연스럽게 제한합니다.

#### 안전한 구독 초기화 (`subscribeStream`)
구독을 수락할 때는 `SseEmitterGroup.add(key, emitter, initializer)`를 활용했습니다.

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

초기 미읽음 개수를 조회하거나 `connected` 이벤트를 보내는 도중에 예외가 발생하더라도, `SseEmitterGroup`이 자동으로 그룹에서 emitter를 제거하고 `completeWithError()`로 정리해 주므로 미연결 유령 emitter가 메모리에 남지 않습니다.

#### DB 트랜잭션 밖에서의 실시간 발행 (`dispatchNotification`)
실제 알림 발행 시에는 **DB 작업과 네트워크 I/O(SSE/Web Push)의 경계**를 철저히 분리했습니다.

```mermaid
sequenceDiagram
    participant Caller as 알림 트리거 (모니터링/스케줄러/액션)
    participant Tx as DB 트랜잭션 (executeInActivity)
    participant SSE as SseEmitterGroup (인메모리 SSE)
    participant Push as WebPushDispatcher (FCM/APNs)

    Caller->>Tx: recordNotificationAndFindPushTargets()
    Note over Tx: 이력 저장 + 미읽음 수 집계 + Push 구독 조회
    Tx-->>Caller: DispatchTargets 반환 (트랜잭션 종료)
    Caller->>SSE: pushSseNotifications(targets)
    Note over SSE: webPushEnabled=false 여도 실행
    opt webPushEnabled && 구독 존재
        Caller->>Push: dispatchAsync() / sendToSubscriptions()
    end
```

1.  `recordNotificationAndFindPushTargets(...)` 내부에서 `insertHistory(...)`로 이력을 저장하고, 해당 사용자의 활성 SSE 구독자(`emitterGroup.hasKey(userId)`)가 있을 때만 최신 `unreadCount`까지 함께 집계해 `DispatchTargets` 레코드에 담아 반환합니다.
2.  **`executeInActivity(...)` 트랜잭션 블록이 완전히 종료된 뒤** `pushSseNotifications(...)`를 호출해 DB 커넥션 점유와 롤백 시 오발행을 방지합니다.
3.  기존 코드라면 `isWebPushEnabled() == false`일 때 조기 반환해 버렸겠지만, 이제는 `notificationIdsByUser`와 `unreadCountsByUser`를 유지한 채 반환하므로 **Web Push가 비활성화된 환경에서도 SSE 실시간 알림은 누락 없이 전달**됩니다.

#### 다중 탭 읽음/초기화 동기화
사용자가 한 탭에서 알림을 읽거나 전체 삭제하면 DB 업데이트 직후 `publishUnreadCount(userId)`가 호출되어 해당 사용자의 열린 모든 탭에 `unread-count` 이벤트를 브로드캐스트합니다.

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

또한 `@Destroy` 메서드에서 `emitterGroup.completeAll()`을 호출해 애플리케이션 컨텍스트가 정지할 때 그룹 내 잔여 상태도 깔끔하게 정리합니다.

### 3.3. `NotificationActivity`: 정적 반환 타입과 인증 거절 처리

Aspectran의 `AnnotatedConfigParser`는 액션 메서드의 **정적 반환 타입**이 `StreamingResponder` 하위 타입인지를 검사해 `StreamingResponse` 규칙을 바인딩합니다. 따라서 `/notification/stream` 엔드포인트의 반환 타입은 반드시 `SseEmitter`로 선언하되, 미인증이나 비활성 상태에서는 JSON 오류 응답을 명시적으로 예약하고 `null`을 반환하도록 구현했습니다.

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

이 패턴을 쓰면 로그인 세션이 만료되었거나 권한이 없을 때 `Content-Type: text/event-stream`이 아닌 401/403 JSON 응답이 내려가므로, 브라우저 `EventSource` 표준에 따라 클라이언트가 불필요한 무한 재연결 루프에 빠지지 않고 즉시 종료됩니다.

## 4. 클라이언트 측 구현: 중복 제거와 포그라운드 수명 주기 절약

프론트엔드([notification-client.js](https://github.com/aspectran/aspectow/blob/main/console-demo/app/webapps/console/assets/js/notification-client.js))에서는 SSE가 Web Push와 공존하면서도 브라우저 연결 자원을 낭비하지 않도록 두 가지 장치에 집중했습니다.

### 4.1. `notificationId` 기반 Push + SSE 이중 수신 중복 제거

포그라운드 상태에서 알림이 발생하면 **Web Push(Service Worker 메시지)** 와 **SSE `notification` 이벤트**가 거의 동시에 도착할 수 있습니다. 이를 처리하기 위해 공통 핸들러 `applyIncomingNotification(payload, source)`를 두고 기존 `isDuplicatePush(payload)` 로직과 통합했습니다.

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

먼저 도착한 채널(SSE 또는 Web Push)의 `notificationId`가 최근 수신 키 윈도우(`recentNotificationKeys`)에 기록되므로, 뒤이어 도착한 동일 알림은 자동으로 무시되어 배지 숫자가 두 번 오르거나 벨 애니메이션이 겹치는 현상을 원천 차단합니다.

### 4.2. `visibilitychange` 20초 유예 타이머로 커넥션 절약

사용자가 브라우저 탭을 백그라운드로 내렸을 때 SSE 연결을 무한정 유지할 필요는 없습니다. 반면, 잠깐 다른 창을 확인하고 2~3초 만에 돌아올 때마다 매번 `close()` / 재연결을 반복하는 것도 비효율적입니다.

Aspectow Console은 `SSE_BACKGROUND_DISCONNECT_DELAY_MS = 20000` (20초) 유예 타이머를 두어 이 두 요구사항의 균형을 맞췄습니다.

*   **`visibilitychange` -> `hidden`**: 즉시 끊지 않고 20초 타이머를 예약합니다. 20초가 지나도 여전히 `hidden` 상태면 `closeSse()`로 서버 커넥션을 반납합니다.
*   **`visibilitychange` -> `visible`**: 예약된 종료 타이머를 즉시 취소합니다. 이미 연결이 닫혀 있었다면 `connectSse()`로 스트림을 다시 열고 `refreshUnreadCount()`를 호출해 유휴 구간 동안의 상태 변화를 보정합니다.
*   **`pagehide` / `beforeunload`**: 페이지 이탈 시에는 유예 없이 즉시 `closeSse()`를 호출합니다.
*   **`onerror`**: `source.readyState === EventSource.CLOSED`가 된 경우(예: 401/403 거절)에만 `closeSse()`로 정리하고, 일시적인 네트워크 끊김(`CONNECTING`)은 브라우저 기본 재연결 백오프에 맡깁니다.

## 5. 런타임별 호환성과 검증

이 구현은 Aspectran의 프로토콜 중립 추상화 덕분에 서버 런타임별로 애플리케이션 코드를 분기할 필요가 없었습니다.

*   **Servlet 환경 (Undertow Servlet / Jetty)**: `TowServlet` / `JettyServlet`에 `asyncSupported=true`만 설정하면 동작하며, `AbstractServletWebService`가 기본으로 `asyncHeartbeat=true`를 활성화해 블로킹 I/O로 인한 스케줄러 지연을 방지합니다.
*   **Netty 환경 (Aspectow Edge)**: `aspectran-config.apon`에 지정한 `heartbeatInterval: 15000`이 `NettyIdleStateHandler`의 writer-idle 감지 주기보다 짧아 유휴 연결이 의도치 않게 끊어지지 않습니다.
*   **Graceful Shutdown**: 서버 종료 시 `WebService.prepareShutdown()`이 `SseEmitterRegistry.stop()`을 먼저 호출해 열린 `/notification/stream` 연결을 일괄 완료하므로, 장기 SSE 연결 때문에 서버 종료가 대기 시간에 걸리지 않습니다.

백엔드 동작은 `NotificationServiceSseTest`를 통해 `isSseEnabled()` 스위칭, `subscribeStream()` 초기 `connected` 프레임, `webPushEnabled = false` 환경에서의 SSE 발행, `markAsRead`/`markAllAsRead`/`clearNotificationHistory` 시 `unread-count` 동기화, 사용자당 5개 초과 시 `CLOSE_OLDEST` 축출, 그리고 `destroy()` 일괄 정리까지 단위 테스트로 검증되었습니다.

## 📚 관련 공식 문서

Aspectran SSE의 전체 API 명세, `StringifyContext` 직렬화 제어, `web.sse` 세부 설정 및 런타임별 구성 방법은 공식 가이드에서 자세히 확인하실 수 있습니다.

*   **[Aspectran SSE (Server-Sent Events) 가이드](/ko/docs/guides/aspectran-sse-guide/)**
*   **[Aspectran 기본 구성 가이드](/ko/docs/guides/aspectran-configuration/)**
*   **[공식 문서 전체 색인](/ko/docs/)**
