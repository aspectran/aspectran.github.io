---
title: Aspectran 로깅 구성 가이드
subheadline: 핵심 가이드
---

Aspectran은 SLF4J와 Logback을 기반으로 하되, 복잡한 `logback.xml` 보일러플레이트를 작성하지 않고도 `aspectran-config.apon`의 `logging:` 블록만으로 파일 롤링, 콘솔 출력, 스케줄러/액세스 로그 분리, 컨텍스트·경로별 로그 그룹 격리, 그리고 런타임 동적 레벨 제어를 모두 구성할 수 있는 차세대 로깅 아키텍처를 제공합니다.

내부 동작 원리와 SPI 구조에 대한 심층 설명은 [Aspectran 로깅 메커니즘 심층 분석](/ko/docs/mechanisms/aspectran-logging-mechanism/)을 참고하십시오.

## 1. 핵심 설계 철학 및 특징

*   **Zero-XML 선언적 구성**: `aspectran-logging`을 의존성에 추가하면 별도의 `logback.xml`이나 `-Dlogback.configurationFile` 옵션 없이도 `aspectran-config.apon`의 간결한 `logging:` 블록만으로 Logback 전체가 자동 구성됩니다.
*   **부팅 타임 버퍼링 (Boot-Time Buffering)**: 애플리케이션 기동 초기에 아직 `basePath`, `logsDir`, 시스템 속성, 프로필이 확정되기 전 발생하는 로그는 메모리의 유한 링 버퍼(`BootLogBufferAppender`)에 보관되었다가 `DefaultCoreService` 구성 완료 시 최종 경로의 파일 앱펜더로 일괄 리플레이됩니다. 따라서 기본 경로(`app/logs`)에 불필요한 빈 파일이나 폴더가 선행 생성되지 않습니다.
*   **채널별 완전 격리**:
    *   **기본 애플리케이션 로그 (`SIFT`)**: `${logsDir}/${LOGGING_GROUP}.log`
    *   **스케줄러 로그 (`SIFT-SCHEDULER`)**: `${logsDir}/${LOGGING_GROUP}-scheduler.log` (`additivity: false`)
    *   **웹 액세스 로그 (`SIFT-ACCESSLOG`)**: `${logsDir}/${LOGGING_GROUP}-access.log` (`additivity: false`)
    *   스케줄러와 액세스 로그는 기본적으로 상위 `root` 로거로 전파되지 않으므로(`additivity: false`), 콘솔 출력(`CONSOLE`)을 켜더라도 콘솔에는 애플리케이션 로그만 깔끔하게 출력됩니다.
*   **컨텍스트 이름 기반 자동 그룹 분리 & `ThreadLocal` 경량화**: 멀티 컨텍스트 웹 환경이나 `LoggingGroupHelper` 스코프에서 할당(allocation) 없는 `ThreadLocal<String>` 기반으로 로깅 그룹을 관리하며, 비동기 작업(`SimpleAsyncTaskExecutor`)과 Undertow 비동기 액세스 로그까지 그룹 컨텍스트를 안전하게 유지합니다.
*   **표준 Logback XML과의 매끄러운 공존**: `-Dlogback.configurationFile`, 클래스패스의 `logback-test.xml`/`logback.xml`, 또는 `logging.config`로 외부 XML을 지정하는 방식과도 완전히 호환되며, `aspectran-logging`에 내장된 XML 리소스를 `<include resource="..."/>`로 재사용할 수 있습니다.

## 2. `aspectran-config.apon` 빠른 시작 (`logging`)

일반적인 애플리케이션은 대부분 기본 정책(`file`, `scheduler`, `accesslog` 자동 활성화, `10MB` 롤링, `30` 보관, `1GB` 상한, `UTF-8`)으로 충분하므로 `aspectran-config.apon`에 몇 줄만 작성하면 됩니다.

```apon
system: {
    properties: {
        aspectran.properties.encoding: UTF-8
    }
}
logging: {
    console: false
    level: {
        com.example.myapp: debug
        org.apache.ibatis: error
    }
}
context: {
    name: root
    rules: [
        /config/aspectran-rules.xml
    ]
    profiles: {
        default: [
            dev
        ]
    }
}
```

`logging:` 블록은 일반적으로 `system:` 바로 다음에 배치하여 기반 설정을 상단에 모읍니다. 프로젝트 특성상 `logging:` 설정이 매우 길어지는 경우에는 `aspectran-config.apon`의 맨 아래에 두는 것이 가독성에 좋습니다.

운영 환경에서는 `console: false`(또는 생략)로 두어 파일 출력만 유지하고, 개발 중 터미널에서 로그를 직접 확인하고 싶을 때는 `shell.sh --debug` 또는 `daemon.sh --debug` 옵션을 전달하면 `-Daspectran.logging.console=true`가 활성화되어 즉시 콘솔 출력이 켜집니다.

## 3. `logging:` 상세 구성 레퍼런스

`com.aspectran.core.context.config.LoggingConfig`는 다음과 같은 하위 파라미터를 지원합니다.

### 3.1. 최상위 파라미터 (`LoggingConfig`)

| 키 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `config` | String | `null` | 선택적 외부 Logback XML 설정 경로 (`/config/...`, `classpath:...`, `file:...`). 지정 시 시스템 속성과 프로필을 확정한 뒤 1회 로드(`<aspectranProfile>` 지원)하고 `level`/`groups`를 추가 적용 |
| `logsDir` | String | `basePath/logs` | 활성 로그 파일 저장 디렉터리 |
| `archivedLogsDir` | String | `${logsDir}/archived` | 롤링 아카이브 로그 저장 디렉터리 (명시한 경우에만 선행 `mkdirs()` 수행) |
| `charset` | String | `UTF-8` | 로그 인코더 문자 인코딩 (`aspectran.logCharset`과 연동) |
| `defaultGroup` | String | `root` | 활성 로깅 그룹이 없을 때 적용할 기본 그룹명 |
| `console` | Boolean / Object | `false` | 콘솔 출력(`CONSOLE`) 활성화 여부 (`true`/`false` 축약형 또는 상세 블록 지원) |
| `file` | `LoggingFileConfig` | 활성화 | 기본 애플리케이션 롤링 파일 채널(`SIFT`) 설정 |
| `scheduler` | `LoggingChannelConfig` | 활성화 | 스케줄러 전용 채널(`SIFT-SCHEDULER`) 설정 |
| `accesslog` | `LoggingChannelConfig` | 활성화 | 서버 액세스 로그 전용 채널(`SIFT-ACCESSLOG`) 설정 |
| `level` | Map | 내장 기본값 | 로거/패키지명(또는 `"root"`)별 로그 레벨 매핑 |
| `groups` | Map | 비어 있음 | 특정 로깅 그룹(`LOGGING_GROUP`)에 한정된 초기 로그 레벨 오버라이드 |
| `profiles` | Map | 비어 있음 | 활성 프로필(`dev`, `prod` 등) 조건에 따라 병합 적용할 프로파일별 로깅 설정 오버라이드 블록 |

### 3.2. 콘솔 출력 설정 (`console`)

단순 활성화에는 `console: true` / `console: false` 불리언 축약형을 사용하고, 출력 패턴이나 대상 스트림을 바꾸려면 중첩 블록으로 작성합니다.

```apon
logging: {
    console: {
        enabled: true
        target: System.out
        pattern: "%highlight(%-5level) %d{HH:mm:ss.SSS} [%loggingGroup] [%thread] %msg%n"
    }
}
```

*   `enabled`: 콘솔 출력 활성화 여부 (블록 형식으로 작성하고 생략하면 `true`)
*   `target`: 출력 스트림 (`System.out` 또는 `System.err`)
*   `pattern`: 콘솔 출력 패턴 (기본값: `%highlight(%-5level) %d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %msg - %logger{30}.%M\(%line\)%n`)

### 3.3. 기본 파일 출력 설정 (`file`)

기본적으로 모든 일반 로그(`root` 이하)는 `LoggingGroupDiscriminator`를 거치는 `SIFT` 앱펜더에 의해 `${logsDir}/${LOGGING_GROUP}.log`로 기록됩니다.

```apon
logging: {
    file: {
        enabled: true
        maxFileSize: 50MB
        maxHistory: 60
        totalSizeCap: 5GB
        pattern: "%-5level %d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %msg - %logger{30}.%M\(%line\)%n"
        fileNamePattern: "${aspectran.archivedLogsDir}/${LOGGING_GROUP}.%d{yyyy-MM-dd}.%i.log.gz"
    }
}
```

*   `enabled`: 파일 출력 활성화 여부 (기본값: `true`). 콘솔 전용 컨테이너 환경 등에서는 `false`로 끌 수 있습니다.
*   `maxFileSize`: 파일 롤링 크기 임계치 (기본값: `10MB`)
*   `maxHistory`: 아카이브 보존 기간/단위 수 (기본값: `30`)
*   `totalSizeCap`: 아카이브 전체 용량 상한 (기본값: `1GB`)
*   `pattern`: 파일 로그 패턴
*   `fileNamePattern`: 아카이브 롤링 파일 패턴 (`.gz` 또는 `.zip` 확장자를 주면 자동 압축 보관, 내부에서 `${LOGGING_GROUP}` 플레이스홀더 사용 가능)

### 3.4. 전용 채널 설정 (`scheduler`, `accesslog`)

스케줄러 활동 로그와 HTTP 액세스 로그는 일반 로그와 뒤섞이지 않도록 별도의 `SiftingAppender` 채널과 `additivity: false` 정책이 기본 적용됩니다.

```apon
logging: {
    scheduler: {
        enabled: true
        level: debug
        maxFileSize: 20MB
        maxHistory: 14
        additivity: false
    }
    accesslog: {
        enabled: true
        level: info
        loggers: [
            io.undertow.accesslog
            com.aspectran.netty.accesslog
            org.eclipse.jetty.server.RequestLog
        ]
        maxFileSize: 100MB
        maxHistory: 30
        totalSizeCap: 10GB
        additivity: false
    }
}
```

*   **`scheduler` 기본값**: 대상 로거 `com.aspectran.core.scheduler.activity`, 레벨 `DEBUG`, 패턴 `%-5level %d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %msg%n`, `additivity: false`, 출력 파일 `${logsDir}/${LOGGING_GROUP}-scheduler.log`.
*   **`accesslog` 기본값**: 대상 로거 `com.aspectran.netty.accesslog`, `io.undertow.accesslog`, `org.eclipse.jetty.server.RequestLog`, 레벨 `INFO`, 패턴 `%msg%n`, `additivity: false`, 출력 파일 `${logsDir}/${LOGGING_GROUP}-access.log`.
*   `enabled: false`로 지정하면 해당 채널의 앱펜더 및 로거 구성을 생략합니다.

### 3.5. 로거 레벨(`level`) 및 그룹별 오버라이드(`groups`)

```apon
logging: {
    level: {
        root: info
        com.aspectran: info
        org.quartz: info
        org.apache.ibatis: error
        com.example.demo: debug
    }
    groups: {
        jpetstore: {
            com.example.jpetstore.mapper: trace
        }
        petclinic: {
            org.hibernate.SQL: debug
        }
    }
}
```

*   유효 레벨 문자열: `TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR`, `OFF`, `ALL`(`TRACE`로 매핑).
*   상위 로거 상속으로 되돌리려면 `INHERIT`, `INHERITED`, `RESET`, `NULL`을 사용할 수 있습니다.
*   `groups:`에 정의된 규칙은 `LoggingGroupTurboFilter`를 통해 적용되므로, 예를 들어 `jpetstore` 컨텍스트 요청을 처리할 때만 `com.example.jpetstore.mapper`가 `TRACE`로 기록되고 다른 컨텍스트나 `root`에는 영향을 주지 않습니다.

### 3.6. 프로파일별 로깅 오버라이드 (`profiles`)

하나의 `aspectran-config.apon` 파일을 유지하면서도 실행 환경(`dev`, `prod`, `demo` 등)에 따라 로그 레벨이나 콘솔/파일 정책을 다르게 적용하려면 `logging.profiles` 블록을 사용합니다.

```apon
logging: {
    console: false
    level: {
        org.apache.ibatis: error
        com.example.myapp.mapper: error
    }
    profiles: {
        dev: {
            level: {
                com.aspectran: debug
                com.example.myapp: debug
            }
        }
        prod: {
            console: false
            file: {
                maxHistory: 90
            }
            level: {
                root: info
                com.aspectran: info
                com.example.myapp: info
            }
        }
        "(demo, !prod)": {
            console: true
            level: {
                com.aspectran: debug
            }
        }
    }
}
```

*   **프로파일 표현식 지원**: 각 키는 단순 프로파일 이름(`dev`, `prod`)뿐만 아니라 Aspectran 표준 프로필 표현식(`"dev, local"` = OR, `"(demo, !prod)"` = AND + NOT, `"!prod"` = NOT)을 지원하며, `context.profiles` 및 JVM 옵션(`-Daspectran.profiles.active=...`)으로 결정된 활성 프로필에 따라 평가됩니다.
*   **순차 병합 규칙**: 기본 `logging:` 설정을 바탕으로, `profiles:`에 선언된 순서대로 조건이 일치하는 블록을 찾아 명시된 항목만 덮어씁니다.
    *   `console`, `file`, `scheduler`, `accesslog` 블록은 프로파일 내에 명시된 필드(`enabled`, `maxHistory`, `level`, `pattern` 등)만 선택적으로 갱신하고 나머지 기본 설정은 그대로 보존합니다.
    *   `level`과 `groups` 맵은 기존 키를 유지하면서 프로파일에서 지정한 로거/그룹 키를 추가하거나 덮어씁니다.
*   **프로파일 전환 방법**: 예를 들어 `context.profiles.default: [dev]`로 설정해 두면 별도 옵션 없이 실행할 때 `dev` 로깅 설정이 적용되며, 운영 환경에서는 JVM 시작 옵션으로 `-Daspectran.profiles.active=prod`를 전달하면 즉시 `prod` 로깅 설정으로 전환됩니다.

### 3.7. 설정 우선순위 규칙

1.  **JVM 시스템 프로퍼티 (`-D...`)**: `-Daspectran.logsDir`, `-Daspectran.archivedLogsDir`, `-Daspectran.logCharset`, `-Daspectran.logging.console`은 항상 최우선으로 적용됩니다.
2.  **`aspectran-config.apon` 내 `logging:` 설정**: JVM 시스템 프로퍼티로 덮어쓰이지 않은 항목을 적용합니다.
3.  **프레임워크 내장 기본값 (`LoggingDefaults`)**: 생략된 모든 옵션에 표준 기본값을 제공합니다.

> 💡 **`debugMode`와의 역할 분리**\
> 컨텍스트 빌더의 `com.aspectran.core.context.builder.debugMode` 속성은 XML 규칙과 APON 변환 구문을 상호 검증하기 위한 기능이며 로깅 콘솔 출력이나 로그 레벨과는 무관합니다. 실행 스크립트(`shell.sh --debug`, `daemon.sh --debug`)에서 콘솔 로깅을 켜려면 `-Daspectran.logging.console=true` 시스템 프로퍼티를 사용합니다.

## 4. 로깅 그룹 분리 및 비동기 전파 활용

### 4.1. 멀티 웹 컨텍스트 자동 분리 (`ContextBasedLoggingGroupHandler`)
Undertow 기반 서버(`ServletRequestHandlerFactory`)에 여러 웹 컨텍스트(`root`, `jpetstore`, `petclinic`, `console` 등)를 함께 배포하면, 각 `TowServletContext`의 `loggingGroup`, `WebService`의 `context.name`, 또는 `contextPath`를 기준으로 요청 핸들러 체인에 `ContextBasedLoggingGroupHandler`가 자동 장착됩니다.

따라서 일반적인 멀티 컨텍스트 구성에서는 `tow-server.xml`에 `PathBasedLoggingGroupHandlerWrapper`를 반복 작성할 필요 없이 요청 경로에 따라 자동으로 `logs/jpetstore.log`, `logs/petclinic.log`, `logs/jpetstore-access.log` 등으로 분리 기록됩니다.

특정 컨텍스트 내부의 일부 URL만 별도의 그룹(예: `/examples/rest/gs-rest-service/**` → `examples2`)으로 세분화해야 하는 경우에만 `PathBasedLoggingGroupHandlerWrapper`를 선택적으로 추가합니다. `PathBasedLoggingGroupHandler`가 먼저 그룹을 지정하면 `ContextBasedLoggingGroupHandler`는 이를 덮어쓰지 않습니다.

### 4.2. 프로그래밍 방식 제어 (`LoggingGroupHelper`) 및 `%loggingGroup` 패턴
비즈니스 로직, WebSocket 핸들러, 스케줄러, 백그라운드 작업 등에서 특정 로깅 그룹으로 전환하려면 `AutoCloseable` 스코프를 권장합니다.

```java
try (LoggingGroupHelper.Scope scope = LoggingGroupHelper.scope("billing")) {
    logger.info("이 로그는 billing.log에 기록됩니다.");
    processBilling();
} // 블록을 빠져나가면 직전 스레드의 로깅 그룹으로 안전하게 복원됩니다.
```

로그 메시지 포맷 자체에 현재 그룹명을 출력하려면 `aspectran-logging`이 등록하는 `%loggingGroup` 변환자를 사용할 수 있습니다.

```
%-5level %d{yyyy-MM-dd HH:mm:ss.SSS} [%loggingGroup] [%thread] %msg%n
```

### 4.3. 비동기 작업 및 컨텍스트 빌드 구간 자동 전파
*   **컨텍스트 빌드 구간**: `HybridActivityContextBuilder`는 `context.name`이 지정된 경우 규칙 파싱 및 빈 스캔 단계부터 `LoggingGroupHelper.scope(contextName)`을 적용합니다.
*   **비동기 메서드 (`@Async` / `SimpleAsyncTaskExecutor`)**: 작업 제출 시 호출 스레드의 `LoggingGroupHelper.get()` 값을 캡처해 워커 스레드 실행 시 자동 복원하므로 비동기 작업 로그도 호출자의 그룹 파일에 일관되게 기록됩니다.

## 5. Logback XML 기반 구성 및 내장 리소스 재사용

레거시 시스템과의 호환성, 세밀한 커스텀 Logback Appender(DB Appender, Syslog, 커스텀 Filter 등) 사용, 또는 JUnit 단위 테스트 환경(`logback-test.xml`)을 위해 XML 기반 구성도 완벽히 지원합니다.

### 5.1. `aspectran-logging` 내장 XML 리소스 활용
`aspectran-logging` JAR에는 표준 구성을 재사용할 수 있는 4개의 `<included>` XML 리소스가 기본 내장되어 있습니다.

*   `com/aspectran/logging/logback/logback-file.xml`
*   `com/aspectran/logging/logback/logback-console.xml`
*   `com/aspectran/logging/logback/logback-scheduler.xml`
*   `com/aspectran/logging/logback/logback-accesslog.xml` (Netty, Undertow, Jetty 액세스 로거 통합)

이 리소스들은 `${...:-default}` 프로퍼티 치환을 지원하므로, XML 파일 상단에 `<property>`를 선언하여 필요한 값만 재정의할 수 있습니다.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<configuration>

    <property name="LOGGING_ASPECTRAN_LEVEL" value="debug"/>
    <property name="LOGGING_FILE_MAX_SIZE" value="20MB"/>

    <include resource="com/aspectran/logging/logback/logback-file.xml"/>
    <include resource="com/aspectran/logging/logback/logback-scheduler.xml"/>
    <include resource="com/aspectran/logging/logback/logback-accesslog.xml"/>
    <include resource="com/aspectran/logging/logback/logback-console.xml"/>

    <logger name="com.aspectran.daemon.command.polling.DefaultFileCommander" level="trace"/>
    <logger name="com.example.myapp" level="debug"/>

</configuration>
```

#### 재정의 가능한 주요 XML 프로퍼티

| 프로퍼티 | 기본값 | 설명 |
| :--- | :--- | :--- |
| `LOGGING_DEFAULT_GROUP` | `root` | `LoggingGroupDiscriminator` 기본 그룹명 |
| `LOGGING_ROOT_LEVEL` | `info` | `root` 로거 기본 레벨 |
| `LOGGING_ASPECTRAN_LEVEL` | `info` | `com.aspectran` 로거 기본 레벨 |
| `LOGGING_FILE_MAX_SIZE` | `10MB` | 기본/스케줄러/액세스 로그 파일 최대 크기 폴백 |
| `LOGGING_FILE_MAX_HISTORY` | `30` | 아카이브 보존 수 폴백 |
| `LOGGING_FILE_TOTAL_SIZE_CAP` | `1GB` | 전체 아카이브 용량 상한 폴백 |
| `LOGGING_PATTERN` | 표준 패턴 | `SIFT` 파일 로그 레이아웃 패턴 |
| `LOGGING_CONSOLE_PATTERN` | 하이라이트 패턴 | `CONSOLE` 로그 레이아웃 패턴 |
| `LOGGING_SCHEDULER_LEVEL` / `_MAX_SIZE` / `_MAX_HISTORY` / `_TOTAL_SIZE_CAP` / `_PATTERN` / `_ADDITIVITY` | `debug` / 폴백 / `false` | 스케줄러 채널 개별 재정의 |
| `LOGGING_ACCESSLOG_LEVEL` / `_MAX_SIZE` / `_MAX_HISTORY` / `_TOTAL_SIZE_CAP` / `_PATTERN` / `_ADDITIVITY` | `info` / 폴백 / `false` | 액세스 로그 채널 개별 재정의 |
| `aspectran.logsDir` / `aspectran.archivedLogsDir` / `aspectran.logCharset` | `basePath/logs` / `${logsDir}/archived` / `UTF-8` | 경로 및 인코딩 (시스템 프로퍼티 또는 `aspectran-config.apon` 연동) |

### 5.2. `logging.config` 지정 vs 표준 Logback 탐색 (`logback.xml`, `logback-test.xml`)
*   **`logging.config` 사용 (권장 XML 방식)**: `-Dlogback.configurationFile` 대신 `aspectran-config.apon`의 `logging.config`에 XML 경로를 지정하면, Aspectran이 `system.properties`, `aspectran.logsDir`, 활성 프로필, `logging.*` 속성을 모두 확정한 뒤 부팅 버퍼를 유지한 상태에서 XML을 단 한 번 로드합니다.
    *   **`<aspectranProfile name="...">` 조건부 블록**: 외부 XML 및 `<include>`로 불러온 XML 내부에서 `<aspectranProfile name="...">` 태그를 사용해 활성 프로필에 따라 `<property>`, `<appender>`, `<logger>`, `<root>`, `<include>` 구성을 선택적으로 활성화할 수 있습니다. `name` 속성에는 `"dev"`, `"prod"`, `"dev, local"`, `"(demo, dev)"`, `"!prod"` 등 Aspectran 표준 프로필 표현식을 그대로 사용할 수 있습니다.
    *   **프로파일 컨텍스트 프로퍼티**: 외부 XML 실행 시 `ASPECTRAN_PROFILES_BASE`, `ASPECTRAN_PROFILES_DEFAULT`, `ASPECTRAN_PROFILES_ACTIVE` 프로퍼티가 자동으로 등록되므로 XML 내 `${...}` 치환에도 활용할 수 있습니다.
*   **표준 Logback 자동 탐색 (`-Dlogback.configurationFile`, `logback-test.xml`, `logback.xml`)**: JVM 시작 시 해당 XML 파일이 감지되면 `AspectranLogbackConfigurator`가 기본 Joran 구성에 제어권을 양보하고, 이후 `DefaultCoreService` 부트스트랩 시 기존 앱펜더를 유지한 채 활성 프로파일이 반영된 `logging.level`과 `logging.groups`만 추가 적용합니다.
*   **단위 테스트 환경 (`src/test/resources/logback-test.xml`)**: `DefaultCoreService`를 거치지 않고 `HybridActivityContextBuilder`나 개별 빈만 직접 테스트하는 JUnit 테스트에서는 콘솔 전용인 `<include resource="com/aspectran/logging/logback/logback-console.xml"/>`만 포함하거나, 통합 개발환경과 동일하게 4개 리소스를 모두 조합하여 사용할 수 있습니다.

```xml
<!-- logging.config로 지정된 외부 XML에서 <aspectranProfile> 사용 예 -->
<configuration>
    <aspectranProfile name="dev">
        <property name="LOGGING_ASPECTRAN_LEVEL" value="debug"/>
        <include resource="com/aspectran/logging/logback/logback-console.xml"/>
    </aspectranProfile>
    <aspectranProfile name="prod">
        <property name="LOGGING_ASPECTRAN_LEVEL" value="info"/>
    </aspectranProfile>
    <include resource="com/aspectran/logging/logback/logback-file.xml"/>
</configuration>
```

## 6. 런타임 동적 로그 제어 및 운영 통합

애플리케이션을 재시작하지 않고도 현재 로깅 구성을 진단하고 특정 로거나 특정 로깅 그룹의 레벨을 즉시 변경할 수 있습니다.

### 6.1. Shell 내장 명령어 (`log`)
`aspectran-config.apon`의 `shell.commands`에 `com.aspectran.shell.command.builtins.LogCommand`를 등록하면 대화형 셸에서 `log` 명령을 사용할 수 있습니다.

```text
# 현재 로깅 엔진 모드(PROGRAMMATIC / EXTERNAL_XML), 경로, 활성 앱펜더, 부팅 리플레이 건수 조회
aspectran> log status

# 레벨이 명시적으로 설정되었거나 초기 기준 레벨이 있는 로거 목록 및 필터 조회 (list-all, --list-all 또는 -la 사용 시 전체 상속 로거 포함)
aspectran> log list
aspectran> log -l com.example
aspectran> log list-all com.example
aspectran> log -la com.example
aspectran> log --list-all com.example

# 특정 로거 상세 조회(Initial / Configured / Effective 레벨), 런타임 변경, 상속 전환(inherit), 초기값 복원(reset)
aspectran> log get com.example.myapp
aspectran> log set com.example.myapp trace
aspectran> log set com.example.myapp inherit
aspectran> log reset com.example.myapp

# 특정 로깅 그룹(LOGGING_GROUP)만 집중 디버깅 / 해제
aspectran> log group list
aspectran> log group set jpetstore com.example.jpetstore debug
aspectran> log group reset jpetstore
aspectran> log group reset
```

### 6.2. Daemon 내장 명령어 (`LogCommand`) 및 Java SPI (`LoggingContextManager`)
`daemon.commands`에 `com.aspectran.daemon.command.builtins.LogCommand`를 등록하면 파일 커맨더(`.apon`)나 원격 관리 인터페이스를 통해 JSON 또는 텍스트 형식으로 동일한 조회·제어(`status`, `list`, `get`, `set`, `reset`, `group-list`, `group-set`, `group-reset`)를 수행할 수 있습니다. JSON 응답의 각 로거 항목에는 `initialLevel`, `configuredLevel`, `effectiveLevel`이 함께 포함됩니다.

애플리케이션 코드 내부에서 직접 런타임 로깅 상태를 조회하거나 변경해야 하는 경우에는 `LoggingContextManagerSupport.find(...)`를 통해 `LoggingContextManager` SPI를 획득해 사용할 수 있습니다. `setLoggerLevel(loggerName, "INHERIT")`는 상위 로거로부터 상속받도록 명시적 레벨을 해제하며, `resetLoggerLevel(loggerName)`은 부팅 시 캡처된 초기 설정 레벨(`initialLevel`)이 있으면 해당 값으로 복원하고 없으면 상속 상태로 되돌립니다.

### 6.3. Aspectow Console 통합 (Framework Logging Manager)
Aspectow 기반 클러스터 운영 환경에서는 `aspectow-node`의 `LoggingControlService`와 `aspectow-console`의 **Framework Logging (`/framework/logging`)** 화면이 `LoggingContextManager`와 연동됩니다.

*   애플리케이션 그룹별로 대표 활성 노드에서 로깅 상태를 조회하며, 해당 그룹 전체 노드(`group`)에 일괄 동기화하거나 특정 단일 노드(`node`)만 선택해 로거 레벨을 동적으로 변경·상속 전환(`INHERIT`)·초기값 복원(`Reset`)할 수 있습니다.
*   각 로거의 `Initial`·`Configured`·`Effective` 레벨을 나란히 비교할 수 있으며, 초기 설정에서 변경된 항목은 **`Modified`** 배지로 강조 표시됩니다.
*   **Group Overrides** 패널을 통해 운영 중인 서비스 전체에 영향을 주지 않고 특정 `LOGGING_GROUP`(컨텍스트/테넌트)에 대해서만 정밀 트레이싱 레벨을 즉시 적용하거나 해제할 수 있습니다.
