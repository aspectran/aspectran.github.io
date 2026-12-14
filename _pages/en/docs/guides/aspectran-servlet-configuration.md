---
title: Servlet-based Web Application Configuration
subheadline: Core Guides
---

This guide explains how to deploy Aspectran as a WAR archive and run it inside a traditional Jakarta Servlet container (such as Apache Tomcat, Jetty, or WildFly).

> 💡 **Note**\
> Aspectran primarily focuses on running its own embedded servers powered by Netty, Undertow, or Jetty. This document serves as an integration guide for `aspectran-web-servlet` when compatibility with legacy servlet container infrastructure or existing servlet filter ecosystems is required. For the complete set of options in `aspectran-config.apon`, refer to the [Aspectran Basic Configuration Guide](/en/docs/guides/aspectran-configuration/).

## 1. Servlet Container Compatibility and Dependencies

### 1.1. Supported Specifications

Starting with Aspectran 9.9.0, Java 21 or higher is required as the minimum runtime version, and the framework is built on **Jakarta EE 11**. (Aspectran 9.0 through 9.8 target Jakarta EE 10 / Servlet 6.0 and JSP 3.1.)

| Specification | Supported Version (Aspectran 9.9.0+) |
| :--- | :--- |
| **Java** | Java 21 or higher |
| **Jakarta Servlet** | 6.1 |
| **Jakarta Server Pages (JSP)** | 4.0 |
| **Jakarta WebSocket** | 2.2 |

### 1.2. Adding Maven Dependencies

Add `aspectran-web-servlet` to your servlet-based project's `pom.xml`. Since the servlet API is provided by the runtime application server, declare it with the `provided` scope.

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

## 2. Basic `web.xml` Configuration

Register Aspectran's lifecycle listener (`WebServiceListener`) and front controller servlet (`WebActivityServlet`) in the `web.xml` deployment descriptor.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<web-app xmlns="https://jakarta.ee/xml/ns/jakartaee"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="https://jakarta.ee/xml/ns/jakartaee https://jakarta.ee/xml/ns/jakartaee/web-app_6_1.xsd"
         version="6.1">

    <display-name>my-web-app</display-name>

    <!-- (1) Specify the Aspectran configuration file path -->
    <context-param>
        <param-name>aspectran:config</param-name>
        <param-value>classpath:config/aspectran-config.apon</param-value>
    </context-param>

    <!-- (2) Listener to start and shut down the root Aspectran WebService -->
    <listener>
        <listener-class>com.aspectran.web.servlet.listener.WebServiceListener</listener-class>
    </listener>

    <!-- (3) Aspectran's main servlet to handle all web requests -->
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

### 2.1. Combining `WebServiceListener` and `WebActivityServlet`

*   **`WebServiceListener` + `WebActivityServlet` (Standard Setup)**:
    `WebServiceListener` reads the `aspectran:config` context parameter when the servlet context initializes, creates and starts the root `WebService`, and shuts it down cleanly on undeployment. `WebActivityServlet` locates the root `WebService` already bound to the context and delegates requests to it.
*   **`WebActivityServlet` Standalone Setup**:
    If you register `WebActivityServlet` without `WebServiceListener`, the servlet creates and starts its own `WebService` during servlet initialization when no root `WebService` exists.
*   **Multiple Servlets and Hierarchical Isolation**:
    If you specify `aspectran:config` in a `<servlet>`'s own `<init-param>`, an independent child `WebService` (with the root `WebService` as its parent) is created for that servlet. This is useful for isolating an administrative servlet or dedicated API servlet from general web requests.

### 2.2. Asynchronous Processing Support (`<async-supported>true</async-supported>`)

To use asynchronous Translet execution (`@Request(async = true)`), request execution timeouts (`timeout`), or Server-Sent Events (SSE) streaming, you must declare `<async-supported>true</async-supported>` on `<servlet>` (and on every `<filter>` in the request chain). Without it, servlet container async execution and request timeouts are ignored.

## 3. `aspectran:config` and Servlet-Specific Options

### 3.1. Ways to Specify `aspectran:config`

The `aspectran:config` parameter can be declared in `<context-param>` (for the root service) or in `<servlet>`'s `<init-param>` (for a servlet-specific service), and supports three formats written in [APON (Aspectran Parameters Object Notation)](/en/docs/guides/introduce-apon/):

1.  **Classpath Resource (`classpath:`) — Recommended**:
    Loads the APON configuration file relative to the classpath root (such as `src/main/resources`).
    ```xml
    <context-param>
        <param-name>aspectran:config</param-name>
        <param-value>classpath:config/aspectran-config.apon</param-value>
    </context-param>
    ```
2.  **Web Application Directory File (`file:`)**:
    Resolves a file relative to the web application root via `ServletContext.getRealPath(...)`.
    ```xml
    <context-param>
        <param-name>aspectran:config</param-name>
        <param-value>file:/WEB-INF/config/aspectran-config.apon</param-value>
    </context-param>
    ```
    > ⚠️ **Warning**\
    > In servlet containers running directly from an unpacked-disabled `.war` archive, `ServletContext.getRealPath()` may return `null`, causing `file:` loading to fail. Using `classpath:` is recommended in such environments.
3.  **Inline APON Text**:
    You can embed APON configuration directly without a `classpath:` or `file:` prefix, which is convenient for minimal setups or quick testing without creating a separate file.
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

### 3.2. Key `web` Section Options for Servlet Environments

Common sections such as `system`, `context`, and `scheduler` in `aspectran-config.apon` work identically as documented in the [Aspectran Basic Configuration Guide](/en/docs/guides/aspectran-configuration/). The example below highlights the `web` settings most commonly tuned in servlet environments.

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

*   **`web.acceptable`**: Sequentially evaluates include (`+:`) and exclude (`-:`) request URI patterns from top to bottom. In the example above, all requests (`/**`) are accepted except `/assets/**` and `/favicon.ico`, which bypass Aspectran and are handed directly to the container's default servlet.
*   **`web.defaultServletName`**: Explicitly specifies the name of the container's default servlet. If omitted, Aspectran auto-detects it; setting it to `none` disables default servlet forwarding.
*   **`web.sse.asyncHeartbeat`**: In Servlet runtimes, this defaults to `true` (dispatching heartbeat writes asynchronously via virtual threads) so that blocking `OutputStream` writes do not stall the shared SSE heartbeat scheduler thread.

### 3.3. Static Resource Handling and Default Servlet Auto-Detection (`DefaultServletHttpRequestHandler`)

When `WebActivityServlet` is mapped to `/`, requests for static resources also enter Aspectran. In either of the following cases, Aspectran safely delegates the request to the container's default servlet via `DefaultServletHttpRequestHandler`:

1.  The request URI is excluded by `web.acceptable` (such as `-: /assets/**`).
2.  No matching Translet rule is found (`TransletNotFoundException`).

At startup, `DefaultServletHttpRequestHandler` automatically checks for the following container-specific default servlet names in order unless `defaultServletName` is explicitly configured:

*   `default`: Apache Tomcat, Jetty, Undertow, JBoss/WildFly, GlassFish
*   `resin-file`: Resin
*   `FileServlet`: Oracle WebLogic
*   `SimpleFileServlet`: IBM WebSphere
*   `_ah_default`: Google App Engine
*   `WorkerServlet`: JEUS
*   `Piranha Default Servlet`: Piranha

If you want Aspectran to serve all static resources directly through Translets or immediately return 404 without falling back to the container's default servlet, set `web.defaultServletName: none`.

## 4. Built-in Security Servlet and Servlet Filters

The `aspectran-web-servlet` module provides specialized servlets and filters tailored for servlet container deployments.

### 4.1. IP-Restricted Servlet (`SpecificIPAllowedWebActivityServlet`)

Extends `WebActivityServlet` to allow access only from clients within configured IP addresses or ranges—ideal for isolating administrative consoles or internal API servlets.

*   `allowedAddresses`: Comma-separated list of allowed IPs. Supports individual IP addresses, octet-level wildcards (`192.168.1.*`), and CIDR ranges (`192.168.0.0/24`).
*   `trustedProxies`: When `web.proxyAddressForwarding: true` is enabled, specifies trusted reverse proxy IPs. The `X-Forwarded-For` header is honored only when the actual socket connection originates from a trusted proxy; direct connections from untrusted addresses ignore the header to prevent IP spoofing.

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

### 4.2. URL Session Tracking Removal Filter (`URLSessionTrackingFilter`)

When a servlet container falls back to URL-based session tracking (appending `;jsessionid=...` to request URIs for clients without cookies), it can expose session IDs in server logs, browser histories, or `Referer` headers, dilute SEO indexing with duplicate URLs, and interfere with proxy caching.

`URLSessionTrackingFilter` dynamically reads the session cookie name (default `JSESSIONID`) from `ServletContext.getSessionCookieConfig().getName()` and strips `;jsessionid=...` from incoming request URIs.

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

### 4.3. Legacy Bypass Filter (`WebActivityFilter`)

For backward compatibility with older projects, `WebActivityFilter` remains supported to bypass matching request paths before they reach `WebActivityServlet` and forward them via `DefaultServletHttpRequestHandler`. The `bypasses` init-param accepts wildcard patterns delimited by commas, semicolons, whitespace, or line breaks. (For new setups, configuring `web.acceptable` is simpler and recommended.)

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

## 5. Additional Servlet Features (Multipart Upload & WebSocket)

### 5.1. Multipart File Uploads (`ServletMultipartFormDataParserFactoryBean`)

`WebActivityServlet` is already annotated with `@MultipartConfig`, so you can register a `ServletMultipartFormDataParserFactoryBean` bean directly (optionally overriding container-level limits via `<multipart-config>` in `web.xml`) to handle file uploads securely:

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

For full usage details, see the [Practical Guide to Aspectran File Uploads](/en/docs/guides/practical-guide-to-file-upload/).

### 5.2. Automatic Jakarta WebSocket (JSR-356) Registration (`ServerEndpointExporter`)

When the servlet container provides a Jakarta WebSocket `ServerContainer`, `DefaultServletWebServiceBuilder` automatically invokes `ServerEndpointExporter` at `WebService` startup. Any beans annotated with `@ServerEndpoint` or implementing `ServerEndpointConfig` registered in Aspectran are automatically exported to the container's `ServerContainer`, and specifying `configurator = AspectranConfigurator.class` enables Aspectran dependency injection inside your endpoints.
