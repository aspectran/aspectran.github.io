---
title: "Aspectran 로깅 메커니즘 심층 분석"
subheadline: 메커니즘
---

Aspectran은 단일 서버 프로세스 내에서 다양한 애플리케이션 모듈, REST API 경로, 백그라운드 스케줄러 등이 독립적인 로그 파일을 유지할 수 있도록 정교하고 강력한 로깅 아키텍처를 제공합니다. 본 문서는 Aspectran의 로깅 추상화 기반, 부팅 타임 버퍼링(Boot-Time Buffering) 및 단일 패스 프로그래밍 조립 엔진, 경량 `ThreadLocal<String>` 기반의 `LoggingGroupHelper`와 `LoggingGroupDiscriminator`, `LoggingGroupTurboFilter`, 그리고 Netty, Undertow, Jetty 등 다중 서버 엔진과 결합된 동적 로깅 그룹(Logging Group) 분리 메커니즘을 심층 분석합니다. (사용자 관점의 설정 및 운영 방법은 [Aspectran 로깅 구성 가이드](/ko/docs/guides/aspectran-logging/)를 참고하십시오.)

## 1. 표준 로깅 기술 채택: SLF4J와 Logback

Aspectran은 로깅 추상화 라이브러리로 **SLF4J (Simple Logging Facade for Java)**를 사용하며, 기본 구현체로는 **Logback**을 채택하고 있습니다. 이를 통해 애플리케이션 코드가 특정 로깅 구현체에 직접 결합되지 않도록 방지하고, 타사 라이브러리들이 사용하는 다양한 로깅 API를 단일 통로로 일원화합니다.

### 1.1. 통합 브릿지 의존성 구성 (`aspectran-logging`)
`aspectran-logging` 모듈은 Logback 핵심 라이브러리와 함께 주요 레거시 로깅 프레임워크에 대한 SLF4J 리다이렉션 브릿지들을 기본 내장하고 있습니다:

```xml
<dependencies>
    <dependency>
        <groupId>${project.groupId}</groupId>
        <artifactId>aspectran-core</artifactId>
        <version>${project.version}</version>
    </dependency>
    <dependency>
        <groupId>ch.qos.logback</groupId>
        <artifactId>logback-classic</artifactId>
        <version>${logback.version}</version>
    </dependency>
    <!-- 타 로깅 프레임워크의 로그를 SLF4J로 전달하는 브릿지 라이브러리들 -->
    <dependency>
        <groupId>org.slf4j</groupId>
        <artifactId>jcl-over-slf4j</artifactId>
        <version>${slf4j.version}</version>
        <scope>runtime</scope>
    </dependency>
    <dependency>
        <groupId>org.slf4j</groupId>
        <artifactId>jul-to-slf4j</artifactId>
        <version>${slf4j.version}</version>
        <scope>runtime</scope>
    </dependency>
    <dependency>
        <groupId>org.slf4j</groupId>
        <artifactId>log4j-over-slf4j</artifactId>
        <version>${slf4j.version}</version>
        <scope>runtime</scope>
    </dependency>
    <dependency>
        <groupId>org.apache.logging.log4j</groupId>
        <artifactId>log4j-to-slf4j</artifactId>
        <version>${log4j-to-slf4j.version}</version>
        <scope>runtime</scope>
    </dependency>
</dependencies>
```

이 구성 덕분에 Spring, Apache Commons, Java Util Logging, Log4j 1/2 등을 사용하는 서드파티 라이브러리의 로그까지 Aspectran의 통합 로깅 정책에 따라 일관되게 제어됩니다.

## 2. 핵심 분별 엔진: `LoggingGroupDiscriminator`

Aspectran 로깅 시스템의 핵심 혁신은 `com.aspectran.logging.LoggingGroupDiscriminator` 클래스입니다. 이 클래스는 Logback의 `Discriminator`(구분자) 인터페이스를 구현하여, 로그 이벤트가 발생하는 순간 해당 이벤트가 어떤 논리적인 **로깅 그룹(Logging Group)**에 속하는지를 동적으로 판별합니다.

### 2.1. 그룹명 결정 우선순위 메커니즘
`LoggingGroupDiscriminator`는 로그 이벤트가 들어올 때 다음 4단계 우선순위에 따라 그룹명을 결정합니다:

1.  **`LoggingGroupHelper.get()` (`ThreadLocal<String>`) - 최우선 순위**:
    *   `com.aspectran.utils.logging.LoggingGroupHelper`가 직접 관리하는 전용 `ThreadLocal<String>`에서 현재 스레드에 바인딩된 로깅 그룹 이름을 즉시 조회합니다.
    *   매 요청이나 비동기 복원마다 SLF4J MDC 내부 `HashMap`을 복사(`Copy-on-Write`)하지 않는 **Zero-Allocation** 조회 경로이므로 고성능 웹/비동기 파이프라인에서 병목이 발생하지 않습니다.
2.  **외부 SLF4J MDC (`LOGGING_GROUP`) - 폴백(Fallback) 순위**:
    *   전용 `ThreadLocal`에 값이 없는 경우에만 로그 이벤트의 MDC 맵(`event.getMDCPropertyMap().get(key)`)에서 `LOGGING_GROUP` 키 값을 폴백으로 조회합니다. 이는 서드파티 라이브러리나 외부 XML 기반 MDC 연동과의 하위 호환성을 보장합니다.
3.  **`ActivityContext` 이름**:
    *   앞선 두 단계에서 그룹명을 찾지 못했다면 `CoreServiceHolder.acquire()`를 통해 현재 스레드에 연관된 `CoreService`의 `ActivityContext.getName()`을 그룹명으로 채택합니다.
    *   단일 JVM 프로세스 내에서 여러 개의 Aspectran 컨텍스트가 독립 구동될 때 별도 지정 없이도 컨텍스트 단위 분리가 이루어집니다.
4.  **설정 기본값 (`defaultValue`)**:
    *   위의 세 조건에서 그룹명을 찾지 못하면, `LoggingConfig.defaultGroup` 또는 Logback 설정에 지정된 기본값(`root`)을 최종 그룹명으로 사용합니다.

동일한 4단계 우선순위 로직은 Logback 패턴 컨버터(`com.aspectran.logging.logback.LoggingGroupConverter`, 패턴 토큰 `%loggingGroup` 및 기본값 지정 `%loggingGroup{defaultGrp}`)에도 그대로 적용되어, `%X{LOGGING_GROUP}` 대신 경량으로 로그 패턴 내에 그룹명을 출력할 수 있습니다.

### 2.2. 경량 스레드-로컬 컨텍스트 헬퍼: `LoggingGroupHelper`
애플리케이션이나 프레임워크 내부에서 중첩 안전하고 할당(allocation) 없이 로깅 그룹을 제어할 수 있도록 `com.aspectran.utils.logging.LoggingGroupHelper` 유틸리티를 제공합니다.

*   **중첩 안전한 `Scope` API (`AutoCloseable`)**: try-with-resources 블록 진입 시 직전의 그룹 값을 내부에 백업하고 종료(`close()`) 시 정확히 이전 상태로 복원하므로, 하위 작업에서 일시적으로 다른 로깅 그룹을 사용하더라도 상위 작업의 로깅 그룹이 유실되지 않습니다.

```java
// 권장 방식: try-with-resources 기반 중첩 안전한 Scope 제어
try (LoggingGroupHelper.Scope scope = LoggingGroupHelper.scope("petclinic")) {
    // 해당 블록 내에서 발생하는 모든 로그는 petclinic.log로 격리 기록됨
    doBusinessLogic();
} // 블록 종료 시 직전에 활성 상태였던 로깅 그룹으로 자동 복원

// 명시적 set/clear 방식 (비동기 완료 콜백 등)
try {
    LoggingGroupHelper.set("petclinic");
    doBusinessLogic();
} finally {
    LoggingGroupHelper.clear();
}
```

> 💡 **MDC 대비 성능 이점**: 과거 버전의 `LoggingGroupHelper`는 `MDC.put()`/`MDC.remove()`를 직접 호출하여 비동기 작업 복원 시 빈번한 `HashMap` 복제 오버헤드가 있었으나, 현재는 단일 `ThreadLocal<String>` 참조 교체만으로 동작하여 Undertow 등 비동기 서버에서 요청당 여러 차례 스레드 컨텍스트를 전환해도 추가 힙 할당이 발생하지 않습니다.

### 2.3. 컨텍스트 빌드 구간 및 비동기 작업(`SimpleAsyncTaskExecutor`) 전파
*   **컨텍스트 빌드 단계 격리 (`HybridActivityContextBuilder.doBuild()`)**:
    *   `ActivityContext`가 아직 생성되어 `CoreServiceHolder`에 등록되기 전인 규칙 파싱 및 컴포넌트 스캔 단계에서도, 확정된 `contextName`으로 `LoggingGroupHelper.scope(contextName)`을 감싸 초기 부트스트랩 로그까지 해당 컨텍스트 그룹 로그 파일에 정확히 기록되도록 보장합니다.
*   **비동기 메서드 및 작업 전파 (`SimpleAsyncTaskExecutor`)**:
    *   `@Async` 등을 실행하는 `SimpleAsyncTaskExecutor.execute()`는 작업 제출 시점에 호출 스레드의 `LoggingGroupHelper.get()` 값을 캡처하고, 워커 스레드에서 `task`를 실행할 때 `try (LoggingGroupHelper.Scope ignored = LoggingGroupHelper.scope(loggingGroup))`로 감싸 실행합니다. 덕분에 비동기 작업에서 발생하는 로그도 호출자의 로깅 그룹 파일로 일관되게 라우팅됩니다.

## 3. Boot-Time Buffering 및 Single-Pass Logback 구성 엔진

Aspectran은 `logback.xml`이나 `-Dlogback.configurationFile` 없이도 `aspectran-config.apon`의 `logging:` 선언만으로 Logback 전체 구성을 구동하는 **부팅 타임 버퍼링(Boot-Time Buffering) + 단일 패스 커밋 엔진**을 내장하고 있습니다. 이를 통해 JVM 기동 극초반의 SLF4J 초기화 시점에 임시 경로에 빈 로그 파일이 생성되거나 `reset()` 다중 호출로 로그가 유실되는 문제를 원천적으로 차단합니다.

### 3.1. `aspectran-core` SPI 분리 설계 (`com.aspectran.core.context.logging`)
`aspectran-core` 모듈은 Logback 클래스에 직접 의존하지 않고도 부트스트랩과 런타임 제어를 수행하기 위해 `ServiceLoader` 기반의 두 가지 SPI를 정의합니다:

*   **`LoggingConfigurator`**: `DefaultCoreService.configure()`에서 `system.properties`, `logsDir`, `EnvironmentProfiles`, `LoggingConfig`가 모두 확정된 직후 `LoggingConfiguratorSupport.configure(...)`를 통해 호출되며, 실제 로깅 백엔드를 단일 패스로 구성합니다. 이때 `AbstractActivityContextBuilder`가 `resolveContextName()` 기준으로 `getOrCreateEnvironmentProfiles()`를 통해 `EnvironmentProfiles`를 한 번만 생성·보관하고 `HybridActivityContextBuilder.doBuild()`에서 `consumeEnvironmentProfiles()`로 동일 인스턴스를 소비합니다. 또한 `CoreService`로 관리되거나 `configure(ContextConfig)`로 설정된 빌더에서는 `setBaseProfiles`/`setDefaultProfiles`/`setActiveProfiles` 직접 호출을 `IllegalStateException`으로 차단(단독 빌드 모드에서만 허용)함으로써, 로깅 설정 단계와 컨텍스트 빌드 단계가 항상 동일한 프로필 상태를 공유하도록 보장합니다.
*   **`LoggingContextManager`**: Shell/Daemon 내장 명령(`LogCommand`)이나 Aspectow 관리 모듈(`LoggingControlService`, `LoggingActivity`)이 백엔드 구현에 종속되지 않고 런타임 로거 조회, 레벨 변경, 그룹별 오버라이드 및 엔진 상태(`LoggingStatus`, `LoggerInfo`)를 제어할 수 있게 해주는 런타임 관리 SPI입니다.

### 3.2. `AspectranLogbackConfigurator`와 `BootLogBufferAppender` 동작 흐름
1.  **초기 바인딩 탐지 (`AspectranLogbackConfigurator`)**:
    *   `META-INF/services/ch.qos.logback.classic.spi.Configurator`로 등록되며 `@ConfiguratorRank(ConfiguratorRank.CUSTOM_NORMAL_PRIORITY)`를 갖습니다.
    *   `ContextInitializer.autoConfig`에 의해 호출될 때 먼저 표준 XML 설정(`-Dlogback.configurationFile`, `-Dlogback.modelConfigurationFile`, 클래스패스의 `logback-test.xml` 또는 `logback.xml`) 존재 여부를 검사(`hasStandardLogbackConfig`)합니다.
    *   표준 XML이 존재하면 `ExecutionStatus.INVOKE_NEXT_IF_ANY`를 반환하여 Logback 기본 `DefaultJoranConfigurator`에 제어권을 양보합니다.
    *   표준 XML이 없는 Zero-XML 환경에서는 `root` 로거 레벨을 `Level.TRACE`로 열어두고 **`BootLogBufferAppender`**만 장착한 뒤 `ExecutionStatus.DO_NOT_INVOKE_NEXT_IF_ANY`를 반환하여 파일 앱펜더의 조기 생성을 방지합니다.
    *   이때 `-Daspectran.logging.console=true` 시스템 프로퍼티가 지정되어 있으면 임시 콘솔 앱펜더(`ASPECTRAN-BOOT-CONSOLE`, `ThresholdFilter=DEBUG`)를 함께 연결해 부팅 과정의 로그를 즉시 화면에 출력합니다.
2.  **유한 링 버퍼 적재 및 Safety Flush (`BootLogBufferAppender`)**:
    *   부팅 도중 발생한 `ILoggingEvent`에 `prepareForDeferredProcessing()`을 호출해 스레드명·MDC·파라미터 등을 스냅샷으로 고정하고, 발생 순간의 `LoggingGroupHelper.get()` 그룹명과 함께 최대 `10,000`건(`DEFAULT_MAX_CAPACITY`) 규모의 메모리 링 버퍼에 저장합니다.
    *   만약 `DefaultCoreService.configure()`에 도달하기 전에 치명적 오류로 JVM이 비정상 종료되면, 등록된 `ShutdownHook`(`aspectran-boot-log-flush`)이 미플러시 이벤트를 `System.err`로 안전하게 배출(Safety Flush)하여 부팅 실패 원인 로그가 증발하지 않도록 보호합니다.
3.  **Single-Pass Commit 및 Replay (`LogbackLoggingConfigurator`)**:
    *   설정 적용에 앞서 `loggingConfig.resolve(profiles)`를 호출해 `logging.profiles` 블록 중 활성 `EnvironmentProfiles`와 일치하는 프로파일 오버라이드를 선언 순서대로 기본 `LoggingConfig`에 병합합니다.
    *   **Zero-XML 모드 (`PROGRAMMATIC`)**: `BootLogBufferAppender`를 드레인(drain)·중지하고 `LogbackAppenderFactory.configure(loggerContext, loggingConfig)`로 `SIFT`, `CONSOLE`, `SIFT-SCHEDULER`, `SIFT-ACCESSLOG`, 패키지 레벨, `LoggingGroupTurboFilter`를 **단 한 번** 조립한 뒤 버퍼 이벤트를 저장 시점의 `LoggingGroupHelper.scope(group)`으로 감싸 리플레이합니다. (`BOOT_CONSOLE`이 이미 출력한 경우 리플레이 동안만 `CONSOLE`을 잠시 분리하여 콘솔 중복 출력을 방지합니다.)
    *   **외부 XML 지정 모드 (`logging.config` → `EXTERNAL_XML`)**: 확정된 `aspectran.logsDir`, `logging.*` 및 `ASPECTRAN_PROFILES_BASE`/`_DEFAULT`/`_ACTIVE` 컨텍스트 프로퍼티(`applyXmlProperties`)와 함께 **`AspectranJoranConfigurator`**를 **단 1회** 실행한 뒤 `logging.level`/`logging.groups`를 오버라이드하고 버퍼를 리플레이합니다.
        *   `AspectranJoranConfigurator`는 `AspectranProfileAction` → `AspectranProfileModel` → `AspectranProfileModelHandler`를 Logback 1단계(`ProcessingPhase.FIRST`, `sealModelFilters` 이전 등록) 모델 핸들러로 연결하고 `SimpleRuleStore.addTransparentPathPart("aspectranProfile")`로 투명 경로를 구성하며, `makeAnotherInstance()`로 `<include>` 하위 XML까지 `<aspectranProfile name="...">` 조건부 블록 평가를 전파합니다.
    *   **표준 XML 공존 모드 (`-Dlogback.configurationFile`, `logback-test.xml`, `logback.xml`)**: 기존 XML로 생성된 앱펜더 구성을 그대로 보존하면서 프로파일이 해석된 `logging.level` 및 `logging.groups`만 추가 적용합니다.
    *   **자식/파생 서비스 경계 정책 (`rootService == false`)**: JVM 전역 자원인 `LoggerContext`의 앱펜더를 리셋하지 않고 `mergeChildConfiguration()`을 통해 프로파일이 해석된 비중복 패키지 레벨과 `groups` 규칙만 안전하게 병합합니다.

## 4. Logback `SiftingAppender` 기반의 동적 로그 분리 및 내장 리소스 원리

`LoggingGroupDiscriminator`는 Logback의 `SiftingAppender`와 결합될 때 강력한 시너지를 발휘합니다. `SiftingAppender`는 구분자가 반환한 그룹명에 따라 동적으로 새로운 하위 Appender를 메모리에 생성하고 로그 이벤트를 라우팅합니다.

### 4.1. Zero-XML 조립기 (`LogbackAppenderFactory`)와 내장 XML 리소스
*   **프로그래밍 방식 조립 (`LogbackAppenderFactory`)**: XML 없이도 `SIFT`(애플리케이션 로그), `CONSOLE`(선택적 콘솔 로그), `SIFT-SCHEDULER`(스케줄러 채널, `additivity=false`), `SIFT-ACCESSLOG`(Netty `com.aspectran.netty.accesslog` + Undertow `io.undertow.accesslog` + Jetty `org.eclipse.jetty.server.RequestLog`, `additivity=false`)를 표준 기본값(`LoggingDefaults`: `10MB`, `30`일, `1GB`, `UTF-8`)으로 조립합니다.
*   **표준 포함용 XML 리소스 (`aspectran-logging` 내장)**: XML 기반 구성(`logback-test.xml` 또는 `logging.config`)이 필요한 경우에도 보일러플레이트 없이 `<include resource="com/aspectran/logging/logback/logback-file.xml"/>`, `logback-scheduler.xml`, `logback-accesslog.xml`, `logback-console.xml`을 조합해 재사용할 수 있으며 `${LOGGING_*}` 프로퍼티로 세부 항목을 재정의할 수 있습니다.

### 4.2. `logback-file.xml` 표준 구조 예제

```xml
<?xml version="1.0" encoding="UTF-8"?>
<included>

    <appender name="SIFT" class="ch.qos.logback.classic.sift.SiftingAppender">
        <!-- 1. LoggingGroupDiscriminator를 통해 로깅 그룹 키 추출 -->
        <discriminator class="com.aspectran.logging.LoggingGroupDiscriminator">
            <key>LOGGING_GROUP</key>
            <defaultValue>${LOGGING_DEFAULT_GROUP:-root}</defaultValue>
        </discriminator>
        <sift>
            <!-- 2. 식별된 그룹명(${LOGGING_GROUP})에 따라 롤링 파일 Appender 동적 생성 -->
            <appender name="FILE-${LOGGING_GROUP}" class="ch.qos.logback.core.rolling.RollingFileAppender">
                <!-- 3. 그룹별로 분리된 로그 파일 경로 -->
                <file>${aspectran.logsDir:-${aspectran.basePath:-app}/logs}/${LOGGING_GROUP}.log</file>
                <rollingPolicy class="ch.qos.logback.core.rolling.SizeAndTimeBasedRollingPolicy">
                    <fileNamePattern>${aspectran.archivedLogsDir:-${aspectran.logsDir:-${aspectran.basePath:-app}/logs}/archived}/${LOGGING_GROUP}.%d{yyyy-MM-dd}.%i.log</fileNamePattern>
                    <maxFileSize>${LOGGING_FILE_MAX_SIZE:-10MB}</maxFileSize>
                    <maxHistory>${LOGGING_FILE_MAX_HISTORY:-30}</maxHistory>
                    <totalSizeCap>${LOGGING_FILE_TOTAL_SIZE_CAP:-1GB}</totalSizeCap>
                </rollingPolicy>
                <encoder class="ch.qos.logback.classic.encoder.PatternLayoutEncoder">
                    <charset>${aspectran.logCharset:-UTF-8}</charset>
                    <pattern>${LOGGING_PATTERN:-%-5level %d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %msg - %logger{30}.%M\(%line\)%n}</pattern>
                </encoder>
            </appender>
        </sift>
    </appender>

    <root level="${LOGGING_ROOT_LEVEL:-info}">
        <appender-ref ref="SIFT"/>
    </root>

    <logger name="com.aspectran" level="${LOGGING_ASPECTRAN_LEVEL:-info}"/>
    <logger name="org.quartz" level="info"/>
    <logger name="org.apache.ibatis" level="error"/>

</included>
```

새로운 로깅 그룹(예: `petclinic`, `jpetstore`)이 감지되면 사전 정의 없이도 런타임에 즉시 `logs/petclinic.log`, `logs/jpetstore.log` 파일이 생성되고 각각 독립된 파일 로테이션 정책이 적용됩니다.

## 5. 유연한 경로 및 캐릭터셋 구성 전략

운영 환경에 따라 로그 파일을 애플리케이션 루트(`basePath`) 외부에 보관해야 하거나 별도의 고속 스토리지 볼륨에 마운트해야 할 수 있습니다. Aspectran은 시스템 프로퍼티, `aspectran-config.apon`의 `logging:` 설정, 그리고 중첩 Fallback 패턴을 통해 유연한 경로 구성을 지원합니다.

*   **시스템 프로퍼티 및 `LoggingConfig` 연계**:
    *   `aspectran.logsDir` (`logging.logsDir`): 활성 로그가 기록될 디렉토리 (기본값: `basePath/logs`).
    *   `aspectran.archivedLogsDir` (`logging.archivedLogsDir`): 일자별/용량별로 로테이션된 압축 아카이브 로그 디렉토리. 명시하지 않으면 `${logsDir}/archived` 기본 경로가 계산되어 등록되되, 불필요한 빈 디렉터리 선행 생성을 막기 위해 명시적으로 지정된 경우에만 초기화 시 `mkdirs()`를 수행합니다.
    *   `aspectran.logCharset` (`logging.charset`): 로그 인코딩 캐릭터셋 (기본값: UTF-8).
    *   `aspectran.logging.console` (`logging.console`): 콘솔 출력 활성화 플래그 (부팅 버퍼링 단계부터 즉시 반영).
*   **중첩 Fallback 표현식**:
    `${aspectran.logsDir:-${aspectran.basePath:-app}/logs}`
    1.  시스템 프로퍼티 `aspectran.logsDir`이 명시되어 있으면 해당 절대/상대 경로를 최우선 사용합니다.
    2.  설정되지 않은 경우 `${aspectran.basePath}` 하위의 `/logs` 디렉토리를 사용합니다.
    3.  `basePath`조차 지정되지 않은 경우 `app/logs` 디렉토리를 기본값으로 안전하게 채택합니다.

## 6. 그룹별 동적 로그 레벨 제어 (`LoggingGroupTurboFilter`)

단일 JVM 내에 여러 컨텍스트나 테넌트가 공존할 때, 전역 로거 레벨을 `DEBUG`로 높이면 무관한 다른 그룹의 로그 파일까지 방대해지는 문제가 발생합니다. Aspectran은 특정 `LOGGING_GROUP`에 한정해서만 로그 레벨을 정밀 제어할 수 있는 Logback `TurboFilter`(`com.aspectran.logging.logback.LoggingGroupTurboFilter`)를 제공합니다.

*   **해결 구조**: `ConcurrentMap<String, ConcurrentMap<String, Level>>` 구조로 그룹명 → 로거/패키지 → `Level` 오버라이드 테이블을 유지하며, 로거 계층(정확한 로거명 및 상위 패키지 접두사)을 따라 가장 구체적인 오버라이드 레벨을 탐색합니다.
*   **Zero-Overhead Fast-Path**: 등록된 그룹 오버라이드가 하나도 없을 때는 `decide(...)` 진입 즉시 `FilterReply.NEUTRAL`을 반환하므로, 일반 운영 시의 핫패스 성능 오버헤드가 사실상 0에 가깝습니다.
*   **초기 선언 및 런타임 제어**: `aspectran-config.apon`의 `logging.groups` 블록으로 초기 규칙을 선언하거나, 운영 중 Shell/Daemon의 `log group set` 명령 및 Aspectow Console의 Logging Manager UI에서 무중단으로 변경·초기화할 수 있습니다.

## 7. 다중 서버 엔진별 컨텍스트 및 경로 기반 로깅 그룹 연동

단일 서버 인스턴스에서 다수의 컨텍스트 또는 마이크로서비스 모듈(`jpetstore`, `petclinic`, `todos` 등)을 호스팅할 때, 유입되는 HTTP 요청의 배포 컨텍스트 이름 또는 URI 경로 패턴을 분석하여 로그를 물리적으로 분리 기록하는 전용 핸들러를 제공합니다.

### 7.1. Undertow 환경: 컨텍스트 이름 자동 분리(`ContextBasedLoggingGroupHandler`) 및 비동기 안전성
Undertow 기반의 `ServletRequestHandlerFactory`는 배포되는 각 `TowServletContext`의 `loggingGroup`, `WebService` 컨텍스트 이름(`contextName`), 또는 `contextPath`로부터 그룹명을 자동 해석하고, 전체 요청 핸들러 체인에 **`ContextBasedLoggingGroupHandler`**를 자동으로 연결합니다.

*   **우선순위 및 `PathBasedLoggingGroupHandlerWrapper`와의 협력**:
    *   `PathBasedLoggingGroupHandler`가 먼저 실행되어 특정 하위 URL 경로(예: `/examples/rest/gs-rest-service/**` → `examples2`)에 명시적 그룹을 지정한 경우 `ExchangeLoggingGroupHelper` 어태치먼트에 이미 값이 존재하므로 `ContextBasedLoggingGroupHandler`가 이를 덮어쓰지 않고 존중합니다.
    *   별도 경로 패턴에 매칭되지 않은 일반 요청은 `ContextBasedLoggingGroupHandler`가 컨텍스트 매핑(가장 긴 `contextPath` 우선 매칭, 루트 `/`는 마지막 매칭)을 통해 자동으로 컨텍스트 이름 기반 그룹(`jpetstore`, `petclinic`, `console`, `root` 등)을 바인딩합니다.
    *   따라서 일반적인 멀티 컨텍스트 서블릿 서버에서는 `tow-server.xml`에 `PathBasedLoggingGroupHandlerWrapper`를 일일이 중복 선언하지 않아도 컨텍스트별 로그 분리가 자동 적용됩니다.
*   **비동기 AccessLog 출력 안전성 (`LoggingGroupCompletionListener`)**:
    *   Undertow는 Access 로그를 비동기 완료 체인(`ExchangeCompletionListener`) 내에서 출력하며 `nextListener.proceed()` 직후에 즉시 동기 출력을 마친다고 보장할 수 없습니다.
    *   따라서 `LoggingGroupCompletionListener`는 완료 시 `ExchangeLoggingGroupHelper.setFrom(exchange)`으로 스레드의 로깅 그룹을 복원한 뒤 `nextListener.proceed()`를 호출하며, 직후에 섣불리 `clear()`를 호출하지 않습니다. `LoggingGroupHelper`가 0-allocation `ThreadLocal<String>`으로 전환되었기 때문에 성능 손실 없이 Access 로그가 `root` 그룹으로 누수되는 현상을 원천 차단합니다.

```xml
<!-- 예외적인 하위 URL 세분화 오버라이드가 필요한 경우에만 선택적 추가 -->
<bean id="tow.server.handler.loggingGroupHandlerWrapper"
      class="com.aspectran.undertow.server.handler.logging.PathBasedLoggingGroupHandlerWrapper"
      scope="prototype">
    <properties profile="!prod">
        <item name="pathPatternsByGroupName" type="map">
            <entry name="examples2">
                +: /examples/rest/gs-rest-service/**
            </entry>
        </item>
    </properties>
</bean>
```

### 7.2. Netty 환경: `com.aspectran.netty.server.handler.logging.PathBasedLoggingGroupHandler`
서블릿 없는 고성능 Netty 서버 파이프라인에서 인바운드 HTTP 요청을 가로채 로깅 그룹을 바인딩합니다:

*   **설정 예제 (`netty-server.xml` / `netty-config.apon`)**:

```xml
<bean id="netty.server.handler.loggingGroupHandler"
      class="com.aspectran.netty.server.handler.logging.PathBasedLoggingGroupHandler"
      scope="prototype">
    <properties>
        <item name="pathPatternsByGroupName" type="map">
            <entry name="petclinic">
                +: /petclinic/**
            </entry>
            <entry name="jpetstore">
                +: /jpetstore/**
            </entry>
            <entry name="api">
                +: /api/**
                -: /api/health-check
            </entry>
        </item>
    </properties>
</bean>
```

*   **동작 원리**: Netty의 `ChannelInboundHandlerAdapter`를 상속하여 구현되었습니다. HTTP 요청이 인입되면 URI 경로를 파싱하여 매칭되는 그룹명(`petclinic` 등)을 추출하고, 채널 속성 및 `LoggingGroupHelper`에 바인딩한 후 다음 핸들러로 넘깁니다. 요청 처리가 완료되면 채널 비활성화 시점에 컨텍스트를 안전하게 정리합니다.

### 7.3. Jetty 환경: `com.aspectran.jetty.server.handler.PathBasedLoggingGroupHandler`
임베디드 Jetty 서블릿 서버 환경에서 핸들러 체인을 래핑하여 동작합니다:

*   **클래스 구조**: Jetty의 `Handler.Wrapper`를 확장하여 구현되었습니다.
*   **동작 원리**:
    1.  클라이언트 요청이 Jetty 서버로 진입하면 `handle(Request, Response, Callback)` 메서드가 가로챕니다.
    2.  `pathPatternsByGroupName`에 설정된 와일드카드 패턴과 요청 경로를 비교하여 그룹명을 결정합니다.
    3.  `LoggingGroupHelper.set(loggingGroup)`을 통해 스레드-로컬에 등록한 뒤 하위 서블릿 핸들러로 위임합니다.
    4.  요청 처리가 완료되어 `Callback`이 호출되면 `LoggingGroupHelper.clear()`로 컨텍스트를 해제합니다.

## 8. 스케줄러 및 데몬 환경에서의 로깅 그룹 연동

웹 요청 외에 백그라운드에서 주기적으로 도는 스케줄러나 데몬 프로세스에서도 일관된 로깅 분리가 지원됩니다:

*   **스케줄러 작업 (`SchedulerService`)**:
    *   [`ActivityLauncherJob`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/scheduler/activity/ActivityLauncherJob.java)이 Quartz 트리거를 수신하여 작업을 시작할 때, 등록된 `SchedulerService.getLoggingGroup()` 값을 조회하여 `LoggingGroupHelper.set()`으로 즉시 주입합니다.
    *   덕분에 웹 요청 로그와 스케줄러 배치 작업 로그가 뒤섞이지 않고 별도의 로그 파일(예: `root-scheduler.log`)로 깔끔하게 격리됩니다.
*   **데몬 프로세스 (`DaemonService`)**:
    *   데몬 서비스 구성 시 지정된 고유 로깅 그룹명을 기반으로 프로세스 전반의 시스템 로그와 개별 커맨드 실행 로그를 분리 기록합니다.

## 9. 결론 및 아키텍처적 의의

Aspectran의 로깅 아키텍처는 표준 SLF4J/Logback 환경의 단순한 활용을 넘어, **Zero-XML 선언형 부트스트랩 + 컨텍스트 기반 자동 로그 분리 + 무중단 런타임 그룹 제어**를 결합한 차세대 엔터프라이즈 로깅 시스템을 완성했습니다.

*   **Boot-Time Buffering 및 `LogbackAppenderFactory`**: XML 보일러플레이트 없이 `aspectran-config.apon`만으로 전체 로깅 파이프라인을 단 한 번의 패스로 조립하며, 표준 Logback XML과도 매끄럽게 공존합니다.
*   **경량 `ThreadLocal<String>` 및 컨텍스트 자동 분리**: 0-allocation 스레드 바인딩과 Undertow `ContextBasedLoggingGroupHandler`를 통해 별도 경로 중복 설정과 비동기 누수 위험을 동시에 해소합니다.
*   **`LoggingGroupTurboFilter` 및 `LoggingContextManager` SPI**: **Netty, Jetty, Undertow** 전반에 걸쳐 일관된 로그 분리를 제공함과 동시에, 실행 중인 서비스나 특정 로깅 그룹만 즉시 정밀 디버깅할 수 있는 운영 제어 역량을 제공합니다.
