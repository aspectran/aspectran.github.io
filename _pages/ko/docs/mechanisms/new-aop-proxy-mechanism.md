---
title: "Aspectran AOP 프록시 메커니즘: AbstractBeanProxy와 ProxyActivity"
subheadline: 메커니즘
mermaid: true
---

Aspectran의 관점 지향 프로그래밍(AOP, Aspect-Oriented Programming) 프록시 메커니즘은 **극대화된 런타임 성능**과 **비동기(`@Async`) 환경에서의 완벽한 컨텍스트 전파 및 스레드 격리**를 실현하도록 설계되었습니다.

전통적인 프레임워크의 AOP 프록시는 프록시된 객체의 모든 메서드 호출마다 인터셉터 체인 조회, 리플렉션 애노테이션 검사, 컨텍스트 스택 생성을 반복하여 불필요한 성능 오버헤드를 유발했습니다. Aspectran은 부트스트랩 시점의 클래스 단위 정적 분석([`BeanRuleAnalyzer`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/BeanRuleAnalyzer.java))과 런타임의 단일 캐시 기반 선택적 인터셉션([`AbstractBeanProxy`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/AbstractBeanProxy.java), [`BeanMethodInterceptor`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/BeanMethodInterceptor.java)), 그리고 어드바이스 전용 경량 실행 컨텍스트인 [`ProxyActivity`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ProxyActivity.java)를 결합하여 제로-오버헤드에 가까운 고속 AOP 런타임을 제공합니다.

## 1. 프록시 생성 아키텍처: `ProxyBeanFactory`

빈(Bean)에 AOP 어드바이스, 메서드 인터셉터, `@Async` 비동기 실행 또는 `@Hint` 메타데이터가 적용될 필요가 있는 경우, IoC 컨테이너는 [`ProxyBeanFactory`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/ProxyBeanFactory.java)를 통해 타깃 빈을 래핑하는 최적의 프록시 인스턴스를 생성합니다.

```mermaid
graph TD
    BeanDef["BeanRule<br/>@Advisable · @Async · @Hint<br/>또는 메타 @Advisable 대상"] --> Factory[ProxyBeanFactory]

    Factory --> Check{인터페이스 기반인가?}
    Check -->|인터페이스 / 기존 Proxy / 람다| JDK[JdkBeanProxy<br/>* 표준 java.lang.reflect.Proxy<br/>* InvocationHandler 구현]
    Check -->|일반 구체 클래스| JavaAssist[JavassistBeanProxy<br/>* Javassist 바이트코드 엔지니어링<br/>* 서브클래싱 기반 프록시 생성]

    JDK --> ProxyInst[AOP 프록시 객체 생성]
    JavaAssist --> ProxyInst
    ProxyInst --> AbstractProxy[AbstractBeanProxy 기반 실행 제어]
```

### 1) 이원화된 프록시 생성 전략
- **인터페이스 기반 빈**: 타깃 클래스가 인터페이스이거나, 이미 JDK 프록시 객체이거나, 람다 클래스인 경우 표준 리플렉션 기반인 [`JdkBeanProxy`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/JdkBeanProxy.java)를 생성합니다.
- **구체 클래스(Concrete Class) 기반 빈**: 인터페이스가 없는 일반 클래스인 경우 고성능 바이트코드 조작 라이브러리인 Javassist를 사용하여 타깃 클래스를 동적으로 상속한 서브클래스 프록시([`JavassistBeanProxy`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/JavassistBeanProxy.java))를 생성합니다.
- **[`SuperInvoker`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/SuperInvoker.java)**: Javassist와 JDK 동적 프록시가 공통으로 원본(Super) 메서드를 호출할 수 있도록 추상화된 단일 인터페이스 콜백입니다.
- **불변 힌트 생성자 주입**: `JavassistBeanProxy.create()`와 `JdkBeanProxy.create()`는 인스턴스 생성 시 `ProxyHintScanner.scan(beanRule)` 결과를 `AbstractBeanProxy` 생성자로 직접 주입해 `final` 필드로 보관합니다.

### 2) 부트스트랩 시점의 단일 패스 프록시 판별 ([`BeanRuleAnalyzer`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/BeanRuleAnalyzer.java))
컨텍스트 빌드 단계에서 `BeanRuleAnalyzer.determineProxyBean(BeanRule)`은 타깃 클래스의 상위 클래스 계층과 인터페이스를 단일 패스로 분석하여 통합 캐시(`classProxyInfoCache` 및 메타 애노테이션 캐시 `advisableMetaCache`)에 [`ClassProxyInfo`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/BeanRuleAnalyzer.java)를 보관합니다(primitive 및 `java.*`/`javax.*`/`sun.*`/`jdk.*` 시스템 클래스는 즉시 건너뜁니다).
- **`hasMethodHintsOrAsync`**: `@Async`, `@Hint`, `@Hints`가 하나라도 있으면 팩토리 빈을 포함해 프록시 대상(`beanRule.setProxied(true)`)으로 결정합니다.
- **`interceptable`**: 팩토리 빈이 아니면서 직접 `@Advisable` 또는 메타 `@Advisable` 애노테이션(예: `@Transactional`)이 선언되어 있으면 프록시 대상으로 결정합니다.
- 위 조건에 해당하지 않는 빈들은 어떠한 프록시 오버헤드도 없이 순수 POJO로 기동됩니다.

## 2. 핵심 실행 제어기: `AbstractBeanProxy`

[`AbstractBeanProxy`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/AbstractBeanProxy.java)는 모든 프록시 구현체(JDK, Javassist)가 공유하는 최상위 추상 클래스로서, `BeanMethodInterceptor` 체인 실행, AOP 어드바이스 실행 라이프사이클, 비동기 디스패치, 힌트 스택 격리를 통제합니다.

```mermaid
sequenceDiagram
    participant Caller as 호출자 (Caller)
    participant Proxy as AbstractBeanProxy
    participant Profile as MethodProfile 캐시
    participant Chain as BeanMethodInterceptor 체인
    participant Target as 원본 비즈니스 메서드
    participant PA as ProxyActivity
    participant Advice as Aspectran Advice

    Caller->>Proxy: method() 호출
    Proxy->>Profile: resolveMethodProfile(method)
    alt 인터셉터 없음 & 비-어드바이스 & 힌트 없음 (Fast Path)
        Profile-->>Proxy: empty profile
        Proxy->>Target: superInvoker.invoke() (즉시 원본 실행)
        Target-->>Proxy: 반환값
        Proxy-->>Caller: 반환값 (오버헤드 최소화)
    else BeanMethodInterceptor 매칭 (예: @Transactional)
        Profile-->>Proxy: interceptors + hints
        Proxy->>Chain: InterceptorChain.proceed() (order 오름차순)
        Chain->>Target: 최종 invokeCore() -> 원본/어드바이스 실행
        Target-->>Chain: 반환값
        Chain-->>Caller: 최종 반환값
    else @Advisable 또는 @Async 대상 메서드
        Profile-->>Proxy: advisable / async + hints
        Proxy->>PA: Activity 사용 또는 ProxyActivity(@Async) 준비
        Proxy->>Advice: Before 어드바이스 실행
        Proxy->>Target: superInvoker.invoke()
        Target-->>Proxy: 비즈니스 결과
        Proxy->>Advice: After / Finally 어드바이스 실행
        Proxy-->>Caller: 최종 반환값
    end
```

### 1) `MethodProfile` 단일 캐시 기반 선택적 인터셉션 (`resolveMethodProfile`)
프록시된 빈의 메서드가 호출될 때 `AbstractBeanProxy`는 `ConcurrentMap<Method, MethodProfile>`에서 메서드 프로파일을 단 1회 조회합니다:
- `MethodProfile`은 `@Advisable` 여부, `@Async` 애노테이션 인스턴스, `methodHints.get(method)` 결과, 그리고 `ActivityContext.getBeanMethodInterceptors()` 스냅샷(`sourceInterceptors`)과 매칭된 인터셉터 목록을 함께 캐싱합니다.
- 덕분에 매 호출마다 반복되던 `isAnnotationPresent` / `getAnnotation` 리플렉션과 별도 맵 룩업이 사라집니다. 컨텍스트에 새로운 `BeanMethodInterceptor`가 추가되어 스냅샷 참조가 달라진 경우에도 기존 애노테이션·힌트 분석 결과는 재사용하고 인터셉터 매칭만 갱신합니다.
- 인터셉터, `@Advisable`/`@Async`, `@Hint`가 모두 없는 일반 메서드(게터/세터, `toString()` 등)는 추가 할당 없이 즉시 `superInvoker.invoke()`로 원본 메서드를 실행합니다.

### 2) 프로그래밍 방식 `BeanMethodInterceptor` 체인 (`InterceptorChain`)
- `ActivityContext.addBeanMethodInterceptor(...)`로 등록된 [`BeanMethodInterceptor`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/BeanMethodInterceptor.java) 구현체 중 `supports(targetClass, method)`가 `true`인 인터셉터들만 `MethodProfile`에 캐싱되며, `getOrder()` 오름차순으로 정렬된 `MethodInvocation`(`InterceptorChain`)을 따라 어라운드(around) 방식으로 실행됩니다.
- `InterceptorChain`은 별도의 터미널 람다를 할당하지 않고 체인 끝에 도달하면 `proxy.invokeCore(...)`를 직접 호출합니다.
- 이 체인은 활성 `Activity`가 없는 백그라운드 스레드나 테스트 환경에서도 그대로 동작하며, `aspectran-with-mybatis`/`with-jpa`의 `@Transactional`(`TransactionScope`)이 이 메커니즘으로 동작합니다.

### 3) 동기 및 비동기 분기 제어 (`invokeCore`)
- `@Async` 애노테이션이 감지된 경우: 백그라운드 태스크 실행기([`AsyncTaskExecutor`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/async/AsyncTaskExecutor.java))로 작업을 이관하는 비동기 파이프라인(`invokeAsync`)을 구동합니다.
- 직접 `@Advisable`이 붙은 동기 메서드인 경우: 현재 호출자 스레드의 `Activity` 위에서 어드바이스 체인을 실행하는 동기 파이프라인(`invokeSync`)을 구동합니다. (이때 `Activity`가 없고 `@Async`도 아닌데 매칭되는 `AdviceRuleRegistry`가 존재하면 `NoActivityStateException`을 발생시킵니다.)

### 4) 클래스 캐싱 기반 힌트 스캐너 ([`ProxyHintScanner`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/ProxyHintScanner.java))
- 빈 클래스와 구현 인터페이스의 `@Hint`/`@Hints` 애노테이션을 스캔하여 불변 파라미터 힌트([`HintParameters`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/HintParameters.java)) 맵을 구성하고, `ConcurrentReferenceCache`에 **클래스 단위로 캐싱**하여 프로토타입이나 다수 프록시 인스턴스 생성 시 재스캔을 방지합니다(`AbstractActivityContextBuilder` 빌드 시 `BeanRuleAnalyzer` 캐시와 함께 정리).
- 메서드 진입 시 `activity.pushHint(hints)`로 힌트 프레임을 쌓고 종료 시 `popHint(pushedCount)`로 정리합니다. 이때 `BeanMethodInterceptor` 진입 단계에서 이미 힌트를 push했다면 `invokeSync`에서 중복 push하지 않으며, 반대로 힌트가 없는 동기 메서드 진입 시에도 `pushHint(null)` 격리 장벽을 유지해 바깥 프레임의 `propagated = false` 힌트가 내부 호출로 새지 않도록 보장합니다.

## 3. 어드바이스 실행 전용 경량 엔진: `ProxyActivity`

[`ProxyActivity`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ProxyActivity.java)는 일반적인 웹 요청이나 콘솔 명령 처리를 위한 무거운 오버헤드를 걷어내고, 오직 **AOP 어드바이스 실행 및 비동기 컨텍스트 격리**만을 위해 특화된 전용 활동 객체입니다.

```mermaid
classDiagram
    direction TB
    class Activity {
        <<interface>>
    }
    class AbstractActivity {
        <<abstract>>
        #saveCurrentActivity()
        #removeCurrentActivity()
    }
    class AdviceActivity {
        <<abstract>>
        +executeAdvice(AdviceRule)
        +executeAdvice(List~AdviceRule~)
    }
    class ProxyActivity {
        -Activity actualActivity
        -ActivityData activityData
        +getMode() Mode.PROXY
        +getActualActivity() Activity
        +perform(InstantAction)
    }

    Activity <|.. AbstractActivity
    AbstractActivity <|-- AdviceActivity
    AdviceActivity <|-- ProxyActivity
```

### 1) 2가지 생성 모드 (독립 모드 vs 래핑 모드)
`ProxyActivity`는 호출 환경에 따라 유연하게 2가지 형태로 인스턴스화됩니다:
- **독립 모드 (`new ProxyActivity(context)`)**:
  - 현재 스레드에 실행 중인 `Activity`가 존재하지 않을 때(예: 독립적인 비동기 워커 스레드나 스케줄러 외부 호출) 생성됩니다.
  - 자체적인 빈 [`ActivityData`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ActivityData.java)를 생성하여 완전히 독립된 컨텍스트에서 어드바이스를 실행합니다.
- **래핑 모드 (`new ProxyActivity(actualActivity)`)**:
  - 호출자 스레드에 이미 활성 `Activity`(예: 웹 요청 처리 중인 `ServletWebActivity`)가 존재할 때 생성됩니다.
  - 원본 활동([`activity`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ProxyActivity.java))을 감싸며, `ActivityData`, `SessionAdapter`(`SESSION` 스코프 빈 포함), `LocaleResolver`, 컨텍스트 경로, 설정(`getSetting`) 등 **스레드 간 안전하게 공유할 수 있는 상태만 선택적으로 위임**합니다. 또한 `DefaultActivityContext.getCurrentActivity()`는 `ProxyActivity`가 실제 `Activity`를 감싸고 있을 때(`hasActualActivity()`) `getActualActivity()`를 통해 원본 활동을 반환합니다.
  - 반면 요청 스레드 수명에 종속된 **`RequestAdapter`(`RequestScope`)는 의도적으로 공유하지 않고 `getRequestAdapter()`가 `null`을 반환**하도록 격리합니다. 부모 요청이 응답을 완료하고 `RequestScope.destroy()`나 서블릿 요청 객체 재활용을 수행한 뒤에도 비동기 작업이 안전하게 실행되도록 보장하기 위함이며, `@Async` 내부에서 `REQUEST` 스코프 빈을 조회하면 `UnsupportedBeanScopeException`이 발생합니다.

### 2) 명확한 역할 제한과 경량화
`ProxyActivity`는 요청 라우팅이나 뷰 렌더링을 직접 수행하지 않으므로, 불필요한 메서드(`getTranslet()`, `getDeclaredResponse()` 등) 호출 시 `UnsupportedOperationException`을 발생시켜 역할 경계를 엄격히 유지합니다.

## 4. 비동기(`@Async`) 실행 및 워커 스레드 컨텍스트 전파

비동기 메서드 호출 시 `AbstractBeanProxy`와 `ProxyActivity`는 워커 스레드로의 컨텍스트 전파와 리소스 해제를 안전하게 조율합니다.

```mermaid
sequenceDiagram
    participant MainThread as 메인 스레드 (TCCL)
    participant Proxy as AbstractBeanProxy
    participant Executor as AsyncTaskExecutor
    participant Worker as 워커 스레드 (Worker Thread)
    participant PA as ProxyActivity

    MainThread->>Proxy: @Async 메서드 호출
    Proxy->>Executor: submit(task)
    alt 반환 타입이 Future인 경우
        Proxy-->>MainThread: Future 객체 즉시 반환
    else 반환 타입이 void인 경우
        Proxy-->>MainThread: null 즉시 반환
    end

    Executor->>Worker: 백그라운드 태스크 실행
    Note over Worker: 1. ThreadContextHelper로 ClassLoader 격리
    Worker->>PA: new ProxyActivity(context) 생성
    Worker->>PA: perform(task) 실행
    Note over PA: 2. saveCurrentActivity()로 스레드 로컬에 등록
    PA->>PA: Before 어드바이스 -> 원본 메서드 -> After 어드바이스
    Note over PA: 3. finally: removeCurrentActivity()로 스레드 로컬 정리
    Worker-->>Executor: 태스크 완료
```

1. **비동기 반환 타입 검증**:
   `@Async`가 선언된 메서드는 반드시 `void`이거나 `java.util.concurrent.Future` 인터페이스를 반환해야 합니다. 그 외의 타입을 반환하면 [`AsyncExecutionException`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/async/AsyncExecutionException.java)이 발생합니다.
2. **워커 스레드 내의 컨텍스트 생성**:
   호출 스레드에 활성 `Activity`가 없으면 독립 모드의 `ProxyActivity(context)`를 생성하고, 호출 스레드에 부모 `Activity`가 있으면 래핑 모드의 `ProxyActivity(activity)`를 생성하여 워커 스레드에서 안전하게 실행합니다.
3. **중첩 호출 시 컨텍스트 재사용**:
   비동기 메서드 내부에서 동일 빈이나 다른 빈의 `@Advisable` 메서드를 연쇄 호출할 경우, 이미 워커 스레드의 ThreadLocal에 `ProxyActivity`가 등록되어 있으므로 새로운 컨텍스트를 생성하지 않고 기존 인스턴스를 재사용합니다.
4. **완벽한 스레드 로컬 클린업**:
   비동기 실행이 끝나면 `perform()`의 `finally` 블록에서 `removeCurrentActivity()`가 실행되어, 스레드 풀로 반환되는 워커 스레드의 메모리 누수를 원천 차단합니다.

## 5. AOP 조인포인트 처리 4대 라이프사이클 흐름

AOP 대상 메서드가 실행될 때 `AbstractBeanProxy`는 다음과 같은 4단계 어드바이스 사이클을 실행합니다.

```mermaid
graph TD
    Start[메서드 호출] --> Before[1. BEFORE 어드바이스<br/>* 트랜잭션 시작<br/>* 권한 인가 검증]
    Before --> Exec["2. 원본 비즈니스 메서드 실행<br/>superInvoker.invoke()"]
    Exec --> Success{예외 발생 여부}

    Success -->|정상 실행| After[3. AFTER 어드바이스<br/>* 트랜잭션 커밋<br/>* 감사 로그 기록]
    Success -->|예외 발생| Thrown[3. THROWN 어드바이스<br/>* 트랜잭션 롤백<br/>* 예외 로깅 및 복구]

    After --> Finally[4. FINALLY 어드바이스<br/>* 힌트 스택 팝<br/>* 리소스 해제]
    Thrown --> Finally
    Finally --> End[결과 반환 또는 예외 전파]
```

1. **Before 어드바이스**: 메서드 실행 전에 보안 인가, 파라미터 유효성 검사, 분산 락 획득을 수행합니다. 제약 조건 위반 시 [`AdviceConstraintViolationException`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/aspect/AdviceConstraintViolationException.java)을 던져 비즈니스 메서드 실행을 차단할 수 있습니다.
2. **타깃 메서드 실행**: 원본 비즈니스 로직을 수행합니다.
3. **After 어드바이스**: 비즈니스 로직이 정상 완료된 직후 실행 결과를 가공하거나 후속 이벤트를 발행합니다.
4. **Thrown 어드바이스**: 비즈니스 로직 수행 중 예외 발생 시 호출되어 롤백을 수행하거나 사용자 친화적인 예외로 변환합니다.
5. **Finally 어드바이스**: 성공/실패 여부와 무관하게 항상 실행되어 `activity.popHint()` 및 자원 해제를 보장합니다.

> 🔍 **관련 세부 메커니즘**
> - 프록시가 사용하는 어드바이스 실행 엔진의 전체 구조는 [Aspectran 활동(Activities) 아키텍처](/ko/docs/mechanisms/aspectran-activities/) 문서를 참고하십시오.
> - 프록시 빈이 등록되고 관리되는 IoC 컨테이너 모델은 [ActivityContext: Aspectran 컨테이너의 심장부](/ko/docs/mechanisms/activity-context/) 문서를 참고하십시오.
> - AOP 애스펙트와 조인포인트를 선언하는 메타데이터 스키마는 [Aspectran 규칙 아키텍처](/ko/docs/mechanisms/aspectran-rule-architecture/) 문서를 참고하십시오.

## 6. 다음 단계: 세부 메커니즘 탐색

프록시 객체가 인스턴스화되는 스코프(Singleton, Prototype, Request, Session)의 상세 메모리 관리 모델은 [Aspectran 빈 스코프 아키텍처](/ko/docs/mechanisms/aspectran-bean-scopes/) 문서에서 확인할 수 있습니다.

전체 메커니즘 및 패키지 명세의 유기적 연결 관계를 확인하려면 **[Aspectran 세부 메커니즘 색인](/ko/docs/mechanisms/)**을 확인하십시오.
