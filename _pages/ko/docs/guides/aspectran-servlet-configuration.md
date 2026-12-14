---
title: 서블릿 기반 웹 애플리케이션 구성
subheadline: 핵심 가이드
---

전통적인 Jakarta Servlet 컨테이너(Apache Tomcat, Jetty, WildFly 등) 환경에 WAR 파일 형태로 배포하여 Aspectran을 서블릿으로 구동하는 방법을 안내합니다.

> 💡 **참고**\
> Aspectran은 Netty·Undertow·Jetty 기반의 자체 임베디드 서버 구동을 기본으로 지향합니다. 이 문서는 기존 레거시 서블릿 컨테이너 인프라나 서블릿 필터 생태계와의 호환성이 필요한 경우를 위한 `aspectran-web-servlet` 연동 가이드입니다. `aspectran-config.apon`의 전체 구성 옵션은 [Aspectran 기본 구성 가이드](/ko/docs/guides/aspectran-configuration/)를 참고하세요.

## 1. 서블릿 컨테이너 호환성 및 의존성

### 1.1. 호환 스펙

Aspectran 9.9.0부터는 최소 런타임 버전으로 Java 21 이상을 필요로 하며, **Jakarta EE 11** 스펙을 기반으로 동작합니다. (Aspectran 9.0 ~ 9.8 버전은 Jakarta EE 10 / Servlet 6.0 · JSP 3.1 기준입니다.)

| 구분 | 지원 버전 (Aspectran 9.9.0+) |
| :--- | :--- |
| **Java** | Java 21 이상 |
| **Jakarta Servlet** | 6.1 |
| **Jakarta Server Pages (JSP)** | 4.0 |
| **Jakarta WebSocket** | 2.2 |

### 1.2. Maven 의존성 추가

서블릿 컨테이너 기반 프로젝트의 `pom.xml`에 `aspectran-web-servlet` 의존성을 추가합니다. 서블릿 API는 런타임 WAS가 제공하므로 `provided` 스코프로 지정합니다.

```xml
<dependencies>
    <dependency>
        <groupId>com.aspectran</groupId>
        <artifactId>aspectran-web-servlet</artifactId>
        <version>${aspectran.version}</version>
    </dependency>
    <dependency>
        <groupId>jakarta.servlet</groupId>
        <artifactId>jakarta.servlet-api</artifactId>
        <version>6.1.0</version>
        <scope>provided</scope>
    </dependency>
</dependencies>
```

## 2. `web.xml` 기본 구성

`web.xml` 배포 서술자(Deployment Descriptor)에 Aspectran의 생명주기 리스너(`WebServiceListener`)와 프론트 컨트롤러 서블릿(`WebActivityServlet`)을 등록합니다.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<web-app xmlns="https://jakarta.ee/xml/ns/jakartaee"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="https://jakarta.ee/xml/ns/jakartaee https://jakarta.ee/xml/ns/jakartaee/web-app_6_1.xsd"
         version="6.1">

    <display-name>my-web-app</display-name>

    <!-- (1) Aspectran 설정 파일 경로 지정 -->
    <context-param>
        <param-name>aspectran:config</param-name>
        <param-value>classpath:config/aspectran-config.apon</param-value>
    </context-param>

    <!-- (2) Aspectran 루트 WebService를 시작하고 종료하는 리스너 -->
    <listener>
        <listener-class>com.aspectran.web.servlet.listener.WebServiceListener</listener-class>
    </listener>

    <!-- (3) 모든 웹 요청을 처리할 Aspectran의 메인 서블릿 -->
    <servlet>
        <servlet-name>web-activity-servlet</servlet-name>
        <servlet-class>com.aspectran.web.servlet.WebActivityServlet</servlet-class>
        <load-on-startup>1</load-on-startup>
        <async-supported>true</async-supported>
    </servlet>
    <servlet-mapping>
        <servlet-name>web-activity-servlet</servlet-name>
        <url-pattern>/</url-pattern>
    </servlet-mapping>

</web-app>
```

### 2.1. `WebServiceListener`와 `WebActivityServlet` 조합 방식

*   **`WebServiceListener` + `WebActivityServlet` (표준 구성)**:
    `WebServiceListener`가 서블릿 컨텍스트 초기화 시점에 `aspectran:config` 컨텍스트 파라미터를 읽어 루트 `WebService`를 생성·시작하고, 컨텍스트 종료 시 안전하게 정리합니다. `WebActivityServlet`은 컨텍스트에 이미 생성된 루트 `WebService`를 찾아 요청을 위임합니다.
*   **`WebActivityServlet` 단독 구성**:
    `WebServiceListener`를 등록하지 않고 `WebActivityServlet`만 등록한 경우, 서블릿 초기화 시점에 루트 `WebService`가 없으면 `WebActivityServlet`이 스스로 `WebService`를 생성·구동합니다.
*   **다중 서블릿 및 계층 분리**:
    서블릿(`<servlet>`)에 자체 `<init-param>`으로 `aspectran:config`를 지정하면, 루트 `WebService`를 부모 서비스로 삼는 독립적인 자식 `WebService`가 서블릿별로 생성됩니다. 일반 요청용 서블릿과 관리자 전용 서블릿 등을 격리해야 할 때 유용합니다.

### 2.2. 비동기 처리 지원 (`<async-supported>true</async-supported>`)

`@Request(async = true)` 비동기 트랜슬렛 실행, 요청 실행 타임아웃(`timeout`), 또는 Server-Sent Events(SSE) 스트리밍을 사용하려면 반드시 `<servlet>`(및 요청 경로에 걸리는 모든 `<filter>`)에 `<async-supported>true</async-supported>`를 선언해야 합니다. 이 설정이 누락되면 서블릿 컨테이너 비동기 모드와 타임아웃 제어가 무시됩니다.

## 3. `aspectran:config` 설정과 서블릿 특화 옵션

### 3.1. `aspectran:config` 지정 방법

`aspectran:config` 파라미터는 `<context-param>`(루트 서비스용) 또는 `<servlet>`의 `<init-param>`(서블릿별 서비스용)에 지정할 수 있으며, 다음 3가지 형식을 지원합니다. 설정 내용은 [APON(Aspectran Parameters Object Notation)](/ko/docs/guides/introduce-apon/) 형식으로 작성합니다.

1.  **클래스패스 리소스 (`classpath:`) — 권장**:
    `src/main/resources` 등 클래스패스 루트를 기준으로 APON 설정 파일을 로드합니다.
    ```xml
    <context-param>
        <param-name>aspectran:config</param-name>
        <param-value>classpath:config/aspectran-config.apon</param-value>
    </context-param>
    ```
2.  **웹 애플리케이션 디렉토리 파일 (`file:`)**:
    `ServletContext.getRealPath(...)`를 이용해 웹 애플리케이션 루트 기준의 파일을 로드합니다.
    ```xml
    <context-param>
        <param-name>aspectran:config</param-name>
        <param-value>file:/WEB-INF/config/aspectran-config.apon</param-value>
    </context-param>
    ```
    > ⚠️ **주의**\
    > WAR 파일을 압축 해제(Unpack)하지 않고 아카이브 상태로 직접 실행하는 서블릿 컨테이너에서는 `ServletContext.getRealPath()`가 `null`을 반환하여 `file:` 경로 로딩이 실패할 수 있습니다. 이런 환경에서는 `classpath:` 사용을 권장합니다.
3.  **인라인 APON 텍스트 직접 작성**:
    `classpath:`나 `file:` 접두사 없이 APON 텍스트를 직접 입력할 수도 있습니다. 간단한 설정이나 테스트 구성 시 별도 파일 없이 즉시 적용할 때 편리합니다.
    ```xml
    <context-param>
        <param-name>aspectran:config</param-name>
        <param-value>
            context: {
                rules: classpath:config/app-rules.xml
                scan: [
                    com.example.app
                ]
            }
        </param-value>
    </context-param>
    ```

### 3.2. 서블릿 환경에서 주로 활용하는 `web` 섹션 설정

`aspectran-config.apon`의 `system`, `context`, `scheduler` 등 공통 설정은 [Aspectran 기본 구성 가이드](/ko/docs/guides/aspectran-configuration/)와 동일하게 적용됩니다. 아래 예시는 서블릿 컨테이너 환경에서 자주 조정하는 `web` 섹션 중심의 구성입니다.

```apon
context: {
    rules: classpath:config/app-rules.xml
    scan: [
        com.example.app
    ]
    autoReload: {
        reloadMode: soft
        scanIntervalSeconds: 5
        enabled: false
    }
}
web: {
    uriDecoding: utf-8
    trailingSlashRedirect: true
    legacyHeadHandling: true
    proxyAddressForwarding: false
    acceptable: {
        +: /**
        -: /assets/**
        -: /favicon.ico
    }
}
```

*   **`web.acceptable`**: `WebActivityServlet`이 처리할 요청 URI 패턴(`+:`)과 제외할 패턴(`-:`)을 위에서 아래로 순차 평가합니다. 위 예시는 모든 요청(`/**`)을 처리하되 `/assets/**`와 `/favicon.ico`는 Aspectran을 거치지 않고 곧바로 컨테이너의 기본 서블릿으로 넘깁니다.
*   **`web.defaultServletName`**: 기본 서블릿 이름을 명시적으로 지정합니다. 별도 지정이 없으면 컨테이너의 기본 서블릿을 자동 감지하며, `none`으로 지정하면 기본 서블릿 위임을 비활성화합니다.
*   **`web.sse.asyncHeartbeat`**: 서블릿 컨테이너의 블로킹 `OutputStream` 쓰기가 공유 SSE 하트비트 스케줄러 스레드를 지연시키는 것을 막기 위해, 서블릿 런타임에서는 기본값이 `true`(가상 스레드 비동기 디스패치)로 동작합니다.

### 3.3. 정적 리소스 처리와 기본 서블릿 자동 감지 (`DefaultServletHttpRequestHandler`)

`<url-pattern>/</url-pattern>`으로 `WebActivityServlet`을 매핑하면 정적 리소스 요청도 Aspectran으로 들어옵니다. Aspectran은 다음 두 가지 경우에 `DefaultServletHttpRequestHandler`를 통해 컨테이너의 기본 서블릿으로 요청을 안전하게 위임합니다.

1.  요청 URI가 `web.acceptable` 규칙에서 제외된 경우 (`-: /assets/**` 등)
2.  매칭되는 Translet 규칙을 찾지 못한 경우 (`TransletNotFoundException`)

`DefaultServletHttpRequestHandler`는 별도 설정이 없어도 구동 시 아래 서블릿 이름을 순서대로 탐색해 컨테이너의 기본 서블릿을 자동 감지합니다:

*   `default`: Apache Tomcat, Jetty, Undertow, JBoss/WildFly, GlassFish
*   `resin-file`: Resin
*   `FileServlet`: Oracle WebLogic
*   `SimpleFileServlet`: IBM WebSphere
*   `_ah_default`: Google App Engine
*   `WorkerServlet`: JEUS
*   `Piranha Default Servlet`: Piranha

만약 정적 리소스까지 모두 Aspectran Translet으로 직접 서빙하거나 기본 서블릿 위임 없이 즉시 404를 반환하려면 `web.defaultServletName: none`으로 설정하면 됩니다.

## 4. 서블릿 전용 보안 서블릿 및 필터

`aspectran-web-servlet` 모듈은 서블릿 환경에서 유용하게 사용할 수 있는 전용 서블릿과 필터를 기본 제공합니다.

### 4.1. 특정 IP 접근 제한 서블릿 (`SpecificIPAllowedWebActivityServlet`)

`WebActivityServlet`을 상속하여 지정된 IP 대역의 클라이언트만 접근을 허용하는 보안 서블릿입니다. 관리자 콘솔이나 내부 API 전용 서블릿을 분리할 때 유용합니다.

*   `allowedAddresses`: 허용할 IP 목록(쉼표 구분). 단일 IP, 옥텟 와일드카드(`192.168.1.*`), CIDR 표기법(`192.168.0.0/24`)을 모두 지원합니다.
*   `trustedProxies`: `web.proxyAddressForwarding: true` 환경에서 신뢰할 수 있는 리버스 프록시 IP 목록을 지정합니다. 실제 소켓 원격 IP가 `trustedProxies`에 속할 때만 `X-Forwarded-For` 헤더를 신뢰하고, 그 외 직접 접속 요청은 헤더를 무시하여 IP 스푸핑을 방어합니다.

```xml
<servlet>
    <servlet-name>admin-activity-servlet</servlet-name>
    <servlet-class>com.aspectran.web.servlet.SpecificIPAllowedWebActivityServlet</servlet-class>
    <init-param>
        <param-name>aspectran:config</param-name>
        <param-value>classpath:config/admin-config.apon</param-value>
    </init-param>
    <init-param>
        <param-name>allowedAddresses</param-name>
        <param-value>127.0.0.1, ::1, 10.0.0.0/8, 192.168.1.*</param-value>
    </init-param>
    <init-param>
        <param-name>trustedProxies</param-name>
        <param-value>10.0.0.1, 172.16.0.0/12</param-value>
    </init-param>
    <load-on-startup>2</load-on-startup>
    <async-supported>true</async-supported>
</servlet>
<servlet-mapping>
    <servlet-name>admin-activity-servlet</servlet-name>
    <url-pattern>/admin/*</url-pattern>
</servlet-mapping>
```

### 4.2. URL 세션 추적 파라미터 제거 필터 (`URLSessionTrackingFilter`)

서블릿 컨테이너가 쿠키 미지원 클라이언트를 위해 URI 뒤에 `;jsessionid=...` 형태로 세션 ID를 붙이는 URL 기반 세션 추적을 수행하면, 로그·브라우저 이력·`Referer` 헤더를 통한 세션 ID 유출, 검색엔진(SEO) 중복 URL 색인, 프록시 캐싱 방해 등의 문제가 생길 수 있습니다.

`URLSessionTrackingFilter`는 `ServletContext.getSessionCookieConfig().getName()`에서 세션 쿠키 이름(기본 `JSESSIONID`)을 동적으로 읽어 URI에서 `;jsessionid=...` 세그먼트를 안전하게 제거합니다.

```xml
<filter>
    <filter-name>url-session-tracking-filter</filter-name>
    <filter-class>com.aspectran.web.servlet.filter.URLSessionTrackingFilter</filter-class>
    <async-supported>true</async-supported>
</filter>
<filter-mapping>
    <filter-name>url-session-tracking-filter</filter-name>
    <url-pattern>/*</url-pattern>
</filter-mapping>
```

### 4.3. 레거시 요청 우회 필터 (`WebActivityFilter`)

과거 버전이나 기존 프로젝트 호환성을 위해 `WebActivityServlet` 앞단에서 특정 경로를 걸러 기본 서블릿(`DefaultServletHttpRequestHandler`)으로 바로 넘기는 `WebActivityFilter`도 계속 지원됩니다. `bypasses` 초기화 파라미터에 쉼표(`,`), 세미콜론(`;`), 공백 또는 줄바꿈으로 구분한 와일드카드 패턴을 지정할 수 있습니다. (단, 신규 구성에서는 필터를 추가하는 대신 `web.acceptable` 설정을 사용하는 것이 더 간결하고 권장됩니다.)

```xml
<filter>
    <filter-name>web-activity-filter</filter-name>
    <filter-class>com.aspectran.web.servlet.filter.WebActivityFilter</filter-class>
    <init-param>
        <param-name>bypasses</param-name>
        <param-value>
            /assets/**
            /css/**
            /images/**
        </param-value>
    </init-param>
    <async-supported>true</async-supported>
</filter>
<filter-mapping>
    <filter-name>web-activity-filter</filter-name>
    <servlet-name>web-activity-servlet</servlet-name>
</filter-mapping>
```

## 5. 서블릿 환경 부가 기능 (멀티파트 업로드 및 WebSocket)

### 5.1. 멀티파트 파일 업로드 (`ServletMultipartFormDataParserFactoryBean`)

`WebActivityServlet`에는 표준 `@MultipartConfig` 어노테이션이 이미 선언되어 있으므로, 별도의 서블릿 XML `<multipart-config>` 설정 없이도(또는 필요 시 `web.xml`의 `<multipart-config>`로 컨테이너 제한을 재정의하여) `ServletMultipartFormDataParserFactoryBean` 빈을 등록해 안전한 파일 업로드를 처리할 수 있습니다.

```xml
<bean id="multipartFormDataParser"
      class="com.aspectran.web.servlet.support.multipart.ServletMultipartFormDataParserFactoryBean">
    <properties>
        <item name="maxRequestSize" value="20M"/>
        <item name="maxFileSize" value="10M"/>
        <item name="maxInMemorySize" value="512K"/>
        <item name="allowedFileExtensions" value="jpg,jpeg,png,gif,pdf,zip"/>
        <item name="deniedFileExtensions" value="jsp,sh,bat,exe"/>
    </properties>
</bean>
```

자세한 사용법은 [Aspectran 파일 업로드 실용 가이드](/ko/docs/guides/practical-guide-to-file-upload/)를 참고하세요.

### 5.2. Jakarta WebSocket (JSR-356) 자동 등록 (`ServerEndpointExporter`)

서블릿 컨테이너가 Jakarta WebSocket `ServerContainer`를 제공하는 경우, `DefaultServletWebServiceBuilder`는 `WebService` 시작 시 `ServerEndpointExporter`를 자동으로 실행합니다. Aspectran 빈 레지스트리에 `@ServerEndpoint` 어노테이션이 붙은 빈이나 `ServerEndpointConfig` 타입 빈이 등록되어 있으면 서블릿 컨테이너의 `ServerContainer`에 자동으로 등록되며, `configurator = AspectranConfigurator.class`를 지정해 Aspectran DI를 그대로 활용할 수 있습니다.
