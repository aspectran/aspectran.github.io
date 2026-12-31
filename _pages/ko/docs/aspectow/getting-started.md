---
title: Aspectow 시작하기
subheadline: Aspectow
---

이 가이드를 통해 Aspectow 기반의 웹 애플리케이션을 실행하고 관리하는 방법을 알아볼 수 있습니다.

## 1. 준비물

*   **Java Development Kit (JDK) 21 이상**: Aspectow는 Java 21 이상 환경에서 동작합니다.
*   **Git**: 샘플 프로젝트를 클론하기 위해 필요합니다.
*   **Apache Maven (3.9.4 이상)**: 프로젝트를 빌드하고 의존성 라이브러리를 패키징하기 위해 필요합니다.

## 2. 샘플 프로젝트 클론

먼저, Aspectow ToDo 웹앱 샘플 프로젝트를 GitHub에서 클론합니다.

```bash
git clone https://github.com/aspectran/aspectow-todo-webapp.git
cd aspectow-todo-webapp
```

## 3. 프로젝트 실행

클론한 프로젝트 디렉토리로 이동하여 Maven 명령어로 애플리케이션을 빌드하고, 쉘 스크립트로 실행합니다.

- `mvn clean package`: 프로젝트를 빌드하여 애플리케이션 JAR을 `app/lib/ext`에 생성하고, 런타임 의존 라이브러리들을 `app/lib` 디렉터리에 복사합니다.
- `./app/bin/shell.sh` 또는 `app\bin\shell.bat`: Aspectow 대화형 쉘을 시작합니다.

**Linux/macOS**
```bash
mvn clean package
./app/bin/shell.sh
```

**Windows**
```shell
mvn clean package
app\bin\shell.bat
```

애플리케이션이 성공적으로 시작되면, 다음과 같은 그리팅 메시지와 함께 `aspectow` 프롬프트가 명령을 기다립니다.

> 💡 **참고**\
> `aspectow-todo-webapp` 샘플 애플리케이션은 `app/config/aspectran-config.apon`에 `singleton: true`가 설정되어 있어 동시에 여러 인스턴스가 실행되는 것을 방지합니다. 만약 `shell.sh`를 실행했을 때 애플리케이션이 시작되지 않고 종료되거나 대기한다면, 다른 터미널이나 백그라운드 데몬에서 이미 애플리케이션이 실행 중인지 확인해 보세요.

```shell
---------------------------------------------------------------------------------
 Aspectran : 9.10.0
 JVM       : OpenJDK 64-Bit Server VM (build 21.0.x, mixed mode, sharing)
 OS        : Linux amd64
---------------------------------------------------------------------------------
... (생략) ...

     ___                         __
    /   |  _________  ___  _____/ /_____ _      __
   / /| | / ___/ __ \/ _ \/ ___/ __/ __ \ | /| / /
  / ___ |(__  ) /_/ /  __/ /__/ /_/ /_/ / |/ |/ /
 /_/  |_/____/ .___/\___/\___/\__/\____/|__/|__/    Enterprise Edition
=========== /_/ ==========================================================
:: Built with Aspectran : 9.10.0

To see a list of all built-in commands, type help.
To get help for a specific command, type command_name -h.
To list all available translets, type translet -l.
To run a translet, type translet <translet_name> or just translet_name.


Use the command 'undertow' to control the Undertow Server.
Since Undertow Server is running, have your web browser point to:
   http://localhost:8080/todos
REST API endpoint:
   http://localhost:8080/todos/api

Current profiles: [dev]

aspectow>
```

## 4. 결과 확인

그리팅 메시지의 안내 내용에 따라 웹 브라우저를 열고 다음 주소로 접속하여 ToDo 웹 애플리케이션을 확인합니다.

```
http://localhost:8080/todos
```

웹 브라우저에 ToDo 목록 관리 페이지가 나타나면 성공적으로 애플리케이션을 실행한 것입니다. 또한 내장된 JSON 기반 REST API 엔드포인트(`http://localhost:8080/todos/api`)를 브라우저나 `curl` 등으로 호출해 동일한 ToDo 데이터를 JSON 응답으로 확인할 수도 있습니다.

## 5. 애플리케이션 종료

`aspectow` 프롬프트에 `quit` 명령을 입력하면 내장 Undertow 서버와 H2 데이터베이스가 안전하게 정리되며 애플리케이션을 종료할 수 있습니다.

```shell
aspectow> quit
Are you sure you want to quit [Y/n]?
```

> 💡 **데몬 모드로 실행/종료하기**\
> 운영 환경처럼 백그라운드 데몬으로 구동하려면 `./app/bin/daemon.sh start`로 시작하고 `./app/bin/daemon.sh stop`으로 종료할 수 있습니다.

## 6. 프로젝트 디렉터리 구조

`aspectow-todo-webapp` 프로젝트와 `app` 런타임 디렉터리의 주요 구조는 다음과 같습니다. 이 구조를 이해하면 소스 코드, 설정 파일, 로그, 웹 콘텐츠 및 배포 스크립트가 어디에 위치하는지 쉽게 파악할 수 있습니다.

```
aspectow-todo-webapp
├── app
│   ├── bin             # 실행 스크립트 (daemon.sh, shell.sh, daemon.bat, shell.bat 등)
│   │   └── procrun     # Apache Commons Procrun 관련 스크립트와 설정 파일 (Windows 서비스)
│   ├── cmd             # 파일 기반 비동기 명령 실행을 위한 디렉터리
│   │   ├── incoming    # 외부에서 전달된 명령 파일(.apon)이 위치하는 디렉터리
│   │   ├── queued      # 실행 대기 중인 명령 파일이 이동되는 디렉터리
│   │   ├── completed   # 성공적으로 실행 완료된 명령 파일이 보관되는 디렉터리
│   │   ├── failed      # 실행 중 오류가 발생한 명령 파일이 보관되는 디렉터리
│   │   └── sample      # 샘플 명령 파일 모음
│   ├── config          # 애플리케이션 및 서버 설정 파일 (aspectran-config.apon, aspectran-rules.xml 등)
│   │   ├── logging     # 로깅 설정 (logback.xml, logback-debug.xml, included/)
│   │   └── server      # 서버 설정 (server.xml 및 undertow 세부 설정)
│   ├── lib             # Maven 빌드 시 런타임 의존 JAR 파일이 복사되는 디렉터리
│   │   └── ext         # 컴파일된 애플리케이션 JAR 파일
│   ├── logs            # 애플리케이션, 스케줄러, 액세스 로그 파일
│   ├── temp            # 임시 파일 저장소
│   ├── webapps         # 웹 애플리케이션 정적 자산 및 뷰 템플릿 디렉터리
│   │   └── root        # 루트 컨텍스트 (WEB-INF/templates/ 포함)
│   └── work            # 웹 애플리케이션 작업 디렉터리 (세션, 임시 작업 데이터 등)
├── setup               # 리눅스/윈도우 서버 배포 및 서비스 등록용 스크립트 (app.conf, scripts/)
├── src
│   ├── main            # 애플리케이션 Java 소스 및 리소스 (DB 스키마, MyBatis 매퍼, web-rules.xml 등)
│   └── test            # 로컬 IDE 직접 실행·디버깅용 엔트리포인트 및 테스트 리소스
└── pom.xml             # Maven 빌드 및 의존성 복사(maven-dependency-plugin) 설정
```

## 7. Aspectran 주요 설정 파일

`aspectow-todo-webapp` 프로젝트에서 Aspectran 애플리케이션의 동작을 제어하는 주요 설정 파일들은 다음과 같습니다.

*   **`app/config/aspectran-config.apon`**: Aspectran 컨텍스트의 전반적인 동작을 정의하며, 컴포넌트 스캔 경로(`com.aspectran.aspectow.demo.todos`), 기본 프로필(`dev`), 쉘/데몬 명령어 설정 등을 지정합니다.
*   **`app/config/aspectran-rules.xml`**: 애플리케이션의 핵심 컨텍스트 설정을 포함하며, `<append resource="..."/>` 구문을 통해 웹 요청 규칙(`com/aspectran/aspectow/demo/todos/web-rules.xml`)과 DB/MyBatis 설정(`com/aspectran/aspectow/demo/todos/db/todos-db.xml`)을 불러옵니다.
*   **`app/config/server/server.xml`**: Undertow 웹 서버(`tow-server.xml`), 서블릿 컨텍스트 경로(`tow-context-root.xml`), 지원 설정(`tow-support.xml`)을 포함하는 서버 진입점 설정 파일입니다.

각 설정 파일에 대한 더 자세한 내용은 [Aspectran 설정 문서](/ko/docs/guides/aspectran-configuration/)를 참조하세요.

## 8. Translet을 통한 요청 처리 흐름

Aspectran의 핵심 개념인 Translet, Activity, Action은 웹 요청이 들어왔을 때 이를 처리하는 주요 구성 요소입니다.

*   **Translet**: 웹 요청(URL)과 매핑되어 어떤 작업을 수행할지 정의하는 **처리 규칙의 설계도**입니다. `TodoActivity`(`@Component("/todos")`, `@RequestToGet("/")`)나 `TodoApiActivity`(`@RequestToGet("/todos/api")`)처럼 Java 애너테이션으로도 손쉽게 선언할 수 있습니다.
*   **Activity**: Translet에 정의된 규칙에 따라 실제 작업을 수행하는 **요청 처리의 주체**입니다.
*   **Action**: Activity 내에서 실행되는 **개별적인 작업 단위**입니다. 예를 들어, `TodoService`를 통해 데이터베이스에서 할 일 목록을 조회한 뒤 Thymeleaf 뷰(`@Dispatch("todos/list")`)로 전달하거나 JSON 응답(`@Transform(FormatType.JSON)`)으로 직렬화하는 역할을 합니다.

간단히 말해, 웹 요청이 들어오면 Translet이 해당 요청을 받아 Activity를 실행하고, Activity는 Action을 통해 필요한 작업을 처리한 후 결과를 사용자에게 응답합니다.

각 개념에 대한 더 자세한 내용은 [Translet 문서](/ko/docs/guides/aspectran-translet/) 및 [Action 문서](/ko/docs/architecture/aspectran-actions/)를 참조하시기 바랍니다.

## 9. 개발 환경에서 직접 실행 및 디버깅

로컬 개발 환경에서 `src/test/java` 디렉터리는 단순히 단위 테스트나 통합 테스트를 위한 공간을 넘어, 개발 및 디버깅을 위해 직접 실행 가능한 클래스를 포함할 수 있습니다. 이는 Aspectran 기반 개발의 유연성을 보여주는 중요한 특징입니다.

IDE(예: IntelliJ IDEA, Eclipse)를 사용하는 경우, 프로젝트에 포함된 [`src/test/java/com/aspectran/aspectow/demo/todos/AspectowTodoWebapp.java`](https://github.com/aspectran/aspectow-todo-webapp/blob/main/src/test/java/com/aspectran/aspectow/demo/todos/AspectowTodoWebapp.java) 클래스를 직접 실행(`main` 메서드)하면 별도의 `mvn package` 빌드 없이도 내장 Undertow 서버와 대화형 쉘(`JLineAspectranShell`)을 즉시 기동할 수 있습니다. 이를 통해 특정 서비스 빈이나 `TodoActivity`/`TodoApiActivity`에 중단점(Breakpoint)을 걸고 웹 요청이 들어올 때의 호출 흐름과 데이터 처리를 실시간으로 추적할 수 있으며, IDE 외부에서 `java` 명령어로 직접 실행하고 원격 디버깅을 연결하는 것도 가능합니다.

이러한 방식은 전체 애플리케이션을 빌드하고 배포하는 과정 없이, 개발 중인 특정 모듈이나 기능에 대한 즉각적인 피드백을 얻고 문제를 해결하는 데 매우 효과적입니다.

## 10. 개발 팁 및 모범 사례

`aspectow-todo-webapp`과 같은 Aspectran 웹 애플리케이션을 개발할 때 다음 팁과 모범 사례를 참고하면 좋습니다.

### 10.1. 로깅 설정

애플리케이션의 디버깅 로그를 효과적으로 확인하려면 실행 방식에 맞는 로깅 설정 파일의 패키지 경로를 알맞게 조정해야 합니다.

*   **IDE 디버그 실행 (`src/test/resources/logback-test.xml`)**: IDE에서 `AspectowTodoWebapp` 클래스를 실행할 때 사용되며, `<logger name="com.aspectran.aspectow.demo.todos" level="debug"/>`와 같이 패키지별 디버그 로그가 기본 활성화되어 있습니다.
*   **쉘/데몬 실행 (`app/config/logging/logback.xml`, `logback-debug.xml`)**: `app/bin/shell.sh` 또는 `daemon.sh`로 구동할 때 사용됩니다. 새 애플리케이션 패키지를 추가할 때는 해당 파일의 `<logger name="..." level="debug"/>` 경로를 본인의 패키지 경로로 수정하세요.

### 10.2. 대화형 Shell을 활용한 실시간 점검

`aspectow>` 프롬프트에서는 서버를 재기동하지 않고도 런타임 상태와 트랜슬릿 규칙을 즉시 점검할 수 있습니다.

*   `translet -l`: 등록된 모든 Translet(웹 URL 및 API 엔드포인트 포함) 목록을 조회합니다.
*   `undertow status` / `undertow restart`: 내장 Undertow 서버의 상태를 확인하거나 웹 서버만 빠르게 재시작합니다.

## 11. 다음 단계

*   **Aspectow Console 및 AppMon 체험**: `aspectow-todo-webapp`은 기본적인 웹 애플리케이션 구성에 집중한 경량 입문 예제입니다. 시각적 통합 웹 관제 콘솔(**Aspectow Console**)과 실시간 모니터링(**AppMon**)까지 바로 체험해 보려면 `aspectow-console`이 기본 내장된 [Aspectow Enterprise](https://github.com/aspectran/aspectow-enterprise) 스타터 프로젝트나 [Aspectow Demo Console](https://github.com/aspectran/aspectow-demo-console)을 실행한 뒤 [Aspectow Console 주요 화면 및 기능 가이드](/ko/docs/aspectow/console/feature-guide/)를 살펴보세요.
*   **핵심 아키텍처 학습**: [Aspectow 개요](/ko/docs/aspectow/overview/) 및 [Aspectow Console 개요](/ko/docs/aspectow/console-overview/)를 읽고 노드 내장형 관제 시스템과 분산 아키텍처를 파악해 보세요.
*   **운영 배포 및 나만의 애플리케이션 개발**: [Aspectow 배포 및 운영 가이드](/ko/docs/aspectow/deployment-and-operations/)를 참고하고, Aspectow [스타터 프로젝트](/ko/projects/)를 기반으로 자신만의 애플리케이션 개발을 시작해 보세요.
