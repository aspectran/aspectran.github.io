---
title: Aspectran 개요
subheadline: 핵심 가이드
mermaid: true
---

## 소개

Aspectran은 JVM 기반의 경량 고성능 프레임워크로, 단순한 명령줄 애플리케이션부터 복잡한 엔터프라이즈 웹 서비스에 이르기까지 다양한 유형의 애플리케이션을 효율적으로 구축할 수 있도록 설계되었습니다. 최소한의 종속성과 최적화된 리소스 사용을 통해 빠른 시작 시간과 낮은 메모리 점유율을 자랑하며, 이는 특히 마이크로서비스 아키텍처나 클라우드 환경에 적합합니다. 최신 Java LTS(Java 21 이상)의 런타임 최적화와 가상 스레드(Virtual Threads)를 적극 활용하여 적은 자원으로도 대규모 동시 요청을 처리할 수 있는 고효율 구조를 갖추고 있습니다.

Aspectran은 개발자가 복잡한 프레임워크 내부 구조를 깊이 이해할 필요 없이, 일반 Java 객체(POJO)를 사용하여 비즈니스 로직에 집중할 수 있도록 직관적인 POJO 중심 프로그래밍 모델을 강조합니다. 제어의 역전(IoC), 의존성 주입(DI), 관점 지향 프로그래밍(AOP)과 같은 강력한 엔터프라이즈 패턴을 내장하여 코드의 모듈성, 재사용성 및 유지보수성을 극대화합니다. 또한, RESTful 웹 서비스 개발을 위한 최적화된 지원과 다양한 임베디드 웹 및 네트워크 서버(Netty, Undertow, Jetty) 통합을 통해 현대적인 웹 애플리케이션, 실시간 웹소켓 서비스 및 고성능 마이크로서비스 구축을 용이하게 합니다.

특히, **환경 추상화를 위한 어댑터 패턴**은 Aspectran의 유연성과 개발 생산성을 높이는 핵심적인 강점입니다. 어댑터는 런타임 환경(웹, 콘솔, 데몬 등)의 차이를 추상화하여, 동일한 비즈니스 로직이 어떤 환경에서든 수정 없이 실행될 수 있도록 돕습니다.

## 아키텍처 개요

Aspectran은 모듈화된 계층형 아키텍처를 채택하여 유연성과 확장성을 제공합니다. 핵심은 `aspectran-core` 모듈에 구현된 Activity 기반의 요청 처리 메커니즘입니다. 각 계층은 명확한 역할을 가지며, **어댑터 패턴**을 통해 다양한 실행 환경의 차이를 추상화하여 비즈니스 로직이 환경에 독립적으로 동작하도록 합니다.

```mermaid
graph TD
    subgraph Clients ["외부 클라이언트 및 실행 환경"]
        WEB["HTTP / REST 클라이언트"]
        CLI["대화형 CLI 셸 / 터미널"]
        DAEMON["OS 데몬 / 스케줄러"]
        EMBED["임베디드 호스트 애플리케이션"]
    end

    subgraph Adapters ["어댑터 계층 (Environment Abstraction)"]
        WA["Web / Servlet 어댑터<br/>(Tomcat, Jetty, Undertow)"]
        NA["Netty / Undertow 네이티브 어댑터"]
        SA["Shell 어댑터"]
        DA["Daemon 어댑터"]
    end

    subgraph CoreEngine ["Aspectran 코어 엔진 (ActivityContext)"]
        direction TB
        ACT["Activity Layer<br/>(요청 생명주기 관리 및 실행 컨텍스트)"]
        TRANS["Translet Layer<br/>(요청 라우팅 및 처리 규칙 파이프라인)"]
        
        subgraph LogicLayer ["비즈니스 로직 및 컴포넌트 계층"]
            direction LR
            AOP["AOP Layer<br/>(횡단 관심사 & 동적 프록시)"]
            BEAN["Bean Container Layer<br/>(IoC / DI 빈 관리자)"]
        end

        VIEW["View Layer<br/>(템플릿 엔진 및 뷰 렌더링)"]
    end

    WEB --> WA & NA
    CLI --> SA
    DAEMON --> DA
    EMBED --> ACT

    WA & NA & SA & DA --> ACT
    ACT --> TRANS
    TRANS --> AOP
    AOP --> BEAN
    TRANS --> VIEW
```

*   **Activity Layer**: 모든 외부 요청(웹, 셸 등)을 수신하고, 해당 요청을 처리하기 위한 Activity 컨텍스트를 생성합니다. 이 계층은 요청의 생명주기를 관리하고, 적절한 Translet을 찾아 정해진 처리 규칙에 따라 요청을 처리합니다. `Activity`는 단일 요청 처리를 위한 중앙 실행 객체이며, `ThreadLocal`을 사용하여 멀티스레드 환경에서도 안정적인 요청 처리를 보장합니다.
*   **Translet Layer**: `Activity`가 요청을 처리할 때 참조하는 `Translet` 규칙이 정의된 계층입니다. `Activity`는 이 계층에 정의된 `Translet`의 규칙에 따라 `Action`을 실행하고, `Bean`을 사용하며, 최종적으로 `View`를 통해 응답을 생성하는 흐름을 제어합니다. Translet은 요청에 대한 "설계도"이자 엔진과 사용자 코드 사이의 "인터페이스" 역할을 합니다.
*   **Bean Container Layer**: IoC/DI를 담당하는 핵심 계층으로, 애플리케이션의 모든 빈(객체)을 관리합니다. 빈의 생성, 초기화, 소멸 및 의존성 주입을 처리하여 컴포넌트 간의 느슨한 결합을 보장합니다. 싱글톤, 프로토타입 외에도 요청(Request)이나 세션(Session) 스코프를 지원하여 객체의 생명주기를 세밀하게 관리합니다.
*   **AOP Layer**: Aspectran의 AOP 엔진이 위치하는 계층입니다. Translet 실행 전후, Bean 메서드 호출 전후 등 특정 조인 포인트에 Aspect를 적용하여 횡단 관심사를 처리합니다. 런타임 동적 프록시를 통해 비즈니스 로직과 독립적으로 동작하며, `@Advisable` 등을 사용한 지능적인 최적화로 성능을 극대화합니다.
*   **View Layer**: 요청 처리 결과를 사용자에게 전달하기 위한 뷰 및 응답을 렌더링하는 계층입니다. 다양한 템플릿 엔진(FreeMarker, Pebble, Thymeleaf, JSP)과의 통합은 물론, JSON·XML·APON 등의 데이터 직렬화(Transform) 및 SSE 스트리밍 응답을 유연하게 지원합니다.

이러한 계층들은 서로 유기적으로 연결되어 요청 처리의 흐름을 구성하며, 각 모듈은 특정 기능 영역을 담당하여 전체 시스템의 모듈성을 강화합니다.

### 요청 처리 생명주기 흐름

Aspectran에 요청이 유입되어 최종 응답이 반환되기까지의 전체 흐름은 다음과 같은 단계를 거칩니다:

```mermaid
sequenceDiagram
    autonumber
    actor Client as 클라이언트 (Web / Shell)
    participant Adapter as 어댑터 (Adapter)
    participant Activity as Activity (실행 엔진)
    participant Translet as Translet (실행 설계도)
    participant Aspect as AOP (Before / After)
    participant Action as Action (비즈니스 로직)
    participant View as View (응답 렌더러)

    Client->>Adapter: 요청 전달 (HTTP / 명령행 입력)
    Adapter->>Activity: Activity 생성 및 컨텍스트 초기화
    Activity->>Translet: 요청 이름 또는 매핑 경로에 일치하는 Translet 탐색
    Activity->>Aspect: Before Aspect 실행 (인증, 보안, 사전 가공)
    loop 액션 파이프라인 순차 실행
        Activity->>Action: Action 실행 (Invoke / Method / Include / Choose / Echo / Header)
        Note over Action: Bean 의존성 주입, AsEL 표현식 평가, 비즈니스 로직 수행
    end
    Activity->>Aspect: After Aspect 실행 (로깅, 트랜잭션 커밋 등)
    alt 뷰 렌더링이 필요한 경우
        Activity->>View: 템플릿 엔진 또는 데이터 뷰(JSON/APON) 렌더링
    else 응답 스트림 직접 출력
        Activity-->>Adapter: 결과 데이터 전달
    end
    Adapter-->>Client: 최종 응답 반환 (HTTP 응답 / 콘솔 출력)
```

## 핵심 개념

Aspectran은 몇 가지 핵심 개념을 기반으로 동작하며, 이들은 프레임워크의 유연성과 강력함을 제공합니다.

*   **Activity (액티비티)**: Aspectran에서 모든 요청을 처리하는 **실행 엔진**이자 요청의 생명주기를 관리하는 컨텍스트입니다. 웹 요청, 셸 명령 등 모든 종류의 요청을 일관된 방식으로 처리합니다. 모든 실행 흐름의 중심에 있으며, `ActivityContext`라는 중앙 컨테이너가 이들의 초기화와 설정을 조율합니다.
*   **Translet (트랜슬렛)**: 특정 요청을 "어떻게 처리할 것인가"에 대한 **처리 규칙의 집합 또는 설계도**입니다. 요청/응답/예외 처리 규칙과 실행할 비즈니스 로직(Action)을 정의합니다. `Activity`는 이 설계도에 따라 요청을 처리하며, 이 과정에서 생성된 `Translet` 인스턴스는 `Activity`와 사용자 코드 간의 데이터 공유 및 제어를 위한 **인터페이스** 역할을 합니다. 
*   **Bean (빈)**: Aspectran의 IoC 컨테이너에 의해 관리되는 객체입니다. 애플리케이션의 구성 요소(서비스, DAO, 유틸리티 등)는 빈으로 등록되어 프레임워크에 의해 생명주기가 관리되고, 필요한 곳에 의존성 주입을 통해 제공됩니다. 싱글톤, 프로토타입, 요청, 세션 스코프를 지원하여 다양한 객체 생명주기 관리가 가능합니다.
*   **Action (액션)**: `Activity` 내에서 실행되는 개별적인 작업 단위로, 그 실행 규칙은 `Translet`에 정의되어 있습니다. 데이터베이스 조회, 비즈니스 로직 처리, 다른 Translet 호출 등 특정 기능을 수행합니다. Aspectran은 다음과 같은 주요 액션 유형을 지원하여 모듈식 비즈니스 로직을 구성합니다:
    *   **`InvokeAction`**: 빈(Bean)의 메서드를 명시적으로 호출하여 비즈니스 로직을 실행하고 결과를 반환받는 액션입니다.
    *   **`MethodAction`**: `@RequestTo*` 또는 `@Action` 어노테이션이 부여된 액션 메서드를 호출하여 간결하고 유연하게 비즈니스 로직을 실행하는 액션입니다.
    *   **`IncludeAction`**: 다른 Translet을 서브 작업으로 호출하여 그 결과를 현재 컨텍스트에 합성하는 액션으로, Translet 간의 조합성과 재사용성을 극대화합니다.
    *   **`ChooseAction`**: 조건 표현식 평가 결과에 따라 분기(`when` / `otherwise`)하여 실행할 액션이나 응답을 동적으로 선택하는 조건 분기 액션입니다.
    *   **`EchoAction`**: 설정에 정의된 정적 속성이나 표현식 평가 결과를 결과 맵에 직접 기록하는 액션입니다.
    *   **`HeaderAction`**: 응답 헤더(HTTP 헤더 등)를 동적으로 추가하거나 수정하는 액션입니다.
*   **Aspect (애스펙트)**: 관점 지향 프로그래밍(AOP)의 핵심 요소로, 로깅, 트랜잭션 관리, 보안, 예외 처리와 같은 횡단 관심사를 모듈화하여 관리합니다. 새로운 AOP 프록시 메커니즘은 성능을 최적화하고 비동기 실행 환경에서의 유연한 컨텍스트 관리를 지원합니다.
*   **Template (템플릿)**: Translet이 처리한 결과를 사용자에게 보여주기 위한 뷰(View)를 렌더링하는 데 사용됩니다. FreeMarker, Pebble, Thymeleaf, JSP 등 다양한 템플릿 엔진과의 통합을 지원하여 유연한 UI/UX 구현을 가능하게 합니다.

## 주요 기능

Aspectran은 현대적인 애플리케이션 개발을 위한 다양한 강력한 기능을 제공합니다.

*   **POJO 프로그래밍**: Aspectran은 특별한 인터페이스 구현이나 특정 프레임워크 클래스 상속 없이 일반 Java 객체(POJO)를 사용하여 비즈니스 로직을 구현할 수 있도록 합니다. 이는 개발자가 프레임워크에 대한 학습 부담을 줄이고, 순수한 Java 코드로 비즈니스 문제를 해결하는 데 집중할 수 있게 합니다.
*   **제어의 역전 (IoC)**: 프레임워크가 객체의 생성, 구성, 생명주기 관리를 담당합니다. 개발자는 객체를 직접 생성하거나 관리할 필요 없이, 프레임워크에 객체 생성을 위임함으로써 코드의 복잡성을 줄이고 테스트 용이성을 높일 수 있습니다.
*   **의존성 주입 (DI)**: IoC 컨테이너의 핵심 기능으로, 객체가 필요로 하는 의존성(다른 객체)을 직접 생성하거나 찾지 않고, 프레임워크가 런타임에 자동으로 주입해 줍니다. 이를 통해 컴포넌트 간의 결합도를 최소화하고, 유연하고 재사용 가능한 코드를 작성할 수 있습니다.
*   **관점 지향 프로그래밍 (AOP)**: 로깅, 트랜잭션, 보안, 캐싱 등 애플리케이션 전반에 걸쳐 반복적으로 나타나는 횡단 관심사를 모듈화하여 핵심 비즈니스 로직과 분리합니다. Aspectran의 AOP는 런타임에 동적으로 적용되어 코드의 중복을 제거하고 유지보수성을 향상시킵니다.
*   **트랜잭션 관리 (Transaction Management)**: Aspectran은 엔터프라이즈 데이터 일관성을 보장하기 위해 `aspectran-with-jpa` 및 `aspectran-with-mybatis` 모듈과 유기적으로 결합된 선언적 트랜잭션 관리 인프라를 제공합니다.
    *   비즈니스 메서드 실행 시 선언적으로 트랜잭션을 시작, 커밋 또는 롤백할 수 있으며, 특정 예외 유형에 따른 롤백 정책을 세밀하게 제어할 수 있습니다.
    *   데이터소스 및 세션 팩토리의 생명주기를 프레임워크의 IoC 컨테이너와 안전하게 동기화하여 연결 누수를 방지합니다.
*   **세션 관리**: Aspectran은 웹, 셸, 데몬 등 다양한 실행 환경에서 일관된 방식으로 상태를 유지할 수 있도록 **환경에 비종속적인 고성능 세션 관리 컴포넌트**를 제공합니다. 
    *   **교체 가능한 저장소**: 파일 시스템이나 Redis 기반의 고성능 Lettuce 클라이언트를 사용한 세션 저장소 구현을 설정에 따라 선택할 수 있으며, 클러스터링 지원을 통해 엔터프라이즈급 기능을 갖추고 있습니다.
    *   **정교한 정책**: 봇 방지를 위한 신규 세션 전용 타임아웃(`maxIdleSecondsForNew`) 등 지능적인 세션 생명주기 관리 정책을 포함합니다.
*   **힌트 메커니즘 (Hint Mechanism)**: 비즈니스 로직 실행 시 해당 메서드의 실행 환경이나 처리에 필요한 부가적인 정보를 프레임워크나 다른 모듈에 전달하는 매우 유연하고 강력한 도구입니다. 
    *   `@Hint` 어노테이션을 사용하여 메서드에 "메모"를 남기듯이 선언하며, 정보는 APON 형식을 사용합니다. 이를 통해 서비스 코드가 하위 모듈의 구체적인 설정을 직접 참조하지 않고도 캐시 적용, 레이아웃 제어, 보안 설정 등을 동적으로 지시할 수 있어 **느슨한 결합(Loose Coupling)**을 유지할 수 있습니다. 
    *   또한, 힌트의 전파(Propagation)와 격리(Isolation)를 지원하여 중첩된 메서드 호출 환경에서도 정교한 제어가 가능합니다.
*   **프로필 및 환경 제어 (Profiles & Environment Management)**: 애플리케이션 설정을 특정 실행 환경(dev, test, prod 등)에 따라 동적으로 활성화하거나 비활성화할 수 있는 강력한 기능을 제공합니다. 
    *   `aspectran.profiles.active` 등의 시스템 프로퍼티를 통해 프로필을 활성화하며, 논리 연산자(`!`, `()`, `[]`)를 사용한 복잡한 활성화 조건 표현식을 지원합니다. 
    *   XML 설정의 `<properties>`, `<append>` 요소나 자바 코드의 `@Profile` 어노테이션을 통해 환경별로 다른 데이터베이스 연결 정보나 빈 구성을 손쉽게 적용할 수 있습니다.
*   **환경 설정 및 로딩**: Aspectran은 APON(Aspectran Parameters Object Notation) 또는 XML 형식의 설정 파일을 통해 애플리케이션을 구성합니다. 
    *   **고도화된 `nodelet` 파싱 엔진**을 사용하여 설정 파일을 매우 효율적으로 로딩하며, 중첩된 규칙을 동적으로 처리하는 `mount` 기능 등으로 파싱 속도를 극대화합니다.
    *   동적 리로딩 기능을 지원하여 개발 편의성을 높입니다.
*   **동적 핫 리로딩 (Hot-Reloading)**: `SiblingClassLoader`라는 독자적인 클래스로더 메커니즘을 통해 JVM 재시작 없이도 설정이나 클래스 수정을 즉시 반영할 수 있습니다. "형제 우선(Sibling-First)" 위임 모델을 사용하여 모듈 간 클래스 공유 및 동적 교체를 유연하게 지원합니다.
*   **AsEL (Aspectran Expression Language)**: Aspectran은 설정 파일 내에서 동적인 값을 처리하기 위해 자체 표현 언어인 AsEL을 제공합니다. AsEL은 `${...}`(파라미터), `@{...}`(속성), `#{...}`(빈 또는 빈의 속성)과 같은 토큰을 사용하여, 요청 데이터나 다른 빈의 속성 값을 런타임에 동적으로 참조하고 주입하는 강력한 기능을 지원합니다. 또한, 내부적으로 OGNL(Object-Graph Navigation Language)을 사용하여, 토큰 내에서 객체의 메소드를 호출하거나 속성을 탐색하는 등 복잡한 표현식도 처리할 수 있습니다.
*   **로깅**: Aspectran은 SLF4J와 Logback을 기반으로 유연하고 강력한 로깅 시스템을 구축합니다. **`LoggingGroupDiscriminator`**라는 독자적인 기능을 통해 서비스나 URI 경로별로 로그를 별도의 파일로 분리하여 관리할 수 있는 강력한 기능을 제공합니다.
*   **작업 스케줄링 (Job Scheduling)**: 애플리케이션 내의 특정 작업을 정해진 시간이나 주기에 따라 자동 실행할 수 있도록 **Quartz 기반의 강력한 스케줄링 프레임워크를 내장**하고 있습니다. 
    *   별도의 라이브러리 통합 없이 설정만으로 즉시 사용 가능하며, 실행할 작업 본체로 Aspectran의 핵심 컴포넌트인 **Translet**을 그대로 활용할 수 있다는 점이 큰 특징입니다. 
    *   `simple` 트리거(간격 반복)와 `cron` 트리거(시간표 기반)를 모두 지원하며, XML 기반의 명시적 설정과 `@Schedule` 어노테이션 기반의 편리한 설정을 모두 제공합니다. 
    *   `ActivityJobReporter`를 통해 잡의 시작, 성공, 실패 이벤트를 상세히 로깅하여 모니터링할 수 있습니다.
*   **RESTful 웹 서비스**: Aspectran은 RESTful API 개발에 최적화된 기능을 제공합니다. 간결한 설정으로 HTTP 메서드(GET, POST, PUT, DELETE 등)에 따른 요청을 처리하고, JSON/XML/APON 등 다양한 형식으로 응답을 생성할 수 있습니다. 
    *   가장 구체적인 규칙을 우선하는 **지능적인 검색 우선순위**를 적용하여, `/users/*`보다 `/users/info`를 먼저 찾는 등의 합리적인 요청 매핑을 제공합니다.
*   **실시간 스트리밍 및 양방향 통신 (SSE & WebSocket)**: Server-Sent Events(`SseEmitter`, `SseEmitterGroup`, `SseEmitterRegistry`)를 통해 공유 스케줄러 기반 하트비트, 가상 스레드 디스패치, 정상 종료 드레이닝(draining)을 갖춘 실시간 단방향 이벤트 스트리밍을 지원하며, Netty·Undertow·Jetty·서블릿 환경 전반에서 JSR-356(Jakarta WebSocket) 표준 기반의 양방향 통신을 일관되게 구축할 수 있습니다.
*   **빠른 개발 및 시작**: 설정보다 관례(Convention over Configuration) 원칙을 적극적으로 활용하여 개발자가 작성해야 할 상용구 코드(boilerplate code)를 최소화합니다. 또한, 경량 설계와 최적화된 초기화 과정을 통해 애플리케이션의 시작 시간을 단축시켜 개발 및 배포 효율성을 높입니다.
*   **운영 등급 애플리케이션**: Aspectran은 안정성과 확장성을 고려하여 설계되었으며, 다양한 운영 환경에 유연하게 배포될 수 있습니다. 독립형 JVM 애플리케이션, Netty/Undertow/Jetty 기반의 임베디드 서버 환경, 전통적인 서블릿 컨테이너(Tomcat, WildFly)의 웹 애플리케이션, 또는 다른 Java 애플리케이션에 임베디드되는 형태로 배포되어 안정적인 운영을 보장합니다. Java 21의 가상 스레드(Virtual Threads) 지원과 논블로킹 I/O를 적극 활용하여 대규모 동시 요청 환경에서도 최소한의 리소스로 고성능을 유지합니다. **환경 추상화를 위한 어댑터 패턴**은 동일한 비즈니스 로직이 어떤 환경에서든 수정 없이 실행될 수 있도록 합니다.

## 모듈

Aspectran은 기능별로 세분화된 모듈을 제공하여 필요한 기능만 선택적으로 사용할 수 있도록 합니다.

*   **`aspectran-all`**: 모든 Aspectran 모듈과 그 종속성을 포함하는 단일 JAR 파일입니다. 개발 및 배포 편의성을 위해 모든 기능을 한 번에 포함하고자 할 때 유용합니다.
*   **`aspectran-bom`**: Maven Bill of Materials (BOM)로, Aspectran 관련 모듈들의 일관된 버전 관리를 돕습니다. 프로젝트의 `pom.xml`에 추가하여 종속성 버전 충돌을 방지할 수 있습니다.
*   **`aspectran-core`**: Aspectran 프레임워크의 심장부입니다. Activity, Translet, Bean 컨테이너, AOP 엔진 등 프레임워크의 핵심 API와 구현을 포함하며, 모든 Aspectran 기반 애플리케이션의 기본이 됩니다.
*   **`aspectran-daemon`**: Aspectran 애플리케이션을 Unix 계열 시스템의 백그라운드 데몬이나 Windows 서비스로 등록 및 실행할 수 있는 기능을 제공합니다. 장시간 무중단 실행되는 서버 프로세스나 배치 작업 관리에 적합합니다.
*   **`aspectran-embed`**: 다른 Java 애플리케이션 내에 Aspectran을 임베드하여 사용할 수 있도록 합니다. 기존 애플리케이션에 Aspectran의 강력한 기능을 추가하고자 할 때 유용하며, 별도의 컨테이너 설정 없이 통합이 가능합니다.
*   **`aspectran-logging`**: Aspectran 애플리케이션의 로깅을 위한 유연한 인터페이스를 제공합니다. SLF4J와 Logback을 기본으로 사용하며, JCL, JUL, Log4j 등 다른 로깅 API의 브리지를 제공하여 기존 로깅 시스템과의 호환성을 보장합니다.
*   **`aspectran-shell`**: 대화형 명령줄(CLI) 애플리케이션을 쉽게 구축할 수 있도록 지원합니다. 사용자 입력을 처리하고, Translet을 통해 비즈니스 로직을 실행하며, 결과를 콘솔에 출력하는 기능을 제공합니다.
*   **`aspectran-shell-jline`**: `aspectran-shell` 모듈을 JLine 3 라이브러리와 통합하여, 명령줄 자동 완성, 히스토리 관리, 색상 출력 등 더욱 풍부한 대화형 셸 환경을 제공합니다.
*   **`aspectran-test`**: Aspectran 애플리케이션의 단위 테스트 및 통합 테스트를 지원하는 전용 테스트 인프라 모듈입니다. JUnit 5 확장(`@AspectranTest`)을 제공하여 Aspectran 컨텍스트(코어 및 웹 환경)를 선언적으로 부트스트래핑하고, 격리된 환경에서 빈(Bean)이나 Translet을 손쉽게 검증할 수 있습니다.
*   **`aspectran-utils`**: Aspectran 프레임워크 내부 및 외부에서 유용하게 사용될 수 있는 다양한 일반 유틸리티 클래스들을 모아놓은 모듈입니다.
*   **`aspectran-web`**: 서블릿 API에 직접 종속되지 않는 웹 기반 인프라와 컨테이너 비종속적 추상화를 제공합니다. 범용 HTTP 요청 및 응답 어댑터, RFC 6265 표준 준수 쿠키 관리, CORS 처리, ETag 캐싱 인터셉터, 로케일 해석 메커니즘, REST 지원 및 SSE(`SseEmitter`)와 WebSocket 추상화를 포함하여 Netty, Undertow, 서블릿 컨테이너 등 다양한 런타임 환경에서 일관되게 동작하도록 설계되었습니다.
*   **`aspectran-web-servlet`**: Jakarta Servlet 환경(Apache Tomcat, Jetty, WildFly 및 표준 WAR 배포)에 특화된 Aspectran 웹 인프라를 제공합니다. `ServletWebService`, `WebActivityServlet`, 요청/응답 어댑터(SSE 스트리밍 포함), HTTP 세션 관리, 서블릿 필터, 생명주기 리스너, WebSocket 지원 및 JSP 커스텀 태그 라이브러리(`aspectran.tld`) 등 서블릿 API와의 완전한 통합을 지원합니다.
*   **`aspectran-rss-lettuce`**: Redis 기반의 고성능 Lettuce 클라이언트를 사용한 세션 저장소 구현을 제공하여, 분산 환경에서 세션 데이터를 효율적으로 관리할 수 있도록 합니다.
*   **`aspectran-with-jetty`**: 임베디드 Jetty 웹 서버(Jakarta Servlet 환경)를 Aspectran 애플리케이션에 통합합니다. `JettyServer`, `JettyWebAppContext`, JSR-356 WebSocket, 우아한 종료(`GracefulShutdown`), 세션 관리 및 대화형 셸/데몬 명령어 제어(`JettyCommand`)를 제공하여 별도의 웹 서버 설치 없이 독립 실행형 웹 애플리케이션을 간편하게 구동할 수 있습니다.
*   **`aspectran-with-netty`**: 임베디드 Netty 서버를 Aspectran 애플리케이션에 통합하여 서블릿 컨테이너의 오버헤드가 없는 고성능 비동기/논블로킹(Non-blocking) 마이크로서비스 및 REST API 런타임을 제공합니다. Java 21 가상 스레드(`virtualThreads`) 기반 요청 디스패치(기본 활성화), 다중 컨텍스트 경로 및 가상 호스트 라우팅(Multi-Context Routing), JSR-356(Jakarta WebSocket) 표준 웹소켓 엔드포인트, SSE(`SseEmitter`) 스트리밍, 정적 리소스 서빙, 콘텐츠 압축, 접근 로그 기록 및 대화형 셸/데몬 명령어 제어(`NettyCommand`)를 지원합니다.
*   **`aspectran-with-undertow`**: 임베디드 Undertow 웹 서버를 Aspectran 애플리케이션에 통합합니다. Undertow 네이티브 논블로킹 핸들러(`TowActivity`) 방식과 Jakarta Servlet 통합(`TowServletContext`, `TowServlet`, JSP, JSR-356 WebSocket) 방식을 모두 지원하며, SSE 스트리밍, 접근 로그, 콘텐츠 압축(gzip), 우아한 종료 및 대화형 셸/데몬 명령어 제어(`UndertowCommand`)를 제공합니다.
*   **`aspectran-with-freemarker`**: FreeMarker 템플릿 엔진을 Aspectran의 View 계층과 통합합니다. 서버 사이드 템플릿 렌더링을 통해 동적인 웹 페이지를 생성할 수 있습니다.
*   **`aspectran-with-pebble`**: Pebble 템플릿 엔진을 Aspectran과 통합하여, 유연하고 강력한 템플릿 기능을 제공합니다.
*   **`aspectran-with-thymeleaf`**: Thymeleaf 템플릿 엔진을 Aspectran과 통합합니다. HTML5 친화적인 템플릿 작성을 지원하며, 웹 표준을 준수하는 뷰를 쉽게 만들 수 있습니다.
*   **`aspectran-with-jpa`**: Jakarta Persistence API (JPA)와의 통합을 제공하여, 객체 관계형 매핑(ORM)과 선언적 트랜잭션 관리를 통해 데이터베이스 작업을 안전하고 효율적으로 수행할 수 있도록 합니다.
*   **`aspectran-with-mybatis`**: MyBatis 영속성 프레임워크와의 통합을 제공합니다. SQL Mapper 기반의 데이터베이스 접근 방식과 선언적 트랜잭션 관리를 지원합니다.
*   **`aspectran-with-logback`**: Logback 로깅 프레임워크의 종속성을 편리하게 관리하기 위한 POM 모듈입니다. 주로 다른 모듈의 빌드 및 테스트 환경에서 사용됩니다.

개발자는 프로젝트의 성격에 따라 필요한 모듈을 조합하여 최적의 환경을 구성할 수 있습니다 (예: `core` + `web` + `with-netty` 또는 `with-undertow`를 통한 고성능 서블릿리스 마이크로서비스 구축, `core` + `web-servlet`을 통한 표준 서블릿/WAR 기반 웹 애플리케이션 구축).

## 지원되는 실행 환경

Aspectran은 다양한 환경에서 유연하게 배포 및 실행될 수 있도록 설계되었습니다.

*   **임베디드 웹 및 네트워크 서버 (Netty, Undertow, Jetty)**: 별도의 외부 웹 서버나 WAS 설치 없이 애플리케이션 자체에 고성능 네트워크/웹 서버를 내장하여 독립 실행형(Standalone)으로 동작합니다. 
    *   **Netty**: 이벤트 기반의 비동기 논블로킹 I/O와 가상 스레드를 바탕으로 서블릿 오버헤드가 없는 초경량 고성능 마이크로서비스, RESTful API 및 실시간 WebSocket 서비스를 구축할 수 있습니다.
    *   **Undertow**: 경량 논블로킹 핸들러 아키텍처를 기반으로 빠른 응답 속도와 낮은 메모리 점유율을 갖춘 고성능 웹 애플리케이션을 지원합니다.
    *   **Jetty**: 서블릿 표준 스택과 유연한 확장성을 제공하는 성숙한 임베디드 웹 서버 환경을 제공합니다.
*   **서블릿 컨테이너 (Apache Tomcat, Jetty, WildFly 등)**: 전통적인 엔터프라이즈 웹 애플리케이션 배포 방식에 따라 Apache Tomcat, WildFly와 같은 표준 서블릿 컨테이너에 WAR 파일 형태로 배포될 수 있으며, 기존 인프라 및 서블릿 필터 생태계와의 완벽한 호환성을 제공합니다.
*   **독립 실행형 백그라운드 데몬 및 OS 서비스**: Unix/Linux 계열 시스템의 백그라운드 데몬이나 Windows 서비스 형태로 상주하여 실행될 수 있습니다. 내장 스케줄러와 결합하여 정기 배치 작업, 데이터 동기화 등 장시간 무중단 가동이 필요한 백엔드 시스템에 최적화되어 있습니다.
*   **대화형 명령줄 셸 (Interactive CLI Shell)**: JLine 3과 결합된 풍부한 CLI 애플리케이션 환경을 제공합니다. 사용자 입력을 실시간으로 처리하고 자동 완성, 명령어 히스토리 관리, 컬러 터미널 출력을 지원하여 시스템 관리 도구나 배치 운영 툴을 신속하게 구현할 수 있습니다.

## 주요 사용 사례

Aspectran은 그 유연성과 강력함 덕분에 다양한 유형의 애플리케이션 개발에 활용될 수 있습니다.

*   **RESTful API 및 마이크로서비스**: 경량 고성능 특성과 직관적인 RESTful 웹 서비스 지원, Netty 및 Undertow 기반의 서블릿리스 런타임을 통해 마이크로서비스 아키텍처의 핵심인 초경량 고성능 API 서버를 구축하는 데 매우 적합합니다.
*   **실시간 웹소켓 서비스**: JSR-356(Jakarta WebSocket) 표준 지원 및 Netty 임베디드 서버와의 긴밀한 통합을 통해 채팅, 실시간 알림, 데이터 피드, 양방향 대화형 통신 서비스 등을 저지연/고효율로 구축할 수 있습니다.
*   **웹 애플리케이션**: 다양한 템플릿 엔진 통합(FreeMarker, Pebble, Thymeleaf)과 유연한 웹/서블릿 모듈을 통해 전통적인 MVC 기반의 동적 웹 애플리케이션을 효율적으로 개발할 수 있습니다.
*   **명령줄 도구 (CLI Tools)**: 강력한 셸 모듈과 JLine 3 통합을 활용하여 대화형 프롬프트, 명령어 자동 완성, 히스토리 관리를 갖춘 시스템 관리 도구, 배치 스크립트, 데이터 처리 유틸리티 등 다양한 명령줄 애플리케이션을 구축할 수 있습니다.
*   **백엔드 데몬 서비스**: 데몬 모드와 내장 Quartz 스케줄러를 통해 장시간 실행되는 백그라운드 서비스, 정기 배치 처리 시스템, 데이터 동기화 서비스 등 다양한 백엔드 시스템을 안정적으로 운영할 수 있습니다.
*   **임베디드 시스템**: `aspectran-embed` 모듈을 사용하여 기존 Java 애플리케이션 내부에 Aspectran의 IoC, DI, AOP 기능을 임베드함으로써, 기존 시스템의 구조 변경 없이 필요한 모듈의 기능을 강화하거나 확장할 수 있습니다.

## 빌드

Aspectran 프로젝트를 로컬 환경에서 빌드하고 실행하는 방법은 다음과 같습니다.

먼저, 저장소를 복제합니다.
```sh
git clone https://github.com/aspectran/aspectran.git
cd aspectran
```

그런 다음 운영 체제에 맞는 빌드 스크립트를 실행합니다.
```sh
# Unix 계열 시스템 (Linux, macOS, Git Bash)
./build.sh rebuild

# Windows (명령 프롬프트 또는 PowerShell)
.\build.bat rebuild
```
또는 Maven을 직접 사용할 수도 있습니다: `./mvnw clean install`.

*   **Java 21 이상**: Aspectran은 최소 런타임 및 빌드 버전으로 Java 21을 필요로 합니다. 최신 Java LTS 버전을 사용하는 것을 권장합니다.
*   **Maven**: 프로젝트 빌드를 위해 Apache Maven 3.9.4 이상 버전이 필요하며, 저장소에 포함된 Maven Wrapper(`./mvnw` 또는 `mvnw.cmd`)를 사용하면 별도의 Maven 설치 없이도 빌드할 수 있습니다(`build.sh` / `build.bat` 역시 내부적으로 Maven Wrapper를 호출합니다).

## 데모 실행

Aspectran 데모 애플리케이션을 빌드하고 실행하여 프레임워크의 기능을 빠르게 탐색할 수 있습니다.

운영 체제에 맞는 데모 스크립트를 실행합니다.
```sh
# Unix 계열 시스템 (Linux, macOS, Git Bash)
./build.sh demo

# Windows (명령 프롬프트 또는 PowerShell)
.\build.bat demo
```
데모 스크립트는 필요한 의존성이 아직 빌드되지 않은 경우 자동으로 프로젝트를 빌드한 뒤 대화형 Aspectran 셸(`demo/app/bin/shell.sh` 또는 `shell.bat`)을 실행합니다. 이와 함께 내장 Undertow 웹 서버(`http://localhost:8080`)와 Jetty 웹 서버(`http://localhost:8081`)가 자동으로 기동되므로, 웹 브라우저에서 `http://localhost:8080` 으로 접속하거나 셸 프롬프트에서 직접 명령어를 입력해 데모를 확인할 수 있습니다.

데모 애플리케이션은 Aspectran의 다양한 기능(웹 서비스, AOP, 빈 관리 등)을 보여주는 예제 코드를 포함하고 있습니다.

## 지속적 통합

Aspectran 프로젝트는 GitHub Actions 워크플로우를 통해 지속적인 통합(CI) 및 지속적인 배포(CD)를 관리합니다.

*   [GitHub Actions](https://github.com/aspectran/aspectran/actions): 프로젝트의 모든 변경 사항은 자동으로 빌드, 테스트 및 검증되어 코드 품질과 안정성을 보장합니다.

## 커뮤니티 및 지원

*   **GitHub Issues**: 프로젝트 사용 중 발생하는 문제점, 버그 보고, 기능 제안 등은 GitHub Issues를 통해 공유하고 논의할 수 있습니다.
*   **공식 문서**: Aspectran 공식 웹사이트에서 제공하는 상세한 문서를 통해 프레임워크의 모든 기능을 학습하고 활용할 수 있습니다.
*   **기여**: Aspectran 프로젝트는 오픈 소스로 운영되며, 누구나 코드 기여, 문서 개선, 버그 수정 등을 통해 프로젝트 발전에 참여할 수 있습니다.

## 링크

*   **공식 사이트**: [https://aspectran.com/](https://aspectran.com/) - Aspectran에 대한 최신 정보, 문서 등을 확인할 수 있습니다.
*   **데모**: [https://public.aspectran.com/](https://public.aspectran.com/) - Aspectran으로 구축된 실제 데모 웹애플리케이션들을 경험할 수 있습니다.
*   **API 문서**: [https://javadoc.io/doc/com.aspectran/aspectran-all](https://javadoc.io/doc/com.aspectran/aspectran-all) - Aspectran의 모든 API에 대한 상세한 Javadoc 문서를 제공합니다.

## 라이선스

Aspectran은 [Apache 2.0 라이선스](https://www.apache.org/licenses/LICENSE-2.0) 하에 배포됩니다. 이는 상업적 및 비상업적 목적으로 자유롭게 사용, 수정, 배포할 수 있음을 의미합니다.
