---
title: Aspectran XML Configuration Guide
subheadline: Core Guides
---

Aspectran uses XML configuration to define the core components of an application, such as beans, translets, and aspects. Using XML provides high flexibility by allowing you to define configurations and relationships without changing the source code.

For validating this configuration file, Aspectran uses DTD (Document Type Definition) instead of XML Schema (XSD). This choice reflects Aspectran's pragmatic design philosophy. DTD is sufficient for verifying the structural integrity of the configuration, while detailed validation, such as data value validation, is handled directly within the framework to maintain consistency. This approach eliminates unnecessary complexity and enhances the clarity of the configuration.

This document provides a detailed explanation of all the elements used in the Aspectran XML configuration file (`aspectran-config.xml`).

## 1. Top-level & Basic Configuration

These are the elements that set up the basic structure and environment of the Aspectran application at the top level.

### 1.1. `<aspectran>`

This is the root element that wraps all configurations. It must exist only once at the top level of the Aspectran configuration file.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC
    "-//ASPECTRAN//DTD Aspectran 9.0//EN"
    "https://aspectran.com/dtd/aspectran-9.dtd">

<aspectran>
    <!-- All Aspectran settings are placed within this element. -->
    ...
</aspectran>
```

### 1.2. `<description>`

Adds a description to a configuration element. This element can be used as a child of almost all major elements (e.g., `<aspectran>`, `<bean>`, `<translet>`), which is useful for improving the readability of the configuration and documenting the purpose of a specific configuration.

```xml
<aspectran>
    <description>
        This file defines the main settings for the application.
        The development environment uses an H2 database.
    </description>
</aspectran>
```

### 1.3. `<settings>` and `<setting>`

Defines settings that control the global behavior of the Aspectran framework. `<settings>` has one or more `<setting>` child elements.

#### `<setting>` Attribute Details

-   `name` (required): Specifies the name of the setting item. You must use a value defined in the `DefaultSettingType` enum.
    -   `transletNamePrefix`: Specifies a prefix to be added to all translet names.
    -   `transletNameSuffix`: Specifies a suffix to be added to all translet names.
    -   `pointcutPatternVerifiable`: If set to `true`, it validates the AOP pointcut expressions at application startup. Setting it to `false` can reduce startup time by skipping validation, but an invalid expression could cause a runtime error.
    -   `defaultTemplateEngineBean`: Specifies the ID of the default template engine bean to use when a specific template engine is not specified in a `<template>` or `<transform>` response.
    -   `defaultSchedulerBean`: Specifies the ID of the default scheduler bean to use when a specific scheduler is not specified in a `schedule` rule.
-   `value` (required): Specifies the value to be set.

```xml
<settings>
    <setting name="transletNamePrefix" value="/api"/>
    <setting name="transletNameSuffix" value=".json"/>
    <setting name="pointcutPatternVerifiable" value="true"/>
    <setting name="defaultTemplateEngineBean" value="pebbleEngine"/>
    <setting name="defaultSchedulerBean" value="mainScheduler"/>
</settings>
```

### 1.4. `<typeAliases>` and `<typeAlias>`

Defines short aliases for long Fully Qualified Class Names to improve the readability of the XML configuration.

#### `<typeAlias>` Attribute Details

-   `alias` (required): Specifies the alias to be used.
-   `type` (required): Specifies the fully qualified name of the actual class to be mapped to the alias.

```xml
<typeAliases>
    <typeAlias alias="MyService" type="com.example.myapp.service.MyService"/>
    <typeAlias alias="MyController" type="com.example.myapp.controller.MyController"/>
</typeAliases>

<!-- Now you can refer to the class with the 'MyService' alias. -->
<bean id="myService" class="MyService"/>
```

### 1.5. `<environment>`

Defines properties that will only be applied when a specific profile is active. This makes it easy to manage different configurations for environments like development, testing, and production.

#### `<environment>` Attribute Details

-   `profile` (optional): Specifies the name of the profile to which the settings will be applied. If you prefix the profile name with `!`, it means the settings will be applied when that profile is not active. Multiple profiles can be specified, separated by commas or spaces. If omitted, the properties apply regardless of active profiles.

```xml
<!-- Environment settings to be applied when the 'dev' profile is active -->
<environment profile="dev">
    <property name="db.driver" value="org.h2.Driver"/>
    <property name="db.url" value="jdbc:h2:mem:devdb"/>
</environment>

<!-- Environment settings to be applied when the 'prod' profile is active -->
<environment profile="prod">
    <property name="db.driver" value="com.mysql.cj.jdbc.Driver"/>
    <property name="db.url" value="jdbc:mysql://prod.db.server/main"/>
</environment>
```

### 1.6. `<append>`

Includes other XML or APON configuration files into the current configuration. This element is fundamental for modularizing settings, managing environment-specific bean definitions, and including external module configurations in XML.

When an `<append>` element is encountered during XML or APON parsing, the framework does not immediately parse the target resource inline at that point. Instead, it registers the resource in a **pending list**. After the rules of the current document are fully parsed, the pending `<append>` target documents are sequentially read and **appended** to the existing configuration rules—a process known as Deferred Parsing. The name `<append>` derives from this core behavior of being parsed and combined last, after the current document parsing is completed.

By using the `profile` attribute, you can conditionally include entire configuration files, which is the idiomatic way to control which beans are registered based on the active environment (e.g., development, production).

#### `<append>` Attribute Details

-   `file`: Includes a file based on a file system path.
-   `resource`: Includes a resource based on a classpath path. This is the most common attribute.
-   `url`: Includes a remote file via a URL.
-   `format`: Specifies the format of the file to be included (`xml` or `apon`). If omitted, it is auto-detected based on the file extension. If there is no extension, `xml` is the default.
-   `profile`: A powerful attribute that includes the file only when a specific profile is active.

#### Scoped Overriding via Child Blocks of `<append>`

To prevent maintainability issues caused by indiscriminate global overriding and to strictly scope rule overrides for target modules, Aspectran provides a **Scoped Overriding** mechanism using child blocks within the `<append>` element.

Child elements declared inside an `<append>` block (e.g., `<bean>`, `<translet>`) must be used **strictly for overriding existing elements already present in the target appended document**.

##### 1) Syntax and Strict Overriding Policy

Elements declared in `<append>` child blocks undergo strict overriding and scope isolation checks when the target document is parsed and applied:

-   **Target Match (Normal Override)**: If a bean or translet with the same ID or name already exists in the target appended document (`module-a.xml`), it is safely **overridden (replaced)** with the new definition specified in the child block.
-   **Target Unmatched (Strict Validation Error)**: If an element with an identifier (ID or name) not present in the target appended document is declared in the child block (whether it is a new element or an element belonging to another module), it is treated as an invalid overriding attempt. An `IllegalRuleException` is thrown, and parsing fails immediately (Early Failure).
-   **Rule for New Elements**: Truly new elements that do not exist in the target document must be declared at the top level of the parent (main) document, rather than inside an `<append>` child block.

```xml
<aspectran>
    <!-- 1. Scoped Overriding Example -->
    <append resource="config/module-a.xml">
        <!-- Valid override: aBean exists in module-a.xml -->
        <bean id="aBean" class="com.example.OverrideABean"/>
        <translet name="/example/action"/>

        <!-- Invalid override: nonExistentBean does not exist in module-a.xml -> throws IllegalRuleException -->
        <!-- <bean id="nonExistentBean" class="com.example.NewBean"/> -->
    </append>

    <!-- 2. Declare new independent elements directly in the top-level block -->
    <bean id="independentBean" class="com.example.IndependentBean"/>
</aspectran>
```

##### 2) Architectural Advantages of Scoped Overriding

1.  **Encapsulation & Traceability**:
    The relationship that "this override applies strictly when importing `module-a.xml`" is explicitly encapsulated within the `<append>` block. Developers do not need to search through global configuration files; reviewing the `<append>` block immediately reveals what was overridden for that module.
2.  **Cross-Scope Leakage Prevention**:
    Child overrides inside `<append resource="module-a.xml">` are isolated strictly to the element scope of `module-a.xml`. This prevents unintended side effects where definitions in other modules (`module-b.xml`) are accidentally invaded and overwritten.
3.  **Strict Contract & Early Failure**:
    Typographical errors or invalid override attempts (such as referencing a non-existent bean ID or translet name in the target module) are caught immediately at parse time with an exception, preventing runtime surprises.
4.  **Seamless Integration with Deferred Parsing**:
    When the target resource is placed on the pending list, its inner child override rules are safely preserved together with the `<append>` definition. When deferred parsing executes, these override rules are strictly verified against the target module's parsed scope and applied transparently.

#### Example: Managing Profiles and Scoped Overriding

A common use case is to define different database connection beans for each environment or to override specific beans while importing a module.

1.  **Create profile-specific XML files:**
    -   `config/db/dev-db.xml`: Defines the `dataSource` bean for the development environment (e.g., an in-memory H2 database).
    -   `config/db/prod-db.xml`: Defines the `dataSource` bean for the production environment (e.g., a pooled connection to MySQL).

2.  **Conditionally include them and apply scoped overriding in main configuration:**
    ```xml
    <aspectran>
        ...
        <!-- Include common configuration with scoped overriding -->
        <append resource="config/common-context.xml">
            <!-- Override only the existing mailService bean defined in common-context.xml -->
            <bean id="mailService" class="com.example.CustomMailService"/>
        </append>

        <!-- Include the appropriate database configuration based on the active profile -->
        <append resource="config/db/dev-db.xml" profile="dev"/>
        <append resource="config/db/prod-db.xml" profile="prod"/>
        ...
    </aspectran>
    ```
In this setup, if the `dev` profile is active, only `dev-db.xml` is loaded, registering the H2 `dataSource`. If the `prod` profile is active, `prod-db.xml` is loaded, registering the MySQL `dataSource`. Additionally, while loading `common-context.xml`, only the `mailService` bean defined within it can be safely overridden and replaced via scoped overriding. This provides a clean and robust way to manage environment-specific configurations and module-level overrides.

## 2. Common Parameters and Properties

These are elements used commonly across various other elements to pass values or define attributes.

### 2.1. Basic Item Elements

These are basic elements for defining individual values, arguments, properties, etc.

-   **`<item>`**: The most general item element, mainly used within wrapper elements (`arguments`, `properties`, etc.) to define individual elements of a collection.
-   **`<value>`**: Used when you want to explicitly wrap the value itself.
-   **`<entry>`**: Used to define a key-value (`name`-`value`) pair for a `Map` type.

The elements below are like aliases for `<item>` named for a specific purpose and can be used alone for readability.

-   **`<parameter>`**: Defines a request parameter.
-   **`<attribute>`**: Defines an attribute to be used within the translet context.
-   **`<argument>`**: Defines an argument to be passed to a bean's constructor.
-   **`<property>`**: Injects a value into a bean's property (setter).

#### Item Element Attribute Details

-   `name`: Specifies the name (key) of the item (e.g., property name, parameter name).
-   `value`: Specifies the value of the item as a literal. You can use AsEL (e.g., `#{...}`, `%{...}`) to reference other beans or properties.
-   `valueType`: Explicitly specifies the type of the value (`string`, `int`, `long`, `float`, `double`, `boolean`, `parameters`, `file`, `multipart-file`, `bean`).
-   `type`: Specifies the value structure type (`single` (default), `array`, `list`, `set`, `map`, `properties`).
-   `tokenize`: A boolean attribute that determines whether to parse the value for special tokens (like `#{...}`, `@{...}`). If `true` (the default), the value is parsed for token expressions. If `false`, the entire value is treated as a single literal string.
-   `mandatory`: If set to `true`, it indicates that the item is a required value (available on `<item>`, `<parameter>`, and `<attribute>`, mainly used in `<parameter>`).
-   `secret`: If set to `true`, it marks the item as sensitive input (e.g., a password), so that in interactive shell environments user input is masked (`****`) instead of echoed to the screen (used on `<item>`, `<parameter>`, and `<attribute>`).

### 2.2. Wrapper Elements for Applying Profiles

When you need to group multiple items and apply a `profile` to the entire group, you use wrapper elements. A characteristic of these wrapper elements is that they can only have `<item>` elements as children.

-   **`<parameters>`**: Groups multiple request parameters (`<item>`).
-   **`<attributes>`**: Groups multiple context attributes (`<item>`).
-   **`<arguments>`**: Groups multiple constructor arguments (`<item>`).
-   **`<properties>`**: Groups multiple bean properties (`<item>`).

## 3. Aspect-related Elements (`<aspect>`)

In Aspectran, an aspect modularizes a cross-cutting concern (like logging, transactions, or security) that applies to multiple points in an application. It is composed of a `joinpoint` (where to intervene) and `advice` (what to do). Aspectran's AOP is uniquely integrated with its core execution model, offering powerful ways to apply advice to either the execution of a whole translet or to specific bean methods.

#### `<aspect>` Attribute Details

-   `id`: A unique ID to identify the aspect.
-   `order`: Specifies the execution order when multiple aspects are applied to the same joinpoint. A lower number indicates higher priority (executed first, default: `Integer.MAX_VALUE`).
    -   `AdviceRuleRegistry` strictly manages both standard advice and `ExceptionRule` instances sorted in ascending order of `order` (0, 1, 2...).
    -   Designating infrastructure aspects like transaction management with `order="0"` guarantees that they are registered and executed before business aspects, ensuring that rollbacks are executed with the highest priority when exceptions occur.
-   `isolated`: If `true`, advice executed within this aspect is not a target for other aspects (preventing infinite recursion), and even if an exception occurs during the execution of this aspect's advice, the overall request flow is not halted—an error log is recorded and processing proceeds normally (ideal for monitoring and metrics). In addition, the framework core isolates action failures during exception handling via nested `try-catch` blocks, ensuring that subsequent rollbacks and exception rules complete their execution. The default is `false`.
-   `disabled`: If `true`, this aspect is disabled and will not be applied. The default is `false`.

### 3.1. `<joinpoint>`: Defining a Pointcut

A **pointcut** specifies where advice should be applied. Aspectran defines the pointcut inside the `<joinpoint>` element's body using **APON (Aspectran Parameter Object Notation)**.

The APON block for a pointcut has two main properties:

-   `type`: The pattern matching style. It can be `wildcard` (the default) or `regexp` (for regular expressions).
-   `pointcut`: One or more pattern strings. A `+:` prefix includes matches, while a `-:` prefix excludes them.

#### Pointcut Pattern Syntax

The pattern string follows a specific structure: `transletNamePattern[@beanOrClassPattern][^methodNamePattern]`.

-   **`transletNamePattern`**: Matches the translet name.
-   **`@beanOrClassPattern`**: (Optional) Matches the bean ID or a full class name (prefixed with `class:`).
-   **`^methodNamePattern`**: (Optional) Matches the method name.

**Example 1: Wildcard Pointcut (Default)**
This is the most common type. It uses `*` to match any characters within a single segment (without crossing `/` or `.` separators) and `**` to match any characters across multiple segments (e.g., multiple directories or packages).

```xml
<joinpoint>
    pointcut: {
        type: wildcard        # This is the default, so it can be omitted
        +: /api/**            # Matches all translets under /api/
        -: /api/internal/*    # Excludes translets directly under /api/internal/
    }
</joinpoint>
```

**Example 2: Regular Expression Pointcut**
This pointcut uses a regular expression to target translets that have a numeric ID in their path.

```xml
<joinpoint>
    pointcut: {
        type: regexp
        +: /users/\d+        # Matches /users/1, /users/123, etc.
    }
</joinpoint>
```

**Example 3: Bean Method Pointcut**
This pointcut targets all methods (`^*`) on the bean with the ID `orderService` (`@orderService`) within any translet (`**`).

```xml
<joinpoint>
    pointcut: {
        +: **@orderService^*
    }
</joinpoint>
```

### 3.2. `<advice>`: Defining Advice

The `<advice>` element defines the logic to execute at the selected joinpoints. It links to a bean containing the advice methods (`bean="beanId"`). The execution timing of the advice is declared using the following child elements:

-   `<before>`: Executes an action **before** the joinpoint is executed. Commonly used for validation, security authorization checks, response header injection, etc.
-   `<after>`: Executes an action only **after** the joinpoint completes successfully. If an exception is thrown, execution is skipped.
-   `<finally>`: Always executes an action at the very end, regardless of whether the joinpoint succeeded or failed. This is the ideal place for resource release and session cleanup.
    -   **Explicit Rollback and Handling on Exception via `<thrown>` inside `<finally>`**: The `<finally>` block can optionally contain a `<thrown>` child element (`<!ELEMENT finally (thrown?, (headers | echo | (action | invoke)))>`). Actions inside this nested `<thrown>` (e.g., `<invoke method="rollback"/>`) are executed only when an exception occurs in the joinpoint, and are **always executed before the general resource cleanup actions in `<finally>` (e.g., `<invoke method="close"/>`)**, perfectly ensuring safe transaction rollback and resource release.

The following declarative transaction example illustrates this clearly:
```xml
<advice bean="sqlSessionTxAdvice">
    <before>
        <invoke method="open"/>
    </before>
    <after>
        <invoke method="commit"/>
    </after>
    <finally>
        <thrown>
            <!-- Executes only when an exception occurs, before close -->
            <invoke method="rollback"/>
        </thrown>
        <!-- Always executes upon joinpoint completion regardless of success or failure -->
        <invoke method="close"/>
    </finally>
</advice>
```

### 3.3. Performance: The `@Advisable` Annotation

For **bean method-level AOP**, Aspectran includes a critical performance optimization. The AOP proxy only intercepts methods that are explicitly marked as targets for advice. To mark a method, you must add the `@com.aspectran.core.component.bean.annotation.Advisable` annotation.

-   **Why is it needed?**: If a method is not annotated, the proxy skips all AOP-related processing (like checking pointcut rules) and calls the original method directly. This eliminates proxy overhead for the vast majority of method calls that don't need advice, significantly improving performance.
-   **When is it NOT needed?**: This annotation is **only** for bean method joinpoints. For **activity-level AOP** (where the pointcut targets a translet name), this annotation is not necessary because the advice is triggered by the activity's lifecycle, not a method proxy.

```java
import com.aspectran.core.component.bean.annotation.Advisable;

public class MyService {
    @Advisable
    public void doTransactionalWork() {
        // This method can be advised by an aspect.
    }

    public void doSimpleWork() {
        // This method will NOT be advised, even if a pointcut matches.
    }
}
```

### 3.4. Exception Handling in Aspects (`<exception>`)

In addition to the main advice logic, an `<aspect>` can contain an `<exception>` block to define dedicated exception handling advice. This provides a clean way to manage cross-cutting error handling, such as logging or transforming exceptions, without cluttering the main advice bean.

The `<exception>` block contains one or more `<thrown>` elements, each configured to catch a specific exception `type`.

```xml
<aspect id="serviceLayerExceptionAspect">
    <joinpoint>
        pointcut: {
            +: **@*Service^*
        }
    </joinpoint>
    <advice bean="loggingAdviceBean"/> <!-- Can have other advice -->
    <exception>
        <description>Catches DataAccessLayerException from any service method and transforms it into a user-friendly error.</description>
        <thrown type="com.example.app.exceptions.DataAccessLayerException">
            <!-- Dispatches to a view that renders a standard error page -->
            <dispatch name="error/databaseError"/>
        </thrown>
        <thrown> <!-- Catches any other exception -->
            <invoke bean="errorLoggingService" method="logGenericError"/>
        </thrown>
    </exception>
</aspect>
```
In this example:
-   If a service method throws a `DataAccessLayerException`, the request is dispatched to the `error/databaseError` view.
-   If any other exception is thrown, the `logGenericError` method on the `errorLoggingService` bean is invoked.

### 3.5. AOP Examples

**Example 1: Activity-level Request Logging**

This aspect logs requests for all translets under `/api/`. No `@Advisable` annotation is needed.

*Step 1: Advice Bean*
```java
package com.example.app.aop;

import com.aspectran.core.activity.Translet;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class RequestLoggingAdvice {

    private static final Logger logger = LoggerFactory.getLogger(RequestLoggingAdvice.class);

    public void startLog(Translet translet) {
        logger.info(">> Request received for: " + translet.getTransletName());
    }

    public void endLog(Translet translet) {
        logger.info("<< Request finished for: " + translet.getTransletName());
    }
}
```

*Step 2: XML Configuration*
```xml
<bean id="requestLoggingAdvice" class="com.example.app.aop.RequestLoggingAdvice"/>

<aspect id="apiRequestLoggingAspect">
    <joinpoint>
        pointcut: {
            +: /api/**
        }
    </joinpoint>
    <advice bean="requestLoggingAdvice">
        <before>
            <invoke method="startLog"/>
        </before>
        <finally>
            <invoke method="endLog"/>
        </finally>
    </advice>
</aspect>
```

**Example 2: Bean-level Declarative Transaction**

This aspect applies transactions to methods on `orderService`. The target methods within `OrderService` must be annotated with `@Advisable`.

*Step 1: Mark Service Methods as Advisable*
```java
// com.example.app.services.OrderService
import com.aspectran.core.component.bean.annotation.Advisable;

public class OrderService {
    @Advisable
    public void createOrder(Order order) {
        // ... business logic ...
    }
}
```

*Step 2: XML Configuration*
```xml
<!-- 1. Advice Bean for transaction logic -->
<bean id="sqlSessionTxAdvice" class="com.aspectran.mybatis.SqlSessionAdvice" scope="prototype">
    <argument>#{sqlSessionFactory}</argument>
</bean>

<!-- 2. Service bean -->
<bean id="orderService" class="com.example.app.services.OrderService"/>

<!-- 3. Aspect to apply transactions -->
<aspect id="orderServiceTxAspect">
    <joinpoint>
        pointcut: {
            +: **@orderService^create*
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
                <invoke method="rollback"/>
            </thrown>
            <invoke method="close"/>
        </finally>
    </advice>
</aspect>
```

## 4. Bean-related Elements (`<bean>`)

Defines a **bean**, which is a fundamental building block in Aspectran. A bean is an object that is instantiated, assembled, and otherwise managed by the Aspectran IoC (Inversion of Control) container. These beans and their dependencies are defined in the XML configuration file.

#### `<bean>` Attribute Details

-   `id`: A unique name to identify the bean. This ID is used to reference the bean from other parts of the configuration, typically using the expression `#{beanId}`.
-   `class`: The fully qualified class name (or a defined `<typeAlias>`) of the bean to be instantiated. This cannot be used with the `scan` attribute.
-   `scan`: Scans one or more base packages for classes to automatically register as beans. This is a powerful feature for component scanning, reducing the need for explicit XML definitions for every bean. You can use Ant-style wildcards (`*`, `**`).
-   `mask`: Used with the `scan` attribute. It applies a wildcard pattern to the fully qualified class name (FQCN) of a scanned class, stripping literal parts and extracting only the portions matched by wildcards (`*`, `**`, etc.) to form the bean ID. (For example, specifying `mask="com.example.app.services.*"` extracts `UserService` from `com.example.app.services.UserService`.)
-   `scope`: Specifies the lifecycle scope of the bean. The default is `singleton`.
    -   `singleton`: Only one instance of the bean is created per container. This is the default scope.
    -   `prototype`: A new instance is created every time the bean is requested.
    -   `request`: A new instance is created for each request. (Only applicable in a web or similar request-based environment).
    -   `session`: A new instance is created for each user session. (Only applicable in a web or similar session-based environment).
-   `factoryBean`: The ID of a factory bean to use for creating the current bean's instance. The container will call the `factoryMethod` on this factory bean.
-   `factoryMethod`: The name of the method to call to create the bean instance. This can be a static method (if `factoryBean` is not specified) or an instance method (if `factoryBean` is specified).
-   `initMethod`: Specifies a method to be called on the bean instance immediately after it is created and all its properties have been set. This is useful for custom initialization logic.
-   `destroyMethod`: Specifies a method to be called when the bean is being removed from the container (e.g., when the container is shutting down). Useful for releasing resources.
-   `dependsOn`: Specifies the IDs of the beans that the current bean depends on. Multiple IDs can be specified, separated by commas. This ensures that the specified beans are initialized before the current bean and destroyed after it.
-   `lazyInit`: If `true`, the bean will be created only when it is first requested, rather than at application startup. This applies only to `singleton` beans. The default is `false`.
-   `lazyDestroy`: If `true`, defers destruction of this bean until all non-lazy-destroy beans in the same scope have been destroyed. The default is `false`.
-   `important`: If `true`, prevents this bean from being overridden by another bean definition with the same ID or type. Attempting to register a duplicate bean with the same ID or type later throws a `BeanRuleException`. The default is `false`.

### 4.1. Defining a Simple Bean

Here is the most basic way to define a bean. The Aspectran container will use the `class` attribute to instantiate the object using its default constructor.

```xml
<bean id="myService" class="com.example.app.MyServiceImpl"/>
```

### 4.2. Dependency Injection

Aspectran supports two main types of dependency injection: constructor injection and setter injection.

#### Constructor Injection with `<argument>`

You can provide arguments to a bean's constructor using the `<arguments>` or `<argument>` element.

```xml
<bean id="myService" class="com.example.app.MyServiceImpl">
    <arguments>
        <item value="Hello, Aspectran!"/>
        <item value="#{someOtherBean}"/>
    </arguments>
</bean>
```
Assuming `MyServiceImpl` has a constructor like `public MyServiceImpl(String message, SomeOtherBean otherBean)`.

#### Setter Injection with `<property>`

You can inject values into a bean's properties (via setter methods) using the `<properties>` or `<property>` element.

```xml
<bean id="dataSource" class="com.example.app.SimpleDataSource">
    <property name="driver" value="com.mysql.cj.jdbc.Driver"/>
    <property name="url" value="jdbc:mysql://localhost:3306/mydb"/>
    <properties profile="dev">
        <item name="username" value="sa"/>
        <item name="password" value=""/>
    </properties>
    <properties profile="prod">
        <item name="username" value="sa"/>
        <item name="password" value="secret"/>
    </properties>
</bean>
```
This assumes the `SimpleDataSource` class has methods like `setDriver(String)`, `setUrl(String)`, etc.

### 4.3. Component Scanning with `<bean scan="...">`

Instead of defining each bean individually in XML, you can instruct Aspectran to automatically discover and register them by scanning specified packages. This feature simplifies configuration, especially in large applications.

```xml
<!-- Scans all classes under com.example.app.services and its sub-packages -->
<bean scan="com.example.app.services.**"/>
```
When scanning without specifying `id` or `mask` as shown above, discovered classes are registered in the container **by class type** without an assigned bean ID. (However, if a class is annotated with `@Component` and `@Bean("customId")`, it is also registered with the ID from that annotation.)

To assign bean IDs to scanned beans, use the `id` or `mask` attribute. If you specify `id="*"` without `mask`, the fully qualified class name (e.g., `com.example.app.services.UserService`) becomes the bean ID. To extract a concise bean ID from the class name, use the `mask` attribute. For example, if you scan `com.example.app.services.UserService` and want the bean ID to be `UserService`:

```xml
<!-- 
  Scans classes like 'com.example.app.services.UserService'
  and registers it with the ID 'UserService' matched by '*' in the mask pattern.
-->
<bean scan="com.example.app.services.*Service" mask="com.example.app.services.*"/>
```
The `mask` attribute strips the literal parts from the full class name and extracts only the portion matched by the wildcard (`*`, `**`, etc.) as the bean ID (preserving original casing rather than converting to camel-case). In the example above, `mask="com.example.app.services.*"` extracts `UserService` from `com.example.app.services.UserService`. You can also combine it with `id="service.*"` to produce a prefixed/suffixed bean ID such as `service.UserService`.

### 4.4. Using a Factory Method

#### Static Factory Method

If a bean needs to be created by calling a static method on another class.

```xml
<bean id="calendar" class="java.util.Calendar" factoryMethod="getInstance"/>
```

#### Instance Factory Method

If a bean needs to be created by calling a method on another bean (the factory bean).

```xml
<bean id="connectionFactory" class="com.example.app.ConnectionFactory"/>

<bean id="databaseConnection"
      factoryBean="connectionFactory"
      factoryMethod="createConnection"/>
```

### 4.5. Bean Lifecycle: `initMethod` and `destroyMethod`

You can specify methods to be called at certain points in a bean's lifecycle.

```xml
<bean id="resourceManager" class="com.example.app.ResourceManager"
      initMethod="initialize"
      destroyMethod="cleanup">
    <property name="resourcePath" value="/data/my-resource.dat"/>
</bean>
```
When `resourceManager` is created, `initialize()` is called after its `resourcePath` property is set. When the application shuts down, `cleanup()` is called.

### 4.6. `<filter>` for Component Scanning

When performing batch scanning of classpath components using `<bean scan="...">`, you can use the `<filter>` element to define fine-grained filtering rules that explicitly include or exclude specific classes. You can also integrate a programmatic custom filter class to dynamically control bean registration eligibility.

The body of the `<filter>` element is written in Aspectran's APON (Aspectran Parameter Object Notation) syntax.

#### `<filter>` Attributes and APON Parameters

-   `class` (optional attribute or APON parameter): Specifies the fully qualified class name (FQCN) of a custom filter class that programmatically evaluates bean registration eligibility. This class must implement the `com.aspectran.core.component.bean.scan.BeanClassFilter` interface.
-   `+:` (Include pattern): Specifies a wildcard pattern for class names to include in scanning. For multiple patterns, repeat individual entries or write them as an array using brackets (`[...]`).
-   `-:` (Exclude pattern): Specifies a wildcard pattern for class names to exclude from scanning. For multiple patterns, repeat individual entries or write them as an array using brackets (`[...]`).

>   📌 **Note**\
>   When `+:` (Include) and `-:` (Exclude) are used together within `<filter>`, a candidate class is registered as a bean only if it matches the include pattern and does not match any exclude pattern. If no include pattern is specified, all scanned classes are included by default, and only classes matching the exclude patterns are filtered out.

#### 1) Example: Excluding Classes by Pattern
The following example scans the `com.example.app` package and all its sub-packages, but excludes any classes whose names end with `Repository` or `Test`:

```xml
<bean scan="com.example.app.**">
    <filter>
        -: [
            *.*Repository
            *.*Test
        ]
    </filter>
</bean>
```

For a single pattern, it can be written concisely without brackets:

```xml
<bean scan="com.example.app.**">
    <filter>
        -: *.*Repository
    </filter>
</bean>
```

#### 2) Example: Combining Include (+) and Exclude (-) Patterns
You can configure scanning to include all service classes under the `service` package while excluding internal classes (starting with `Internal`) or test-related classes:

```xml
<bean scan="com.example.app.**">
    <filter>
        +: com.example.app.service.*Service
        -: com.example.app.service.Internal*
        -: **.*Test
    </filter>
</bean>
```

#### 3) Example: Integrating a Custom `BeanClassFilter` Class
When advanced filtering logic is required (e.g., checking annotations, verifying implemented interfaces, or dynamically transforming bean IDs), you can specify a custom filter class using the `class:` key inside the APON body of `<filter>`:

```xml
<bean scan="com.example.app.**">
    <filter>
        class: com.example.app.filter.CustomBeanClassFilter
        -: **.*Test
    </filter>
</bean>
```

## 5. Translet-related Elements (`<translet>`)

A **translet** is the core unit of work in Aspectran that defines how to handle a request and generate a response. It maps a request name (often a URL in web applications) to a series of actions and a view.

#### `<translet>` Attribute Details

-   `name` (required): A unique name to identify the translet. In a web environment, this is typically a URL path. You can use Ant-style wildcards (`*`, `**`) to map multiple URLs to a single translet.
-   `scan`: Scans for files in a specified directory (e.g., JSP, HTML files) to automatically create translets. This is useful for creating simple view-based translets without explicit definitions.
-   `mask`: Used with `scan`. It extracts a portion of the scanned file path to be used as the translet name.
-   `method`: Specifies the allowed request methods. In a web context, this corresponds to HTTP methods like `GET`, `POST`, `PUT`, `DELETE`. Multiple methods can be listed, separated by commas. If no translet matches the requested method, a `TransletNotFoundException` is thrown (resulting in a `404 Not Found` response in a web environment if no static resource matches).
-   `async`: If `true`, the translet is processed asynchronously, and the request-handling thread is released immediately. This is useful for long-running tasks. The default is `false`.
-   `timeout`: Specifies the timeout in milliseconds (ms) for asynchronous processing.

### 5.1. `<request>`

Defines rules and parameters for the incoming request.

#### `<request>` Attribute Details

-   `method`: Specifies a single allowed request method for this translet. Unlike the `method` attribute on `<translet>`, only a single method can be specified here; if a request arrives with a different method, a `RequestMethodNotAllowedException` is thrown (`405 Method Not Allowed` in a web environment).
-   `encoding`: Specifies the character encoding for request parameters.

You can also define required parameters for the translet. If a mandatory parameter (`mandatory="true"`) is missing, a `MissingMandatoryParametersException` is thrown, which you can handle with an `<exception>` rule to return an appropriate error response such as `400 Bad Request`.

```xml
<translet name="/users/view" method="GET">
    <request>
        <!-- The 'userId' parameter is mandatory for this translet. -->
        <parameter name="userId" mandatory="true"/>
    </request>
    ...
</translet>
```

### 5.2. Content Section: Actions and Flow Control

The "content" section of a translet (represented by `<contents>`, `<content>`, or implicitly by its children) defines what work to perform.

-   **`<action>`**: Executes a method on a bean and optionally stores the result in an attribute.
    -   `id`: A name for the action's result attribute.
    -   `bean` (required): The ID of the bean to execute (or a fully qualified class name prefixed with `class:`).
    -   `method` (required): The name of the method to call.
    -   `hidden`: If `true`, hides the action's execution result from response output (e.g., JSON/XML transformation). The default is `false`.

    ```xml
    <!-- Call the 'getUser' method on the 'userService' bean -->
    <!-- The return value will be stored in an attribute named 'user' -->
    <action id="user" bean="userService" method="getUser">
        <!-- Pass the 'userId' request parameter to the method -->
        <argument value="@{userId}"/>
    </action>
    ```

-   **`<include>`**: Includes the content of another translet. This is useful for reusing common logic.
    -   `id`: A name for the include action's result attribute.
    -   `translet` (required): The name of the translet to include.
    -   `method`: The request method to use when invoking the included translet.
    -   `hidden`: If `true`, hides the execution result from response output. The default is `false`.

    ```xml
    <translet name="/api/orders/detail">
        <!-- First, execute a common authentication check -->
        <include translet="/common/authenticate"/>
        <!-- Then, perform the main logic -->
        <action id="order" bean="orderService" method="getOrderDetails"/>
        <transform format="json"/>
    </translet>
    ```

-   **`<choose>`, `<when>`, `<otherwise>`**: Implements conditional logic, similar to a switch statement.

    ```xml
    <choose>
        <when test="!@{user^isAdmin}">
            <!-- If the user is not an admin, forward to an error translet -->
            <forward translet="/error/unauthorized"/>
        </when>
        <otherwise>
            <!-- Otherwise, proceed to fetch sensitive data -->
            <action id="adminData" bean="adminService" method="getDashboardData"/>
        </otherwise>
    </choose>
    ```

-   **`<headers>`**: Sets HTTP response headers.

    ```xml
    <headers>
        <item name="Cache-Control" value="no-cache, no-store, must-revalidate"/>
        <item name="Pragma" value="no-cache"/>
    </headers>
    ```

-   **`<echo>`**: Directly writes the value of an attribute to the response body.

    ```xml
    <!-- Get a greeting message -->
    <action id="greeting" bean="greetingService" method="getGreeting"/>
    <!-- Output the message directly -->
    <echo>
        <item value="@{greeting}"/>
    </echo>
    ```

### 5.3. Response Section: Views and Redirections

The "response" section of a translet (represented by `<response>` or implicitly by its children) determines how to present the result to the client.

-   **`<transform>`**: Transforms an action's result (or another attribute) into a specific format, such as JSON, XML, text, or APON. This is the primary way to build REST APIs. To render a template as the response, you can nest a `<template>` child element.
    -   `format`: The output format (e.g., `json`, `xml`, `text`, `apon`, `xsl`, `none`).
    -   `contentType`: The `Content-Type` of the response.
    -   `encoding`: Specifies the character encoding of the response.
    -   `default`: If `true`, designates this as the default response when multiple `<response>` elements are defined. The default is `false`.
    -   `pretty`: If `true`, formats the output for readability (e.g., indented JSON/XML).

    ```xml
    <translet name="/api/users/${userId}" method="GET">
        <action id="user" bean="userService" method="getUser" />
        <!-- Transform the 'user' attribute into a pretty-printed JSON response -->
        <transform format="json" pretty="true"/>
    </translet>
    ```

-   **`<dispatch>`**: Forwards the request to a view technology (like JSP, Thymeleaf, or Pebble) for rendering. The view can then access attributes set by `<action>`s.
    -   `name` (required): The name of the view template to render.
    -   `dispatcher`: The ID of the `ViewDispatcher` bean to use.
    -   `contentType`: The `Content-Type` of the response.
    -   `encoding`: The character encoding of the response.
    -   `default`: Whether this is the default response (`true` or `false`).

    ```xml
    <translet name="/users/profile" method="GET">
        <action id="user" bean="userService" method="getCurrentUser"/>
        <!-- Dispatch to 'profile.jsp' to render the view -->
        <dispatch name="profile.jsp"/>
    </translet>
    ```

-   **`<forward>`**: Forwards the request internally to another translet. The client's URL does not change.
    -   `translet` (required): The name of the target translet.
    -   `method`: The request method for the forwarded request.
    -   `contentType`: The `Content-Type` of the response.
    -   `default`: Whether this is the default response (`true` or `false`).

    ```xml
    <translet name="/legacy/user/info">
        <!-- This is an old URL. Forward it to the new one. -->
        <forward translet="/api/users/info"/>
    </translet>
    ```

-   **`<redirect>`**: Sends a redirect response to the client, telling it to request a new path.
    -   `path` (required): The path to redirect to.
    -   `contentType`: The `Content-Type` of the response.
    -   `encoding`: The character encoding used for URL parameter encoding.
    -   `excludeNullParameters`: If `true`, excludes parameters with `null` values.
    -   `excludeEmptyParameters`: If `true`, excludes parameters with empty string values.
    -   `default`: Whether this is the default response (`true` or `false`).

    ```xml
    <translet name="/login/process" method="POST">
        <action bean="authService" method="login"/>
        <!-- After successful login, redirect to the user's dashboard -->
        <redirect path="/dashboard"/>
    </translet>
    ```

### 5.4. Automatic Translet Creation with `<translet scan>`

For applications with many simple, view-based pages, defining a `<translet>` for each one can become repetitive. Aspectran provides a powerful `scan` feature to automatically generate translets by scanning a directory for view files (like JSP, Thymeleaf, Pebble, etc.).

-   `scan`: Specifies a base directory and a pattern (using Ant-style wildcards) to find files.
-   `mask`: Defines a pattern to extract a part of the scanned file's path to use as the translet's `name`. The portion of the path matched by the wildcard in the `mask` is captured.

**Example: Scanning for View Files**

Imagine you have a `webapp/WEB-INF/views` directory with the following structure:
```
/WEB-INF/views/
├── user/
│   ├── profile.jsp
│   └── list.jsp
└── index.jsp
```

You can create translets for all `.jsp` files with a single definition:
```xml
<!--
  This will create three translets:
  - name="/user/profile" -> dispatches to /WEB-INF/views/user/profile.jsp
  - name="/user/list"    -> dispatches to /WEB-INF/views/user/list.jsp
  - name="/index"        -> dispatches to /WEB-INF/views/index.jsp
-->
<translet name="/*" scan="/WEB-INF/views/**/*.jsp" mask="/WEB-INF/views/**/*.jsp">
    <description>
        Automatically creates translets for all JSP files under the /WEB-INF/views/ directory.
        The translet name is derived from the file path, and the dispatch path is constructed using a wildcard pattern.
    </description>
    <dispatch name="/WEB-INF/views/*.jsp"/>
</translet>
```

**How it works:**
1.  The `scan` attribute finds all files ending with `.jsp` under `/WEB-INF/views`.
2.  For a file like `/WEB-INF/views/user/profile.jsp`, the `mask` `/WEB-INF/views/**/*.jsp` is applied. Excluding the literal parts of the `mask` pattern (`"/WEB-INF/views/"`, `".jsp"`), `"user/profile"` corresponding to the wildcard `**` is captured.
3.  This captured value (`"user/profile"`) is substituted for `*` in `name="/*"`, producing the translet name `"/user/profile"`, and likewise substituted for `*` in `<dispatch name="/WEB-INF/views/*.jsp"/>`, dispatching to `"/WEB-INF/views/user/profile.jsp"`. (If a `ViewDispatcher` is already configured with a prefix and suffix, you can also specify `<dispatch name="/"/>` concisely.)

## 6. Schedule-related Elements (`<schedule>`)

Defines a **schedule rule** to execute tasks periodically or at a specific time according to a predefined schedule. A schedule rule represents a **group of jobs that share a single execution cycle (trigger)**. Aspectran has a powerful scheduling framework built into its core, based on the Quartz scheduler.

#### `<schedule>` Attribute Details

-   `id`: A unique ID to identify the schedule rule.

### 6.1. `<scheduler>` and `<trigger>`

The `<scheduler>` element specifies the scheduler bean that will handle this schedule rule and defines a `<trigger>`, which precisely controls when the job group is executed.

#### `<scheduler>` Attribute Details

-   `bean`: Specifies the ID of the scheduler bean that will handle this schedule rule. If not specified, the `defaultSchedulerBean` defined in `<settings>` will be used.

#### `<trigger>` Attribute Details

-   `type` (required): Specifies the trigger type. It supports two types: `simple` and `cron`.
-   The detailed properties of the trigger are written directly in the body of the `<trigger>` element using APON format.

#### `simple` Trigger

Used to repeat a task at simple intervals. It is suitable for scenarios like "start 10 seconds from now, and run every hour, for a total of 5 times."

-   **Main Attributes:**
    -   `startDelaySeconds`: The time to delay the first execution after the scheduler has started (in seconds).
    -   `intervalInSeconds`, `intervalInMinutes`, `intervalInHours`: The time interval for repetition.
    -   `repeatCount`: The number of times to repeat after the first execution (`-1` for infinite repeat).
    -   `repeatForever`: If set to `true`, repeats indefinitely.

-   **Example (XML):** Repeat indefinitely every hour.
    ```xml
    <schedule id="my-simple-schedule">
        <scheduler bean="mainScheduler">
            <trigger type="simple">
                startDelaySeconds: 10
                intervalInHours: 1
                repeatForever: true
            </trigger>
        </scheduler>
        <job translet="/batch/simple-task"/>
    </schedule>
    ```

#### `cron` Trigger

Used to execute tasks according to a complex calendar-related schedule, such as "every Friday at 5:30 PM" or "at 1 AM on the last day of every month."

-   **Main Attributes:**
    -   `expression`: A Cron expression string that defines the execution schedule.

-   **Example (XML):** Run every night at 11:50 PM.
    ```xml
    <schedule id="my-cron-schedule">
        <scheduler bean="mainScheduler">
            <trigger type="cron">
                expression: 0 50 23 * * ?
            </trigger>
        </scheduler>
        <job translet="/batch/daily-report"/>
    </schedule>
    ```

### 6.2. `<job>`

Specifies the actual task to be executed by the scheduler, i.e., the translet. You can define multiple `<job>` elements within a single `<schedule>` rule to execute several tasks in the same cycle.

#### `<job>` Attribute Details

-   `translet` (required): Specifies the name of the translet to be executed.
-   `disabled`: If set to `true`, the job is disabled. The default is `false`.

### 6.3. Full Configuration Example

The following is a complete example that defines a scheduler bean and uses it to execute two batch translets at a specific time every day.

```xml
<!-- 1. Define a Quartz-based scheduler bean -->
<bean id="mainScheduler" class="com.aspectran.core.scheduler.support.QuartzSchedulerFactoryBean">
    <property type="properties" name="quartzProperties">
        <entry name="org.quartz.scheduler.instanceName">MainScheduler</entry>
        <entry name="org.quartz.threadPool.threadCount">10</entry>
    </property>
</bean>

<!-- 2. Define a schedule rule -->
<schedule id="daily-batch">
    <description>Performs daily report generation and log archiving at midnight every day.</description>
    
    <!-- Execution cycle: every day at midnight -->
    <scheduler bean="mainScheduler">
        <trigger type="cron">
            expression: 0 0 0 * * ?
        </trigger>
    </scheduler>

    <!-- List of jobs to execute -->
    <job translet="/batch/daily-report-generator"/>
    <job translet="/batch/log-archiver"/>
</schedule>
```
In the configuration above, the `daily-batch` schedule is managed by `mainScheduler`. According to the Cron expression, it executes the two translets, `/batch/daily-report-generator` and `/batch/log-archiver`, every day at midnight.

## 7. Template-related Elements (`<template>`)

Defines reusable templates at the top level. The defined template can be referenced and rendered anywhere in the application using the `~{templateId}` token.

#### `<template>` Attribute Details

-   `id`: A unique ID to identify the template.
-   `engine`: Specifies the ID of the template engine bean to use.
    -   If omitted or set to `token` (default), Aspectran's built-in token engine is used to parse `${...}` and `@{...}` tokens.
    -   If set to `none`, the content is treated as raw text.
    -   Otherwise, it specifies the ID of an external template engine bean (e.g., FreeMarker, Pebble).
-   `name`: Specifies the name or path of the template.
-   `file`: Specifies the template file based on a file system path.
-   `resource`: Specifies the template resource based on a classpath path.
-   `url`: Specifies a remote template via a URL.
-   `style`: Specifies the text style (`apon`, `compact`, `compressed`).
    -   `apon`: Preserves indentation and line breaks using the pipe (`|`) character.
    -   `compact`: Trims leading/trailing whitespace on each line and removes blank lines.
    -   `compressed`: Removes all line breaks and leading/trailing whitespace on each line to compress the text onto a single line.
-   `contentType`: Specifies the `Content-Type` of the template result.
-   `encoding`: Specifies the character encoding of the template file.
-   `noCache`: If set to `true`, the template is not cached. The default is `false`.

### 7.1. Example: Defining a Reusable Token Template

This example defines a simple text template using the `apon` style for readability and token expressions for dynamic values.

```xml
<!-- Define a reusable template at the top level -->
<template id="welcomeMailTemplate" style="apon">
    |Dear @{user^name},
    |
    |Welcome to Aspectran!
    |Your current point balance is: #{pointService^points}
    |
    |Best regards,
    |The Aspectran Team
</template>
```

### 7.2. Example: Using a Template in a Translet

You can use the `~{templateId}` token to render the defined template within a `<transform>` response.

```xml
<translet name="/mail/welcome">
    <action id="user" bean="userService" method="getUser"/>
    <transform format="text">
        <template>~{welcomeMailTemplate}</template>
    </transform>
</translet>
```
In this example, when `/mail/welcome` is requested, the `welcomeMailTemplate` is rendered. The `@{user^name}` and `#{pointService^points}` tokens inside the template are evaluated, and the resulting text is returned as the response.

## 8. Exception Handling (`<exception>`)

Aspectran provides a decentralized way to handle exceptions declaratively, defining handlers within the context where an error might occur. This is done using the `<exception>` element, which can be defined inside a `<translet>` or an `<aspect>`. There is no single, top-level global exception handler block; instead, handlers are co-located with the rules they protect.

### 8.1. Exception Handling in Translets

You can define an `<exception>` block directly inside a `<translet>` to handle exceptions that occur during its execution. This is useful for translet-specific error responses, such as returning a custom JSON error message for an API endpoint.

The `<exception>` block contains one or more `<thrown>` elements, each configured to catch specific exception types.

-   **`<thrown>`**: Defines a handler for one or more exception types.
    -   `type` (optional): A comma-separated list of fully qualified exception class names.
    -   If `type` is omitted, the `<thrown>` block acts as a default handler for any exceptions not caught by other, more specific handlers in the same `<exception>` block.

Inside a `<thrown>` block, you can define a response using `<transform>`, `<dispatch>`, or `<redirect>`. (`<forward>` is not allowed because forwarding to another translet during exception handling could trigger a new exception and cause an infinite loop.)

**Example: API Exception Handling in a Translet**

```xml
<translet name="/api/users/${userId}">
    <action id="user" bean="userService" method="getUserById"/>
    <transform format="json"/>

    <!-- Exception handling specific to this translet -->
    <exception>
        <thrown type="com.example.app.exceptions.UserNotFoundException">
            <!-- Dispatch to a generic 404 error page -->
            <dispatch name="error/404"/>
        </thrown>
        <thrown type="java.lang.IllegalArgumentException">
            <transform format="json">
                <template>
                    { "error": "Invalid Argument", "message": "The user ID must be a number." }
                </template>
            </transform>
        </thrown>
    </exception>
</translet>
```

### 8.2. Exception Handling in Aspects

Exception handling can also be defined within an `<aspect>`. This allows you to centralize exception handling logic that applies across multiple joinpoints (translets or bean methods), making it a powerful tool for cross-cutting concerns like logging or security.

**Example: Centralized Service Layer Exception Logging**

```xml
<aspect id="serviceLayerExceptionLogger">
    <joinpoint>
        pointcut: {
            +: **@*Service^*
        }
    </joinpoint>
    <exception>
        <description>Catches all exceptions in the service layer and logs them.</description>
        <thrown>
            <action bean="exceptionLoggingAdvice" method="logException"/>
        </thrown>
    </exception>
</aspect>

<bean id="exceptionLoggingAdvice" class="com.example.app.aop.ExceptionLoggingAdvice"/>
```
In this example, any exception thrown from a method in a bean whose ID ends with "Service" will be caught. The aspect then invokes the `logException` method on the `exceptionLoggingAdvice` bean to log the error, without stopping the exception from propagating further (unless a response is reserved in the exception rule).

### 8.3. Exception Handling Priority and Evaluation Rules

When an exception occurs during application execution, the Aspectran framework handles it consistently and safely according to predefined rules and evaluation priorities:

-   **Translet-level Exception Handling First**:
    -   When an exception occurs during the execution of a translet, the `<exception>` rules declared directly inside that `<translet>` are **always evaluated and executed first**, before any advice aspect exception rules.
    -   This allows endpoint-specific error handling (such as returning custom JSON error responses for specific APIs) to take precedence over shared or global aspects.
-   **Aspect Exception Rule Ordering (Based on `order` Attribute)**:
    -   When multiple aspects match a joinpoint, their `<exception>` rules are strictly sorted in ascending order of the aspect's `order` attribute (0, 1, 2...) and executed sequentially.
    -   For instance, giving a transaction rollback aspect `order="0"` ensures that it runs before business logging aspects (`order="1"`), guaranteeing that rollbacks occur with the highest priority without omission.
-   **Most Specific Exception Type Matching**:
    -   When multiple `<thrown>` elements are defined within a single `<exception>` block, the framework analyzes the class inheritance hierarchy of the thrown exception and selects the `<thrown>` block with the most specific matching `type`.
    -   A `<thrown>` element without a `type` attribute acts as a fallback default handler, catching all remaining exceptions that do not match more specific types.
-   **Response Reservation Precedence**:
    -   When multiple exception handling rules define a response (`<transform>`, `<dispatch>`, or `<redirect>`), **the response from the first matched rule is reserved (`reserveResponse`) and used as the final response** returned to the client.
    -   Response definitions in subsequent rules executed after a response has already been reserved are skipped, while non-response actions (such as logging or auditing actions) continue to execute normally.
-   **Fault-Tolerant Isolation**:
    -   The framework core wraps the execution of each exception rule and action in its own isolated `try-catch` block. Even if an action within an exception handler fails and throws an error, the failure is logged and subsequent exception rules (such as resource cleanup and rollback) continue to execute to completion, safeguarding system stability.
