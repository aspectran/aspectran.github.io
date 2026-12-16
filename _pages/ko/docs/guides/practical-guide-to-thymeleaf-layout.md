---
title: Aspectran에서 Thymeleaf 레이아웃 적용 가이드
subheadline: 실용 가이드
---

이 가이드는 Aspectran 프레임워크 환경에서 Thymeleaf 템플릿 엔진과 Thymeleaf Layout Dialect를 사용하여 공통 레이아웃을 적용하는 방법을 단계별로 안내합니다.

## 1. `pom.xml`에 의존성 추가

먼저, 프로젝트의 `pom.xml` 파일에 Thymeleaf 및 Layout Dialect를 사용하기 위한 의존성을 추가해야 합니다.

```xml
<dependencies>
    <!-- Aspectran-Thymeleaf 통합 라이브러리 -->
    <dependency>
        <groupId>com.aspectran</groupId>
        <artifactId>aspectran-with-thymeleaf</artifactId>
        <version>${aspectran.version}</version>
    </dependency>

    <!-- Thymeleaf Layout Dialect -->
    <dependency>
        <groupId>nz.net.ultraq.thymeleaf</groupId>
        <artifactId>thymeleaf-layout-dialect</artifactId>
        <version>4.0.1</version>
    </dependency>
    
    <!-- 기타 필요한 의존성 -->
</dependencies>
```

- `aspectran-with-thymeleaf`: Aspectran과 Thymeleaf(`3.1.x`)를 통합하는 핵심 라이브러리입니다. Aspectran 코어의 OGNL 버전과 충돌하지 않도록 Thymeleaf 측 `ognl` 전이 의존성은 제외되어 구성됩니다.
- `thymeleaf-layout-dialect`: Thymeleaf에서 데코레이터(Decorator) 패턴 기반의 레이아웃 기능을 사용할 수 있도록 해주는 확장 Dialect 라이브러리입니다.

## 2. Aspectran 웹 규칙 설정 (`web-rules.xml`)

의존성을 추가한 후, Aspectran의 웹 규칙 설정 파일(예: `web-rules.xml`)에 `basePath` 빈, Thymeleaf 템플릿 엔진, 뷰 디스패처, 그리고 뷰를 요청에 연결하는 Aspect 및 Translet을 등록합니다.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <!-- 0. 애플리케이션 기준 경로(basePath) Bean (루트 컨텍스트에 미등록 시 정의) -->
    <bean id="basePath" class="com.aspectran.core.support.BasePathFactoryBean"/>

    <!-- 1. Thymeleaf 템플릿 엔진 Bean 설정 -->
    <bean id="thymeleaf" class="com.aspectran.thymeleaf.ThymeleafTemplateEngine">
        <argument>
            <bean class="com.aspectran.thymeleaf.TemplateEngineFactoryBean">
                <!-- 템플릿 파일의 위치와 속성 설정 -->
                <property name="templateResolvers" type="set">
                    <bean class="com.aspectran.thymeleaf.template.FileTemplateResolver">
                        <property name="prefix">#{basePath}/webroot/WEB-INF/thymeleaf/</property>
                        <property name="suffix">.html</property>
                        <property name="templateMode">HTML</property>
                        <properties profile="!prod">
                            <item name="cacheable" valueType="boolean">false</item>
                        </properties>
                        <properties profile="prod">
                            <item name="cacheable" valueType="boolean">true</item>
                            <item name="cacheTTLMs" valueType="long">3600000</item>
                        </properties>
                    </bean>
                </property>
                <!-- Layout Dialect 추가 -->
                <property type="set" name="dialects">
                    <bean class="nz.net.ultraq.thymeleaf.layoutdialect.LayoutDialect"/>
                </property>
            </bean>
        </argument>
    </bean>

    <!-- 2. Thymeleaf 뷰 디스패처 Bean 설정 -->
    <bean id="thymeleafViewDispatcher" class="com.aspectran.thymeleaf.view.ThymeleafViewDispatcher">
        <argument>#{thymeleaf}</argument>
        <property name="contentType">text/html</property>
    </bean>

    <!-- 3. 특정 URL 요청에 Thymeleaf 뷰 디스패처를 기본 적용하는 Aspect 설정 -->
    <aspect id="thymeleafTransletSettings">
        <joinpoint>
            pointcut: {
                +: /thymeleaf/**
            }
        </joinpoint>
        <settings>
            <setting name="characterEncoding" value="utf-8"/>
            <setting name="viewDispatcher" value="thymeleafViewDispatcher"/>
        </settings>
    </aspect>

    <!-- 4. 요청 URL과 템플릿을 매핑하는 Translet 정의 -->
    <translet name="/thymeleaf/index">
        <dispatch name="index"/>
    </translet>

</aspectran>
```

**설정 설명:**
1.  **Thymeleaf 템플릿 엔진 (`thymeleaf`)**:
    - `TemplateEngineFactoryBean`은 내부적으로 Aspectran 전용 `AspectranTemplateEngine`을 생성합니다. 이 엔진에는 `AspectranStandardDialect`(AsEL 통합)와 `AspectranMessageResolver`(Aspectran `MessageSource` 연동)가 자동으로 등록되어 있으며, `dialects` 프로퍼티에 `LayoutDialect`를 추가(`addDialect`)하면 기존 기능을 유지한 채 레이아웃 기능(`layout:*`)이 활성화됩니다.
    - `FileTemplateResolver`를 사용하여 파일 시스템 상의 템플릿 위치(`prefix`)와 확장자(`suffix`)를 지정합니다. 클래스패스(JAR 내부 리소스)에서 템플릿을 불러와야 할 경우에는 `com.aspectran.thymeleaf.template.ClassLoaderTemplateResolver`를 사용할 수 있습니다.
    - `<properties profile="!prod">`와 `<properties profile="prod">`를 활용하면 개발 환경에서는 `cacheable=false`로 수정 사항을 즉시 반영하고, 운영 환경(`prod` 프로필 활성화 시)에서는 `cacheable=true` 및 `cacheTTLMs` 캐시 유효 시간을 적용해 성능을 높일 수 있습니다.
2.  **Thymeleaf 뷰 디스패처 (`thymeleafViewDispatcher`)**:
    - 위에서 생성한 `thymeleaf` 엔진을 사용하여 뷰를 렌더링하는 역할을 합니다. `contentType`이나 문자 인코딩은 트랜슬릿의 `<dispatch>` 또는 `<settings>` 설정으로 덮어쓸 수 있습니다.
3.  **Aspect 설정 (`thymeleafTransletSettings`)**:
    - `/thymeleaf/**` 패턴의 URL에 매칭되는 모든 트랜슬릿에 `characterEncoding`과 `viewDispatcher` 기본 설정을 주입합니다.
4.  **Translet 매핑 (`<translet>` 또는 어노테이션 `@Dispatch`)**:
    - Aspect 설정만으로는 페이지가 렌더링되지 않으며, 요청 URI에 대응하는 트랜슬릿의 `<dispatch name="index"/>` (또는 컨트롤러 메소드의 `@Dispatch("index")`)가 있어야 `prefix` + `index` + `suffix` 경로의 템플릿이 렌더링됩니다.
    - 참고로 `ThymeleafTemplateEngine`은 `"index::content"`처럼 `::` 구분자를 포함한 Fragment 지정 렌더링도 지원합니다.

Java 애노테이션 기반 컨트롤러를 사용하는 경우, XML `<translet>` 대신 다음과 같이 `@RequestToGet`과 `@Dispatch`로 동일한 매핑을 구성할 수 있습니다:

```java
@Component
public class HomeActivity {

    @RequestToGet("/thymeleaf/index")
    @Dispatch("index")
    public void index(Translet translet) {
        translet.setAttribute("greeting", "Hello Aspectran!");
    }
}
```

## 3. 기본 레이아웃 템플릿 작성

이제 공통으로 사용될 UI 요소(헤더, 푸터 등)를 포함하는 기본 레이아웃 파일을 작성합니다.
`web-rules.xml`의 `prefix` 설정에 따라 `webroot/WEB-INF/thymeleaf/templates/default.html` 경로에 파일을 생성합니다.

**`webroot/WEB-INF/thymeleaf/templates/default.html`**
```html
<!DOCTYPE html>
<html lang="ko"
      xmlns:th="https://www.thymeleaf.org"
      xmlns:layout="http://www.ultraq.net.nz/thymeleaf/layout">
<head>
    <meta charset="UTF-8">
    <title layout:title-pattern="$CONTENT_TITLE - $LAYOUT_TITLE">My Application</title>
    <!-- 공통 CSS -->
    <link rel="stylesheet" th:href="@{/assets/css/style.css}">
</head>
<body>
    <header>
        <h1>애플리케이션 헤더</h1>
    </header>

    <!-- 콘텐츠 페이지의 내용이 이 부분에 삽입됩니다 -->
    <main>
        <th:block layout:fragment="content">
            <p>여기에 콘텐츠가 표시됩니다.</p>
        </th:block>
    </main>

    <footer>
        <p>&copy; 2026 My Company</p>
    </footer>

    <!-- 공통 JS -->
    <script th:src="@{/assets/js/common.js}"></script>

    <!-- 콘텐츠 페이지별 추가 스크립트 슬롯 -->
    <th:block layout:fragment="script"></th:block>
</body>
</html>
```

- `xmlns:layout="http://www.ultraq.net.nz/thymeleaf/layout"`: Layout Dialect를 사용하기 위해 네임스페이스를 선언합니다.
- `layout:title-pattern="$CONTENT_TITLE - $LAYOUT_TITLE"`: 콘텐츠 페이지의 `<title>` 값(`$CONTENT_TITLE`)과 레이아웃의 `<title>` 값(`$LAYOUT_TITLE`)을 결합합니다. 예를 들어 콘텐츠 페이지에 `<title>대시보드</title>`가 있으면 최종 제목은 `대시보드 - My Application`으로 렌더링됩니다.
- `<head>` 자동 병합: Layout Dialect는 기본적으로 콘텐츠 페이지의 `<head>` 내부 요소(페이지 전용 `<meta>`, `<link>`, `<style>` 등)를 레이아웃의 `<head>`에 자동으로 병합합니다.
- `<th:block layout:fragment="content">`: 각 콘텐츠 페이지의 본문으로 대체될 영역을 정의합니다. `<th:block>`을 사용하면 불필요한 래퍼 태그 없이 깔끔하게 마크업을 삽입할 수 있습니다. (필요한 경우 `<main layout:fragment="content">`처럼 HTML 요소에 직접 선언해도 됩니다.)
- `<th:block layout:fragment="script">`: 페이지별 전용 스크립트를 공통 JS 로드 이후(`</body>` 직전)에 삽입할 수 있는 선택적 프래그먼트 슬롯입니다.
- 헤더나 푸터 등 여러 레이아웃에서 재사용하는 UI 조각은 별도 파일(예: `templates/fragments/header.html`)로 분리해 표준 Thymeleaf 문법(`th:replace="~{templates/fragments/header :: header}"`)으로 포함하면 유지보수성이 더욱 높아집니다.

## 4. 콘텐츠 페이지 작성

마지막으로, 위에서 만든 기본 레이아웃을 상속받는 실제 콘텐츠 페이지를 작성합니다.

**`webroot/WEB-INF/thymeleaf/index.html`**
```html
<!DOCTYPE html>
<html lang="ko"
      xmlns:th="https://www.thymeleaf.org"
      xmlns:layout="http://www.ultraq.net.nz/thymeleaf/layout"
      layout:decorate="~{templates/default}">
<head>
    <title>홈</title>
    <!-- 이 페이지에서만 사용하는 추가 CSS -->
    <link rel="stylesheet" th:href="@{/assets/css/index.css}">
</head>
<body>
    <th:block layout:fragment="content">
        <div class="container">
            <div class="row">
                <div class="col">
                    <h2 th:text="${greeting ?: 'Welcome to Aspectran with Thymeleaf!'}">Welcome!</h2>
                    <p>이 페이지는 <code>default.html</code> 레이아웃을 사용하고 있습니다.</p>
                </div>
            </div>
        </div>
    </th:block>

    <th:block layout:fragment="script">
        <script th:inline="javascript">
            console.log("Current greeting:", /*[[${greeting}]]*/ "");
        </script>
    </th:block>
</body>
</html>
```

- `layout:decorate="~{templates/default}"`: 이 페이지가 `templates/default.html` 파일을 레이아웃으로 사용하도록 지정합니다. `~{...}`는 Thymeleaf의 Fragment Expression 구문입니다. (레이아웃 파일 경로는 템플릿 리졸버의 `prefix` 기준 상대 경로로 해석됩니다.)
- `layout:fragment="content"`: 레이아웃의 `layout:fragment="content"` 부분에 삽입될 콘텐츠 블록을 정의합니다.
- `<head>` 및 `script` 프래그먼트: `<head>` 내의 `<title>`과 `index.css` 링크는 레이아웃의 `<head>`와 자동 병합되며, `layout:fragment="script"` 블록은 레이아웃 하단의 스크립트 슬롯에 배치됩니다.

이제 `/thymeleaf/index`와 같은 URL로 요청을 보내면, `index.html`의 콘텐츠가 `default.html` 레이아웃에 적용되어 완전한 HTML 페이지가 렌더링됩니다.

## 5. 실전 활용 팁 (Aspectran 연동 기능)

### 동적 레이아웃 전환
같은 콘텐츠 템플릿을 일반 페이지와 팝업 창 등 서로 다른 레이아웃으로 렌더링해야 할 때는 `layout:decorate` 내부에 Thymeleaf 전처리 표현식(`__${...}__`)을 사용할 수 있습니다. 예를 들어 모델 객체 `page.layout`에 `"default"` 또는 `"popup"` 값을 전달하면 다음과 같이 런타임에 레이아웃을 선택할 수 있습니다:

```html
<html xmlns:th="https://www.thymeleaf.org"
      xmlns:layout="http://www.ultraq.net.nz/thymeleaf/layout"
      layout:decorate="~{templates/__${page.layout ?: 'default'}__}">
```

레이아웃에 파라미터를 전달해야 할 때는 `layout:decorate="~{templates/default(page=${page})}"` 형식으로 인자를 넘길 수도 있습니다.

### Aspectran 표현식(AsEL) 및 다국어 메시지 활용
`aspectran-with-thymeleaf`는 `AspectranStandardDialect`와 `AspectranMessageResolver`를 기본 탑재하므로 템플릿 내에서 다음 Aspectran 기능을 별도 설정 없이 바로 활용할 수 있습니다:

* **Activity 데이터 및 AsEL 토큰 참조**: `${...}` 표현식 안에서 액션 결과, 요청/세션 어트리뷰트뿐만 아니라 Aspectran 환경 프로퍼티(`%{...}`)나 빈(`#{...}`)을 참조할 수 있습니다. (단, JSP EL 충돌 방지와 Thymeleaf 표준 OGNL 문법과 구분하기 위해 문자열 리터럴 형태나 `currentEnvironment` 빈을 활용합니다.)
  ```html
  <!-- Aspectran 환경 프로퍼티 조회 -->
  <th:block th:with="portalUrl=${'%{site.portalUrl}'}">
      <a th:href="${portalUrl}" th:if="${portalUrl != null}">Portal</a>
  </th:block>
  ```
* **다국어 메시지(`#{...}`)**: Thymeleaf 표준 메시지 표현식 `#{...}`은 Aspectran 컨텍스트에 등록된 `MessageSource` 빈을 우선 조회한 뒤, 키가 없을 경우 Thymeleaf 기본 리졸버로 폴백(fallback)합니다.
  ```html
  <h1 th:text="#{page.welcome.title}">Welcome</h1>
  ```
