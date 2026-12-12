---
title: Aspectran 기본 구성 가이드
subheadline: 핵심 가이드
---

"기본 구성 설정"은 Aspectran 애플리케이션의 초기 구동에 필요한 핵심 설정 값을 제공하며, 이를 기반으로 어노테이션 기반의 컴포넌트 스캔 대상을 지정하거나, 추가적인 XML 또는 APON 형식의 규칙 파일을 로드하도록 지시할 수 있습니다.

애플리케이션 구동 시 `com.aspectran.core.context.config.AspectranConfig` 객체를 통해 설정 값을 직접 세팅할 수도 있지만, 일반적으로는 APON(Aspectran Parameter Object Notation) 형식의 `aspectran-config.apon` 파일을 작성하여 사용합니다.

`aspectran-config.apon` 파일은 `AspectranConfig` 객체로 로딩되며, 다음과 같은 주요 섹션으로 구성됩니다:

*   `system`: 시스템 관련 속성 정의 (예: 암호화 키, 스레드 풀 설정 등).
*   `context`: 애플리케이션의 핵심 로직을 담고 있는 ActivityContext 관련 설정 (예: 규칙 파일 로드, 빈 스캔 경로, 프로필 등).
*   `scheduler`: 스케줄러 관련 설정.
*   `shell`: 셸(Shell) 기반 애플리케이션 환경 관련 설정.
*   `daemon`: 데몬(Daemon) 프로세스 환경 관련 설정.
*   `web`: 웹 애플리케이션 환경 관련 설정.

## 1. 시스템 설정 (`system`)

시스템 레벨의 속성 값을 추가로 설정할 수 있습니다. 주로 외부 라이브러리나 JVM 시스템 속성에 영향을 주는 값을 정의하는 데 사용됩니다.

**주의:** 데모 애플리케이션에서는 편의상 암호화 키를 직접 지정하고 있지만, **프로덕션 환경에서는 절대로 여기에 패스워드를 평문으로 저장해서는 안 됩니다.** 외부 설정 파일, 환경 변수 또는 Vault와 같은 안전한 방법을 사용해야 합니다.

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

- **`properties`**: 여기에 정의된 키-값 쌍은 시스템 속성(`System.setProperty()`)으로 등록됩니다.

#### 시스템 속성 설정 우선순위 및 암호화 설정 리로드

Aspectran은 시스템 속성을 설정할 때 다음과 같은 원칙을 따릅니다:

1.  **커맨드라인 우선순위 존중**: Java 실행 시 `-D` 옵션으로 이미 설정된 속성이 있다면, `aspectran-config.apon`에 정의된 값보다 커맨드라인 값이 우선적으로 유지됩니다.
2.  **루트 서비스 선점 (First-started Wins)**: 여러 서비스(예: DaemonService, WebService)가 순차적으로 구동될 때, 가장 먼저 실행되는 서비스(일반적으로 루트 서비스)가 설정한 값이 시스템 전역에 고착됩니다. 이후에 실행되는 서비스들은 이미 설정된 값을 덮어쓸 수 없습니다.
3.  **지능적 암호화 설정 리로드**: `aspectran.encryption.password` 등 암호화 관련 속성이 시스템에 새로 주입되는 시점에 `PBEncryptionUtils.reload()`가 자동으로 호출됩니다. 이를 통해 프레임워크 전반에서 사용되는 암호화 유틸리티가 최신 설정값으로 즉시 동기화됩니다.

> ⚠️ **참고**\
> 하나의 JVM 프로세스 내에서는 모든 서비스가 동일한 암호화 설정을 공유하는 것이 권장됩니다. 만약 서비스별로 다른 설정을 구성하더라도, 시스템은 가장 먼저 구동된 서비스의 설정을 기준으로 동작하게 됩니다.

## 2. 컨텍스트 설정 (`context`)

애플리케이션의 핵심 로직을 구성하는 `ActivityContext`를 생성하는 데 필요한 설정을 정의합니다. 이 섹션은 Aspectran의 심장부와 같으며, 대부분의 애플리케이션 설정이 이곳에 집중됩니다.

```apon
context: {
    name: root
    rules: /config/aspectran-rules.xml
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
    autoReload: {
        scanIntervalSeconds: 5
        enabled: false
    }
    singleton: true
}
```

- **`name`**: `ActivityContext`의 고유한 이름을 지정합니다.
- **`rules`**: XML 또는 APON 형식으로 작성된 핵심 규칙 파일의 경로를 지정합니다. 배열 형태로 여러 파일을 지정할 수 있습니다. 이 파일들에는 **Bean, Translet, Aspect** 등의 주요 규칙이 정의됩니다.
- **`resources`**: 애플리케이션 클래스로더가 라이브러리(JAR 파일)나 리소스를 찾을 수 있도록 여러 디렉토리 경로를 추가합니다. 예를 들어, `resources: [ /lib/ext ]`는 애플리케이션 실행 위치 하위의 `/lib/ext` 디렉토리를 클래스패스에 추가하라는 의미입니다.
  > 💡 **참고**\
  > IDE(통합 개발 환경)에서 애플리케이션을 실행할 때, Aspectran은 클래스로더 충돌로 인한 `ClassCastException`을 방지하기 위해 이 `resources` 설정을 자동으로 무시합니다. 이는 IDE의 클래스패스에 있는 클래스와 `resources`에 지정된 디렉토리의 JAR 파일에 포함된 클래스가 중복으로 로드되는 것을 막기 위함입니다.
- **`scan`**: 컴포넌트 스캔을 수행할 기본 패키지를 지정합니다. Aspectran은 지정된 패키지 하위에서 `@Component`, `@Bean`, `@Aspect` 등의 어노테이션이 붙은 클래스를 찾아 자동으로 빈(Bean)으로 등록합니다.
- **`profiles`**: 애플리케이션의 실행 환경을 구분하는 프로필을 설정합니다.
    - **`base`**: 항상 활성화되어야 하는 기본 프로필을 지정합니다.
    - **`active`**: 현재 활성화할 프로필을 지정합니다. 여러 프로필은 쉼표(`,`)로 구분합니다.
    - **`default`**: `active` 프로필이 지정되지 않았을 때 기본으로 활성화할 프로필을 지정합니다.
- **`autoReload`**: 개발 중에 서버를 재시작하지 않고도 변경된 설정 파일을 동적으로 다시 로드할 수 있도록 설정합니다.
    - **`scanIntervalSeconds`**: 변경 사항을 감지하기 위해 파일을 스캔하는 주기를 초 단위로 지정합니다.
    - **`enabled`**: 자동 리로드 기능을 활성화합니다 (`true` 또는 `false`).
- **`singleton`**: 애플리케이션이 이미 구동 중일 때, 중복으로 구동되는 것을 방지하기 위한 설정입니다. `true`로 설정하면 중복 실행을 막을 수 있습니다.

## 3. 스케줄러 설정 (`scheduler`)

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

## 4. 셸 애플리케이션 설정 (`shell`)

Aspectran을 독립적인 셸(Command-Line Interface) 애플리케이션으로 실행할 때의 환경을 정의합니다.

- **`style`**: 셸 프롬프트 및 출력 메시지의 색상 스타일을 정의합니다.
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
    - **`fileStore`**: 세션 데이터를 파일 기반으로 저장할 때 사용합니다.
        - **`storeDir`**: 세션 파일이 저장될 디렉토리 경로를 지정합니다.
    - **`enabled`**: 세션 관리 기능의 활성화 여부를 설정합니다.
- **`historyFile`**: 셸 명령어 기록을 저장할 파일 경로를 지정합니다.
- **`verbose`**: 상세 정보 출력 모드(verbose mode) 활성화 여부를 설정합니다.
- **`acceptable`**: 셸에서 허용되거나 거부될 Translet 요청 패턴을 정의합니다.

#### 셸 내장 명령어

Aspectran 프레임워크에서 기본으로 제공하는 명령어들이며, 개발자가 직접 명령어를 구현하여 추가할 수도 있습니다. 아래의 내장 명령어를 사용하려면 위 `commands` 배열에 해당 명령어의 전체 클래스 경로를 명시적으로 추가해야 합니다.

| 명령어 | 설명 |
| :--- | :--- |
| `aspect` | `com.aspectran.shell.command.builtins.AspectCommand`<br/>등록된 Aspect 규칙을 조회하거나 활성/비활성 상태를 변경합니다. |
| `job` | `com.aspectran.shell.command.builtins.JobCommand`<br/>스케줄에 등록된 Job 규칙을 조회하거나 활성/비활성 상태를 변경합니다. |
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
| `undertow` | `com.aspectran.undertow.shell.command.UndertowCommand`<br/>내장된 Undertow 서버를 제어합니다 (시작/중지/재시작/상태확인). |

## 5. 데몬 애플리케이션 설정 (`daemon`)

Aspectran을 백그라운드 데몬 프로세스로 실행할 때의 환경을 정의합니다.

- **`executor`**: 데몬 작업 실행을 위한 스레드 풀 설정을 정의합니다.
    - **`maxThreads`**: 최대 스레드 수를 지정합니다.
- **`polling`**: 데몬의 폴링(polling) 동작을 정의합니다.
    - **`pollingInterval`**: 폴링 간격(밀리초)을 지정합니다.
    - **`requeuable`**: 작업 실패 시 재큐(re-queue) 가능 여부를 설정합니다.
- **`commands`**: 데몬 환경에서 사용할 명령어 클래스들의 전체 경로를 배열 형태로 등록합니다. 여기에 등록된 명령어만 해당 데몬에서 사용할 수 있습니다.
- **`session`**: 데몬 세션 관리 설정을 정의합니다. 이 설정은 `shell`의 `session` 설정과 동일한 하위 항목을 가집니다.
- **`acceptable`**: 데몬에서 허용되거나 거부될 Translet 요청 패턴을 정의합니다.

#### 데몬 내장 명령어

Aspectran 프레임워크에서 기본으로 제공하는 명령어들이며, 개발자가 직접 명령어를 구현하여 추가할 수도 있습니다. 아래의 내장 명령어를 사용하려면 위 `commands` 배열에 해당 명령어의 전체 클래스 경로를 명시적으로 추가해야 합니다.

| 명령어 | 설명 |
| :--- | :--- |
| `component` | `com.aspectran.daemon.command.builtins.ComponentCommand`<br/>Aspect, Translet, Job 등 컴포넌트의 상세 정보를 조회하거나 상태를 제어합니다. |
| `invokeAction` | `com.aspectran.daemon.command.builtins.InvokeActionCommand`<br/>지정된 Bean의 메소드를 직접 실행합니다. |
| `translet` | `com.aspectran.daemon.command.builtins.TransletCommand`<br/>등록된 Translet을 실행합니다. |
| `pollingInterval` | `com.aspectran.daemon.command.builtins.PollingIntervalCommand`<br/>파일 기반의 명령어 폴링 간격을 동적으로 변경합니다. |
| `sysinfo` | `com.aspectran.daemon.command.builtins.SysInfoCommand`<br/>JVM 시스템 정보를 출력합니다. |
| `restart` | `com.aspectran.daemon.command.builtins.RestartCommand`<br/>데몬 서비스를 재시작합니다. |
| `quit` | `com.aspectran.daemon.command.builtins.QuitCommand`<br/>데몬을 종료합니다. |
| `jetty` | `com.aspectran.jetty.daemon.command.JettyCommand`<br/>내장된 Jetty 서버를 제어합니다. |
| `undertow` | `com.aspectran.undertow.daemon.command.UndertowCommand`<br/>내장된 Undertow 서버를 제어합니다. |

## 6. 웹 애플리케이션 설정 (`web`)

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
- **`acceptable`**: 웹 환경에서 허용(`+`)하거나 거부(`-`)할 Translet 요청 URL 패턴을 정의합니다. `/**`는 모든 요청을 의미합니다.

## 7. 전체 설정 예제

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
context: {
    name: root
    rules: /config/aspectran-rules.xml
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
    autoReload: {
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
        |{{CYAN   }}    /   |  _________  ___  _____/ /_____ _      __
        |{{GREEN  }}   / /| | / ___/ __ \/ _ \/ ___/ __/ __ \ | /| / /
        |{{YELLOW }}  / ___ |(__  ) /_/ /  __/ /__/ /_/ /_/ / |/ |/ /
        |{{RED    }} /_/  |_/____/ .___/\___/\___/\__/\____/|__/|__/    {{WHITE}}Enterprise Edition
        |{{gray   }}=========== /_/ ==========================================================
        |{{MAGENTA}}:: Built with Aspectran :: {{RED}}#{class:com.aspectran.core.AboutMe^version}{{reset}}
        |
        |{{gray   }}To see a list of all built-in commands, type {{GREEN}}help{{reset}}.
        |{{gray   }}To get help for a specific command, type {{GREEN}}command_name -h{{reset}}.
        |{{gray   }}To list all available translets, type {{CYAN}}translet -l{{reset}}.
        |{{gray   }}To run a translet, type {{CYAN}}translet <translet_name>{{gray}} or just {{CYAN}}translet_name{{reset}}.
    )
    prompt: "{{green}}aspectow-demo>{{reset}} "
    commands: [
        com.aspectran.undertow.shell.command.UndertowCommand
        com.aspectran.shell.command.builtins.TransletCommand
        com.aspectran.shell.command.builtins.AspectCommand
        com.aspectran.shell.command.builtins.JobCommand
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
