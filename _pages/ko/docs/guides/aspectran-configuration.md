---
title: Aspectran 기본 구성 가이드
subheadline: 핵심 가이드
---

Aspectran을 처음 접할 때 "기본 구성 설정"이라는 용어가 다소 추상적으로 느껴질 수 있습니다. Aspectran의 설정 체계는 크게 **두 계층**으로 나뉩니다:

1. **부트스트랩/실행 환경 구성 (`aspectran-config.apon` / `AspectranConfig`)** — *이 문서에서 다루는 내용*\
   애플리케이션이 **어떻게 기동되고 어떤 실행 환경으로 동작할지**를 정의하는 최상위 진입 구성입니다. XML/APON 규칙 파일을 읽기 전에 시스템 속성, `ActivityContext`의 기본 경로와 컴포넌트 스캔 범위, 프로필, 자동 리로드, 세션 정책, 그리고 실행 모드별(Web, Shell, Daemon, Embed, Scheduler) 런타임 옵션을 설정합니다.
2. **비즈니스 및 처리 규칙 구성 (`context.rules`로 지정하는 `aspectran-rules.xml` 등)**\
   부트스트랩이 완료된 `ActivityContext` 내부에 실제로 등록할 **Bean, Translet, AOP Aspect, Schedule** 규칙을 정의합니다.

즉, "기본 구성 설정"이란 애플리케이션의 비즈니스 로직을 담는 규칙 파일(`aspectran-rules.xml`)과 구분되는 **애플리케이션 구동의 뼈대 설정(Bootstrap Configuration)**을 의미합니다.

애플리케이션 구동 시 `com.aspectran.core.context.config.AspectranConfig` 객체를 Java 코드로 직접 생성하여 설정 값을 세팅할 수도 있지만, 일반적으로는 APON(Aspectran Parameters Object Notation) 형식의 `aspectran-config.apon` 파일을 작성하여 사용합니다.

```java
// Java 코드로 AspectranConfig를 직접 구성하는 예시
AspectranConfig config = new AspectranConfig();
config.touchContextConfig()
    .setName("root")
    .addContextRule("classpath:config/aspectran-rules.xml")
    .addBasePackage("com.example.app")
    .touchAsyncConfig().setEnabled(true);
```

`aspectran-config.apon` 파일은 `AspectranConfig` 객체로 로딩되며, 다음과 같은 8개의 주요 섹션으로 구성됩니다:

*   `system`: JVM 시스템 속성 및 암호화 설정 정의.
*   `logging`: Zero-XML 기반 로깅 출력(파일, 콘솔, 스케줄러, 액세스 로그), 로그 경로, 로거 및 로깅 그룹별 레벨 설정.
*   `context`: 애플리케이션의 핵심 컨테이너인 `ActivityContext` 구동 설정 (규칙 파일 로드, 빈 스캔 경로, 프로필, 비동기 실행, 자동 리로드 등).
*   `scheduler`: 내장 Quartz 스케줄러 동작 설정.
*   `embed`: 다른 Java 애플리케이션 내부에 임베드(`aspectran-embed`)하여 실행할 때의 설정.
*   `shell`: 대화형 CLI 셸(`aspectran-shell`) 애플리케이션 환경 설정.
*   `daemon`: 백그라운드 데몬(`aspectran-daemon`) 프로세스 환경 설정.
*   `web`: 웹 애플리케이션(`aspectran-web`) 환경 설정.

## 1. 시스템 설정 (`system`)

시스템 레벨의 속성 값을 추가로 설정할 수 있습니다. 주로 외부 라이브러리나 JVM 시스템 속성에 영향을 주는 값을 정의하는 데 사용됩니다.

> ⚠️ **주의**\
> 데모 애플리케이션에서는 편의상 암호화 키를 직접 지정하고 있지만, **프로덕션 환경에서는 절대로 여기에 패스워드를 평문으로 저장해서는 안 됩니다.** 외부 설정 파일, 환경 변수 또는 Vault와 같은 안전한 방법을 사용해야 합니다.

```apon
system: {
    properties: {
        aspectran.encryption.password: "demo!"
        aspectran.encryption.algorithm: PBEWithMD5AndTripleDES
        jboss.threads.eqe.statistics: true
        jboss.threads.eqe.statistics.active-count: true
    }
}
```

- **`properties`**: 여기에 정의된 키-값 쌍은 시스템 속성(`System.setProperty()`)으로 등록됩니다. PBE 암호화 관련 속성(`aspectran.encryption.password`, `aspectran.encryption.algorithm`, `aspectran.encryption.salt`)이나 애플리케이션 경로/로그 관련 예약 속성(`aspectran.basePath`, `aspectran.workPath`, `aspectran.tempPath`, `aspectran.commandsPath`, `aspectran.logsDir`, `aspectran.archivedLogsDir`, `aspectran.logCharset`)을 비롯하여 서드파티 라이브러리 제어 속성을 지정할 수 있습니다.

#### 시스템 속성 설정 우선순위 및 암호화 설정 리로드

Aspectran은 시스템 속성을 설정할 때 다음과 같은 원칙을 따릅니다:

1.  **커맨드라인 우선순위 존중**: Java 실행 시 `-D` 옵션으로 이미 설정된 속성이 있다면, `aspectran-config.apon`에 정의된 값보다 커맨드라인 값이 우선적으로 유지됩니다.
2.  **루트 서비스 선점 (First-started Wins)**: 여러 서비스(예: DaemonService, WebService)가 순차적으로 구동될 때, 가장 먼저 실행되는 서비스(일반적으로 루트 서비스)가 설정한 값이 시스템 전역에 고착됩니다. 이후에 실행되는 서비스들은 이미 설정된 값을 덮어쓸 수 없습니다.
3.  **지능적 암호화 설정 리로드**: `aspectran.encryption.password` 등 암호화 관련 속성이 시스템에 새로 주입되는 시점에 `PBEncryptionUtils.reload()`가 자동으로 호출됩니다. 이를 통해 프레임워크 전반에서 사용되는 암호화 유틸리티가 최신 설정값으로 즉시 동기화됩니다.

> ⚠️ **참고**\
> 하나의 JVM 프로세스 내에서는 모든 서비스가 동일한 암호화 설정을 공유하는 것이 권장됩니다. 만약 서비스별로 다른 설정을 구성하더라도, 시스템은 가장 먼저 구동된 서비스의 설정을 기준으로 동작하게 됩니다.

## 2. 로깅 설정 (`logging`)

Aspectran의 내장 로깅 구성(`LoggingConfig`)을 선언합니다. 별도의 Logback XML 파일을 작성하지 않아도 표준 파일 롤링(`SIFT`), 콘솔(`CONSOLE`), 스케줄러(`SIFT-SCHEDULER`), 웹 액세스 로그(`SIFT-ACCESSLOG`) 및 로깅 그룹(Logging Group)별 레벨 오버라이드를 간결하게 구성할 수 있습니다. (상세 가이드는 [Aspectran 로깅 구성 가이드](/ko/docs/guides/aspectran-logging/)를 참고하십시오.)

> 💡 **배치 위치 안내**\
> `logging:` 블록은 일반적으로 `system:` 바로 다음에 두어 JVM 전역/기반 설정을 상단에 모으지만, 프로젝트 특성상 `logging:` 설정이 매우 길어지는 경우에는 `aspectran-config.apon`의 맨 아래에 배치하는 것이 가독성에 유리합니다. (APON 파싱은 최상위 섹션 순서에 영향을 받지 않습니다.)

```apon
logging: {
    console: false
    logsDir: /logs
    level: {
        com.example.app: debug
        org.apache.ibatis: error
    }
    groups: {
        jpetstore: {
            com.example.jpetstore: trace
        }
    }
    profiles: {
        dev: {
            level: {
                com.aspectran: debug
            }
        }
        prod: {
            console: false
            level: {
                com.aspectran: info
            }
        }
    }
}
```

- **`config`**: 선택적으로 외부 Logback XML 설정 파일 경로(예: `/config/logging/logback.xml`, `classpath:...`, `file:...`)를 지정합니다. 지정하면 Aspectran이 시스템 속성과 `logsDir`, 활성 프로필을 확정한 뒤 해당 XML을 1회 로드(`<aspectranProfile>` 지원)하고, 아래의 `level` 및 `groups` 설정을 추가 오버라이드합니다.
- **`logsDir`**: 활성 로그 파일이 생성될 디렉터리 경로를 지정합니다(기본값: `basePath/logs`). `-Daspectran.logsDir` 시스템 프로퍼티가 지정된 경우 시스템 프로퍼티가 우선합니다.
- **`archivedLogsDir`**: 롤링되어 보관될 아카이브 로그 디렉터리 경로를 지정합니다(미지정 시 `${logsDir}/archived`). 명시적으로 지정한 경우에만 디렉터리 선행 검증 및 생성이 수행됩니다.
- **`charset`**: 로그 파일 및 콘솔 인코더의 문자셋을 지정합니다(기본값: `UTF-8`, 시스템 프로퍼티 `aspectran.logCharset`과 연동).
- **`defaultGroup`**: 명시적인 로깅 그룹이 활성 상태가 아닐 때 사용할 기본 그룹 이름을 지정합니다(기본값: `root`).
- **`console`**: 콘솔 로그(`CONSOLE` 앱펜더) 활성화 여부를 지정합니다. `console: true` / `console: false` 불리언 축약형 또는 중첩 객체 `{ enabled: true, pattern: "...", target: "System.out" }` 형식을 모두 지원합니다. JVM 옵션 `-Daspectran.logging.console=true`를 전달하면 이 설정을 덮어씁니다.
- **`file`**: 기본 애플리케이션 로그(`SIFT`, `${logsDir}/${LOGGING_GROUP}.log`) 정책(`LoggingFileConfig`)을 정의합니다.
    - **`enabled`**: 파일 로깅 활성화 여부 (기본값: `true`)
    - **`maxFileSize`**: 단일 로그 파일 최대 크기 (기본값: `10MB`)
    - **`maxHistory`**: 보관할 아카이브 개수/기간 (기본값: `30`)
    - **`totalSizeCap`**: 전체 아카이브 용량 상한 (기본값: `1GB`)
    - **`pattern`**: 로그 출력 레이아웃 패턴
    - **`fileNamePattern`**: 사용자 정의 아카이브 파일명 패턴
- **`scheduler`**: 스케줄러 전용 로그 채널(`SIFT-SCHEDULER`, `${logsDir}/${LOGGING_GROUP}-scheduler.log`) 설정(`LoggingChannelConfig`)을 정의합니다. 기본 로거는 `com.aspectran.core.scheduler.activity`(`DEBUG`)이며 `additivity`가 `false`이므로 콘솔에는 출력되지 않고 전용 파일로만 기록됩니다. (`enabled`, `level`, `loggers`, `maxFileSize`, `maxHistory`, `totalSizeCap`, `pattern`, `additivity` 지원)
- **`accesslog`**: 서버 액세스 로그 전용 채널(`SIFT-ACCESSLOG`, `${logsDir}/${LOGGING_GROUP}-access.log`) 설정(`LoggingChannelConfig`)을 정의합니다. 기본 로거는 `com.aspectran.netty.accesslog`, `io.undertow.accesslog`, `org.eclipse.jetty.server.RequestLog`(`INFO`)이며 `additivity`가 `false`이므로 콘솔에는 출력되지 않고 전용 파일로만 기록됩니다.
- **`level`**: 로거/패키지 이름(또는 `"root"`)을 키로, 로그 레벨(`TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR`, `OFF`, 상속 복원은 `INHERIT`/`NULL`)을 값으로 매핑합니다.
- **`groups`**: 로깅 그룹(`LOGGING_GROUP`)별로 차별화된 초기 로그 레벨 오버라이드(`LoggingGroupTurboFilter`)를 그룹명 → `{ 로거명: 레벨 }` 구조로 선언합니다.
- **`profiles`**: 활성 프로필(`dev`, `prod` 등)에 따라 조건부로 병합할 프로파일별 `logging` 오버라이드 블록을 선언합니다. 프로파일 키는 단순 이름(`dev`, `prod`)이나 Aspectran 표준 프로파일 표현식(`"dev, local"`, `"(demo, !prod)"`, `"!prod"` 등)을 지원하며, 일치하는 블록이 선언 순서대로 기본 `logging:` 설정 위에 병합됩니다.

## 3. 컨텍스트 설정 (`context`)

애플리케이션의 핵심 로직을 구성하는 `ActivityContext`를 생성하는 데 필요한 설정을 정의합니다. 이 섹션은 Aspectran의 심장부와 같으며, 대부분의 애플리케이션 설정이 이곳에 집중됩니다.

```apon
context: {
    name: root
    base: /app
    rules: [
        /config/aspectran-rules.xml
    ]
    encoding: UTF-8
    resources: [
        /lib/ext
    ]
    scan: [
        app.root
    ]
    profiles: {
        default: [
            dev
        ]
    }
    async: {
        enabled: true
    }
    autoReload: {
        reloadMode: soft
        scanIntervalSeconds: 5
        enabled: false
    }
    singleton: true
}
```

- **`name`**: `ActivityContext`의 고유한 이름을 지정합니다.
- **`base`**: 애플리케이션의 기준 경로(Base Path)를 지정합니다. 런처나 실행 환경이 미리 지정하지 않은 경우 `ActivityContext` 초기화 시 디렉토리 유효성 검증 및 경로 정규화가 수행되며, 생략하면 `aspectran.basePath` 시스템 속성 또는 임시 디렉토리를 따릅니다.
- **`rules`**: XML 또는 APON 형식으로 작성된 핵심 규칙 파일의 경로를 지정합니다. 단일 문자열 또는 배열 형태로 여러 파일을 지정할 수 있으며, `classpath:` 접두사를 사용하면 클래스패스에서 탐색합니다. 이 파일들에는 **Bean, Translet, Aspect, Schedule** 등의 주요 규칙이 정의됩니다.
- **`encoding`**: 컨텍스트에서 기본으로 사용할 문자 인코딩(예: `UTF-8`)을 지정합니다.
- **`resources`**: 애플리케이션 클래스로더(`SiblingClassLoader`)가 라이브러리(JAR 파일)나 리소스를 찾을 수 있도록 여러 디렉토리 경로를 추가합니다. 예를 들어, `resources: [ /lib/ext ]`는 애플리케이션 실행 위치 하위의 `/lib/ext` 디렉토리를 클래스패스에 추가하라는 의미입니다.
  > 💡 **참고**\
  > IDE(통합 개발 환경)에서 애플리케이션을 실행할 때, Aspectran은 클래스로더 충돌로 인한 `ClassCastException`을 방지하기 위해 이 `resources` 설정을 자동으로 무시합니다. 이는 IDE의 클래스패스에 있는 클래스와 `resources`에 지정된 디렉토리의 JAR 파일에 포함된 클래스가 중복으로 로드되는 것을 막기 위함입니다.
- **`scan`**: 컴포넌트 스캔을 수행할 기본 패키지를 지정합니다. Aspectran은 지정된 패키지 하위에서 `@Component`, `@Bean`, `@Aspect` 등의 어노테이션이 붙은 클래스를 찾아 자동으로 빈(Bean)으로 등록합니다.
- **`profiles`**: 애플리케이션의 실행 환경을 구분하는 프로필을 문자열 배열(`[ ... ]`) 형태로 설정합니다.
    - **`base`**: 실행 환경과 무관하게 항상 활성화되어야 하는 기본 프로필 배열을 지정합니다.
    - **`active`**: 현재 활성화할 프로필 배열을 지정합니다. (참고: JVM 커맨드라인 옵션 `-Daspectran.profiles.active=prod,metrics`에서는 쉼표로 구분하지만, APON 파일 내에서는 배열 형태로 작성합니다.)
    - **`default`**: `active` 프로필이 지정되지 않았을 때 기본으로 활성화할 프로필 배열을 지정합니다.
- **`async`**: `@Async` 어노테이션 및 비동기 작업 실행기(`AsyncTaskExecutor`) 사용 여부를 설정합니다.
    - **`enabled`**: `true`로 설정하면 컨텍스트 초기화 시 비동기 작업 실행기가 활성화됩니다 (기본값: `false`).
- **`autoReload`**: 개발 중에 서버를 재시작하지 않고도 변경된 설정 파일이나 클래스를 동적으로 다시 로드할 수 있도록 설정합니다.
    - **`reloadMode`**: 리로드 방식을 지정합니다. `soft`(기본값, 기존 `SiblingClassLoader`를 재사용하여 리로드) 또는 `hard`(`SiblingClassLoader` 인스턴스를 새로 생성하여 클래스까지 완전히 다시 로드)를 선택할 수 있습니다.
    - **`scanIntervalSeconds`**: 변경 사항을 감지하기 위해 파일을 스캔하는 주기를 초 단위로 지정합니다 (미지정 시 기본값: `10`초).
    - **`enabled`**: 자동 리로드 기능을 활성화합니다 (`true` 또는 `false`).
- **`singleton`**: 애플리케이션이 이미 구동 중일 때, 중복으로 구동되는 것을 방지하기 위한 설정입니다. `true`로 설정하면 중복 실행을 막을 수 있습니다.
- **`parameters`**: 외부 규칙 파일(`rules`)을 별도로 두지 않고, `aspectran-config.apon` 내부에 Aspectran 규칙(`AspectranParameters`)을 APON 형식으로 직접 인라인 정의할 때 사용합니다.

## 4. 스케줄러 설정 (`scheduler`)

애플리케이션 내에서 스케줄링된 작업을 관리하는 데 필요한 설정을 정의합니다.

```apon
scheduler: {
    startDelaySeconds: 3
    waitOnShutdown: true
    enabled: false
}
```

- **`startDelaySeconds`**: 스케줄러가 시작된 후, 첫 작업을 실행하기까지 대기하는 시간(초)을 지정합니다.
- **`waitOnShutdown`**: 애플리케이션이 종료될 때, 현재 실행 중인 스케줄링된 작업이 완료될 때까지 대기할지 여부를 설정합니다.
- **`enabled`**: 스케줄러 기능을 활성화할지 여부를 설정합니다. `true`로 설정해야 스케줄링이 동작합니다.

## 5. 셸 애플리케이션 설정 (`shell`)

Aspectran을 독립적인 셸(Command-Line Interface) 애플리케이션으로 실행할 때의 환경을 정의합니다.

- **`style`**: 셸 프롬프트 및 출력 메시지의 색상 스타일 프리셋(`primary`, `secondary`, `success`, `danger`, `warning`, `info`)을 정의합니다.
- **`greetings`**: 셸 시작 시 표시될 환영 메시지를 정의합니다.
- **`prompt`**: 셸 명령줄 프롬프트의 형식을 정의합니다.
- **`commands`**: 셸 환경에서 사용할 명령어 클래스들의 전체 경로를 배열 형태로 등록합니다. 여기에 등록된 명령어만 해당 셸에서 사용할 수 있습니다.
- **`session`**: 셸 세션 관리 설정을 정의합니다.
    - **`routeId`**: 세션 ID 접미사로 사용될 고유 라우트 ID입니다. L7 로드밸런서의 Sticky Session 라우팅 식별자로 활용되며, 설정하지 않으면(`null`) 접미사 없는 순수 세션 ID가 발급됩니다. (예: `routeId`가 `rn0`인 경우 세션 ID 뒤에 `.rn0` 접미사가 부여됩니다.)
    - **`maxActiveSessions`**: 동시에 활성화될 수 있는 최대 세션 수를 지정합니다.
    - **`maxIdleSeconds`**: 일반 세션이 비활성 상태로 유지될 수 있는 최대 시간(초)입니다. 이 시간이 지나면 세션이 만료될 수 있습니다.
    - **`maxIdleSecondsForNew`**: 신규 세션의 최대 유휴 시간(초)입니다. 세션 생성 후 이 시간 내에 속성이 추가되지 않으면 만료됩니다.
    - **`scavengingIntervalSeconds`**: 만료된 세션을 정리하는 스캐빈저(scavenger) 스레드의 실행 간격(초)을 지정합니다.
    - **`evictionIdleSeconds`**: 일반 세션이 만료된 후, 이 유예 시간이 지나면 저장소에서 **영구 삭제**됩니다.
    - **`evictionIdleSecondsForNew`**: 신규 세션이 만료된 후, 이 유예 시간이 지나면 영구 삭제됩니다.
    - **`saveOnCreate`**: 세션을 생성하는 즉시 영속 저장소에 저장할지 여부를 설정합니다.
    - **`removeUnloadableSessions`**: 저장소에서 복원(역직렬화)할 수 없는 손상된 세션 데이터를 자동으로 제거할지 여부를 설정합니다.
    - **`clusterEnabled`**: 분산 세션 클러스터링 모드 활성화 여부를 설정합니다.
    - **`fileStore`**: 세션 데이터를 파일 기반으로 저장할 때 사용합니다.
        - **`storeDir`**: 세션 파일이 저장될 디렉토리 경로를 지정합니다.
        - **`gracePeriodSeconds`**: 오래된 세션 파일을 정리하기 전 유예 시간(초)을 지정합니다.
        - **`deleteUnrestorableFiles`**: 복원할 수 없는 세션 파일을 삭제할지 여부를 설정합니다.
        - **`nonPersistentAttributes`**: 파일로 영속화하지 않고 제외할 세션 속성 이름 목록을 배열로 지정합니다.
    - **`enabled`**: 세션 관리 기능의 활성화 여부를 설정합니다.
- **`historyFile`**: 셸 명령어 기록을 저장할 파일 경로를 지정합니다.
- **`verbose`**: 상세 정보 출력 모드(verbose mode) 활성화 여부를 설정합니다.
- **`acceptable`**: 셸에서 허용(`+`)하거나 거부(`-`)할 Translet 요청 이름 패턴을 위에서 아래로 순차 평가하도록 정의합니다. (예: `-: /**`로 모든 요청을 거부하거나 특정 패턴만 허용)

#### 셸 내장 명령어

Aspectran 프레임워크에서 기본으로 제공하는 명령어들이며, 개발자가 직접 명령어를 구현하여 추가할 수도 있습니다. 아래의 내장 명령어를 사용하려면 위 `commands` 배열에 해당 명령어의 전체 클래스 경로를 명시적으로 추가해야 합니다.

| 명령어 | 설명 |
| :--- | :--- |
| `aspect` | `com.aspectran.shell.command.builtins.AspectCommand`<br/>등록된 Aspect 규칙을 조회하거나 활성/비활성 상태를 변경합니다. |
| `job` | `com.aspectran.shell.command.builtins.JobCommand`<br/>스케줄에 등록된 Job 규칙을 조회하거나 활성/비활성 상태를 변경합니다. |
| `log` | `com.aspectran.shell.command.builtins.LogCommand`<br/>런타임 로깅 엔진 상태, 로거/그룹별 로그 레벨을 조회하거나 동적으로 변경/초기화합니다. |
| `translet` | `com.aspectran.shell.command.builtins.TransletCommand`<br/>등록된 Translet 규칙을 조회하거나 직접 실행합니다. |
| `sysinfo` | `com.aspectran.shell.command.builtins.SysInfoCommand`<br/>JVM 시스템 속성, 클래스패스, 메모리 사용량 등 시스템 정보를 출력합니다. |
| `encrypt` | `com.aspectran.shell.command.builtins.PBEncryptCommand`<br/>PBE(Password-Based Encryption) 방식으로 문자열을 암호화합니다. |
| `decrypt` | `com.aspectran.shell.command.builtins.PBDecryptCommand`<br/>PBE 방식으로 암호화된 문자열을 복호화합니다. |
| `restart` | `com.aspectran.shell.command.builtins.RestartCommand`<br/>셸 서비스를 재시작하여 모든 설정을 다시 로드합니다. |
| `help` | `com.aspectran.shell.command.builtins.HelpCommand`<br/>명령어 목록 또는 특정 명령어에 대한 도움말을 표시합니다. |
| `history` | `com.aspectran.shell.command.builtins.HistoryCommand`<br/>명령어 입력 기록을 보거나 삭제합니다. |
| `clear` | `com.aspectran.shell.command.builtins.ClearCommand`<br/>콘솔 화면을 지웁니다. |
| `echo` | `com.aspectran.shell.command.builtins.EchoCommand`<br/>입력된 메시지를 그대로 출력합니다. |
| `verbose` | `com.aspectran.shell.command.builtins.VerboseCommand`<br/>Translet 실행 전, 해당 Translet에 대한 상세 설명 출력 여부를 설정합니다. |
| `evaluate` | `com.aspectran.shell.command.builtins.EvaluateCommand`<br/>AsEL(Aspectran Expression Language) 표현식을 평가합니다. |
| `quit` | `com.aspectran.shell.command.builtins.QuitCommand`<br/>셸을 종료합니다. |
| `jetty` | `com.aspectran.jetty.shell.command.JettyCommand`<br/>내장된 Jetty 서버를 제어합니다 (시작/중지/재시작/상태확인). |
| `netty` | `com.aspectran.netty.shell.command.NettyCommand`<br/>내장된 Netty 서버를 제어합니다 (시작/중지/재시작/상태확인). |
| `undertow` | `com.aspectran.undertow.shell.command.UndertowCommand`<br/>내장된 Undertow 서버를 제어합니다 (시작/중지/재시작/상태확인). |

## 6. 데몬 애플리케이션 설정 (`daemon`)

Aspectran을 백그라운드 데몬 프로세스로 실행할 때의 환경을 정의합니다.

- **`executor`**: 데몬 작업 실행을 위한 스레드 풀 설정을 정의합니다.
    - **`maxThreads`**: 최대 스레드 수를 지정합니다.
- **`polling`**: 데몬의 파일 기반 명령 폴링(polling) 동작을 정의합니다.
    - **`pollingInterval`**: 새 명령 파일이 있는지 확인하는 폴링 간격(밀리초)을 지정합니다.
    - **`maxThreads`**: 폴링된 명령을 실행할 스레드 풀의 최대 스레드 수를 지정합니다.
    - **`requeuable`**: 작업 실패 시 재큐(re-queue) 가능 여부를 설정합니다.
    - **`enabled`**: 파일 폴링 기능의 활성화 여부를 설정합니다 (`true` 또는 `false`).
- **`commands`**: 데몬 환경에서 사용할 명령어 클래스들의 전체 경로를 배열 형태로 등록합니다. 여기에 등록된 명령어만 해당 데몬에서 사용할 수 있습니다.
- **`session`**: 데몬 세션 관리 설정을 정의합니다. 이 설정은 `shell`의 `session` 설정과 동일한 하위 항목을 가집니다.
- **`acceptable`**: 데몬에서 허용(`+`)하거나 거부(`-`)할 Translet 요청 이름 패턴을 위에서 아래로 순차 평가하도록 정의합니다.

#### 데몬 내장 명령어

Aspectran 프레임워크에서 기본으로 제공하는 명령어들이며, 개발자가 직접 명령어를 구현하여 추가할 수도 있습니다. 아래의 내장 명령어를 사용하려면 위 `commands` 배열에 해당 명령어의 전체 클래스 경로를 명시적으로 추가해야 합니다.

| 명령어 | 설명 |
| :--- | :--- |
| `component` | `com.aspectran.daemon.command.builtins.ComponentCommand`<br/>Aspect, Translet, Job 등 컴포넌트의 상세 정보를 조회하거나 상태를 제어합니다. |
| `log` | `com.aspectran.daemon.command.builtins.LogCommand`<br/>런타임 로깅 상태 조회 및 로거/그룹별 로그 레벨을 원격 또는 로컬 명령으로 제어합니다. |
| `invokeAction` | `com.aspectran.daemon.command.builtins.InvokeActionCommand`<br/>지정된 Bean의 메소드를 직접 실행합니다. |
| `translet` | `com.aspectran.daemon.command.builtins.TransletCommand`<br/>등록된 Translet을 실행합니다. |
| `pollingInterval` | `com.aspectran.daemon.command.builtins.PollingIntervalCommand`<br/>파일 기반의 명령어 폴링 간격을 동적으로 변경합니다. |
| `sysinfo` | `com.aspectran.daemon.command.builtins.SysInfoCommand`<br/>JVM 시스템 정보를 출력합니다. |
| `restart` | `com.aspectran.daemon.command.builtins.RestartCommand`<br/>데몬 서비스를 재시작합니다. |
| `quit` | `com.aspectran.daemon.command.builtins.QuitCommand`<br/>데몬을 종료합니다. |
| `jetty` | `com.aspectran.jetty.daemon.command.JettyCommand`<br/>내장된 Jetty 서버를 제어합니다. |
| `netty` | `com.aspectran.netty.daemon.command.NettyCommand`<br/>내장된 Netty 서버를 제어합니다. |
| `undertow` | `com.aspectran.undertow.daemon.command.UndertowCommand`<br/>내장된 Undertow 서버를 제어합니다. |

## 7. 웹 애플리케이션 설정 (`web`)

Aspectran을 웹 애플리케이션으로 실행할 때의 환경을 정의합니다.

- **`uriDecoding`**: URI 디코딩에 사용할 문자 인코딩을 지정합니다.
- **`defaultServletName`**: 정적 리소스 등을 처리할 기본 서블릿의 이름을 지정합니다. `none`으로 설정하면 Aspectran이 처리하지 못한 요청을 기본 서블릿으로 넘기지 않습니다.
- **`trailingSlashRedirect`**: URI 끝에 슬래시(`/`)가 없을 때 자동으로 슬래시를 붙여 리디렉션할지 여부를 설정합니다.
- **`legacyHeadHandling`**: 레거시 시스템과의 호환성을 위해 HEAD 요청을 GET 요청처럼 처리할지 여부를 설정합니다.
- **`proxyAddressForwarding`**: 리버스 프록시(Reverse Proxy) 환경에서 전달되는 `X-Forwarded-*` 헤더들(`X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Forwarded-Port`, `X-Forwarded-Path`)을 인식하여 클라이언트의 원본 IP 주소, 프로토콜, 호스트, 포트 및 경로 정보를 사용할지 여부를 설정합니다.
  > ⚠️ **보안 주의사항 (Header Spoofing / IP Spoofing 위험)**
  > 
  > `proxyAddressForwarding: true`로 설정하면 클라이언트가 전송한 `X-Forwarded-*` 헤더 값을 신뢰하게 됩니다.
  > 
  > Nginx, HAProxy, AWS ALB 등 신뢰할 수 있는 리버스 프록시나 로드 밸런서가 전단에 배치되어 있지 않은 상태에서 이 옵션을 켜면, 외부 악의적 클라이언트가 `X-Forwarded-For` 헤더를 위조(Spoofing)하여 IP 기반 접근 제어(ACL) 및 차단 목록을 우회하거나, `X-Forwarded-Host`/`X-Forwarded-Proto` 헤더를 위조하여 Host 헤더 공격, 캐시 오염, 잘못된 리디렉션 등을 유발할 수 있습니다.
  > 
  > 따라서 **신뢰할 수 있는 프록시 서버가 외부 클라이언트의 `X-Forwarded-*` 헤더를 재작성하거나 적절히 제거하도록 인프라 보안 조치가 완료된 환경에서만 이 옵션을 활성화해야 합니다.**
- **`sse`**: `WebService` 컨텍스트 단위로 `SseEmitterRegistry`가 관리하는 Server-Sent Events(SSE) 동작 설정(`WebSseConfig`)을 정의합니다.
    - **`enabled`**: 자동 `SseEmitter` 추적 및 유휴 하트비트 전송 기능을 활성화할지 여부를 설정합니다(기본값: `true`). `false`로 설정하면 용량 검사 및 레지스트리 등록을 수행하지 않습니다.
    - **`heartbeatInterval`**: 활성 emitter에 하트비트 프레임을 전송하기까지의 유휴 기준 시간(밀리초)을 지정합니다(기본값: `15000`). `0` 이하로 설정하면 자동 하트비트를 비활성화합니다.
    - **`heartbeatComment`**: 하트비트 프레임에 사용할 SSE 주석 텍스트를 지정합니다. 빈 문자열(기본값)은 `:\n\n`을 생성하며, `"ping"`과 같이 지정하면 `:ping\n\n`을 전송합니다.
    - **`defaultTimeout`**: `SseEmitter.getTimeout()`이 `null`일 때 적용할 컨텍스트 기본 emitter 타임아웃(밀리초)을 지정합니다(기본값: 미설정).
    - **`maxEmitters`**: 해당 `WebService` 컨텍스트에서 동시에 허용할 최대 활성 emitter 수를 지정합니다(`0` 이하는 무제한, 기본값: `0`).
    - **`overflowPolicy`**: `maxEmitters` 한도를 초과했을 때 적용할 정책을 지정합니다. `REJECT`(기본값, `IllegalStateException` 발생) 또는 `CLOSE_OLDEST`(가장 오래된 emitter를 완료시켜 축출)를 사용할 수 있습니다.
    - **`asyncHeartbeat`**: 하트비트 쓰기를 가상 스레드를 통해 비동기로 디스패치할지 여부를 설정합니다(기본값: `false`, 단 블로킹 `OutputStream`이 공유 하트비트 스케줄러를 멈추는 것을 방지하기 위해 Servlet 런타임에서는 기본값이 `true`로 동작).
- **`acceptable`**: 웹 환경에서 허용(`+`)하거나 거부(`-`)할 Translet 요청 URL 패턴을 위에서 아래로 순차 평가하도록 정의합니다. `+: /**`는 모든 요청을 허용함을 의미합니다.

## 8. 임베디드 애플리케이션 설정 (`embed`)

Aspectran을 기존 Java 애플리케이션 내부에 라이브러리 형태로 임베드(`aspectran-embed`)하여 실행할 때의 환경을 정의합니다.

- **`session`**: 임베디드 환경의 세션 관리 설정을 정의합니다. `shell` 및 `daemon`의 `session` 설정과 동일한 하위 항목(`SessionManagerConfig`)을 가집니다.
- **`acceptable`**: 임베디드 환경에서 허용(`+`)하거나 거부(`-`)할 Translet 요청 이름 패턴을 정의합니다.

## 9. 전체 설정 예제

다음은 위에서 설명한 모든 섹션을 포함하는 `aspectran-config.apon` 파일의 전체 예제입니다.

```apon
{% raw %}system: {
    properties: {
        aspectran.encryption.password: demo!
        aspectran.encryption.algorithm: PBEWithMD5AndTripleDES
        jboss.threads.eqe.statistics: true
        jboss.threads.eqe.statistics.active-count: true
    }
}
logging: {
    console: false
    level: {
        app.root: debug
        org.apache.ibatis: error
    }
}
context: {
    name: root
    rules: /config/aspectran-rules.xml
    encoding: UTF-8
    resources: [
        /lib/ext
    ]
    scan: [
        app.root
    ]
    profiles: {
        default: [
            dev
        ]
    }
    async: {
        enabled: true
    }
    autoReload: {
        reloadMode: soft
        scanIntervalSeconds: 5
        enabled: false
    }
    singleton: true
}
scheduler: {
    startDelaySeconds: 3
    waitOnShutdown: true
    enabled: false
}
embed: {
    session: {
        enabled: true
    }
    acceptable: {
        +: /**
    }
}
shell: {
    style: {
         primary: GRAY
         secondary: green
         success: cyan
         danger: red
         warning: YELLOW
         info: BLUE
    }
    greetings: (
        |
        |{{WHITE  }}     ___                         __
        |{{CYAN   }}    /   |  ___  ____  ___  ___  / /____   ___  ____
        |{{GREEN  }}   / /| | / __|/ __ |/ _ |/ __|/ __/ __|/ __ |/ __ |
        |{{YELLOW }}  / ___ |(__  ) /_/ /  __/ /  / / / /  / /_/ / / / /
        |{{RED    }} /_/  |_|____/ .___/|___/|___/|__/_/   |__(_(_/ /_/
        |{{gray   }}=========== /_/ =============================================
        |{{MAGENTA}}:: Built with Aspectran :: {{RED}}#{class:com.aspectran.core.AboutMe^version}{{reset}}
        |
        |{{gray   }}To see a list of all built-in commands, type {{GREEN}}help{{reset}}.
        |{{gray   }}To get help for a specific command, type {{GREEN}}command_name -h{{reset}}.
        |{{gray   }}To list all available translets, type {{CYAN}}translet -l{{reset}}.
        |{{gray   }}To run a translet, type {{CYAN}}translet <translet_name>{{gray}} or just {{CYAN}}translet_name{{reset}}.
    )
    prompt: "{{green}}aspectran-demo>{{reset}} "
    commands: [
        com.aspectran.undertow.shell.command.UndertowCommand
        com.aspectran.shell.command.builtins.TransletCommand
        com.aspectran.shell.command.builtins.AspectCommand
        com.aspectran.shell.command.builtins.JobCommand
        com.aspectran.shell.command.builtins.LogCommand
        com.aspectran.shell.command.builtins.PBEncryptCommand
        com.aspectran.shell.command.builtins.PBDecryptCommand
        com.aspectran.shell.command.builtins.SysInfoCommand
        com.aspectran.shell.command.builtins.EchoCommand
        com.aspectran.shell.command.builtins.HistoryCommand
        com.aspectran.shell.command.builtins.ClearCommand
        com.aspectran.shell.command.builtins.VerboseCommand
        com.aspectran.shell.command.builtins.HelpCommand
        com.aspectran.shell.command.builtins.RestartCommand
        com.aspectran.shell.command.builtins.QuitCommand
    ]
    session: {
        routeId: shell
        maxActiveSessions: 1
        maxIdleSeconds: 1800
        scavengingIntervalSeconds: 600
        fileStore: {
            storeDir: /work/_sessions/shell
        }
        enabled: true
    }
    historyFile: /logs/history.log
    verbose: true
    acceptable: {
        -: /**
    }
}
daemon: {
    executor: {
        maxThreads: 5
    }
    polling: {
        pollingInterval: 5000
        requeuable: true
        enabled: true
    }
    commands: [
        com.aspectran.undertow.daemon.command.UndertowCommand
        com.aspectran.daemon.command.builtins.InvokeActionCommand
        com.aspectran.daemon.command.builtins.TransletCommand
        com.aspectran.daemon.command.builtins.ComponentCommand
        com.aspectran.daemon.command.builtins.LogCommand
        com.aspectran.daemon.command.builtins.SysInfoCommand
        com.aspectran.daemon.command.builtins.PollingIntervalCommand
        com.aspectran.daemon.command.builtins.RestartCommand
        com.aspectran.daemon.command.builtins.QuitCommand
    ]
    session: {
        routeId: daemon
        enabled: true
    }
    acceptable: {
        -: /**
    }
}
web: {
    uriDecoding: utf-8
    defaultServletName: none
    trailingSlashRedirect: true
    legacyHeadHandling: true
    proxyAddressForwarding: false
    sse: {
        enabled: true
        heartbeatInterval: 15000
        heartbeatComment: ""
        defaultTimeout: 60000
        maxEmitters: 1000
        overflowPolicy: REJECT
        asyncHeartbeat: false
    }
    acceptable: {
        +: /**
    }
}{% endraw %}
```
