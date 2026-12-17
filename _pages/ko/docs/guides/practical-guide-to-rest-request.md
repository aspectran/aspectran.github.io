---
title: Aspectran REST 요청 클라이언트 실전 가이드
subheadline: 실용 가이드
---

Aspectran은 외부 마이크로서비스, 서드파티 OpenAPI, 내부 백엔드 노드를 호출할 때 간결하고 일관된 방식으로 HTTP 요청을 구성하고 결과를 처리할 수 있도록 `RestRequest`와 `RestHttpClientBuilder`를 제공합니다.

이 가이드는 Apache HttpComponents 5(`httpclient5`) 기반의 `RestRequest` 및 `RestHttpClientBuilder`를 활용하여, 사용 환경에 맞는 최적의 `CloseableHttpClient`를 구성하고 안전하게 REST API를 호출하는 방법을 상세히 다룹니다.

## 1. 핵심 개념과 설계 원칙

Aspectran의 REST 클라이언트 유틸리티는 서버 응답 모델인 `RestResponse`(`SuccessResponse`, `FailureResponse`)와 자연스럽게 대칭을 이루도록 설계되어 있습니다.

### 1.1 왜 전역 커넥션 풀을 미리 생성하지 않는가
범용 웹 프레임워크인 Aspectran은 애플리케이션이 외부 HTTP 호출을 전혀 하지 않더라도 불필요한 커넥션 풀이나 백그라운드 스레드(`IdleConnectionEvictor`)가 자동으로 뜨지 않도록, **`RestRequest` 내부에 전역(`static`) `CloseableHttpClient`를 미리 생성해 두지 않습니다.**

*   **생명주기 소유권 명확화**: 커넥션 풀은 생성한 컴포넌트(`InitializableBean` / `DisposableBean` 또는 `try-with-resources`)가 종료 시점에 `close()`를 호출하여 소켓과 스레드를 깔끔하게 해제해야 합니다.
*   **환경별 최적화**: 단일 OpenAPI를 간헐적으로 호출하는 서비스와, 소수의 백엔드로 고빈도 트래픽을 중계하는 프록시/중계 서버는 필요한 풀 크기와 타임아웃이 전혀 다릅니다.

대신 Aspectran 9.9.0부터는 보일러플레이트 없이 API 호출 전용 설정을 조립할 수 있는 **`RestHttpClientBuilder`**를 제공합니다.

### 1.2 역할 분리: RestHttpClientBuilder와 RestRequest
*   **`com.aspectran.web.support.rest.request.RestHttpClientBuilder`** (`@since 9.9.0`): `ConnectionConfig`, `RequestConfig`, `PoolingHttpClientConnectionManager`, `HttpClientBuilder`를 API 호출 목적에 맞게 일괄 구성하여 `CloseableHttpClient`를 생성하는 빌더 헬퍼입니다. `build()`를 호출하기 전까지는 어떤 풀이나 스레드도 할당하지 않습니다.
*   **`com.aspectran.web.support.rest.request.RestRequest`** (`@since 8.6.0`): 주입받은 `CloseableHttpClient`를 사용해 개별 HTTP 요청(메서드, URL, 헤더, 파라미터, JSON 본문, 타임아웃 오버라이드)을 조립하고 `retrieve()`로 실행해 `RestResponse`를 반환하는 요청 단위 Fluent 클라이언트입니다.

## 2. RestHttpClientBuilder를 이용한 HttpClient 구성

`RestHttpClientBuilder.create()` 또는 `RestRequest.httpClientBuilder()`를 통해 API 호출 전용 기본값이 적용된 빌더를 즉시 시작할 수 있습니다.

```java
CloseableHttpClient httpClient = RestHttpClientBuilder.create()
        .connectTimeout(Timeout.ofSeconds(5))
        .responseTimeout(Timeout.ofSeconds(15))
        .maxTotal(50)
        .defaultMaxPerRoute(20)
        .build();
```

### 2.1 기본 설정값 한눈에 보기

`RestHttpClientBuilder`는 별도 지정이 없는 항목에 대해 다음과 같은 API 호출 전용 기본값을 사용합니다.

| 설정 항목 | 기본값 | 상수 / 메서드 | 설명 |
| :--- | :--- | :--- | :--- |
| **connectTimeout** | `10초` | `DEFAULT_CONNECT_TIMEOUT` | TCP 연결 수립 대기 제한 시간 |
| **connectionRequestTimeout** | `5초` | `DEFAULT_CONNECTION_REQUEST_TIMEOUT` | 커넥션 풀에서 커넥션 대여 대기 제한 시간 |
| **responseTimeout** | `30초` | `DEFAULT_RESPONSE_TIMEOUT` | 요청 전송 후 원격 서버 응답 도착 제한 시간 |
| **socketTimeout** | `null` (미지정) | `socketTimeout(...)` | 저수준 소켓 타임아웃(`SO_TIMEOUT`) |
| **idleTimeout** | `30초` | `DEFAULT_IDLE_TIMEOUT` | 풀 유휴 상태 경과 시 재사용 제외 기준 |
| **connectionKeepAlive** | `30초` | `DEFAULT_CONNECTION_KEEP_ALIVE` | 서버 `Keep-Alive` 헤더 부재 시 유지 시간 |
| **timeToLive** | `3분` | `DEFAULT_TIME_TO_LIVE` | 커넥션 생성 후 최대 총 수명 (TTL) |
| **validateAfterInactivity** | `null` (HC5 기본 2초) | `validateAfterInactivity(...)` | 비활성 상태 이후 대여 시 stale 여부 재검증 주기 |
| **maxTotal** | `50` | `DEFAULT_MAX_TOTAL` | 풀 전체 최대 동시 커넥션 수 |
| **defaultMaxPerRoute** | `10` | `DEFAULT_MAX_PER_ROUTE` | 호스트(라우트)당 최대 동시 커넥션 수 |
| **evictExpiredConnections** | `true` | `evictExpiredConnections(boolean)` | 백그라운드 스레드(1분 주기)로 만료 커넥션 정리 |
| **cookieManagementEnabled** | `false` | `cookieManagementEnabled(boolean)` | 서버 간 호출 시 쿠키 저장소 공유 비활성화 |
| **authCachingEnabled** | `false` | `authCachingEnabled(boolean)` | 인증 스킴 캐시 비활성화 |
| **redirectHandlingEnabled** | `true` | `redirectHandlingEnabled(boolean)` | HTTP 리다이렉트 자동 추적 여부 |
| **automaticRetriesEnabled** | `true` | `automaticRetriesEnabled(boolean)` | 멱등 요청 자동 재시도 여부 |
| **contentCompressionEnabled** | `true` | `contentCompressionEnabled(boolean)` | 응답 압축(gzip 등) 자동 해제 여부 |

### 2.2 타임아웃 및 커넥션 수명 설정의 이해

HttpClient 5의 여러 타임아웃 옵션은 작용하는 계층과 시점이 서로 다르므로, 용도에 맞게 구분하여 설정해야 합니다.

*   **`connectTimeout` (연결 수립 타임아웃)**
    *   원격 서버와 TCP 3-way handshake가 완료될 때까지 기다리는 시간입니다.
    *   내부망이나 동일 리전 서버 간 호출은 `3~5초`, 외부 인터넷 OpenAPI는 `5~10초`가 적당합니다.
*   **`connectionRequestTimeout` (풀 대여 대기 타임아웃)**
    *   네트워크 통신 시간이 아니라, 로컬 `PoolingHttpClientConnectionManager`에서 유휴 커넥션이 반납되기를 기다리는 시간입니다.
    *   Apache HttpClient 기본값은 `3분`으로 매우 길어 풀 포화 시 서버 스레드 풀까지 함께 고갈될 수 있습니다. `RestHttpClientBuilder`는 이를 **`5초`**로 제한하여 백엔드 장애 시 빠르게 실패(fail-fast)하도록 보호합니다.
*   **`responseTimeout` vs `socketTimeout`**
    *   `responseTimeout`은 HTTP 요청을 보낸 뒤 응답 헤더/패킷이 도착할 때까지 기다리는 HTTP 레벨 타임아웃입니다.
    *   `socketTimeout`은 저수준 `SO_TIMEOUT`으로, 기본값은 `null`(미지정)입니다.
    *   ⚠️ **주의**: 요청별로 `RequestConfig`를 통해 `responseTimeout`을 더 길게(예: 180초) 오버라이드하는 경우, `ConnectionConfig`에 `socketTimeout`을 120초처럼 더 짧게 지정하면 `responseTimeout`에 도달하기 전에 소켓 타임아웃이 먼저 발생할 수 있습니다. 특별한 이유가 없다면 `socketTimeout`은 비워 두고 `responseTimeout`으로 제어하는 편이 안전합니다.
*   **`idleTimeout`, `connectionKeepAlive`, `timeToLive`, `evictExpiredConnections`**
    *   `connectionKeepAlive`: 서버 응답에 `Keep-Alive: timeout=...` 헤더가 없을 때 커넥션의 만료 시각을 결정합니다.
    *   `idleTimeout` (`httpclient5` 5.6+): 백그라운드 정리가 아니라 **풀에서 커넥션을 꺼낼 때(lease 시점)** 마지막 사용 후 `idleTimeout`이 지났으면 stale 커넥션으로 간주해 폐기하고 새 연결을 맺습니다. 서버가 긴 `Keep-Alive` 헤더를 주거나 방화벽이 조용히 유휴 세션을 끊는 환경에서 효과적입니다.
    *   `timeToLive`: 커넥션이 활발히 재사용되더라도 생성 후 일정 시간이 지나면 교체하도록 하여 DNS 변경 반영과 부하 분산을 돕습니다.
    *   `evictExpiredConnections(true)`: 백그라운드 스레드(`IdleConnectionEvictor`)가 약 1분 간격으로 `closeExpired()`를 호출하여 Keep-Alive 및 TTL이 만료된 커넥션을 풀에서 선제적으로 닫아줍니다. (참고: Apache HttpClient 5에서 `evictIdleConnections(TimeValue)`는 deprecated 되었으므로 `connectionKeepAlive` + `idleTimeout` + `evictExpiredConnections` 조합을 사용합니다.)

### 2.3 서버 간 호출 최적화 옵션

*   **`cookieManagementEnabled(false)` (기본 비활성화)**
    *   API 클라이언트 `CloseableHttpClient`는 여러 사용자 요청 스레드가 하나의 인스턴스를 공유합니다. 쿠키 관리가 켜져 있으면 내부의 단일 `BasicCookieStore`도 모든 스레드가 공유하게 되어, 백엔드 서버가 `Set-Cookie` 헤더를 내려줄 경우 **다른 사용자의 후속 요청에 쿠키가 섞여서 전송되거나 동기화 락 경합이 발생할 수 있습니다.**
    *   일반적인 REST API 호출·릴레이에서는 반드시 비활성화 상태를 유지하고, 꼭 필요한 경우에만 `cookieManagementEnabled(true)`로 켜십시오.
*   **`authCachingEnabled(false)` (기본 비활성화)**
    *   `RestRequest`의 `.bearerToken(...)`이나 `.basicAuth(...)`는 요청 헤더를 직접 추가하는 방식이므로 HttpClient의 인증 캐시가 필요하지 않습니다.

### 2.4 고급 커스터마이징 훅 (Escape Hatch)

빌더가 모든 HttpClient 5 세부 옵션을 1:1로 감싸지 않더라도 필요한 설정을 자유롭게 추가할 수 있도록 4개의 커스터마이저를 제공합니다. 같은 커스터마이저를 여러 번 호출하면 순서대로 합성(`andThen`)됩니다.

*   `customizeConnectionConfig(Consumer<ConnectionConfig.Builder>)`: `ConnectionConfig.Builder` 세부 설정
*   `customizeRequestConfig(Consumer<RequestConfig.Builder>)`: `RequestConfig.Builder` 세부 설정
*   `customizeConnectionManager(Consumer<PoolingHttpClientConnectionManager>)`: 라우트별 개별 풀 크기 지정(`setMaxPerRoute`), TLS 설정(`setTlsConfigResolver`), 소켓 설정 등 `PoolingHttpClientConnectionManager`를 직접 세밀하게 제어할 때 유용합니다.
*   `customizeHttpClient(Consumer<HttpClientBuilder>)`: 커스텀 `HttpRequestRetryStrategy`, 인터셉터, `RoutePlanner` 등 `HttpClientBuilder` 확장

또한 필요 시 빌더의 `buildConnectionConfig()`, `buildRequestConfig()`, `buildConnectionManager()` 메서드를 개별 호출해 중간 결과물을 직접 사용할 수도 있습니다.

## 3. 사용 환경별 권장 설정 가이드

애플리케이션의 트래픽 패턴과 대상 서버 특성에 따라 권장 설정값이 크게 달라집니다. 아래 가이드 표를 참고하여 환경에 맞게 값을 조정하십시오.

### 환경별 권장 설정 요약

| 설정 항목 | 1. 단일 OpenAPI | 2. 마이크로서비스 | 3. 고부하 중계 | 4. 배치 / 장시간 | 5. 단발성 / 테스트 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`maxTotal`** | `5` ~ `10` | `50` | `100` ~ `200` | `10` ~ `20` | `5` |
| **`defaultMaxPerRoute`** | `5` ~ `10` | `10` ~ `20` | `25` ~ `50` | `5` ~ `10` | `5` |
| **`connectTimeout`** | `3s` ~ `5s` | `3s` ~ `5s` | `5s` ~ `10s` | `10s` | `5s` |
| **`connectionRequestTimeout`** | `3s` | `3s` ~ `5s` | `3s` ~ `5s` | `10s` ~ `30s` | `5s` |
| **`responseTimeout`** | `3s` ~ `5s` | `10s` ~ `30s` | `30s` ~ `120s` | `120s` ~ `300s` | `10s` ~ `30s` |
| **`idleTimeout` / `keepAlive`** | `15s` ~ `30s` | `30s` | `30s` | `30s` | `null` (또는 기본) |
| **`timeToLive`** | `5m` | `3m` | `1m` ~ `3m` | `5m` | `1m` |

### 환경별 세부 고려 사항

#### 1) 단일 외부 OpenAPI 간헐 호출 (캐시 앞단)
*   IP 국가 조회나 도로명 주소 검색처럼 **앞단에 로컬 캐시(`ConcurrentLruCache` 등)가 있고 새로운 키가 유입될 때만 호출**되는 패턴에서는 Keep-Alive를 몇 분씩 길게 유지할 필요가 없습니다.
*   외부 서버나 중간 방화벽이 30~60초 내에 유휴 세션을 끊는 경우가 많으므로 `idleTimeout`과 `connectionKeepAlive`를 **15~30초**로 짧게 유지하면, 연속 요청(버스트) 시에는 TLS 핸드셰이크 재사용 이점을 얻으면서도 stale 커넥션 오류를 줄일 수 있습니다.
*   호출 대상이 하나뿐이므로 `maxTotal`과 `defaultMaxPerRoute`를 동일하게 `5~10`으로 맞추고, 응답 지연이 사용자 체감 속도에 직결되므로 `connectTimeout`과 `responseTimeout`은 `3~5초`로 짧게 잡는 것이 좋습니다.

#### 2) 일반 마이크로서비스 / 내부망 REST 호출
*   `RestHttpClientBuilder`의 기본값(`maxTotal=50`, `defaultMaxPerRoute=10`, `connectTimeout=10s`, `connectionRequestTimeout=5s`, `responseTimeout=30s`)이 가장 무난하게 동작하는 영역입니다.
*   같은 IDC/VPC 내 내부망 호출이라면 `connectTimeout`을 `3초`로 줄이고, 특정 핵심 서비스 한두 곳에 호출이 몰린다면 `defaultMaxPerRoute`를 `20`으로 늘리거나 `customizeConnectionManager`에서 해당 `HttpRoute`만 `setMaxPerRoute(...)`로 상향하십시오.

#### 3) 고부하 중계 / 백엔드 API 프록시(Relay)
*   가장 주의해야 할 항목은 **`defaultMaxPerRoute`**와 **`connectionRequestTimeout`**입니다.
    *   `maxTotal = 100`이더라도 `defaultMaxPerRoute`가 기본값 `10`이면, 특정 백엔드 호스트로 동시 요청 11개만 들어와도 나머지 90개 슬롯이 비어 있는 상태에서 대기가 발생합니다. 연동 호스트 수가 적고 특정 백엔드에 부하가 집중되는 중계 서버라면 `defaultMaxPerRoute`를 `25~50`으로 높여야 병목을 피할 수 있습니다.
    *   `connectionRequestTimeout`은 반드시 **`3~5초`**로 짧게 유지하십시오. 백엔드 응답 지연으로 풀이 꽉 찼을 때 풀 대여 대기마저 길어지면 서버의 요청 처리 스레드(Undertow/Netty 등)까지 함께 묶여 장애가 전파됩니다.
*   또한 백엔드 장애 시 불필요한 재시도가 부하를 증폭시킬 수 있으므로, 쓰기/비멱등 중계가 많다면 `.automaticRetriesEnabled(false)`를 검토하십시오.

#### 4) 배치 작업 / 장시간 처리 API 연동
*   웹 요청 스레드를 점유하지 않는 백그라운드 스케줄러나 배치 작업은 빠른 실패보다 처리 완료가 중요하므로 `connectionRequestTimeout`을 `10~30초`, `responseTimeout`을 `120~300초`로 넉넉하게 잡을 수 있습니다.
*   대용량 JSON/텍스트 응답을 읽어야 하는 경우 `RestRequest.maxResultLength(...)`가 충분한지 확인하고, 반대로 외부 API의 과도한 응답으로부터 힙 메모리를 보호해야 한다면 적절한 상한(예: `64 * 1024` 또는 수 MB)을 지정하십시오.

#### 5) 단발성 실행 / 테스트
*   장기간 상주하는 빈이 아니라 일회성 실행이라면 `try-with-resources`로 감싸 실행 후 즉시 닫습니다.
*   백그라운드 스레드를 잠깐이라도 띄울 필요가 없다면 `.evictExpiredConnections(false)`로 끌 수 있습니다.

## 4. RestRequest 요청 구성 및 실행

### 4.1 HTTP 메서드 지정

`RestRequest`는 모든 주요 HTTP 메서드에 대해 단축 메서드와 범용 메서드를 제공합니다.

*   **단축 메서드**: `get()`, `post()`, `put()`, `patch()`, `delete()`, `head()`, `options()`, `trace()`
*   **동적 지정**: `method(String)`, `method(org.apache.hc.core5.http.Method)`, `method(com.aspectran.core.context.rule.type.MethodType)`

```java
RestResponse response = new RestRequest(httpClient)
        .post()
        .url("https://api.example.com/v1/orders")
        .json(orderDto)
        .retrieve();
```

### 4.2 URL, 파라미터 및 요청 본문 (Parameters vs Content/JSON)

*   **쿼리 파라미터 / 폼 파라미터**:
    *   `.parameter(String name, Object value)` 또는 `.parameters(Map<String, Object>)`를 사용합니다.
    *   값의 타입이 `String[]`인 경우 배열의 각 요소가 동일한 파라미터 이름으로 반복 추가됩니다.
*   **원시 본문(Raw Body) 및 JSON 직렬화**:
    *   `.contentType(MediaType)` (또는 `String`) + `.content(String)`으로 원시 요청 본문을 지정합니다.
    *   `.json(Object)`를 호출하면 내부적으로 Aspectran의 `JsonWriter`를 사용해 `nullWritable(false)` 옵션으로 객체를 JSON 직렬화하고 `Content-Type: application/json`을 자동 설정합니다. (`null` 전달 시 `content(null)` + `application/json` 설정)
*   **상호 배타성 주의**:
    *   `RestRequest.retrieve()` 구현상 **`content`와 `parameters`는 상호 배타적**입니다. `content != null`이면 `parameters`에 추가된 값은 무시되므로, JSON 본문 요청에 쿼리 스트링이 함께 필요하다면 URL 자체에 쿼리 스트링을 포함시켜 `.url(...)`에 전달하십시오.
*   **요청 인코딩**:
    *   요청 헤더에 지정된 `Content-Type`에 `charset` 파라미터가 있으면 해당 문자셋을 사용하고, 없으면 `UTF-8`을 기본으로 사용합니다.

### 4.3 헤더 및 인증 설정

*   **일반 헤더**:
    *   `.header(String name, String value)`: 기존 값을 덮어씁니다(대소문자 구분 없는 `LinkedCaseInsensitiveMultiValueMap` 사용).
    *   `.addHeader(String name, String value)`: 동일 이름의 헤더에 값을 추가합니다.
    *   `.headers(MultiValueMap<String, String>)`: 헤더 맵 전체를 교체합니다.
    *   `.accept(MediaType...)` / `.accept(String...)`: `Accept` 헤더를 설정합니다.
*   **인증 헬퍼 메서드**:
    *   `.bearerToken(String token)` → `Authorization: Bearer <token>`
    *   `.basicAuth(String username, String password)` → `Authorization: Basic <base64>` (UTF-8 인코딩)
    *   `.xBearerToken(String token)` → `X-Authorization: Bearer <token>`
    *   `.xBasicAuth(String username, String password)` → `X-Authorization: Basic <base64>`
*   **자동 제거되는 헤더**:
    *   리버스 프록시/릴레이 시 인입 요청의 헤더 맵을 그대로 복사해 넘기더라도 `retrieve()`가 `Host` 및 `Content-Length` 헤더를 자동으로 제거하므로, HttpClient가 대상 URL과 실제 본문 길이에 맞춰 올바른 값을 재계산합니다.

### 4.4 요청별 타임아웃/설정 오버라이드 (`requestConfig`)

특정 API만 응답 대기 시간(예: 180초)을 늘려야 할 때는 `.requestConfig(RequestConfig)`를 호출합니다.

> ⚠️ **주의**\
> `RestRequest`가 `HttpClientContext.setRequestConfig(requestConfig)`를 전달하면 Apache HttpClient는 `HttpClientBuilder.setDefaultRequestConfig(...)`로 지정한 기본 `RequestConfig`를 **완전히 대체**합니다. 따라서 별도 `RequestConfig`를 만들 때는 `responseTimeout`만 넣고 끝내지 말고 **`connectionRequestTimeout`과 `connectionKeepAlive`도 함께 지정**해야 기본값(3분)으로 되돌아가는 것을 막을 수 있습니다.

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

### 4.5 응답 크기 제한 (`maxResultLength`)

외부 API가 비정상적으로 거대한 응답을 반환해 JVM 메모리가 고갈되는 것을 방지하려면 `.maxResultLength(int)`로 읽어들일 최대 문자 수를 제한하십시오. (기본값은 `Integer.MAX_VALUE`이며, 내부적으로 `EntityUtils.toString(entity, StandardCharsets.UTF_8, maxResultLength)`에 전달됩니다.)

```java
RestResponse response = new RestRequest(httpClient)
        .get()
        .url(apiUrl)
        .maxResultLength(64 * 1024)
        .retrieve();
```

## 5. 응답 처리 메커니즘 (`retrieve`)

`retrieve()`는 원격 HTTP 응답을 받아 Aspectran의 표준 `RestResponse`로 변환해 돌려줍니다.

### 5.1 상태 코드별 `RestResponse` 변환 규칙

1.  **성공 응답 (`200 OK`, `201 Created`, `202 Accepted`, `204 No Content`)**
    *   `SuccessResponse` 인스턴스를 생성하고 원격 상태 코드를 그대로 설정(`setStatus(statusCode)`)합니다.
    *   응답 엔티티가 있으면 UTF-8 문자열로 읽어 앞뒤 공백을 제거(`trim()`)한 뒤 `data`로 설정합니다.
2.  **그 외 상태 코드 (4xx, 5xx 등)**
    *   `FailureResponse` 인스턴스를 생성하고 원격 상태 코드를 설정합니다.
    *   응답 본문이 있으면 `data`로 설정합니다.
    *   `ErrorPayload` 설정 규칙:
        *   `404 Not Found`: `code = "-404"`, `message = "The Requested Resource Was Not Found"`
        *   그 외 상태 코드: `code = "-" + statusCode`, `message = response.getReasonPhrase()`
    *   요청 시 보낸 `Accept` 헤더가 JSON 미디어 타입(`isJson()`)인 경우 `failureResponse.setDefaultContentType(MediaType.APPLICATION_JSON)`을 자동 설정합니다.

### 5.2 JSON 자동 감지 및 `JsonString` 래핑

원격 응답의 `Content-Type`이 JSON 계열(`application/json`, `*+json` 등 `MediaType.isJson()`)로 판별되면, `retrieve()`는 응답 본문 문자열을 단순 `String`이 아니라 **`com.aspectran.utils.json.JsonString`**으로 감싸서 `RestResponse`의 `data`에 담습니다.

*   **이점**: 이 `RestResponse`를 현재 서버의 액션 메서드에서 그대로 반환(`return response;`)할 때 JSON 문자열이 다시 이중 이스케이프(`"{\"a\":1}"`)되지 않고 **원본 JSON 객체/배열 구조 그대로 직렬화**됩니다.
*   **응답 데이터 파싱이 필요한 경우**: `SuccessResponse.getData()`와 `FailureResponse.getData()`는 내부 래퍼인 `ResponsePayload`를 반환하므로, 원격 서버가 보낸 실제 본문 데이터는 `responsePayload.getData()`로 꺼냅니다. 이 값을 `JsonToParameters.from(rawData.toString())` 등으로 파싱해 사용할 수 있습니다.

### 5.3 응답 헤더 자동 전파 및 필터링

`retrieve()`는 원격 서버의 응답 헤더를 `RestResponse`로 자동 복사하되, HTTP 연결 및 전송 계층에 종속되는 아래 12개의 hop-by-hop / 전송 관련 헤더(`NON_PROPAGATABLE_RESPONSE_HEADERS`)는 대소문자 구분 없이 자동으로 제외합니다.

*   `Connection`, `Keep-Alive`, `Proxy-Authenticate`, `Proxy-Authorization`, `TE`, `Trailer`, `Transfer-Encoding`, `Upgrade`, `Content-Length`, `Content-Type`, `Content-Encoding`, `Content-Range`

## 6. 실무 적용 예제 (Practical Examples)

### 예제 1: Aspectran 빈으로 풀링 클라이언트 생명주기 관리하기

여러 액티비티에서 공유하는 API 클라이언트는 `InitializableBean`, `DisposableBean`을 구현한 Aspectran 빈으로 등록해 애플리케이션 라이프사이클에 맞춰 커넥션 풀을 생성·종료하는 것이 가장 안전합니다.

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

### 예제 2: 단일 외부 OpenAPI 연동 및 로컬 LRU 캐시 결합 패턴

단일 외부 API(예: IP 국가 조회)를 호출할 때는 작은 풀(`maxTotal=5`, `defaultMaxPerRoute=5`)과 짧은 타임아웃(`3초`)으로 구성하고, `ConcurrentLruCache`와 `DisposableBean`을 조합합니다.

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
            // 로깅 및 폴백 처리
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

### 예제 3: JSON 요청 전송 및 응답 분기 처리

`RestRequest.json(object)`와 `.bearerToken(...)`을 조합해 외부 API에 데이터를 전송하고, 반환된 `RestResponse`가 성공인지 실패인지에 따라 후속 로직을 처리합니다.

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
    throw new IllegalStateException("원격 API 호출 실패: HTTP " + failure.getStatus()
            + ", error=" + error);
}
```

### 예제 4: 백엔드 API 중계 (Relay)

백엔드 API 응답을 가공 없이 클라이언트에게 그대로 전달하는 중계 엔드포인트 패턴입니다.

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
                .setError("RELAY_ERROR", "백엔드 서버 호출에 실패했습니다: " + e.getMessage());
    }
}
```

## 7. 모범 사례 및 주의사항 (Best Practices)

1.  **`CloseableHttpClient`는 재사용하고 반드시 종료하십시오**: 요청마다 `RestHttpClientBuilder.create().build()`를 새로 호출하면 커넥션 풀과 TLS 세션 재사용 이점이 사라지고 `IdleConnectionEvictor` 스레드가 누적됩니다. 빈(`InitializableBean` / `DisposableBean`)이나 클래스 필드로 수명을 관리하고 종료 시 `close()`를 호출하십시오.
2.  **`connectionRequestTimeout`을 길게 두지 마십시오**: 풀이 가득 찬 상태에서 풀 대여 대기 시간까지 길면 웹 서버의 요청 처리 스레드 풀이 함께 고갈됩니다. 일반적으로 `3~5초`가 적당합니다.
3.  **트래픽이 집중되는 호스트는 `defaultMaxPerRoute` 병목을 점검하십시오**: `maxTotal`을 크게 잡았더라도 `defaultMaxPerRoute`가 작으면 단일 백엔드 호스트로 트래픽이 몰릴 때 대기가 발생합니다. 백엔드 수용량에 맞게 `defaultMaxPerRoute`를 조정하십시오.
4.  **서버 간 호출에서는 쿠키 관리를 비활성화하십시오**: `RestHttpClientBuilder`의 기본값인 `cookieManagementEnabled(false)`를 유지해야 다중 사용자 요청 간 쿠키가 섞이는 보안·동작 이슈를 방지할 수 있습니다.
5.  **요청별 `RequestConfig` 오버라이드 시 풀 정책을 함께 유지하십시오**: `requestConfig(...)`는 기본 `RequestConfig` 전체를 대체하므로 `responseTimeout` 외에 `connectionRequestTimeout`과 `connectionKeepAlive`도 누락 없이 설정하십시오.
6.  **외부 API 호출 시 `maxResultLength`를 지정하십시오**: 신뢰할 수 없는 외부 엔드포인트나 대용량 페이로드 가능성이 있는 호출에는 `.maxResultLength(...)`로 응답 버퍼 상한을 두어 메모리 고갈(OOM)을 예방하십시오.
