---
title: Aspectran Property Configuration and Utilization
subheadline: Core Guides
---

Aspectran provides a hierarchical property system that supports flexible configuration management based on execution environments, as well as runtime dynamic evaluation and caching. Developers can manage application settings through various injection paths and reference them easily via AsEL tokens and Java APIs.

## 1. Property Injection Methods

There are several paths for injecting properties from outside the application or from internal configuration files.

### 1.1. JVM System Properties (`-D` Option)
This is the most common method, injecting properties in the form of `-Dproperty.name=value` when starting the Java application.

```bash
java -Daspectran.profiles.active=prod -Dapp.port=8080 -jar my-application.jar
```

### 1.2. Deployment Configuration for Production (`app.conf` and `run.options`)
For Aspectow-based applications, properties can be managed through the **`ASPECTRAN_OPTS`** environment variable in the `setup/app.conf` deployment configuration file. When `startup.sh` runs, it sources `app.conf` and delegates to `jsvc-daemon.sh`; both `daemon.sh` and `jsvc-daemon.sh` pass the `-D` options in `$ASPECTRAN_OPTS` to the Java runtime.

```bash
# Example in setup/app.conf
export ASPECTRAN_OPTS="-Daspectran.profiles.active=prod"
```

Runtime JVM settings such as `JAVA_HOME`, heap memory (`JVM_MS`, `JVM_MX`), and thread stack size (`JVM_SS`) are configured in `app/bin/run.options`.

### 1.3. Initial Application Configuration (`aspectran-config.apon`)
Properties can be defined in the `system.properties` section within the `aspectran-config.apon` file, which is the core configuration for the application. The values defined here are internally registered via `System.setProperty()` during application startup.

```apon
system: {
    properties: {
        # Example: Setting for a specific system library
        jboss.threads.eqe.statistics: true
    }
}
```

Properties in `system.properties` are only registered if no system property with the same name is already set in the JVM (`System.getProperty(name) == null`). Consequently, command-line `-D` options and `ASPECTRAN_OPTS` take precedence over `system.properties`. In addition, if `aspectran.encryption.*` properties are set via `system.properties`, `PBEncryptionUtils.reload()` is automatically invoked so they take effect immediately when parsing subsequent rule files.

## 2. Aspectran-specific Properties

These are reserved properties used to control the behavior of the Aspectran framework or to enable its core features.

### 2.1. Profile Control
Used to enable or disable configuration blocks based on the environment.
*   `aspectran.profiles.active`: Specifies the profiles to activate currently. (Multiple profiles can be separated by commas)
*   `aspectran.profiles.default`: The default profile applied when no active profile is specified.
*   `aspectran.profiles.base.{contextName}` / `aspectran.profiles.base`: Base profiles that are always active regardless of environment. When `context.name` is configured in `aspectran-config.apon`, Aspectran checks `aspectran.profiles.base.{contextName}` (e.g., `aspectran.profiles.base.root`); `aspectran.profiles.base` is only checked when `context.name` is unset (`null`).

### 2.2. Context-based Base Profiles
In a multi-context environment, you can specify a base profile to be applied only to a specific context.

> 💡 **Note**\
> Each context maintains its own isolated `Environment` instance and `<environment>` properties. However, `context.profiles` settings (`base`, `default`, `active`) in `aspectran-config.apon` are automatically inherited from the parent (`root`) context to child contexts via **field-level fallback**. When you need to attach or pin dedicated base profiles to a specific child context, use `profiles.base` or a context-specific system property.

> ⚠️ **WARNING: Overriding Profiles with System Properties**\
> Even if certain profiles are pre-configured in the `profiles.base` section of `aspectran-config.apon`, providing a JVM system property (`-Daspectran.profiles.base.{contextName}`) will **completely override (overwrite and ignore)** the existing APON configuration instead of appending to it.\
> For example, if `appmon.standalone` is defined in APON and you set `-Daspectran.profiles.base.appmon=mariadb`, the `appmon.standalone` profile is ignored and only `mariadb` becomes active as the base profile. To keep existing profiles, you must specify them together in the system property value. (e.g., `appmon.standalone,mariadb`)

*   **Syntax**: `-Daspectran.profiles.base.{contextName}={profileName}`
*   **Example**: `-Daspectran.profiles.base.appmon=mariadb` (Fixes the default DB setting for the `appmon` context to mariadb)

### 2.3. Path and Logging Settings
Control the application's base path, working directories, log storage locations, and logging behavior. When an explicit `aspectran.basePath` is configured, Aspectran **automatically creates missing subdirectories (`mkdirs()`)** for `workPath`, `tempPath`, `commandsPath`, `logsDir`, and any explicitly specified `archivedLogsDir`.

*   `aspectran.basePath`: The root directory of the application. If the specified path is not an existing valid directory, Aspectran does not create it and throws an `IOException`. (If omitted, a temporary directory is created and used without auto-creating subdirectories.)
*   `aspectran.workPath`: The application's working directory. (Default: `basePath/work`)
*   `aspectran.tempPath`: The directory for storing temporary files. (Default: `basePath/temp`)
*   `aspectran.commandsPath`: The directory used by daemon file commanders and related components. (Default: `basePath/cmd`)
*   `aspectran.logsDir`: The directory for storing log files. (Default: `basePath/logs`). Can also be configured via `logging.logsDir` in `aspectran-config.apon`, with the JVM system property (`-Daspectran.logsDir`) taking precedence.
*   `aspectran.archivedLogsDir`: The directory for storing archived logs. Verified and created on startup only when explicitly specified; if omitted, the default path `${logsDir}/archived` is computed and registered as the system property.
*   `aspectran.logCharset`: The charset to be used when logging. (Default: `UTF-8`, synchronized with `logging.charset`)
*   `aspectran.logging.console`: Forces console logging output (`CONSOLE` appender) to be enabled or disabled (`true`/`false`). Passed automatically when running `app/bin/shell.sh --debug` or `daemon.sh --debug`, attaching a temporary console appender right from boot buffering and taking precedence over `logging.console` in `aspectran-config.apon`.

### 2.4. Framework Functional Settings
*   `aspectran.encryption.algorithm`: The algorithm used to decrypt encrypted values in configuration files. (Default: `PBEWITHHMACSHA256ANDAES_128`)
*   `aspectran.encryption.password`: The password used for encryption and decryption.
*   `aspectran.encryption.salt`: Specifies a fixed salt for PBE encryption when needed.
*   `aspectran.properties.encoding`: The encoding used by `PropertiesLoaderUtils` when loading `.properties` files. (Default: **`UTF-8`**. Resolved dynamically on each load, so specify this only when another encoding such as legacy `ISO-8859-1` is required. `.xml` files are loaded via `loadFromXML()`, and `*encrypted.properties` files automatically decrypt encrypted values.)
*   `com.aspectran.core.context.builder.debugMode`: Enables or disables builder debug mode, which cross-validates XML rule configurations by converting them to APON syntax during context building (`true`/`false`). This is completely separate from log levels and console logging output (`aspectran.logging.console`).
*   `com.aspectran.core.context.builder.useAponToLoadXml`: Specifies whether XML rule files should be converted and cached via APON during loading (`true`/`false`).

## 3. Rule-based Environment Configuration (XML `<environment>`)

Properties are defined within XML rule files, and different sets of configurations can be organized for different environments using the `profile` attribute.

### 3.1. Profile Branching of the `<environment>` Element
By assigning a `profile` attribute to the `<environment>` tag itself, you can ensure that a specific set of properties is loaded only in a particular environment.

```xml
<!-- Property set active only in the production (prod) environment -->
<environment profile="prod">
    <property name="db.url">jdbc:mysql://prod-server:3306/prod_db</property>
</environment>

<!-- Property set active when not in the production environment -->
<environment profile="!prod">
    <property name="db.url">jdbc:h2:mem:testdb</property>
</environment>
```

### 3.2. Property Redefinition and Caching (Property Chaining)
When a property value definition refers to another property token (`%{...}`), Aspectran **caches** the result to ensure consistency. Redefining a property within another property is treated as an intent to fix the value in its evaluated state for subsequent use.

*   **How it works**: If a property definition contains **at least one property token (`%{...}`)**, the entire value is evaluated upon the first call, and the resulting value is stored in an internal cache for reuse. If the definition consists only of dynamic tokens like bean tokens (`#{...}`) or parameter tokens (`${...}`) without any property tokens, it is not cached and is re-evaluated on every call.
*   **Example**:

```xml
<environment profile="test">
    <!-- A source property that generates a new UUID on every call (not cached) -->
    <property name="db.name.uuid">#{method:java.util.UUID^randomUUID}</property>

    <!-- Defined as a fixed suffix by referencing the generated UUID.
         Contains a property token (%{...}), so it is cached and the value is fixed upon the first call. -->
    <property name="db.name.suffix">%{db.name.uuid}</property>

    <properties>
        <item name="petclinic.database.name">test_db_%{db.name.suffix}</item>
    </properties>
</environment>
```

## 4. Property Referencing and Usage (AsEL Tokens and Java API)

Configured properties can be resolved easily in XML/APON rules using AsEL property tokens (`%{...}`) or programmatically in Java code.

### 4.1. Property Token (`%{...}`) Syntax

`TokenEvaluation` resolves properties from three sources depending on the directive prefix. A fallback default value can be specified after a colon (`:`):

| Token Expression | Target Source | Description |
| :--- | :--- | :--- |
| `%{db.url}` | Aspectran `Environment` | Resolves a property defined in `<environment>`. (Nested properties can be accessed via `%{prop^field}`) |
| `%{db.url:jdbc:h2:mem:test}` | Aspectran `Environment` | Returns the default value (`jdbc:h2:mem:test`) if `db.url` is not found. |
| `%{system:java.version}` | JVM System Properties | Resolves a JVM system property (`-D`, `system.properties`) via `SystemUtils.getProperty()`. |
| `%{classpath:config/app.properties^key}` | Classpath Resource | Loads a `.properties` file from the classpath and looks up the specified key (returns the `Properties` object if no key is given). |

### 4.2. Injection via `@Value` and Lookup in Java Code

You can inject property values into bean fields, methods, or parameters using `@Value`, or retrieve them programmatically via `Translet` and `Environment`:

```java
@Component
public class SampleService implements EnvironmentAware {

    @Value("%{db.url:jdbc:h2:mem:default}")
    private String dbUrl;

    @Value("%{classpath:quartz.properties}")
    private Properties quartzProperties;

    private Environment environment;

    @Override
    public void setEnvironment(Environment environment) {
        this.environment = environment;
    }

    @Request("/info")
    public String info(Translet translet) {
        // Dynamic property lookup via Translet or Environment
        String url = translet.getProperty("db.url");
        String envUrl = environment.getProperty("db.url");
        return dbUrl + " / " + url + " / " + envUrl;
    }

}
```

## 5. Using `PropertiesFactoryBean`

`PropertiesFactoryBean` is a utility `FactoryBean` that reads external `.properties` files and integrates them into the Aspectran property system and bean container.

### 5.1. Key Features
*   **AsEL and Self-Reference Support**: Inside loaded `.properties` files, you can use Aspectran tokens such as `%{...}` or `#{...}`, which are automatically evaluated and substituted during initialization. It also supports **referencing other keys within the same `.properties` file** using `%{other.key}`.
*   **Profile-based Locations & Merging**: You can dynamically switch which files are loaded based on the active profile. When multiple files are listed in `locations`, properties in later files override those in earlier files. When combining local `<property name="properties">` with external files, `localOverride` (default `false`, meaning file properties override local defaults) controls precedence.

### 5.2. Configuration and Reference Example

```xml
<bean id="appmonAssets" class="com.aspectran.core.support.PropertiesFactoryBean">
    <properties>
        <!-- Configuration for whether to throw an error if the file is missing (default: false) -->
        <item name="ignoreInvalidResource" valueType="boolean">false</item>
    </properties>

    <!-- When the production (prod) profile is active -->
    <properties profile="prod">
        <item name="locations" type="array">
            <value>/config/appmon/appmon-assets-prod.properties</value>
        </item>
    </properties>

    <!-- When the production profile is not active -->
    <properties profile="!prod">
        <item name="locations" type="array">
            <value>/config/appmon/appmon-assets-dev.properties</value>
        </item>
    </properties>
</bean>

<!-- Referencing the loaded Properties bean from another bean -->
<bean id="assetManager" class="com.example.AssetManager">
    <property name="endpoint">#{appmonAssets^endpoint.url}</property>
</bean>
```

### 5.3. File Path Rules
*   **`classpath:` prefix**: Searches for the file relative to the classpath root. (e.g., `classpath:config/db.properties`)
*   **No prefix**: Searches for the file relative to the application's base path (`ApplicationAdapter.getRealPath()`). (e.g., `/config/appmon/assets.properties`)
