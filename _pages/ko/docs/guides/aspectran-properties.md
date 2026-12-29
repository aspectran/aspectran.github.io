---
title: Aspectran 프로퍼티 구성 및 활용
subheadline: 핵심 가이드
---

Aspectran은 실행 환경에 따른 유연한 설정 관리와 런타임 동적 평가 및 캐싱 기능을 지원하는 계층적 프로퍼티 시스템을 제공합니다. 개발자는 다양한 주입 경로를 통해 애플리케이션 설정을 관리하고, AsEL 토큰과 Java API를 통해 손쉽게 참조할 수 있습니다.

## 1. 프로퍼티 주입 방법

애플리케이션 외부 또는 내부 설정 파일에서 프로퍼티를 주입하는 다양한 경로가 존재합니다.

### 1.1. JVM 시스템 프로퍼티 (`-D` 옵션)
가장 보편적인 방식으로, Java 실행 시 `-Dproperty.name=value` 형태로 주입합니다.

```bash
java -Daspectran.profiles.active=prod -Dapp.port=8080 -jar my-application.jar
```

### 1.2. 운영 환경 배포 설정 (`app.conf` 및 `run.options`)
Aspectow 기반 애플리케이션의 배포 설정 파일인 `setup/app.conf`에서 **`ASPECTRAN_OPTS`** 환경 변수를 통해 프로퍼티를 관리할 수 있습니다. `startup.sh` 스크립트가 실행될 때 `app.conf`를 읽어 `jsvc-daemon.sh`에 전달하며, `daemon.sh`와 `jsvc-daemon.sh`는 `$ASPECTRAN_OPTS`에 지정된 `-D` 옵션들을 Java 프로세스 실행 인자로 넘깁니다.

```bash
# setup/app.conf 예시
export ASPECTRAN_OPTS="-Daspectran.profiles.active=prod"
```

참고로 `JAVA_HOME`, 힙 메모리(`JVM_MS`, `JVM_MX`), 스택 크기(`JVM_SS`) 등 JVM 자체 실행 옵션은 `app/bin/run.options` 파일에서 함께 관리됩니다.

### 1.3. 애플리케이션 초기 설정 (`aspectran-config.apon`)
애플리케이션의 뼈대 설정인 `aspectran-config.apon` 파일 내 `system.properties` 섹션에 정의합니다. 이곳에 정의된 값들은 애플리케이션 구동 시 내부적으로 `System.setProperty()`를 통해 등록됩니다.

```apon
system: {
    properties: {
        # 예시: 특정 시스템 라이브러리 설정 등
        jboss.threads.eqe.statistics: true
    }
}
```

`system.properties`의 프로퍼티는 JVM에 동일 이름의 시스템 프로퍼티가 아직 설정되지 않은 경우(`System.getProperty(name) == null`)에만 등록됩니다. 따라서 커맨드라인 `-D` 옵션이나 `ASPECTRAN_OPTS`가 `system.properties`보다 우선합니다. 또한 `aspectran.encryption.*` 프로퍼티가 `system.properties`에 새로 설정되면 `PBEncryptionUtils.reload()`가 자동으로 호출되어 이후 설정 파일 파싱 시 복호화에 즉시 반영됩니다.

## 2. Aspectran 전용 프로퍼티

Aspectran 프레임워크의 동작을 제어하거나 핵심 기능을 활성화하기 위해 예약된 프로퍼티들입니다.

### 2.1. 프로필(Profiles) 제어
애플리케이션의 설정 블록을 환경별로 활성화하거나 비활성화할 때 사용합니다.
*   `aspectran.profiles.active`: 현재 활성화할 프로필을 지정합니다. (쉼표로 구분하여 다중 지정 가능)
*   `aspectran.profiles.default`: 활성화된 프로필이 없을 때 적용될 기본값입니다.
*   `aspectran.profiles.base.{contextName}` / `aspectran.profiles.base`: 어떤 환경에서도 상시 활성화되는 베이스 프로필입니다. `aspectran-config.apon`에 `context.name`이 지정되어 있으면 `aspectran.profiles.base.{contextName}`(예: `aspectran.profiles.base.root`)이 조회되며, `context.name`이 없는(`null`) 경우에만 `aspectran.profiles.base`가 조회됩니다.

### 2.2. 컨텍스트별 베이스 프로필 지정
멀티 컨텍스트 환경에서 특정 컨텍스트(Context)에만 적용될 베이스 프로필을 지정할 수 있습니다.

> 💡 **참고**\
> 각 컨텍스트는 독립적인 `Environment` 인스턴스와 `<environment>` 프로퍼티를 가지므로 컨텍스트 간 환경 프로퍼티는 서로 격리됩니다. 반면 `aspectran-config.apon`의 `context.profiles`(`base`, `default`, `active`) 설정은 부모(`root`) 콘텍스트로부터 자식 콘텍스트로 **항목별 폴백(Field-level Fallback)** 방식으로 자동 상속됩니다. 특정 자식 콘텍스트에만 고유한 베이스 프로필을 추가·고정해야 할 때 `profiles.base` 또는 컨텍스트별 시스템 프로퍼티를 사용합니다.

> ⚠️ **경고: 시스템 속성에 의한 설정 덮어쓰기(Override)**\
> `aspectran-config.apon`의 `profiles.base`에 특정 프로필이 이미 선언되어 있더라도, 시스템 속성(`-Daspectran.profiles.base.{contextName}`)이 제공되면 기존 APON 설정은 추가(Append)되지 않고 **완전히 덮어쓰기(Overwrite/Ignore)** 처리됩니다.\
> 예를 들어 APON에 `appmon.standalone`을 지정하고 시스템 속성으로 `mariadb`를 주면, `appmon.standalone`은 무시되고 오직 `mariadb`만 베이스 프로필로 활성화됩니다. 기존 프로필을 유지하려면 시스템 속성값에 함께 적어야 합니다. (예: `appmon.standalone,mariadb`)

*   **구문**: `-Daspectran.profiles.base.{contextName}={profileName}`
*   **예시**: `-Daspectran.profiles.base.appmon=mariadb` (`appmon` 컨텍스트의 기본 DB 설정을 mariadb로 고정)

### 2.3. 경로(Path) 및 로그(Logging) 설정
애플리케이션의 기본 경로와 작업·로그 디렉터리 및 로깅 동작을 제어합니다. 명시적인 `aspectran.basePath`가 설정된 경우, 하위 작업 디렉터리(`workPath`, `tempPath`, `commandsPath`, `logsDir`)와 명시적으로 지정된 `archivedLogsDir`이 존재하지 않으면 Aspectran이 **자동으로 디렉터리를 생성(`mkdirs()`)**합니다.

*   `aspectran.basePath`: 애플리케이션의 루트 디렉터리입니다. 지정한 경로가 유효한 디렉터리가 아니면 자동 생성하지 않고 `IOException`이 발생합니다. (미지정 시 임시 디렉터리가 생성되어 사용되며, 이 경우에는 하위 디렉터리를 자동 생성하지 않습니다.)
*   `aspectran.workPath`: 애플리케이션의 작업 디렉터리입니다. (기본값: `basePath/work`)
*   `aspectran.tempPath`: 임시 파일 저장 디렉터리입니다. (기본값: `basePath/temp`)
*   `aspectran.commandsPath`: 데몬 파일 커맨더 등이 사용하는 명령 디렉터리입니다. (기본값: `basePath/cmd`)
*   `aspectran.logsDir`: 로그 파일 저장 디렉터리입니다. (기본값: `basePath/logs`). `aspectran-config.apon`의 `logging.logsDir` 설정으로도 지정할 수 있으며, JVM 시스템 프로퍼티(`-Daspectran.logsDir`)가 우선합니다.
*   `aspectran.archivedLogsDir`: 보관된(Archived) 로그 저장 디렉터리입니다. 명시적으로 지정된 경우에만 초기화 시 디렉터리를 검증·생성하며, 미지정 시 `${logsDir}/archived` 기본 경로를 계산해 시스템 프로퍼티로 등록합니다.
*   `aspectran.logCharset`: 로그 기록 시 사용할 문자셋입니다. (기본값: `UTF-8`, `logging.charset`과 연동)
*   `aspectran.logging.console`: 콘솔 로깅 출력(`CONSOLE` 앱펜더) 강제 활성화 여부를 지정합니다(`true`/`false`). `app/bin/shell.sh --debug` 또는 `daemon.sh --debug` 실행 시 전달되며, 부팅 버퍼링 단계부터 임시 콘솔 앱펜더를 즉시 연결하고 `aspectran-config.apon`의 `logging.console` 설정보다 우선합니다.

### 2.4. 프레임워크 기능 설정
*   `aspectran.encryption.algorithm`: 설정 파일 내 암호화된 값을 복호화할 때 사용하는 알고리즘입니다. (기본값: `PBEWITHHMACSHA256ANDAES_128`)
*   `aspectran.encryption.password`: 암호화/복호화에 사용할 패스워드입니다.
*   `aspectran.encryption.salt`: PBE 암호화 시 고정 솔트(Salt)를 지정할 때 사용합니다.
*   `aspectran.properties.encoding`: `PropertiesLoaderUtils`로 `.properties` 파일을 로딩할 때 사용할 인코딩입니다. (기본값: `UTF-8`. 매 로딩 시점에 동적으로 조회되며, 레거시 `ISO-8859-1` 등 다른 인코딩이 필요한 경우에만 지정합니다. 참고로 `.xml` 확장자 파일은 `loadFromXML()`로 로드되고 `*encrypted.properties` 파일은 암호화 값 자동 복호화가 적용됩니다.)
*   `com.aspectran.core.context.builder.debugMode`: 컨텍스트 빌드 시 XML 규칙 설정을 APON으로 상호 변환하여 문법을 검증하는 빌더 디버그 모드 활성화 여부를 지정합니다(`true`/`false`). 로깅 레벨이나 콘솔 출력(`aspectran.logging.console`) 제어와는 완전히 분리되어 있습니다.
*   `com.aspectran.core.context.builder.useAponToLoadXml`: XML 규칙 파일을 APON으로 변환 캐싱하여 로드할지 여부를 지정합니다(`true`/`false`).

## 3. 규칙 기반 환경 설정 (XML `<environment>`)

XML 규칙 파일 내부에서 프로퍼티를 정의하며, `profile` 속성을 통해 환경별로 다른 설정 셋을 구성할 수 있습니다.

### 3.1. `<environment>` 요소의 프로필 분기
`<environment>` 태그 자체에 `profile` 속성을 부여하여 특정 환경에서만 해당 프로퍼티 세트가 로드되도록 할 수 있습니다.

```xml
<!-- 운영 환경(prod)에서만 활성화되는 프로퍼티 세트 -->
<environment profile="prod">
    <property name="db.url">jdbc:mysql://prod-server:3306/prod_db</property>
</environment>

<!-- 운영 환경이 아닐 때 활성화되는 프로퍼티 세트 -->
<environment profile="!prod">
    <property name="db.url">jdbc:h2:mem:testdb</property>
</environment>
```

### 3.2. 프로퍼티 재정의와 캐싱 (Property Chaining)
프로퍼티 값 정의 시 다른 프로퍼티 토큰(`%{...}`)을 참조하는 경우, Aspectran은 이를 **캐싱(Caching)**하여 일관성을 보장합니다. 프로퍼티 내에서 프로퍼티를 다시 정의한다는 것은 해당 값을 평가된 상태로 고정하여 사용하겠다는 의도로 간주됩니다.

*   **동작 원리**: 프로퍼티 정의 내에 **최소 하나 이상의 프로퍼티 토큰(`%{...}`)**이 포함되어 있는 경우, 최초 호출 시점에 전체 값을 평가하고 결과값을 내부 캐시에 보관하여 이후 재사용합니다. 만약 프로퍼티 토큰 없이 빈 토큰(`#{...}`)이나 파라미터 토큰(`${...}`)만으로 구성된 경우에는 캐싱되지 않고 매번 새로 평가됩니다.
*   **활용 예시**:

```xml
<environment profile="test">
    <!-- 호출 시마다 새로운 UUID를 생성하는 원본 프로퍼티 (캐싱되지 않음) -->
    <property name="db.name.uuid">#{method:java.util.UUID^randomUUID}</property>

    <!-- 생성된 UUID를 참조하여 고정된 접미사로 정의.
         프로퍼티 토큰(%{...})을 포함하므로 최초 호출 시점에 캐싱되어 값이 고정됩니다. -->
    <property name="db.name.suffix">%{db.name.uuid}</property>

    <properties>
        <item name="petclinic.database.name">test_db_%{db.name.suffix}</item>
    </properties>
</environment>
```

## 4. 프로퍼티 참조 및 활용 (AsEL 토큰과 Java API)

구성된 프로퍼티는 XML/APON 규칙 내의 AsEL 프로퍼티 토큰(`%{...}`)이나 Java 코드에서 손쉽게 조회하여 사용할 수 있습니다.

### 4.1. 프로퍼티 토큰(`%{...}`) 문법

`TokenEvaluation`은 접두사(Directive)에 따라 세 가지 소스의 프로퍼티를 조회합니다. 값이 없을 때 사용할 기본값은 콜론(`:`) 뒤에 지정합니다.

| 토큰 표현식 | 조회 대상 | 설명 |
| :--- | :--- | :--- |
| `%{db.url}` | Aspectran `Environment` | `<environment>`에 정의된 프로퍼티를 조회합니다. (`%{prop^field}` 형태로 중첩 속성 접근 가능) |
| `%{db.url:jdbc:h2:mem:test}` | Aspectran `Environment` | `db.url`이 없으면 기본값(`jdbc:h2:mem:test`)을 반환합니다. |
| `%{system:java.version}` | JVM 시스템 프로퍼티 | `SystemUtils.getProperty()`로 JVM 시스템 프로퍼티(`-D`, `system.properties`)를 조회합니다. |
| `%{classpath:config/app.properties^key}` | 클래스패스 파일 | 클래스패스의 `.properties` 파일을 로드하여 지정한 키 값을 조회합니다. (키 생략 시 `Properties` 객체 반환) |

### 4.2. `@Value` 어노테이션 및 Java 코드에서의 조회

빈(Bean) 필드·메서드·파라미터에 `@Value` 어노테이션으로 주입하거나, `Translet` 및 `Environment` API를 통해 프로그래밍 방식으로 프로퍼티를 조회할 수 있습니다.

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
        // Translet 또는 Environment를 통한 동적 프로퍼티 조회
        String url = translet.getProperty("db.url");
        String envUrl = environment.getProperty("db.url");
        return dbUrl + " / " + url + " / " + envUrl;
    }

}
```

## 5. `PropertiesFactoryBean` 활용

`PropertiesFactoryBean`은 외부 `.properties` 파일을 읽어와 Aspectran 프로퍼티 시스템 및 빈 컨테이너에 통합해주는 유틸리티 `FactoryBean`입니다.

### 5.1. 주요 특징
*   **AsEL 및 상호 참조 지원**: 로드된 `.properties` 파일 내부에서도 `%{...}`나 `#{...}` 같은 Aspectran 토큰을 사용할 수 있으며, 초기화 시점에 자동으로 평가·치환됩니다. 특히 **동일 `.properties` 파일 안에 정의된 다른 키를 `%{other.key}` 형태로 참조**하는 것도 지원합니다.
*   **프로필 기반 경로 지정 및 다중 파일 병합**: 활성화된 프로필에 따라 로드할 파일의 경로를 동적으로 변경할 수 있습니다. `locations`에 여러 파일을 지정하면 앞의 파일에 있던 키를 뒤의 파일이 덮어쓰며, 로컬 `<property name="properties">`와 외부 파일을 함께 쓸 때는 `localOverride`(기본값 `false`, 외부 파일이 로컬 기본값을 덮어씀)로 우선순위를 제어할 수 있습니다.

### 5.2. 구성 및 참조 예제

```xml
<bean id="appmonAssets" class="com.aspectran.core.support.PropertiesFactoryBean">
    <properties>
        <!-- 파일 부재 시 에러 발생 여부 설정 (기본값: false) -->
        <item name="ignoreInvalidResource" valueType="boolean">false</item>
    </properties>

    <!-- 운영 프로필 활성화 시 -->
    <properties profile="prod">
        <item name="locations" type="array">
            <value>/config/appmon/appmon-assets-prod.properties</value>
        </item>
    </properties>

    <!-- 운영 프로필 미활성화 시 -->
    <properties profile="!prod">
        <item name="locations" type="array">
            <value>/config/appmon/appmon-assets-dev.properties</value>
        </item>
    </properties>
</bean>

<!-- 로드된 Properties 빈을 다른 빈에서 참조 -->
<bean id="assetManager" class="com.example.AssetManager">
    <property name="endpoint">#{appmonAssets^endpoint.url}</property>
</bean>
```

### 5.3. 파일 경로 규칙
*   **`classpath:` 접두사**: 클래스패스 루트를 기준으로 파일을 탐색합니다. (예: `classpath:config/db.properties`)
*   **접두사 없음**: 애플리케이션의 베이스 경로(Base Path, `ApplicationAdapter.getRealPath()`)를 기준으로 상대 경로에서 파일을 탐색합니다. (예: `/config/appmon/assets.properties`)
