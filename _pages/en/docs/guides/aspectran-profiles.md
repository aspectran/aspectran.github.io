---
title: Aspectran Profiles
subheadline: Core Guides
---

Aspectran's Profiles feature is a powerful tool that allows you to enable or disable parts of an application's configuration only in specific environments. It is especially useful when you need to use different database connection information or bean configurations depending on the execution environment, such as development (`dev`), testing (`test`), or production (`prod`).

This document provides a detailed guide covering everything from profile activation, precedence rules, expression syntax, and conditional configuration using XML and annotations, to accessing profiles in Java code and a practical real-world example.

## 1. Activating Profiles

You can specify which profiles to activate when running an application through JVM System Properties or through the `context.profiles` configuration in `aspectran-config.apon`. Aspectran provides three profile roles:

### 1.1. Main Properties and Configuration Keys

*   **`aspectran.profiles.active`** (`context.profiles.active`): Specifies the names of the profiles to activate. To activate multiple profiles simultaneously, list them separated by a comma (`,`).
*   **`aspectran.profiles.default`** (`context.profiles.default`): Specifies the default profiles to be activated when no `active` profiles are set.
*   **`aspectran.profiles.base.{contextName}`** / **`aspectran.profiles.base`** (`context.profiles.base`): Specifies the **base profiles that must always be active** regardless of whether `active` or `default` profiles are set.
    *   When `context.name` is configured in `aspectran-config.apon` (e.g., `root`, `appmon`), the JVM system property must use the **`aspectran.profiles.base.{contextName}`** format (e.g., `aspectran.profiles.base.root`). `aspectran.profiles.base` is only checked when `contextName` is not set (`null`).

**`aspectran-config.apon` Configuration Example:**
```apon
context: {
    name: root
    rules: /config/aspectran-rules.xml
    profiles: {
        default: [
            dev
        ]
    }
}
```

### 1.2. Execution Examples and Precedence Rules

**Activating a single profile:**
Run the application with the `dev` profile active.
```bash
java -Daspectran.profiles.active=dev -jar my-application.jar
```

**Activating multiple profiles:**
Run the application with both `prod` and `metrics` profiles active simultaneously.
```bash
java -Daspectran.profiles.active=prod,metrics -jar my-application.jar
```

**Specifying a context-specific base profile:**
Always keep the `standalone` base profile active for the `root` context while setting the active profile to `prod`.
```bash
java -Daspectran.profiles.base.root=standalone -Daspectran.profiles.active=prod -jar my-application.jar
```

**Precedence and Evaluation Rules:**
1. **`base` profiles are always active**: Any profile included in `base` remains active regardless of what is set in `active` or `default`.
2. **`default` profiles apply only when `active` is empty**: If one or more `active` profiles are specified, `default` profiles are not activated.
3. **System property precedence for `base`**: If `aspectran.profiles.base.{contextName}` (or `aspectran.profiles.base` when `contextName == null`) is present as a system property, `context.profiles.base` in `aspectran-config.apon` is ignored.
4. **APON precedence note for `active` and `default`**: If `active` or `default` is already specified in `context.profiles` in `aspectran-config.apon`, those lists are already populated during `EnvironmentProfiles` initialization, so JVM system properties (`-Daspectran.profiles.active`, `-Daspectran.profiles.default`) are not consulted. Therefore, to allow switching environments from the command line using `-Daspectran.profiles.active=prod`, leave `active` unset in `aspectran-config.apon` and specify only `default: [ dev ]`.

### 1.3. Profile Inheritance and Base Profiles in Multi-Context Environments

When working in a multi-context environment where parent (`root`) and child contexts coexist, it is essential to understand the resource boundary and profile inheritance mechanisms between contexts.

#### 1.3.1. Field-Level Fallback for Profile Inheritance
The `context` configuration (`rules`, `scan`, `resources`, etc.) of each context is strictly isolated to prevent component collisions and preserve clean resource boundaries. However, the `profiles` configuration automatically inherits settings from the parent context using a **field-level fallback** approach to ensure consistent runtime environments (such as `dev`, `prod`, etc.) across the entire application.

*   **Field-Level Fallback Principles**:
    *   **Full Inheritance When Omitted**: If the child context's configuration file (APON) does not define a `profiles` section at all, it inherits and uses the parent context's profile configurations (`base`, `default`, `active`) in their entirety.
    *   **Selective Override and Fallback When Partially Defined**: If a child context defines only a specific setting (e.g., `base`), the explicitly defined setting takes precedence (overrides), while any omitted settings (e.g., `default`) automatically fall back to the parent context's configuration.
    *   **No Blind Merging**: Rather than indiscriminately merging profile lists, Aspectran evaluates missing fields on an individual basis. This prevents unintended parent profiles from polluting the child context while seamlessly propagating global runtime environments.

> 💡 **NOTE: Practical Examples**
> *   **When the child context defines no profiles**: The parent context's `default: [ dev ]` setting applies directly to the child context, making `acceptsProfiles("dev")` evaluate to `true`.
> *   **When the child context defines only `base`**: The child context's own `base: [ console.ui ]` profile is activated, while the omitted `default(dev)` profile is inherited from the parent context and remains active.
> *   **When the child context explicitly specifies `default: [ prod ]`**: The child context's own `default` setting takes precedence and overrides the parent's `dev` profile.

#### 1.3.2. Context-Specific Base Profiles
When a specific child context requires dedicated base profiles, you can declare them directly under `profiles.base` in the child context's APON file or inject them dynamically via JVM system properties.

*   **Syntax**: `-Daspectran.profiles.base.{contextName}={profileName}`
*   **Example**: `-Daspectran.profiles.base.appmon=gateway` (Activates `gateway` as the base profile for the `appmon` context)
*   **Configuration File Example** (`system.properties` in `aspectran-config.apon`):
    ```apon
    system: {
        properties: {
            aspectran.profiles.base.appmon: "h2,appmon.standalone"
            aspectran.profiles.base.console: "mariadb,demo,console.ui"
            aspectran.profiles.base.jpetstore: "oracle"
        }
    }
    ```

Properties declared in `system.properties` are only applied if no system property with the same name is already set in the JVM (`System.getProperty(name) == null`). Consequently, passing `-Daspectran.profiles.base.appmon=...` on the command line takes precedence over `system.properties`.

> ⚠️ **WARNING: Overriding Behavior via System Properties**\
> Even if base profiles are pre-configured in the child context's APON (`context.profiles.base`) or inherited from a parent context, injecting profiles via JVM system properties (`-Daspectran.profiles.base.{contextName}`) will **completely override (ignore and overwrite)** the pre-configured base profiles instead of appending to them.\
> To use both existing and system property settings, you must specify all target profile names in the system property value. (e.g., `-Daspectran.profiles.base.appmon=appmon.standalone,mariadb`)

## 2. Profile Expression Syntax

In addition to simply writing a profile name, you can use logical operators to create complex activation conditions.

### 2.1. Logical Operators

*   **`!` (NOT)**: Indicates the condition is met when a specific profile is **not** active.
    - Example: `profile="!dev"` (Active when `dev` is NOT active)
*   **`()` (AND)**: Indicates that **all** listed profiles in the parentheses must be active.
    - Example: `profile="(prod, metrics)"` (Active when both `prod` AND `metrics` are active)
*   **`[]` (OR)**: Indicates that the condition is met if **at least one** of the listed profiles is active.
    - Example: `profile="[dev, test]"` (Active when either `dev` OR `test` is active)
*   **Default Operation (OR)**: Listing profiles separated by a comma without a symbol is treated as an OR operation.
    - Example: `profile="dev, test"` (Active when either `dev` OR `test` is active)

### 2.2. Syntax Summary Examples

| Expression | Description |
| :--- | :--- |
| `dev` | When the `dev` profile is active |
| `!dev` | When the `dev` profile is not active |
| `dev, test` | When either `dev` or `test` profile is active (OR) |
| `(prod, metrics)` | When both `prod` and `metrics` profiles are active (AND) |
| `!(prod, metrics)` | When both `prod` and `metrics` are not active at the same time |
| `![a, b]` | When neither `a` nor `b` is active (`!a` AND `!b`) |
| `([a, b], c)` | When (either `a` or `b` is active) AND `c` is active |
| `[(dev, test), prod]` | When (both `dev` and `test` are active) **OR** `prod` is active |

### 2.3. Cautions When Writing Expressions

*   **Multiple Negations**: Because top-level commas represent OR, `!a, !b` evaluates as `(!a) OR (!b)` (i.e., `true` as long as either `a` or `b` is inactive). To express "neither `a` nor `b` is active," use `![a, b]` or `(!a, !b)`.
*   **Invalid Syntax**: Individual profile names cannot begin with `!`, and mismatched parentheses (`()`, `[]`), missing commas (`,`), or standalone/trailing `!` operators throw an `IllegalArgumentException` (`Malformed profile expression`).

## 3. Conditional Configuration in XML

In XML configuration files, you use the `profile` attribute on various elements to apply conditional settings. However, it is important to note that not all elements support the `profile` attribute directly.

### 3.1. Supported Elements and Wrapper Elements

The following elements in Aspectran's XML schema (`aspectran-9.dtd`) can have the `profile` attribute directly:

*   **Wrapper Elements**: `<arguments>`, `<properties>`, `<parameters>`, `<attributes>`
*   **Rule / Metadata Elements**: `<environment>`, `<append>`, `<description>`

**CRITICAL NOTE:**
Individual elements such as `<bean>`, `<property>`, `<parameter>`, `<attribute>`, and `<argument>` **do not directly support** the `profile` attribute. To apply a profile to these items, you must use their corresponding **wrapper elements**.

Each wrapper element serves the following purpose:

*   **`<arguments>`**: A group of constructor or method arguments for a bean or action (inside `<bean>`, `<action>`, `<invoke>`).
*   **`<properties>`**: A group of properties for an environment, bean, or action (inside `<environment>`, `<bean>`, `<action>`, `<invoke>`).
*   **`<parameters>`**: A group of request parameters (inside `<translet>`, `<request>`, `<include>`, `<redirect>`).
*   **`<attributes>`**: A group of request attributes (inside `<translet>`, `<request>`, `<include>`, `<forward>`).

These wrapper elements can contain multiple `<item>` elements, and all items within them become valid only when the profile specified on the wrapper element is active.

### 3.2. Grouping and Merging with `<environment>` and Wrapper Elements

To activate global environment properties (referenced via `%{...}` tokens) only in specific profiles, place the `profile` attribute on `<environment>`, or nest `<properties profile="...">` inside `<environment>`. (Note that `<properties>` cannot be placed directly under the root `<aspectran>` element; it must reside inside `<environment>`, `<bean>`, `<action>`, or `<invoke>`.)

```xml
<aspectran>
    <!-- Environment property group active only in the 'dev' profile -->
    <environment profile="dev">
        <properties>
            <item name="service.url">http://dev.api.example.com</item>
            <item name="debug.mode" valueType="boolean">true</item>
        </properties>
        <properties profile="local">
            <!-- Overrides service.url when both 'dev' and 'local' are active -->
            <item name="service.url">http://localhost:8080/api</item>
        </properties>
    </environment>

    <!-- Environment property group active only in the 'prod' profile -->
    <environment profile="prod">
        <properties>
            <item name="service.url">https://api.example.com</item>
            <item name="debug.mode" valueType="boolean">false</item>
        </properties>
    </environment>
</aspectran>
```

When multiple `<properties>` (or `<arguments>`, `<parameters>`, `<attributes>`) blocks appear within the same parent element (such as `<environment>` or `<bean>`), Aspectran's `RuleProfileEvaluator` **merges** all matching blocks in declaration order. Placing a default `<properties>` block first followed by `<properties profile="prod">` lets you keep shared defaults while overriding specific keys per profile.

### 3.3. Registering Beans by Profile (`<append>`) and `<description>`

Since the `<bean>` element does not support the `profile` attribute, if you need to register completely different beans depending on the environment, you should separate the configuration files and use the `<append>` element.

```xml
<aspectran>
    <!-- Includes settings from dev-beans.xml only when the 'dev' profile is active -->
    <append resource="config/dev-beans.xml" profile="dev"/>

    <!-- Includes settings from prod-beans.xml only when the 'prod' profile is active -->
    <append resource="config/prod-beans.xml" profile="prod"/>
</aspectran>
```

You can also add the `profile` attribute to `<description>` elements to display different context descriptions or shell greetings depending on the active environment:

```xml
<aspectran>
    <description profile="dev" style="apon">
        |{{YELLOW}}[DEV MODE]{{reset}} Running in development environment.
    </description>
    <description profile="prod" style="apon">
        |{{GREEN}}[PROD MODE]{{reset}} Running in production environment.
    </description>
</aspectran>
```

## 4. Conditional Configuration with Annotations

When defining beans or translets in Java code, you can use the `@Profile` annotation and the `profile` attribute on related annotations to specify conditions intuitively. `@Profile` supports all profile expressions described in Section 2 (such as `"!dev"` or `"(prod, metrics)"`).

### 4.1. Class-level Configuration (`@Profile`)

Use `@Profile` alongside `@Component` to make an entire class be registered only when the profile matches. If the condition does not match, the entire class—including any `@Bean`, `@Aspect`, `@Schedule`, or request-mapping (`@Request*`) methods declared on it—is excluded from the container and rule registries.

```java
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.annotation.Profile;

@Component
@Profile("dev")
public class DevDataService implements DataService {
    // This class is registered in the bean container only when the 'dev' profile is active.
}
```

### 4.2. Method-level Configuration (`@Bean`, `@Request*`)

You can apply `@Profile` not only to `@Bean` factory methods inside a configuration class, but also directly to request-mapping methods such as `@Request`, `@RequestToGet`, or `@RequestToPost`.

```java
@Component
public class AppConfig {

    @Bean
    @Profile("prod")
    public DataSource dataSource() {
        // MySqlDataSource is created as a bean only in the 'prod' profile.
        return new MySqlDataSource();
    }

    @Request("/debug/env")
    @Profile("!prod")
    @Transform(FormatType.JSON)
    public Map<String, Object> debugEnv() {
        // The '/debug/env' translet is registered only when the 'prod' profile is NOT active.
        return Map.of("status", "debug-enabled");
    }

}
```

### 4.3. `profile` Attribute on Lifecycle and Request Data Annotations

Several annotations provide a built-in `profile` attribute for conditional lifecycle execution or conditional parameter/attribute binding:

*   **`@Initialize(profile = "...")` / `@Destroy(profile = "...")`**: Executes bean initialization or destruction callbacks only when the specified profile matches.
*   **`@ParamItem(name = "...", value = "...", profile = "...")`**: Adds a request parameter on `@Request*` or `@Redirect` only in matching profiles.
*   **`@AttrItem(name = "...", value = "...", profile = "...")`**: Adds a request attribute on `@Request*` or `@Forward` only in matching profiles.

```java
@Component
public class CacheWarmupService {

    @Initialize(profile = "prod")
    public void warmupCache() {
        // Runs cache warmup at startup only in the 'prod' environment
    }

}
```

## 5. Querying Profiles in Java Code (`Environment` API)

When you need to check active profiles dynamically inside Java code, use the `Environment` interface.

You can obtain the `Environment` instance in any of the following ways:
*   Call `translet.getEnvironment()` inside a translet method, or declare `Environment` directly as an action method parameter for automatic injection
*   Implement the `EnvironmentAware` interface (`setEnvironment(Environment environment)`) on a bean class
*   Call `activityContext.getEnvironment()`

**Main Methods:**
*   `matchesProfiles(String profileExpression)`: Evaluates whether a profile expression (e.g., `"!(dev, test)"`) matches the current environment.
*   `acceptsProfiles(String... profiles)`: Checks whether at least one of the specified profiles matches (supports `!` prefix).
*   `getBaseProfiles()` / `getActiveProfiles()` / `getDefaultProfiles()`: Returns the configured base, active, or default profiles arrays.
*   `getCurrentProfiles()`: Returns the effective profiles (`active` if non-empty, otherwise `default`).

```java
@Component
public class EnvironmentCheckAction {

    public String check(Translet translet) {
        Environment env = translet.getEnvironment();
        if (env.matchesProfiles("(prod, metrics)")) {
            return "Production metrics enabled";
        }
        return "Current profiles: " + Arrays.toString(env.getCurrentProfiles());
    }

}
```

## 6. Practical Example: Environment-specific Database Configuration

The recommended approach is to use `PropertiesFactoryBean` to load different `.properties` files for each profile and reference them in other beans.

**`config/db.xml`**
```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>
    <description>Configures database connection settings by environment.</description>

    <!-- 1. Bean that loads the appropriate configuration file based on the profile -->
    <bean id="dbProperties" class="com.aspectran.core.support.PropertiesFactoryBean">
        <properties>
            <!-- Set to ignore errors if the file is missing -->
            <item name="ignoreInvalidResource" valueType="boolean">true</item>
        </properties>
        
        <!-- Configuration file location for 'h2' profile -->
        <properties profile="h2">
            <item name="locations" type="array">
                <value>classpath:config/db/db-h2.properties</value>
            </item>
        </properties>
        
        <!-- Configuration file location for 'mysql' profile -->
        <properties profile="mysql">
            <item name="locations" type="array">
                <value>classpath:config/db/db-mysql.properties</value>
                <value>/config/external/db-prod.properties</value>
            </item>
        </properties>
    </bean>

    <!-- 2. Configure the actual Data Source using loaded properties -->
    <!-- Use expressions in the form of #{dbProperties^key} to reference values. -->
    <bean id="dataSource" class="com.zaxxer.hikari.HikariDataSource" destroyMethod="close">
        <property name="driverClassName">#{dbProperties^driver}</property>
        <property name="jdbcUrl">#{dbProperties^url}</property>
        <property name="username">#{dbProperties^username}</property>
        <property name="password">#{dbProperties^password}</property>
    </bean>

</aspectran>
```

By leveraging Aspectran's Profiles feature like this, you can build applications that flexibly adapt to various execution environments through configuration and execution options alone, without any code changes.
