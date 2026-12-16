---
title: Guide to Applying Thymeleaf Layout in Aspectran
subheadline: Practical Guides
---

This guide provides a step-by-step explanation of how to apply a common layout using the Thymeleaf template engine and Thymeleaf Layout Dialect in an Aspectran framework environment.

## 1. Add Dependencies to `pom.xml`

First, you need to add dependencies for Thymeleaf and Layout Dialect to your project's `pom.xml` file.

```xml
<dependencies>
    <!-- Aspectran-Thymeleaf integration library -->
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
    
    <!-- Other necessary dependencies -->
</dependencies>
```

- `aspectran-with-thymeleaf`: The core library for integrating Aspectran and Thymeleaf (`3.1.x`). It excludes Thymeleaf's transitive `ognl` dependency to avoid conflicts with the OGNL version managed by Aspectran Core.
- `thymeleaf-layout-dialect`: A dialect extension library that enables decorator-based layout functionality in Thymeleaf.

## 2. Configure Aspectran Web Rules (`web-rules.xml`)

After adding the dependencies, register the `basePath` bean, Thymeleaf template engine, view dispatcher, and the Aspect and Translet rules in Aspectran's web rules configuration file (e.g., `web-rules.xml`).

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>

    <!-- 0. Application basePath Bean (define if not already registered in root context) -->
    <bean id="basePath" class="com.aspectran.core.support.BasePathFactoryBean"/>

    <!-- 1. Configure Thymeleaf Template Engine Bean -->
    <bean id="thymeleaf" class="com.aspectran.thymeleaf.ThymeleafTemplateEngine">
        <argument>
            <bean class="com.aspectran.thymeleaf.TemplateEngineFactoryBean">
                <!-- Configure template file location and properties -->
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
                <!-- Add Layout Dialect -->
                <property type="set" name="dialects">
                    <bean class="nz.net.ultraq.thymeleaf.layoutdialect.LayoutDialect"/>
                </property>
            </bean>
        </argument>
    </bean>

    <!-- 2. Configure Thymeleaf View Dispatcher Bean -->
    <bean id="thymeleafViewDispatcher" class="com.aspectran.thymeleaf.view.ThymeleafViewDispatcher">
        <argument>#{thymeleaf}</argument>
        <property name="contentType">text/html</property>
    </bean>

    <!-- 3. Configure Aspect to apply Thymeleaf view dispatcher to matching URL requests -->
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

    <!-- 4. Define Translet mapping the request URL to a template -->
    <translet name="/thymeleaf/index">
        <dispatch name="index"/>
    </translet>

</aspectran>
```

**Configuration Explanation:**
1.  **Thymeleaf Template Engine (`thymeleaf`)**:
    -   `TemplateEngineFactoryBean` internally creates an Aspectran-specific `AspectranTemplateEngine`, which automatically registers `AspectranStandardDialect` (AsEL integration) and `AspectranMessageResolver` (Aspectran `MessageSource` integration). Adding `LayoutDialect` via `dialects` (`addDialect`) enables `layout:*` features while preserving all built-in Aspectran integrations.
    -   Uses `FileTemplateResolver` to specify the file system directory (`prefix`) and file extension (`suffix`) for template files. If templates are packaged inside a JAR on the classpath, you can use `com.aspectran.thymeleaf.template.ClassLoaderTemplateResolver` instead.
    -   Using `<properties profile="!prod">` and `<properties profile="prod">` automatically disables template caching (`cacheable=false`) in development for instant template reloads while enabling caching (`cacheable=true`, `cacheTTLMs`) when the `prod` profile is active.
2.  **Thymeleaf View Dispatcher (`thymeleafViewDispatcher`)**:
    -   Responsible for rendering views using the `thymeleaf` engine created above. `contentType` and character encoding can be overridden per translet via `<dispatch>` or `<settings>`.
3.  **Aspect Configuration (`thymeleafTransletSettings`)**:
    -   Injects default `characterEncoding` and `viewDispatcher` settings into all translets matching the `/thymeleaf/**` URL pattern.
4.  **Translet Mapping (`<translet>` or `@Dispatch` annotation)**:
    -   The Aspect configuration alone does not render a view; a matching translet with `<dispatch name="index"/>` (or `@Dispatch("index")` on an annotated handler method) is required to render the template resolved as `prefix` + `index` + `suffix`.
    -   `ThymeleafTemplateEngine` also supports Thymeleaf fragment notation such as `"index::content"`.

If you use annotation-driven Java controllers instead of XML `<translet>` rules, you can configure the same mapping with `@RequestToGet` and `@Dispatch`:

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

## 3. Create a Base Layout Template

Now, create a base layout file that includes common UI elements (like headers, footers, etc.).
According to the `prefix` setting in `web-rules.xml`, create the file at `webroot/WEB-INF/thymeleaf/templates/default.html`.

**`webroot/WEB-INF/thymeleaf/templates/default.html`**
```html
<!DOCTYPE html>
<html lang="en"
      xmlns:th="https://www.thymeleaf.org"
      xmlns:layout="http://www.ultraq.net.nz/thymeleaf/layout">
<head>
    <meta charset="UTF-8">
    <title layout:title-pattern="$CONTENT_TITLE - $LAYOUT_TITLE">My Application</title>
    <!-- Common CSS -->
    <link rel="stylesheet" th:href="@{/assets/css/style.css}">
</head>
<body>
    <header>
        <h1>Application Header</h1>
    </header>

    <!-- The content of the content page will be inserted here -->
    <main>
        <th:block layout:fragment="content">
            <p>Content will be displayed here.</p>
        </th:block>
    </main>

    <footer>
        <p>&copy; 2026 My Company</p>
    </footer>

    <!-- Common JS -->
    <script th:src="@{/assets/js/common.js}"></script>

    <!-- Optional per-page script slot -->
    <th:block layout:fragment="script"></th:block>
</body>
</html>
```

-   `xmlns:layout="http://www.ultraq.net.nz/thymeleaf/layout"`: Declares the namespace to use the Layout Dialect.
-   `layout:title-pattern="$CONTENT_TITLE - $LAYOUT_TITLE"`: Combines the content page's `<title>` (`$CONTENT_TITLE`) with the layout's `<title>` (`$LAYOUT_TITLE`). For example, if a content page defines `<title>Dashboard</title>`, the final title renders as `Dashboard - My Application`.
-   Automatic `<head>` Merging: By default, Layout Dialect automatically merges elements from the content page's `<head>` (such as page-specific `<meta>`, `<link>`, and `<style>` tags) into the layout's `<head>`.
-   `<th:block layout:fragment="content">`: Defines the placeholder replaced by each content page's body. Using `<th:block>` inserts the markup cleanly without adding redundant wrapper tags (though you can also place `layout:fragment="content"` directly on `<main>` if preferred).
-   `<th:block layout:fragment="script">`: Provides an optional slot at the bottom of `<body>` so content pages can append page-specific scripts after common JS files are loaded.
-   For reusable UI fragments shared across layouts (such as headers, footers, or modals), extract them into separate files (e.g., `templates/fragments/header.html`) and include them with standard Thymeleaf `th:replace="~{templates/fragments/header :: header}"`.

## 4. Create a Content Page

Finally, create the actual content page that inherits from the base layout created above.

**`webroot/WEB-INF/thymeleaf/index.html`**
```html
<!DOCTYPE html>
<html lang="en"
      xmlns:th="https://www.thymeleaf.org"
      xmlns:layout="http://www.ultraq.net.nz/thymeleaf/layout"
      layout:decorate="~{templates/default}">
<head>
    <title>Home</title>
    <!-- Additional CSS used only by this page -->
    <link rel="stylesheet" th:href="@{/assets/css/index.css}">
</head>
<body>
    <th:block layout:fragment="content">
        <div class="container">
            <div class="row">
                <div class="col">
                    <h2 th:text="${greeting ?: 'Welcome to Aspectran with Thymeleaf!'}">Welcome!</h2>
                    <p>This page is using the <code>default.html</code> layout.</p>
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

-   `layout:decorate="~{templates/default}"`: Specifies that this page uses `templates/default.html` as its layout. `~{...}` is Thymeleaf's Fragment Expression syntax (resolved relative to the template resolver's `prefix`).
-   `layout:fragment="content"`: Defines the block of content inserted into the layout's `layout:fragment="content"` placeholder.
-   `<head>` and `script` fragments: `<title>` and `index.css` inside `<head>` are merged into the layout's `<head>`, and the `layout:fragment="script"` block is placed in the bottom script slot.

Now, when you send a request to `/thymeleaf/index`, the content of `index.html` is decorated with `default.html`, rendering a complete HTML page.

## 5. Practical Integration Tips with Aspectran

### Dynamic Layout Selection
When the same content template needs to be rendered with different layouts—such as a standard page layout vs. a popup window layout—you can use Thymeleaf preprocessing (`__${...}__`) inside `layout:decorate`. For example, if your model supplies `page.layout` as `"default"` or `"popup"`:

```html
<html xmlns:th="https://www.thymeleaf.org"
      xmlns:layout="http://www.ultraq.net.nz/thymeleaf/layout"
      layout:decorate="~{templates/__${page.layout ?: 'default'}__}">
```

You can also pass arguments directly into the decorated layout via `layout:decorate="~{templates/default(page=${page})}"`.

### Using AsEL Expressions and Internationalized Messages
Because `aspectran-with-thymeleaf` bundles `AspectranStandardDialect` and `AspectranMessageResolver`, templates can use Aspectran features out of the box:

*   **Accessing Activity Data and AsEL Tokens**: Inside `${...}`, you can reference action results, request/session attributes, and Aspectran environment properties (`%{...}`) or beans (`#{...}`). (Wrap token syntax in string literals or reference registered beans like `currentEnvironment` to keep it clean alongside OGNL.)
    ```html
    <!-- Read an Aspectran environment property -->
    <th:block th:with="portalUrl=${'%{site.portalUrl}'}">
        <a th:href="${portalUrl}" th:if="${portalUrl != null}">Portal</a>
    </th:block>
    ```
*   **Internationalized Messages (`#{...}`)**: Thymeleaf's standard message expression `#{...}` resolves keys against the `MessageSource` bean registered in Aspectran's context first, falling back to Thymeleaf's `StandardMessageResolver` when not found.
    ```html
    <h1 th:text="#{page.welcome.title}">Welcome</h1>
    ```
