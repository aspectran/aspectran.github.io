---
title: Aspectran Profiles
subheadline: 핵심 가이드
---

Aspectran의 Profiles 기능은 애플리케이션의 설정 중 일부를 특정 환경에서만 활성화하거나 비활성화할 수 있도록 지원하는 강력한 도구입니다. 개발 환경(dev), 테스트 환경(test), 운영 환경(prod) 등 실행 환경에 따라 데이터베이스 연결 정보나 빈(bean) 구성을 다르게 가져가야 할 때 유용하게 사용할 수 있습니다.

이 문서는 프로필을 활성화하는 방법부터 우선순위 규칙, 표현식 문법, XML과 어노테이션을 이용한 조건부 설정, Java 코드에서의 활용, 그리고 실전 예제까지 상세히 설명합니다.

## 1. 프로필 활성화 (Activating Profiles)

애플리케이션을 실행할 때 어떤 프로필을 활성화할지는 JVM 시스템 프로퍼티(System Properties) 또는 `aspectran-config.apon`의 `context.profiles` 설정을 통해 지정할 수 있습니다. Aspectran은 다음과 같은 세 가지 역할의 프로필을 제공합니다.

### 1.1. 주요 프로퍼티 및 설정 항목

*   **`aspectran.profiles.active`** (`context.profiles.active`): 현재 활성화할 프로필의 이름을 지정합니다. 여러 개의 프로필을 동시에 활성화하려면 쉼표(`,`)로 구분하여 나열합니다.
*   **`aspectran.profiles.default`** (`context.profiles.default`): `active` 프로필이 지정되지 않았을 때 기본으로 활성화될 프로필을 지정합니다.
*   **`aspectran.profiles.base.{contextName}`** / **`aspectran.profiles.base`** (`context.profiles.base`): `active`나 `default` 지정 여부와 관계없이 **항상 활성화되어야 하는 베이스 프로필**을 지정합니다.
    *   `aspectran-config.apon`에서 `context.name`이 지정된 경우(예: `root`, `appmon`), JVM 시스템 프로퍼티는 반드시 **`aspectran.profiles.base.{contextName}`** 형식(예: `aspectran.profiles.base.root`)을 사용해야 합니다. `aspectran.profiles.base`는 `contextName`이 지정되지 않은(`null`) 경우에만 조회됩니다.

**`aspectran-config.apon` 설정 예시:**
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

### 1.2. 실행 예시 및 적용 우선순위

**단일 프로필 활성화:**
`dev` 프로필을 활성화하여 실행합니다.
```bash
java -Daspectran.profiles.active=dev -jar my-application.jar
```

**복수 프로필 활성화:**
`prod`와 `metrics` 프로필을 동시에 활성화하여 실행합니다.
```bash
java -Daspectran.profiles.active=prod,metrics -jar my-application.jar
```

**컨텍스트별 베이스 프로필 지정:**
`root` 컨텍스트에 `standalone` 베이스 프로필을 항상 활성화하고, 실행 프로필은 `prod`로 지정합니다.
```bash
java -Daspectran.profiles.base.root=standalone -Daspectran.profiles.active=prod -jar my-application.jar
```

**설정 우선순위 및 평가 규칙:**
1. **`base` 프로필은 항상 활성 상태**입니다. `active`나 `default`가 무엇이든 `base`에 포함된 프로필은 항상 활성화됩니다.
2. **`default` 프로필은 `active` 프로필이 비어 있을 때만 사용**됩니다. `active` 프로필이 하나라도 지정되면 `default` 프로필은 비활성화됩니다.
3. **`base` 설정의 시스템 프로퍼티 우선**: `aspectran.profiles.base.{contextName}`(또는 `contextName == null`일 때 `aspectran.profiles.base`) 시스템 프로퍼티가 존재하면 `aspectran-config.apon`의 `context.profiles.base` 설정은 무시됩니다.
4. **`active` / `default` 설정의 APON 우선 주의**: `aspectran-config.apon`의 `context.profiles`에 이미 `active` 또는 `default`가 명시되어 있으면 `EnvironmentProfiles` 초기화 시 해당 목록이 채워지므로, JVM 시스템 프로퍼티(`-Daspectran.profiles.active`, `-Daspectran.profiles.default`)는 추가로 조회되지 않습니다. 따라서 커맨드라인에서 `-Daspectran.profiles.active=prod` 옵션으로 실행 환경을 전환하려면 `aspectran-config.apon`에는 `active`를 비워 두고 `default: [ dev ]`만 지정해야 합니다.

### 1.3. 멀티 컨텍스트 환경에서의 프로필 상속과 베이스 프로필

부모(`root`) 콘텍스트와 자식 콘텍스트가 공존하는 멀티 콘텍스트 환경에서 작업할 때, 콘텍스트 간의 리소스 경계와 프로필 상속 메커니즘을 이해하는 것이 중요합니다.

#### 1.3.1. 항목별 폴백(Field-level Fallback) 기반의 프로필 상속
각 콘텍스트의 `context` 설정(`rules`, `scan`, `resources` 등)은 컴포넌트 충돌 방지와 독립적 리소스 격리를 위해 서로 병합되지 않습니다. 그러나 `profiles` 설정은 애플리케이션의 런타임 환경(dev, prod 등) 일관성을 유지할 수 있도록 **항목별 폴백(Field-level Fallback)** 방식으로 상위 콘텍스트의 설정을 자동 상속합니다.

*   **항목별 폴백 원칙**:
    *   **전체 생략 시 완전 상속**: 자식 콘텍스트의 설정 파일(APON)에 `profiles` 섹션이 아예 정의되지 않은 경우, 부모 콘텍스트의 프로필 설정(`base`, `default`, `active`)을 그대로 물려받아 사용합니다.
    *   **부분 정의 시 개별 오버라이드 및 폴백**: 자식 콘텍스트가 특정 항목(예: `base`)만 정의한 경우, 정의된 항목은 자식의 설정이 우선(Override)되고, 정의되지 않은 항목(예: `default`)은 부모 콘텍스트의 설정을 그대로 상속받습니다.
    *   **단순 병합(Merge) 배제**: 프로필 목록을 맹목적으로 합치는 것이 아니라 항목 단위로 누락 여부를 판단하여 대체하므로, 부모의 원치 않는 프로필이 뒤섞이는 부작용 없이 전역 실행 환경을 일관되게 공유할 수 있습니다.

> 💡 **참고: 동작 예시**
> *   **자식 콘텍스트에 프로필 설정이 전혀 없는 경우**: 부모 콘텍스트의 `default: [ dev ]` 설정이 그대로 자식 콘텍스트에 적용되어 `acceptsProfiles("dev")`가 `true`가 됩니다.
> *   **자식 콘텍스트에 `base`만 정의된 경우**: 자식의 `base: [ console.ui ]` 프로필이 활성화됨과 동시에, 정의하지 않은 `default(dev)`는 부모 콘텍스트로부터 상속받아 함께 유효하게 동작합니다.
> *   **자식 콘텍스트에 `default: [ prod ]`가 명시된 경우**: 자식 콘텍스트의 `default` 설정이 우선하여 부모의 `dev`를 대체합니다.

#### 1.3.2. 컨텍스트별 베이스 프로필 지정
멀티 콘텍스트 환경에서 특정 자식 콘텍스트에만 종속되는 베이스 프로필이 필요한 경우, 자식 콘텍스트의 APON 파일 내 `profiles.base`에 직접 기재하거나 JVM 시스템 프로퍼티를 통해 외부에서 동적으로 주입할 수 있습니다.

*   **구문**: `-Daspectran.profiles.base.{contextName}={profileName}`
*   **예시**: `-Daspectran.profiles.base.appmon=gateway` (`appmon` 콘텍스트의 베이스 프로필로 `gateway`를 활성화)
*   **설정 파일 내 선언 예시** (`aspectran-config.apon`의 `system.properties`):
    ```apon
    system: {
        properties: {
            aspectran.profiles.base.appmon: "h2,appmon.standalone"
            aspectran.profiles.base.console: "mariadb,demo,console.ui"
            aspectran.profiles.base.jpetstore: "oracle"
        }
    }
    ```

`system.properties`에 선언된 프로퍼티는 JVM에 동일 이름의 시스템 프로퍼티가 아직 설정되지 않은 경우(`System.getProperty(name) == null`)에만 적용됩니다. 따라서 커맨드라인에서 `-Daspectran.profiles.base.appmon=...` 옵션을 직접 전달하면 `system.properties` 설정보다 우선 적용됩니다.

> ⚠️ **경고: 시스템 속성에 의한 덮어쓰기 동작**\
> 만약 자식 콘텍스트의 APON(`context.profiles.base`) 등에 베이스 프로필이 미리 정의되어 있거나 상위로부터 상속받았더라도, 시스템 속성(`-Daspectran.profiles.base.{contextName}`)을 통해 프로필이 주입되면 기존 베이스 프로필 정보는 추가(Union)되는 것이 아니라 **완전히 무시되고 시스템 속성값으로 덮어쓰기(Override)** 됩니다.\
> 기존 설정과 시스템 속성에 의한 설정을 동시에 사용하려면 시스템 속성값 쪽에 활성화하고자 하는 모든 프로필명을 함께 기재해야 합니다. (예: `-Daspectran.profiles.base.appmon=appmon.standalone,mariadb`)

## 2. 프로필 표현식 문법 (Profile Expression Syntax)

단순히 프로필 이름을 적는 것 외에도, 논리 연산자를 사용하여 복잡한 활성화 조건을 만들 수 있습니다.

### 2.1. 논리 연산자

*   **`!` (NOT)**: 특정 프로필이 활성화되지 **않았을** 때를 의미합니다.
    - 예: `profile="!dev"` (dev가 아닐 때 활성화)
*   **`()` (AND)**: 괄호 안에 나열된 모든 프로필이 **모두** 활성화되어야 함을 의미합니다.
    - 예: `profile="(prod, metrics)"` (prod와 metrics가 모두 켜져 있어야 활성화)
*   **`[]` (OR)**: 나열된 프로필 중 **하나라도** 활성화되면 됨을 의미합니다.
    - 예: `profile="[dev, test]"` (dev 또는 test 중 하나만 켜져도 활성화)
*   **기본 연산 (OR)**: 별도의 기호 없이 쉼표로 나열하면 OR 연산으로 취급됩니다.
    - 예: `profile="dev, test"` (dev 또는 test 중 하나만 켜져도 활성화)

### 2.2. 문법 예시 요약

| 표현식 | 설명 |
| :--- | :--- |
| `dev` | `dev` 프로필이 활성화된 경우 |
| `!dev` | `dev` 프로필이 활성화되지 않은 경우 |
| `dev, test` | `dev` 또는 `test` 프로필이 활성화된 경우 (OR) |
| `(prod, metrics)` | `prod`와 `metrics` 프로필이 모두 활성화된 경우 (AND) |
| `!(prod, metrics)` | `prod`와 `metrics`가 동시에 활성화된 상태가 아닌 경우 |
| `![a, b]` | `a`도 활성화되지 않고 `b`도 활성화되지 않은 경우 (`!a` AND `!b`) |
| `([a, b], c)` | (`a` 또는 `b` 중 하나)와 `c`가 동시에 활성화된 경우 |
| `[(dev, test), prod]` | (`dev`와 `test`가 모두 활성화됨) **또는** `prod`가 활성화된 경우 |

### 2.3. 표현식 작성 시 주의사항

*   **복수 부정 표현 주의**: `!a, !b`는 쉼표가 기본 OR 연산이므로 `(!a) OR (!b)`로 평가됩니다(즉, `a`와 `b` 둘 중 하나만 꺼져 있어도 `true`). "`a`와 `b`가 모두 비활성화된 경우"를 의도한다면 `![a, b]` 또는 `(!a, !b)`를 사용해야 합니다.
*   **유효하지 않은 문법**: 개별 프로필 이름은 `!`로 시작할 수 없으며, 괄호(`()`, `[]`)의 짝이 맞지 않거나 쉼표(`,`) 구분자가 누락되거나 `!` 연산자를 단독/후위로 사용하면 `IllegalArgumentException`이 발생합니다.

## 3. XML에서의 조건부 설정

XML 설정 파일에서는 각 요소의 `profile` 속성을 사용하여 조건부 설정을 적용합니다. 하지만 모든 요소가 `profile` 속성을 직접 지원하는 것은 아니므로 주의가 필요합니다.

### 3.1. `profile` 속성 지원 요소와 래퍼(Wrapper) 요소

Aspectran의 XML 스키마(`aspectran-9.dtd`)에서 `profile` 속성을 직접 가질 수 있는 요소는 다음과 같습니다.

*   **래퍼(Wrapper) 요소**: `<arguments>`, `<properties>`, `<parameters>`, `<attributes>`
*   **규칙/메타 요소**: `<environment>`, `<append>`, `<description>`

**중요 주의사항:**
`<bean>`, `<property>`, `<parameter>`, `<attribute>`, `<argument>`와 같은 개별 요소들은 `profile` 속성을 **직접 지원하지 않습니다.** 따라서 여러 항목에 프로필을 적용하려면 이들을 감싸는 **래퍼(Wrapper) 요소**를 사용해야 합니다.

각 래퍼 요소의 용도는 다음과 같습니다.

*   **`<arguments>`**: 빈(Bean)이나 액션(Action)의 생성자·메서드 인자들의 묶음입니다. (`<bean>`, `<action>`, `<invoke>` 내부)
*   **`<properties>`**: 환경 설정, 빈, 또는 액션의 속성(Property)들의 묶음입니다. (`<environment>`, `<bean>`, `<action>`, `<invoke>` 내부)
*   **`<parameters>`**: 요청(Request) 파라미터들의 묶음입니다. (`<translet>`, `<request>`, `<include>`, `<redirect>` 내부)
*   **`<attributes>`**: 요청 속성(Attribute)들의 묶음입니다. (`<translet>`, `<request>`, `<include>`, `<forward>` 내부)

이 래퍼 요소들은 내부에 여러 개의 `<item>` 요소를 가질 수 있으며, 래퍼 요소에 지정된 프로필이 활성화될 때만 내부의 모든 항목이 유효해집니다.

### 3.2. `<environment>`와 래퍼 요소를 이용한 그룹화 및 병합

전역 환경 프로퍼티(`%{...}` 토큰으로 참조)를 특정 프로필에서만 활성화하려면 `<environment>` 요소에 `profile` 속성을 지정하거나, `<environment>` 내부에 `<properties profile="...">` 래퍼 요소를 작성합니다. (참고로 `<properties>`는 `<aspectran>` 루트 바로 아래에는 둘 수 없으며, `<environment>`, `<bean>`, `<action>`, `<invoke>` 내부에 위치해야 합니다.)

```xml
<aspectran>
    <!-- 'dev' 프로필에서만 활성화되는 환경 프로퍼티 그룹 -->
    <environment profile="dev">
        <properties>
            <item name="service.url">http://dev.api.example.com</item>
            <item name="debug.mode" valueType="boolean">true</item>
        </properties>
        <properties profile="local">
            <!-- 'dev'와 'local'이 모두 활성화되면 service.url을 덮어씁니다 -->
            <item name="service.url">http://localhost:8080/api</item>
        </properties>
    </environment>

    <!-- 'prod' 프로필에서만 활성화되는 환경 프로퍼티 그룹 -->
    <environment profile="prod">
        <properties>
            <item name="service.url">https://api.example.com</item>
            <item name="debug.mode" valueType="boolean">false</item>
        </properties>
    </environment>
</aspectran>
```

동일한 부모 요소(`<environment>`, `<bean>` 등) 안에 여러 개의 `<properties>`(또는 `<arguments>`, `<parameters>`, `<attributes>`) 블록이 존재할 때, Aspectran의 `RuleProfileEvaluator`는 현재 활성 프로필과 일치하는 블록들을 선언 순서대로 **병합(Merge)**합니다. 따라서 기본 `<properties>` 블록을 먼저 두고 뒤에 `<properties profile="prod">` 블록을 배치하면, 공통 속성은 유지하면서 특정 프로필에서만 일부 키를 오버라이드할 수 있습니다.

### 3.3. 프로필별 빈 등록 (`<append>`) 및 `<description>`

`<bean>` 요소는 `profile` 속성을 지원하지 않으므로, 환경에 따라 전혀 다른 빈을 등록해야 한다면 설정 파일을 분리한 후 `<append>` 요소를 사용합니다.

```xml
<aspectran>
    <!-- 'dev' 프로필일 때만 dev-beans.xml 파일의 설정을 포함시킴 -->
    <append resource="config/dev-beans.xml" profile="dev"/>

    <!-- 'prod' 프로필일 때만 prod-beans.xml 파일의 설정을 포함시킴 -->
    <append resource="config/prod-beans.xml" profile="prod"/>
</aspectran>
```

또한 `<description>` 요소에 `profile` 속성을 지정하면, 실행 환경에 따라 다른 컨텍스트 설명이나 셸 환영 메시지를 출력할 수 있습니다.

```xml
<aspectran>
    <description profile="dev" style="apon">
        |{{YELLOW}}[DEV MODE]{{reset}} 개발 환경으로 실행 중입니다.
    </description>
    <description profile="prod" style="apon">
        |{{GREEN}}[PROD MODE]{{reset}} 운영 환경으로 실행 중입니다.
    </description>
</aspectran>
```

## 4. 어노테이션을 이용한 조건부 설정

자바 코드에서 빈이나 트랜슬릿을 정의할 때는 `@Profile` 어노테이션 및 각 어노테이션의 `profile` 속성을 사용하여 매우 직관적으로 조건을 지정할 수 있습니다. `@Profile` 값에는 2장에서 설명한 모든 프로필 표현식(`"!dev"`, `"(prod, metrics)"` 등)을 그대로 사용할 수 있습니다.

### 4.1. 클래스 레벨 설정 (`@Profile`)

`@Component`와 `@Profile`을 함께 사용하여 클래스 전체를 특정 프로필에서만 등록되게 합니다. 해당 클래스에 `@Bean`, `@Aspect`, `@Schedule`, 요청 매핑 메서드(`@Request*`) 등이 포함되어 있더라도 조건이 맞지 않으면 클래스 전체가 빈 컨테이너와 규칙 레지스트리에서 제외됩니다.

```java
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.annotation.Profile;

@Component
@Profile("dev")
public class DevDataService implements DataService {
    // 이 클래스는 'dev' 프로필이 활성화되었을 때만 빈 컨테이너에 등록됩니다.
}
```

### 4.2. 메서드 레벨 설정 (`@Bean`, `@Request*`)

설정 클래스 내의 `@Bean` 팩토리 메서드뿐 아니라 `@Request` / `@RequestToGet` / `@RequestToPost` 등의 요청 매핑 메서드에도 `@Profile`을 적용할 수 있습니다.

```java
@Component
public class AppConfig {

    @Bean
    @Profile("prod")
    public DataSource dataSource() {
        // 'prod' 프로필일 때만 MySqlDataSource가 빈으로 생성됩니다.
        return new MySqlDataSource();
    }

    @Request("/debug/env")
    @Profile("!prod")
    @Transform(FormatType.JSON)
    public Map<String, Object> debugEnv() {
        // 'prod' 프로필이 아닐 때만 '/debug/env' 트랜슬릿이 등록됩니다.
        return Map.of("status", "debug-enabled");
    }

}
```

### 4.3. 생명주기 및 요청 데이터 어노테이션의 `profile` 속성

일부 어노테이션은 자체 `profile` 속성을 통해 프로필별 조건부 실행 또는 조건부 데이터 바인딩을 지원합니다.

*   **`@Initialize(profile = "...")` / `@Destroy(profile = "...")`**: 빈 초기화/소멸 콜백 메서드를 특정 프로필이 활성화되었을 때만 실행합니다.
*   **`@ParamItem(name = "...", value = "...", profile = "...")`**: `@Request*` 또는 `@Redirect`의 요청 파라미터를 특정 프로필에서만 추가합니다.
*   **`@AttrItem(name = "...", value = "...", profile = "...")`**: `@Request*` 또는 `@Forward`의 요청 속성을 특정 프로필에서만 추가합니다.

```java
@Component
public class CacheWarmupService {

    @Initialize(profile = "prod")
    public void warmupCache() {
        // 운영 환경('prod')에서만 애플리케이션 기동 시 캐시 예열 실행
    }

}
```

## 5. Java 코드에서 프로필 조회 및 활용 (`Environment` API)

런타임 Java 코드 내에서 현재 활성화된 프로필을 직접 확인해야 할 때는 `Environment` 인터페이스를 사용할 수 있습니다.

`Environment` 객체는 다음 방법 중 하나로 얻을 수 있습니다.
*   트랜슬릿 메서드에서 `translet.getEnvironment()` 호출 또는 액션 메서드의 파라미터로 `Environment` 타입을 직접 선언하여 자동 주입
*   빈 클래스에 `EnvironmentAware` 인터페이스 구현(`setEnvironment(Environment environment)`)
*   `activityContext.getEnvironment()` 호출

**주요 메서드:**
*   `matchesProfiles(String profileExpression)`: 프로필 표현식(예: `"!(dev, test)"`)이 현재 환경과 일치하는지 확인합니다.
*   `acceptsProfiles(String... profiles)`: 지정한 프로필 목록 중 하나라도 일치하는지 확인합니다(`!` 접두어 지원).
*   `getBaseProfiles()` / `getActiveProfiles()` / `getDefaultProfiles()`: 각각 설정된 베이스, 활성, 기본 프로필 배열을 반환합니다.
*   `getCurrentProfiles()`: 현재 유효한 프로필(`active`가 있으면 `active`, 비어 있으면 `default`) 배열을 반환합니다.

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

## 6. 실전 예제: 환경별 데이터베이스 설정

가장 권장되는 방식은 `PropertiesFactoryBean`을 사용하여 프로필별로 다른 `.properties` 파일을 로드하고, 이를 다른 빈에서 참조하는 방식입니다.

**`config/db.xml`**
```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE aspectran PUBLIC "-//ASPECTRAN//DTD Aspectran 9.0//EN"
        "https://aspectran.com/dtd/aspectran-9.dtd">
<aspectran>
    <description>환경별 데이터베이스 연결 설정을 구성합니다.</description>

    <!-- 1. 프로필에 따라 적절한 설정 파일을 로드하는 빈 -->
    <bean id="dbProperties" class="com.aspectran.core.support.PropertiesFactoryBean">
        <properties>
            <!-- 파일이 없어도 오류를 무시하도록 설정 -->
            <item name="ignoreInvalidResource" valueType="boolean">true</item>
        </properties>
        
        <!-- 'h2' 프로필용 설정 파일 위치 -->
        <properties profile="h2">
            <item name="locations" type="array">
                <value>classpath:config/db/db-h2.properties</value>
            </item>
        </properties>
        
        <!-- 'mysql' 프로필용 설정 파일 위치 -->
        <properties profile="mysql">
            <item name="locations" type="array">
                <value>classpath:config/db/db-mysql.properties</value>
                <value>/config/external/db-prod.properties</value>
            </item>
        </properties>
    </bean>

    <!-- 2. 로드된 속성을 사용하여 실제 데이터 소스 구성 -->
    <!-- #{dbProperties^key} 형식의 표현식을 사용하여 값을 참조합니다. -->
    <bean id="dataSource" class="com.zaxxer.hikari.HikariDataSource" destroyMethod="close">
        <property name="driverClassName">#{dbProperties^driver}</property>
        <property name="jdbcUrl">#{dbProperties^url}</property>
        <property name="username">#{dbProperties^username}</property>
        <property name="password">#{dbProperties^password}</property>
    </bean>

</aspectran>
```

이와 같이 Aspectran의 Profiles 기능을 활용하면 코드 수정 없이 설정과 실행 옵션만으로 다양한 환경에 유연하게 대응하는 애플리케이션을 구축할 수 있습니다.
