---
title: "Aspectran AOP Proxy Mechanism: AbstractBeanProxy and ProxyActivity"
subheadline: Mechanisms
mermaid: true
---

Aspectran's Aspect-Oriented Programming (AOP) proxy mechanism is engineered to achieve **maximum runtime performance**, **flawless context propagation**, and **strict thread isolation** in asynchronous (`@Async`) execution environments.

Traditional AOP frameworks incur noticeable runtime overhead by inspecting interceptor chains, re-evaluating reflection annotations, and assembling context frames on every method call across proxied beans. Aspectran eliminates this penalty by combining bootstrap single-pass static analysis ([`BeanRuleAnalyzer`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/BeanRuleAnalyzer.java)), unified cache-backed selective runtime interception ([`AbstractBeanProxy`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/AbstractBeanProxy.java), [`BeanMethodInterceptor`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/BeanMethodInterceptor.java)), and a dedicated lightweight advice execution container ([`ProxyActivity`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ProxyActivity.java)), delivering a near zero-overhead AOP runtime.

## 1. Proxy Generation Architecture: `ProxyBeanFactory`

When a bean requires AOP advice, bean method interceptors, `@Async` execution, or `@Hint` metadata, the IoC container delegates to [`ProxyBeanFactory`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/ProxyBeanFactory.java) to instantiate the optimal proxy representation.

```mermaid
graph TD
    BeanDef["BeanRule<br/>@Advisable · @Async · @Hint<br/>or Meta-@Advisable Target"] --> Factory[ProxyBeanFactory]

    Factory --> Check{Is Interface Based?}
    Check -->|Interface / JDK Proxy / Lambda| JDK[JdkBeanProxy<br/>* Standard java.lang.reflect.Proxy<br/>* Implements InvocationHandler]
    Check -->|Concrete Class| JavaAssist[JavassistBeanProxy<br/>* Javassist Bytecode Engineering<br/>* Dynamic Subclass Proxy]

    JDK --> ProxyInst[Create AOP Proxy Instance]
    JavaAssist --> ProxyInst
    ProxyInst --> AbstractProxy[AbstractBeanProxy Execution Control]
```

### 1) Dual Proxy Generation Strategy
- **Interface-Based Beans**: If the target class is an interface, an existing JDK proxy, or a lambda class, the container creates a reflection-based [`JdkBeanProxy`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/JdkBeanProxy.java).
- **Concrete Class-Based Beans**: For classes lacking interfaces, the container generates a dynamic subclass proxy ([`JavassistBeanProxy`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/JavassistBeanProxy.java)) utilizing high-performance Javassist bytecode manipulation.
- **[`SuperInvoker`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/SuperInvoker.java)**: A unified callback contract abstracting original (`super`) method invocation across both Javassist and JDK dynamic proxies.
- **Immutable Hint Injection via Constructor**: `JavassistBeanProxy.create()` and `JdkBeanProxy.create()` pass the scanned `ProxyHintScanner.scan(beanRule)` map directly into the `AbstractBeanProxy` constructor, storing it in a `final` field.

### 2) Single-Pass Pre-Determination at Bootstrap ([`BeanRuleAnalyzer`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/BeanRuleAnalyzer.java))
During context building, `BeanRuleAnalyzer.determineProxyBean(BeanRule)` inspects the target class hierarchy and interfaces in a single pass, caching [`ClassProxyInfo`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/BeanRuleAnalyzer.java) (`classProxyInfoCache`) and meta-annotation lookups (`advisableMetaCache`) while skipping primitives and `java.*`/`javax.*`/`sun.*`/`jdk.*` system classes:
- **`hasMethodHintsOrAsync`**: Activates proxying (`beanRule.setProxied(true)`)—even for factoryable beans—whenever `@Async`, `@Hint`, or `@Hints` is present.
- **`interceptable`**: Activates proxying for non-factoryable beans carrying direct `@Advisable` or meta-`@Advisable` annotations (such as `@Transactional`).
- Beans matching neither condition run as pure POJOs without proxy wrappers or runtime overhead.

## 2. Core Execution Controller: `AbstractBeanProxy`

[`AbstractBeanProxy`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/AbstractBeanProxy.java) is the top-level abstract class shared by both JDK and Javassist proxies, governing `BeanMethodInterceptor` chains, advice dispatching, async execution, and hint-frame isolation.

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Proxy as AbstractBeanProxy
    participant Profile as MethodProfile Cache
    participant Chain as BeanMethodInterceptor Chain
    participant Target as Target Business Method
    participant PA as ProxyActivity
    participant Advice as Aspectran Advice

    Caller->>Proxy: method() invoked
    Proxy->>Profile: resolveMethodProfile(method)
    alt No Interceptors & Non-Advisable & No Hints (Fast Path)
        Profile-->>Proxy: empty profile
        Proxy->>Target: superInvoker.invoke() (Direct execution)
        Target-->>Proxy: Return value
        Proxy-->>Caller: Return value (Minimal overhead)
    else BeanMethodInterceptor Matched (e.g., @Transactional)
        Profile-->>Proxy: interceptors + hints
        Proxy->>Chain: InterceptorChain.proceed() (Ascending order)
        Chain->>Target: Terminal invokeCore() -> Target / Advice
        Target-->>Chain: Return value
        Chain-->>Caller: Final return value
    else Direct @Advisable or @Async Method
        Profile-->>Proxy: advisable / async + hints
        Proxy->>PA: Use Activity or Prepare ProxyActivity (@Async)
        Proxy->>Advice: Execute Before Advices
        Proxy->>Target: superInvoker.invoke()
        Target-->>Proxy: Business result
        Proxy->>Advice: Execute After / Finally Advices
        Proxy-->>Caller: Final return value
    end
```

### 1) Unified `MethodProfile` Cache & Selective Interception (`resolveMethodProfile`)
When a method on a proxied bean is invoked, `AbstractBeanProxy` performs a single lookup in `ConcurrentMap<Method, MethodProfile>`:
- `MethodProfile` caches `@Advisable` eligibility, the `@Async` annotation instance, pre-scanned `methodHints.get(method)`, and the matched `BeanMethodInterceptor` list bound to the current `ActivityContext.getBeanMethodInterceptors()` snapshot (`sourceInterceptors`).
- This eliminates repeated per-call reflection (`isAnnotationPresent` / `getAnnotation`) and separate map lookups. Even if a new `BeanMethodInterceptor` is later registered on the context, existing annotation and hint metadata is reused while only interceptor matching is refreshed.
- Unannotated regular methods (getters, setters, `toString()`, etc.) with no matching interceptors bypass advice chains and immediately invoke `superInvoker.invoke()`.

### 2) Programmatic `BeanMethodInterceptor` Chain (`InterceptorChain`)
- Registered [`BeanMethodInterceptor`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/BeanMethodInterceptor.java) implementations where `supports(targetClass, method)` returns `true` are cached in `MethodProfile` and invoked in ascending `getOrder()` sequence via `MethodInvocation` (`InterceptorChain`).
- `InterceptorChain` directly invokes `proxy.invokeCore(...)` at the end of the chain without allocating an extra terminal lambda object per call.
- Because `BeanMethodInterceptor` chains do not require an active `Activity`, declarative `@Transactional` (`TransactionScope`) in `aspectran-with-mybatis` and `aspectran-with-jpa` works even in standalone background threads or tests.

### 3) Synchronous & Asynchronous Dispatching (`invokeCore`)
- When `@Async` is present: Routes to the asynchronous pipeline (`invokeAsync`), submitting execution to [`AsyncTaskExecutor`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/async/AsyncTaskExecutor.java).
- When directly `@Advisable` (synchronous): Routes to `invokeSync` on the caller thread's active `Activity` (throwing `NoActivityStateException` if no `Activity` exists and a matching `AdviceRuleRegistry` is found).

### 4) Class-Cached Hint Scanner ([`ProxyHintScanner`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/proxy/ProxyHintScanner.java))
- Scans `@Hint` and `@Hints` annotations across the bean class and its implemented interfaces to build an unmodifiable [`HintParameters`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/HintParameters.java) map, cached **per class** in a `ConcurrentReferenceCache` (cleared alongside `BeanRuleAnalyzer` on context build) so prototype or repeated proxies never re-scan reflection metadata.
- Pushes hints onto the active activity stack (`activity.pushHint(hints)`) before execution and pops them in `finally` (`popHint(pushedCount)`). When hints were already pushed before the `BeanMethodInterceptor` chain, `invokeSync` skips duplicate pushing while still preserving `pushHint(null)` boundary barriers on un-hinted sync calls so parent `propagated = false` hints remain isolated.

## 3. Lightweight Advice Execution Engine: `ProxyActivity`

[`ProxyActivity`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ProxyActivity.java) is a specialized execution engine stripped of heavy web routing and response rendering overhead, focused strictly on **AOP advice dispatching and asynchronous context isolation**.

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

### 1) Two Instantiation Modes: Independent vs. Wrapping
`ProxyActivity` dynamically adapts to its calling environment via two constructors:
- **Independent Mode (`new ProxyActivity(context)`)**:
  - Instantiated when no active `Activity` exists on the current thread (e.g., standalone worker threads or background tasks).
  - Initializes its own isolated [`ActivityData`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ActivityData.java) frame, executing advice in complete isolation.
- **Wrapping Mode (`new ProxyActivity(actualActivity)`)**:
  - Instantiated when an active `Activity` (e.g., `ServletWebActivity`) already exists on the caller thread.
  - Wraps the active activity ([`activity`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/ProxyActivity.java)) and **selectively delegates thread-safe context metadata and adapters**, including `ActivityData`, `SessionAdapter` (allowing access to `SESSION`-scoped beans), `LocaleResolver`, context paths, and settings (`getSetting`). When `DefaultActivityContext.getCurrentActivity()` sees a wrapping `ProxyActivity` (`hasActualActivity()`), it unwraps and returns `getActualActivity()`.
  - Conversely, **`RequestAdapter` (`RequestScope`) is intentionally not shared and `getRequestAdapter()` always returns `null`**. Because request-scoped beans and native servlet requests may be destroyed or recycled when the originating request finishes, attempting to retrieve a `REQUEST`-scoped bean inside `@Async` raises `UnsupportedBeanScopeException`.

### 2) Explicit Role Boundaries
Because `ProxyActivity` does not perform HTTP routing or template rendering, calls to irrelevant methods (`getTranslet()`, `getDeclaredResponse()`) immediately throw `UnsupportedOperationException`, strictly enforcing architectural boundaries.

## 4. Asynchronous (`@Async`) Execution & Worker Thread Context Propagation

During `@Async` invocations, `AbstractBeanProxy` and `ProxyActivity` coordinate asynchronous context propagation and resource teardown across worker thread pools.

```mermaid
sequenceDiagram
    participant MainThread as Main Thread (TCCL)
    participant Proxy as AbstractBeanProxy
    participant Executor as AsyncTaskExecutor
    participant Worker as Worker Thread
    participant PA as ProxyActivity

    MainThread->>Proxy: @Async method invoked
    Proxy->>Executor: submit(task)
    alt Return Type is Future
        Proxy-->>MainThread: Return Future instance immediately
    else Return Type is void
        Proxy-->>MainThread: Return null immediately
    end

    Executor->>Worker: Execute background task
    Note over Worker: 1. Isolate ClassLoader via ThreadContextHelper
    Worker->>PA: Create new ProxyActivity(context)
    Worker->>PA: Execute perform(task)
    Note over PA: 2. Register into ThreadLocal via saveCurrentActivity()
    PA->>PA: Before Advice -> Target Method -> After Advice
    Note over PA: 3. Clean up ThreadLocal in finally: removeCurrentActivity()
    Worker-->>Executor: Task completed
```

1. **Return Type Validation**:
   Methods marked with `@Async` must return `void` or implement `java.util.concurrent.Future`. Any other return type results in an immediate [`AsyncExecutionException`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/bean/async/AsyncExecutionException.java).
2. **Context Creation in Worker Threads**:
   If no `Activity` exists on the caller thread, an independent-mode `ProxyActivity(context)` is created; if a parent `Activity` exists on the caller thread, a wrapping-mode `ProxyActivity(activity)` executes safely on the worker thread.
3. **Context Reuse on Chained Calls**:
   If the asynchronous method internally invokes other `@Advisable` methods on the same or other beans, the proxy detects the existing `ProxyActivity` in the worker thread's `ThreadLocal` and reuses it without allocating redundant context objects.
4. **Guaranteed ThreadLocal Teardown**:
   When the asynchronous execution completes, the `finally` block of `perform()` invokes `removeCurrentActivity()`, cleanly detaching the activity and preventing thread-pool memory leaks.

## 5. Four-Stage AOP Joinpoint Processing Lifecycle

When an advisable method executes, `AbstractBeanProxy` drives the following deterministic four-stage lifecycle:

```mermaid
graph TD
    Start[Method Invocation] --> Before[1. BEFORE Advice<br/>* Start transaction<br/>* Authorization checks]
    Before --> Exec["2. Target Business Method Execution<br/>superInvoker.invoke()"]
    Exec --> Success{Exception Occurred?}

    Success -->|Normal Execution| After[3. AFTER Advice<br/>* Commit transaction<br/>* Audit log generation]
    Success -->|Exception Thrown| Thrown[3. THROWN Advice<br/>* Rollback transaction<br/>* Exception logging & recovery]

    After --> Finally[4. FINALLY Advice<br/>* Pop hint stack<br/>* Resource cleanup]
    Thrown --> Finally
    Finally --> End[Return result or rethrow exception]
```

1. **Before Advice**: Runs prior to business logic, performing authorization checks, input validation, or distributed lock acquisition. Throws [`AdviceConstraintViolationException`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/activity/aspect/AdviceConstraintViolationException.java) to abort execution if constraints are violated.
2. **Target Method Invocation**: Invokes original business logic through `superInvoker.invoke()`.
3. **After Advice**: Executes immediately following successful method execution to post-process results or emit events.
4. **Thrown Advice**: Invoked if an exception occurs during business execution, triggering transaction rollbacks or wrapping root causes into domain exceptions.
5. **Finally Advice**: Runs unconditionally after normal completion or exception handling, guaranteeing invocation of `activity.popHint()` and resource teardown.

> 🔍 **Related Detailed Mechanisms**
> - For the overarching advice execution engine, see [Aspectran Activity Architecture](/en/docs/mechanisms/aspectran-activities/).
> - For the IoC container model that registers and wires proxy beans, see [ActivityContext: The Heart of the Aspectran Container](/en/docs/mechanisms/activity-context/).
> - For how aspects and joinpoints are declared, see [Aspectran Rule Architecture](/en/docs/mechanisms/aspectran-rule-architecture/).

## 6. Next Steps: Exploring Detailed Mechanisms

To examine the memory management models governing the lifecycle scopes (Singleton, Prototype, Request, Session) of proxied beans, refer to the [Aspectran Bean Scopes Architecture](/en/docs/mechanisms/aspectran-bean-scopes/) guide.

To inspect how all mechanisms and packages interconnect across the entire framework, refer to the **[Aspectran Detailed Mechanisms Index](/en/docs/mechanisms/)**.
