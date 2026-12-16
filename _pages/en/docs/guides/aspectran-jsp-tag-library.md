---
title: Aspectran JSP Tag Library Guide
subheadline: Core Guides
---

The Aspectran JSP Tag Library provides a comprehensive suite of custom tags that seamlessly bridges the Aspectran framework with JSP view technologies. It simplifies expression evaluation, multi-language message handling, URL creation, environment-based content filtering, and robust HTML/JavaScript escaping.

Fully compliant with Jakarta EE 11 (Servlet 6.1, JSP 4.0) and Jakarta EE 10 specifications as well as the Apache Jasper JSP compilation engine (Aspectran 9.9.0+ targets Jakarta EE 11, while 9.0 through 9.8 target Jakarta EE 10), this library allows developers to leverage AsEL (Aspectran Expression Language) and token mechanisms flexibly and safely within JSP views.

## 1. Tag Library Declaration

To use Aspectran tags, include the following directive at the top of your JSP file:

```jsp
<%@ taglib prefix="aspectran" uri="aspectran.tags" %>
```

### Backward Compatibility (Legacy URI Support)
The legacy namespace `http://aspectran.com/tags`, widely used in earlier projects, remains fully supported through bidirectional alias mapping in both Undertow ([`TowTldScanner`](https://github.com/aspectran/aspectran/blob/master/with-undertow/src/main/java/com/aspectran/undertow/server/servlet/TowTldScanner.java)) and Jetty ([`JettyTldScanner`](https://github.com/aspectran/aspectran/blob/master/with-jetty/src/main/java/com/aspectran/jetty/server/servlet/JettyTldScanner.java)). Existing JSP code functions properly on the latest Aspectran runtime without any code modifications.

```jsp
<%-- Legacy taglib directives continue to work seamlessly --%>
<%@ taglib prefix="aspectran" uri="http://aspectran.com/tags" %>
```

### Recommended Usage with Jakarta EE JSTL
In modern Jakarta EE 10/11 environments, standard JSTL tags use the new `jakarta.tags.*` URI scheme. The recommended header setup is as follows:

```jsp
<%@ page contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" %>
<%@ taglib prefix="c" uri="jakarta.tags.core" %>
<%@ taglib prefix="fmt" uri="jakarta.tags.fmt" %>
<%@ taglib prefix="fn" uri="jakarta.tags.functions" %>
<%@ taglib prefix="aspectran" uri="aspectran.tags" %>
```

## 2. Complete Tag Reference

The Aspectran JSP Tag Library ([`aspectran.tld`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/resources/com/aspectran/web/servlet/support/tags/aspectran.tld)) provides the following 9 tags:

| Tag Name | Description | Tag Handler Class |
| :--- | :--- | :--- |
| `<aspectran:eval>` | Evaluates an AsEL expression and either outputs the result or assigns it to a variable | [`EvalTag`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/support/tags/EvalTag.java) |
| `<aspectran:message>` | Retrieves localized messages from the configured `MessageSource` by message code | [`MessageTag`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/support/tags/MessageTag.java) |
| `<aspectran:argument>` | Passes dynamic arguments to an enclosing `<aspectran:message>` tag | [`ArgumentTag`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/support/tags/ArgumentTag.java) |
| `<aspectran:url>` | Generates URLs with automatic context path resolution and URL template parameter support | [`UrlTag`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/support/tags/UrlTag.java) |
| `<aspectran:param>` | Passes query or path template parameters to an enclosing `<aspectran:url>` tag | [`ParamTag`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/support/tags/ParamTag.java) |
| `<aspectran:profile>` | Conditionally renders enclosed content based on active environment profile expressions | [`ProfileTag`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/support/tags/ProfileTag.java) |
| `<aspectran:token>` | Directly evaluates an individual Aspectran token (bean, parameter, property, etc.) | [`TokenTag`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/support/tags/TokenTag.java) |
| `<aspectran:htmlEscape>` | Sets the page-wide default HTML escape behavior for subsequent tags | [`HtmlEscapeTag`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/support/tags/HtmlEscapeTag.java) |
| `<aspectran:escapeBody>` | Escapes its enclosed body content using HTML and/or JavaScript escaping rules | [`EscapeBodyTag`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/support/tags/EscapeBodyTag.java) |

### 2.1. `<aspectran:eval>`
Evaluates an AsEL (Aspectran Expression Language) expression and prints the result or assigns it to a scoped variable. Through `ValueExpression` and `TokenizedExpression`, it evaluates both OGNL expressions and Aspectran token expressions together, and `AselExpressionPreprocessor` enables safe navigation, Elvis operators, collection projections, and selection filters.

* **Attributes**:
  * `expression` (required): The AsEL expression string to evaluate. Evaluated against the current `Activity`'s `ActivityData` as the root context (resolving action results, request attributes, request parameters, and session attributes in order).
  * `var` (optional): Variable name to export the evaluated result to. When specified, the raw evaluated `Object` is stored directly in the target scope without string conversion or escaping. When omitted, the value is converted to a string via `ToStringBuilder`, escaped (`htmlEscape`, `javaScriptEscape`), and written to the JSP writer (nothing is written if `null`).
  * `scope` (optional): The scope where `var` is stored (`page`, `request`, `session`, `application`). Defaults to `page`.
  * `htmlEscape` (optional): Boolean flag specifying whether to HTML-escape the string output. Overrides the current `defaultHtmlEscape` setting.
  * `javaScriptEscape` (optional): Boolean flag specifying whether to JavaScript-escape the string output. Defaults to `false`.

#### **Preprocessor Supported Operators**

1. **Safe Navigation (`?.`)**: Validates nullability before dereferencing child properties.
   ```jsp
   <%-- Returns null cleanly without NullPointerException if user or cart is null --%>
   <aspectran:eval expression="user?.cart?.numberOfItems"/>
   ```
2. **Elvis Operator (`?:`)**: Provides a fallback value when the expression evaluates to `null`.
   ```jsp
   <%-- Outputs 0 if the expression result is null --%>
   <aspectran:eval expression="user?.cart?.numberOfItems ?: 0"/>
   ```
3. **Collection Selection (`.?[...]`)**: Filters items in a collection matching a boolean predicate.
   ```jsp
   <%-- List of products whose price is 100 or greater --%>
   <aspectran:eval expression="products.?[price >= 100]"/>
   ```
4. **Collection Projection (`.![...]`)**: Extracts a property from each element in a collection to create a new list.
   ```jsp
   <%-- A list containing only product names --%>
   <aspectran:eval expression="products.![name]"/>
   ```
5. **First/Last Selection (`.^[...]`, `.$[...]`)**: Selects the first or last element matching a given condition.
   ```jsp
   <%-- The first product in the 'Electronics' category --%>
   <aspectran:eval expression="products.^[category == 'Electronics']"/>
   ```
6. **Matches Operator (`matches`)**: Evaluates whether a string matches a regular expression pattern.
   ```jsp
   <aspectran:eval expression="user.email matches '^[\\w-\\.]+@([\\w-]+\\.)+[\\w-]{2,4}$'"/>
   ```
7. **Type Operator (`T(...)`)**: Accesses static class members, constants, or methods.
   ```jsp
   <aspectran:eval expression="T(java.lang.Math).PI"/>
   <aspectran:eval expression="T(com.example.Constants).DEFAULT_PAGE_SIZE"/>
   ```

### 2.2. `<aspectran:message>` & `<aspectran:argument>`
Retrieves internationalized messages from Aspectran's `MessageSource`. It supports dynamic argument binding, variable assignment, and contextual HTML/JavaScript escaping.

* **`<aspectran:message>` Attributes**:
  * `code` (optional): Message lookup key.
  * `text` (optional): Default text to output if the code cannot be resolved. If neither `code` nor `text` is set, a `JspTagException` is thrown; if `code` is missing from the message source without a `text` fallback, a `JspTagException` wrapping `NoSuchMessageException` is thrown.
  * `arguments` (optional): Message format arguments. Can be a delimiter-separated `String`, a single `Object`, an `Object[]` array, or a `Collection<?>`. Any nested `<aspectran:argument>` tags are appended after `arguments`.
  * `argumentSeparator` (optional): Delimiter string for splitting `arguments` strings. Defaults to a comma (`,`).
  * `var` (optional): Variable name to store the resolved (and escaped) message string. Outputs to the writer if omitted.
  * `scope` (optional): Scope for `var` (`page`, `request`, `session`, `application`). Defaults to `page`.
  * `htmlEscape` (optional): Sets whether to HTML-escape the message text.
  * `javaScriptEscape` (optional): Sets whether to JavaScript-escape the message text. Defaults to `false`.

* **`<aspectran:argument>` Attributes**:
  * `value` (optional): Argument value (`Object`) passed to the enclosing `<aspectran:message>`. If omitted, the trimmed tag body content is passed instead.

#### **Practical Examples**
```jsp
<%-- 1. Simple message key resolution --%>
<aspectran:message code="label.username"/>

<%-- 2. Passing dynamic arguments via attribute --%>
<aspectran:message code="msg.welcome" arguments="${user.name}"/>

<%-- 3. Supplying multiple arguments via nested argument tags --%>
<aspectran:message code="order.confirmation">
    <aspectran:argument value="${order.id}"/>
    <aspectran:argument value="${order.formattedTotalAmount}"/>
</aspectran:message>

<%-- 4. Providing default text when code is missing --%>
<aspectran:message code="missing.label" text="Default fallback message."/>

<%-- 5. Storing message in a variable for reuse --%>
<aspectran:message code="page.title" var="pageTitle" scope="request"/>
<title>${pageTitle}</title>

<%-- 6. Safe message injection inside JavaScript blocks --%>
<script>
    const alertMsg = '<aspectran:message code="alert.delete.confirm" javaScriptEscape="true"/>';
    if (confirm(alertMsg)) {
        // proceed with deletion
    }
</script>
```

### 2.3. `<aspectran:url>` & `<aspectran:param>`
Generates relative, context-relative (starting with `/`), or absolute (`://`) URLs while automatically prepending the servlet context path when appropriate. For non-absolute URLs, it invokes `HttpServletResponse.encodeURL()` for session ID encoding and provides built-in query parameter encoding and URL path template substitution.

* **`<aspectran:url>` Attributes**:
  * `value` (required): Target URL path. May contain `{paramName}` (path-encoded) or `{/paramName}` (path-segment-encoded) placeholders.
  * `context` (optional): Path to a remote web application context. Defaults to the current application context path (`getEffectiveContextPath()`).
  * `var` (optional): Variable name to store the generated URL. Outputs to the writer if omitted. (Note: escaping still applies when storing into `var`, so keep `htmlEscape="false"` if storing a URL into a variable for reuse in HTML attributes to avoid double escaping.)
  * `scope` (optional): Scope for `var` (`page`, `request`, `session`, `application`). Defaults to `page`.
  * `htmlEscape` (optional): Whether to HTML-escape the generated URL.
  * `javaScriptEscape` (optional): Whether to JavaScript-escape the generated URL. Defaults to `false`.

* **`<aspectran:param>` Attributes**:
  * `name` (required): Parameter name. If matching a `{name}` or `{/name}` template in `value`, it replaces the placeholder with the URL-encoded value (or empty string if `null`); otherwise, it is appended as a query parameter (`?name=value`, or `?name` if `value` is `null`).
  * `value` (optional): Parameter value. If omitted, the trimmed tag body content is used.

#### **Practical Examples**
```jsp
<%-- 1. Simple URL with automatic context path resolution --%>
<a href="<aspectran:url value="/main"/>">Go Home</a>

<%-- 2. URL Path Template (PathVariable) substitution --%>
<%-- Result: /myapp/products/P10023?view=detail --%>
<aspectran:url value="/products/{id}" var="productUrl">
    <aspectran:param name="id" value="${product.id}"/>
    <aspectran:param name="view" value="detail"/>
</aspectran:url>
<a href="${productUrl}">Product Details</a>

<%-- 3. Automatic query parameter URL encoding --%>
<aspectran:url value="/search" var="searchUrl">
    <aspectran:param name="keyword" value="Aspectran & JSTL"/>
    <aspectran:param name="page" value="1"/>
</aspectran:url>
<a href="${searchUrl}">Search</a>
```

### 2.4. `<aspectran:profile>`
Conditionally renders JSP blocks depending on whether the active runtime environment matches the given Aspectran profile expression (`Environment.matchesProfiles(expression)`).

* **Attributes**:
  * `expression` (required): Profile expression string. (Note: declared with `rtexprvalue="false"` in the TLD, so it accepts static string literals rather than runtime JSP EL expressions like `${...}`.)
    * Single profile: `dev`
    * Negation (`!`): `!prod`
    * Logical OR (comma `,` or `[...]`): `dev, staging` or `[dev, staging]` (top-level comma-separated expressions without grouping are evaluated as OR)
    * Logical AND (`(...)`): `(dev, test)`
    * Compound expression: `([dev, staging], !prod)`

#### **Practical Examples**
```jsp
<%-- 1. Display debug tools only in development environments --%>
<aspectran:profile expression="dev">
    <div id="debug-toolbar" class="alert alert-warning">
        <strong>Debug Mode:</strong> Active Translet: ${translet.name}
    </div>
</aspectran:profile>

<%-- 2. Load mock scripts only when outside production --%>
<aspectran:profile expression="!prod">
    <script src="/assets/js/mock-api-helper.js"></script>
</aspectran:profile>

<%-- 3. Display notification banners in dev or staging (OR) --%>
<aspectran:profile expression="dev, staging">
    <div class="banner">Connected to staging test server.</div>
</aspectran:profile>

<%-- 4. Render only when both dev and test are active and prod is inactive (AND + NOT) --%>
<aspectran:profile expression="((dev, test), !prod)">
    <div class="banner">Integration Test Control Panel</div>
</aspectran:profile>
```

### 2.5. `<aspectran:token>`
Evaluates individual Aspectran token expressions directly inside JSP pages and outputs or assigns the result. Internally, it wraps the expression via `Token.format(type, expression)` into `#{...}`, `${...}`, `@{...}`, `%{...}`, or `~{...}` syntax and evaluates it through `TokenEvaluator`, so token modifiers such as `^` (getter/property), `:` (default value), and directives (`class:`, `field:`, `method:`, `system:`, `classpath:`) work as expected.

* **Attributes**:
  * `type` (required): The token category to evaluate (`TokenType`):
    * `bean` (`#{...}`): Resolves a bean or accesses its properties/methods from the Aspectran bean registry
    * `parameter` (`${...}`): Extracts an HTTP request parameter
    * `attribute` (`@{...}`): Extracts a request, session, or action result attribute from the current context
    * `property` (`%{...}`): Reads a property from the Aspectran environment (`environment`)
    * `template` (`~{...}`): Evaluates a template token string
    * `text`: Evaluates a text token
  * `expression` (required): Token name or expression body to evaluate (without outer token delimiters like `#{}`).
  * `var` (optional): Variable name to export the evaluated value to. When specified, the raw evaluated `Object` is stored without escaping; when omitted, it is converted via `ToStringBuilder`, escaped, and written to the output.
  * `scope` (optional): Target scope for `var` (`page`, `request`, `session`, `application`). Defaults to `page`.
  * `htmlEscape` / `javaScriptEscape`: Output escaping behavior flags.

#### **Practical Examples**
```jsp
<%-- 1. Read an Aspectran environment property directly (with fallback default) --%>
<p>Site Base URL: <aspectran:token type="property" expression="site.baseUrl:https://example.com"/></p>

<%-- 2. Bind a bean property/method call to a scoped variable (using ^ delimiter) --%>
<aspectran:token type="bean" expression="siteConfigBean^supportEmail" var="supportEmail"/>
<a href="mailto:${supportEmail}">Contact Support</a>

<%-- 3. Safely output a request parameter with HTML escaping --%>
<aspectran:token type="parameter" expression="searchKeyword" htmlEscape="true"/>
```

### 2.6. `<aspectran:htmlEscape>` & `<aspectran:escapeBody>`
Provides dedicated escaping facilities to safeguard JSP pages against Cross-Site Scripting (XSS) and injection vulnerabilities. Internally, escaping is performed using Apache Commons Text `StringEscapeUtils.escapeHtml4()` and `escapeEcmaScript()`.

#### **`<aspectran:htmlEscape>`**
Configures the `defaultHtmlEscape` setting on the current `Activity` context (`getCurrentActivity().putSetting("defaultHtmlEscape", ...)`).
* `defaultHtmlEscape` (required): When set to `true`, all subsequent `HtmlEscapingAwareTag`-based tags executed within the same `Activity` (`<aspectran:message>`, `<aspectran:eval>`, `<aspectran:token>`, `<aspectran:url>`, and `<aspectran:escapeBody>`) automatically apply HTML escaping unless explicitly overridden. (You can also inject the `defaultHtmlEscape` setting via Aspectran `<aspect>` or translet `<settings>` rules.)

```jsp
<%-- Enable default HTML escaping on the current Activity context --%>
<aspectran:htmlEscape defaultHtmlEscape="true"/>
```

#### **`<aspectran:escapeBody>`**
Applies HTML and/or JavaScript escaping to the enclosed body content.
* `htmlEscape` (optional): Escapes HTML characters (`<`, `>`, `&`, `"`). Inherits `defaultHtmlEscape` if not explicitly specified.
* `javaScriptEscape` (optional): Escapes JavaScript string literals (quotes, backslashes, line breaks). Defaults to `false`.

```jsp
<%-- Apply HTML escaping to dynamic content --%>
<div class="user-comment">
    <aspectran:escapeBody htmlEscape="true">
        User input: <script>alert('xss');</script>
    </aspectran:escapeBody>
</div>

<%-- Safe embedding inside inline script variables --%>
<script>
    const userBio = "<aspectran:escapeBody javaScriptEscape="true">${user.bio}</aspectran:escapeBody>";
</script>
```

## 3. Resolving Conflicts with JSP EL

In JSP 2.1 and later Servlet containers, `#{...}` syntax is pre-interpreted by the JSP container as a JSF **Deferred Expression**. Writing Aspectran bean token syntax (`#{beanId}`) directly inside JSP tag attributes (such as `<aspectran:eval>`) can trigger runtime syntax parsing exceptions.

### Recommended 1: Direct Object Access
Because `<aspectran:eval>` evaluates expressions with the current Aspectran `Activity`'s **`ActivityData`** (action results, request attributes, request parameters, session attributes) as the OGNL root object, you can access context objects directly by name without wrapping them in token delimiters.

```jsp
<%-- Directly access the user object from action results or request attributes --%>
<aspectran:eval expression="user.name"/>
```

### Recommended 2: Use `<aspectran:token>` for Token Evaluation
When you need to resolve an Aspectran bean (`#{...}`), environment property (`%{...}`), or parameter (`${...}`), using `<aspectran:token>` avoids putting `#{...}` or `${...}` directly in JSP EL-evaluated attributes.

```jsp
<%-- Safely evaluate a bean token instead of embedding #{memberService^activeCount} --%>
<aspectran:token type="bean" expression="memberService^activeCount"/>
```

### Alternative: Escaping with Backslash (`\#{...}`)
If you specifically need to combine an Aspectran bean token `#{...}` with OGNL syntax inside an `<aspectran:eval>` expression, prepend a backslash (`\`) before `#` to prevent the JSP EL engine from parsing it as a deferred expression (similarly, use `\${...}` to pass `${...}` literally).

```jsp
<aspectran:eval expression="\#{memberService^findName('admin')} ?: 'Guest'"/>
```

## 4. Web Server Environment Integration

Both Aspectow (Undertow) and Aspectran with Jetty automatically detect and configure `aspectran.tld` during application startup:

* **Classpath Auto-Scanning**: `com/aspectran/web/servlet/support/tags/aspectran.tld` located in `aspectran-web-servlet.jar` is discovered automatically. Manual `<taglib>` entries in `web.xml` or server configuration files are completely unnecessary.
* **Dual URI Resolution**: Whether a JSP references `aspectran.tags` or legacy `http://aspectran.com/tags`, the TLD scanner (`TowTldScanner` or `JettyTldScanner`) transparently links to the same tag definition.
* **Out-of-the-Box JSTL Integration**: Standard JSTL tags (`jakarta.servlet.jsp.jstl-api` 3.0.2 and GlassFish `jakarta.servlet.jsp.jstl-3.0.1.jar`) for `c`, `fmt`, `fn`, and other libraries are scanned from the classpath and ready for immediate use.
* **JSP View Dispatcher Integration**: When a translet `<dispatch>` rule executes `JspViewDispatcher` or `JspTemplateViewDispatcher`, action results (`ProcessResult`) are exposed as request attributes and forwarded via `ActivityRequestWrapper`, allowing both standard JSP EL and Aspectran tags to access request data consistently.
