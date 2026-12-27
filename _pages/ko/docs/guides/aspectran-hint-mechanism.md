---
title: Aspectran Hint 메커니즘 가이드
subheadline: 핵심 가이드
---

Aspectran의 **힌트(Hint) 메커니즘**은 비즈니스 로직을 구현할 때, 해당 메서드의 실행 환경이나 처리에 필요한 부가적인 정보를 프레임워크나 다른 모듈에 전달하는 아주 유연하고 강력한 도구입니다.

이 가이드에서는 힌트의 개념부터 실무 예제까지 초보자도 이해하기 쉽게 상세히 설명합니다.

## 1. 힌트(Hint)란 무엇인가요?

비즈니스 메서드(Service, DAO 등)를 작성하다 보면, 로직 자체와는 별개로 **"이 메서드는 특별하게 처리해 줘"**라는 의도를 전달해야 할 때가 있습니다.

*   "이 데이터 조회 메서드는 성능을 위해 60초 동안 캐시를 적용해 줘."
*   "이 메서드는 보안이 중요하니 로그를 상세히 남겨 줘."
*   "이 응답은 일반 페이지가 아니라 팝업창 레이아웃으로 보여줘."

보통 이런 정보들은 별도의 설정 파일에 복잡하게 적어야 하지만, Aspectran에서는 메서드 바로 위에 **`@Hint` 어노테이션**이라는 "포스트잇(메모)"을 붙여서 아주 간단하게 처리할 수 있습니다.

## 2. 왜 힌트를 사용해야 하나요?

1.  **코드가 깔끔해집니다 (Loose Coupling)**: 서비스 코드가 특정 모듈(MyBatis, JPA, Redis 등)의 구체적인 설정 클래스를 직접 참조할 필요가 없습니다. 단지 "힌트"만 남기면, 해당 모듈이 그 힌트를 보고 알아서 동작합니다.
2.  **유연한 제어**: 자바 코드를 수정하여 다시 컴파일할 필요 없이, 어노테이션의 설정값만 바꿔서 실행 방식을 동적으로 변경할 수 있습니다.
3.  **의도의 명확화**: 메서드 위에 붙은 힌트를 통해 이 메서드가 어떤 의도로 설계되었고, 어떤 환경에서 실행되어야 하는지 동료 개발자가 한눈에 파악할 수 있습니다.

## 3. 기본 사용법

### 3.1 힌트 남기기 (Provider)

힌트는 `@Hint` 어노테이션을 사용하여 프록시 빈(Service, DAO 등)의 메서드나 인터페이스에 선언합니다. 정보의 상세 내용은 Aspectran의 간결한 데이터 포맷인 **APON** 형식을 사용합니다.

> 💡 **동작 원리 (`ProxyHintScanner` & `AbstractBeanProxy`)**\
> `@Hint`가 선언된 빈은 `BeanRuleAnalyzer`에 의해 프록시 대상으로 선정되며, 클래스별 스캔 결과는 `ProxyHintScanner`에 캐싱됩니다. 메서드 호출 시 `AbstractBeanProxy`가 활성 `Activity`의 힌트 스택에 힌트 프레임을 push하고, 메서드가 종료될 때 `finally` 블록에서 자동으로 `popHint()`하여 스택 균형을 보장합니다. (따라서 힌트는 **해당 메서드가 호출 스택에 머무는 동안** 하위 호출·동일 메서드의 `@Advisable` 어드바이스·`BeanMethodInterceptor`에서 유효하며, 메서드가 호출되기 전의 바깥 Translet `@Before` 단계에서는 아직 push되지 않은 상태입니다.)

```java
@Component
public class ProductService {

    // "cache"라는 카테고리의 힌트를 남깁니다.
    // 내용은 name이 'product_list'이고, 만료시간(expire)은 60초입니다.
    @Advisable
    @Hint(type = "cache", value = "name: product_list, expire: 60")
    public List<Product> getProducts() {
        return productDao.getProducts();
    }
}
```

### 3.2 힌트 읽기 (Consumer)

남겨진 힌트는 해당 메서드의 어드바이스(`@Before` 등)나 그 내부에서 호출되는 하위 빈·확장 모듈에서 `Translet` 또는 `Activity` 객체의 `peekHint()` 메서드를 통해 꺼내볼 수 있습니다.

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
        // 메서드 진입 시 AbstractBeanProxy가 push한 "cache" 힌트를 조회합니다.
        HintParameters hint = translet.peekHint("cache");

        if (hint != null) {
            String cacheName = hint.getString("name"); // "product_list"
            int expire = hint.getInt("expire");        // 60

            // 읽어온 힌트 정보를 바탕으로 캐시 로직을 적용합니다.
            System.out.println("캐시 적용: " + cacheName + ", 만료시간: " + expire + "초");
        }
    }
}
```

## 4. 여러 개의 힌트 사용하기

하나의 메서드에 여러 종류의 힌트를 동시에 남길 수도 있습니다. `@Hint`는 `@Repeatable(Hints.class)`로 선언되어 있어 동일한 어노테이션을 여러 번 쓰는 것을 허용합니다.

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

## 5. 힌트의 전파와 격리 (Advanced)

메서드가 다른 메서드를 호출할 때(Nested Calls), 상위 메서드에서 남긴 힌트가 하위 메서드에 어떻게 전달될지를 결정할 수 있습니다.

### 5.1 전파 (Propagation)
기본적으로(`propagated = true`) 상위 메서드에서 남긴 힌트는 하위 메서드 호출 시에도 계속 유지됩니다. 이를 **전파(Propagation)**라고 합니다.

### 5.2 격리 (Isolation)
만약 상위 메서드의 특별한 설정이 하위 메서드까지 영향을 주는 것을 막고 싶다면 `propagated = false` 옵션을 사용합니다.

```java
@Component
public class OrderService {

    // 이 힌트는 하위 메서드로 전달되지 않도록 '격리'시킵니다.
    @Hint(type = "security", value = "encrypt: true", propagated = false)
    public void processOrder() {
        // 내부에서 다른 프록시 빈 메서드를 호출하면 새 프레임 장벽(null 마커)이 쌓여 security 힌트는 가려집니다.
        internalHelperService.doSomething();
    }
}
```

> 💡 **프레임 장벽 원리**\
> `AbstractBeanProxy`는 동기 프록시 메서드 진입 시 `hints`가 없더라도 `activity.pushHint(null)`로 논리적 호출 프레임 경계를 세웁니다. `peekHint(type)`은 현재 프레임의 힌트는 모두 반환하지만, 부모 프레임으로 거슬러 올라갈 때는 `propagated = true`인 힌트만 반환합니다.

## 6. 실무 적용 예제: 다중 데이터소스 라우팅 및 감사 힌트

Aspectran 내장 모듈 중 가장 대표적인 `@Hint` 활용처는 **MyBatis / JPA의 읽기 전용 가드와 동적 라우팅**, 그리고 **하위 서비스/어드바이스로의 컨텍스트 힌트 전달**입니다.

### 6.1. MyBatis / JPA에서의 `@Hint(type = "transactional", ...)`
서비스나 DAO 메서드에 `@Hint(type = "transactional", ...)`를 선언하면, `AbstractSqlSessionProvider` / `AbstractEntityManagerProvider`가 실행 시점에 힌트를 읽어 쓰기 차단이나 라우팅 대상을 결정합니다.

```java
@Component
public class TenantMemberService {

    @Autowired
    private MemberDao memberDao;

    // 1. 트랜잭션 경계를 새로 열지 않고, 기존 Activity 트랜잭션 내에서 쓰기 차단 및 Replica 라우팅 힌트만 부여
    @Hint(type = "transactional", value = "readOnly: true")
    public List<Member> getMembers() {
        return memberDao.selectMemberList();
    }

    // 2. MultiDataSourceSqlSessionAgent / MultiDataSourceEntityQuery 사용 시 대상 데이터소스 지정
    @Hint(type = "transactional", value = "target: tenantB")
    public void saveToTenantB(Member member) {
        memberDao.insertMember(member);
    }
}
```

> 📌 **`@Hint(type = "transactional", ...)` vs `@Transactional` 구분**
> - `@Transactional`** (`com.aspectran.mybatis.tx.Transactional`, `com.aspectran.jpa.tx.Transactional`): 메서드 단위로 경량 `TransactionScope` 경계(커밋/롤백, `REQUIRES_NEW`, `rollbackFor` 등)를 직접 열 때 사용하는 표준 방식입니다.
> - `@Hint(type = "transactional", ...)`**: 새로운 트랜잭션 경계를 열지 않고 기존 Activity AOP 또는 외부 트랜잭션의 동작(`readOnly` 가드, `target`/`tenant` 라우팅 키, `propagated = false` 격리, 커스텀 Aspect 연동)만 힌트로 조절할 때 사용합니다.

### 6.2. 비즈니스 계층에서 감사(Audit) 서비스로 실행 의도 전달
상위 비즈니스 메서드가 남긴 힌트를 하위 공통 감사 컴포넌트가 `ActivityContext.getAvailableActivity().peekHint(...)`로 읽어 유연하게 처리할 수도 있습니다.

```java
// 1. 비즈니스 서비스: 민감 작업 여부와 감사 카테고리를 힌트로 선언
@Component
public class AccountService {

    @Autowired
    private AuditHelper auditHelper;

    @Hint(type = "audit", value = "category: SECURITY, maskSensitive: true")
    public void changePassword(String userId, String newPassword) {
        // 비밀번호 변경 처리...
        auditHelper.record("PASSWORD_CHANGED");
    }
}

// 2. 공통 감사 헬퍼: 호출 스택 상위의 "audit" 힌트를 읽어 동작 조정
@Component
public class AuditHelper extends InstantActivitySupport {

    public void record(String action) {
        HintParameters auditHint = getAvailableActivity().peekHint("audit");
        if (auditHint != null) {
            String category = auditHint.getString("category", "GENERAL");
            boolean mask = auditHint.getBoolean("maskSensitive", false);
            // 카테고리와 마스킹 여부에 따라 감사 로그 기록...
        }
    }
}
```

## 7. 요약

*   **힌트(Hint)**: 프록시 빈 메서드 실행 중 호출 스택에 필요한 부가 정보를 전달하는 "메모"입니다.
*   **유형(Type)**: 메모의 종류를 구분합니다. (예: `transactional`, `routing`, `cache`, `audit`)
*   **값(Value)**: 메모의 상세 내용이며 **APON** 포맷을 사용합니다. (`@Repeatable(Hints.class)` 지원)
*   **전파 제어(Propagated)**: 부모 프레임의 힌트가 자식 프레임까지 전달될지(`true`) 말지(`false`) 결정합니다.
*   **프레임 격리와 캐싱**: `ProxyHintScanner`의 클래스 단위 캐싱과 `AbstractActivity`의 `null` 프레임 장벽을 통해, 오버헤드를 최소화하면서도 메서드 호출 단위로 힌트를 안전하게 격리·관리합니다.

Aspectran의 힌트 메커니즘을 사용하면 프레임워크와 비즈니스 로직 사이의 의사소통이 훨씬 유연해지며, 결과적으로 훨씬 유지보수하기 좋은 코드를 작성할 수 있습니다.
