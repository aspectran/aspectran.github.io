---
title: "Aspectran Beans: Practical Guide to IoC/DI"
subheadline: Practical Guides
---

Aspectran Beans is a powerful Inversion of Control (IoC) container built into the core of the Aspectran framework.
Inspired by the robust concepts of Spring Beans (IoC, DI, etc.), it has been redesigned from the ground up to align with Aspectran's core philosophy of being **POJO-based, simple, and fast in development and startup speed**.

## 1. Core Concepts: IoC and DI

The core of Aspectran Beans is to help you write cleaner, more modular, and easier-to-test code by managing your application's objects (called "beans").

-   **IoC (Inversion of Control)**: Instead of developers manually creating objects and managing their lifecycle, the Aspectran container takes over this responsibility. You just define the objects, and the framework instantiates, configures, and assembles them at the appropriate time. This "inversion" of control allows you to focus solely on your business logic.

-   **DI (Dependency Injection)**: This is the primary mechanism for implementing IoC. Instead of an object creating its own dependencies (`new MyService()`), it receives them from an external source (the IoC container). This reduces the coupling between components, making them easier to manage, test, and reuse.

## 2. Defining Beans

You can declare a class as a bean using simple annotations.

### Automatic Detection with `@Component`

The easiest way to register a bean is to add the `@Component` annotation, which indicates that it is a component class.
At application startup, Aspectran's classpath scanner will automatically detect it and register it as a bean.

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

### Explicit Definition with `@Bean`

The `@Bean` annotation is used to explicitly declare a bean and can specify additional attributes.
It can be applied to a class or method along with the `@Component` annotation.

#### On a Class
You can explicitly declare a bean using `@Bean` on a class.

```java
package com.example.myapp.service;

import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;

@Component
@Bean(id = "anotherService")
public class AnotherService {
    // ...
}
```

#### On a Method (Factory Method Pattern)
This is a powerful technique that is useful when complex initialization logic is needed or when you need to register an object from a third-party library.
Define a method that returns an object within a class that contains components (`@Component`), and annotate that method with `@Bean`.

```java
package com.example.myapp.config;

import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;
import com.example.myapp.service.MyService;
import com.example.thirdparty.SomeLibraryClient;

@Component
public class AppConfig {

    @Bean(id = "myServiceFromFactory")
    public MyService createMyService() {
        // Perform complex initialization if necessary
        return new MyService();
    }

    @Bean
    public SomeLibraryClient someLibraryClient() {
        // Configure and return a client from an external library
        return new SomeLibraryClient("api.example.com", "your-api-key");
    }
}
```

## 3. Dependency Injection

Once beans are defined, you can inject them into each other using the `@Autowired` annotation.

### Constructor Injection (Recommended)

This is the most recommended approach. It ensures that dependencies are provided when the bean is created, guaranteeing that the object is always in a valid state. It also makes dependencies explicit and prevents circular dependency issues at runtime.

```java
package com.example.myapp.controller;

import com.aspectran.core.component.bean.annotation.Autowired;
import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;
import com.example.myapp.service.MyService;

@Component
@Bean
public class MyController {

    private final MyService myService;

    @Autowired
    public MyController(MyService myService) {
        this.myService = myService;
    }

    public void handleRequest() {
        System.out.println(myService.getMessage());
    }
}
```

### Field and Setter Injection

While constructor injection is most recommended, setter injection can also be used for optional dependencies.

-   **Setter Injection**: Useful for optional dependencies, but has the disadvantage that the object can exist in an incomplete state until the dependency is injected.
-   **Field Injection**: Aspectran only supports dependency injection for `public` fields. It does not support injecting dependencies directly into `private` fields and is not recommended due to difficulties in testing and dependency hiding issues. Constructor injection should always be considered first.

```java
// Setter injection example (used for optional dependencies)
@Component
public class MyController {
    private MyService myService;

    @Autowired
    public void setMyService(MyService myService) {
        this.myService = myService;
    }
}
```

### Resolving Ambiguity with `@Qualifier`

When injecting a dependency, an ambiguity problem arises if multiple beans of the same type are found. This is because Aspectran does not know which bean to choose. This problem can be solved by giving each bean a unique ID with `@Bean` and specifying the specific bean to inject with `@Qualifier`.

**Step 1: Assign a Unique ID with `@Bean`**

First, add the `@Bean` annotation to each implementation class to assign a unique ID.

**Step 2: Specify a Specific Bean with `@Qualifier`**

Next, use the `@Qualifier` annotation where the dependency is injected to specify the ID of the bean to be injected.

```java
public interface NotificationService {
    void send(String message);
}

@Component
@Bean("email")
public class EmailNotificationService implements NotificationService {
    // ...
}

@Component
@Bean("sms")
public class SmsNotificationService implements NotificationService {
    // ...
}

@Component
public class OrderService {
    private final NotificationService notificationService;

    // Inject the bean qualified with "email"
    @Autowired
    public OrderService(@Qualifier("email") NotificationService notificationService) {
        this.notificationService = notificationService;
    }
}
```

### Injecting Configuration Values with `@Value`

You can use the `@Value` annotation to inject the evaluated result of an AsEL expression into a bean.
Constructor injection is generally recommended to ensure dependency clarity and immutability.
Field injection is only possible for `public` fields; direct injection into `private` fields is not supported.
You can also inject values through a `public` setter method.

```java
@Component
public class AppInfo {

    private final String appVersion;
    private final String appName;

    // Injects a specific property value from the classpath properties file into a public field
    @Value("%{classpath:app.properties^description}")
    public String description;

    private boolean startup;

    // Injects Environment property values via the constructor (with default value support)
    @Autowired
    public AppInfo(
            @Value("%{app.version}") String appVersion,
            @Value("%{app.name:DefaultAppName}") String appName) {
        this.appVersion = appVersion;
        this.appName = appName;
    }

    // Injects Environment property value via a setter method
    @Value("%{app.startup}")
    public void setStartup(boolean startup) {
        this.startup = startup;
    }

    public void displayInfo() {
        System.out.println("Description: " + description);
        System.out.println("Version: " + appVersion);
        System.out.println("Name: " + appName);
        System.out.println("startup: " + startup);
    }
}
```

### Collection Injection (`List<T>`, `Map<String, T>`)

You can inject all beans that implement the same interface at once into a `List` or `Map`. This is very useful for implementing patterns like the Strategy Pattern.

```java
// Injects all NotificationService implementations
@Component
public class NotificationManager {
    private final List<NotificationService> services;
    private final Map<String, NotificationService> serviceMap;

    @Autowired
    public NotificationManager(
            List<NotificationService> services,
            Map<String, NotificationService> serviceMap) {
        this.services = services; // [EmailNotificationService, SmsNotificationService]
        this.serviceMap = serviceMap; // {"email": EmailNotificationService, "sms": SmsNotificationService}
    }

    public void sendToAll(String message) {
        for (NotificationService service : services) {
            service.send(message);
        }
    }
}
```

### Optional Dependency Injection (`Optional<T>`)

When you need to inject a bean that may not exist, such as one that is only active in a specific profile, you can use `java.util.Optional<T>`.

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

## 4. Understanding Bean Scopes

Bean scopes control the lifecycle of a bean instance. You can set the scope of a bean with the `@Scope` annotation.
The `@Scope` annotation must be used in conjunction with the `@Bean` annotation.

-   `singleton` (default): Only one instance is created for the entire application container.
-   `prototype`: A new instance is created each time the bean is requested.
-   `request`: A single instance is maintained within the scope of each `Activity` execution (request). The current `Activity` must support a `RequestAdapter`.
-   `session`: A new instance is created for each `Session` instance. The current `Activity` must support a `SessionAdapter`.

```java
import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.annotation.Scope;
import com.aspectran.core.context.rule.type.ScopeType;

@Component
@Bean
@Scope(ScopeType.PROTOTYPE)
public class MyPrototypeBean {
    public MyPrototypeBean() {
        System.out.println("New MyPrototypeBean instance created: " + this.hashCode());
    }
}
```

## 5. Bean Lifecycle Management

You can execute custom logic at specific points in a bean's lifecycle, such as after initialization or before destruction.

### Annotation-based Callbacks: `@Initialize` & `@Destroy`

-   `@Initialize`: Called after all dependencies have been injected.
-   `@Destroy`: Called just before the bean is removed from the container.

```java
@Component
public class LifecycleBean {

    @Initialize
    public void setup() {
        System.out.println("LifecycleBean has been initialized.");
    }

    @Destroy
    public void cleanup() {
        System.out.println("LifecycleBean is about to be destroyed.");
    }
}
```

### Interface-based Callbacks: `InitializableBean` & `DisposableBean`

Alternatively, you can implement framework interfaces for the same purpose.

```java
import com.aspectran.core.component.bean.ablility.DisposableBean;
import com.aspectran.core.component.bean.ablility.InitializableBean;
import com.aspectran.core.component.bean.annotation.Component;

@Component
public class LifecycleBean implements InitializableBean, DisposableBean {

    @Override
    public void initialize() throws Exception {
        System.out.println("LifecycleBean initialized via InitializableBean interface.");
    }

    @Override
    public void destroy() throws Exception {
        System.out.println("LifecycleBean destroyed via DisposableBean interface.");
    }
}
```

## 6. Advanced Features

### Creating Complex Beans with `FactoryBean`

For very complex object creation logic, you can implement the `FactoryBean` interface.
This is useful for encapsulating a complex creation process or for creating proxies.
The instance of the bean returned by the `getObject()` method is exposed to the application, not the factory itself.

```java
import com.aspectran.core.component.bean.ablility.FactoryBean;
import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;

// Assume MyProduct is a complex class to instantiate
public class MyProduct {
    // ...
}

@Component
@Bean("myProduct") // The name of the bean will be "myProduct"
public class MyProductFactory implements FactoryBean<MyProduct> {

    @Override
    public MyProduct getObject() throws Exception {
        // Encapsulate complex creation and configuration logic here
        MyProduct product = new MyProduct();
        // ... set properties
        return product;
    }
}
```

The `FactoryBean` interface also includes a `isSingleton()` method, which determines the scope of the object created by the factory.

-   **If `isSingleton()` returns `true` (the default):** The object returned by `getObject()` is treated as a singleton. The framework calls `getObject()` only once, caches the result, and returns this cached instance for all subsequent requests for that bean.
-   **If `isSingleton()` returns `false`:** The object is treated as a prototype. The framework calls `getObject()` every time the bean is requested, creating a new instance for each request. The returned object is not cached.

This allows a single `FactoryBean` instance (which is itself a singleton bean) to have fine-grained control over whether the object it produces is a shared singleton or a new prototype instance.

```java
@Component
@Bean("myPrototypeProduct")
public class MyProductFactory implements FactoryBean<MyProduct> {
    @Override
    public MyProduct getObject() throws Exception {
        // This method will be called for every request for "myPrototypeProduct".
        return new MyProduct();
    }

    @Override
    public boolean isSingleton() {
        // Return false to indicate that the created object is a prototype.
        return false;
    }
}
```

### Accessing the Framework with `Aware` Interfaces

If a bean needs to access Aspectran's internal framework objects (such as the context, environment, or active activity), it can implement an `Aware` interface.
The container calls the `set*()` methods immediately after bean instantiation, before dependency injection (`@Autowired`) and initialization callbacks.

Aspectran provides the following core `Aware` interfaces:
-   **`CurrentActivityAware`**: Injects the active `Activity` running in the current thread.
-   **`ActivityContextAware`**: Injects the root framework context, `ActivityContext`.
-   **`ApplicationAdapterAware`**: Injects the runtime `ApplicationAdapter` (file system, resource loaders, etc.).
-   **`EnvironmentAware`**: Injects the `Environment` managing active profiles and properties.

```java
import com.aspectran.core.component.bean.annotation.Bean;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.aware.ActivityContextAware;
import com.aspectran.core.context.ActivityContext;

@Component
@Bean
public class MyAwareBean implements ActivityContextAware {

    private ActivityContext context;

    // Injected via the Aware callback method
    @Override
    public void setActivityContext(ActivityContext context) {
        this.context = context;
    }

    public void printContextInfo() {
        if (this.context != null) {
            System.out.println("Context Name: " + context.getName());
            System.out.println("Base Packages: " + context.getBeanRegistry().getBasePackages());
        }
    }
}
```

> 💡 **Using `InstantActivitySupport`**\
> Instead of implementing `ActivityContextAware` manually, extending `com.aspectran.core.activity.InstantActivitySupport` provides convenient shortcuts like `getEnvironment()`, `getApplicationAdapter()`, `getBeanRegistry()`, `executeInActivity(...)`, and `executeInNewActivity(...)`.

## 7. Bean-related Configuration

To enable all these features, you need to tell Aspectran where to find the beans.

### Enabling Component Scanning

By default, you need to add the path of the package to be scanned to the `context.scan` parameter in the Aspectran main configuration file (`aspectran-config.apon`).
When Aspectran starts, it automatically scans for classes annotated with `@Component` and `@Bean` and registers them as beans.
It is recommended to add the path of the application's base package first.

```apon
context: {
    name: root
    rules: [
        /config/aspectran-rules.xml
    ]
    resources: [
        /lib/ext
    ]
    scan: [
        com.aspectran.demo
    ]
    singleton: true
}
```

### XML-based Bean Definition

Although annotations are preferred for their simplicity, you can also define beans directly in XML.
This can be useful for overriding or configuring beans without modifying the source code.

```xml
<aspectran>
    ...
    <bean id="myService" class="com.example.myapp.service.MyService"/>

    <bean id="myController" class="com.example.myapp.controller.MyController">
        <argument>#{myService}</argument>
    </bean>
    ...
</aspectran>
```

##### Using a Factory Method

Similar to the annotation-based `@Bean` on a method, you can use a factory method in XML to encapsulate complex object creation logic. There are two distinct ways to declare this in XML, and the key difference lies in what the `<bean>` tag defines and where lifecycle callbacks (`initMethod`, `destroyMethod`) are applied.

**Style 1: Defining the Product Bean (using `factoryBean`)**

This is the true factory method pattern where the `<bean>` tag defines the final **product object**. All lifecycle methods apply to this product.

```xml
<!-- First, define the factory itself as a regular bean -->
<bean id="myProductFactory" class="com.example.MyProductFactory"/>

<!-- Then, define the product bean using the factory -->
<bean id="myProduct"
      factoryBean="myProductFactory"
      factoryMethod="createInstance"
      initMethod="initializeProduct"
      destroyMethod="cleanupProduct"/>
```
In this case, `initializeProduct` and `cleanupProduct` methods must exist on the `MyProduct` class (the product), not on `MyProductFactory`.

You can also reference a registered factory bean **by class type** instead of a specific bean ID by using the `class:` prefix (a bean of type `MyProductFactory` must still be registered in the container):
```xml
<bean id="myProduct"
      factoryBean="class:com.example.MyProductFactory"
      factoryMethod="createInstance"
      initMethod="initializeProduct"/>
```
Here too, `initializeProduct` is called on the product object.

**Style 2: Defining the Factory Bean (using `class` + `factoryMethod`)**

This pattern is more analogous to implementing `FactoryBean`. The `<bean>` tag defines the **factory object itself**, and lifecycle methods apply to this factory instance. You can also use this style when invoking a `static` factory method without defining a separate factory bean.

```xml
<bean id="myProduct"
      class="com.example.MyProductFactory"
      factoryMethod="createInstance"
      initMethod="initializeFactory"
      destroyMethod="cleanupFactory"/>
```
In this style, `initializeFactory` and `cleanupFactory` methods must exist on the `MyProductFactory` class. The container first instantiates and initializes `MyProductFactory` (`initializeFactory`), and then calls `createInstance` to produce the final object that gets exposed as the `"myProduct"` bean (`factoryMethod` may also point to a `static` method). The product itself does not receive these lifecycle calls.

Understanding this distinction is crucial for correctly managing bean lifecycles in XML configurations.

### XML-based Component Scanning (Batch Bean Definition)

In an XML-based Aspectran configuration file (e.g., `root-config.xml`), you can batch-register all classes corresponding to a specific class pattern as beans by specifying the `scan` attribute of the `<bean>` element. This is a convenient way to define a large number of beans through XML configuration, separate from automatic detection (component scanning) via the `@Component` annotation.

You can specify classes more flexibly by using wildcard patterns in the `scan` attribute. This works similarly to Ant path patterns.

-   `*`: Matches zero or more characters in a single package path level.
-   `**`: Matches multiple package path levels.

```xml
<aspectran>
    ...
    <!-- Find and batch-register all classes in the 'com.example.myapp' package and its sub-packages as beans -->
    <bean scan="com.example.myapp.**"/>

    <!-- Find and batch-register all classes with names ending in 'Bean' in the 'com.example.myapp' package and its sub-packages as beans -->
    <bean scan="com.example.myapp.**.*Bean"/>
    ...
</aspectran>
```

#### Bean ID Naming Convention and the `mask` Attribute

By default, Aspectran registers beans discovered via `@Component` (without `@Bean("customId")`) or `<bean scan="..."/>` (without `id` or `mask`) **by type only** (`id = null`), rather than generating lower camel case IDs from simple class names.

When you specify `mask` or `id` on `<bean scan="..."/>`, Aspectran can assign bean IDs derived from the scanned classes' fully qualified class names:
- Without `mask`, the default candidate name is the fully qualified class name (e.g., `com.example.myapp.services.member.MemberService`).
- With `mask`, only the portion of the fully qualified class name matched by wildcards (`*`, `**`) is extracted as the bean ID. (Using `.` as the separator, `*` matches a single package segment while `**` matches across multiple package segments.)
- Including a `*` wildcard in the `id` attribute (e.g., `id="service.*"`) wraps the scanned or masked name with a prefix/suffix to form the final bean ID (without `*`, `id` is prepended as a prefix).

For example, let's assume the class `com.example.myapp.services.member.MemberService` was scanned.

```xml
<!-- Use mask to use 'member.MemberService' as the ID -->
<bean scan="com.example.myapp.services.**" mask="com.example.myapp.services.**"/>
```
In the configuration above, the `**` part of the `mask` pattern corresponds to `member.MemberService`, so the final bean ID will be `member.MemberService`.

If a scanned `@Component` class explicitly specifies an ID via annotation (`@Bean("customId")`), the bean is registered under `customId`.
