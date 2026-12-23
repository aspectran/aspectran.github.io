---
title: 멀티 컨텍스트 세션 구성 전략 및 패턴
subheadline: Aspectow
---

Aspectow는 Undertow(Enterprise), Netty(Edge), Eclipse Jetty(Jetty Edition) 엔진을 기반으로 하나의 서버 인스턴스 내에서 여러 웹 컨텍스트를 동시에 운영할 수 있는 멀티 컨텍스트 환경을 제공합니다. 이러한 환경에서 사용자의 상태(Session)를 어떻게 관리하고 공유할지는 애플리케이션의 아키텍처 설계에서 매우 중요한 부분입니다.

본 문서는 세 가지 핵심 컴포넌트(`SessionManager`, `ServletSessionConfig`/`NettySessionConfig`, `SessionStore`)의 조합을 통해 구현할 수 있는 세션 관리 패턴과 설정 시 주의사항을 설명합니다.

Aspectran 세션 매니저에 대한 보다 상세한 아키텍처와 핵심 컴포넌트 설명은 [Aspectran Session Manager: Deep Dive](/ko/docs/guides/aspectran-session-manager/) 문서를 참조하십시오.

## 1. 세션 관리의 3가지 패턴

멀티 컨텍스트 환경에서 세션은 공유 범위에 따라 다음과 같이 세 가지 패턴으로 구성될 수 있습니다.

### 패턴 1: 완전 격리 (Complete Isolation)
각 컨텍스트가 자신만의 `SessionManager`와 `SessionConfig`를 가집니다.
*   **공유 범위**: 없음. 컨텍스트마다 세션 ID가 다르고 데이터도 별도로 관리됩니다.
*   **특징**: 컨텍스트 간 간섭이 전혀 없어 가장 안전하며, 각 앱의 세션 정책(타임아웃 등)을 자유롭게 설정할 수 있습니다.

### 패턴 2: 세션 ID 공유 (Session ID Sharing)
여러 컨텍스트가 **동일한 쿠키 설정(Undertow의 `ServletSessionConfig` 또는 Netty의 `NettySessionConfig`)을 공유**하지만, `SessionManager`는 각자 가집니다.
*   **공유 범위**: 세션 ID(쿠키)만 공유. 브라우저는 모든 관련 컨텍스트에 대해 동일한 세션 쿠키를 전송합니다.
*   **데이터 특징**: 세션 ID는 같아도 각 컨텍스트의 세션 데이터는 독립적입니다. 즉, A 컨텍스트에서 저장한 속성을 B 컨텍스트에서 읽을 수 없습니다.
*   **추적성**: L7 로드밸런서의 Sticky Session을 위해 `routeId`가 설정된 경우, 세션 ID 접미사(`.routeId`)를 통해 어느 노드/경로에서 처리되는지 식별할 수 있습니다.

### 패턴 3: 세션 데이터 공유 (Session Data Sharing)
여러 컨텍스트가 **하나의 `SessionManager` 인스턴스를 공유**합니다.
*   **공유 범위**: 세션 ID와 세션 데이터 모두 공유.
*   **구현 방법**: 서버 레벨에서 정의된 단일 `SessionManager` 빈(Bean)을 여러 컨텍스트가 참조하도록 설정합니다.
*   **특징**: 진정한 의미의 공유 세션이며, 한 컨텍스트에서 로그인한 정보를 다른 컨텍스트에서 즉시 참조할 수 있습니다. 단, 모든 컨텍스트가 동일한 세션 정책과 저장소를 사용하게 됩니다.

## 2. 설정 시 필수 주의 사항 (Best Practices)

### ⚠️ 저장소 경로 및 Redis 키 공간 중복 절대 금지 (각자 다른 매니저 사용 시)
패턴 1 또는 패턴 2와 같이 **서로 다른 `SessionManager` 인스턴스들을 사용할 때, 이들이 동일한 물리적 디렉터리나 동일한 Redis 키 공간을 `SessionStore`로 사용하게 해서는 절대 안 됩니다.**

*   **위험 요소**: 각 `SessionManager`에는 만료된 세션을 정리하는 `HouseKeeper`가 내장되어 있습니다. 만약 경로가 중복되면 서로 다른 매니저들이 같은 세션 파일이나 키를 두고 삭제·수정을 경쟁하게 되어 데이터 유실 및 파일 잠금(Lock) 오류가 발생합니다.
*   **해결책**: 파일 세션(`FileSessionStoreFactoryBean`)은 반드시 컨텍스트(매니저)별로 유일한 **`storeDir`**을 지정하고(예: `%{system:aspectran.workPath:/work}/_sessions/root`, `_sessions/console`), Redis 세션(`DefaultLettuceSessionStoreFactoryBean`)을 사용할 때는 컨텍스트별로 Redis 데이터베이스 인덱스(`%{system:redis.uri}/10` vs `/11`) 등을 분리하십시오.

### ⚠️ `routeId` 설정과 L7 로드밸런서 연동 (권장)
`SessionIdGenerator`에 `routeId`가 지정되면 생성되는 세션 ID 뒤에 접미사(`.routeId`)가 포함됩니다. 다중 WAS 노드로 클러스터링된 환경에서 L7 로드밸런서(HAProxy, Nginx, ALB 등)와 결합할 때 다음과 같은 이점이 있습니다.
*   **L7 Sticky Session 라우팅**: 로드밸런서는 세션 ID의 접미사를 파싱하여 해당 세션을 생성/보유한 동일 노드로 후속 요청을 안정적으로 라우팅할 수 있습니다.
*   **설정 제약**: `routeId`에는 마침표(`.`)를 포함할 수 없습니다. 설정하지 않으면(`null`) 접미사 없이 `SecureRandom` 기반의 난수와 카운터로 조합된 순수 세션 ID가 발급됩니다.

### ⚠️ 세션 쿠키 간섭 및 무한 재생성 주의 (필수)
패턴 1 또는 패턴 2와 같이 **독립된 `SessionManager`들을 사용하면서 동일한 쿠키 이름(`JSESSIONID`)과 쿠키 경로(`Path=/`)를 공유할 경우**, 특정 상황에서 세션이 유지되지 않고 계속해서 새로 생성되는 '세션 핑퐁(Session Ping-Pong)' 현상이 발생할 수 있습니다.

#### 1) 동작 원리와 문제의 핵심
*   **브라우저의 동작 (RFC 6265)**: 브라우저는 동일한 호스트(예: `localhost`)라면 포트가 다르더라도 쿠키를 공유합니다. 또한, 이름이 같은 쿠키가 여러 개 있다면 **경로(Path)가 더 구체적인(길이가 긴) 것을 헤더의 앞쪽에 배치**하여 전송합니다.
*   **서버의 동작**: 세션 매니저는 요청이 들어오면 먼저 브라우저가 보낸 쿠키에서 세션 ID를 찾습니다. 만약 브라우저의 쿠키 간섭으로 인해 유효한 세션 ID를 식별하지 못하면, 세션 매니저는 현재 요청을 위한 새로운 세션 ID를 생성하여 발급하게 됩니다.

#### 2) 구체적인 장애 사례: 8080 포트와 8081 포트의 충돌
로컬 개발 환경에서 두 개의 프로젝트를 실행 중인 상황을 가정해 봅니다.
*   **프로젝트 A (8080 포트)**: `/appmon` 경로를 사용하며, 쿠키 설정은 `Path=/appmon` 입니다.
*   **프로젝트 B (8081 포트)**: `/appmon` 경로를 사용하지만, 쿠키 설정은 `Path=/` 입니다.

이 상태에서 브라우저를 통해 두 사이트를 번갈아 접속하면 다음과 같은 일이 벌어집니다:
1.  사용자가 8080 사이트에 먼저 접속하면 브라우저에 `JSESSIONID=ID_8080; Path=/appmon` 쿠키가 생성됩니다.
2.  이후 사용자가 8081 사이트의 `/appmon` 경로로 접속하면, 브라우저는 규칙에 따라 경로가 더 구체적인 **8080의 쿠키(`Path=/appmon`)를 헤더의 가장 앞**에 실어서 보냅니다.
3.  8081 서버의 세션 매니저는 헤더의 앞부분에서 세션 ID를 찾으려 하지만, 경로 우선순위에 의해 밀려온 잘못된 ID(8080의 ID)로 인해 현재 컨텍스트에 유효한 세션을 식별하는 데 실패합니다.
4.  유효한 세션을 찾지 못한 8081 서버는 **새로운 세션 ID를 생성**하여 브라우저에 내려보냅니다.
5.  하지만 브라우저에는 여전히 더 구체적인 경로를 가진 이전 쿠키가 우선순위로 남아있으므로, 다음 요청에서도 서버는 계속해서 세션을 새로 생성하게 됩니다. (세션 핑퐁 현상)

#### 3) 해결책
*   **쿠키 이름 분리 (가장 권장)**: 각 컨텍스트 또는 프로젝트마다 고유한 쿠키 이름을 부여하십시오 (예: `JSESSIONID`, `JSESSIONID_console`, `JSESSIONID_appmon`). Aspectow Console과 AppMon의 기본 내장 설정은 기본적으로 `JSESSIONID_console` / `JSESSIONID_appmon`과 컨텍스트 경로(`Path=/console`, `Path=/appmon`)를 사용하며, 동일 호스트 내 다중 포트 구동 시에도 `-Dtow.context.console.session.cookieName=JSESSIONID_8092` (Edge는 `-Dnetty.context.console.session.cookieName=...`)처럼 시스템 프로퍼티로 포트별 쿠키 이름을 손쉽게 분리할 수 있습니다.
*   **쿠키 경로 일치**: 쿠키 경로(`path` / Netty의 `cookiePath`) 설정을 명시적으로 `/`로 강제하지 말고, 실제 해당 컨텍스트의 `contextPath`와 일치시키십시오.
*   **세션 매니저 공유**: 데이터까지 공유해야 하는 설계라면 패턴 3과 같이 단일 `SessionManager` 인스턴스를 모든 컨텍스트가 공유하도록 설정하십시오.

### ⚠️ 별도 설정이 없는 경우의 기본 동작
Undertow나 Jetty와 같은 서블릿 기반 컨텍스트에서는 `SessionManager`를 명시적으로 설정하지 않으면 서블릿 컨테이너의 내장 인메모리 세션 매니저가 기본 작동합니다. 반면 **Netty 기반의 `Aspectow Edge`**는 서블릿 컨테이너가 아니므로 세션을 사용하려면 컨텍스트에 `NettySessionManager`를 명시적으로 연결해야 합니다. 정교한 세션 제어(신규 세션 타임아웃, 파일/Redis 영속화, 클러스터링 등)가 필요한 컨텍스트에 Aspectran의 `SessionManager`를 구성하십시오.

## 3. 설정 예시 (패턴 2: 세션 ID 공유, 데이터 격리)

세션 저장소는 컨텍스트별로 분리되어 데이터는 격리되지만, 동일한 세션 ID를 공유하도록 설정하는 방식입니다. 이는 여러 컨텍스트를 넘나드는 사용자의 활동을 일관되게 추적(User Tracking)해야 하는 특수한 경우에 주로 사용됩니다. (Undertow의 `ServletSessionConfig`에서는 쿠키 이름 속성이 `name`이며, Netty의 `NettySessionConfig`에서는 `cookieName`임에 유의하십시오.)

```xml
<!-- 공유할 세션 쿠키 설정 (보통 상위 경로로 설정) -->
<bean id="tow.server.servletSessionConfig" class="io.undertow.servlet.api.ServletSessionConfig">
    <property name="path" value="/"/>
    <property name="name" value="JSESSIONID"/>
</bean>

<!-- 컨텍스트 A의 매니저: 세션 ID는 공유하지만 데이터는 별도 디렉터리에 저장 -->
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
            <property name="storeDir">%{system:aspectran.workPath:/work}/_sessions/appmon</property> <!-- 경로 분리 필수 -->
        </bean>
    </property>
</bean>
```

## 4. 결론

Aspectow의 세션 설정은 유연하지만, **"하나의 저장소 경로(`storeDir`) 또는 Redis DB 공간은 하나의 SessionManager 인스턴스만 관리해야 한다"**는 원칙을 반드시 지켜야 합니다. 세션 공유가 필요한 경우 ID만 공유할지(패턴 2), 아니면 단일 매니저 공유를 통해 데이터까지 공유할지(패턴 3)를 설계 단계에서 명확히 결정하십시오.
