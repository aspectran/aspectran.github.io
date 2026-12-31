---
title: Aspectran 사용자 가이드
subheadline: 핵심 가이드
---

Aspectran은 JVM 기반의 경량 고성능 프레임워크로, 단순한 명령줄 애플리케이션부터 복잡한 엔터프라이즈 웹 서비스에 이르기까지 다양한 유형의 애플리케이션을 효율적으로 구축할 수 있도록 설계되었습니다.

이 가이드는 Aspectran을 처음 접하는 개발자가 프레임워크의 핵심 철학과 아키텍처를 체계적으로 이해하고, 애플리케이션 구축에 필요한 주요 구성 요소를 올바르게 활용할 수 있도록 돕기 위해 작성되었습니다.

## 1. Aspectran 소개

### 1.1. Aspectran이란?

Aspectran은 간단한 커맨드 라인 도구부터 복잡한 엔터프라이즈 웹 서비스까지 다양한 애플리케이션을 개발할 수 있는 자바(Java) 기반의 경량 고성능 프레임워크입니다. 웹(Web), 셸(Shell), 데몬(Daemon) 등 다양한 플랫폼에서 일관된 프로그래밍 환경을 제공하며, 개발자가 유연하고 재사용 가능한 컴포넌트를 쉽게 구축할 수 있도록 지원합니다.

### 1.2. 핵심 철학 및 장점

*   **POJO 중심 프로그래밍**: 특별한 인터페이스 구현이나 특정 프레임워크 클래스 상속 없이 일반 Java 객체(POJO)를 사용하여 비즈니스 로직을 구현할 수 있습니다. 이는 개발자가 프레임워크에 대한 학습 부담을 줄이고, 순수한 Java 코드로 비즈니스 문제를 해결하는 데 집중할 수 있게 합니다.
*   **경량 및 고성능**: 최소한의 종속성과 최적화된 리소스 사용으로 빠른 시작 시간과 낮은 메모리 점유율을 제공합니다.
*   **제어의 역전 (IoC) 및 의존성 주입 (DI)**: 프레임워크가 객체의 생성, 구성, 생명주기 관리를 담당하며, 필요한 의존성을 자동으로 주입하여 컴포넌트 간의 결합도를 최소화하고 유연하며 재사용 가능한 코드를 작성할 수 있도록 돕습니다.
*   **관점 지향 프로그래밍 (AOP)**: 로깅, 트랜잭션, 보안 등 애플리케이션 전반에 걸쳐 반복적으로 나타나는 횡단 관심사를 모듈화하여 핵심 비즈니스 로직과 분리합니다.
*   **환경 추상화를 위한 어댑터 패턴**: 동일한 비즈니스 로직이 어떤 환경(웹, 셸, 데몬 등)에서든 수정 없이 실행될 수 있도록 유연성을 제공합니다.

### 1.3. 아키텍처 및 환경 추상화 (Adapter 패턴)

Aspectran은 모듈화된 계층형 아키텍처를 통해 실행 환경과 비즈니스 로직을 완전히 분리합니다. 핵심 실행 엔진은 `aspectran-core`의 `ActivityContext`와 `Activity`이며, 외부 환경과의 차이는 **어댑터 계층(Adapter Layer)**이 흡수합니다.

*   **`CoreService`**: 애플리케이션의 실행 환경(Web, Shell, Daemon, Embed)에 맞는 서비스 생명주기를 관리하고, `ActivityContext`를 초기화 및 구동하는 최상위 진입점입니다.
*   **`ActivityContext`**: IoC/DI 빈 컨테이너, `TransletRuleRegistry`, `AspectRuleRegistry`, `Environment`, `TemplateRenderer`, `SessionManager` 등 애플리케이션의 모든 핵심 자원을 통합 관리하는 중앙 컨테이너입니다.
*   **`Adapter` 계층**: HTTP 요청(서블릿, 임베디드 Netty/Undertow/Jetty), CLI 셸 명령어, 백그라운드 데몬 이벤트, 임베디드 Java 호출 등 다양한 진입점을 `RequestAdapter`, `ResponseAdapter`, `SessionAdapter`라는 일관된 추상화 인터페이스로 변환하여 `Activity`에 전달합니다.
*   **실행 환경 독립성**: 덕분에 개발자는 동일한 `Translet`과 `Bean` 코드를 수정하지 않고도 웹 애플리케이션, 대화형 CLI 셸, 백그라운드 데몬 서비스 또는 기존 Java 애플리케이션 내부에 임베드된 형태로 자유롭게 실행할 수 있습니다.

## 2. Aspectran 시작하기

Aspectran은 쉽게 시작할 수 있도록 설계되었습니다. 간단한 "Hello, World" 애플리케이션을 직접 만들어보며 Aspectran 프로젝트의 기본 구조와 동작 방식을 빠르게 파악할 수 있습니다. (Java 21 이상 및 Maven 3.9.4 이상을 권장합니다.)

1.  **프로젝트 설정**: Maven 프로젝트를 생성하고 `aspectran-core` 및 실행 환경에 맞는 모듈(예: 대화형 셸 기반 애플리케이션이라면 `aspectran-shell-jline`과 `aspectran-logging`) 의존성을 추가합니다. 또한 런타임 파라미터 이름 자동 매핑을 위해 컴파일러 옵션에 `-parameters`(`<maven.compiler.parameters>true</maven.compiler.parameters>`)를 활성화합니다.
2.  **구성**: `aspectran-config.apon` 파일을 생성하여 컴포넌트 스캔을 위한 베이스 패키지(`context.scan`)나 규칙 파일 경로(`context.rules`)를 지정합니다.
3.  **코드 작성**: `@Component`와 `@Request` 어노테이션을 사용하여 명령이나 요청을 처리할 간단한 POJO 클래스를 작성합니다.
4.  **실행**: 프로젝트를 빌드하고 실행 가능한 JAR 등으로 구동합니다.

첫 번째 Aspectran 애플리케이션을 만드는 단계별 튜토리얼은 [Aspectran 시작하기](/ko/docs/guides/aspectran-getting-started/) 문서를 참고하세요.

## 3. Aspectran 핵심 개념

Aspectran 프레임워크를 효과적으로 사용하기 위해서는 몇 가지 핵심 개념을 이해하는 것이 중요합니다.

### 3.1. Translet (트랜슬렛)

Aspectran에서 요청 처리의 핵심 개념은 `Activity`, `Translet`, `Action`입니다. 이들의 관계를 이해하는 것이 중요합니다.

*   **Activity**: 실제로 요청을 처리하고 최종 응답을 생성하는 **실행 엔진**입니다.
*   **Translet**: 특정 요청에 매핑되어 "어떻게 처리할 것인가"를 정의하는 **설계도 또는 규칙의 집합**입니다.
*   **Action**: `Activity`에 의해 실행되며, 실제 비즈니스 로직을 수행하는 **개별 작업 단위**입니다.

Translet이라는 이름만 보면 실제 요청을 처리하는 주체로 보일 수 있으나, 이는 `Activity`에 직접 접근이 제한되는 사용자 관점에서 비롯된 오해입니다. 실제 모든 처리의 주체는 `Activity`입니다.

#### 3.1.1. Translet의 역할 및 중요성

Translet의 핵심 역할은 **요청 처리 흐름을 정의하는 설계도**가 되는 것입니다.

*   **요청 처리 규칙의 집합**: 특정 요청(웹 환경의 URL, 셸 환경의 명령어 등)에 매핑되어, 요청 파라미터 처리, 실행할 액션, 응답 생성 방식, 예외 처리 등 전체 처리 흐름을 선언적으로 정의합니다.
*   **프로그래밍 인터페이스**: `Activity`와 사용자 코드 간의 데이터 공유 및 제어를 위한 통로 역할을 합니다.
*   **유연한 처리 흐름**: 요청 처리, 액션 실행, 콘텐츠 생성, 변환, 응답 및 전달 등 다양한 처리 규칙을 조합하여 단순한 작업부터 복잡한 워크플로우까지 유연하게 설계할 수 있습니다.

#### 3.1.2. Translet 정의 방법

Aspectran은 Translet을 정의하는 두 가지 주요 방법을 제공합니다.

1.  **선언적 규칙 기반 (XML/APON)**:
    전통적인 방식이며, XML 또는 APON(Aspectran Parameters Object Notation) 형식의 설정 파일을 사용하여 Translet의 처리 흐름을 선언적으로 정의합니다. 비즈니스 로직과 처리 흐름을 완벽히 분리할 수 있어 설정의 가시성을 높여줍니다.

    ```xml
    <translet name="/user/info">
        <action bean="userDao" method="getUserInfo"/>
        <transform format="json"/>
    </translet>
    ```
    위 예제는 `/user/info` 요청이 들어오면 `userDao` 빈의 `getUserInfo` 메소드를 실행하고, 그 결과를 JSON 형식으로 변환하여 응답하는 Translet을 정의합니다.

2.  **어노테이션 기반 (Java 코드)**:
    Java 코드 내에서 어노테이션을 사용하여 Translet을 직접 정의하는 현대적인 방법입니다. 개발자에게 높은 편의성과 직관적인 생산성을 제공합니다.

    *   **Activity 클래스와 Action 메서드**:
        Aspectran에서는 웹 요청을 처리하는 컴포넌트의 클래스명에 **`*Activity`** 접미사(예: `UserActivity`, `ReportActivity`, `OrderActivity`)를 붙이는 것을 표준 관례로 삼습니다. 하나의 Activity 클래스 안에는 비즈니스 단위별로 여러 Action 메서드가 정의되며, 이 메서드들이 Translet에서 호출할 Action으로 등록됩니다.
        `@RequestToGet`, `@RequestToPost` 등 요청 매핑 어노테이션이 부여된 메서드는 실제 내부적으로 `MethodAction`에 의해 실행되는 핵심 Action으로 작동합니다.

    *   **`@Action` 어노테이션과 결과값 모델 활용**:
        액션 메서드에 **`@Action("actionId")`** 어노테이션을 선언하여 해당 Action에 고유한 ID를 명시적으로 부여할 수 있습니다.
        Action 메서드가 실행되고 반환한 결과값은 View 템플릿이나 응답 변환기에서 다음과 같이 자연스럽게 활용됩니다:
        *   **뷰 템플릿 모델 연동**: `Dispatch`를 통해 화면을 렌더링할 때 Action ID는 뷰 템플릿(Thymeleaf, FreeMarker, JSP 등)의 모델 속성으로 직접 참조할 수 있습니다. Aspectran은 내부적으로 **`ActivityData`**를 통해 액션 결과, 요청 파라미터, 속성을 통합된 단일 뷰 모델로 제공하므로 복잡한 데이터 저장 구조를 신경 쓰지 않고도 템플릿에서 손쉽게 데이터를 출력할 수 있습니다.
        *   **데이터 변환 응답 (`@Transform`)**: `@Transform(format = FormatType.JSON)` 등을 사용할 때 변환기(Transformer)는 Action ID를 최상위 키 또는 노드 이름으로 취급하여 직관적이고 구조화된 응답을 생성합니다.
        *   **자바 코드 접근**: 자바 코드 내에서 액션의 실행 결과에 직접 접근해야 할 경우 `translet.getProcessResult("actionId")`나 `translet.getActivityData().get("actionId")`를 통해 조회할 수 있습니다.

        ```java
        @Component
        public class UserActivity {

            private final UserDao userDao;

            @Autowired
            public UserActivity(UserDao userDao) {
                this.userDao = userDao;
            }

            // GET /user/info/${userId} 요청 매핑
            // Action ID "userInfo" 부여 -> JSON 변환 시 "userInfo"가 루트 키로 매핑됨
            @RequestToGet("/user/info/${userId}")
            @Action("userInfo")
            @Transform(format = FormatType.JSON)
            public User getUserInfo(Long userId) {
                return userDao.getUserById(userId);
            }

            // GET /user/profile/${userId} 요청 매핑
            // "userProfile" Action ID로 뷰 템플릿(Thymeleaf, FreeMarker, JSP)에서 모델 데이터 바로 사용
            @RequestToGet("/user/profile/${userId}")
            @Action("userProfile")
            @Dispatch("user/profile")
            public User getUserProfile(Long userId) {
                return userDao.getUserById(userId);
            }

        }
        ```

    *   **경로 변수 및 파라미터 매핑**:
        Aspectran은 URI 경로 패턴에서 **AsEL 토큰 문법**을 직접 지원하여, URL 경로에서 파싱된 값이 저장될 대상 스코프를 선언적으로 지정할 수 있습니다:
        *   **`${variableName}` (파라미터 토큰)**:
            예: `@RequestToGet("/user/info/${userId}")`
            경로에서 파싱된 `userId` 값이 **요청 파라미터(`ParameterMap`)**에 자동으로 추가됩니다. 따라서 메서드 매개변수(`Long userId` 등)로 자동 바인딩되거나 `translet.getParameter("userId")`로 바로 조회할 수 있습니다. 가장 보편적으로 사용되는 방식입니다.
        *   **`@{variableName}` (어트리뷰트 토큰)**:
            예: `@RequestToGet("/user/info/@{userId}")`
            경로에서 파싱된 `userId` 값이 **요청 속성(`AttributeMap`)**에 자동으로 추가됩니다. 별도의 저장 코드 없이도 `translet.getAttribute("userId")`로 조회되거나, JSP나 Thymeleaf 같은 뷰 템플릿의 모델 속성으로 즉시 전달되어 렌더링에 바로 활용할 수 있습니다.
        *   **일반 요청 파라미터 및 DTO 바인딩**: HTTP 쿼리 스트링이나 폼 파라미터 역시 메서드 인자 이름과 일치하면 기본 타입으로 자동 변환 주입되며, 복합 DTO/Command 객체(POJO)를 선언하면 Setter 메서드를 통해 자동으로 주입(Model Binding)됩니다. 메서드 인자에 `Translet` 타입을 선언하면 현재 실행 중인 `Translet` 인스턴스도 함께 주입받을 수 있습니다.
        *   **필수 인자 검증 (`@NonNull`) 및 타입 변환 (`TypeConverter`, `@Format`)**: 표준 JSpecify의 `@NonNull`(`org.jspecify.annotations.NonNull`) 어노테이션을 매개변수에 선언하여 필수 파라미터 누락 시 유효성 검증을 안전하게 수행합니다. 또한 문자열 기반의 요청 파라미터는 내장 또는 커스텀 `TypeConverter`를 통해 원하는 Java 타입으로 자동 변환되며, 날짜·숫자 등 서식 지정이 필요한 경우 `@Format` 어노테이션으로 포맷 패턴을 선언할 수 있습니다.
        *   **멀티파트 파일 업로드 (`@Multipart`)**: 파일 업로드를 처리해야 하는 액션 메서드나 Activity 클래스에는 `@Multipart` 어노테이션을 선언하여 멀티파트 폼 데이터를 자동으로 파싱하고 `FileParameter` 등을 통해 업로드된 파일에 손쉽게 접근할 수 있습니다.

    *   **비동기 요청 처리**: 시간이 오래 걸리는 작업을 처리해야 할 경우, `async = true` 속성을 사용하여 Translet을 비동기적으로 실행할 수 있습니다. 이는 요청 스레드를 차단하지 않고 백그라운드에서 작업을 수행하여 애플리케이션의 응답성을 유지하는 데 도움을 줍니다.

        ```java
        @Component
        public class ReportActivity {

            private final ReportService reportService;

            @Autowired
            public ReportActivity(ReportService reportService) {
                this.reportService = reportService;
            }

            @RequestToPost(translet = "/reports/generate", async = true, timeout = 30000L)
            @Action("generationResult")
            @Transform(format = FormatType.TEXT)
            public String generateReport(Translet translet) {
                Parameters parameters = translet.getRequestAdapter().getBodyAsParameters();
                reportService.generate(parameters);
                return "Report generation has started in the background.";
            }

        }
        ```

    *   **어노테이션 상세**: `@Request` 어노테이션은 요청 경로, 요청 메소드 등 상세한 규칙을 정의할 때 사용합니다. 편의를 위해 `GET`, `POST` 등 각 요청 메소드에 해당하는 `@RequestToGet`, `@RequestToPost`, `@RequestToPut`, `@RequestToDelete`, `@RequestToPatch` 같은 전용 어노테이션도 제공됩니다. 이 어노테이션들은 `value` 또는 `translet` (경로), `async`, `timeout` 속성을 공통으로 가집니다.

3.  **동적 Translet 생성 (Scanning)**:
    수백 개의 뷰 템플릿(JSP, Thymeleaf 등)이나 정적 리소스 파일마다 일일이 `<translet>` 규칙을 반복 작성하는 대신, `scan` 속성을 사용하여 지정된 디렉토리 하위의 파일들을 탐색하고 경로 규칙에 따라 Translet을 자동으로 일괄 등록할 수 있습니다.
    ```xml
    <translet name="*" scan="/WEB-INF/jsp/**/*.jsp">
        <dispatch name="/"/>
    </translet>
    ```
    위 규칙은 `/WEB-INF/jsp/user/list.jsp` 파일이 발견되면 `user/list`라는 이름의 Translet을 자동으로 생성하여 뷰로 연결합니다.

#### 3.1.3. 요청 경로 매핑 및 검색 우선순위

Translet 규칙이 XML이나 Java 어노테이션으로 등록되면, 클라이언트의 요청(URL 경로 및 HTTP 메소드)이 들어왔을 때 가장 적합한 Translet을 찾아 실행해야 합니다. Aspectran은 Ant-style을 정밀하게 확장한 독자적인 **와일드카드 패턴 매칭 엔진**과 **가중치 기반 우선순위 시스템**을 통해 요청을 정확하게 라우팅합니다.

##### 1. 와일드카드 및 경로 변수 토큰
*   `*`: 세그먼트(경로 구분자 `/`) 내에서 0개 이상의 문자와 매칭됩니다. (구분자를 넘지 못함)
*   `**`: 여러 세그먼트를 가로질러 0개 이상의 문자와 매칭됩니다. (구분자를 포함하여 매칭)
*   `?`: 세그먼트 내에서 0개 또는 1개의 문자와 매칭됩니다.
*   `+`: 세그먼트 내에서 **정확히 1개**의 문자와 매칭됩니다. (빈 문자열 불허)
*   `${variableName}`: 해당 위치의 경로 세그먼트를 추출하여 **요청 파라미터(`ParameterMap`)**에 등록합니다. 메서드 인자 바인딩이나 `translet.getParameter()`로 조회할 수 있습니다.
*   `@{variableName}`: 해당 위치의 경로 세그먼트를 추출하여 **요청 속성(`AttributeMap`)**에 등록합니다. 뷰 템플릿 모델 전달이나 `translet.getAttribute()`로 조회할 수 있습니다.

##### 2. 유연한 구조 매칭
*   **선행 `**/` 생략 가능**: `**/user`는 `/user`뿐만 아니라 최상위의 `user`와도 매칭됩니다.
*   **후행 `/**` 생략 가능**: `/api/**`는 `/api/`의 하위 경로뿐만 아니라 `/api` 자체와도 매칭됩니다.
*   **중간 `/**/` 생략 가능**: `a/**/b`는 `a/x/b`뿐만 아니라 `a/b`와도 매칭됩니다.

##### 3. Translet 검색 우선순위 (Resolution Priority)
`Activity`가 요청을 수신했을 때 `TransletRuleRegistry`에서 처리할 Translet을 결정하는 우선순위는 다음과 같습니다:
1.  **완전 일치 (Exact Match) 최우선**: 와일드카드나 경로 변수가 없는 정확한 경로 규칙이 가장 먼저 선택됩니다.
2.  **더 구체적인 패턴 우선**: 가중치 시스템에 의해 덜 추상적이고 구체적인 패턴이 우선권을 갖습니다. (예: `/users/${id}/profile`은 `/users/${id}/*`보다 우선함)
3.  **HTTP 메소드 미지정 Translet으로의 대체 (Fallback)**: `POST`, `PUT` 등 특정 메소드가 명시되지 않은 Translet 규칙이 있다면, 일치하는 전용 메소드 규칙이 없을 때 기본 규칙으로 폴백 처리됩니다.
4.  **나중에 정의된 규칙이 우선 (오버라이드)**: 동일한 이름과 메소드로 정의된 규칙이 여러 개일 경우, 나중에 등록된 규칙이 기존 규칙을 덮어씁니다.

#### 3.1.4. Translet 내부 구성 요소와 Action 파이프라인

Translet은 단순한 요청 매핑 객체가 아니라, 요청 수신부터 응답 반환까지의 여러 작업을 순차적이고 조건적으로 실행할 수 있는 **워크플로우 파이프라인 설계도**입니다.

##### 1. 4대 표준 Action 유형
Translet 내부에서 실행되는 작업 단위인 Action은 크게 네 가지 표준 유형으로 나뉩니다:

*   **Invoke Action (`<action>`, `<invoke>`) 및 Method Action**:
    IoC 컨테이너에 등록된 Bean의 특정 비즈니스 메서드를 호출하거나, Activity 클래스 내의 액션 메서드를 실행합니다. XML 설정에서는 `<action>` 또는 `<invoke>` 태그를 통해 `InvokeAction`으로 정의되며, Java 어노테이션 기반에서는 Activity 클래스 내의 액션 메서드가 `@RequestTo*`와 결합하여 내부적으로 `MethodAction`으로 등록됩니다. 액션 메서드에는 `@Action("actionId")`를 통해 고유한 Action ID를 부여할 수 있으며, Action의 실행 결과는 Action ID를 키로 삼아 `ProcessResult`에 저장되어 후속 처리나 뷰 템플릿 모델로 자연스럽게 연결됩니다.
    ```xml
    <action id="order" bean="orderService" method="createOrder"/>
    ```

*   **Echo Action (`<echo>`)**:
    요청 파라미터나 특정 속성을 응답 모델에 포함하거나 화면에 전달하기 위해 에코(Echo)합니다.
    ```xml
    <echo id="echoInfo">
        <item name="orderId"/>
        <item name="customerName"/>
    </echo>
    ```

*   **Header Action (`<headers>`)**:
    클라이언트에 전송될 HTTP 응답 헤더(캐시 제어, 커스텀 보안 헤더 등)를 선언적으로 일괄 설정합니다.
    ```xml
    <headers>
        <item name="Cache-Control">no-cache, no-store, must-revalidate</item>
        <item name="Pragma">no-cache</item>
    </headers>
    ```

*   **Include Action (`<include>`)**:
    다른 Translet을 서브루틴처럼 호출하여 실행하고, 그 결과를 현재 Translet의 처리 파이프라인 내에 포함합니다. 공통 위젯이나 반복되는 데이터 조회를 모듈화하여 재사용할 때 매우 유용합니다.
    ```xml
    <include id="userProfile" translet="/user/profile-widget"/>
    ```

##### 2. 콘텐츠 블록 (`<contents>`) 및 실행 결과 관리 (`ProcessResult` 및 `ActivityData`)
하나의 Translet 내에 여러 Action이 정의될 경우, 각 Action의 실행 결과는 Action ID를 키로 하여 **`ProcessResult`** 컨테이너에 체계적으로 저장됩니다.
Aspectran은 **`ActivityData`**를 통해 이러한 Action 실행 결과, 요청 파라미터, 속성을 단일 모델 퍼사드로 통합 제공하므로, 뷰 템플릿(Thymeleaf, FreeMarker, JSP 등)이나 자바 코드에서는 복잡한 내부 저장 구조를 신경 쓸 필요 없이 Action ID를 통해 데이터에 자연스럽게 접근할 수 있습니다:
*   **뷰 템플릿 연동**: `Dispatch` 응답을 통해 화면을 렌더링할 때 Action ID를 이름으로 바로 참조하여 화면에 출력할 수 있습니다.
*   **자바 코드 및 AsEL 조회**: 자바 코드 내에서 `translet.getProcessResult("actionId")` 또는 `translet.getActivityData().get("actionId")`로 손쉽게 조회할 수 있습니다.
*   **전체 결과 트리 제어**: 복잡한 다단계 액션 파이프라인에서는 `translet.getProcessResult()`를 통해 콘텐츠 블록(`ContentResult`) 단위로 구조화된 전체 실행 결과를 직접 순회하고 제어할 수 있습니다.

##### 3. 조건부 분기 실행 제어 (`<choose>`, `<when>`, `<otherwise>`)
Aspectran은 자바 코드로 복잡한 `if-else` 분기를 작성하지 않고도, 선언적 규칙 레벨에서 요청 파라미터, 헤더, 프로퍼티 조건에 따라 특정 Action이나 Response를 선택적으로 실행할 수 있는 조건부 제어 태그를 제공합니다.

```xml
<translet name="/dashboard">
    <choose>
        <when test="${role == 'admin'}">
            <action id="dashboardData" bean="adminService" method="getAdminDashboard"/>
            <dispatch name="dashboard/admin"/>
        </when>
        <otherwise>
            <action id="dashboardData" bean="userService" method="getUserDashboard"/>
            <dispatch name="dashboard/user"/>
        </otherwise>
    </choose>
</translet>
```

#### 3.1.5. Translet 선언적 예외 처리 (`<exception>` / `<thrown>`)

Translet 실행 중 비즈니스 로직(Action)이나 뷰 렌더링 단계에서 특정 예외가 발생할 경우, 이를 선언적으로 가로채어 에러 전용 뷰로 디스패치하거나 변환 응답(JSON/XML)으로 처리할 수 있습니다.

```xml
<translet name="/order/checkout">
    <action bean="orderService" method="checkout"/>
    <dispatch name="order/complete"/>
    <exception>
        <thrown type="com.example.OutOfStockException">
            <transform format="json">
                <template>{"status": "fail", "message": "상품 재고가 부족합니다."}</template>
            </transform>
        </thrown>
        <thrown type="java.lang.Exception">
            <dispatch name="error/general"/>
        </thrown>
    </exception>
</translet>
```
`thrown` 태그에 대상 예외 클래스 타입을 지정하면 하위 타입까지 포괄하여 매칭되며, 가장 구체적인 예외 타입에 일치하는 처리가 우선적으로 실행됩니다.

#### 3.1.6. Translet의 생명주기 및 Activity와의 관계

`Activity`는 요청이 들어오면 **`TransletRuleRegistry`**에서 가장 적합한 Translet 규칙(설계도)을 찾아 인스턴스를 생성하고, 그 규칙에 따라 요청을 처리합니다. 즉, Translet은 '설계도'이고 `Activity`는 그 설계도를 보고 일하는 '실행 엔진'과 같습니다. `TransletRuleRegistry`는 빠르고 효율적인 조회를 위해 고도로 최적화된 자료구조이며, 요청 이름, 요청 메소드, 와일드카드 및 경로 변수 패턴을 사용하여 Translet을 찾아냅니다.

`Activity`는 Translet에 정의된 규칙에 따라 요청 정보를 파싱하고, 비즈니스 로직을 담고 있는 Action들을 순차적으로 실행합니다. `@RequestToGet`과 같은 어노테이션이 붙는 메소드를 Action 메소드라고 부르며, 기본적으로 Bean의 메소드를 호출하는 Invoke Action 외에 Echo Action, Header Action, Include Action 등 다양한 유형의 Action이 있습니다.

이 과정에서 생성된 `Translet` 인스턴스는 `Activity`와 사용자 코드(주로 Action 메소드) 사이의 **'소통을 위한 매개체'** 역할을 합니다. Action 메소드의 인자로 `Translet` 타입이 선언되어 있으면, `Activity`는 메소드 호출 시 `Translet` 인스턴스를 자동으로 주입해 줍니다. 개발자는 이 `Translet` 인스턴스를 통해 `Activity`가 생성한 데이터에 접근(`getActivityData()` 메소드)하거나, 데이터를 추가적으로 가공하고 응답 로직을 임의로 제어하는 등 프레임워크와 상호작용할 수 있습니다.

이처럼 Translet은 복잡한 내부 실행 로직(`Activity`)을 감추고 사용자에게는 명확하고 단순한 '설계도'와 '인터페이스'만을 보여주는, 잘 설계된 **퍼사드(Facade)**입니다.

자세한 내용은 [Aspectran의 대표 얼굴: Translet 이해하기](/ko/docs/guides/aspectran-translet/) 및 [Aspectran Translet 실용 가이드](/ko/docs/guides/practical-guide-to-translets/) 문서를 참고하세요.

### 3.2. Bean (빈)

Bean은 Aspectran의 IoC(Inversion of Control) 컨테이너에 의해 관리되는 자바 객체입니다. 애플리케이션의 서비스, 데이터 접근 객체(DAO), 유틸리티 등 모든 구성 요소는 Bean으로 등록되어 프레임워크에 의해 생명주기가 관리되고, 필요한 곳에 의존성 주입(DI)을 통해 제공됩니다.

#### 3.2.1. IoC와 DI의 이해

*   **IoC (제어의 역전)**: 객체의 생성, 구성, 생명주기 관리를 개발자가 직접 하는 대신, Aspectran 컨테이너가 이 역할을 전담합니다. 개발자는 객체를 정의하기만 하면, 프레임워크가 적절한 시점에 객체를 인스턴스화하고 필요한 의존성을 연결해 줍니다. 이를 통해 개발자는 비즈니스 로직에만 집중할 수 있습니다.
*   **DI (의존성 주입)**: IoC를 구현하는 핵심 메커니즘입니다. 객체가 자신이 필요로 하는 다른 객체(의존성)를 직접 생성하거나 찾지 않고, 외부(IoC 컨테이너)로부터 주입받는 방식입니다. 이는 컴포넌트 간의 결합도를 낮추어 코드의 재사용성, 테스트 용이성, 유지보수성을 크게 향상시킵니다.

#### 3.2.2. 빈 정의 방법

Aspectran에서 Bean을 정의하는 가장 일반적인 방법은 어노테이션을 사용하는 것입니다.

*   **`@Component`를 사용한 자동 탐지**: 클래스에 `@Component` 어노테이션을 추가하는 것이 가장 쉽고 권장되는 방법입니다. Aspectran의 클래스패스 스캐너가 애플리케이션 시작 시 이를 자동으로 탐지하여 Bean으로 등록합니다.

    ```java
    package com.example.myapp.service;

    import com.aspectran.core.component.bean.annotation.Component;

    @Component
    public class MyService {
        public String getMessage() {
            return "Hello from MyService!";
        }
    }
    ```

*   **`@Bean`을 사용한 명시적 정의**: `@Bean` 어노테이션은 Bean에 특정 ID를 부여하거나, 복잡한 초기화 로직이 필요한 경우, 또는 서드파티 라이브러리 객체를 Bean으로 등록할 때 유용합니다. `@Component` 클래스 내부에 객체를 반환하는 메소드에 `@Bean`을 붙여 사용할 수 있습니다.

    ```java
    @Component
    public class AppConfig {
        @Bean("myCustomClient") // Bean의 ID를 myCustomClient로 지정
        public SomeLibraryClient someLibraryClient() {
            // 복잡한 초기화 로직 또는 외부 라이브러리 객체 생성
            return new SomeLibraryClient("api.example.com", "your-api-key");
        }
    }
    ```

#### 3.2.3. 의존성 주입 (`@Autowired`)

`@Autowired` 어노테이션을 사용하여 Aspectran 컨테이너가 관리하는 다른 Bean을 현재 Bean에 자동으로 주입받을 수 있습니다.

*   **생성자 주입 (권장)**: 의존성을 `final`로 선언하여 불변(immutable)하게 만들고, 객체가 생성될 때 모든 필수 의존성이 주입되었음을 보장합니다. 이는 코드의 안정성과 테스트 용이성을 높이는 가장 좋은 방법입니다.

    ```java
    @Component
    public class MyActivity {
        private final MyService myService;

        @Autowired
        public MyActivity(MyService myService) {
            this.myService = myService;
        }
    }
    ```

*   **필드 및 수정자(Setter) 주입**: 선택적 의존성을 주입할 때 유용하지만, 생성자 주입을 우선적으로 고려해야 합니다. 필드 주입은 `public` 필드에만 가능하며, 일반적으로 권장되지 않습니다.

*   **`@Qualifier`로 모호성 해결**: 동일한 타입의 Bean이 여러 개 있을 때, `@Qualifier("beanId")`를 사용하여 주입할 특정 Bean의 ID를 지정할 수 있습니다.

    ```java
    public interface NotificationService { /* ... */ }

    @Component
    @Bean("email")
    public class EmailNotificationService implements NotificationService { /* ... */ }

    @Component
    @Bean("sms")
    public class SmsNotificationService implements NotificationService { /* ... */ }

    @Component
    public class OrderService {
        private final NotificationService notificationService;

        @Autowired
        public OrderService(@Qualifier("email") NotificationService notificationService) {
            this.notificationService = notificationService;
        }
    }
    ```

*   **`@Value`로 설정값 주입**: `@Value` 어노테이션을 사용하여 AsEL 표현식의 평가 결과(주로 외부 설정값)를 Bean의 필드나 생성자 파라미터에 주입할 수 있습니다.

    ```java
    @Component
    public class AppInfo {
        private final String appVersion;

        @Autowired
        public AppInfo(@Value("%{app.version:1.0.0}") String appVersion) {
            this.appVersion = appVersion;
        }
    }
    ```

*   **컬렉션 주입 (`List<T>`, `Map<String, T>`)**: 동일한 인터페이스를 구현하는 모든 Bean을 `List`나 `Map`으로 한 번에 주입받을 수 있습니다. 이는 전략 패턴(Strategy Pattern) 등을 구현할 때 매우 유용합니다.

    ```java
    @Component
    public class NotificationManager {
        private final List<NotificationService> services;

        @Autowired
        public NotificationManager(List<NotificationService> services) {
            this.services = services;
        }

        public void sendToAll(String message) {
            for (NotificationService service : services) {
                service.send(message);
            }
        }
    }
    ```

*   **선택적 의존성 주입 (`Optional<T>`)**: 특정 프로파일에서만 활성화되는 등, 존재하지 않을 수도 있는 Bean을 주입받아야 할 때 `java.util.Optional<T>`을 사용할 수 있습니다.

    ```java
    @Component
    public class MainService {
        private final Optional<OptionalService> optionalService;

        @Autowired
        public MainService(Optional<OptionalService> optionalService) {
            this.optionalService = optionalService;
        }

        public void doSomething() {
            optionalService.ifPresent(service -> service.performAction());
        }
    }
    ```

#### 3.2.4. 빈 스코프 (Bean Scopes)

Bean 스코프는 Bean 인스턴스의 생명주기와 가시성을 제어합니다. `@Scope` 어노테이션으로 설정할 수 있습니다.

| 스코프 (Scope) | 설명 | 생명주기 | 주요 사용 사례 |
| :--- | :--- | :--- | :--- |
| **`singleton`** | 컨테이너 내 단일 인스턴스 | 애플리케이션 전체 | 상태 없는 서비스, DAO |
| **`prototype`** | 요청 시마다 새 인스턴스 | GC에 의해 관리 | 상태 있는 객체, Builder |
| **`request`** | 요청마다 새 인스턴스 | 단일 `Activity` 실행 | 요청별 독립적인 데이터 처리 및 상태 공유 |
| **`session`** | 세션마다 새 인스턴스 | 단일 세션 | 사용자/클라이언트별 세션 상태 및 데이터 관리 |

*   **`singleton` (기본값)**: IoC 컨테이너 내에서 단 하나의 인스턴스만 생성되어 애플리케이션 전체에서 공유됩니다. 대부분의 서비스 Bean에 적합합니다.
*   **`prototype`**: Bean을 주입받거나 요청할 때마다 매번 새로운 인스턴스가 생성됩니다. 컨테이너는 생성 이후의 생명주기를 관리하지 않으므로, `prototype` Bean이 리소스를 점유한다면 개발자가 직접 해제해야 합니다.
*   **`request`**: 하나의 요청(단일 `Activity`)이 실행될 때마다 새로운 인스턴스가 생성되고, 해당 요청 처리가 완료되어 `Activity`가 종료되면 소멸됩니다. 웹 환경의 HTTP 요청뿐만 아니라 콘솔/쉘 명령어 실행, 스케줄러 작업, 데몬 이벤트 등 다양한 실행 환경에서 단일 요청 처리 주기 동안 독립적인 상태를 유지하거나 데이터를 공유하는 데 유용합니다.
*   **`session`**: 사용자 또는 클라이언트의 세션(Session)마다 인스턴스가 생성되고, 해당 세션이 종료되거나 만료될 때 소멸됩니다. 웹 환경의 브라우저 세션뿐 아니라 세션을 지원하는 대화형 쉘 환경 등에서 여러 요청(`Activity`)에 걸쳐 사용자/클라이언트별 상태나 인증 데이터 등을 일관되게 관리하는 데 사용됩니다.

#### 3.2.5. 빈 생명주기 콜백

Aspectran은 Bean의 생성 및 소멸 시점에 특정 로직을 실행할 수 있도록 생명주기 콜백을 제공합니다. 주로 `@Initialize`와 `@Destroy` 어노테이션을 사용합니다.

*   **`@Initialize`**: 모든 의존성이 주입된 후, Bean이 초기화될 때 실행됩니다. 초기화 작업(예: 데이터베이스 연결 설정)에 사용됩니다.
*   **`@Destroy`**: Bean이 소멸되기 직전, 정리 작업(예: 리소스 해제)을 위해 실행됩니다.

    ```java
    @Component
    public class LifecycleBean {
        @Initialize
        public void setup() {
            System.out.println("LifecycleBean 초기화됨");
        }

        @Destroy
        public void cleanup() {
            System.out.println("LifecycleBean 소멸됨");
        }
    }
    ```

*   **인터페이스 기반 콜백**: `InitializableBean` 및 `DisposableBean` 인터페이스를 구현하여 동일한 목적을 달성할 수도 있습니다.

    ```java
    @Component
    public class InterfaceBasedLifecycleBean implements InitializableBean, DisposableBean {
        @Override
        public void initialize() throws Exception {
            System.out.println("InterfaceBasedLifecycleBean 초기화됨");
        }

        @Override
        public void destroy() throws Exception {
            System.out.println("InterfaceBasedLifecycleBean 소멸됨");
        }
    }
    ```

#### 3.2.6. 고급 기능

*   **`FactoryBean`으로 복잡한 빈 생성하기**: 생성 로직이 매우 복잡하거나 캡슐화가 필요할 때 `FactoryBean` 인터페이스를 구현합니다. `getObject()` 메소드가 반환하는 객체가 실제 Bean으로 등록됩니다.

    ```java
    @Component
    @Bean("myProduct")
    public class MyProductFactory implements FactoryBean<MyProduct> {
        @Override
        public MyProduct getObject() throws Exception {
            // 복잡한 생성 및 설정 로직
            return new MyProduct();
        }
        @Override
        public Class<?> getObjectType() {
            return MyProduct.class;
        }
    }
    ```

*   **`Aware` 인터페이스로 프레임워크에 접근하기**: `ActivityContextAware`와 같은 `Aware` 인터페이스를 구현하면, Bean이 Aspectran의 내부 객체(예: `ActivityContext`, `BeanRegistry`)에 접근할 수 있습니다. 이는 프레임워크의 특정 부분과 상호작용해야 할 때 유용합니다.

    ```java
    @Component
    public class MyAwareBean implements ActivityContextAware {
        private ActivityContext context;

        @Override
        public void setActivityContext(ActivityContext context) {
            this.context = context;
        }

        public void doSomethingWithContext() {
            if (context != null) {
                System.out.println("ActivityContext에 접근: " + context.getName());
            }
        }
    }
    ```

*   **이벤트 발행 및 구독 (Event Handling)**: Aspectran은 애플리케이션 내의 컴포넌트(Bean) 간의 느슨한 결합을 위해 발행-구독(Publish-Subscribe) 방식의 이벤트 처리 메커니즘을 제공합니다. 이를 통해 특정 로직의 수행 결과를 다른 여러 컴포넌트에 전파해야 할 때, 직접 의존 관계를 맺지 않고 이벤트를 통해 간단하게 구현할 수 있습니다.

    *   **이벤트 리스너 만들기 (`@EventListener`)**: 이벤트를 수신하여 처리하는 리스너는 `@EventListener` 어노테이션을 사용하여 간단하게 만들 수 있습니다. 메소드는 반드시 하나의 파라미터를 가져야 하며, 이 파라미터의 타입이 구독할 이벤트의 타입이 됩니다.

        ```java
        // 1. 이벤트 정의 (POJO)
        public class OrderCompletedEvent {
            private final String orderId;
            public OrderCompletedEvent(String orderId) { this.orderId = orderId; }
            public String getOrderId() { return orderId; }
        }

        // 2. 이벤트 리스너 빈 정의
        @Component
        public class OrderEventListener {
            @EventListener
            public void handleOrderCompleted(OrderCompletedEvent event) {
                System.out.println("주문 완료 이벤트 수신: " + event.getOrderId());
            }
        }
        ```

    *   **이벤트 발행하기 (`EventPublisher`)**: `EventPublisher` 인터페이스를 통해 이벤트를 발행합니다. 이 타입의 Bean을 주입받아 `publish()` 메소드를 호출하기만 하면 됩니다.

        ```java
        @Component
        public class OrderService {
            private final EventPublisher eventPublisher;

            @Autowired
            public OrderService(EventPublisher eventPublisher) {
                this.eventPublisher = eventPublisher;
            }

            public void completeOrder(String orderId) {
                System.out.println("주문 처리 완료: " + orderId);
                eventPublisher.publish(new OrderCompletedEvent(orderId)); // 이벤트 발행
            }
        }
        ```

*   **비동기 메소드 실행 (`@Async`)**: `@Async` 어노테이션을 사용하면, 시간이 오래 걸리는 작업을 별도의 스레드에서 비동기적으로 실행하여 현재 요청 처리 스레드를 차단하지 않고 즉시 반환할 수 있습니다. 이 기능은 Aspectran의 Bean 프록시를 통해 구현되며, 반환 타입은 `void` 또는 `java.util.concurrent.Future` 계열을 사용할 수 있습니다.
    *   **컨텍스트 전파 (`ProxyActivity`)**: 기존 `Activity`가 실행 중인 스레드에서 `@Async` 메서드가 호출되면, `ProxyActivity`가 기존 `Activity`를 래핑(Wrapping)하여 `ActivityData`를 공유할 수 있게 합니다. 반면 `@Async` 메서드 내부에서 `CompletableFuture.supplyAsync()`처럼 별도 스레드 풀을 새로 생성하면 `Activity` 컨텍스트가 전파되지 않으므로 주의해야 합니다.
    *   **커스텀 Executor 지정**: 기본 Executor 대신 별도의 스레드 풀 정책을 사용하려면 `AsyncTaskExecutor` 타입의 Bean을 등록하고 `@Async("myCustomExecutor")`와 같이 Bean ID를 지정할 수 있습니다.

    ```java
    @Component
    public class MyAsyncTaskService {
        @Async
        public void doSomethingAsync() {
            System.out.println("비동기 작업 실행 중...");
            // 오래 걸리는 작업
        }

        @Async
        public Future<String> doSomethingAndReturnAsync() {
            return CompletableFuture.completedFuture("비동기 작업 완료!");
        }
    }
    ```

### 3.3. AOP (관점 지향 프로그래밍)

**AOP(Aspect-Oriented Programming, 관점 지향 프로그래밍)**는 로깅, 보안, 트랜잭션 관리, 예외 처리, 응답 헤더 주입 등 애플리케이션 전반에 걸쳐 반복적으로 나타나는 **횡단 관심사(Cross-cutting Concerns)**를 핵심 비즈니스 로직과 분리하여 모듈화하는 핵심 프로그래밍 패러다임입니다.

**Aspectran**은 프레임워크의 요청 처리 핵심 단위인 **`Activity`의 생명주기(Translet Lifecycle)**와 **`Bean` 메서드 인터셉션**이라는 두 개의 명확한 축을 기반으로 고도로 최적화된 **실용적 AOP 아키텍처**를 제공합니다.

#### 3.3.1. AOP의 필요성

애플리케이션을 개발하다 보면 여러 모듈에서 공통적으로 필요한 부가 기능들이 존재합니다. 예를 들어 서비스 메서드 진입 시의 매개변수 유효성 검증이나 보안 인증, 데이터베이스 작업의 트랜잭션 커밋과 롤백, 웹 응답 보안 헤더 설정 등이 대표적입니다.

이러한 공통 기능들을 비즈니스 로직 코드 내에 직접 작성하면 다음과 같은 문제들이 발생합니다:
*   **코드 중복 및 복잡도 증가**: 동일하거나 유사한 부가 기능 코드가 수많은 클래스와 메서드에 중복되어 전체적인 가독성을 떨어뜨립니다.
*   **유지보수성 저하**: 공통 정책이 변경될 경우 관련된 모든 비즈니스 코드를 일일이 찾아 수정해야 하며, 누락으로 인한 잠재적 오류 위험이 큽니다.
*   **핵심 비즈니스 관심사 흐림**: 순수한 비즈니스 로직과 부가 인프라 코드가 뒤섞여 코드의 본래 목적과 흐름을 파악하기 어려워집니다.

AOP는 이러한 횡단 관심사들을 독립된 모듈인 **Aspect(애스펙트)**로 캡슐화하고 원하는 지점에 선언적으로 적용함으로써, 비즈니스 로직의 순수성을 유지하고 시스템 전체의 결합도를 획기적으로 낮출 수 있도록 돕습니다.

#### 3.3.2. Aspectran AOP의 2대 아키텍처 축

Aspectran AOP는 적용 목적과 대상에 따라 두 가지 차원의 실행 모델을 제공합니다:

| 아키텍처 축 | 대상 (Target) | 동작 원리 | 주요 적용 사례 |
| :--- | :--- | :--- | :--- |
| **Activity 생명주기 AOP**<br/>*(Translet Lifecycle)* | `Activity` (Translet 요청 처리 전체 흐름) | 프록시가 전혀 개입하지 않으며, `CoreActivity` 엔진이 생명주기 단계에 따라 Aspect를 직접 순차 실행 (Non-Proxy Core Interception) | 웹 보안 응답 헤더 주입, 전역 인코딩/뷰 디스패처 설정 주입, 요청 전/후 처리, 인증/인가, 글로벌 예외 처리 |
| **Bean 프록시 AOP**<br/>*(Method Interception)* | Bean의 메서드 실행 (`target="method"`) | 런타임 동적 프록시(`AbstractBeanProxy`, Javassist/JDK)가 `@Advisable` 어노테이션이 선언된 메서드 호출을 가로채 Advice 실행 | 선언적 데이터베이스 트랜잭션, 비즈니스 메서드 실행 시간 측정, 메서드 파라미터 감사(Audit) 로깅 |

##### 1) Activity 생명주기 AOP (Non-Proxy Core Interception)
*   클라이언트의 모든 요청(Web, Shell, Daemon)은 하나의 `Activity` 인스턴스에 의해 실행됩니다.
*   `Activity` 엔진은 요청의 시작부터 종료까지 정해진 생명주기 단계를 거치며, 해당 요청에 매칭되는 Aspect들을 프록시 객체 생성이나 리플렉션 오버헤드 없이 **프레임워크 코어 엔진 레벨에서 직접 순차적으로 실행**합니다.
*   **오버헤드 제로**: 프록시 생성이 개입하지 않으므로 성능 저하가 전혀 발생하지 않으며, 보안 응답 헤더(`<headers>`), 기본 문자 인코딩 및 뷰 디스패처(`<settings>`), 글로벌 예외 매핑(`<exception>`) 등 웹 요청 전반에 걸친 환경을 선언적으로 통제할 수 있습니다.

##### 2) Bean 프록시 AOP (Selective Dynamic Proxying)
*   서비스 계층의 개별 비즈니스 메서드 단위로 AOP를 적용할 때는 런타임 동적 프록시 메커니즘을 사용합니다.
*   Aspectran은 Javassist(`JavassistBeanProxy`) 또는 표준 JDK Dynamic Proxy(`JdkBeanProxy`)를 기반으로 프록시 객체를 생성합니다.
*   **`@Advisable` 기반 선택적 프록싱 (핵심 성능 최적화)**: Aspectran의 AOP 프록시는 모든 메서드 호출을 무차별적으로 가로채지 않습니다. 오직 **`@Advisable` 또는 `@Async` 어노테이션이 선언된 메서드에 대해서만 Pointcut 검사 및 Advice 체인을 가동**합니다. 어노테이션이 선언되지 않은 일반 메서드는 프록시 체인을 거치지 않고 원본 객체의 메서드가 즉시 직접 호출되므로, 불필요한 프록시 오버헤드를 원천적으로 제거합니다.

#### 3.3.3. Aspectran AOP의 핵심 구성 요소

##### 1. Join Point (조인 포인트)
Advice가 적용될 수 있는 애플리케이션 실행 흐름 상의 특정 지점입니다:
*   **Activity 실행 (`target="activity"`, 기본값)**: Translet의 요청 처리 생명주기 전체(Before, Translet Action, After, Thrown, Finally)가 대상이 됩니다.
*   **Bean 메서드 실행 (`target="method"`)**: `@Advisable`이 선언된 특정 Bean 메서드의 실행 전/후 및 예외 발생 시점이 대상이 됩니다.

##### 2. Pointcut (포인트컷)
Advice를 어디에 적용할지 정밀하게 지정하는 대상 필터링 규칙입니다. 설정 파일의 `<aspect>` 규칙 내 `<joinpoint>` 요소 또는 `@Joinpoint(pointcut = ...)` 어노테이션을 통해 선언적으로 정의합니다.

*   **포인트컷 표현식 구조**:
    ```text
    transletPattern[@beanOrClassPattern][^methodNamePattern]
    ```
    구분자(`@`, `^`)를 기준으로 3개의 영역으로 구성되며, 필요한 영역만 선택적으로 조합할 수 있습니다:
    *   **Translet 패턴** (`@` 앞): 대상 Translet의 이름 또는 요청 URI 경로 패턴 (예: `/user/**`, `/api/v1/*`). 생략 시 모든 Translet을 대상으로 합니다.
    *   **Bean ID 패턴** (`@` 뒤, `^` 앞): 대상 Bean의 식별자(ID) 패턴 (예: `@userService`, `@*Service`).
    *   **Class 패턴** (`@class:` 뒤, `^` 앞): 대상 클래스의 완전한 패키지명/클래스명 패턴. 클래스 타입을 타겟팅할 때는 **반드시 `class:` 접두사**를 붙여야 합니다 (예: `@class:com.mycompany.service.*`, `@class:*.UserServiceImpl`).
    *   **Method 패턴** (`^` 뒤): 대상 메서드 이름 패턴 (예: `^get*`, `^save*`, `^execute*`).

*   **다양한 패턴 형식 예시**:
    *   `/order/**`: `/order/` 하위 모든 Translet의 Activity 생명주기를 대상
    *   `@someService^execute*`: 모든 Translet에서 `someService` 빈의 `execute`로 시작하는 메서드를 대상
    *   `/user/list@userService^get*`: `/user/list` Translet 내 `userService` 빈의 `get`으로 시작하는 메서드를 대상
    *   `@class:com.mycompany.service.*Service^process*`: 모든 Service 클래스의 `process`로 시작하는 메서드를 대상
    *   `@^execute*`: 모든 Translet 및 빈에서 `execute`로 시작하는 메서드를 대상

*   **포함(`+:`) 및 제외(`-:`) 규칙과 순차 평가**:
    *   `+:` (Include): 지정한 패턴에 매칭되는 대상을 AOP 적용 대상에 포함합니다.
    *   `-:` (Exclude): 지정한 패턴에 매칭되는 대상을 AOP 적용 대상에서 제외합니다.
    *   선언된 순서(Top-Down)대로 순차 평가되므로, 상위에 넓은 범위를 포함시키고 하위에 특정 예외 대상을 제외하는 방식으로 매우 정교한 타겟팅이 가능합니다.

##### 3. Advice (어드바이스) - 4대 표준 Advice
Join Point에서 실행될 실제 부가 기능 코드입니다.

> 💡 **4대 표준 Advice 기반의 명확한 생명주기 제어**\
> Aspectran은 선언적이고 명확한 **4단계 표준 생명주기(Before / After / Thrown / Finally)**를 기반으로 동작합니다. 이를 통해 복잡한 프록시 체이닝 오버헤드 없이도 트랜잭션 경계 관리, 성능 프로파일링, 보안 검증, 리소스 정리를 직관적이고 견고하게 달성할 수 있습니다.

| Advice 유형 | 어노테이션 | 실행 시점 | 주요 역할 및 특징 |
| :--- | :--- | :--- | :--- |
| **`before`** | `@Before` | Join Point 실행 전 | 전처리 유효성 검증, 보안 인증/인가 확인, 응답 `<headers>` 선언적 주입, 시작 시각 기록 |
| **`after`** | `@After` | Join Point 정상 실행 완료 후 | 결과 데이터 후가공, 성공 감사(Audit) 로깅 (예외 발생 시 실행 건너뜀) |
| **`thrown`** | `@ExceptionThrown` | Join Point 실행 중 예외 발생 시 | 오류 로깅, 데이터베이스 트랜잭션 롤백, 관리자 알림 발송 (**Finally 단계보다 먼저 실행됨**) |
| **`finally`** | `@Finally` | 성공/실패 여부와 무관하게 항상 마지막 | 리소스 해제(`close()`), 세션 및 ThreadLocal 정리, 소요 시간 계산 및 성능 프로파일링 |

##### 4. Aspect (애스펙트) 및 고급 제어 속성
Pointcut과 Advice를 결합하여 독립된 모듈로 정의한 것입니다. XML의 `<aspect>` 태그나 자바의 `@Aspect` 어노테이션으로 정의합니다.

*   **`order` (실행 우선순위)**:
    *   동일한 Join Point에 여러 Aspect가 매칭될 때 실행 순서를 제어합니다. 숫자가 작을수록 높은 우선순위를 가집니다 (기본값: `Integer.MAX_VALUE`).
    *   Aspectran의 `AdviceRuleRegistry`는 일반 Advice뿐만 아니라 예외 처리 규칙(`ExceptionRule`)까지 `order` 오름차순(0, 1, 2...)으로 엄격하게 정렬 관리합니다.
    *   따라서 트랜잭션 관리와 같은 인프라 Aspect를 `order="0"`으로 지정하면, 비즈니스 Aspect보다 항상 먼저 실행 및 등록되어 예외 발생 시 트랜잭션 롤백이 누락 없이 최우선으로 보장됩니다.
*   **`isolated` (예외 격리 모드)**:
    *   `isolated="true"`로 설정하면 해당 Aspect의 Advice 실행 중 예외가 발생하더라도 전체 요청 처리 흐름이 중단되지 않고 오류 로그만 남긴 후 정상 진행됩니다.
    *   비즈니스 로직에 영향을 주지 않아야 하는 통계 수집, 성능 모니터링, 외부 알림 발송 Aspect에 매우 유용합니다.
    *   또한 프레임워크 코어 차원에서도 예외 처리 중 특정 액션 실패 시 2중 `try-catch` 격리를 통해 뒤따르는 트랜잭션 롤백과 자원 정리가 100% 끝까지 완주되도록 보호합니다.
*   **`disabled`**: `true`로 설정 시 런타임에 해당 Aspect를 비활성화합니다.

#### 3.3.4. 생명주기 및 예외 처리 흐름

Aspectran AOP의 4대 표준 Advice는 정상 처리 흐름과 예외 발생 흐름에서 매우 엄격하고 일관된 순서로 동작합니다.

##### a. 정상 처리 흐름 (Normal Execution Flow)
1.  **Before Advice 실행**: 전처리, 유효성 검증, `<settings>` 및 보안 `<headers>` 주입.
2.  **핵심 비즈니스 로직 실행**: Translet Action 또는 대상 Bean 메서드 본문 실행.
3.  **After Advice 실행**: 정상 완료 후 결과 데이터 후가공 및 감사 로깅.
4.  **Finally Advice 실행**: 리소스 정리 및 세션 종료.

##### b. 예외 발생 시 처리 흐름 (Exception Handling Flow)
비즈니스 로직이나 Before 단계에서 예외가 발생하면 시스템의 데이터 무결성과 안전한 복구를 위해 다음과 같은 순서로 제어가 전환됩니다:
1.  **After Advice 건너뜀 (Skip)**: 예외 발생 즉시 After Advice의 실행은 건너뜁니다.
2.  **Thrown Advice 및 예외 룰 실행 (`<thrown>`, `<exception>`)**:
    *   **Finally 단계보다 먼저 실행**됩니다.
    *   데이터베이스 세션이나 리소스가 닫히기 전에 트랜잭션 롤백, 에러 로깅, 관리자 알림을 안전하게 수행합니다.
    *   글로벌 예외 처리(`<exception>`)에 매칭된 경우 클라이언트에 전달할 에러 화면(`<dispatch>`)이나 JSON 에러 응답(`<transform>`)을 예약합니다.
3.  **Finally Advice 실행**:
    *   성공/실패 여부와 무관하게 항상 실행되어 `SqlSession.close()` 등 사용 중인 리소스를 안전하게 닫고 메모리를 정리합니다.
4.  **예외 응답 전송 또는 Rethrow**:
    *   예약된 예외 응답을 클라이언트로 전송하거나, 처리되지 않은 예외를 상위 컨테이너로 안전하게 전파합니다.

> 💡 **완벽한 트랜잭션 무결성의 핵심 원리**\
> 예외 발생 시 Thrown(롤백) 처리가 Finally(자원 해제)보다 항상 먼저 실행되므로, 커넥션이 먼저 닫혀 트랜잭션 롤백에 실패하는 전형적인 자원 누수 및 데이터 불일치 문제를 원천적으로 방지합니다.

#### 3.3.5. 자바 어노테이션 기반 AOP 지원

`com.aspectran.core.component.bean.annotation` 패키지의 어노테이션들을 활용하여 XML 설정 없이도 순수 자바 클래스만으로 완전한 Aspect를 구성할 수 있습니다:

*   `@Component`: Aspect 클래스를 빈으로 자동 등록합니다.
*   `@Aspect(id = "...", order = 0, isolated = true)`: 해당 클래스가 Aspect임을 정의하고 고유 ID, 우선순위, 격리 여부를 지정합니다.
*   `@Joinpoint(pointcut = "...", target = JoinpointTargetType.ACTIVITY)`: 적용 대상과 Pointcut 패턴을 정의합니다.
*   `@Before`: Join Point 실행 전에 호출될 메서드에 선언합니다.
*   `@After`: Join Point 정상 완료 후 호출될 메서드에 선언합니다.
*   `@ExceptionThrown(Exception.class)`: 예외 발생 시 호출될 메서드에 선언하며, 특정 예외 타입을 지정할 수 있습니다.
*   `@Finally`: 성공/실패 여부와 무관하게 항상 마지막에 호출될 메서드에 선언합니다.
*   `@Advisable`: Bean 프록시 AOP의 적용 대상 메서드임을 명시합니다.

**어노테이션 기반 로깅 Aspect 예시:**
```java
package com.aspectran.demo.aspect;

import com.aspectran.core.activity.Translet;
import com.aspectran.core.component.bean.annotation.After;
import com.aspectran.core.component.bean.annotation.Aspect;
import com.aspectran.core.component.bean.annotation.Before;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.annotation.ExceptionThrown;
import com.aspectran.core.component.bean.annotation.Finally;
import com.aspectran.core.component.bean.annotation.Joinpoint;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Component
@Aspect(id = "loggingAspect", order = 1, isolated = true)
@Joinpoint(
    pointcut = {
        "+: /api/**",
        "-: /api/health-check"
    }
)
public class LoggingAspect {

    private static final Logger logger = LoggerFactory.getLogger(LoggingAspect.class);

    @Before
    public void beforeRequest(Translet translet) {
        logger.info("[요청 시작] {} {}", translet.getRequestMethod(), translet.getRequestName());
    }

    @After
    public void afterRequest(Translet translet) {
        logger.info("[요청 성공] {}", translet.getRequestName());
    }

    @ExceptionThrown(Exception.class)
    public void onError(Translet translet) {
        Throwable e = translet.getRaisedException();
        logger.error("[요청 오류] {} - {}", translet.getRequestName(), e.getMessage(), e);
    }

    @Finally
    public void onFinally(Translet translet) {
        // 성공/실패와 상관없이 항상 실행되는 리소스 정리 로직
    }
}
```

#### 3.3.6. 실무 AOP 활용 패턴

##### 패턴 1: 선언적 트랜잭션 관리 (`SqlSessionAdvice` + `@Advisable`)

비즈니스 로직에 데이터베이스 트랜잭션 코드(open, commit, rollback, close)를 직접 작성하지 않고, AOP를 통해 투명하게 분리합니다. `aspectran-with-mybatis`의 `DefaultSqlSessionAgent`(및 부모 클래스 `AbstractSqlSessionAgent`)는 `selectOne`, `insert`, `update`, `delete` 등 SQL 실행 메서드에 `@Advisable`이 선언되어 있어, 별도의 보일러플레이트 없이 Bean 프록시 AOP의 인터셉트 대상이 됩니다. (`aspectran-with-jpa`의 `EntityManagerAdvice` 역시 동일한 아키텍처로 동작합니다.)

**1. 세션 에이전트 및 자바 어노테이션 기반 트랜잭션 Aspect:**
`DefaultSqlSessionAgent`를 상속한 세션 에이전트 Bean과 `SqlSessionAdvice`를 상속한 Aspect 클래스를 정의합니다:

```java
@Component
@Bean(id = "simpleSqlSession", lazyDestroy = true)
public class SimpleSqlSession extends DefaultSqlSessionAgent {
    public SimpleSqlSession() {
        super("simpleTxAspect");
    }
}
```

```java
package com.aspectran.demo.aspect;

import com.aspectran.core.component.bean.annotation.After;
import com.aspectran.core.component.bean.annotation.Aspect;
import com.aspectran.core.component.bean.annotation.Autowired;
import com.aspectran.core.component.bean.annotation.Before;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.annotation.ExceptionThrown;
import com.aspectran.core.component.bean.annotation.Finally;
import com.aspectran.core.component.bean.annotation.Joinpoint;
import com.aspectran.core.component.bean.annotation.Scope;
import com.aspectran.core.context.rule.type.ScopeType;
import com.aspectran.mybatis.SqlSessionAdvice;
import org.apache.ibatis.session.SqlSessionFactory;

@Component
@Scope(ScopeType.PROTOTYPE)
@Aspect(id = "simpleTxAspect", order = 0)
@Joinpoint(pointcut = "+: **@simpleSqlSession")
public class SimpleTxAspect extends SqlSessionAdvice {

    @Autowired
    public SimpleTxAspect(SqlSessionFactory sqlSessionFactory) {
        super(sqlSessionFactory);
    }

    @Before
    public void open() {
        // 즉시 오픈(Eager Opening): 비즈니스 로직 실행 전 연결을 즉시 맺음
        // 지연 오픈(Lazy Opening)을 원하면 super.open() 호출을 생략하고 빈 메서드로 둠
        super.open();
    }

    @After
    public void commit() {
        super.commit();
    }

    @ExceptionThrown
    public void rollback() {
        super.rollback();
    }

    @Finally
    public void close() {
        super.close();
    }
}
```

**2. XML 기반 선언적 트랜잭션 구성:**
어드바이스 빈과 애스펙트 규칙을 XML로 명확히 분리하여 정의합니다:

```xml
<!-- 1. MyBatis SqlSession 생명주기를 관리하는 어드바이스 빈 (요청별 독립 인스턴스를 위해 prototype 설정) -->
<bean id="sqlSessionTxAdvice" class="com.aspectran.mybatis.SqlSessionAdvice" scope="prototype">
    <argument>#{sqlSessionFactory}</argument>
</bean>

<!-- 2. 선언적 트랜잭션 Aspect (order="0"으로 최우선 순위 부여) -->
<aspect id="simpleTxAspect" order="0">
    <joinpoint>
        pointcut: {
            +: **@simpleSqlSession
        }
    </joinpoint>
    <advice bean="sqlSessionTxAdvice">
        <before>
            <invoke method="open"/>
        </before>
        <after>
            <invoke method="commit"/>
        </after>
        <finally>
            <thrown>
                <!-- 예외 발생 시 close 전에 롤백이 먼저 실행됨 -->
                <invoke method="rollback"/>
            </thrown>
            <!-- 정상 완료 및 예외 시 항상 최종적으로 세션을 닫음 -->
            <invoke method="close"/>
        </finally>
    </advice>
</aspect>
```

**3. 비즈니스 서비스 계층:**
```java
@Component
public class OrderService {

    private final SimpleSqlSession sqlSession;

    @Autowired
    public OrderService(SimpleSqlSession sqlSession) {
        this.sqlSession = sqlSession;
    }

    public void processOrder(Order order) {
        // 메서드 실행 시 simpleTxAspect가 발동하여 트랜잭션이 자동으로 관리됩니다.
        sqlSession.insert("app.demo.mapper.OrderMapper.insertOrder", order);
        sqlSession.update("app.demo.mapper.ItemMapper.updateStock", order.getItemId());
        // 정상 완료 시 after(commit) -> finally(close)
        // 예외 발생 시 after는 건너뛰고 thrown(rollback) -> finally(close) 순으로 안전하게 완주됩니다.
    }
}
```

##### 패턴 2: Before + Finally 패턴을 이용한 성능 프로파일링

Aspectran에서는 `@Before`와 `@Finally` 어드바이스의 협업과 프레임워크의 **자동 결과 바인딩(Automatic Result Binding)**을 통해 오버헤드 없는 정밀한 실행 시간 모니터링을 구현할 수 있습니다.

```java
package com.aspectran.demo.aspect;

import com.aspectran.core.activity.Translet;
import com.aspectran.core.component.bean.annotation.Aspect;
import com.aspectran.core.component.bean.annotation.Before;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.annotation.Finally;
import com.aspectran.core.component.bean.annotation.Joinpoint;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Component
@Aspect(id = "profilingAspect", order = 10, isolated = true)
@Joinpoint(pointcut = "+: /api/**")
public class ProfilingAspect {

    private static final Logger logger = LoggerFactory.getLogger(ProfilingAspect.class);

    @Before
    public long startProfiling(Translet translet) {
        // @Before 메서드의 반환값은 현재 Activity의 beforeAdviceResult에 Aspect ID("profilingAspect")로 자동 저장됨
        return System.currentTimeMillis();
    }

    @Finally
    public void endProfiling(Translet translet) {
        // translet.getBeforeAdviceResult()를 통해 간편하게 시작 시각 조회
        Long startTime = translet.getBeforeAdviceResult("profilingAspect");
        if (startTime != null) {
            long elapsedTime = System.currentTimeMillis() - startTime;
            if (elapsedTime > 500) {
                logger.warn("[SLOW API] {} {} 실행 소요 시간: {} ms (상태: {})",
                        translet.getRequestMethod(),
                        translet.getRequestName(),
                        elapsedTime,
                        (translet.isExceptionRaised() ? "ERROR" : "SUCCESS"));
            }
        }
    }
}
```

*   **Before + Finally 패턴의 장점**:
    *   **프레임워크 자동 결과 바인딩**: `@Before` 어드바이스 메서드가 값을 반환하면, Aspectran 엔진이 해당 실행 결과를 현재 `Activity`의 `beforeAdviceResult`에 애스펙트 ID(`"profilingAspect"`)를 키로 자동 보관합니다. 개발자가 별도로 요청 속성(Request Attribute)에 수동 저장할 필요가 없습니다.
    *   **체이닝 오버헤드 제로**: 중첩된 인터셉터 호출을 거치지 않으므로 콜 스택 증가와 메모리 부담이 전혀 없습니다.
    *   **완벽한 스레드 안전성**: 단일 요청 컨텍스트(`Activity`) 내에서 관리되므로 멀티스레드 환경에서도 동시성 이슈 없이 안전합니다.
    *   **예외 발생 시에도 100% 측정 보장**: 예외가 발생하더라도 `Finally` 블록은 반드시 실행되므로, 에러 발생 시의 실행 시간까지 누락 없이 정밀하게 집계할 수 있습니다.

##### 패턴 3: 전역 웹 보안 응답 헤더 및 환경 설정 자동화 (Activity 생명주기 AOP)

개별 Translet마다 반복적으로 보안 헤더나 설정을 지정하지 않고, Activity 생명주기 AOP의 Non-Proxy Core Interception을 통해 일괄 적용합니다:

```xml
<aspect id="webSecurityAspect">
    <joinpoint>
        pointcut: {
            +: /**
        }
    </joinpoint>
    <settings>
        <setting name="characterEncoding" value="utf-8"/>
        <setting name="viewDispatcher" value="thymeleafViewDispatcher"/>
    </settings>
    <advice>
        <before>
            <headers>
                <item name="X-Frame-Options">SAMEORIGIN</item>
                <item name="X-Content-Type-Options">nosniff</item>
                <item name="X-XSS-Protection">1; mode=block</item>
                <item name="Referrer-Policy">strict-origin-when-cross-origin</item>
            </headers>
        </before>
    </advice>
</aspect>
```

프록시 객체 생성 없이 코어 엔진 레벨에서 모든 매칭 요청에 대해 보안 헤더와 인코딩 설정이 즉시 주입되므로 최고의 런타임 성능을 유지합니다.

이처럼 Aspectran의 AOP는 프록시 오버헤드 없이 전역 웹 환경 설정을 제어하는 **Activity 생명주기 AOP**와, 필요한 비즈니스 메서드에만 선택적으로 적용되는 **Bean 프록시 AOP**, 그리고 명확한 **4대 표준 Advice**를 통해 가볍고 직관적이며 강력한 엔터프라이즈 아키텍처를 완성합니다.

### 3.4. AsEL (Aspectran Expression Language)

AsEL (Aspectran Expression Language)은 Aspectran의 설정 파일(XML, APON)이나 어노테이션 내에서 동적인 값을 참조하고 주입하기 위해 사용되는 강력한 표현 언어입니다. AsEL을 사용하면, 런타임에 생성되는 요청 데이터나 다른 빈(Bean)의 속성 값을 정적인 설정에 동적으로 결합할 수 있어 프레임워크의 유연성을 크게 높여줍니다. 특히 AsEL은 내부적으로 OGNL(Object-Graph Navigation Language)을 기반으로 동작하므로, 단순한 값 참조를 넘어 객체의 메소드를 호출하거나 속성을 탐색하는 등 복잡하고 동적인 표현식을 사용할 수 있습니다.

#### 3.4.1. AsEL 토큰 유형

AsEL은 다섯 가지 주요 토큰을 사용하여 서로 다른 스코프의 데이터 및 템플릿에 접근합니다.

*   **`${...}` (파라미터 토큰)**: 현재 요청의 **파라미터(Parameter)**에 접근합니다. 주로 Translet의 경로 변수(Path Variable)나 요청 파라미터(Request Parameter) 값을 참조하는 데 사용됩니다.
    ```xml
    <translet name="/users/${userId}">
        <action bean="userService" method="deleteUser">
            <argument value="${userId}"/> <!-- URL 경로에서 추출된 userId 파라미터를 action의 인자로 전달 -->
        </action>
    </translet>
    ```

*   **`@{...}` (속성 토큰)**: 현재 `Activity` 컨텍스트의 **속성(Attribute)**에 접근합니다. 속성은 다른 액션의 결과나 AOP 어드바이스 등을 통해 `Activity` 내에서 생성되고 공유되는 데이터입니다.
    ```xml
    <action id="userResult" bean="userAction" method="getUser"/>
    <!-- 위 action의 결과는 'userResult'라는 속성으로 저장됨 -->
    <dispatch name="user/detail">
        <attribute name="user" value="@{userResult}"/> <!-- 'userResult' 속성을 뷰 템플릿에 'user'라는 이름으로 전달 -->
    </dispatch>
    ```

*   **`#{...}` (빈 토큰)**: IoC 컨테이너에 등록된 **빈(Bean) 또는 빈의 속성**에 접근합니다. 정적인 설정값이나 다른 빈의 메소드 호출 결과를 참조할 때 유용합니다.
    ```xml
    <bean id="appConfig" class="com.example.AppConfig">
        <property name="defaultPageSize">20</property>
    </bean>

    <action bean="boardService" method="getArticleList">
        <!-- appConfig 빈의 defaultPageSize 속성 값을 인자로 전달 -->
        <argument value="#{appConfig^defaultPageSize}"/>
    </action>
    ```

*   **`%{...}` (프로퍼티 토큰)**: `<environment>` 규칙, JVM 시스템 프로퍼티, `PropertiesFactoryBean` 등으로 등록된 **프로퍼티(Property)** 값을 참조합니다. (`@Value` 어노테이션과 XML 설정 전반에서 사용됩니다.)

*   **`~{...}` (템플릿 토큰)**: `<template id="...">`로 정의된 내장 템플릿을 렌더링하고 그 결과 문자열을 포함시킵니다. (예: `<template>~{welcomeMailTemplate}</template>`)

> 💡 **AsEL 토큰 문법 핵심 규칙**
> *   **속성 접근자 `^`**: 토큰 표현식 내에서 객체의 특정 속성(Getter)에 접근할 때는 점(`.`) 대신 **`^`** 구분자를 사용합니다(예: `#{appConfig^defaultPageSize}`, `@{user^name}`). 이는 `app.version`처럼 점(`.`)이 포함된 식별자와 프로퍼티 접근을 명확히 구별하기 위함입니다.
> *   **기본값 지정 `:`**: 값이 없거나 `null`일 때 사용할 기본값을 콜론(`:`) 뒤에 지정할 수 있습니다(예: `${page:1}`, `%{app.version:1.0.0}`).
> *   **토큰 지시자**: `#{field:java.awt.Color^RED}`, `#{method:java.lang.System^currentTimeMillis}`, `#{class:java.io.File^separator}`, `%{classpath:config/jdbc.properties^jdbc.url}`, `%{system:user.home}`처럼 값의 출처를 명시할 수 있습니다.
> *   **토큰 중첩 불가**: 토큰 표현식 내부에 또 다른 토큰 표현식을 중첩할 수 없습니다.

#### 3.4.2. @Value 어노테이션과 복합 AsEL 표현식

`@Value` 어노테이션과 함께 사용하면 AsEL의 강력함을 코드 레벨까지 확장할 수 있습니다. 환경 설정(`properties`)에 정의된 값을 Bean의 필드나 생성자 인자에 직접 주입하거나, OGNL 기반의 복합 표현식을 평가할 수 있습니다.

```java
// PropertiesFactoryBean 또는 <environment>에 등록된 app.version 프로퍼티 참조
@Component
public class AppInfo {
    private final String appVersion;

    @Autowired
    public AppInfo(@Value("%{app.version:1.0.0}") String appVersion) {
        // 등록된 app.version 값이 있으면 해당 값이 주입되고,
        // 없으면 콜론(:) 뒤의 기본값 "1.0.0"이 주입됨
        this.appVersion = appVersion;
    }
}
```

AsEL은 단일 토큰 참조 외에도 OGNL 및 현대적인 표현식 연산자를 결합하여 동적인 로직을 처리할 수 있습니다:
*   **산술/조건 연산**: `@Value("%{app.mode} == 'dev' ? 'DEBUG' : 'INFO'")`
*   **Safe Navigation (`?.`) 및 Elvis (`?:`)**: `@{user}?.profile?.bio ?: '자기소개가 없습니다.'`
*   **타입 연산자 (`T()`)**: `T(java.lang.Math).PI`, `T(java.lang.System).currentTimeMillis()`
*   **컬렉션 필터링(`.^[...]`, `.$[...]`, `.?[...]`) 및 투영(`.![...]`)**: `@{members}.?[role == 'ADMIN'].![email]`
*   **정규식 일치 (`matches`)**: `${email} matches '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$'`

AsEL을 잘 활용하면 정적인 설정을 동적인 애플리케이션 로직과 효과적으로 연결하여, 코드 변경 없이 설정만으로 다양한 상황에 대응할 수 있는 유연한 애플리케이션을 만들 수 있습니다.

### 3.5. APON (Aspectran Parameters Object Notation)

**APON(Aspectran Parameters Object Notation)**은 구조화된 데이터를 표현하기 위한 Aspectran 고유의 경량 데이터 교환 포맷이자 객체 모델입니다. JSON의 엄격한 문법(주석 불가, 쉼표 누락 오류 등)과 YAML의 복잡한 들여쓰기 민감성을 극복하여, 사람이 쉽게 읽고 쓸 수 있는 직관성과 시스템 파싱의 안정성을 동시에 제공합니다.

Aspectran의 핵심 환경 설정 파일인 `aspectran-config.apon`을 비롯하여, 내부 파라미터 컨테이너와 동적 데이터 구조 표현에 전방위적으로 사용됩니다.

#### 3.5.1. APON의 핵심 특징

*   **뛰어난 가독성과 유연한 구분자**: 줄바꿈 또는 쉼표(`,`)를 구분자로 자유롭게 사용할 수 있습니다. 특수문자가 포함되지 않은 일반 문자열 값은 따옴표를 생략할 수 있어 설정이 매우 간결해집니다.
*   **완벽한 주석 지원 (`#`)**: 설정 파일 내에 `#` 기호를 사용하여 단독 라인 주석뿐만 아니라 파라미터 값 바로 뒤에 붙는 인라인 주석(Inline comment)을 자연스럽게 기술할 수 있습니다.
*   **명시적 데이터 타입 지원**: `name(type): value` 형식으로 파라미터 이름 뒤에 괄호로 데이터 타입(`string`, `int`, `long`, `boolean`, `text` 등)을 직접 명시할 수 있어 런타임 값의 정확성과 타입 안정성을 보장합니다.
*   **계층적 구조화**: 중괄호(`{ }`)를 이용한 중첩 블록과 대괄호(`[ ]`)를 이용한 배열 구조를 통해 복잡한 설정 데이터도 체계적으로 표현합니다.
*   **멀티라인 긴 문자열(`text`) 지원**: 괄호 `( )`와 파이프(`|`) 기호를 사용하여 SQL 쿼리, 템플릿, 긴 설명문 등을 여러 줄에 걸쳐 깔끔하게 작성할 수 있습니다.

#### 3.5.2. APON 기본 문법 및 구조 예시

```apon
# 서버 환경 설정 예시
server: {
    host: "0.0.0.0"
    port: 8080             # 서비스 포트
    timeout: 30000         # 30초 타임아웃
    sessionTracking: [
        cookie
        url
    ]
}

# 명시적 타입 지정과 멀티라인 텍스트 지원
database: {
    driver: com.mysql.cj.jdbc.Driver
    url: "jdbc:mysql://localhost:3306/aspectran"
    maxActive(int): 20
    autoCommit(boolean): false
    initScript(text): (
        |CREATE TABLE IF NOT EXISTS sample_logs (
        |    id BIGINT AUTO_INCREMENT PRIMARY KEY,
        |    message VARCHAR(255) NOT NULL
        |);
    )
}
```

#### 3.5.3. Parameters 객체 모델과 자바 코드 연동

APON은 단순한 텍스트 포맷에 머무르지 않고, Java 코드 내에서 **`Parameters`(`com.aspectran.utils.apon.Parameters`)** 인터페이스와 일대일로 완벽하게 연동됩니다:

*   **요청 본문 자동 파싱**: 클라이언트가 전송한 JSON, XML, 또는 APON 형식의 페이로드는 `translet.getRequestAdapter().getBodyAsParameters()` 메서드를 통해 별도의 서드파티 파서 없이 즉시 Aspectran 표준 `Parameters` 객체로 파싱됩니다.
*   **타입 세이프한 데이터 접근**:
    ```java
    Parameters parameters = translet.getRequestAdapter().getBodyAsParameters();
    if (parameters != null) {
        String title = parameters.getString("title");
        int count = parameters.getInt("count", 1); // 기본값 지정 가능
        Parameters subParams = parameters.getParameters("subConfig");
    }
    ```
*   **동적 설정 컨테이너**: 복잡한 비즈니스 파라미터나 외부 구성 설정을 전용 DTO 클래스를 일일이 만들지 않고도 `DefaultParameters` 객체를 통해 유연하고 타입 안전하게 전달하고 가공할 수 있습니다.

## 4. Aspectran 주요 기능 활용

### 4.1. Profiles (프로필)

Aspectran의 Profiles 기능은 애플리케이션의 전체 또는 일부 설정을 **개발(development), 테스트(test), 운영(production)**과 같은 특정 환경에 따라 다르게 적용할 수 있도록 지원하는 강력한 기능입니다. 이를 통해 코드 변경 없이 설정만으로 여러 환경에 쉽게 대응할 수 있습니다.

#### 4.1.1. 프로필의 필요성 및 활용

*   **환경별 설정 관리**: 데이터베이스 연결 정보, API 키, 로깅 레벨 등 환경마다 달라지는 설정을 효율적으로 관리할 수 있습니다.
*   **조건부 빈 로딩**: 특정 환경에서만 필요한 Bean(예: 개발용 Mock 서비스, 운영용 모니터링 도구)을 조건부로 로드할 수 있습니다.

#### 4.1.2. 프로필 활성화 방법

프로필은 주로 JVM 시스템 프로퍼티(`-D` 옵션)를 통해 활성화합니다.

*   **`aspectran.profiles.active`**: 현재 활성화할 프로필을 지정합니다. 여러 프로필을 지정할 경우 쉼표(`,`)로 구분합니다.
    ```bash
    # 'dev' 프로필을 활성화하여 애플리케이션 실행
    java -Daspectran.profiles.active=dev -jar my-application.jar

    # 'prod'와 'metrics' 두 개의 프로필을 동시에 활성화
    java -Daspectran.profiles.active=prod,metrics -jar my-application.jar
    ```
*   **`aspectran.profiles.default`**: `aspectran.profiles.active`가 지정되지 않았을 때 기본으로 활성화할 프로필을 지정합니다.
*   **`aspectran.profiles.base`**: 항상 활성화되어야 하는 기본 프로필을 지정합니다.

#### 4.1.3. 프로필을 이용한 조건부 설정

Aspectran의 XML 설정에서는 `<arguments>`, `<properties>`, `<parameters>`, `<attributes>`, `<environment>`, `<append>` 요소에서 `profile` 속성을 직접 지정하여 특정 프로필이 활성화되었을 때만 해당 설정을 적용할 수 있습니다. (`<bean>`, `<property>`, `<argument>` 등 개별 요소는 `profile` 속성을 직접 지원하지 않으므로 래퍼 요소나 `<append>`를 사용합니다.)

```xml
<aspectran>

    <!-- 'dev' 프로필이 활성화될 때만 적용되는 개발용 데이터베이스 설정 -->
    <environment profile="dev">
        <property name="db.driver">org.h2.Driver</property>
        <property name="db.url">jdbc:h2:mem:devdb;DB_CLOSE_DELAY=-1</property>
        <property name="db.username">sa</property>
        <property name="db.password"></property>
    </environment>

    <!-- 'prod' 프로필이 활성화될 때만 적용되는 운영용 데이터베이스 설정 -->
    <environment profile="prod">
        <property name="db.driver">com.mysql.cj.jdbc.Driver</property>
        <property name="db.url">jdbc:mysql://prod.db.server:3306/main_db</property>
        <property name="db.username">prod_db_user</property>
        <property name="db.password">!PROD_DB_PASSWORD!</property>
    </environment>

    <!-- 'prod' 프로필이 활성화될 때만 특정 설정 파일을 포함 -->
    <append resource="config/metrics-rules.xml" profile="prod"/>

</aspectran>
```

Java 코드에서 빈을 정의할 때는 `@Component` 또는 `@Bean` 메서드에 **`@Profile`** 어노테이션을 부여하여 조건부 빈 등록을 직관적으로 제어할 수 있습니다:

```java
@Component
@Profile("dev")
public class DevDataService implements DataService {
    // 'dev' 프로필이 활성화되었을 때만 빈 컨테이너에 등록됩니다.
}
```

#### 4.1.4. 프로필 표현식 (Profile Expressions)

단순한 프로필 이름 외에도, 논리 연산자를 사용하여 복잡한 조건을 표현할 수 있습니다.

*   **`!` (NOT)**: 특정 프로필이 활성화되지 않았을 때 (예: `profile="!demo"`)
*   **`()` (AND)**: 괄호 안의 모든 프로필이 활성화되었을 때 (예: `profile="(prod, metrics)"`)
*   **`[]` (OR)**: 대괄호 안의 프로필 중 하나라도 활성화되었을 때 (쉼표 `,`로만 구분해도 OR로 동작) (예: `profile="[dev, test]"`)
*   **복합 표현식**: 여러 연산자를 조합하여 복잡한 조건을 만들 수 있습니다.

#### 4.1.5. 사용 예제: 환경별 데이터베이스 설정

`dev`와 `prod` 환경에 따라 다른 데이터베이스 연결 정보를 설정하는 완전한 예제는 다음과 같습니다.

**`config/aspectran-rules.xml`**
```xml
<?xml version="1.0" encoding="UTF-8"?>
<aspectran>

    <description>환경에 따라 다른 DB 설정을 로드합니다.</description>

    <!-- 개발 환경 설정 -->
    <environment profile="dev">
        <property name="db.driver">org.h2.Driver</property>
        <property name="db.url">jdbc:h2:mem:devdb;DB_CLOSE_DELAY=-1</property>
        <property name="db.username">sa</property>
        <property name="db.password"></property>
    </environment>

    <!-- 운영 환경 설정 -->
    <environment profile="prod">
        <property name="db.driver">com.mysql.cj.jdbc.Driver</property>
        <property name="db.url">jdbc:mysql://prod.db.server:3306/main_db</property>
        <property name="db.username">prod_db_user</property>
        <property name="db.password">!PROD_DB_PASSWORD!</property>
    </environment>

    <!-- 데이터 소스 빈 정의 -->
    <bean id="dataSource" class="com.zaxxer.hikari.HikariDataSource">
        <property name="driverClassName" value="%{db.driver}"/>
        <property name="jdbcUrl" value="%{db.url}"/>
        <property name="username" value="%{db.username}"/>
        <property name="password" value="%{db.password}"/>
    </bean>

</aspectran>
```

**애플리케이션 실행:**

- **개발 환경으로 실행:** `dev` 프로필을 활성화하면 H2 인메모리 데이터베이스를 사용합니다.
  ```bash
  java -Daspectran.profiles.active=dev -jar my-app.jar
  ```

- **운영 환경으로 실행:** `prod` 프로필을 활성화하면 MySQL 데이터베이스를 사용합니다.
  ```bash
  java -Daspectran.profiles.active=prod -jar my-app.jar
  ```

### 4.2. Properties (프로퍼티 시스템)

Aspectran은 실행 환경에 따른 유연한 설정 관리와 런타임 동적 평가 및 캐싱 기능을 지원하는 강력한 계층적 **프로퍼티(Properties) 시스템**을 제공합니다. 이를 통해 데이터베이스 접속 정보, 외부 API 키, 파일 저장 경로 등 환경마다 달라지는 설정들을 자바 소스 코드로부터 완전히 분리하여 안전하게 관리할 수 있습니다.

#### 4.2.1. 프로퍼티 주입 경로와 우선순위

Aspectran은 다음과 같은 다양한 경로를 통해 프로퍼티를 주입받아 통합 관리하며, 상위 경로의 설정이 하위 경로의 설정을 오버라이드합니다:

1.  **JVM 시스템 프로퍼티 (`-D` 옵션)**: 가장 보편적이며 최우선권을 가집니다. (`-Dproperty.name=value`)
2.  **애플리케이션 초기 설정 (`aspectran-config.apon`)**: 뼈대 설정 파일의 `system.properties` 섹션에 정의된 값들로, 애플리케이션 구동 시 `System.setProperty()`를 통해 등록됩니다. (단, 커맨드라인 `-D` 옵션으로 이미 지정된 속성은 덮어쓰지 않습니다.)
3.  **외부 프로퍼티 파일 (`PropertiesFactoryBean`)**: 파일시스템이나 클래스패스에 위치한 `.properties` 파일을 읽어와 컨테이너 프로퍼티로 통합합니다.
4.  **규칙 기반 환경 설정 (XML `<environment>`)**: XML 규칙 파일 내에서 선언적으로 정의한 프로퍼티들입니다.

또한 Aspectran은 작업 경로(`aspectran.basePath`, `aspectran.workPath`, `aspectran.tempPath`, `aspectran.logsDir`) 및 암호화(`aspectran.encryption.password`, `aspectran.encryption.algorithm`)를 제어하는 전용 예약 프로퍼티를 제공합니다. `PBEncryptionUtils`를 기반으로 설정 파일 내 민감한 값을 PBE(Password-Based Encryption)로 암호화해 두고 런타임에 안전하게 복호화하여 사용할 수 있습니다.

#### 4.2.2. 규칙 기반 프로퍼티 정의 (`<environment>`)

XML 설정 파일 내에서는 **`<environment>`** 엘리먼트 내에 `<property>` 태그를 사용하여 프로퍼티를 정의합니다. 특히 앞서 살펴본 `profile` 속성과 결합하여 환경별로 서로 다른 프로퍼티 세트를 선언할 수 있습니다.

```xml
<aspectran>

    <!-- 1. 기본 프로퍼티 정의 -->
    <environment>
        <property name="app.title">Aspectran Demo Service</property>
        <property name="upload.maxSize">10485760</property>
    </environment>

    <!-- 2. 프로필(Profile)별 조건부 프로퍼티 정의 -->
    <environment profile="dev">
        <property name="upload.dir">/tmp/uploads</property>
        <property name="db.url">jdbc:h2:mem:devdb;DB_CLOSE_DELAY=-1</property>
    </environment>

    <environment profile="prod">
        <property name="upload.dir">/nas/storage/uploads</property>
        <property name="db.url">jdbc:mysql://prod-server:3306/prod_db</property>
    </environment>

</aspectran>
```

#### 4.2.3. 외부 프로퍼티 파일 통합 (`PropertiesFactoryBean`)

외부의 `.properties` 파일들을 읽어와 Aspectran 프로퍼티 시스템에 통합할 때는 유틸리티 빈인 **`com.aspectran.core.support.PropertiesFactoryBean`**을 등록하여 사용합니다.

```xml
<bean id="appProperties" class="com.aspectran.core.support.PropertiesFactoryBean">
    <properties>
        <!-- 파일 부재 시 에러 발생 방지 여부 설정 -->
        <item name="ignoreInvalidResource" valueType="boolean">false</item>
    </properties>

    <!-- 운영(prod) 프로필 활성화 시 로드할 파일 -->
    <properties profile="prod">
        <item name="locations" type="array">
            <value>/config/app-prod.properties</value>
        </item>
    </properties>

    <!-- 운영 프로필 미활성화 시(개발/테스트) 로드할 파일 -->
    <properties profile="!prod">
        <item name="locations" type="array">
            <value>classpath:config/app-dev.properties</value>
        </item>
    </properties>
</bean>
```

*   **경로 규칙**: `classpath:` 접두사를 사용하면 클래스패스 루트에서 탐색하고, 접두사가 없으면 애플리케이션의 베이스 경로(Base Path)를 기준으로 탐색합니다.
*   **AsEL 지원**: 로드된 프로퍼티 파일 내부에서도 `%{...}` 토큰을 사용하여 다른 Aspectran 프로퍼티를 참조할 수 있으며, 이는 초기화 시점에 자동으로 치환됩니다.

#### 4.2.4. 프로퍼티 체이닝과 캐싱 (Property Chaining & Caching)

프로퍼티 값 정의 시 다른 프로퍼티 토큰(`%{...}`)을 참조하는 경우, Aspectran은 이를 **캐싱(Caching)**하여 일관성을 보장합니다.

*   프로퍼티 정의 내에 **최소 하나 이상의 프로퍼티 토큰(`%{...}`)**이 포함되어 있는 경우, 최초 호출 시점에 전체 값을 평가하고 결과값을 내부 캐시에 보관하여 이후 재사용합니다.
*   만약 빈 토큰(`#{...}`)이나 파라미터 토큰(`${...}`)만으로 구성된 경우에는 캐싱되지 않고 매번 새로 동적 평가됩니다.

#### 4.2.5. AsEL `%{...}` 토큰 및 `@Value`를 통한 주입

정의된 프로퍼티는 AsEL의 **`%{propertyName}`** 문법을 사용하여 프레임워크 전반에서 자유롭게 참조할 수 있습니다.

*   **XML 설정에서 참조**: Bean의 프로퍼티나 Translet의 액션 파라미터에 주입할 수 있습니다.
    ```xml
    <bean id="fileUploader" class="com.example.FileUploader">
        <!-- 프로퍼티 값을 주입 (기본값 문법 지원: %{propertyName:defaultValue}) -->
        <property name="targetDir" value="%{upload.dir:/tmp}"/>
    </bean>
    ```

*   **Java 코드에서 `@Value`로 주입**:
    ```java
    @Component
    public class FileService {

        private final String uploadDir;
        private final long maxSize;

        @Autowired
        public FileService(
                @Value("%{upload.dir:/tmp}") String uploadDir,
                @Value("%{upload.maxSize:5242880}") long maxSize) {
            this.uploadDir = uploadDir;
            this.maxSize = maxSize;
        }
    }
    ```

### 4.3. Scheduler (스케줄러)

Aspectran Scheduler는 애플리케이션 내의 특정 작업을 **정해진 시간에 또는 주기적으로 자동 실행**할 수 있도록 하는 강력한 기능입니다. 이 기능을 통해 개발자는 배치(Batch) 작업, 데이터 동기화, 리포트 생성 등 다양한 백그라운드 태스크를 Aspectran의 핵심 컴포넌트인 Translet을 사용하여 손쉽게 구현하고 관리할 수 있습니다.

#### 4.3.1. 스케줄러의 역할 및 Quartz 기반 아키텍처

Aspectran Scheduler는 **Quartz 스케줄러 기반의 강력한 스케줄링 프레임워크를 코어에 내장**하고 있습니다. 개발자는 별도의 스케줄링 라이브러리를 직접 통합하는 복잡한 과정 없이, Aspectran이 제공하는 설정 규칙만으로 즉시 스케줄링 기능을 활성화하고 사용할 수 있습니다. 스케줄링의 복잡한 내부 동작을 신경 쓸 필요 없이, 자신이 가장 잘 아는 Translet을 사용하여 원하는 작업을 손쉽게 자동화할 수 있습니다.

#### 4.3.2. 스케줄러 설정 방법

Aspectran은 스케줄러를 설정하는 두 가지 주요 방법을 제공합니다.

1.  **XML/APON 기반 설정**: 스케줄러 빈(Bean)과 스케줄 규칙(`<schedule>`)을 XML 또는 APON 파일에 명시적으로 정의합니다.

    ```xml
    <!-- 스케줄러 빈 정의 -->
    <bean id="scheduler1" class="com.aspectran.core.scheduler.support.QuartzSchedulerFactoryBean">
        <property type="properties" name="quartzProperties">
            <entry name="org.quartz.scheduler.instanceName" value="MyScheduler"/>
            <entry name="org.quartz.threadPool.threadCount" value="10"/>
            <!-- 기타 모든 Quartz 속성... -->
        </property>
    </bean>

    <!-- 스케줄 규칙 정의 -->
    <schedule id="my-daily-report">
        <scheduler bean="scheduler1">
            <trigger type="cron">
                expression: 0 0 2 * * ? <!-- 매일 새벽 2시 실행 -->
            </trigger>
        </scheduler>
        <job translet="/batch/daily-report"/> <!-- 실행할 Translet 지정 -->
        <job translet="/batch/log-archive"/>
    </schedule>
    ```

2.  **어노테이션 기반 설정**: `@Schedule` 어노테이션을 사용하면, 스케줄러 빈 정의부터 잡(Job)과 트리거(Trigger) 설정까지 모든 것을 하나의 Java 클래스 안에서 선언적으로 처리할 수 있습니다. 이는 코드의 응집도를 높이고, XML 설정을 최소화하는 장점이 있습니다.

    ```java
    import com.aspectran.core.component.bean.annotation.Bean;
    import com.aspectran.core.component.bean.annotation.Component;
    import com.aspectran.core.component.bean.annotation.CronTrigger;
    import com.aspectran.core.component.bean.annotation.Job;
    import com.aspectran.core.component.bean.annotation.Request;
    import com.aspectran.core.component.bean.annotation.Schedule;
    import com.aspectran.core.context.rule.type.FormatType;
    import com.aspectran.core.scheduler.support.QuartzSchedulerFactoryBean;
    import org.quartz.SchedulerException;
    import org.quartz.impl.StdSchedulerFactory;

    import java.time.LocalDateTime;
    import java.util.Properties;

    @Component
    @Schedule(
        id = "my-annotated-job",
        scheduler = "mySchedulerBean", // 스케줄러 Bean의 ID
        cronTrigger = @CronTrigger(expression = "0 0/1 * * * ?"), // 매 1분마다 실행
        jobs = { @Job(translet = "/annotated/task") }
    )
    public class MyScheduledTasks {

        @Request("/annotated/task") // 스케줄러에 의해 실행될 Translet 메소드
        @Transform(FormatType.TEXT)
        public String executeTask() {
            return "스케줄링된 작업이 실행되었습니다: " + LocalDateTime.now();
        }

        @Bean("mySchedulerBean") // Quartz Scheduler Bean 정의
        public org.quartz.Scheduler createScheduler() throws SchedulerException {
            Properties props = new Properties();
            props.put("org.quartz.scheduler.instanceName", "AnnotatedScheduler");
            props.put("org.quartz.threadPool.threadCount", "5");
            return new StdSchedulerFactory(props).getScheduler();
        }
    }
    ```

#### 4.3.3. 트리거 (Trigger) 타입 상세

트리거는 잡(Job)이 실행될 시점을 정교하게 제어합니다. XML 방식의 `<trigger>` 요소와 어노테이션 방식의 `@SimpleTrigger`, `@CronTrigger` 어노테이션을 통해 설정할 수 있습니다.

*   **`simple` 트리거**: "지금부터 10초 후에 시작해서, 1시간마다, 총 5번 실행"과 같이 단순한 간격으로 작업을 반복할 때 사용합니다. 특정 간격으로 정해진 횟수만큼 또는 무한히 작업을 반복하는 데 가장 적합합니다.
    *   **주요 속성**: `startDelaySeconds`, `intervalInSeconds/Minutes/Hours`, `repeatCount` (`-1`은 무한 반복), `repeatForever`.

    ```xml
    <trigger type="simple">
        startDelaySeconds: 10
        intervalInHours: 1
        repeatForever: true
    </trigger>
    ```
    ```java
    @SimpleTrigger(
        startDelaySeconds = 300,
        intervalInSeconds = 30,
        repeatCount = 9 // 최초 1회 실행 + 9회 반복 = 총 10회
    )
    ```

*   **`cron` 트리거**: "매주 금요일 오후 5시 30분" 또는 "매달 마지막 날 새벽 1시"와 같이 달력과 연관된 복잡한 시간표에 따라 작업을 실행할 때 사용합니다. 강력한 **Cron 표현식**을 기반으로 동작하여 매우 유연하고 강력한 스케줄링을 제공합니다.
    *   **주요 속성**: `expression` (Cron 표현식 문자열).

    ```xml
    <trigger type="cron">
        expression: 0 50 23 * * ?
    </trigger>
    ```
    ```java
    @CronTrigger(expression = "0 30 9 ? * MON-FRI") // 매주 월요일부터 금요일까지, 오전 9시 30분
    ```

#### 4.3.4. 스케줄 잡 로깅 및 모니터링

스케줄링된 작업의 실행 상태를 확인하고 디버깅하는 것은 매우 중요합니다. Aspectran은 스케줄 잡의 실행 이벤트를 Logback을 통해 상세하게 기록할 수 있도록 지원합니다.

*   **로깅 메커니즘**: `com.aspectran.core.scheduler.activity.ActivityJobReporter` 클래스를 통해 잡의 시작, 성공, 실패 등의 이벤트를 로깅합니다. 이 리포터는 Quartz의 `JobListener`와 연동되어 잡의 생명주기 동안 발생하는 주요 정보를 기록합니다.
*   **Logback 설정 예제**: 스케줄러 로그를 별도의 파일로 분리하여 관리하려면 Logback의 `SiftingAppender`와 Aspectran의 `LoggingGroupDiscriminator`를 활용할 수 있습니다. 이를 통해 `LOGGING_GROUP` 값에 따라 별도의 스케줄러 로그 파일로 기록됩니다.

### 4.4. 응답 처리 (Response Handling)

Aspectran은 Translet 처리 결과를 클라이언트에 반환하거나 다음 단계로 전달하기 위해 다양한 응답 처리 방식을 제공합니다:
1.  **`dispatch`**: JSP나 Thymeleaf 같은 뷰 템플릿으로 처리를 위임하여 완전한 UI 화면을 렌더링합니다.
2.  **`transform`**: 선언적인 규칙을 통해 처리 결과를 JSON, XML, Text 등의 데이터 형식으로 직렬화합니다.
3.  **`forward`**: 현재 요청 컨텍스트와 속성을 유지한 채 서버 내부에서 다른 Translet으로 처리를 전달합니다.
4.  **`redirect`**: 클라이언트 브라우저에 새로운 URL로 이동하도록 리다이렉트 지시를 내립니다.
5.  **`RestResponse`**: Java 코드 내에서 HTTP 상태 코드, 헤더, 응답 본문을 동적으로 조합하여 반환합니다.
6.  **`StreamingResponse` (`stream`)**: 요청 처리가 끝난 뒤에도 연결을 유지하며 백그라운드 스레드에서 데이터를 비동기로 스트리밍합니다.

#### 4.4.1. Dispatch: 뷰 템플릿 렌더링

`dispatch` 응답은 JSP, Thymeleaf, FreeMarker, Pebble 같은 외부 뷰 템플릿 엔진으로 처리를 위임하여 완전한 HTML 웹 페이지를 렌더링하는 데 사용됩니다. 이는 전통적인 웹 애플리케이션의 UI 화면을 구성하는 데 적합합니다.

`<dispatch>` 규칙의 `name` 속성에는 템플릿 파일의 경로를 지정하며, `dispatcher` 속성에는 렌더링을 담당할 `ViewDispatcher` 빈(bean)을 지정할 수 있습니다. 만약 `dispatcher` 속성이 생략되면 기본 `ViewDispatcher`가 사용됩니다.

```xml
<!-- 1. Thymeleaf 뷰 디스패처 빈 설정 -->
<bean id="thymeleafViewDispatcher" class="com.aspectran.thymeleaf.view.ThymeleafViewDispatcher">
    <argument>#{thymeleafEngine}</argument>
    <property name="contentType">text/html</property>
</bean>

<!-- 2. Translet에서 Dispatch 규칙을 사용하여 Thymeleaf 뷰 호출 -->
<translet name="/hello">
    <dispatch name="hello" dispatcher="thymeleafViewDispatcher" contentType="text/html" encoding="UTF-8"/>
</translet>
```

Java 어노테이션 방식에서는 **`@Dispatch`**를 사용하여 간결하게 뷰를 지정할 수 있으며, 액션 메서드의 반환값은 `ActivityData`를 통해 템플릿 모델에 자동으로 바인딩됩니다:

```java
@RequestToGet("/user/profile/${userId}")
@Dispatch("user/profile")
public User showProfile(long userId) {
    return userService.getUserById(userId);
}
```

#### 4.4.2. Transform: 데이터 형식 변환

`transform` 응답은 액션의 처리 결과를 특정 데이터 형식(JSON, XML, APON, 텍스트 등)으로 변환하여 응답 본문을 직접 생성하는 데 사용됩니다. 이는 주로 REST API의 응답을 생성하거나, CLI 출력 및 데이터 연동을 위한 특정 형식의 텍스트를 반환할 때 매우 유용합니다.

*   **JSON 변환**: `format="json"`을 사용하여 처리 결과를 JSON 문자열로 변환합니다. REST API에서 가장 흔하게 사용됩니다. `pretty="true"` 속성을 추가하면 가독성 좋게 출력됩니다.
    ```xml
    <translet name="/api/users/1">
        <action bean="userService" method="getUser" id="user"/>
        <transform format="json" pretty="true"/>
    </translet>
    ```
    Java 어노테이션에서는 `@Transform(format = FormatType.JSON, pretty = true)`로 선언할 수 있습니다.

*   **XML / APON 변환**: `format="xml"` 또는 `format="apon"`을 사용하여 XML이나 APON 포맷으로 직렬화할 수 있습니다.
    ```xml
    <translet name="/api/users/1.xml">
        <action bean="userService" method="getUser" id="user"/>
        <transform format="xml" pretty="true"/>
    </translet>
    ```

*   **텍스트 변환 및 템플릿 활용**: `format="text"`을 사용하여 일반 텍스트로 변환합니다. `<template>` 규칙과 함께 사용하면 AsEL 토큰이나 `~{templateId}` 내장 템플릿을 통해 동적인 텍스트 내용을 만들 수 있습니다.
    ```xml
    <translet name="/api/users/1/info">
        <action bean="userService" method="getUser" id="user"/>
        <transform format="text">
            <template>
                사용자 이름: @{user^name}
                이메일: @{user^email}
            </template>
        </transform>
    </translet>
    ```

#### 4.4.3. Forward: 내부 Translet 전달

`forward` 응답은 클라이언트에게 응답을 바로 보내지 않고, **서버 내부에서 현재 요청을 다른 Translet으로 즉시 전달(Forwarding)**하여 처리를 위임하는 방식입니다.

*   **요청 컨텍스트 유지**: 클라이언트의 새로운 HTTP 요청이 발생하는 것이 아니므로, 현재 `Activity`에 저장된 요청 속성(`translet.getAttribute()`)과 파라미터들이 그대로 대상 Translet으로 안전하게 전달됩니다.
*   **선언적 XML 및 어노테이션 설정**:
    ```xml
    <translet name="/order/process">
        <action bean="orderService" method="processPayment"/>
        <!-- 결제 완료 후 내부 요약 Translet으로 포워딩 -->
        <forward translet="/order/summary"/>
    </translet>
    ```
    Java 코드에서는 `@Forward(translet = "/order/summary")` 어노테이션을 사용하거나, 조건에 따라 `translet.forward()`를 동적으로 호출할 수 있습니다.
*   **Java 코드에서 동적 포워딩**:
    ```java
    @RequestToPost("/login")
    public void handleLogin(Translet translet) {
        boolean success = authService.authenticate(translet);
        if (success) {
            translet.forward("/dashboard");
        } else {
            translet.setAttribute("loginError", "아이디 또는 비밀번호가 일치하지 않습니다.");
            translet.forward("/login-form");
        }
    }
    ```

#### 4.4.4. Redirect: 클라이언트 리다이렉션과 FlashMap

`redirect` 응답은 클라이언트 웹 브라우저에게 HTTP 리다이렉트 응답(기본 302 Found)을 보내 새로운 URL로 다시 요청하도록 지시하는 방식입니다. 주로 양식 제출 후 브라우저 새로고침으로 인한 중복 처리를 방지하는 **POST-Redirect-GET(PRG) 패턴**을 구현할 때 핵심적으로 사용됩니다.

*   **선언적 XML 및 어노테이션 설정**:
    ```xml
    <translet name="/user/register" method="POST">
        <action bean="userService" method="register"/>
        <!-- 회원 가입 완료 후 환영 페이지로 리다이렉트 -->
        <redirect path="/user/welcome"/>
    </translet>
    ```
    Java 어노테이션에서는 `@Redirect(path = "/orders/${orderId}", parameters = @ParamItem(name = "status", value = "created"))`처럼 선언적으로 리다이렉트를 지정할 수도 있습니다.

*   **Java 코드에서 동적 리다이렉트 및 FlashMap 연계**:
    리다이렉트는 브라우저가 새로운 요청을 생성하므로 일반적인 요청 속성(`Request Scope`)은 소멸됩니다. Aspectran은 이 문제를 우아하게 해결하기 위해 1회성 데이터 임시 보관소인 **`FlashMap`**을 기본 제공합니다:

    ```java
    @RequestToPost("/user/signup")
    public void registerUser(@NonNull Translet translet, UserRegistrationDto dto) {
        userService.register(dto);

        // 1. 다음 요청(리다이렉트된 페이지)에서만 1회성으로 사용할 알림 메시지 설정
        FlashMap flashMap = translet.getOutputFlashMap();
        flashMap.put("welcomeMsg", dto.getUsername() + "님, 가입을 환영합니다!");

        // 2. 환영 페이지로 리다이렉트 (쿼리 파라미터 맵 전달도 가능)
        translet.redirect("/user/welcome");
    }

    @RequestToGet("/user/welcome")
    public void welcomePage(@NonNull Translet translet) {
        // 이전 요청에서 전달된 FlashMap 데이터가 현재 요청 속성(Attribute)으로 자동 복원됨
        if (translet.hasInputFlashMap()) {
            Map<String, ?> flashData = translet.getInputFlashMap();
            // 뷰 템플릿에서 바로 참조 가능
        }
        translet.dispatch("user/welcome");
    }
    ```

#### 4.4.5. RestResponse: 프로그래밍 방식의 REST 응답

`transform` 규칙이 선언적으로 응답을 생성하는 간편한 방법을 제공하는 반면, `RestResponse` 인터페이스는 Java 코드 내에서 프로그래밍 방식으로 RESTful 응답을 동적으로 구성할 수 있는 더 유연하고 강력한 방법을 제공합니다. 이 방식을 사용하면, 조건에 따라 HTTP 상태 코드, 헤더, 콘텐츠 협상(JSON/APON/XML), 응답 데이터를 세밀하게 제어할 수 있습니다.

일반적으로 액션 메소드에서 `DefaultRestResponse` 또는 표준 응답 래퍼인 `SuccessResponse` / `FailureResponse`(`com.aspectran.web.support.rest.response.*`)를 생성하고, `.ok()`, `.notFound()`, `.created()` 와 같은 Fluent API 메소드를 체이닝하여 최종 `RestResponse` 객체를 반환합니다.

*   **주요 특징**:
    *   **표준 페이로드 (`SuccessResponse` / `FailureResponse`)**: 일관된 `{ "success": true/false, "data": ... }` 구조의 응답 페이로드를 손쉽게 생성할 수 있습니다.
    *   **데이터 설정 및 상태 코드 체이닝**: `setData("key", value)` 또는 생성자로 데이터를 지정하고, `.ok()`, `.created(location)`, `.notFound()`, `.forbidden()` 등 직관적인 Fluent 메소드로 HTTP 상태 코드를 설정합니다.
    *   **민감 데이터 로깅 보호 (`.protect()`)**: 인증 토큰 등 민감한 데이터를 반환할 때 `.protect()`를 호출하면, 클라이언트 전송 본문은 유지되면서 서버 로그에는 `[PROTECTED]`로 안전하게 마스킹됩니다.

*   **사용 예제**:
    ```java
    @Component
    public class CustomerActivity {

        private final CustomerRepository repository;

        @Autowired
        public CustomerActivity(CustomerRepository repository) {
            this.repository = repository;
        }

        @RequestToGet("/customers/${id}")
        public RestResponse getCustomer(@NonNull Integer id) {
            Customer customer = repository.getCustomer(id);
            if (customer != null) {
                // 200 OK 상태와 함께 표준 성공 응답 반환
                return new SuccessResponse(customer).ok();
            } else {
                // 404 Not Found 상태와 에러 코드 반환
                return new FailureResponse()
                        .notFound()
                        .setError("CUSTOMER_NOT_FOUND", "고객을 찾을 수 없습니다: " + id);
            }
        }

        @RequestToPost("/customers")
        public RestResponse addCustomer(@NonNull Translet translet, @NonNull Customer customer) {
            int id = repository.insertCustomer(customer);
            String resourceUri = translet.getActualRequestName() + "/" + id;
            // 생성된 리소스의 Location 헤더와 함께 201 Created 상태 반환
            return new DefaultRestResponse(customer).created(resourceUri);
        }
    }
    ```
`RestResponse`를 사용하면, 선언적 방식인 `<transform>` 규칙보다 더 복잡하고 동적인 REST API 응답을 효과적으로 구현할 수 있습니다.

#### 4.4.6. StreamingResponse: 장기 연결 비동기 스트리밍 응답

기존 응답 방식(`dispatch`, `transform`, `forward`, `redirect`, `RestResponse`)은 한 번 응답을 커밋하면 연결을 종료하는 단발성 요청-응답 모델에 맞춰져 있습니다. 반면 Server-Sent Events(SSE)나 실시간 이벤트 푸시처럼 **요청 처리 스레드가 반환된 이후에도 연결을 열어 두고 백그라운드 스레드에서 지속적으로 데이터를 전송**해야 할 때는 `StreamingResponse`(`ResponseType.STREAM`, `com.aspectran.core.activity.response.stream.StreamingResponse`)가 사용됩니다.

Aspectran의 스트리밍 아키텍처는 특정 서블릿 API에 종속되지 않는 프로토콜 중립 Core SPI로 설계되어, **Servlet**, **Undertow(Aspectow Enterprise)**, **Netty(Aspectow Edge)** 런타임 모두에서 동일한 애플리케이션 코드로 동작합니다.

*   **Core 스트리밍 SPI (`com.aspectran.core.activity.response.stream`)**:
    *   **`StreamingResponder`**: 액션 메서드가 장기 연결 스트리밍 응답을 반환하기 위한 계약 인터페이스입니다. 타임아웃(`getTimeout()`), 헤더 준비(`prepare(ResponseAdapter)`), 스트림 바인딩(`initialize(ResponseStream)`), 초기화 오류 처리(`onInitError(Throwable)`)를 정의합니다.
    *   **`StreamingResponse` & `ResponseStream`**: `AnnotatedConfigParser`는 액션 메서드의 반환 타입이 `StreamingResponder`의 하위 타입이면 별도의 응답 어노테이션(`@Transform` 등) 없이도 자동으로 `StreamingResponse` 규칙을 등록합니다. 응답 시점에는 런타임 어댑터가 제공하는 스레드 안전(Thread-safe) 출력 채널인 `ResponseStream`을 열어 `StreamingResponder`에 바인딩하며, 필요할 경우 `translet.response(new StreamingResponse(responder))` 형태로 프로그래밍 방식 호출도 가능합니다.
*   **대표 구현체 `SseEmitter` (`com.aspectran.web.sse.SseEmitter`)**:
    *   **간편한 SSE 엔드포인트 구현**: 액션 메서드에서 `SseEmitter`를 생성해 반환하기만 하면 UTF-8 인코딩의 `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `X-Accel-Buffering: no` 헤더가 자동 설정되고 스트림이 열립니다.
    *   **조기 전송 버퍼링 및 스레드 안전 전송**: 스트림이 열리기 전에 호출한 `send(...)`는 내부 버퍼에 보관되었다가 `initialize(ResponseStream)` 시 일괄 전송되며, 이후에는 백그라운드 스레드에서 안전하게 `send()`, `complete()`, `completeWithError()`를 호출할 수 있습니다.
    *   **계층적 타임아웃 및 수명 주기 콜백**: 타임아웃은 `new SseEmitter(timeout)` > `web.sse.defaultTimeout` > `Activity.getTimeout()`(`@Request(timeout = ...)`) > 서버 기본값 순으로 적용되며, `onTimeout`, `onError`, `onCompletion` 콜백으로 리소스 정리를 제어합니다. 또한 `WebService` 내부의 `SseEmitterRegistry`가 연결 수 제한, 공유 하트비트, Graceful Shutdown을 자동 관리하며, 다중 대상 브로드캐스트에는 `SseEmitterGroup<K>`를 활용할 수 있습니다.

*   **사용 예제 (`SseEmitter`)**:
    ```java
    @Component
    @Bean
    public class NotificationActivity {

        @RequestToGet("/sse/notifications")
        public SseEmitter streamNotifications() throws IOException {
            // 1. 스트림 타임아웃 지정 (ms, 0 이하는 무제한, null은 기본값 폴백)
            SseEmitter emitter = new SseEmitter(30_000L);

            // 2. 스트림 오픈 전 초기 이벤트 전송 가능 (내부 버퍼링 후 연결 시 자동 플러시)
            emitter.send(SseEmitter.event()
                    .name("connected")
                    .data("stream opened"));

            // 3. 백그라운드 스레드에서 비동기 이벤트 푸시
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

`SseEventBuilder`의 직렬화 규칙, `SseEmitterGroup`, `web.sse` 전역 설정 및 런타임별 상세 동작에 대해서는 [Aspectran SSE (Server-Sent Events) 가이드](https://aspectran.com/ko/docs/guides/aspectran-sse-guide/)를 참고하십시오.

### 4.5. Hint 메커니즘 (`@Hint`)

Aspectran의 **힌트(Hint) 메커니즘**은 비즈니스 메서드(Service, DAO, Activity 등)가 특정 프레임워크 모듈에 직접 의존하지 않고도 실행 환경이나 부가 동작(캐시, 트랜잭션 읽기 전용, 레이아웃 모드 등)을 프레임워크나 Aspect에 선언적으로 전달할 수 있도록 하는 **느슨한 결합(Loose Coupling)** 장치입니다.

*   **`@Hint` 선언 (APON 형식)**: 메서드에 `@Hint` 어노테이션을 붙여 `type`과 `value`(APON 형식)를 지정합니다. 하나의 메서드에 여러 개의 `@Hint`를 중복 선언할 수도 있습니다.
    ```java
    @Component
    public class ProductService {

        @Hint(type = "cache", value = "name: product_list, expire: 60")
        @Hint(type = "transactional", value = "readOnly: true")
        public List<Product> getProducts() {
            return productDao.getProducts();
        }
    }
    ```
*   **힌트 소비 (`translet.peekHint()`)**: Aspect 어드바이스나 확장 모듈에서 `translet.peekHint("cache")`를 호출하여 `HintParameters` 객체로 힌트 값을 읽어 처리합니다.
*   **전파와 격리 (`propagated`)**: 기본적으로 상위 메서드의 힌트는 하위 메서드 호출까지 전파되지만, `@Hint(..., propagated = false)`를 지정하면 해당 힌트가 하위 호출로 전달되지 않도록 격리할 수 있습니다.

### 4.6. 세션 관리 (Session Management)

Aspectran은 서블릿 컨테이너의 HTTP 세션에 종속되지 않고, 웹(Undertow, Netty, Jetty), 대화형 CLI 셸 등 다양한 실행 환경에서 일관된 상태 관리를 제공하는 자체 **Session Manager** 아키텍처를 내장하고 있습니다.

*   **핵심 컴포넌트**: 중앙 관리자 `SessionManager`(`DefaultSessionManager`), 고속 메모리 캐시 계층 `SessionCache`, 물리 저장소 추상화 `SessionStore`, 만료 세션을 주기적으로 정리하는 백그라운드 `HouseKeeper`, 보안 난수 기반 `SessionIdGenerator`로 구성됩니다.
*   **3단계 저장소 전략**: `SessionStore` 설정에 따라 I/O 오버헤드가 전혀 없는 **순수 인메모리 모드**, 디스크에 영속화하는 **파일 저장소 모드**, 그리고 `aspectran-rss-lettuce`를 이용해 다중 인스턴스 간 세션을 공유하는 **Redis 분산 클러스터링 모드**를 코드 변경 없이 전환할 수 있습니다.
*   **세션 스코프 연동**: Bean의 `@Scope("session")`이나 `Translet`의 세션 API는 모두 `SessionAdapter`를 통해 이 세션 관리자와 일관되게 연동됩니다.

### 4.7. 테스트 지원 (`@AspectranTest`)

`aspectran-test` 모듈은 JUnit 5와 통합되는 **`@AspectranTest`** 어노테이션과 **`ActivityTester`**를 제공하여, 실제 서버를 구동하지 않고도 격리된 환경에서 `ActivityContext`, Bean, AOP, Translet을 손쉽게 테스트할 수 있도록 지원합니다.

```java
@AspectranTest(
    profiles = {"dev"},
    basePackages = "com.example.app",
    rules = "/config/aspectran-rules.xml"
)
class OrderServiceTest {

    @Test
    void testOrderProcess(@NonNull ActivityTester tester) throws ActivityPerformException {
        tester.perform(activity -> {
            OrderService orderService = activity.getBean(OrderService.class);
            assertNotNull(orderService);
            return null;
        });
    }
}
```
`@AspectranTest`는 `rules`, `configFile`, `configProvider`, `basePackages`, `profiles`, `async`, `debugMode` 등의 속성을 지원하며, 테스트 메서드 인자로 `ActivityContext`나 `ActivityTester`를 직접 주입받을 수 있습니다.

## 5. Aspectran 구성 설정

Aspectran 애플리케이션의 초기 구동 설정은 `com.aspectran.core.context.config.AspectranConfig` 객체를 통해 관리됩니다.
이 설정은 주로 APON(Aspectran Parameters Object Notation) 형식의 `aspectran-config.apon` 파일로 로드되며,
이 파일을 통해 XML 형식의 설정 파일(`context.rules`로 지정)을 포함하거나 어노테이션 기반 설정을 활성화할 수 있습니다.

### 5.1. Aspectran 기본 구성 설정

"기본 구성 설정"은 Aspectran 애플리케이션의 초기 구동에 필요한 핵심 설정을 다룹니다. 주로 `aspectran-config.apon` 파일을 통해 시스템 속성, 로깅 정책, 컨텍스트 규칙, 환경별 런타임 설정 등을 정의합니다.

*   **`system`**: JVM 시스템 레벨의 속성(예: 암호화 키·알고리즘, 프로퍼티 인코딩, 스레드 풀 설정)을 정의합니다.
*   **`logging`**: 별도의 `logback.xml` 없이도 애플리케이션의 로깅 출력과 정책을 선언적으로 구성하는 Zero-XML 로깅 설정(`LoggingConfig`)을 정의합니다.
    *   로그 저장 경로(`logsDir`, `archivedLogsDir`), 문자셋(`charset`), 기본 로깅 그룹(`defaultGroup`)과 함께 콘솔(`console`), 기본 롤링 파일(`file`), 스케줄러 전용 채널(`scheduler`), 서버 액세스 로그 전용 채널(`accesslog`)을 세부적으로 설정할 수 있습니다.
    *   패키지·로거별 기본 레벨(`level`), 특정 컨텍스트/로깅 그룹에 한정된 오버라이드(`groups`), 활성 프로필(`dev`, `prod` 등)에 따라 자동 병합되는 프로파일별 로깅 설정(`profiles`)을 지원합니다.
    *   기존 Logback XML 구성을 그대로 사용해야 하는 경우에는 `config` 옵션으로 외부 XML 경로를 지정할 수 있습니다.
*   **`context`**: `ActivityContext` 구성을 위한 설정으로, XML 규칙 파일 경로(`rules`), 컴포넌트 스캔 대상 패키지(`scan`), 리소스 경로(`resources`), 활성/기본 프로필(`profiles`), 비동기 실행(`async`), 자동 리로드(`autoReload`) 등을 지정합니다.
*   **`scheduler` / `embed` / `shell` / `daemon` / `web`**: Quartz 스케줄러, 임베디드 실행, CLI 셸, 백그라운드 데몬, 웹 애플리케이션 등 각 런타임 환경에 특화된 상세 설정을 제공합니다.

```apon
system: {
    properties: {
        aspectran.properties.encoding: UTF-8
    }
}
logging: {
    console: false
    logsDir: /logs
    level: {
        root: info
        com.example.myapp: debug
    }
    profiles: {
        prod: {
            file: {
                maxHistory: 90
            }
            level: {
                com.example.myapp: info
            }
        }
    }
}
context: {
    name: root
    rules: [
        /config/aspectran-rules.xml
    ]
    scan: [
        com.example.myapp
    ]
    profiles: {
        default: [
            dev
        ]
    }
}
```

> 💡 **`logging:` 블록 배치 위치**\
> `logging:` 블록은 일반적으로 `system:` 바로 다음에 두어 기반 설정을 상단에 모으지만, 로깅 설정 항목이 길어지는 경우에는 `aspectran-config.apon`의 맨 아래에 두어도 동일하게 동작합니다.

자세한 내용은 [Aspectran 기본 구성 설정](/ko/docs/guides/aspectran-configuration/) 및 [Aspectran 로깅 구성 가이드](https://aspectran.com/ko/docs/guides/aspectran-logging/) 문서를 참고하세요.

### 5.2. Aspectran XML 구성 설정

XML 구성은 Bean, Translet, Aspect 등 애플리케이션의 핵심 구성 요소를 명시적으로 정의하는 데 사용됩니다. 소스 코드를 수정하지 않고도 구성과 관계를 변경할 수 있어 높은 유연성을 제공합니다.

*   **구조**: `<aspectran>`을 루트 엘리먼트로 하며, 그 하위에 `<bean>`, `<translet>`, `<aspect>`, `<schedule>` 등의 요소를 배치합니다.
*   **DTD 검증**: Aspectran은 설정 파일의 구조적 유효성을 검증하기 위해 복잡한 XSD 대신 단순하고 명확한 DTD(Document Type Definition)를 사용합니다.

자세한 내용은 [Aspectran XML 구성 설정](/ko/docs/guides/aspectran-xml-configuration/) 문서를 참고하세요.

### 5.3. 설정 파일 모듈화와 분할 구성 (`<append>`)

엔터프라이즈 규모의 애플리케이션에서는 수많은 Bean과 Translet, AOP 규칙이 정의되므로 단일 XML 파일에서 모든 설정을 관리하면 가독성과 유지보수성이 크게 떨어집니다. Aspectran은 **`<append>`** 엘리먼트를 통해 여러 설정 파일들을 역할별, 기능별로 분할하고 루트 규칙 파일에서 유연하게 조립(`append`)할 수 있는 모듈화 메커니즘을 제공합니다.

#### 1) `<append>` 지원 리소스 유형
*   **`resource` 속성**: 클래스패스(JAR 내부 포함) 경로에서 설정 파일을 로드합니다. 가장 권장되는 표준 방식입니다.
    ```xml
    <append resource="config/common-beans.xml"/>
    ```
*   **`file` 속성**: 파일 시스템의 절대 경로 또는 상대 경로에서 설정 파일을 로드합니다. 서버 외부의 특정 경로 설정을 불러올 때 유용합니다.
    ```xml
    <append file="/etc/myapp/config/external-rules.xml"/>
    ```
*   **`url` 속성**: 원격 HTTP/HTTPS 주소로부터 설정 파일을 동적으로 로드합니다.
    ```xml
    <append url="https://config-server.internal/rules/common-rules.xml"/>
    ```

#### 2) 프로필과의 결합을 통한 환경별 모듈 로딩
`<append>` 엘리먼트는 앞서 살펴본 `profile` 속성을 완벽하게 지원하므로, 특정 실행 환경에서만 필요한 전용 설정 모듈을 선택적으로 로드할 수 있습니다:

```xml
<!-- 운영(prod) 환경에서만 모니터링 관련 규칙 모듈을 포함 -->
<append resource="config/prod/monitoring.xml" profile="prod"/>
```

#### 3) Aspectran 규칙 파일 명명 규칙에 따른 계층적 모듈 분할

Aspectran은 설정의 **뼈대(Skeleton)**와 실제 비즈니스 및 자원을 담은 **내용(Content)**을 명확하게 구분하는 규칙 기반(Rule-based) 명명 규칙을 적용합니다:

*   **구조적 진입점 (Skeleton - `*-rules.xml`)**: 애플리케이션의 설정 뼈대를 잡고 하위 모듈들을 조립(`append`)하는 진입점 파일입니다.
    *   `aspectran-rules.xml`: 애플리케이션 전체의 루트 규칙 진입점
    *   `web-rules.xml`: 웹 환경을 위한 규칙 진입점
    *   `shell-rules.xml`, `daemon-rules.xml`: CLI 및 데몬 환경 전용 규칙 진입점
*   **기능 및 도메인 모듈 (Content - 간결한 이름)**: 실제 트랜슬렛 그룹이나 특정 자원(Bean, DB 등)을 담고 있는 내용물 파일입니다. 상위 규칙 파일에서 포함되므로 불필요한 접미사 없이 의미 중심의 간결한 이름을 사용합니다.
    *   `database.xml`, `server.xml`, `home.xml`, `monitoring.xml`, `order.xml` 등

```text
aspectran-config.apon (시스템 설정)
└── aspectran-rules.xml (루트 규칙 진입점)
    ├── database.xml (자원 정의)
    ├── common-beans.xml (공통 빈 정의)
    └── web-rules.xml (웹 환경 규칙 진입점)
        ├── home.xml (홈 트랜슬렛 그룹)
        └── order.xml (주문 트랜슬렛 그룹)
```

**루트 규칙 파일 예시 (`aspectran-rules.xml`):**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <description>애플리케이션 루트 규칙 진입점</description>

    <!-- 1. 자원 및 공통 인프라 설정 모듈 로드 -->
    <append resource="config/database.xml"/>
    <append resource="config/common-beans.xml"/>

    <!-- 2. 공통 AOP 보안 및 인터셉터 규칙 로드 -->
    <append resource="config/security-rules.xml"/>

    <!-- 3. 실행 환경별 전용 규칙 진입점 조립 -->
    <append resource="config/web-rules.xml"/>
    <append resource="config/scheduler-rules.xml"/>

</aspectran>
```

### 5.4. 어노테이션과 XML 설정의 조합

대부분의 경우 어노테이션 기반의 컴포넌트 스캔을 기본으로 사용하고, 특정 Bean을 재정의하거나 외부 라이브러리를 등록할 때 XML 설정을 조합하여 사용하는 것이 일반적입니다.
동일한 ID의 Bean이 둘 다에 정의된 경우, 나중에 로드되는 설정이 우선권을 가질 수 있으며, `<bean important="true">` 속성으로 덮어쓰기를 강제할 수 있습니다.

## 6. 개발 팁 및 모범 사례

Aspectran 애플리케이션을 개발할 때 다음과 같은 팁과 모범 사례를 따르면 더 견고하고 유지보수하기 쉬운 코드를 작성할 수 있습니다.

### 6.1. 생성자 주입 선호

*   **불변성(Immutability)**: 의존성을 `final` 필드로 선언할 수 있어 Bean의 상태가 변경되지 않음을 보장합니다.
*   **의존성 명시**: 객체가 기능하는 데 필요한 모든 의존성이 생성자에 명확하게 드러나므로, 코드의 가독성이 높아집니다.
*   **순환 참조 방지**: 생성자 주입을 사용할 경우, Bean A와 B가 서로를 필요로 하는 순환 참조가 발생하면 애플리케이션 시작 시점에 오류가 발생하여 문제를 즉시 발견하고 해결할 수 있습니다.

### 6.2. 순환 의존성 피하기

순환 의존성(Circular Dependency)은 두 개 이상의 Bean이 서로를 의존하는 상황을 말합니다. 이는 설계상의 문제를 나타내는 신호일 수 있으며, 코드의 복잡성을 증가시키고 테스트를 어렵게 만듭니다. 대부분의 경우, 책임을 분리하여 제3의 클래스로 옮기는 리팩토링을 통해 순환 의존성을 해결할 수 있습니다. 불가피한 경우, 수정자(setter) 주입을 사용하면 순환 참조 문제를 해결할 수 있지만, 이는 최후의 수단으로 고려해야 합니다.

### 6.3. 싱글톤 빈과 상태 관리

싱글톤 Bean은 애플리케이션 전체에서 단 하나의 인스턴스만 존재하므로, 여러 스레드에서 동시에 접근할 수 있습니다. 만약 싱글톤 Bean이 변경 가능한 상태(예: 멤버 변수)를 가지고 있다면, 동시성(concurrency) 문제가 발생할 수 있습니다. 싱글톤 Bean은 가급적 상태를 가지지 않도록(stateless) 설계하는 것이 가장 좋습니다. 상태가 꼭 필요하다면 `ThreadLocal`을 사용하거나, 동기화(synchronization) 처리를 신중하게 구현해야 합니다.

### 6.4. `prototype` 빈의 생명주기 이해

`prototype` 스코프의 Bean은 컨테이너가 생성하고 의존성을 주입한 후에는 더 이상 관리하지 않습니다. 따라서 `@Destroy`나 `DisposableBean`과 같은 소멸 관련 콜백이 **호출되지 않습니다.** `prototype` Bean이 데이터베이스 커넥션과 같은 중요한 리소스를 점유하고 있다면, 해당 리소스를 해제하는 로직을 개발자가 직접 호출해야 합니다.

### 6.5. Activity와 Service 계층의 역할 분리

웹 요청이나 CLI 명령을 수신하는 `*Activity` 클래스와 핵심 비즈니스 로직을 수행하는 `*Service` / `*Dao` Bean의 책임을 명확히 분리하는 것이 좋습니다.

*   **`*Activity` 계층**: 요청 경로 매핑(`@RequestToGet`, `@RequestToPost`), 파라미터 바인딩 및 필수값 검증(`@NonNull`, `@Format`), 응답 형식 지정(`@Dispatch`, `@Transform`, `RestResponse`) 등 **입출력 어댑터와의 접점** 역할에 집중합니다.
*   **`*Service` / `*Dao` 계층**: 도메인 규칙, 트랜잭션 처리, 외부 연동 등 핵심 비즈니스 로직을 순수한 POJO 서비스로 구현합니다. 이렇게 계층을 분리해 두면 동일한 비즈니스 로직을 웹(Servlet, Netty, Undertow), CLI 셸, 스케줄러, 데몬 환경에서 코드 중복 없이 재사용할 수 있고 단위 테스트 작성도 훨씬 수월해집니다.

### 6.6. 선택적 AOP와 요청 생명주기 AOP의 구분 활용

Aspectran의 두 가지 AOP 모델을 목적에 맞게 구분하여 사용하면 성능과 구조적 명확성을 모두 얻을 수 있습니다.

*   **메서드 단위 횡단 관심사**: 트랜잭션이나 실행 시간 측정처럼 특정 서비스 메서드에만 적용해야 하는 부가 기능은 `@Advisable`(또는 `@Transactional` 등 `@Advisable` 기반 어노테이션)과 포인트컷을 조합해 필요한 Bean에만 선택적으로 프록시를 적용합니다.
*   **요청 전체 흐름 횡단 관심사**: 전역 보안 응답 헤더 주입, 공통 인코딩/뷰 설정, 인증·인가 검사, 글로벌 예외 처리처럼 요청 파이프라인 전반에 걸쳐 동작해야 하는 기능은 `<aspect>`의 Activity 생명주기 어드바이스(`before`, `after`, `thrown`, `finally`)로 구성하는 것이 간결하고 효율적입니다.

### 6.7. `@Transactional`과 트랜잭션 경계 설계

데이터베이스 트랜잭션은 컨트롤러(`*Activity`)나 뷰 렌더링 단계까지 끌고 가지 말고, 서비스 계층(`*Service`)의 작업 단위에 맞춰 명확하게 경계를 설정해야 합니다.

*   **선언적·프로그래밍 방식 선택**: 일반적인 CRUD 비즈니스 메서드에는 `@Transactional` 어노테이션을 사용하고, 한 메서드 내에서 조건부로 `REQUIRES_NEW` 등 세밀한 전파 제어(`TransactionPropagation`)나 부분 롤백이 필요할 때는 `SqlSessionTransactionTemplate` 또는 `JpaTransactionTemplate`을 활용하세요.
*   **읽기 전용 최적화**: 단순 조회 메서드에는 `readOnly = true`(또는 `@Hint(type = "transactional", value = "readOnly: true")`)를 명시하면 Read-Write 분리 환경에서 리플리카 데이터소스로 라우팅하거나 불필요한 쓰기·커밋 비용을 줄이는 데 유리합니다.

### 6.8. 비동기(`@Async`) 및 백그라운드 작업 설계

*   **필요한 데이터만 인자로 전달**: `@Async` 메서드는 호출자 요청의 생명주기와 분리된 별도 워커 스레드에서 실행되므로 `request` 스코프 빈이나 요청 객체에 직접 접근할 수 없습니다. 요청 파라미터, 헤더, 사용자 식별 정보 등은 비동기 메서드를 호출하기 전에 미리 추출하여 값 또는 DTO 형태로 전달하세요.
*   **스레드 중첩 생성 지양 및 `InstantActivitySupport` 활용**: `@Async` 메서드 내부에서 또다시 별도 스레드 풀(`CompletableFuture.supplyAsync()` 등)을 생성하면 Aspectran 컨텍스트가 전파되지 않습니다. `@Async` 메서드 내부는 동기적으로 실행한 뒤 `CompletableFuture.completedFuture(...)`로 감싸 반환하고, 스케줄러나 독립 백그라운드 스레드에서 `Activity` 컨텍스트와 트랜잭션을 열어야 할 때는 `InstantActivitySupport.executeInActivity(...)` 또는 `executeInNewActivity(...)`를 사용하세요.

### 6.9. 무상태(Stateless) API와 세션 스코프의 신중한 사용

*   **불필요한 세션 생성 방지**: REST API나 외부 연동 엔드포인트처럼 상태 유지가 필요 없는 경로에서는 `@Scope("session")` 빈을 주입하거나 세션을 강제로 생성(`getId(true)`, `getAdaptee(true)`)하지 않는 것이 좋습니다. 세션이 이미 있을 때만 값을 읽어야 하는 경우에는 `SessionAdapter.getId()`, `SessionAdapter.getAdaptee()`, `Translet.getSessionAdaptee()`가 세션 부재 시 `null`을 반환한다는 점을 활용해 불필요한 세션 생성과 `Set-Cookie` 헤더 발급을 피하세요.
*   **클러스터 세션 저장 시 직렬화 고려**: 파일(`FileSessionStore`)이나 Redis(`LettuceSessionStore`) 기반 분산 세션을 사용하는 환경에서는 세션에 저장하는 객체가 직렬화 가능(`Serializable`)해야 하며, 크기 또한 가급적 작게 유지해야 합니다. 영속화할 필요가 없는 로컬 임시 상태는 `NonPersistent`로 구분하면 네트워크·디스크 I/O 부하를 크게 줄일 수 있습니다.

### 6.10. 프로필과 외부 프로퍼티를 활용한 환경 분리

개발(`dev`), 스테이징, 운영(`prod`) 환경에 따라 달라지는 설정을 코드 내 조건문(`if`)으로 분기하지 말고 Aspectran의 선언적 메커니즘을 활용하세요.

*   **환경별 설정 분리**: DB 연결 정보, 외부 API 타임아웃(`RestHttpClientBuilder`), 로깅 레벨(`logging.profiles`), 정적 에셋이나 리소스 경로는 `profile` 속성(`@Profile`, `<append profile="...">`)과 `%{...}` 프로퍼티 치환으로 분리하고, 운영 실행 시에는 JVM 옵션 `-Daspectran.profiles.active=prod`로 전환하세요.
*   **민감 정보 보호 및 운영 권장값**: 운영 환경의 데이터베이스 비밀번호, API 키, 암호화 패스워드는 설정 파일에 평문으로 두지 말고 PBE 암호화(`ENC(...)`)나 외부 환경 변수로 주입하며, 운영 서버에서는 불필요한 파일 감시를 막기 위해 `context.autoReload.enabled`를 `false`로 설정하는 것을 권장합니다.

### 6.11. `@AspectranTest`를 활용한 빠른 검증

애플리케이션 변경 사항을 확인하기 위해 매번 전체 웹 서버나 데몬을 구동하기보다, `aspectran-test`의 `@AspectranTest`와 `ActivityTester`를 활용해 핵심 빈 구성, Translet 라우팅, AOP 및 트랜잭션 동작, 쿼리 실행 횟수(N+1 여부)를 JUnit 5 테스트로 검증하면 개발 주기를 단축하고 회귀 오류를 사전에 방지할 수 있습니다.

## 7. 문제 해결 및 디버깅

Aspectran 애플리케이션을 개발하고 운영하는 과정에서 발생할 수 있는 문제를 신속하게 진단하고 해결하기 위한 주요 도구와 트러블슈팅 가이드입니다.

### 7.1. 로깅을 활용한 진단 및 런타임 제어

Aspectran은 SLF4J와 Logback을 기반으로 하되, `aspectran-logging` 모듈을 통해 `logback.xml` 없이도 `aspectran-config.apon`의 `logging:` 블록만으로 로깅 시스템을 제어할 수 있는 Zero-XML 로깅 구성을 지원합니다.

*   **콘솔 디버그 출력 즉시 활성화**: 운영 환경에서는 `logging.console: false`로 파일 출력만 유지하고, 로컬 개발이나 장애 재현 시에는 실행 스크립트에 디버그 플래그(`shell.sh --debug`, `daemon.sh --debug`)를 전달하거나 JVM 옵션 `-Daspectran.logging.console=true`를 지정하면 별도 설정 수정 없이 즉시 콘솔에 `DEBUG` 이상 로그를 출력할 수 있습니다.
*   **기동 초기 로그 보존**: 애플리케이션 초기화 중에 로그 디렉터리나 프로필이 확정되기 전 발생한 로그도 유실되지 않고 설정 완료 시 최종 로그 파일로 함께 기록됩니다. 기동 중 치명적 오류로 초기화가 중단되더라도 초기 로그가 표준 오류(`System.err`)로 출력되므로 부팅 실패 원인을 추적할 수 있습니다.
*   **채널별 로그 파일 분리 확인**:
    *   **기본 애플리케이션 로그**: `${logsDir}/${LOGGING_GROUP}.log`
    *   **스케줄러 로그**: `${logsDir}/${LOGGING_GROUP}-scheduler.log` (`com.aspectran.core.scheduler.activity` 로거)
    *   **웹 액세스 로그**: `${logsDir}/${LOGGING_GROUP}-access.log` (Undertow/Netty/Jetty 액세스 로거)
*   **프로필별 로그 레벨 및 `<aspectranProfile>` 활용**: `aspectran-config.apon`의 `logging.profiles` 블록을 사용하면 `dev` 환경에서만 특정 패키지나 SQL 매퍼를 `debug`/`trace`로 낮추고 `prod` 환경에서는 `info`로 유지할 수 있습니다. 외부 Logback XML(`logging.config`)을 사용하는 경우에도 `<aspectranProfile name="...">` 조건부 블록으로 동일한 분기 구성이 가능합니다.
*   **재시작 없는 런타임 동적 로그 제어 (`log` 명령어)**: `aspectran-shell`이나 `aspectran-daemon`에 내장 `LogCommand`(`com.aspectran.shell.command.builtins.LogCommand` / `com.aspectran.daemon.command.builtins.LogCommand`)가 등록되어 있다면, 애플리케이션을 재시작하지 않고도 런타임 중 로거 상태를 조회하고 레벨을 즉시 변경·복원할 수 있습니다.

```shell
# 현재 로깅 엔진 모드, 로그 디렉터리, 활성 앱펜더 확인
aspectran> log status

# 설정된 로거 목록 조회 (-la 또는 list-all 사용 시 상속 로거 포함 전체 조회)
aspectran> log list com.example
aspectran> log -la com.example

# 특정 로거의 초기(Initial) / 설정(Configured) / 유효(Effective) 레벨 조회 및 변경·초기값 복원
aspectran> log get com.example.order
aspectran> log set com.example.order trace
aspectran> log set com.example.order inherit
aspectran> log reset com.example.order

# 특정 컨텍스트/로깅 그룹(LOGGING_GROUP)에 한정하여 디버그 레벨 오버라이드 적용 및 해제
aspectran> log group set jpetstore com.example.jpetstore.mapper trace
aspectran> log group reset jpetstore
```

멀티 컨텍스트 웹 환경이나 비동기 스레드에서 로그가 섞일 때는 `LoggingGroupHelper.scope("groupName")` 블록을 활용하면 해당 작업의 로그만 별도 그룹 파일로 분리할 수 있습니다. 자세한 내용은 [Aspectran 로깅 구성 가이드](https://aspectran.com/ko/docs/guides/aspectran-logging/) 및 [Aspectran 로깅 메커니즘](/ko/docs/mechanisms/aspectran-logging-mechanism/) 문서를 참고하세요.

### 7.2. 내장 진단 도구 및 관측 유틸리티 활용

로깅 외에도 Aspectran이 기본 제공하는 셸·데몬 진단 명령어와 영속성 관측 유틸리티를 활용하면 설정 오류나 런타임 병목을 빠르게 찾아낼 수 있습니다.

*   **Shell 및 Daemon 내장 검사 명령어**:
    *   **Translet 매핑 확인 (`translet`)**: `translet -l` (또는 비노출 포함 `translet -la`)로 현재 등록된 모든 Translet 경로와 HTTP 메서드를 검색하고, `translet -d <translet_name>`으로 실제 적용된 액션, 변환·디스패치 응답, 예외 처리 규칙을 확인할 수 있습니다.
    *   **AOP 애스펙트 확인 (`aspect`)**: `aspect -l` 및 `aspect -d <aspect_id>`로 포인트컷 패턴과 실행 순서를 점검할 수 있으며, 문제 원인 파악을 위해 런타임 중 `aspect -disable <aspect_id>` / `aspect -enable <aspect_id>`로 특정 애스펙트를 일시 비활성화해 볼 수 있습니다.
    *   **스케줄러 및 환경 점검 (`job`, `sysinfo`, `verbose`)**: `job -l`로 등록된 스케줄 잡 상태를 조회하고, `sysinfo -props`, `sysinfo -cp`, `sysinfo -mem`으로 JVM 시스템 프로퍼티·클래스패스·메모리 사용량을 확인합니다. 셸에서 `verbose on`을 켜면 명령 실행 시 상세 실행 결과와 메타데이터를 함께 확인할 수 있습니다. (`daemon` 환경에서는 `component` 명령으로 동일한 규칙 조회·제어를 지원합니다.)
*   **데이터베이스 쿼리 모니터링 및 헬스 체크 (`with-mybatis`, `with-jpa`)**:
    *   **N+1 및 슬로우 쿼리 진단**: `with-mybatis`의 `MyBatisQueryMonitor` / `MyBatisQueryMonitorInterceptor`(`DEBUG` 레벨에서 SQL 명령 유형, 스테이트먼트 ID, 소요 시간 출력 및 임계치 초과 시 `WARN` 로깅)와 `with-jpa`의 `JpaQueryMonitor` / `JpaQueryStatistics`를 활용하면 요청 또는 테스트 단위로 실행된 SQL 횟수와 누적 소요 시간을 계측하여 N+1 쿼리나 슬로우 쿼리를 조기에 발견할 수 있습니다.
    *   **연결 상태 검증**: `MyBatisHealthCheck`와 `JpaHealthCheck`(`SELECT 1` 검증 및 런타임 통계 조회)를 통해 데이터소스 연결 상태나 풀 이상 여부를 즉시 점검할 수 있습니다.

### 7.3. 자주 발생하는 예외 및 오류 해결 가이드

#### 1) IoC, DI 및 빈 스코프 관련 예외

*   **`NoSuchBeanException`**: 요청한 ID 또는 타입의 Bean을 컨테이너에서 찾을 수 없을 때 발생합니다.
    *   클래스에 `@Component` 또는 `@Bean` 어노테이션이 올바르게 선언되었는지 확인하세요.
    *   `aspectran-config.apon`의 `context.scan` 또는 XML 규칙의 `<bean scan="...">`에 해당 Bean이 속한 패키지가 포함되어 있는지 점검하세요.
    *   `@Profile`이나 `<beans profile="...">` 조건으로 인해 현재 활성 프로필에서 해당 Bean 등록이 제외된 것은 아닌지 확인하세요.
*   **`NoUniqueBeanException`**: 동일한 타입의 Bean이 2개 이상 등록되어 있어 단일 의존성으로 결정할 수 없을 때 발생합니다.
    *   주입 지점에 `@Qualifier("beanId")`를 지정해 특정 Bean을 선택하거나, `List<T>`, `Set<T>`, `Map<String, T>` 형태의 다중 빈 컬렉션 주입으로 전환하세요.
*   **`BeanCreationException`**: Bean 인스턴스 생성, 의존성 주입, 또는 `@Initialize` / `InitializableBean` 초기화 과정에서 예외가 발생했거나 순환 참조가 있을 때 발생합니다.
    *   스택 트레이스의 원인 예외(Root Cause)와 생성자 간 순환 의존 여부를 확인하고, 순환 참조가 발견되면 책임을 분리해 단방향 의존 구조로 리팩토링하세요.
*   **`UnsupportedBeanScopeException`**: 현재 실행 환경에서 해당 Bean의 스코프(`request` 또는 `session`)를 사용할 수 없을 때 발생합니다.
    *   대표적으로 `@Async` 메서드 내부나 HTTP 요청 스레드 외부에서 `REQUEST` 스코프 빈에 접근할 때 발생합니다. `@Async` 메서드는 호출자 요청의 생명주기와 분리된 백그라운드 스레드에서 실행되므로 `SESSION` 스코프 빈은 공유할 수 있어도 `REQUEST` 스코프 빈에는 접근할 수 없습니다. 비동기 작업에 필요한 요청 파라미터나 헤더 값은 `@Async` 메서드를 호출하기 전에 미리 추출해 인자로 전달해야 합니다.

#### 2) 요청 매핑, 파라미터 바인딩, 비동기 및 타임아웃 관련 예외

*   **`TransletNotFoundException` / `RequestMethodNotAllowedException`**: 요청 경로 또는 HTTP 메서드에 매칭되는 Translet 규칙이 없을 때 발생합니다.
    *   `@RequestToGet`, `@RequestToPost` 등의 HTTP 메서드 제약과 URI 경로 패턴(선행/후행 슬래시, 경로 변수 `${...}`)이 일치하는지 확인하고, `translet -l` 명령으로 실제 등록된 Translet 목록을 점검하세요.
*   **`ParameterBindingException` / `MissingMandatoryParametersException`**: 액션 메서드의 인자 바인딩에 실패했거나 `@NonNull` 필수 파라미터가 전달되지 않았을 때 발생합니다.
    *   메서드 파라미터 이름 자동 매핑을 위해 컴파일 시 `-parameters` 옵션(`pom.xml`의 `<maven.compiler.parameters>true</maven.compiler.parameters>`)이 활성화되어 있는지 반드시 확인하세요.
    *   날짜·숫자 등 커스텀 형식을 바인딩하는 경우 `@Format` 패턴이나 `TypeConverter` 등록 여부를 점검하세요.
*   **`NoActivityStateException`**: 현재 스레드에 활성 `Activity` 컨텍스트가 없을 때 발생합니다.
    *   주로 `@Async` 메서드 내부에서 `CompletableFuture.supplyAsync()`처럼 별도 스레드 풀을 생성해 프레임워크 자원(`Translet`, `SessionAdapter`, 트랜잭션 어드바이스 등)에 접근하거나, 스케줄러·리스너 등 일반 요청 스레드 외부에서 실행할 때 발생합니다.
    *   `@Async` 메서드 내부에서는 작업을 동기적으로 수행해 `CompletableFuture.completedFuture(...)`로 반환하고, 요청 스레드 외부의 백그라운드 스레드에서 `Activity` 컨텍스트나 트랜잭션이 필요할 때는 `InstantActivitySupport.executeInActivity(...)` 또는 `executeInNewActivity(...)`를 사용하세요.
*   **`ActivityTimeoutException`**: `TransletRule.timeout` 또는 `@Request*(timeout = ...)`에 설정된 제한 시간을 초과해 요청 실행이 강제 종료되었을 때 발생합니다.
    *   타임아웃 발생 시 정상 후처리는 중단되고 예외 처리 및 자원 정리(`thrown`/`finally`)가 수행되어 트랜잭션 롤백과 리소스 해제가 이루어집니다. 외부 API 지연이나 대량 처리로 인해 타임아웃이 잦다면 `RestHttpClientBuilder` 타임아웃을 점검하거나 `StreamingResponse`(SSE) 및 비동기 백그라운드 처리로 분리하세요.
*   **무상태(Stateless) API에서 의도치 않게 HTTP 세션이 생성되는 문제**:
    *   `SessionAdapter.getId()`, `SessionAdapter.getAdaptee()`, `Translet.getSessionAdaptee()`는 활성 세션이 없을 때 새로 생성하지 않고 `null`을 반환합니다. 세션 존재 여부 확인이나 읽기 전용 조회에서는 인자가 없는 기본 메서드를 사용하고, 꼭 세션 생성이 필요할 때만 `getId(true)` / `getAdaptee(true)` / `getSessionAdaptee(true)`를 호출하세요.
    *   `@Scope("session")` 빈에 접근하거나 세션에 직접 속성을 기록하면 새 세션이 생성되므로, 무상태 API 경로에서는 세션 스코프 빈 참조를 피해야 합니다.

#### 3) 설정 파싱, 인코딩 및 리소스 로딩 관련 문제

*   **`AponParseException` / `IllegalRuleException` / `BeanReferenceException`**: XML 또는 APON 설정 파일의 문법 오류, 잘못된 규칙 구조, 존재하지 않는 빈·포인트컷 참조 시 발생합니다.
    *   예외 메시지에 표시된 파일 경로와 줄 번호(line/column)를 확인해 오타나 누락된 태그·괄호를 수정하세요.
*   **`.properties` 파일의 한글/다국어 문자 깨짐**: `PropertiesLoaderUtils`는 기본 인코딩으로 `UTF-8`을 사용합니다. 만약 `ISO-8859-1`로 인코딩된 레거시 `.properties` 파일을 읽어야 한다면 `-Daspectran.properties.encoding=ISO-8859-1` 시스템 프로퍼티를 지정하거나 로드 호출 시 인코딩을 명시하세요.
*   **리소스 자동 리로드(`autoReload`) 미동작**: 개발 중 클래스나 XML 변경이 자동 반영되지 않는다면 `aspectran-config.apon`의 `context.resources` 경로에 해당 클래스/리소스 디렉터리가 포함되어 있는지, `context.autoReload.enabled`가 `true`인지 확인하세요. 운영 환경에서는 불필요한 파일 스캔과 컨텍스트 재시작을 막기 위해 `autoReload.enabled: false`로 유지하는 것이 권장됩니다.

## 8. 참고 문서

이 가이드가 Aspectran을 사용하는 데 도움이 되기를 바랍니다. 각 주제에 대한 더 상세한 정보는 아래 문서들을 참고하십시오.

*   [Aspectran 개요](https://aspectran.com/ko/docs/guides/aspectran-overview/)
*   [Aspectran 기본 구성 가이드](https://aspectran.com/ko/docs/guides/aspectran-configuration/)
*   [Aspectran XML 구성 가이드](https://aspectran.com/ko/docs/guides/aspectran-xml-configuration/)
*   [Aspectran 규칙 파일 명명 규칙](https://aspectran.com/ko/docs/guides/aspectran-rule-file-naming/)
*   [Aspectran 로깅 구성 가이드](https://aspectran.com/ko/docs/guides/aspectran-logging/)
*   [Aspectran 프로퍼티 구성 및 활용](https://aspectran.com/ko/docs/guides/aspectran-properties/)
*   [Aspectran 와일드카드 패턴 매칭 가이드](https://aspectran.com/ko/docs/guides/aspectran-wildcard-matching/)
*   [Aspectran Beans](https://aspectran.com/ko/docs/guides/aspectran-beans/)
*   [Aspectran AOP: 기능과 아키텍처](https://aspectran.com/ko/docs/guides/aspectran-aop/)
*   [Aspectran의 대표 얼굴: Translet 이해하기](https://aspectran.com/ko/docs/guides/aspectran-translet/)
*   [Aspectran Translet 실용 가이드](https://aspectran.com/ko/docs/guides/practical-guide-to-translets/)
*   [Aspectran의 표준 REST 응답 처리 가이드](https://aspectran.com/ko/docs/guides/practical-guide-to-rest-response/)
*   [Aspectran SSE (Server-Sent Events) 가이드](https://aspectran.com/ko/docs/guides/aspectran-sse-guide/)
*   [Aspectran Hint 메커니즘 가이드](https://aspectran.com/ko/docs/guides/aspectran-hint-mechanism/)
*   [Aspectran Session Manager 가이드](https://aspectran.com/ko/docs/guides/aspectran-session-manager/)
*   [Aspectran Scheduler: Translet을 이용한 작업 자동화](https://aspectran.com/ko/docs/guides/aspectran-scheduler/)
*   [Aspectran 뷰(View) 기술](https://aspectran.com/ko/docs/guides/aspectran-view-technologies/)
*   [Aspectran Profiles](https://aspectran.com/ko/docs/guides/aspectran-profiles/)
*   [Aspectran에서의 MyBatis 트랜잭션 관리 가이드](https://aspectran.com/ko/docs/guides/aspectran-mybatis-transaction-management/)
*   [Aspectran에서의 JPA 트랜잭션 관리 가이드](https://aspectran.com/ko/docs/guides/aspectran-jpa-transaction-management/)
*   [커스텀 TypeConverter 실용 가이드](https://aspectran.com/ko/docs/guides/practical-guide-to-type-converter/)
*   [AsEL(Aspectran Expression Language) 소개](https://aspectran.com/ko/docs/guides/introduce-asel/)
*   [APON(Aspectran Parameters Object Notation) 소개](https://aspectran.com/ko/docs/guides/introduce-apon/)
*   [Aspectran JSON 유틸리티 가이드](https://aspectran.com/ko/docs/guides/aspectran-json-guide/)
