---
title: "Aspectran Beans: 공식 가이드"
subheadline: 핵심 가이드
---

Aspectran Beans는 Aspectran 프레임워크의 핵심에 내장된 강력한 IoC(Inversion of Control) 컨테이너입니다.
Spring Beans의 견고한 개념(IoC, DI 등)에서 영감을 받았지만, **POJO 기반, 단순함, 그리고 빠른 개발 및 구동 속도**라는 Aspectran의 핵심 철학에 맞춰 처음부터 다시 설계되었습니다.

## 1. 핵심 개념: IoC와 DI

Aspectran Beans의 핵심은 애플리케이션의 객체("빈"이라 불림)를 관리하여 더 깨끗하고, 모듈화되고, 테스트하기 쉬운 코드를 작성하도록 돕는 것입니다.

-   **IoC (Inversion of Control, 제어의 역전)**: 개발자가 객체를 직접 생성하고 생명주기를 관리하는 대신, Aspectran 컨테이너가 이 역할을 전담합니다. 개발자는 객체를 정의하기만 하면, 프레임워크가 적절한 시점에 객체를 인스턴스화, 설정 및 조립합니다. 이러한 제어의 "역전"을 통해 개발자는 비즈니스 로직에만 집중할 수 있습니다.
-   **DI (Dependency Injection, 의존성 주입)**: IoC를 구현하는 주요 메커니즘입니다. 객체가 자신의 의존성을 직접 생성하는 대신(`new MyService()`), 외부 소스(IoC 컨테이너)로부터 의존성을 "주입"받습니다. 이를 통해 컴포넌트 간의 결합도를 낮추어 관리, 테스트, 재사용이 더 쉬워집니다.

## 2. 기본: 빈(Bean) 정의와 스코프

### `@Component`를 사용한 자동 탐지

빈을 등록하는 가장 쉬운 방법은 클래스에 `@Component` 어노테이션을 추가하는 것입니다. 애플리케이션 시작 시 Aspectran의 클래스패스 스캐너가 이를 자동으로 탐지하여 빈으로 등록합니다.

`@Component` 어노테이션은 모든 어노테이션 기반 설정의 기본 진입점 역할을 합니다. `@Bean`, `@Aspect`, `@Schedule`, `@Profile`과 같은 다른 설정 어노테이션들은 `@Component`가 함께 표시된 클래스에 있을 때만 처리됩니다. 만약 `@Component` 없이 이런 어노테이션들을 사용하면, 해당 설정은 무시되고 시작 시 경고 로그가 출력됩니다. 따라서 어노테이션으로 설정하려는 모든 클래스에는 항상 `@Component`를 먼저 추가하는 것부터 시작해야 합니다.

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

### `@Bean`을 사용한 명시적 정의

`@Bean` 어노테이션은 빈을 명시적으로 선언하고 ID나 스코프 같은 세부 속성을 지정할 때 사용됩니다. 클래스나 팩토리 메소드에 적용할 수 있습니다.

-   **클래스에 사용**: `@Component`와 함께 사용하여 빈의 ID를 지정할 수 있습니다.
    ```java
    @Component
    @Bean(id = "anotherService")
    public class AnotherService { /* ... */ }
    ```

-   **팩토리 메소드에 사용**: 복잡한 초기화 로직이나 서드파티 라이브러리 객체를 빈으로 등록할 때 유용합니다. `@Component` 클래스 내부에 객체를 반환하는 메소드를 만들고 `@Bean`을 붙입니다.
    ```java
    @Component
    public class AppConfig {
        @Bean
        public SomeLibraryClient someLibraryClient() {
            return new SomeLibraryClient("api.example.com", "your-api-key");
        }
    }
    ```

### 빈 스코프(Bean Scopes) 심층 분석

빈 스코프는 빈 인스턴스의 생명주기와 가시성을 제어합니다. `@Scope` 어노테이션으로 설정할 수 있습니다.

| 스코프 (Scope) | 설명 | 생명주기 | 주요 사용 사례 |
| :--- | :--- | :--- | :--- |
| **`singleton`** | 컨텍스트 내 단일 인스턴스 | 애플리케이션 전체 | 상태 없는 서비스, DAO |
| **`prototype`** | 요청 시마다 새 인스턴스 | GC에 의해 관리 | 상태 있는 객체, Builder |
| **`request`** | 요청마다 새 인스턴스 | 단일 `Activity` 실행 | 요청 관련 데이터 처리 |
| **`session`** | 세션마다 새 인스턴스 | 단일 사용자 세션 | 사용자별 데이터 관리 |

-   **`singleton` (기본값)**: IoC 컨테이너 내에서 단 하나의 인스턴스만 생성되어 공유됩니다.
-   **`prototype`**: 빈을 주입받거나 요청할 때마다 매번 새로운 인스턴스가 생성됩니다. 컨테이너는 생성 이후 생명주기를 관리하지 않습니다.
-   **`request`**: `Activity` 실행(예: HTTP 요청) 범위 내에서 단일 인스턴스가 유지됩니다. 현재 `Activity`가 `RequestAdapter`를 지원해야 합니다.
-   **`session`**: 사용자 세션 범위 내에서 단일 인스턴스가 유지됩니다. 현재 `Activity`가 `SessionAdapter`를 지원해야 합니다.

```java
import com.aspectran.core.component.bean.annotation.Scope;
import com.aspectran.core.context.rule.type.ScopeType;

@Component
@Bean
@Scope(ScopeType.PROTOTYPE)
public class MyPrototypeBean { /* ... */ }
```

## 3. 핵심: 의존성 주입 (Dependency Injection)

`@Autowired` 어노테이션을 사용하여 빈 간의 의존성을 주입합니다.

### 생성자 주입 (권장)

의존성을 불변(immutable)으로 만들고, 객체가 생성될 때 완전한 상태임을 보장하는 가장 좋은 방법입니다.

```java
@Component
public class MyController {
    private final MyService myService;

    @Autowired
    public MyController(MyService myService) {
        this.myService = myService;
    }
}
```

### 필드 및 수정자(Setter) 주입

선택적 의존성을 주입할 때 유용하지만, 생성자 주입을 우선적으로 고려해야 합니다.

-   **수정자(Setter) 주입**: `public` 수정자 메소드에 `@Autowired`를 붙입니다.
-   **필드 주입**: `public` 필드에만 주입 가능하며, 권장되지 않습니다.

### `@Qualifier`로 모호성 해결

동일한 타입의 빈이 여러 개 있을 때, `@Qualifier("beanId")`를 사용하여 주입할 특정 빈을 지정할 수 있습니다.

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

### `@Value`로 설정값 주입

`@Value` 어노테이션을 사용하여 AsEL(Aspectran Expression Language) 프로퍼티 표현식(`%{...}`)의 평가 결과 값을 빈에 주입할 수 있습니다.
Environment에 등록된 프로퍼티는 물론, `classpath:` 지시어와 `^` 구분자를 사용하여 특정 `.properties` 파일의 항목 값을 직접 가져올 수도 있습니다.

```java
@Component
public class AppInfo {

    private final String appVersion;
    private final String appName;

    // classpath의 app.properties 파일에서 description 키의 값을 읽어 public 필드에 주입
    @Value("%{classpath:app.properties^description}")
    public String description;

    private boolean startup;

    // 생성자를 통해 Environment 프로퍼티 값을 주입 (기본값 지정 가능)
    @Autowired
    public AppInfo(
            @Value("%{app.version:1.0.0}") String appVersion,
            @Value("%{app.name:DefaultAppName}") String appName) {
        this.appVersion = appVersion;
        this.appName = appName;
    }

    // 수정자(Setter) 메소드를 통해 Environment 프로퍼티 값 주입 (@Value 단독 사용 시 @Autowired 생략 가능)
    @Value("%{app.startup:true}")
    public void setStartup(boolean startup) {
        this.startup = startup;
    }
}
```
`@Value` 어노테이션은 필드, 단일 파라미터 수정자(Setter) 메소드, 또는 생성자/메소드의 파라미터에 지정할 수 있습니다. 필드나 단일 파라미터 수정자 메소드에 `@Value`를 직접 선언할 때는 `@Autowired`를 생략할 수 있으며, 다른 빈과 함께 여러 파라미터를 주입받는 메소드에서 특정 파라미터에 `@Value`를 사용할 때는 메소드에 `@Autowired`를 선언해야 합니다.

### 컬렉션 및 배열 주입 (`List<T>`, `Set<T>`, `Map<String, T>`, `T[]`)

동일한 인터페이스나 타입을 구현하는 모든 빈을 `List<T>`, `Collection<T>`, `Set<T>`, `Map<String, T>` 또는 배열(`T[]`)로 한 번에 주입받을 수 있습니다. 이는 전략 패턴(Strategy Pattern)이나 플러그인 아키텍처를 구현할 때 매우 유용합니다.

```java
// 모든 NotificationService 구현체를 List와 Map으로 한 번에 주입받음
@Component
public class NotificationManager {
    private final List<NotificationService> services;
    private final Map<String, NotificationService> serviceMap;

    @Autowired
    public NotificationManager(
            List<NotificationService> services,
            Map<String, NotificationService> serviceMap) {
        this.services = services;     // [EmailNotificationService, SmsNotificationService]
        this.serviceMap = serviceMap; // {"email": EmailNotificationService, "sms": SmsNotificationService}
    }

    public void sendToAll(String message) {
        for (NotificationService service : services) {
            service.send(message);
        }
    }
}
```
-   **`Map<String, T>` 키 규칙**: 각 빈의 ID(`beanRule.getId()`)가 맵의 키로 사용되며, ID가 명시되지 않은 익명 `@Component` 빈이나 익명 XML 빈의 경우 전체 클래스 이름(FQCN)이 키로 사용됩니다(동일한 이름의 빈이 이미 존재하여 키가 겹칠 때는 `FQCN#0`, `FQCN#1` 형태로 고유 키가 부여됩니다).
-   **빈이 하나도 없는 경우**: 기본적으로 `@Autowired`(`required = true`) 상태에서 일치하는 빈이 하나도 없으면 오류가 발생하지만, `@Autowired(required = false)`로 선언하면 `null` 대신 빈 컬렉션(빈 배열, 빈 `List`, 빈 `Set`, 빈 `Map`)이 안전하게 주입됩니다.
-   **`@Qualifier` / `@Value`와의 구분**: 컬렉션이나 배열 대상에 `@Qualifier("beanId")`나 `@Value(...)`를 함께 지정하면 다중 빈 수집 대신 해당 ID의 단일 빈 조회 또는 표현식 평가로 동작합니다.
-   (생성자·필드·수정자 주입 외에도 `BeanRegistry.getBeansOfType(Class<V>)` 및 `BeanRegistry.getBeanMapOfType(Class<V>)`를 호출하여 프로그래밍 방식으로 직접 조회할 수도 있습니다.)

### 선택적 의존성 주입 (`Optional<T>`)

특정 프로파일에서만 활성화되는 등, 존재하지 않을 수도 있는 빈을 주입받아야 할 때 `java.util.Optional<T>`을 사용할 수 있습니다.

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

## 4. 고급 기능

### 초기화 순서 제어 (`dependsOn`)

기본적으로 Aspectran은 빈들 간의 의존성 그래프를 분석하여 적절한 생성 순서를 결정합니다. 하지만 직접적인 주입 관계는 없더라도 특정 빈이 다른 빈보다 반드시 먼저 초기화되어야 하거나, 종료 시 특정 순서대로 파괴되어야 할 경우가 있습니다. 이때 `dependsOn` 설정을 사용합니다.

-   **초기화 순서 보장**: `dependsOn`에 명시된 빈들이 현재 빈보다 먼저 생성되고 초기화됩니다.
-   **파괴 순서 보장**: Aspectran의 스코프는 생성 순서의 역순으로 빈을 파괴합니다. 따라서 `dependsOn`으로 의존 빈을 먼저 생성하게 되면, 해당 의존 빈들은 현재 빈이 파괴된 이후에 파괴됩니다. 이는 데이터베이스 커넥션 풀과 같이 다른 빈들이 종료될 때까지 유지되어야 하는 리소스를 관리할 때 매우 유용합니다.

**어노테이션 사용 시:**
```java
@Component
@Bean(dependsOn = {"redisConnectionPool"})
public class NodeManager { /* ... */ }
```

**XML 설정 사용 시:**
```xml
<bean id="nodeManager" class="..." dependsOn="redisConnectionPool"/>
```

**APON 설정 사용 시:**
```apon
bean: {
    id: nodeManager
    class: ...
    dependsOn: [
        redisConnectionPool
    ]
}
```

### 프로파일(`@Profile`)을 이용한 환경별 설정

`@Profile` 어노테이션을 사용하면 특정 프로파일(예: `dev`, `prod`)이 활성화되었을 때만 빈을 등록하도록 할 수 있습니다. 이 어노테이션은 `@Component` 어노테이션이 함께 붙은 클래스에 위치해야만 효력을 발휘합니다.

```java
// 개발 환경에서만 사용될 Mock 서비스
@Component
@Profile("dev")
public class MockNotificationService implements NotificationService { /* ... */ }

// 운영 환경에서 실제 SMS를 발송하는 서비스
@Component
@Profile("prod")
public class RealSmsNotificationService implements NotificationService { /* ... */ }
```
활성화할 프로파일은 Aspectran 설정에서 지정할 수 있습니다.

### `FactoryBean`으로 복잡한 빈 생성하기

생성 로직이 매우 복잡하거나 캡슐화가 필요할 때 `FactoryBean` 인터페이스를 구현합니다. `getObject()` 메소드가 반환하는 객체가 실제 빈으로 등록됩니다.

```java
@Component
@Bean("myProduct")
public class MyProductFactory implements FactoryBean<MyProduct> {
    @Override
    public MyProduct getObject() throws Exception {
        // 복잡한 생성 및 설정 로직
        return new MyProduct();
    }
}
```

`FactoryBean` 인터페이스에는 팩토리가 생성하는 객체의 스코프를 결정하는 `isSingleton()` 메소드도 포함되어 있습니다.

-   **`isSingleton()`이 `true`를 반환할 경우 (기본값):** `getObject()`가 반환하는 객체는 **싱글톤**으로 취급됩니다. 프레임워크는 `getObject()`를 한 번만 호출하고 그 결과를 캐시에 저장한 뒤, 이후의 모든 빈 요청에 대해 이 캐시된 인스턴스를 반환합니다.
-   **`isSingleton()`이 `false`를 반환할 경우:** 객체는 **프로토타입**으로 취급됩니다. 프레임워크는 빈이 요청될 때마다 `getObject()`를 호출하여 매번 새로운 인스턴스를 생성합니다. 반환된 객체는 캐시에 저장되지 않습니다.

이를 통해, `FactoryBean` 자체는 싱글톤 빈이면서도, 그것이 생산하는 객체가 공유되는 싱글톤일지 아니면 매번 새로 생성되는 프로토타입일지를 세밀하게 제어할 수 있습니다.

```java
@Component
@Bean("myPrototypeProduct")
public class MyPrototypeProductFactory implements FactoryBean<MyProduct> {
    @Override
    public MyProduct getObject() throws Exception {
        // "myPrototypeProduct" 빈이 요청될 때마다 이 메소드가 호출됩니다.
        return new MyProduct();
    }

    @Override
    public boolean isSingleton() {
        // 생성된 객체가 프로토타입임을 나타내기 위해 false를 반환합니다.
        return false;
    }
}
```

#### 초기화가 필요한 팩토리 빈: `InitializableFactoryBean`

팩토리 빈 자체가 의존성을 주입받은 후 제품(product) 객체를 생성하기 전에 자체적인 초기화 로직을 수행해야 하는 경우, `InitializableFactoryBean<T>` 인터페이스를 구현할 수 있습니다. 이 인터페이스는 `FactoryBean<T>`과 `InitializableBean`을 함께 상속하며, 컨테이너는 의존성 주입 완료 후 `initialize()` 메소드를 먼저 호출하여 팩토리를 준비시킨 다음 `getObject()`를 통해 제품 객체를 획득합니다.

```java
@Component
@Bean("complexService")
public class ComplexServiceFactoryBean implements InitializableFactoryBean<ComplexService> {
    private ComplexService service;

    @Override
    public void initialize() throws Exception {
        // 팩토리 초기화 및 리소스 준비
        this.service = new ComplexService();
        this.service.init();
    }

    @Override
    public ComplexService getObject() throws Exception {
        return this.service;
    }
}
```

### 팩토리 메소드로 빈 생성하기

`FactoryBean` 외에도, Aspectran은 전용 팩토리 메소드를 사용하여 빈을 생성하는 방법을 제공합니다. 이는 복잡한 객체 생성 로직을 캡슐화하거나 서드파티 라이브러리를 통합하기 위한 강력한 패턴입니다.

#### 어노테이션 사용하기 (`@Bean` 메소드)

팩토리 메소드를 사용하는 가장 일반적인 방법은 `@Component` 클래스 내의 메소드에 `@Bean` 어노테이션을 붙이는 것입니다. 이 메소드가 반환하는 객체가 빈으로 등록됩니다.

```java
@Component
public class AppConfig {
    @Bean(id = "someClient", initMethod = "connect", destroyMethod = "close")
    public SomeLibraryClient createSomeLibraryClient() {
        // 복잡한 설정 로직
        SomeLibraryClient client = new SomeLibraryClient();
        client.setApiKey("your-api-key");
        client.setEndpoint("api.example.com");
        return client;
    }
}
```
팩토리 메소드로 생성된 빈의 경우, `@Bean` 어노테이션에 `initMethod`와 `destroyMethod` 속성을 지정하거나 반환되는 객체가 `InitializableBean` / `DisposableBean` 인터페이스를 구현하면 해당 생명주기 콜백이 생산물 객체(`SomeLibraryClient`)에 대해 호출됩니다. 팩토리 메소드로 등록된 빈은 반환 클래스 내부의 `@Initialize` / `@Destroy` 어노테이션을 별도로 스캔하지 않으므로, 서드파티 라이브러리 객체나 팩토리 메소드 생성 빈의 생명주기를 제어할 때는 `@Bean`의 `initMethod`/`destroyMethod` 속성을 사용하는 것이 적합합니다.

#### XML 설정 사용하기

XML에서는 팩토리 메소드를 선언하는 두 가지 뚜렷한 방식이 있으며, 핵심적인 차이점은 `<bean>` 태그가 무엇을 정의하는지, 그리고 생명주기 콜백(`initMethod`, `destroyMethod`)이 어디에 적용되는지에 있습니다.

**스타일 1: 생산물 빈 정의하기 (`factoryBean` 사용)**

이것은 `<bean>` 태그가 최종 **생산물(product) 객체**를 정의하는 진정한 팩토리 메소드 패턴입니다. 모든 생명주기 메소드는 이 생산물에 적용됩니다.

```xml
<!-- 먼저, 팩토리 자체를 일반 빈으로 정의합니다 -->
<bean id="myProductFactory" class="com.example.MyProductFactory"/>

<!-- 그 다음, 팩토리를 사용하여 생산물 빈을 정의합니다 -->
<bean id="myProduct"
      factoryBean="myProductFactory"
      factoryMethod="createInstance"
      initMethod="initializeProduct"
      destroyMethod="cleanupProduct"/>
```
이 경우, `initializeProduct`와 `cleanupProduct` 메소드는 `MyProductFactory`가 아닌 `MyProduct` 클래스(생산물)에 존재해야 합니다.

**정적(static)** 팩토리 메소드의 경우, 별도의 팩토리 빈 정의 없이 `class:` 접두사를 사용할 수 있습니다.
```xml
<bean id="myProduct"
      factoryBean="class:com.example.MyProductFactory"
      factoryMethod="createStaticInstance"
      initMethod="initializeProduct"/>
```
여기서도 `initializeProduct`는 생산물 객체에 대해 호출됩니다.

**스타일 2: 팩토리 빈 정의하기 (`class` + `factoryMethod` 사용)**

이 패턴은 `FactoryBean`을 구현하는 것과 더 유사합니다. `<bean>` 태그는 **팩토리 객체 자체**를 정의하며, 생명주기 메소드들은 이 팩토리 인스턴스에 적용됩니다.

```xml
<bean id="myProduct"
      class="com.example.MyProductFactory"
      factoryMethod="createStaticInstance"
      initMethod="initializeFactory"
      destroyMethod="cleanupFactory"/>
```
이 스타일에서는 `initializeFactory`와 `cleanupFactory` 메소드가 `MyProductFactory` 클래스에 존재해야 합니다. 그런 다음 이 초기화된 팩토리에서 `createStaticInstance` 메소드가 호출되어 "myProduct" 빈으로 노출될 최종 객체를 생산합니다. 생산물 자체는 이러한 생명주기 호출을 받지 않습니다.

이 차이점을 이해하는 것은 XML 설정에서 빈의 생명주기를 올바르게 관리하는 데 매우 중요합니다.

### `Aware` 인터페이스로 프레임워크에 접근하기

일반적인 비즈니스 빈은 프레임워크에 종속되지 않는 순수 POJO로 작성하는 것이 이상적이지만, 인프라 계층 빈이나 프레임워크 확장 컴포넌트의 경우 Aspectran의 내부 컨테이너 및 런타임 환경 객체에 직접 접근해야 하는 경우가 있습니다.

Aspectran은 빈이 인스턴스화된 직후 컨테이너 내부 리소스를 주입받을 수 있도록 **4가지 Aware 인터페이스**를 제공합니다. 빈 클래스가 이 인터페이스들 중 하나를 구현(`implements`)하면, 컨테이너는 의존성 주입(Autowiring) 및 초기화 콜백 실행 전에 해당 리소스를 전달합니다.

| Aware 인터페이스 | 주입 메소드 | 주입되는 리소스 및 용도 |
| :--- | :--- | :--- |
| **`ActivityContextAware`** | `setActivityContext(ActivityContext)` | Aspectran의 핵심 컨테이너인 `ActivityContext`를 주입받습니다. `BeanRegistry`, `TransletRuleRegistry`, `TemplateRenderer`, `EventPublisher` 등 프레임워크 전반의 모든 컴포넌트와 규칙에 접근할 수 있습니다. |
| **`ApplicationAdapterAware`** | `setApplicationAdapter(ApplicationAdapter)` | 현재 실행 환경의 루트 어댑터인 `ApplicationAdapter`를 주입받습니다. 웹, 셸, 데몬 등 애플리케이션의 런타임 환경 정보, 기본 작업 디렉터리, 루트 클래스로더 및 리소스 로더에 접근할 수 있습니다. |
| **`EnvironmentAware`** | `setEnvironment(Environment)` | 활성 프로파일(Profiles), 시스템 프로퍼티, 환경 변수 및 설정 프로퍼티를 관리하는 `Environment` 객체를 주입받아 동적인 환경 정보를 조회하고 활용할 수 있습니다. |
| **`CurrentActivityAware`** | `setCurrentActivity(Activity)` | 빈 생성/초기화 시점에 현재 스레드에 바인딩되어 있는 활성 `Activity` 인스턴스를 주입받습니다. 요청 스코프 빈이나 활동 컨텍스트 내에서 즉각적인 액티비티 정보가 필요한 빈에서 유용합니다. |

#### 1. `ActivityContextAware` 사용 예시

```java
package com.example.myapp.support;

import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.aware.ActivityContextAware;
import com.aspectran.core.context.ActivityContext;

@Component
public class CustomContextHelper implements ActivityContextAware {

    private ActivityContext context;

    @Override
    public void setActivityContext(ActivityContext context) {
        this.context = context;
    }

    public void printContextInfo() {
        if (context != null) {
            System.out.println("Active Context Name: " + context.getName());
            System.out.println("Base Packages: " + context.getBeanRegistry().getBasePackages());
            System.out.println("Contains 'orderService': " + context.getBeanRegistry().containsBean("orderService"));
        }
    }
}
```

#### 2. `EnvironmentAware` 및 `ApplicationAdapterAware` 사용 예시

```java
package com.example.myapp.support;

import com.aspectran.core.adapter.ApplicationAdapter;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.annotation.Initialize;
import com.aspectran.core.component.bean.aware.ApplicationAdapterAware;
import com.aspectran.core.component.bean.aware.EnvironmentAware;
import com.aspectran.core.context.env.Environment;

@Component
public class SystemConfigReporter implements EnvironmentAware, ApplicationAdapterAware {

    private Environment environment;
    private ApplicationAdapter applicationAdapter;

    @Override
    public void setEnvironment(Environment environment) {
        this.environment = environment;
    }

    @Override
    public void setApplicationAdapter(ApplicationAdapter applicationAdapter) {
        this.applicationAdapter = applicationAdapter;
    }

    @Initialize
    public void report() {
        System.out.println("Base Path: " + applicationAdapter.getBasePath());
        System.out.println("Active Profiles: " + String.join(", ", environment.getActiveProfiles()));
        System.out.println("Server Port: " + environment.getProperty("server.port", "8080"));
    }
}
```

#### 3. 편의 베이스 클래스: `InstantActivitySupport`

`ActivityContext`에 접근하여 즉각적인 액티비티 실행이나 프레임워크 컴포넌트를 손쉽게 활용하고자 할 때는 `ActivityContextAware`를 직접 구현하는 대신, 이미 이를 구현하고 다양한 헬퍼 메소드를 제공하는 `com.aspectran.core.activity.InstantActivitySupport` 클래스를 상속하는 것이 매우 편리합니다.

`InstantActivitySupport`는 다음과 같은 유용한 메소드들을 기본 제공합니다:
* `getActivityContext()`: 주입된 `ActivityContext` 반환
* `getApplicationAdapter()`, `getEnvironment()`, `getBeanRegistry()`: 주요 서브 컴포넌트에 대한 단축 접근자
* `getEventPublisher()`: 애플리케이션 중앙 이벤트 발행자 반환
* `executeInActivity(InstantAction<V>)`: 현재 스레드에 활성 `Activity`가 있으면 그 안에서 그대로 실행하고, 없으면 새로운 `InstantActivity`를 생성하여 작업 실행
* `executeInNewActivity(InstantAction<V>)`, `executeInNewActivity(String)`: 현재 `Activity` 존재 여부와 무관하게 항상 독립된 `InstantActivity`를 새로 생성하여 트랜잭션/액티비티 경계 내에서 안전하게 작업 실행
* `getCurrentActivity()`, `hasCurrentActivity()`: 현재 스레드의 활성 `Activity` 조회

```java
@Component
public class SystemBatchTask extends InstantActivitySupport {

    public void executeTask() {
        // InstantActivitySupport가 제공하는 편리한 단축 메소드 활용
        String contextName = getActivityContext().getName();
        String basePath = getApplicationAdapter().getBasePathString();
        getBeanRegistry().getBean("auditLogger");

        // 현재 Activity가 없으면 새 InstantActivity를 생성하여 실행 (있으면 기존 Activity 재사용)
        executeInActivity(() -> {
            System.out.println("Activity running on " + contextName + " (" + basePath + ")");
            return null;
        });

        // 항상 별도의 독립된 새 InstantActivity를 생성하여 로직 실행
        executeInNewActivity(() -> {
            System.out.println("New instant activity running on " + contextName + " (" + basePath + ")");
            return null;
        });
    }
}
```

### 이벤트 발행 및 구독 (Event Handling)

Aspectran은 애플리케이션 내의 컴포넌트(빈) 간의 느슨한 결합(loosely coupled)을 위해 발행-구독(Publish-Subscribe) 방식의 이벤트 처리 메커니즘을 제공합니다. 이를 통해 특정 로직의 수행 결과를 다른 여러 컴포넌트에 전파해야 할 때, 직접 의존 관계를 맺지 않고 이벤트를 통해 간단하게 구현할 수 있습니다.

#### 이벤트 리스너 만들기 (`@EventListener`)

이벤트를 수신하여 처리하는 리스너는 `@EventListener` 어노테이션을 사용하여 간단하게 만들 수 있습니다.

*   이벤트를 처리할 메소드에 `@EventListener` 어노테이션을 붙입니다.
*   해당 메소드는 **반드시 하나의 파라미터**를 가져야 하며, 이 파라미터의 타입이 구독할 이벤트의 타입이 됩니다.
*   프레임워크가 시작될 때, `@Component`로 등록된 빈들에서 `@EventListener`가 붙은 메소드를 찾아 자동으로 이벤트 리스너로 등록합니다.

**예시: 주문 완료 이벤트를 처리하는 리스너**

```java
// 1. 이벤트 정의 (POJO)
public class OrderCompletedEvent {
    private final String orderId;

    public OrderCompletedEvent(String orderId) {
        this.orderId = orderId;
    }

    public String getOrderId() {
        return orderId;
    }
}

// 2. 이벤트 리스너 빈 정의
@Component
public class OrderEventListener {

    @EventListener
    public void handleOrderCompleted(OrderCompletedEvent event) {
        // 주문 완료 이벤트가 발행되면 이 메소드가 호출됩니다.
        System.out.println("Order [" + event.getOrderId() + "] has been completed.");
        // ... 재고 감소, 배송 알림 등의 후속 처리 로직 ...
    }

    @EventListener
    public void handleAnyObject(Object event) {
        // 모든 타입의 이벤트를 수신하려면 Object 타입으로 선언할 수 있습니다.
    }
}
```

#### 이벤트 발행하기 (`EventPublisher`)

이벤트 발행은 `EventPublisher` 인터페이스를 통해 이루어집니다. `EventPublisher`는 `ActivityContext`가 관리하는 내장 컴포넌트이므로, `InstantActivitySupport`를 상속받아 `getEventPublisher()`를 호출하거나 `ActivityContextAware`로 주입받은 `ActivityContext.getEventPublisher()`를 통해 접근한 뒤 `publish()` 메소드를 호출합니다.

*   `InstantActivitySupport`를 상속한 발행용 빈을 정의하거나 `ActivityContext`에서 `EventPublisher`를 조회합니다.
*   `publish(Object event)` 메소드를 호출하여 이벤트를 발행합니다.
*   `EventPublisher`는 발행된 이벤트 객체의 타입을 확인하고, 해당 이벤트를 구독하는 모든 `@EventListener`에게 이벤트를 전파합니다.

**예시: 주문 서비스에서 주문 완료 이벤트 발행**

```java
// 주문 이벤트 발행 빈을 명시적으로 정의
@Component
public class OrderEventPublisher extends InstantActivitySupport {

    // 주문 완료 이벤트 발행
    public void publish(OrderCompletedEvent orderCompletedEvent) {
        getEventPublisher().publish(orderCompletedEvent);
    }

    // 주문 취소 이벤트 발행
    public void publish(OrderCanceledEvent orderCanceledEvent) {
        getEventPublisher().publish(orderCanceledEvent);
    }
}

@Component
public class OrderService {

    private final OrderEventPublisher orderEventPublisher;

    @Autowired
    public OrderService(OrderEventPublisher orderEventPublisher) {
        this.orderEventPublisher = orderEventPublisher;
    }

    public void completeOrder(String orderId) {
        // ... 주문 완료 처리 로직 ...
        System.out.println("Processing completion for order [" + orderId + "]");

        // 이벤트 생성 및 발행
        OrderCompletedEvent event = new OrderCompletedEvent(orderId);
        this.orderEventPublisher.publish(event);
    }

    public void cancelOrder(String orderId) {
        // ... 주문 취소 처리 로직 ...
        System.out.println("Processing cancellation for order [" + orderId + "]");

        // 이벤트 생성 및 발행
        OrderCanceledEvent event = new OrderCanceledEvent(orderId);
        this.orderEventPublisher.publish(event);
    }
}
```

이처럼 이벤트 메커니즘을 활용하면, `OrderService`는 주문 완료 후 어떤 작업들이 수행되어야 하는지 알 필요 없이 자신의 핵심 책임에만 집중할 수 있습니다. 이벤트에 관심 있는 다른 컴포넌트들이 `@EventListener`를 통해 작업을 이어가므로, 시스템의 유연성과 확장성이 크게 향상됩니다.

### 비동기 메소드 실행 (`@Async`)

`@Async` 어노테이션을 사용하면, 시간이 오래 걸리는 작업을 별도의 스레드에서 비동기적으로 실행하여 현재 요청 처리 스레드를 차단하지 않고 즉시 반환할 수 있습니다. 이 기능은 Aspectran의 빈 프록시(Bean Proxy)를 통해 구현됩니다.

#### `@Async` 기본 사용법

Bean의 메소드에 `@Async` 어노테이션을 추가하면 해당 메소드는 별도의 스레드에서 비동기로 호출됩니다. 반환 타입은 `void` 또는 `java.util.concurrent.Future`의 구현체여야 합니다.

```java
@Component
@Bean("myAsyncTaskService")
public class MyAsyncTaskService {

    @Async
    public void doSomething() {
        // 이 코드는 별도의 스레드에서 실행됩니다.
    }

    @Async
    public Future<String> doSomethingAndReturn() {
        // 작업을 실행하고 Future 객체를 통해 결과를 반환합니다.
        return CompletableFuture.completedFuture("Hello from async task!");
    }
}
```

#### 비동기 컨텍스트와 `ProxyActivity`

*   `@Async` 메소드가 호출될 때, 현재 스레드에 `Activity`가 없으면 어드바이스 실행을 위한 경량 컨텍스트인 **`ProxyActivity`가 새로 생성**됩니다.
*   하나의 비동기 작업 내에서 여러 `@Advisable` 메소드가 연쇄적으로 호출될 경우, **최초에 생성된 `ProxyActivity` 인스턴스가 해당 스레드 내에서 계속 공유**됩니다. 이를 통해 작업 단위 내에서 일관된 컨텍스트를 유지할 수 있습니다.
*   만약 기존 `Activity`가 존재하는 스레드에서 `@Async`가 호출되면, `ProxyActivity`는 기존 `Activity`를 **래핑(wrapping)**하여 생성됩니다. 이 경우, 원본 `Activity`의 데이터(`ActivityData`)와 `SessionAdapter`, `LocaleResolver`, 설정 등을 공유하게 되어 비동기 작업과 호출자 간의 데이터 및 세션 빈(`SESSION` 스코프) 교환이 가능해집니다.
*   **`@Async` 내 빈 스코프 제약사항**: `SINGLETON`, `PROTOTYPE`, 그리고(부모 `Activity`에 세션이 존재할 때) `SESSION` 스코프 빈은 `@Async` 메소드 내부에서도 정상 조회할 수 있습니다. 반면 **`REQUEST` 스코프 빈**은 부모 요청이 먼저 완료되어 `RequestScope`가 파괴되거나 서블릿 요청 객체가 재활용된 이후 비동기 작업이 접근하는 위험을 막기 위해 의도적으로 공유하지 않으며, 조회 시 `UnsupportedBeanScopeException`이 발생합니다. 요청 파라미터나 속성이 비동기 작업에 필요하다면 호출 시점에 메소드 인자로 전달해야 합니다.

#### `CompletableFuture` 사용 시 주의사항

`@Async` 메소드 내에서 `CompletableFuture.supplyAsync()`나 `thenApplyAsync()`와 같이 새로운 스레드 풀에서 코드를 실행하는 `CompletableFuture`의 조합을 사용할 경우, Aspectran의 `Activity` 컨텍스트가 해당 스레드로 전파되지 않습니다. 즉, `CompletableFuture`가 만드는 새로운 스레드에서는 `getCurrentActivity()`를 호출하면 `NoActivityStateException`이 발생합니다.

`@Async`에 의해 생성된 스레드 내에서 모든 작업을 동기적으로 처리하고 최종 결과만 `CompletableFuture.completedFuture()`로 감싸서 반환하는 것이 안전합니다.

```java
@Async
public Future<String> correctUsage() {
    // 이 블록은 @Async에 의해 관리되는 스레드에서 실행되므로 Activity 컨텍스트에 접근 가능
    getCurrentActivity().getActivityData().put("key", "value");

    // CompletableFuture를 단순히 결과 전달용으로만 사용
    return CompletableFuture.completedFuture("some-result");
}

@Async
public Future<String> wrongUsage() {
    // 잘못된 사용 예: supplyAsync 내부에서는 Activity 컨텍스트에 접근할 수 없음
    return CompletableFuture.supplyAsync(() -> {
        // 이 블록은 별도의 스레드에서 실행되므로,
        // getCurrentActivity()를 호출하면 NoActivityStateException이 발생합니다.
        getCurrentActivity().getActivityData().put("key", "value"); // 예외 발생!
        return "some-result";
    });
}
```

#### 사용자 정의 Executor 사용

기본 Executor 대신 별도의 스레드 풀 정책을 적용하고 싶다면, `AsyncTaskExecutor` 타입의 Bean을 직접 정의하고 `@Async` 어노테이션에 해당 Bean의 ID(`value`) 또는 클래스(`executor`)를 지정할 수 있습니다.

```java
// "myCustomExecutor"라는 ID로 등록된 Executor 사용
@Async("myCustomExecutor")
public void doSomethingWithCustomExecutorById() {
    // ...
}

// 특정 AsyncTaskExecutor 구현체 클래스 지정
@Async(executor = MyCustomExecutor.class)
public void doSomethingWithCustomExecutorByType() {
    // ...
}
```

## 5. 빈 생명주기(Lifecycle) 관리

### 전체 생명주기 순서

싱글톤 빈은 컨테이너에 의해 다음과 같은 순서로 생성되고 소멸됩니다.

1.  **인스턴스화 (Instantiation)**: 생성자 호출을 통한 객체 인스턴스 생성
2.  **Aware 인터페이스 처리 (Aware Callbacks)**: 빈이 `Aware` 인터페이스를 구현한 경우 컨테이너 리소스 주입 (`CurrentActivityAware` &rarr; `ActivityContextAware` &rarr; `ApplicationAdapterAware` &rarr; `EnvironmentAware`)
3.  **어노테이션 기반 의존성 주입 (Dependency Injection)**: `@Autowired`가 지정된 필드 및 수정자(setter) 메소드 주입, `@Value` 값 주입
4.  **후처리 및 초기화 콜백 (Post-Processing & Initialization)**:
    -   XML에 정의된 `<property>` 속성 주입
    -   `@Initialize` 어노테이션이 붙은 메소드 또는 XML에 정의된 `initMethod` 호출
    -   `InitializableBean` 인터페이스의 `initialize()` 메소드 호출 (`InitializableBean`을 구현한 빈에는 XML `initMethod`를 중복 지정할 수 없습니다)
5.  **(빈 사용 가능 상태 - In Service)**
6.  **소멸 전 콜백 (Pre-Destruction)**:
    -   `@Destroy` 어노테이션이 붙은 메소드 또는 XML에 정의된 `destroyMethod` 호출
    -   `DisposableBean` 인터페이스의 `destroy()` 메소드 호출 (`DisposableBean`을 구현한 빈에는 XML `destroyMethod`를 중복 지정할 수 없습니다)

### 어노테이션 기반 콜백: `@Initialize` & `@Destroy`

-   `@Initialize`: 모든 의존성이 주입된 후 초기화 로직을 실행합니다.
-   `@Destroy`: 빈이 소멸되기 직전 정리 로직을 실행합니다.

```java
@Component
public class LifecycleBean {
    @Initialize
    public void setup() { /* ... */ }

    @Destroy
    public void cleanup() { /* ... */ }
}
```

### 인터페이스 기반 콜백: `InitializableBean` & `DisposableBean`

프레임워크 인터페이스를 직접 구현하여 동일한 목적을 달성할 수도 있습니다.

```java
@Component
public class LifecycleBean implements InitializableBean, DisposableBean {
    @Override
    public void initialize() throws Exception { /* ... */ }

    @Override
    public void destroy() throws Exception { /* ... */ }
}
```

## 6. 구성 설정 (Configuration)

### 어노테이션 기반 설정 활성화

어노테이션을 사용한 빈을 활성화하려면, Aspectran의 메인 설정 파일(APON 형식)에서 `context.scan` 파라미터에 스캔할 기본 패키지를 지정해야 합니다.

```apon
context: {
    scan: [
        com.example.myapp
    ]
}
```

### XML 기반 설정

XML을 사용하면 소스 코드 변경 없이 빈의 구성과 관계를 정의할 수 있어 유연성이 높습니다.

#### 기본 정의 및 의존성 주입

`<bean>` 요소로 빈을 정의하고, `<argument>`(생성자 주입)와 `<property>`(수정자 주입) 자식 요소를 사용하여 의존성을 설정합니다.

```xml
<bean id="myService" class="com.example.myapp.service.MyService"/>

<bean id="myController" class="com.example.myapp.controller.MyController">
    <!-- 생성자 인자 주입 -->
    <argument>#{myService}</argument>
    <!-- 수정자(Setter) 속성 주입 -->
    <property name="timeout" value="5000"/>
</bean>
```

#### 프로파일을 이용한 조건부 아이템 그룹화

여러 개의 `<argument>` 또는 `<property>` 요소들을 특정 프로파일에서만 함께 활성화하거나 비활성화해야 할 경우, `<arguments>` 또는 `<properties>` 래퍼(wrapper) 요소를 사용할 수 있습니다. 이 래퍼 요소에 `profile` 속성을 지정하면, 내부에 포함된 모든 `<item>` 요소들이 해당 프로파일에 종속됩니다.

```xml
<bean id="dbConnector" class="com.example.DbConnector">
    <properties profile="dev">
        <item name="url" value="jdbc:h2:mem:devdb"/>
        <item name="username" value="sa"/>
    </properties>
    <properties profile="prod">
        <item name="url" value="jdbc:mysql://prod.db.server/main"/>
        <item name="username" value="prod_user"/>
    </properties>
</bean>
```
개별 아이템을 정의할 때는 `<argument>`/`<property>`를 사용하고, 여러 아이템을 프로파일에 따라 그룹화할 때만 `<arguments>`/`<properties>`를 사용하는 것이 권장되는 스타일입니다.

#### `<append>`를 이용한 프로파일별 설정 파일 분리

속성을 그룹화하는 것도 유용하지만, XML에서 환경별 빈을 관리하는 더 강력한 방법은 빈들을 아예 다른 파일로 분리하고 `<append>` 요소를 사용하여 조건부로 포함하는 것입니다. `<append>` 요소에 `profile` 속성을 추가하면, 해당 프로파일이 활성화될 때만 특정 설정 파일을 로드하도록 Aspectran에 지시할 수 있습니다.

이것이 XML에서 환경에 따라 어떤 빈을 등록할지 제어하는 가장 관용적인 방법입니다.

**예시:**

개발 환경과 운영 환경을 위한 빈 정의가 별도로 있다고 가정해 보겠습니다.

1.  **프로파일별 XML 파일 생성:**
    -   `conf/db/dev-beans.xml`: 개발 환경을 위한 빈들을 포함합니다.
    -   `conf/db/prod-beans.xml`: 운영 환경을 위한 빈들을 포함합니다.

2.  **메인 설정 파일에서 조건부로 포함:**
    ```xml
    <!-- 메인 설정 -->
    <aspectran>
        ...
        <append resource="conf/common-beans.xml"/>
        <append resource="conf/db/dev-beans.xml" profile="dev"/>
        <append resource="conf/db/prod-beans.xml" profile="prod"/>
        ...
    </aspectran>
    ```
이 설정에서 `dev` 프로파일이 활성화되면 `dev-beans.xml`이 로드되고, `prod` 프로파일이 활성화되면 `prod-beans.xml`이 대신 로드됩니다. 이를 통해 환경별 빈 정의를 깔끔하고 완벽하게 분리할 수 있습니다.

#### 컴포넌트 스캔 (`<bean scan="...">`)

XML에서도 `<bean scan="...">`을 사용하여 컴포넌트 스캔을 활성화할 수 있습니다.

```xml
<!-- 'com.example.myapp' 패키지와 그 하위 패키지를 모두 스캔 -->
<bean scan="com.example.myapp.**"/>
```

#### 내부 빈과 중첩 제한

다른 빈의 속성으로만 사용될 익명의 내부 빈을 정의할 수 있습니다. 유연한 파싱 아키텍처 덕분에 내부 빈의 중첩 깊이에 대한 임의의 제한은 없지만, 가독성을 위해 구조를 단순하게 유지하는 것이 좋습니다.

> ⚠️ **AOP와 내부 빈 사용 시 주의사항**\
> AOP 프록시가 필요한 빈(특히 `DefaultSqlSessionAgent`와 같은 자가 등록형 빈)은 내부 빈으로 정의하면 프록시가 적용되지 않을 수 있습니다. 자세한 동작 원인과 권장 사항은 7장의 [AOP 프록시 대상인 빈은 내부 빈으로 사용하지 마세요](#aop-프록시-대상인-빈은-내부-빈으로-사용하지-마세요)를 참고하세요.

```xml
<bean id="outerBean" class="com.example.OuterBean">
    <property name="inner">
        <!-- ID가 없는 내부 빈 (1단계) -->
        <bean class="com.example.InnerBean">
            <!-- ... -->
        </bean>
    </property>
</bean>
```

### 어노테이션과 XML 설정의 조합

어노테이션 기반의 컴포넌트 스캔과 XML 기반의 명시적 빈 정의를 함께 사용할 수 있습니다. 일반적으로 컴포넌트 스캔을 기본으로 사용하고, 특정 빈을 재정의하거나 외부 라이브러리를 등록할 때 XML을 사용합니다. 동일한 ID의 빈이 둘 다에 정의된 경우, 기본적으로 나중에 로드되는 설정이 이전 빈 정의를 덮어씁니다. 반대로 먼저 정의된 핵심 빈이 다른 설정이나 스캔에 의해 예기치 않게 덮어쓰이지 않도록 보호하려면 `<bean important="true">` 속성(또는 `@Bean(important = true)`)을 지정할 수 있으며, 이 경우 동일 ID/타입의 빈을 중복 등록하려고 하면 `BeanRuleException`이 발생합니다.

## 7. Best Practices 및 흔한 실수 (Pitfalls)

### 생성자 주입을 선호하세요

-   **불변성(Immutability)**: `final` 필드를 사용할 수 있어 빈의 상태가 변경되지 않음을 보장합니다.
-   **의존성 명시**: 객체가 기능하는 데 필요한 모든 의존성이 생성자에 명확하게 드러납니다.
-   **순환 참조 방지**: 생성자 주입을 사용할 경우, 빈 A와 B가 서로를 필요로 하는 순환 참조가 발생하면 애플리케이션 시작 시점에 오류가 발생하여 문제를 즉시 발견할 수 있습니다.

### 순환 의존성을 피하세요

순환 의존성은 설계상의 문제를 나타내는 신호일 수 있습니다. 두 클래스가 서로 너무 많은 책임을 지고 있다는 의미일 수 있으므로, 책임을 분리하여 제3의 클래스로 옮기는 리팩토링을 고려하세요. 불가피한 경우, 수정자(setter) 주입을 사용하면 순환 참조 문제를 해결할 수 있습니다.

### `prototype` 빈의 생명주기를 이해하세요

`prototype` 스코프의 빈은 컨테이너가 생성하고 의존성을 주입한 후에는 더 이상 관리하지 않습니다. 따라서 `@Destroy`나 `DisposableBean`과 같은 소멸 관련 콜백이 **호출되지 않습니다.** `prototype` 빈이 데이터베이스 커넥션과 같은 중요한 리소스를 점유하고 있다면, 해당 리소스를 해제하는 로직을 직접 호출해야 합니다.

### 싱글톤 빈과 상태(State)

싱글톤 빈은 애플리케이션 전체에서 단 하나의 인스턴스만 존재하므로, 여러 스레드에서 동시에 접근할 수 있습니다. 만약 싱글톤 빈이 변경 가능한 상태(e.g., 멤버 변수)를 가지고 있다면, 동시성(concurrency) 문제가 발생할 수 있습니다. 싱글톤 빈은 가급적 상태를 가지지 않도록(stateless) 설계하는 것이 가장 좋습니다. 상태가 꼭 필요하다면 `ThreadLocal`을 사용하거나, 동기화(synchronization) 처리를 신중하게 구현해야 합니다.

### AOP 프록시 대상인 빈은 내부 빈으로 사용하지 마세요

내부 빈은 인스턴스화되는 즉시 상위 빈에 주입됩니다. 이러한 즉각적인 주입 특성 때문에 일부 AOP 기능이 예상대로 작동하지 않을 수 있습니다. 특히 `DefaultSqlSessionAgent`와 같이 자신의 생명주기 중 초기화 단계에서 스스로 Aspect 룰을 등록하는 "자가 등록형" 빈은 내부 빈으로 정의할 경우 프록시가 생성되지 않습니다. 프록시 생성 여부는 인스턴스화 시점에 결정되는데, 내부 빈은 초기화 로직을 실행하여 Aspect를 등록하기도 전에 이미 원본 객체 상태로 상위 빈에 전달되어 버리기 때문입니다. 이러한 빈은 항상 최상위 빈으로 정의하고 참조를 통해 주입하여 사용하세요.

### 항상 `@Component`를 진입점으로 사용하세요

`@Aspect`, `@Bean`, `@Schedule`, `@Profile`과 같은 어노테이션들은 `@Component`가 함께 표시된 클래스에서만 활성화된다는 점을 기억하세요. 프레임워크의 컴포넌트 스캐너는 `@Component`를 먼저 찾고, 그 클래스들에 있는 다른 어노테이션들을 처리합니다. `@Component` 없이 다른 설정 어노테이션을 사용하면 해당 설정이 무시되어 구성 오류의 흔한 원인이 될 수 있습니다. 프레임워크는 이런 경우를 감지하면 경고 로그를 출력합니다.
