---
title: Aspectran Hint Mechanism Guide
subheadline: Core Guides
---

The **Hint Mechanism** in Aspectran is a flexible and powerful tool used to convey execution "intents" or supplementary metadata from business logic (Service, DAO, etc.) to the framework or other underlying modules.

This guide explains the concept of hints, from basic usage to advanced features like propagation and isolation, in a way that is easy for beginners to understand.

## 1. What is a Hint?

While implementing business methods, you often need to provide instructions about the execution environment that are separate from the core logic itself.

*   "Apply a cache to this data retrieval method for 60 seconds."
*   "Log this method's execution in detail because it is security-sensitive."
*   "Display this response using a popup window layout instead of a full page."

Typically, such information would be scattered across complex configuration files. In Aspectran, you can simply attach a "sticky note" directly onto your method using the **`@Hint` annotation**.

## 2. Why Use Hints?

1.  **Loose Coupling**: Your service code doesn't need to know the specific configuration classes of underlying modules (e.g., MyBatis, JPA, Redis). You just leave a "hint," and the corresponding module acts accordingly.
2.  **Flexible Control**: You can change execution behavior dynamically by modifying annotation values without having to refactor and recompile your Java code.
3.  **Clear Intent**: Hints serve as documentation, allowing fellow developers to instantly understand the intended execution environment and purpose of a method.

## 3. Basic Usage

### 3.1 Providing a Hint (Provider)

Hints are declared using the `@Hint` annotation on methods or interfaces of proxied beans (such as Services or DAOs). Metadata content uses Aspectran's concise data format, **APON**.

> 💡 **How It Works (`ProxyHintScanner` & `AbstractBeanProxy`)**\
> Beans carrying `@Hint` are marked for proxying by `BeanRuleAnalyzer`, and per-class scan results are cached by `ProxyHintScanner`. On method entry, `AbstractBeanProxy` pushes a hint frame onto the active `Activity`'s hint stack and automatically pops it in a `finally` block (`popHint()`) when the method exits. Therefore, hints are active **while the annotated method remains on the call stack** (visible to downstream calls, `@Advisable` advice of the method, and `BeanMethodInterceptor` chains), not during an outer Translet `@Before` aspect running before the method is called.

```java
@Component
public class ProductService {

    // Leaves a hint of type "cache".
    // The content specifies the name as 'product_list' and expiration as 60 seconds.
    @Advisable
    @Hint(type = "cache", value = "name: product_list, expire: 60")
    public List<Product> getProducts() {
        return productDao.getProducts();
    }
}
```

### 3.2 Consuming a Hint (Consumer)

Hints can be retrieved inside the method's own advice (`@Before`, etc.) or inside downstream beans and extension modules called within its execution scope via `peekHint()` on `Translet` or `Activity`.

```java
@Component
@Aspect(id = "cacheApplyAspect")
@Joinpoint(
    pointcut = {
        "+: @class:com.example.service.*Service^get*"
    }
)
public class CacheAspect {

    @Before
    public void applyCache(Translet translet) {
        // Inspect the "cache" hint pushed by AbstractBeanProxy upon method entry.
        HintParameters hint = translet.peekHint("cache");

        if (hint != null) {
            String cacheName = hint.getString("name"); // "product_list"
            int expire = hint.getInt("expire");        // 60

            // Apply caching logic based on the retrieved hint.
            System.out.println("Applying cache: " + cacheName + ", expire: " + expire + "s");
        }
    }
}
```

## 4. Using Multiple Hints

You can provide multiple types of hints on a single method. `@Hint` is annotated with `@Repeatable(Hints.class)`, allowing multiple declarations on the same target.

```java
@Component
public class UserService {

    @Hint(type = "logging", value = "level: verbose, target: 'file'")
    @Hint(type = "transactional", value = "readOnly: true, timeout: 10")
    public UserProfile getUserProfile(String userId) {
        return userDao.getUserById(userId);
    }
}
```

## 5. Propagation and Isolation (Advanced)

When a method calls another method (nested calls), you can decide how the hints from the parent method are passed down.

### 5.1 Propagation
By default (`propagated = true`), hints from a parent method remain active and visible during child method calls. This is called **Propagation**.

### 5.2 Isolation
If you want to prevent a parent method's hint from affecting inner calls, use the `propagated = false` option.

```java
@Component
public class OrderService {

    // This hint is 'isolated' and will not be passed to child methods.
    @Hint(type = "security", value = "encrypt: true", propagated = false)
    public void processOrder() {
        // When another proxied bean method is called here, a new frame barrier (null marker)
        // hides the 'security' hint from the nested call.
        internalHelperService.doSomething();
    }
}
```

> 💡 **Frame Barrier Mechanism**\
> Whenever `AbstractBeanProxy` invokes a synchronous proxied method, it pushes a logical call-frame boundary via `activity.pushHint(null)` even when the inner method has no `@Hint` of its own. `peekHint(type)` returns all matching hints in the current frame, but only returns `propagated = true` hints when scanning across parent frames.

## 6. Practical Examples: Datasource Routing and Audit Hints

In Aspectran, the most common real-world uses of `@Hint` are **MyBatis/JPA read-only guards and dynamic routing**, as well as **conveying call-scoped execution intent to downstream services or advice**.

### 6.1. `@Hint(type = "transactional", ...)` in MyBatis and JPA
Declaring `@Hint(type = "transactional", ...)` on a service or DAO method lets `AbstractSqlSessionProvider` / `AbstractEntityManagerProvider` enforce read-only write protection or select routing targets at runtime.

```java
@Component
public class TenantMemberService {

    @Autowired
    private MemberDao memberDao;

    // 1. Adds read-only guard and replica routing hint within the current Activity transaction without opening a new scope
    @Hint(type = "transactional", value = "readOnly: true")
    public List<Member> getMembers() {
        return memberDao.selectMemberList();
    }

    // 2. Targets 'tenantB' datasource when using MultiDataSourceSqlSessionAgent or MultiDataSourceEntityQuery
    @Hint(type = "transactional", value = "target: tenantB")
    public void saveToTenantB(Member member) {
        memberDao.insertMember(member);
    }
}
```

> 📌 **`@Hint(type = "transactional", ...)` vs. `@Transactional`**
> - `@Transactional`** (`com.aspectran.mybatis.tx.Transactional`, `com.aspectran.jpa.tx.Transactional`): Standard choice when opening a lightweight `TransactionScope` boundary (commit/rollback, `REQUIRES_NEW`, `rollbackFor`, etc.) at the service or method level.
> - `@Hint(type = "transactional", ...)`**: Used when you want to guide an existing `Activity` AOP or outer transaction (`readOnly` write guard, `target`/`tenant` routing keys, `propagated = false` isolation, or custom aspect integration) without creating a new transaction scope.

### 6.2. Conveying Execution Intent to a Downstream Audit Helper
A common audit helper deeper in the call stack can inspect hints pushed by an outer business method using `ActivityContext.getAvailableActivity().peekHint(...)`:

```java
// 1. Business service declares sensitivity and audit category hints
@Component
public class AccountService {

    @Autowired
    private AuditHelper auditHelper;

    @Hint(type = "audit", value = "category: SECURITY, maskSensitive: true")
    public void changePassword(String userId, String newPassword) {
        // Password update logic...
        auditHelper.record("PASSWORD_CHANGED");
    }
}

// 2. Shared audit helper reads the "audit" hint from the active call stack
@Component
public class AuditHelper extends InstantActivitySupport {

    public void record(String action) {
        HintParameters auditHint = getAvailableActivity().peekHint("audit");
        if (auditHint != null) {
            String category = auditHint.getString("category", "GENERAL");
            boolean mask = auditHint.getBoolean("maskSensitive", false);
            // Record audit log according to category and masking preference...
        }
    }
}
```

## 7. Summary

*   **Hint**: A "sticky note" that attaches supplementary metadata along a proxied bean method's call stack.
*   **Type**: Categorizes the hint (e.g., `transactional`, `routing`, `cache`, `audit`).
*   **Value**: Detailed metadata content formatted in **APON** (supports `@Repeatable(Hints.class)`).
*   **Propagated**: Controls whether the hint passes down to nested frames (`true`) or stays isolated (`false`).
*   **Frame Isolation & Caching**: `ProxyHintScanner` caches hint metadata per class while `AbstractActivity`'s `null` frame barriers guarantee reliable call-frame isolation with minimal overhead.

By leveraging the Aspectran Hint Mechanism, you can create a more flexible communication channel between the framework and your business logic, resulting in highly maintainable and clean code.
