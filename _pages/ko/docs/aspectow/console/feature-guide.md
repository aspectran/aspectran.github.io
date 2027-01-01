---
title: Aspectow Console 주요 화면 및 기능 가이드
subheadline: Aspectow Console
---

## 1. 개요 및 전체 콘솔 레이아웃

Aspectow Console은 Aspectran 프레임워크 기반 애플리케이션의 모니터링, 클러스터링, 스케줄링, 보안 및 개발자 도구를 하나의 시각적 웹 인터페이스로 통합한 종합 관제 시스템입니다. 본 가이드는 Console의 각 화면이 제공하는 구체적인 기능, UI 구성 요소, 사용 방법 및 실무 운영 팁을 상세하게 다룹니다.

### 콘솔 레이아웃 구조

*   **좌측 사이드바 (Sidebar)**: `Management`(Cluster, Framework, Security), `Utilities`(Developer Tools), `Governance`(Accounts), `Administration`(System Settings) 그룹으로 구성된 계층형 내비게이션 메뉴입니다. 사용자의 계정 역할(Role) 및 권한(Permission)에 따라 접근 가능한 메뉴만 활성화됩니다. 사이드바 최하단 영역(`.user-container`)에는 로그인한 사용자의 닉네임, 역할, 프로필 메뉴 및 로그아웃 버튼이 위치합니다.
*   **상단 헤더 (Top Bar)**: 좌측에 사이드바 접기/펼치기 토글 버튼과 현재 페이지의 위치 경로(Breadcrumb)가 위치하며, 우측에는 데스크톱·모바일 앱으로 즉시 설치할 수 있는 **PWA 설치(`Install`) 버튼**, 실시간 미확인 알림 건수를 나타내는 **알림 벨(🔔) 버튼**, Console 버전 및 라이선스 정보를 안내하는 **About Console(`?`) 버튼**, 그리고 라이트/다크/자동 테마를 전환하는 **테마 토글러(Light/Dark/Auto)**가 위치합니다.

## 2. 홈 대시보드

Console에 로그인하면 처음 나타나는 중앙 제어판으로, 전체 시스템의 가동 상태를 한눈에 파악하고 주요 모듈로 빠르게 진입할 수 있도록 돕습니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-home-dashboard.png" class="border" alt="Aspectow Console Home Dashboard" %}

### 웰컴 헤드라인 및 안내

화면 상단에는 `Aspectow Management Console` 타이틀과 함께 시스템 개요 안내가 위치하며, 하단의 클러스터 노드 상태 그리드를 통해 시스템 전체의 가동 헬스 스태터스를 시각적으로 전달합니다.

### 핵심 모듈 바로가기 카드 및 클러스터 상태 그리드

*   **Live Monitoring 카드**: 실시간 트래픽, JVM 메모리 힙, 스레드 풀, 활성 세션 및 로그 스트리밍 모니터링 화면(`Aspectow AppMon`)으로 즉시 이동합니다.
*   **Cluster Nodes 카드**: 클러스터 노드 상태 조회, 헬스 체크, 일시 정지/재개 및 원격 재시작 제어 화면으로 이동합니다.
*   **Identity & Access 카드**: 사용자 계정 생성·수정, 로그인 이력, 보안 감사 로그 및 역할별 권한 관리 화면으로 이동합니다.
*   **Cluster Status 그리드**: 바로가기 카드 하단에 배치되어 클러스터 내 각 노드의 연결 상태(Live/Dead), 서비스 URL, 응답 지연 및 `direct` `Ping` 헬스 체크 결과를 실시간 카드로 표시합니다.

## 3. 클러스터 관리 화면군

분산 클러스터 환경에 참여하고 있는 서버 인스턴스들과 분산 스케줄링 작업을 중앙에서 통제하는 화면 모음입니다.

### 3.1. 클러스터 노드 관리

클러스터 내 모든 활성 노드(Node)의 생존 상태를 실시간 감시하고 일괄 제어 명령을 하사하는 화면입니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-cluster-nodes.png" class="border" alt="Cluster Nodes Management Screen" %}

#### 상단 제어 바

*   **Total Node Count 뱃지**: 현재 클러스터에 연결된 총 노드 수를 `0 Nodes` 형태로 실시간 출력합니다.
*   **노드 검색 필드**: 노드 이름, IP 주소 또는 노드 ID를 입력하여 원하는 노드를 즉시 필터링합니다.
*   **Bulk Control 버튼**: `NODE_MANAGE`, `SUPER_ADMIN`, `DEMO` 권한을 가진 관리자에게 제공되며, 여러 노드에 동시 제어 명령을 내리는 모달을 호출합니다.
*   **Refresh 버튼**: 클릭 시 클러스터 노드 상태를 즉시 재조회하여 화면을 갱신합니다.

#### 클러스터 그룹 탭

게이트웨이(Gateway) 클러스터 모드 구동 시, 노드들이 속한 그룹별로 탭이 자동 생성됩니다. `All Nodes` 탭에서는 전체 노드를 관찰하고, `Group Title` 탭에서는 특정 서버 그룹에 속한 노드만 분리하여 조회할 수 있습니다. 각 탭 옆에는 해당 그룹에 속한 노드 개수가 뱃지로 표시됩니다.

#### 노드 정보 카드

각 노드는 독립된 카드로 렌더링되며 다음 상세 정보들과 개별 액션 버튼을 제공합니다.
*   **Node Title & ID Badge**: 노드의 이름과 고정폭 폰트로 표시된 고유 노드 ID.
*   **Status Dot & Status Text**: 노드의 가동 상태를 색상 LED 점과 텍스트로 명확히 표시합니다. (초록색 `LIVE`: 정상 가동 중, 주황색 `PAUSED`/`STOPPING`: 일시 정지 또는 정지 중, 빨간색 `DEAD`: 연결 해제/다운)
*   **Console 뱃지**: 해당 노드가 관리 콘솔 제어 평면(Control Plane) 역할을 수행 중인 경우 하늘색 `Console` 뱃지가 함께 표시됩니다.
*   **Host Address & Service Port**: 노드의 호스트 IP 주소 및 서비스 포트 번호.
*   **Node Group**: Gateway 클러스터 모드일 경우 해당 노드가 속한 노드 그룹명.
*   **Metrics 버튼**: 클릭 시 해당 노드의 실시간 AppMon 모니터링 팝업 창이 새로 호출됩니다.
*   **Commands 버튼**: 클릭 시 원격 명령 센터로 즉시 이동하며, 해당 노드가 타겟으로 자동 선택됩니다.
*   **Actions 드롭다운 메뉴**:
    *   **Pause Node** (노드가 `LIVE` 상태일 때 표시): 노드의 트랜잭션 수신 및 실행을 잠시 일시 정지시킵니다.
    *   **Resume Node** (노드가 `PAUSED` 상태일 때 표시): 일시 정지되었던 노드를 다시 정상 가동 상태로 복원합니다.
    *   **Restart Service (Hot)**: JVM 프로세스를 중단하지 않고 `ActivityContext`를 부드럽게 재생성하여 애플리케이션 빈 규칙과 클래스를 핫 리로드(Hot Reload)합니다.
    *   **Restart Server (Cold)**: OS 데몬/서비스 프로세스를 완전히 종료하고 JVM을 콜드 재기동(Cold Reboot)합니다. 재기동 명령 발송 후 백그라운드에서 `/cluster/build/health/{nodeId}`를 주기적으로 폴링하여 노드가 정상 복구(`LIVE`)될 때까지 상태를 자동으로 추적합니다.
    *   **Audit Trail**: 빌드/배포 권한을 보유한 경우, 해당 노드의 빌드 및 배포 감사 이력 팝업 창(`cluster/build/audit/?nodeId=...`)을 즉시 호출합니다.

#### 일괄 제어 모달

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-cluster-nodes-bulk-control.png" class="border" alt="Cluster Nodes Bulk Control Modal" %}

여러 노드를 다중 선택한 뒤 한 번의 클릭으로 일괄 제어 명령을 내릴 수 있습니다.
*   **1. Select Target Nodes**:
    *   `Select All` / `Deselect All` 버튼을 통해 클러스터 내 모든 노드 또는 특정 그룹 체크박스를 손쉽게 다중 선택 및 해제할 수 있습니다.
    *   **Exclude Console 체크박스**: 일괄 제어 명령 실행 시 관제 콘솔 노드가 함께 중단되어 관제가 불가능해지는 위험을 막기 위해, 콘솔 노드를 일괄 대상에서 안전하게 제외하는 옵션입니다.
    *   **그룹별 계층 선택**: 그룹 폴더 체크박스를 통해 해당 그룹에 속한 워커 노드들을 한 번에 선택할 수 있습니다.
*   **2. Action (4대 제어 액션 카드)**:
    *   **PAUSE (일시 정지)**: 선택된 노드들의 유입 트래픽 수신을 일시 중단하고 백그라운드 활동을 멈춥니다. (콘솔 노드는 안전을 위해 자동으로 대상에서 제외됨)
    *   **RESUME (재개)**: 일시 정지되어 있던 선택 노드들을 정상 가동 상태로 복귀시켜 트래픽을 재수신합니다.
    *   **RESTART SERVICE (Hot)**: JVM을 끄지 않고 `ActivityContext`를 안전하게 재생성하여 변경된 설정을 핫 반영합니다.
    *   **RESTART SERVER (Cold)**: 선택 노드들의 OS 데몬 프로세스를 전면 재기동하며, 재시작 완료 후 헬스체크를 통해 노드 복구를 자동 감지합니다.

### 3.2. 빌드 및 배포 관리

클러스터 내의 노드들을 대상으로 원격 Git 소스 패치, Maven 빌드, 설정 및 웹 애플리케이션 배포 스크립트를 비동기로 실행하고, 실시간 웹 터미널을 통해 진행 상태를 모니터링하는 화면입니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-deploy-main.png" class="border" alt="Build & Deployment Screen" %}

#### 상단 제어 바

*   **대상 선택기 (Target Selector)**:
    *   `All Service Nodes` (기본값): 콘솔 노드를 제외한 모든 비즈니스 서비스 노드 대상 일괄 배포.
    *   `All Nodes in Cluster`: 콘솔 노드를 포함한 클러스터 전체 노드 대상 배포.
    *   `Specific Group`: 지정된 서버 그룹(예: `api-group`, `batch-group`) 대상 배포.
    *   `Individual Node`: 특정 단일 노드 대상 배포.
*   **Manage Nodes 버튼**: 클러스터 노드 현황 관리 전용 팝업 창(`cluster/nodes/popup/`)을 호출합니다.
*   **Audit Trail 버튼**: 과거 모든 빌드/배포 이력과 상세 로그를 조회 및 다운로드할 수 있는 빌드 감사 이력 팝업 창(`cluster/build/audit/`)을 호출합니다.
*   **Quick Action Bar (빠른 실행 바)**:
    *   자주 사용하는 핵심 배포 스크립트(`Full Build & Deploy`, `1. Pull`, `2. Maven Build`, `3. Config Deploy`, `4. Webapps Deploy`)를 원클릭으로 즉시 실행할 수 있는 단축 버튼 모음입니다.

#### 좌측 제어 및 메타데이터 패널

*   **스크립트 선택 (Script Execution)**:
    *   **Standard Deploy**: 전체 풀 빌드&배포(`5-pull_build_deploy.sh`), 빌드 생략 고속 배포(`6-pull_deploy.sh`).
    *   **Single Step**: Git Pull(`1-pull.sh`), Maven 빌드(`2-build.sh`), 설정 배포(`3-deploy_config.sh`), 웹앱 배포(`4-deploy_webapps.sh`).
    *   **Selective Deploy**: 설정 전용(`7-pull_deploy_config_only.sh`), 웹앱 전용(`8-pull_deploy_webapps_only.sh`), 설정+웹앱(`9-pull_deploy_config_webapps_only.sh`).
*   **Pipeline Flow Preview**: 선택된 스크립트가 내부적으로 수행하는 파이프라인 단계(예: `Git Pull` → `Maven Build` → `Config Deploy` → `Webapps Deploy`)를 시각적 배지로 미리 안내합니다.
*   **Git Branch / Tag (선택 사항)**: 배포할 특정 Git 브랜치(예: `main`, `release/v2.0`), 릴리즈 태그(예: `v1.2.0`), 또는 커밋 해시를 지정합니다. 미입력 시 기본 브랜치의 최신 커밋이 적용됩니다.
*   **실행 및 중단 버튼**: `Execute Script` 버튼으로 비동기 배포를 시작하며, 실행 중에는 `Abort / Cancel` 버튼이 활성화되어 원격 노드에 안전한 취소 시그널을 전달할 수 있습니다.
*   **Current Execution (실행 메타데이터 요약)**:
    *   개별 노드 탭 선택 시: Execution ID, Target Node, Git Branch, Before/After Commit Hash, Started At, 실시간 Duration 소요 시간, 프로세스 종료 코드(Exit Code)를 정밀 출력합니다.
    *   All Nodes 탭 선택 시: 클러스터 전체 노드들의 실행 상태와 소요 시간을 한눈에 비교하는 카드 요약 목록을 표시합니다.

#### 우측 실시간 터미널 패널

*   **동적 노드 탭 바**:
    *   다중 노드 배포 시 상단에 `All Nodes` 통합 탭 및 각 노드별(`node1`, `node2` 등) 탭이 자동 생성됩니다. 탭마다 실시간 실행 상태 뱃지(`RUNNING`, `SUCCESS`, `FAILED`)가 동적으로 업데이트됩니다.
*   **터미널 제어 도구**:
    *   **Daemon Logs 드롭다운**: 배포 또는 재시작 시 발생할 수 있는 이상 현상을 즉각 진단할 수 있도록, 대상 노드의 `daemon-stderr.log` 및 `daemon-stdout.log`의 최근 로그(200줄)를 터미널로 직접 불러옵니다.
    *   **Auto-scroll 토글 스위치**: 로그 출력 시 최하단으로 자동 스크롤 여부를 제어합니다.
    *   **Clear Terminal 버튼**: 현재 선택된 탭의 터미널 출력을 깨끗이 비웁니다.
    *   **Download Logs 버튼**: 현재 탭의 전체 터미널 텍스트 로그를 로컬 파일(`.log`)로 즉시 다운로드합니다.
*   **ANSI 컬러 터미널**: 스크립트에서 출력되는 ANSI 색상 코드를 실시간 파싱하여 성공(초록), 에러(빨강), 경고(노랑), 정보(파랑) 등 가독성 높은 라이브 스트림 콘솔을 렌더링합니다.

#### 빌드 및 배포 감사 이력 모달

화면 상단의 `Audit Trail` 버튼을 클릭하면 배포 작업의 이력과 암호학적 무결성을 검증할 수 있는 전용 감사 팝업 창(`cluster/build/audit/`)이 호출됩니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-build-audit-trail.png" class="border" alt="Build & Deployment Audit Trail Screen" %}

*   **상단 도구 모음**:
    *   **Go to Build Console**: 특정 이력의 실행 컨텍스트(Execution ID)를 유지한 채 실시간 빌드 콘솔 화면으로 즉시 전환합니다.
    *   **Print Report**: 브라우저의 인쇄 대화상자를 호출하며, 헤더와 필터 패널이 자동으로 숨겨지고 인쇄용 고대비 레이아웃으로 최적화된 감사 보고서를 출력합니다.
    *   **Export CSV Report**: 현재 설정된 검색 필터(노드, 상태, 검색어) 조건이 반영된 전체 감사 이력 데이터를 스프레드시트 호환 CSV 파일로 즉시 다운로드합니다.
*   **검색 및 필터 패널**:
    *   **Target Node**: 특정 노드 또는 전체 노드로 필터링합니다.
    *   **Status**: 실행 결과 상태(`SUCCESS`, `FAILED`, `RUNNING`, `CANCELLED`)별로 조회합니다.
    *   **Build Period**: `Today`, `7D`, `30D` 빠른 프리셋 버튼 및 시작일/종료일 날짜 범위를 지정하여 기간별 이력을 조회합니다.
    *   **Keyword Search**: Execution ID, 스크립트명, 커밋 해시, 실행자(Requester) 계정명 등 통합 키워드 검색을 지원합니다.
*   **감사 이력 테이블**:
    *   각 행마다 Execution ID, 대상 노드, 스크립트명, 실행자, 실행 상태 뱃지, Git 커밋 변경 내역(Before 커밋 → After 커밋 및 브랜치명), 시작 시각, 소요 시간(Duration), SHA-256 무결성 검증 뱃지가 표시됩니다.
*   **상세 검증 리포트 모달 (`Detail` 버튼)**:
    *   **Integrity Check 배너**: SHA-256 암호학적 해시 검증을 통해 저장된 실행 기록과 로그가 위변조되지 않았음을 증명하는 `Cryptographically Valid & Untampered` 녹색 뱃지를 출력합니다.
    *   **상세 검증 속성**: Execution ID(빌드 콘솔 바로가기 링크 포함), 타겟 노드, 실행 스크립트, 실행자, 실행 상태 및 종료 코드(Exit Code), 시작/종료 시각, 정확한 소요 시간(초 단위), Git 브랜치, Before/After 커밋 해시, Git 커밋 메시지, SHA-256 Digest 해시 전문, 및 실행 실패 시 상세 에러 요약(Error Summary)을 제공합니다.
*   **터미널 로그 뷰어 모달 (`Logs` 버튼)**:
    *   데이터베이스에 영구 보존된 당시의 전체 콘솔 출력 스트림(`Console Output Stream`)을 실시간 복원하여 ANSI 컬러 터미널 창으로 렌더링합니다.
    *   **Line Nos & Word Wrap 토글**: 로그 행 번호 표시(`Line Nos`) 및 긴 라인 자동 줄바꿈(`Word Wrap`) 옵션을 즉시 전환할 수 있습니다.
    *   **Download Full Log 버튼**: 당시 출력된 전체 텍스트 로그를 로컬 PC로 즉시 다운로드합니다.

> **심화 가이드**: 원격 배포 파이프라인의 내부 아키텍처, 프로세스 독립적 안전 재시작(`DetachedRestartRunner`), 다중 노드 빌드 락 메커니즘 및 릴리즈 운영 정책에 대한 상세한 내용은 [Aspectow Console 원격 빌드 및 배포 가이드](/ko/docs/aspectow/console/build-and-deployment/) 문서를 참조하십시오.

### 3.3. 원격 명령 센터

클러스터 내의 원하는 대상 노드로 원격 명령(System Info, Execute Translet, APON/JSON 기반 관리자 명령 등)을 발송하고 취합된 결과를 확인하는 Command Center입니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-remote-commands.png" class="border" alt="Remote Commands Center Screen" %}

#### 화면 레이아웃

좌측의 **명령 실행 이력(Execution History) 패널**과 우측의 **명령 작성(대상 노드·명령 입력) 및 통합 결과 출력(Command Result) 패널**로 분할되어 있습니다.

#### 대상 선택기 (`Target Nodes`)

명령을 수행할 클러스터 대상을 4가지 모드로 유연하게 선택합니다:
*   **All Service Nodes**: 콘솔 노드를 제외한 전체 서비스 노드로 명령을 발송합니다.
*   **All Nodes in Cluster**: 콘솔 노드를 포함한 클러스터 내 모든 노드로 일괄 발송합니다.
*   **Specific Group**: 특정 노드 그룹을 지정하여 해당 그룹 소속 노드들로 발송합니다.
*   **Individual Node**: 특정 단일 노드만 지정하여 명령을 발송합니다.

#### 명령 에디터 및 템플릿 (`Load Template`)

수행할 프레임워크 명령이나 파라미터 페이로드를 작성하는 입력창입니다. 우측 상단의 **`Load Template`** 드롭다운을 통해 자주 쓰는 명령 템플릿(`System Info`, `Execute Translet`, 및 `SUPER_ADMIN` 전용 `Restart Daemon`)을 즉시 에디터에 채울 수 있습니다. 작성 후 **`Dispatch Command`** 버튼을 클릭하면 비동기 명령 버스를 통해 대상 노드로 명령이 전달 및 실행됩니다.

#### 통합 명령 결과 출력 (`Command Result`)

대상 노드들로부터 반환된 실행 결과가 하나의 통합 결과 패널에 `[Node: {nodeId}]` 헤더 블록 단위로 구분되어 출력됩니다.
*   **Success / Error 구분**: 정상 응답과 오류 응답이 시각적으로 구분되어 표시되며, 다중 노드 동시 실행 시 각 노드별 응답을 위아래로 한눈에 비교할 수 있습니다.
*   **Copy All 버튼**: 패널 상단의 복사 버튼을 눌러 취합된 전체 노드 실행 결과를 클립보드로 일괄 복사할 수 있습니다.

#### 명령 실행 이력 패널 (`Execution History`)

과거 실행했던 명령들의 기록이 타임스탬프, 타겟 노드 요약, 성공/실패 뱃지, 명령 텍스트 미리보기 형태로 저장됩니다. 히스토리 항목을 클릭하면 작성 에디터에 해당 명령과 타겟 설정이 즉시 복원되어 손쉽게 재실행할 수 있습니다.

### 3.4. 스케줄러 관리자

클러스터 환경에 등록된 Aspectran Scheduler 서비스 및 분산 잡(Job)을 모니터링하고 통제하는 화면입니다. 상단 뷰 전환 컨트롤을 통해 전체 노드를 한눈에 관찰하는 **대시보드 뷰**와 특정 노드를 집중 제어하는 **상세 보기 뷰**의 두 가지 뷰 모드를 지원합니다.

#### 대시보드 뷰

클러스터 전체 노드의 스케줄러 가동 상태와 통합 로그를 종합 관찰하는 뷰 모드입니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-dashboard.png" class="border" alt="Scheduler Manager Dashboard View" %}

*   **요약 지표 카운터**: 클러스터 전체의 Active Schedules(활성 스케줄 수), Active Jobs(활성 잡 수), Isolated Items(격리 항목 수) 및 Target Node 수치를 한눈에 조망합니다.
*   **전체 노드 카드 그리드**: 클러스터 내 각 노드가 그리드 카드로 렌더링됩니다. 노드 카드에는 노드 타이틀, 소속 그룹, 헬스 상태(Live/Dead/Connecting LED 인디케이터) 및 실행 중인 스케줄/잡의 수치가 표시됩니다. 특정 노드 카드를 클릭하면 펄싱(Pulsing) 애니메이션과 함께 해당 노드의 상세 보기 뷰로 즉시 전환됩니다.
*   **클러스터 통합 스케줄러 로그 콘솔**: 화면 하단에 위치한 다크 테마 콘솔 박스로, **클러스터 내 모든 노드에서 발생하는 스케줄러 시작, 종료, 트리거 실행 및 에러 로그**가 실시간으로 수집 및 스트리밍됩니다. 로그 일시정지(Pause), 화면 지우기(Clear), 로그 창 전체 화면(Expanded) 확장 기능을 제공합니다.

#### 상세 보기 뷰

노드 셀렉터를 통해 선택한 특정 노드의 스케줄러 서비스를 집중 모니터링하고 스케줄 및 잡(Job)을 동적으로 통제하는 뷰 모드입니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-detail-view.png" class="border" alt="Scheduler Manager Detail View Screen" %}

*   **스케줄러 서비스 카드**: 선택된 노드에 등록된 스케줄러 서비스명(`serviceName`)과 소속 컨텍스트(`Context: {contextName}`), 전체 스케줄 및 활성 잡 수량을 한눈에 보여줍니다.
*   **스케줄 목록 및 격리(`Isolated`) 상태 표시**: 각 스케줄 항목마다 **Schedule ID**, **Trigger / Expression**(예: Cron 표현식 `0 0/5 * * * ?` 또는 Simple Interval), 현재 상태 뱃지(`ACTIVE` / `DISABLED`), 그리고 활성/비활성 토글 스위치를 제공합니다. 특정 노드에 단독 격리 실행되도록 설정된 스케줄(`isolated`)에는 자물쇠(Lock) 아이콘이 함께 표시되며 원격 오조작을 막기 위해 토글 스위치가 비활성화(`disabled`) 상태로 보호됩니다.
*   **확장 가능한 하위 잡 목록 (`Jobs in this Schedule`)**: 각 스케줄 행을 펼치면 해당 스케줄에 연결된 개별 잡(`translet` 실행 대상 및 개별 활성/비활성 스위치)이 하위 리스트로 표시되어 스케줄 단위뿐 아니라 개별 잡 단위까지 동적으로 제어할 수 있습니다.
*   **실시간 스케줄러 로그 (`Live Scheduler Logs`)**: 선택한 특정 노드에서 발생하는 스케줄러 실행 로그만 필터링하여 실시간 테일링으로 관찰할 수 있으며, 로그 창 최상단으로 스크롤 시 과거 로그를 불러오는 **역방향 무한 스크롤(`Loading previous logs...`)**을 지원합니다.

#### 스케줄러 일괄 제어 모달

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-bulk-control.png" class="border" alt="Scheduler Manager Bulk Control Modal" %}

클러스터 내 여러 노드에 분산 등록된 특정 스케줄(Schedule)이나 잡(Job)을 상대로 한 번에 일괄 제어 명령을 실행합니다.
*   **1. Select Target Nodes**: `Select All` / `Deselect All` 버튼 및 **`Exclude Console`** 체크박스(콘솔 노드를 일괄 제어 대상에서 제외)를 통해 클러스터 내 대상 노드를 신속하게 선택합니다. 스케줄러 서비스가 등록되지 않은 노드는 **`[NO SCHEDULER]`** 인디케이터와 함께 선택 불가 상태로 명확히 구분됩니다.
*   **2. Service Name (선택 사항)**: 제어를 적용할 스케줄러 서비스 이름을 지정합니다. (비워둘 경우 모든 서비스에 매칭 적용)
*   **3. Target Type & ID**: 제어할 대상을 `Schedule` 또는 `Job` 단위로 선택하고, 대상 식별자(Schedule ID 또는 Job ID, 예: `SyncBackupSchedule`)를 입력합니다.
*   **4. Action (일괄 제어 액션)**:
    *   **ENABLE (일괄 활성화)**: 선택 노드들의 대상 스케줄/잡을 동시 활성화합니다.
    *   **DISABLE (일괄 비활성화)**: 선택 노드들의 대상 스케줄/잡을 동시 비활성화(일시 정지)합니다.

## 4. 실시간 모니터링 (Aspectow AppMon)

Console 내에 통합된 AppMon 엔진을 통해 애플리케이션의 실시간 활동, JVM 리소스, 세션 및 로그 스트리밍을 감시합니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/appmon-v4-dashboard-dark.png" class="border" alt="AppMon Live Monitoring Dashboard" %}

### 4.1. 노드 그룹 및 애플리케이션 탭 내비게이션

*   **노드 그룹 탭**: 서버 그룹이나 클러스터를 논리적으로 분리하여 전환합니다.
*   **애플리케이션 탭**: 도메인 내의 개별 애플리케이션 인스턴스를 전환하며, 탭 이동 시에도 심리스하게 모니터링 데이터가 동기화됩니다.

### 4.2. 서버 리소스 및 성능 지표

*   **CPU & Heap Status**: 서버 CPU 사용률과 JVM 힙 메모리의 현재 사용량 및 최대 한도를 게이지·수치 차트로 실시간 비교하여 리소스 병목, GC 상태 및 메모리 누수를 감지합니다.
*   **Thread Pool & DB 커넥션 풀**: 인스턴스 런타임 구성에 따라 **Undertow Thread Pool** 또는 **Netty Thread Pool**의 활성·전체 스레드 수와 **HikariCP** 데이터베이스 커넥션 풀(Active, Idle, Total, Awaiting) 지표 등을 동적으로 모니터링하여 서버 동시 처리 부하를 점검합니다.
*   **Activity Status**: Active Activity(현재 동시 처리 중인 실시간 요청 수, 예: `11`), Current Period Count(현재 5분 주기의 신규 유입 수, 예: `+94`), Cumulative Total(서버 가동 후 누적 전체 활동 수, 예: `12883893`).
*   **5분 주기 집계 타이머**: 하단의 타이머(예: `280/300`)가 300초(5분) 집계 구간의 진행 상태를 나타냅니다. `300/300` 도달 시 집계 데이터를 DB에 저장하고 차트에 반영합니다.

### 4.3. Canvas 기반 트래픽 시각화

사용자 요청(Activity)이 화면 좌측에서 우측으로 이동하는 '총알(Bullet)' 애니메이션으로 실시간 시각화됩니다.
*   **응답 시간 비례 감속**: 응답 시간이 길수록 총알 속도가 최대 60%까지 감속되어 시스템 지연을 시각적으로 체감시킵니다.
*   **체류 시간 & 핫스팟 (Hot Core)**: 무거운 요청일수록 우측 벽면에 오래 박혀 머무르며, 활동 지수가 높은 헤비 유저의 요청은 총알 중심에 **하얀 핵(Hot Core)**이 생성되어 즉시 눈에 띕니다.
*   **상태별 색상**: 초록색(정상), 노란색(500ms 이상 지연), 빨간색(오류 발생).

### 4.4. 세션 관리 및 IP 기반 국가 식별

*   **IP 기반 Geo Location**: 접속자의 IP 주소를 해석하여 국가별 국기 아이콘을 실시간 표시합니다.
*   **세션별 활동 카운트**: 활성 세션 리스트와 함께 각 세션이 발생시킨 실시간 활동량을 숫자로 보여주어 헤비 유저를 탐지합니다.

### 4.5. 다차원 차트 및 전문 로그 콘솔

*   **시계열 분석 차트**: Activities & Sessions 추이를 5분, 시간, 일, 월, 년 단위로 전환해가며 장단기 트래픽 흐름을 분석합니다.
*   **실시간 로그 테일링**: 소켓 기반으로 서버 로그를 지연 없이 스트리밍하며 일시정지(Pause), 화면 지우기(Clear), 전체 화면(Full-screen)을 지원합니다.
*   **역방향 무한 스크롤 (Previous Logs)**: 로그 박스 최상단으로 스크롤 시 '이전 로그 더 보기' 버튼이 활성화되어, 실시간 스트리밍 중에도 과거 로그 데이터로 거슬러 올라가 전후 맥락을 탐색할 수 있습니다.

## 5. 프레임워크 진단

Aspectran 프레임워크의 런타임 가동 환경, 코어 엔진 및 인프라 컴포넌트의 설정 스펙을 정밀 진단하고 내부 아키텍처 구조를 심층 분석하는 섹션입니다.

### 5.1. 프레임워크 컴포넌트 뷰어

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-framework-components.png" class="border" alt="Framework Components Viewer" %}

현재 실행 중인 애플리케이션의 `ActivityContext` 및 `BeanRegistry`에 등록된 핵심 프레임워크 컴포넌트들의 런타임 설정 상태, 동작 파라미터 및 연결 사양을 실시간으로 탐색하고 시각화하는 진단 도구입니다.

`aspectow-node`의 `ComponentInspectorService`를 기반으로 구동되며, 런타임 리플렉션과 안전한 컴포넌트 인스펙터(`ComponentInspector`) 체계를 통해 외부 모듈에 대한 불필요한 하드 의존성 없이 무중단으로 스펙 데이터를 추출합니다.

#### 상단 제어 바 및 대상 선택기

*   **Target Group (클러스터 대상 노드 그룹 선택)**:
    *   `Local Node`: 현재 관제 콘솔이 구동 중인 로컬 노드의 프레임워크 컴포넌트를 직접 검사합니다.
    *   `원격 노드 그룹 (Target Group)`: 클러스터 환경(Gateway Mode 등)에서 특정 서버 그룹을 선택하면, 비동기 원격 명령 버스(`RemoteCommandManager`)를 통해 해당 노드들의 컴포넌트 스펙을 수집하여 중앙 콘솔에서 원격 진단할 수 있습니다.
*   **Refresh 버튼**: 대상 노드의 컴포넌트 상태를 즉시 재조회하여 캐시를 무효화하고 최신 스펙으로 화면을 갱신합니다.
*   **Status Pill 뱃지**: 데이터 조회 상태(`READY`, `LOADING`, `ERROR`)를 실시간으로 표시합니다.

#### 다중 컨텍스트 탭 내비게이션 (Context Tabs)

Aspectran의 계층형 또는 다중 컨텍스트 구성을 완벽히 지원합니다. 상단 탭 바에 로딩된 모든 `ActivityContext` 목록(예: `root`, 서브 컨텍스트)이 탭으로 자동 나열되며, 탭 클릭 시 해당 컨텍스트 범위에 등록된 빈과 컴포넌트들로 즉시 전환됩니다.

#### 좌측 컴포넌트 카탈로그 패널

*   **실시간 컴포넌트 필터**: 검색 입력창(`Filter components...`)에 컴포넌트 이름, 빈 ID, 카테고리를 입력하여 원하는 컴포넌트를 즉시 필터링합니다.
*   **컴포넌트 리스트 카드**:
    *   **Component Type & Icon**: 컴포넌트 유형에 매칭된 직관적인 아이콘(데이터베이스, 렌더러, 스케줄러, 세션, 보안 등)이 함께 표시됩니다.
    *   **Display Name & Bean ID**: 컴포넌트의 식별 명칭과 빈 등록 ID가 고정폭 폰트로 표기됩니다.
    *   **Category 뱃지**: 컴포넌트의 소속 카테고리(`Core`, `Web`, `Data`, `Session`, `Schedule`, `Template` 등)가 뱃지로 구분됩니다.
    *   **활성 선택 상태**: 선택된 컴포넌트는 하이라이트 표시되어 우측 상세 스펙 패널과 동기화됩니다.

#### 우측 상세 스펙 패널 및 유형별 전용 뷰

상단 헤더에는 컴포넌트 제목, 카테고리 뱃지와 함께 **Raw Data 토글 버튼**이 위치하여 구조화된 시각 뷰와 원시 APON 뷰를 손쉽게 오갈 수 있습니다.

*   **공통 일반 속성 (General Properties)**:
    *   컴포넌트 ID, 빈 구현 클래스 전체 경로(`className`), 빈 스코프(`singleton`, `prototype`, `request`, `session`), Lazy Init 활성화 여부, 팩토리 메서드 유무 등 기본적인 빈 라이프사이클 메타데이터를 테이블 형태로 제공합니다.
*   **17종 핵심 컴포넌트 전용 시각화 뷰 (및 범용 APON 뷰)**:
    1.  **Multipart Form Data Parser (`MultipartFormDataParser`)**:
        *   웹 파일 업로드 처리기의 핵심 파라미터를 시각화합니다.
        *   **임시 저장 디렉터리 (`Temp File Dir`)**: 파일 업로드 시 사용되는 디렉터리 경로.
        *   **용량 제한 지표**: 최대 요청 크기(`Max Request Size`), 최대 단일 파일 크기(`Max File Size`), 인메모리 버퍼 임계 크기(`Max In-Memory Size`)를 인간 친화적인 바이트 포맷팅(예: `10 MB`, `100 MB`, `256 KB` 또는 `Unlimited`)으로 명확히 표기합니다.
        *   **확장자 화이트리스트/블랙리스트**: 허용된 파일 확장자(`Allowed Extensions`) 및 차단된 파일 확장자(`Denied Extensions`)를 녹색/적색 태그 뱃지로 렌더링하여 보안 업로드 정책을 즉시 점검할 수 있습니다.
    2.  **MyBatis SQL 세션 팩토리 (`SqlSessionFactory`)**:
        *   MyBatis 매퍼 및 데이터베이스 연동 환경을 정밀 진단합니다.
        *   **Environment & DataSource**: MyBatis 환경 ID(`Environment ID`), 트랜잭션 팩토리 및 데이터소스 클래스 정보.
        *   **매퍼 지표 통계 카드**: 등록된 전체 Mapped Statements 개수, Type Aliases 개수, Type Handlers 개수를 카운터 카드로 출력합니다.
        *   **엔진 실행 옵션**: 기본 실행자 모드(`Executor Type`: `SIMPLE`, `REUSE`, `BATCH`), 2차 캐시 활성화 여부(`Cache Enabled`), 지연 로딩 여부(`Lazy Loading Enabled`)를 토글 뱃지로 표시합니다.
    3.  **템플릿 렌더러 (`TemplateRenderer`)**:
        *   FreeMarker, Pebble, Thymeleaf 등 뷰 템플릿 엔진의 설정을 검증합니다.
        *   **엔진 구현 정보**: 템플릿 렌더러 구현 클래스 및 기본 문자셋 인코딩(`Default Encoding`, 예: `UTF-8`).
        *   **템플릿 규칙 통계**: 등록된 총 템플릿 규칙 수(`Template Rules Count`) 및 캐시 활성화 여부.
        *   **등록 템플릿 규칙 목록**: 애플리케이션에 정의된 개별 템플릿 규칙 명칭들을 인라인 태그 뱃지 목록으로 한눈에 열람할 수 있습니다.
    4.  **스케줄러 서비스 (`SchedulerService`)**:
        *   Quartz 기반 백그라운드 스케줄링 엔진의 내부 가동 상태를 감시합니다.
        *   **라이프사이클 뱃지**: 스케줄러의 실제 구동 상태(`ACTIVE`, `BUSY`, `PAUSED`)를 실시간 반영합니다.
        *   **스레드 및 저장소**: 워커 스레드 풀 크기(`Thread Pool Size`), JobStore 클래스 타입, 누적 실행 완료 잡 수(`Executed Jobs Count`).
        *   **등록된 스케줄 규칙 테이블**: 등록된 모든 스케줄 규칙(Schedule Rule)의 ID, 트리거 유형(`Cron` vs `Simple Interval`), Cron 표현식 및 실행 대기열 현황을 테이블로 요약합니다.
    5.  **세션 매니저 및 캐시 (`SessionManager` & `SessionCache`)**:
        *   컨텍스트에 구성된 HTTP 및 웹 세션 관리의 핵심 정적 규격, 캐시 한도 및 영속 저장소 사양을 점검합니다. 실시간 동적 세션 모니터링은 `AppMon`에 일임하고, 컴포넌트 뷰어에서는 노드 그룹의 선언적 구성 규격에 집중합니다.
        *   **핵심 규격 하이라이트**: 기본 세션 유휴 타임아웃(`Default Max Idle Seconds`, 초 단위를 `30m`, `1h` 등 가독성 높은 시간 단위로 변환 출력), 노드당 최대 활성 세션 허용 한도(`Max Active Sessions Limit`), 세션 클러스터링 모드(`Cluster` vs `Standalone`) 및 세션 저장소 유형을 상단 카드로 시각화합니다.
        *   **세션 정책 및 캐시 스펙 그리드**: 세션 캐시 구현체(`DefaultSessionCache` 등), 세션 저장소 구현체(`FileSessionStore`, `RedisSessionStore`, `In-Memory`), 신규 미인증 세션 유휴 타임아웃(`Max Idle for New Sessions`), 백그라운드 만료 정리 주기(`Scavenging Interval`), 캐시 유휴 축출 주기(`Cache Eviction Idle Time`), 세션 생성 즉시 저장 여부(`Save On Create`), 로드 불가 세션 삭제 여부(`Remove Unloadable Sessions`)를 상세 그리드로 제공합니다.
        *   **저장소 위치 및 연결 정보**: 파일 기반 저장소의 절대 경로(`Store Dir`) 또는 비밀번호가 안전하게 마스킹된 Redis 접속 URI(`Store URI`)를 명확히 표기합니다.
    6.  **로케일 리졸버 (`LocaleResolver`)**:
        *   다국어 지원 및 타임존 결정 정책을 확인합니다.
        *   **기본 환경**: 시스템 기본 로케일(`Default Locale`, 예: `ko_KR`, `en_US`) 및 기본 타임존(`Default TimeZone`).
        *   **지원 로케일 목록**: 서비스에서 공식 지원하는 로케일 목록을 태그 뱃지로 나열합니다.
        *   **쿠키 리졸버 상세 설정**: 쿠키 기반 로케일 리졸버 구동 시 쿠키 이름(`Cookie Name`), 최대 유효기간(`Max-Age`), 적용 경로(`Path`), 도메인(`Domain`), `Secure` 플래그 및 `HttpOnly` 보안 플래그 설정 테이블을 제공합니다.
    7.  **CORS 프로세서 (`CorsProcessor`)**:
        *   교차 출처 리소스 공유(CORS) 보안 규칙을 검증합니다.
        *   **허용 오리진 (`Allowed Origins`)**: 허용된 도메인 및 와일드카드 패턴 목록.
        *   **허용 HTTP 메서드 (`Allowed Methods`)**: 허용된 요청 메서드(`GET`, `POST`, `PUT`, `DELETE`, `OPTIONS` 등)를 색상 뱃지로 표기.
        *   **헤더 정책**: 클라이언트 요청 허용 헤더(`Allowed Headers`) 및 브라우저에 노출할 응답 헤더(`Exposed Headers`) 목록.
        *   **보안 자격증명**: 쿠키/인증 정보를 포함한 요청 허용 여부(`Allow Credentials`: `true`/`false`), 브라우저 Preflight 캐시 최대 유효시간(`Max Age`).
    8.  **Redis 클라이언트 및 커넥션 풀 (`RedisConnectionPoolConfig` & `RedisURI`)**:
        *   Lettuce 기반 Redis 연결 및 풀 인프라를 진단합니다.
        *   **엔드포인트 정보**: 접속 호스트, 포트 번호, 타겟 데이터베이스 인덱스 번호.
        *   **커넥션 풀 설정**: 최대 커넥션 수(`Max Total`), 최소 유휴 커넥션 수(`Min Idle`), 최대 유휴 커넥션 수(`Max Idle`).
        *   **보안 및 마스킹된 URI**: SSL/TLS 보안 프로토콜 활성화 여부와 함께, 계정 비밀번호가 암호학적으로 마스킹된 접속 URI(`redis://:********@host:port/db`)를 안전하게 표출합니다.
    9.  **프레임워크 코어 및 확장 인프라 컴포넌트 (`DataSource`, `EntityManagerFactory`, `AsyncTaskExecutor`, `EventPublisher`, `MessageSource`, `ApplicationAdapter`, `ViewDispatcher`, `SseEmitterRegistry`, `Server` 등)**:
        *   위 상세 항목 외에도 **DataSource**, **AsyncTaskExecutor**, **EventPublisher**, **MessageSource**, **ApplicationAdapter**, **EntityManagerFactory**, **ViewDispatcher**, **SseEmitterRegistry**, **Server**를 포함한 총 **17종 전용 스펙 렌더러**가 제공되며, 컨텍스트의 기본 식별자·프로필·풀/큐 사양·스레드/네트워크 바인딩·SSE 구독 레지스트리 통계를 체계적으로 시각화합니다. 전용 렌더러에 해당하지 않는 기타 컴포넌트는 **범용(Generic) APON 스펙 뷰**로 자동 렌더링됩니다.
*   **원시 데이터(Raw Data) 뷰어 모드**:
    *   상단의 `Raw Data` 버튼을 클릭하면 파싱된 원시 스펙 데이터가 **APON(Aspectran Parameters Object Notation)** 구문 강조 코드 블록으로 즉시 전환되어, 세부 디버깅이나 설정 파일 이식 시 필요한 전체 속성 트리를 직접 점검하고 복사할 수 있습니다.

### 5.2. 프레임워크 해부 뷰어

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-framework-anatomy.png" class="border" alt="Framework Anatomy Viewer" %}

Aspectran의 심장부인 `ActivityContext`에 로딩된 모든 프레임워크 설정, 빈(Bean), 트랜슬릿(Translet), AOP 어스펙트, 스케줄러, 템플릿 및 타입 변환 규칙을 해부학적(Anatomy) 관점에서 심층 분석하고 시각화하는 진단 도구입니다.

`aspectow-node`의 `AnatomyDataService`를 통해 런타임에 메모리에 적재된 규칙 객체(`*Rule`)들을 프레임워크의 고유 데이터 포맷인 **APON(Aspectran Parameters Object Notation)** 구조로 완전하게 역직렬화하여, 애플리케이션의 실제 동작 청사진을 투명하게 관찰할 수 있도록 지원합니다.

#### 상단 제어 바 및 대상 선택기

*   **Target Group (클러스터 대상 노드 그룹 선택)**:
    *   `Local Node`: 콘솔이 구동 중인 로컬 노드의 `ActivityContext` 내부 해부 데이터를 조회합니다.
    *   `원격 노드 그룹 (Target Group)`: 클러스터에 참여 중인 원격 노드 그룹을 선택하면, 비동기 원격 명령 버스(`RemoteCommandManager`)를 통해 해당 노드로 해부 데이터 수집 명령을 발송하고 결과를 중앙에서 취합하여 원격 진단합니다.
*   **Refresh 버튼**: 대상 노드의 해부 데이터를 실시간으로 재수집하여 화면을 즉시 갱신합니다.
*   **Status Pill 뱃지**: 데이터 수신 및 파싱 상태(`READY`, `LOADING`, `ERROR`)를 직관적인 LED 색상 뱃지로 표기합니다.

#### 다중 컨텍스트 탭 내비게이션 (Context Tabs)

단일 JVM 내에서 여러 개의 `ActivityContext`가 계층적으로 구동되거나 독립적으로 공존하는 환경을 지원합니다. 로딩된 모든 컨텍스트 이름이 상단 탭으로 자동 생성되며, 탭을 클릭하여 각 컨텍스트에 격리된 규칙 집합으로 즉시 전환할 수 있습니다.

#### 좌측 계층형 규칙 탐색 패널

*   **실시간 규칙 필터**: 상단 검색창(`Filter items...`)을 통해 규칙 이름, 빈 ID, 클래스명, 트랜슬릿 경로 등을 실시간으로 필터링하여 원하는 대상을 신속하게 탐색할 수 있습니다.
*   **카테고리별 아코디언 트리**: 해부 데이터는 다음과 같은 핵심 프레임워크 영역별로 그룹화되며, 각 카테고리 헤더 옆에는 등록된 규칙의 총개수가 뱃지로 표시됩니다.
    *   클릭 시 해당 카테고리가 부드럽게 펼쳐지거나 접히며, 카테고리 내의 개별 규칙 아이템을 클릭하면 우측 상세 뷰어와 즉시 연동됩니다.

#### 8대 핵심 해부 데이터 카테고리

1.  **Configuration (프레임워크 환경 설정)**:
    *   애플리케이션 구동에 사용된 Aspectran 설정 파일의 전체 및 서브 설정을 APON 구조로 시각화합니다.
    *   `Full Configuration`: 시스템 전체 통합 구성 트리.
    *   `System Config`: 시스템 레벨 인프라 및 전역 설정.
    *   `Context Config`: 기본 컨텍스트, 프로필, 파라미터 규칙 설정.
    *   `Scheduler Config`: 스케줄러 서비스 기동 및 워커 스레드풀 설정.
    *   `Web Config`: 웹 모듈, 세션, 서블릿/네티 연동 및 요청 처리기 설정.
    *   `Daemon Config` / `Shell Config` / `Embed Config`: 구동 런타임 환경별 전용 구성.
    *   비밀번호, 시크릿 키 등 민감 데이터는 보안을 위해 정규표현식 기반의 자동 마스킹 처리가 적용되어 안전하게 표출됩니다.
2.  **Translet Rules (트랜슬릿 규칙)**:
    *   `TransletRuleRegistry`에 등록된 모든 트랜슬릿의 요청 라우팅 청사진을 검사합니다.
    *   요청 경로 패턴(URL Pattern), 허용 HTTP 요청 메서드(`GET`, `POST` 등), 파라미터 매핑 규칙.
    *   실행 액션(Action) 파이프라인: 액션 실행 순서, 메서드 호출 빈, 인자 전달 바인딩.
    *   응답 및 뷰 포워딩 규칙: 템플릿 뷰(Thymeleaf, FreeMarker, Pebble), 리다이렉트 경로, REST 응답 변환기 정의.
3.  **Bean Rules (빈 정의 규칙)**:
    *   `DefaultBeanRegistry`에 등록된 모든 컴포넌트 빈의 생명주기와 구성 규칙을 분석합니다.
    *   ID 기반 빈(`id`), 타입 기반 빈(`type`), 및 동적 설정 빈(`configurable`) 전체를 포함합니다.
    *   빈 고유 식별자, 구현 클래스 풀네임(`className`), 스코프(`singleton`, `prototype`, `request`, `session`), Lazy Init 지연 초기화 플래그.
    *   생성자 인자(`constructor`) 및 프로퍼티 주입(`property`) 명세, 팩토리 메서드(`factoryMethod`), Init/Destroy 라이프사이클 콜백 정의.
4.  **Event Listeners (이벤트 리스너)**:
    *   `EventListenerRegistry`에 등록된 이벤트 리스너 맵을 분석합니다.
    *   프레임워크 컨텍스트 수명 주기 및 빈 이벤트 발생 시 반응하는 대상 클래스별 리스너 메서드(`ListenerMethod`) 매핑 목록을 제공합니다.
5.  **Aspect Rules (AOP 어스펙트 규칙)**:
    *   `AspectRuleRegistry`에 등록된 관점 지향 프로그래밍(AOP) 어스펙트의 동작 규칙을 해부합니다.
    *   포인트컷(Pointcut) 대상 트랜슬릿 패턴 및 빈 메서드 실행 조건.
    *   어드바이스(Advice) 실행 타이밍: `Before`, `After`, `Around`, `Finally` 실행 시점 정의.
    *   예외 발생 시 처리기(`Exception Rule`) 및 전/후처리 트랜잭션 흐름 통제 규칙.
6.  **Schedule Rules (스케줄링 규칙)**:
    *   `ScheduleRuleRegistry`에 등록된 배치 및 백그라운드 잡(Job) 정의를 확인합니다.
    *   스케줄 고유 ID, 트리거 유형(`Cron` vs `Simple Interval`), Cron 표현식 주기.
    *   스케줄 트리거 발생 시 실행할 대상 잡(Job) 목록과 각 잡에 주입되는 파라미터 규칙.
7.  **Template Rules (템플릿 규칙)**:
    *   `DefaultTemplateRenderer`에 등록된 개별 템플릿 정의를 검토합니다.
    *   템플릿 식별 이름, 템플릿 소스 파일 리소스 경로, 템플릿 엔진 지정 및 인라인 템플릿 내용.
8.  **Type Converters (타입 변환기)**:
    *   `TypeConverterRegistry`에 등록된 데이터 타입 변환 매핑을 점검합니다.
    *   문자열 또는 다양한 객체 입력을 대상 자바 타입으로 변환하는 커스텀 `TypeConverter` 구현체와 타깃 클래스 바인딩 현황을 출력합니다.

#### 우측 APON 상세 뷰어 패널

*   **APON 구문 강조 렌더링**: 좌측 탐색 트리에서 특정 규칙을 선택하면, 해당 규칙의 원시 정의가 Aspectran 고유의 가독성 높은 구조적 객체 표기법인 **APON(Aspectran Parameters Object Notation)** 문법 강조(Syntax Highlighting)로 우측 패널에 즉시 렌더링됩니다.
*   **Copy to Clipboard 버튼**: 상단 헤더의 복사 버튼을 누르면 우측에 표시된 전체 APON 텍스트가 운영자 PC의 클립보드로 즉시 복사됩니다. 개발자는 이를 활용하여 런타임에 적용된 정확한 규칙 설정을 로컬 설정 파일(`.xml`, `.apon`)이나 테스트 코드로 손쉽게 이식할 수 있습니다.

### 5.3. 프레임워크 로깅

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-framework-logging.png" class="border" alt="Framework Logging" %}

애플리케이션 서버를 재기동하거나 설정 파일을 직접 수정하지 않고도, 로컬 및 클러스터 전체 노드의 로깅 엔진 상태와 로거(Logger)별 로그 레벨을 실시간으로 조회하고 동적으로 제어하는 **런타임 로깅 관리 화면**입니다. 좌측 사이드바의 `Framework` > `Logging` 메뉴(`/framework/logging/`)를 통해 접근할 수 있습니다.

Aspectran의 `LoggingContextManager` SPI와 Aspectow 노드의 `LoggingControlService` 및 `RemoteCommandManager`가 결합되어 동작하므로, 콘솔이 구동 중인 로컬 노드는 물론 원격 클러스터 노드까지 별도의 SSH 접속이나 JMX 설정 없이 웹 UI에서 일관된 방식으로 로깅 상태를 점검하고 즉시 변경 사항을 전파할 수 있습니다.

#### 타겟 그룹 및 노드(Target) 선택 제어

상단 타겟 선택 바에서는 어느 그룹 또는 개별 노드의 로깅 상태를 조회하고, 변경 사항을 그룹 전체에 동기화할지 특정 노드에만 적용할지를 직관적으로 제어합니다.

*   **Group 선택**: 클러스터 내 구성된 애플리케이션 그룹(그룹명 및 소속 노드 수 표시)을 선택합니다. 기본적으로 콘솔 자신이 속한 그룹이 자동 선택됩니다. 같은 그룹에 속한 노드들은 동일한 애플리케이션 구성을 공유하므로, 별도 노드를 지정하지 않으면 그룹 내 활성 대표 노드로부터 로깅 설정을 읽어옵니다.
*   **Target 선택 (다중 노드 그룹)**: 선택한 그룹에 노드가 2개 이상 포함된 경우, 조회 및 적용 단위를 선택할 수 있습니다:
    *   `All Nodes in Group`: 기본값으로, 그룹의 대표 활성 노드 상태를 화면에 표시하고, 변경 작업 시 **해당 그룹에 속한 모든 활성 노드**에 일괄 브로드캐스트하여 그룹 내 로그 설정을 동일하게 유지합니다.
    *   `개별 노드 (<nodeId>)`: 특정 1개 노드만 선택하여 해당 노드의 상태를 조회하고, **해당 노드에만** 변경 사항을 적용합니다(장애 추적 등 특정 인스턴스만 핀포인트로 디버깅할 때 유용하며, 비활성 `dead` 노드는 선택할 수 없습니다).
*   **현재 조회 노드 표시 배지 (`Viewing`)**: 상단 바의 `Viewing: <nodeId>` 배지를 통해 현재 화면에 표시된 설정이 실제로 어느 노드에서 읽어온 값인지(`Applies to Group` vs `Single Node` 적용 방식 포함)를 즉시 확인할 수 있습니다.
*   **Refresh 버튼 및 상태 배지**: 우측 새로고침 버튼을 통해 현재 대상의 로깅 상태를 즉시 재조회할 수 있으며, 우측 끝 상태 배지(`READY`, `LOADING...`, `ERROR`, `FAILED`, `READ-ONLY (DEMO/VIEWER)`)로 현재 통신 및 제어 가능 상태를 직관적으로 확인할 수 있습니다.

#### 역할 기반 읽기 전용 보호 및 감사 추적

로깅 설정 변경은 운영 중인 서버의 디스크 I/O와 성능에 직접적인 영향을 미칠 수 있으므로 엄격한 권한 통제와 감사 기록이 적용됩니다.

*   **권한별 제어 (`SUPER_ADMIN`, `ADMIN` vs `DEMO`, `VIEWER`)**: `SUPER_ADMIN` 또는 `ADMIN` 역할을 가진 관리자만 로그 레벨 변경, 초기화 및 그룹별 추적 규칙 추가/삭제를 수행할 수 있습니다. `DEMO` 역할이거나 관리자 권한이 없는 계정(`VIEWER`, `BUILDER` 등)은 `readOnly` 모드로 동작하여 화면에 `READ-ONLY (DEMO/VIEWER)` 배지가 표시되고 `Adjust Level`, `Reset`, `Reset All`, `Apply`, `Clear`, 규칙 삭제(`×`) 등 모든 수정 UI가 숨겨집니다. 또한 백엔드 `LoggingActivity` 엔드포인트(`/level`, `/reset`, `/group-level`, `/group-reset`)에서도 요청 시점에 권한을 재검증하여 비인가 변경 시도를 `403 Forbidden`으로 차단합니다.
*   **보안 감사 로깅**: 로깅 변경 작업이 실행되면 백엔드 로그에 `[AUDIT][LOGGING]` 태그와 함께 수행자(`actor`), 적용 범위(`scope`: `group` 또는 `node`), 대상 그룹(`group`), 대상 노드(`nodeId`) 및 변경된 로거/레벨 상세 내역이 기록됩니다.

#### Logging Status 요약 카드

선택된 노드의 로깅 서브시스템 초기화 상태와 환경 구성을 한눈에 확인하는 요약 카드입니다.

*   **Engine**: 현재 노드의 로깅 엔진 구동 모드(`PROGRAMMATIC` 또는 `EXTERNAL_XML`)를 배지로 표시합니다. Aspectran의 내장 프로그래밍 방식 로깅 구성기(`LoggingConfigurator`)가 활성화되었는지, 외부 XML 설정(`logback.xml` 등)을 따르고 있는지를 즉시 판별할 수 있습니다.
*   **Boot Replay**: 애플리케이션 부팅 초기 로깅 시스템이 완전히 초기화되기 전에 발생한 부트 이벤트를 버퍼링했다가 초기화 완료 후 재실행(Replay)한 이벤트 건수(`replayedBootEventCount`)를 표시합니다.
*   **Logs Dir**: 현재 노드에 해석된 로그 디렉터리 경로(`logsDir`)를 표시합니다(미설정 시 `(default)`). 긴 경로는 말줄임표로 정리되며 마우스 오버 시 전체 경로 툴팁을 제공합니다.
*   **Appenders**: 현재 로깅 컨텍스트에 활성화되어 있는 어펜더(예: `CONSOLE`, `FILE` 등) 목록을 배지 형태로 나열합니다.

#### 실시간 로거 목록 및 동적 레벨 제어 (좌측 패널)

선택한 노드에 등록된 로거 목록을 필터링하고 각 로거의 런타임 로그 레벨(`TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR`, `OFF`)을 즉시 변경하거나 상속 상태로 되돌립니다.

*   **표시 범위 토글 (`Configured Only` / `All Loggers`)**: 기본값인 `Configured Only`에서는 명시적으로 레벨이나 어펜더가 설정되었거나 초기 구성 시점의 기준 레벨(`Initial`)이 존재하는 주요 로거만 집중적으로 보여줍니다. 따라서 초기 설정이 있는 로거를 런타임에 `(inherit)` 상태로 전환하더라도 `Configured Only` 목록에서 사라지지 않고 계속 남아 변경 상태를 확인하거나 원래 설정으로 복원할 수 있습니다. `All Loggers`로 전환하면 애플리케이션과 라이브러리 전반에 생성된 모든 런타임 로거를 조회하며, 우측 배지에 현재 필터 조건과 일치하는 로거 수가 실시간으로 표시됩니다.
*   **레벨 필터 및 이름 검색**: 레벨 드롭다운(`All Levels` 또는 `TRACE`~`OFF`)으로 특정 유효 레벨에 해당하는 로거만 추려내거나, 검색창(`Search logger name...`)에 패키지 또는 클래스명을 입력해 실시간으로 대상을 필터링할 수 있습니다. 검색어 초기화(`×`) 버튼과 엔터 키 재조회도 지원합니다.
*   **초기 레벨(`Initial`), 설정 레벨(`Configured`), 유효 레벨(`Effective`) 구분 및 변경 표시**:
    *   `Initial`: 애플리케이션 부팅 및 로깅 초기화 시점에 캡처된 기준 레벨을 표시합니다(초기 설정이 없던 로거는 `(inherit)`).
    *   `Configured`: 현재 런타임에서 해당 로거에 명시적으로 지정된 레벨을 표시합니다(미지정 또는 상속 전환 시 `(inherit)`).
    *   `Effective`: 상위 로거 또는 `ROOT`로부터의 상속 규칙까지 반영되어 실제 런타임에 적용 중인 유효 레벨을 표시합니다.
    *   **변경 상태 강조 (`Modified`)**: 런타임 조작으로 `Configured` 값이 `Initial` 값과 달라진 로거는 행(또는 모바일 카드)이 경고 강조 스타일로 하이라이트되고 로거 이름 옆에 **`Modified`** 배지가 표시되어, 초기 설정에서 벗어난 항목을 즉시 식별할 수 있습니다.
*   **즉시 변경, 상속 전환(`INHERIT`) 및 초기값 복원(`Reset`)**:
    *   원하는 레벨을 선택하면 서버 재시작 없이 즉시 런타임 로거 레벨이 변경됩니다.
    *   `ROOT` 로거를 제외한 일반 로거는 `INHERIT` 동작(드롭다운의 `(inherit)`, 와이드 데스크톱의 `INHERIT` 버튼, 모바일의 `INHERIT (from parent)` 버튼)을 통해 초기 설정 여부와 관계없이 개별 레벨 지정을 해제하고 상위 로거 레벨을 상속하도록 전환할 수 있습니다.
    *   **`Reset` 버튼**: 현재 `Configured` 값이 `Initial` 값과 다른(`Modified`) 로거에 한해 표시되며(`ROOT` 로거 포함), 클릭 시 초기 설정값이 있던 로거는 그 초기 레벨(`Initial`)로 복원되고, 초기 설정 없이 런타임에 새로 지정되었던 로거는 `(inherit)` 상태로 되돌아갑니다.
*   **뷰포트 크기에 맞춘 반응형 UI**: 화면 너비에 따라 조작 편의성을 최적화한 세 가지 UI 레이아웃을 자동으로 전환합니다:
    *   **와이드 데스크톱 (`>= xxl`)**: 테이블 행 우측에 `TRACE`~`OFF` 및 `INHERIT` 1-클릭 버튼 그룹과 `Reset` 버튼(변경 시 노출)을 배치해 단 한 번의 클릭으로 레벨을 전환할 수 있습니다.
    *   **태블릿 / 노트북 (`md` ~ `xxl` 미만)**: 테이블 폭 부족으로 버튼이 겹치지 않도록 `(inherit)` 옵션을 포함한 콤팩트한 `<select>` 드롭다운과 `Reset` 버튼 조합으로 자동 전환됩니다.
    *   **모바일 / 좁은 화면 (`< md`)**: 가로 스크롤이 필요한 테이블 대신 스택형 카드 리스트로 전환되며, 상단에 로거명·`Modified` 배지·`Initial`/`Configured`/`Effective` 상태·`Reset` 버튼을 배치하고 하단에 3×2 격자 형태의 레벨 버튼 그리드와 `INHERIT (from parent)` 버튼을 제공합니다.

#### 그룹별 동적 추적 필터 (`Per-Group Tracing (TurboFilter)`, 우측 패널)

전역 로거 레벨을 변경하지 않고도, Aspectran의 특정 **로깅 그룹(Logging Group)**에서 유입되는 요청이나 작업에 대해서만 선택적으로 로그 레벨을 상향 또는 하향(예: 운영 중 특정 테넌트·앱 그룹인 `jpetstore`에서만 `com.aspectran.mybatis`를 `TRACE`로 추적)하는 Logback `TurboFilter` 기반의 정밀 추적 관리 패널입니다.

*   **동적 오버라이드 규칙 등록 및 갱신**:
    *   `Logging Group`: 추적을 격리 적용할 Aspectran 로깅 그룹 이름(예: `jpetstore`)을 입력합니다.
    *   `Logger / Package`: 대상 로거 또는 패키지 접두어(예: `com.aspectran.mybatis`)를 입력합니다. 기존에 로드된 로거 목록을 활용한 HTML5 자동 완성(`<datalist>`)을 지원합니다.
    *   `Level` & `Apply`: 적용할 로그 레벨(`TRACE`~`OFF`)을 선택하고 `Apply` 버튼을 클릭하면, 상단 `Target` 선택 상태에 따라 그룹 전체 노드 또는 선택한 개별 노드에 그룹 추적 규칙이 즉시 반영됩니다.
*   **활성 규칙 그룹별 조회 및 초기화**:
    *   패널 헤더에는 현재 활성화된 전체 그룹 추적 규칙 건수 배지와 모든 그룹 규칙을 일괄 제거하는 `Reset All` 버튼이 표시됩니다.
    *   등록된 규칙은 `Logging Group` 단위로 카드 형태로 묶여 표시되며, 각 그룹 헤더의 `Clear` 버튼으로 특정 그룹의 규칙 전체를 해제하거나 개별 규칙 우측의 `×` 버튼으로 원하는 규칙만 골라 삭제할 수 있습니다.

## 6. 보안 및 Vault 관리

Aspectran 프레임워크의 내장 PBE(Password-Based Encryption) 암호화 엔진을 기반으로 보안 토큰을 안전하게 등록·보관하고, 시스템 암호화 구성을 중앙에서 통제하는 섹션입니다.

### 6.1. Vault 관리

Aspectran의 PBE 암호화 기반 보안 토큰을 안전하게 보관하는 전용 저장소(Vault)를 총괄 관리하는 화면입니다. 외부 별도 Vault 솔루션 연동이 아닌, 프레임워크 자체의 PBE 암호화 규격에 맞춰 민감 자산(DB 비밀번호, API 키 등)을 암호화 토큰 형태로 격리·저장하여 평문 노출 위험을 원천 차단합니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-vault-management.png" class="border" alt="Vault Management Screen" %}

#### 상단 컨트롤 바

*   **Total Tokens 뱃지**: 등록된 전체 보안 토큰 수를 표시합니다.
*   **검색 필드**: 토큰 이름이나 키워드로 실시간 검색합니다.
*   **Page Size Select**: 페이지당 표시할 토큰 수(Auto, 10, 20, 30, 50, 100)를 선택합니다.
*   **Vault Tool 버튼**: 대화형 PBE 암/복호화 실험실 도구([6.2. Vault Tool](#62-vault-tool))로 즉시 이동하는 링크 버튼입니다.
*   **New Token 버튼**: 신규 보안 토큰 발급 모달을 호출합니다.

#### System Encryption Configuration 카드

현재 애플리케이션에 설정된 시스템 PBE 암호화 구성을 확인하는 헤더 카드입니다.
*   **Algorithm**: 적용된 PBE 암호화 알고리즘 (예: `PBEWithHmacSHA256AndAES_256`).
*   **Password**: 시스템 마스터 암호화 패스워드. 기본적으로 마스킹되어 표시되며, **`SUPER_ADMIN` 역할**의 관리자에게만 우측 눈 모양 **`Show/Hide Password`** 토글 버튼이 노출됩니다. 비밀번호를 열람하면 감사 로그에 `ENCRYPTION_PASSWORD_VIEW` 이벤트가 기록됩니다.
*   **Salt**: 시스템 암호화에 구성된 Salt 값을 확인합니다.

#### 토큰 상세 목록

각 토큰의 라벨, 유형 뱃지(`SIMPLE`, `PERSISTENT`, `TIME_LIMITED`), 암호화된 키/값 미니 프리뷰, 생성 일자, 만료 일자 및 상태(Active/Expired 뱃지)가 표시되며, 키 복사(Copy Key), **`Verify Decryption` (실시간 복호화 정상 동작 검증)**, 상세 보기, 토큰 폐기(Revoke) 액션을 제공합니다.

#### 신규 보안 토큰 발급 모달

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-vault-new-token.png" class="border" alt="Vault Management New Token Modal" %}

새로운 보안 토큰을 생성하고 대용량/단일 암호화 데이터를 PBE 알고리즘으로 안전하게 저장합니다.
*   **Label**: 보안 토큰의 식별 이름을 입력합니다. (예: `DB_PASSWORD`, `API_SECRET_KEY`)
*   **Token Type**:
    *   `SIMPLE`: 단순 원시 암호화(Raw Encryption) 토큰으로 암호화 문자열을 직접 보관합니다.
    *   `PERSISTENT`: APON 데이터 구조 기반의 지속성 보안 토큰으로 보관합니다.
    *   `TIME_LIMITED`: APON 데이터 구조와 만료 시간이 함께 적용되는 시한성 토큰입니다.
*   **Plain Text Value / APON Payload**: PBE 암호화하여 Vault 저장소에 기록할 데이터를 입력하는 다중 행 입력 필드입니다. `SIMPLE` 선택 시 **`Plain Text Value`** 레이블로 표시되며, `PERSISTENT` 또는 `TIME_LIMITED` 선택 시 구조화된 APON 데이터를 입력하도록 **`APON Payload`** 레이블로 자동 전환됩니다.
*   **Description**: 토큰의 사용 목적 및 비고 설명을 작성합니다.
*   **Expiration (Minutes)**: `Token Type`을 **`TIME_LIMITED`**로 선택한 경우에만 조건부로 표시되는 필드로, 토큰의 유효 기간을 분 단위로 설정합니다.
*   **보안 제약 및 수정 정책**: `Save & Encrypt` 버튼 클릭 시 평문 데이터가 즉시 PBE 암호화되어 기록됩니다. 보안 유지를 위해 발급 완료된 토큰은 **토큰 유형(Token Type), 유효 기간, 평문 데이터의 수정이 불가능(Read-only)**하며, 라벨 및 설명 수정만 허용됩니다.

### 6.2. Vault Tool

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-vault-tool.png" class="border" alt="Vault Interactive Tool Screen" %}

개발자와 관리자가 민감한 데이터(DB 비밀번호, API 키 등)를 암호화하거나 복호화할 수 있는 대화형 실험실 도구입니다.

*   **암/복호화 실행 폼**: 알고리즘(Algorithm), 비밀번호(Password), Salt 값 및 모드(Encrypt/Decrypt)를 설정하고 텍스트 암/복호화를 실행합니다.
*   **실행 결과 및 히스토리**: 연산된 결과 텍스트 복사 기능 및 과거 암/복호화 실행 이력(시간, 모드, 알고리즘)을 확인하고 손쉽게 재실행(Restore)할 수 있는 히스토리 목록을 제공합니다.

## 7. 개발자 도구

Aspectran 프레임워크 기반 애플리케이션 개발 시 표현식, 패턴 매칭 및 데이터 변환을 대화형으로 테스트하고 검증하여 개발 생산성을 극대화하는 런타임 개발 도구 모음입니다.

### 7.1. Wildcard Tester

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-wildcard-tester.png" class="border" alt="Wildcard Pattern Tester Tool" %}

Aspectran의 와일드카드 패턴 매처 동작을 실시간 검증하는 도구입니다. 화면 상단의 **Match Guide** 버튼을 통해 [Aspectran 와일드카드 패턴 매칭 가이드](https://aspectran.com/ko/docs/guides/aspectran-wildcard-matching/) 공식 문서로 바로 이동하여 패턴 문법을 상세히 참조할 수 있습니다.
*   **Test Configuration (패턴 테스트 설정)**:
    *   `Pattern`: 검증할 와일드카드 패턴(`*`, `**`, `?`, `+` 토큰 지원, 예: `/static/**`)을 입력합니다.
    *   `Input String`: 매칭 여부를 검사할 대상 문자열이나 경로를 입력합니다.
    *   `Separator (Optional)`: 선택적 구분자(경로의 경우 `/`, 패키지명의 경우 `.`)를 지정합니다.
*   **Result Detail (매칭 검증 결과)**: `Test Match` 실행 시 매칭 성공(`MATCHED`) / 실패(`NOT MATCHED`) 상태와 함께 **추출된 마스킹 데이터(`Masked (Extracted Data)`)** 및 **패턴 가중치(`Pattern Weight`)**를 즉시 출력합니다.
*   **Quick Examples & Execution History**: 우측 패널에서 자주 쓰는 예제 클릭 적용(`Quick Examples`), 와일드카드 토큰 레퍼런스(`Token Reference`) 및 로컬 스토리지에 저장된 실행 이력(`Execution History`, 복원 및 초기화)을 제공합니다.

### 7.2. AsEL Tester

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-asel-tester.png" class="border" alt="AsEL Expression Tester Tool" %}

Aspectran Expression Language (AsEL) 문법을 대화형으로 실행하고 평가하는 도구입니다. 상단의 **AsEL Guide** 버튼을 통해 [AsEL(Aspectran Expression Language) 소개](https://aspectran.com/ko/docs/guides/introduce-asel/) 공식 가이드 문서로 이동하여 표현식 객체 평가 규칙 및 문법 구조를 확인할 수 있습니다.
*   **Expression Evaluation (표현식 입력)**: AsEL 표현식(예: `#{aselTestBean^metadata}['version']`)을 작성하고 `Evaluate Expression` 버튼으로 실행합니다. `#{...}`, `@{...}` 토큰으로 객체를 탐색하고 중괄호 외부에서 OGNL(`. `, `[]`, `?:`, `+`) 문법을 조합하여 테스트할 수 있습니다.
*   **Evaluation Result (평가 결과)**: 평가된 결과값과 반환 객체의 Java 데이터 타입 배지(또는 오류 발생 시 에러 메시지)를 즉시 출력합니다.
*   **Quick Examples & Execution History**: 우측 패널에서 표현식 예제를 한 번에 적용할 수 있으며, 과거 실행했던 표현식과 결과를 로컬 이력에서 복원(`Restore`)하거나 지울(`Clear`) 수 있습니다.
*   **Sandbox Context Information**: 하단 정보 카드에 샌드박스 테스트용으로 등록된 `#{aselTestBean}` (`AselTestBean` Java 소스 코드) 등 컨텍스트 내 가용 데이터가 함께 공개되어 있어 별도 설정 없이 곧바로 다양한 표현식 호출을 실습할 수 있습니다.

### 7.3. APON Converter

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-apon-converter.png" class="border" alt="APON Data Converter Tool" %}

APON(Aspectran Parameter Object Notation) 데이터와 JSON 형식 간의 양방향 구조 변환기입니다. 상단의 **APON Guide** 버튼을 통해 [APON(Aspectran Parameters Object Notation) 소개](https://aspectran.com/ko/docs/guides/introduce-apon/) 공식 문서로 바로 이동하여 APON 데이터 명세와 구문 규칙을 탐색할 수 있습니다.
*   **APON 패널 (좌측)**: APON 데이터를 입력하고 `Parse to JSON` 버튼을 통해 JSON으로 변환합니다.
*   **JSON 패널 (우측)**: JSON 데이터를 입력하고 APON 출력 스타일(`PRETTY`, `SINGLE_LINE`, `COMPACT`)을 선택한 뒤 `APON` 버튼을 통해 APON으로 변환합니다.
*   **Quick Tools**: 데이터 초기화(`Clear All`) 및 샘플 데이터 로드(`Load Sample`) 유틸리티를 제공합니다.

> **참고**: PBE 암/복호화 실험실 도구인 **Vault Tool**은 [6.2. Vault Tool](#62-vault-tool)에 기술되어 있으며, 사이드바의 `Utilities` > `Developer Tools` 메뉴를 통해서도 즉시 접근할 수 있습니다.

## 8. 계정 관리 및 감사

Console 사용자 계정과 보안 감사 로그를 관장하는 섹션입니다.

### 8.1. 사용자 계정 관리

#### 사용자 계정 목록

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-user-management.png" class="border" alt="User Management Screen" %}

*   **사용자 목록 & 검색**: 콘솔에 등록된 사용자 계정(Username, Nickname, Email, Status, Roles)을 실시간으로 관리하고 필터링합니다.
*   **Role Permissions 버튼**: `USER_MANAGE` 권한 또는 `SUPER_ADMIN` 역할을 가진 관리자에게 노출되며, 역할별 세부 권한 매핑을 설정하는 모달을 호출합니다.
*   **New User 버튼**: 신규 사용자 계정을 등록하는 생성 모달을 호출합니다.

#### 사용자 생성 및 수정 모달

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-user-management-modal.png" class="border" alt="User Management Modal Screen" %}

*   **기본 계정 프로필**:
    *   `Username`: 사용자 식별 계정명 (수정 모드에서는 Read-only로 안전하게 보호).
    *   `Password`: 계정 비밀번호 (신규 등록 시 필수이며, 수정 모드에서는 빈칸으로 둘 경우 기존 비밀번호를 유지합니다. 우측 눈 모양 아이콘으로 비밀번호 표시/숨김을 토글할 수 있습니다).
    *   `Nickname`: 콘솔 상단 및 프로필에 표시될 사용자 별칭.
    *   `Email`: 알림 수신 및 계정 식별용 이메일 주소.
    *   `Status`: 계정 상태(`NORMAL`, `LOCKED`, `EXPIRED`). 비밀번호 5회 연속 오류 등으로 자동 잠긴(`LOCKED`) 계정은 모달에서 상태를 `NORMAL`로 변경하면 실패 횟수(`failedAttempts`)가 즉시 0으로 초기화되며 잠금이 해제됩니다.
*   **세션 IP 바인딩 (`Session IP Binding`) 및 접속 허용 IP 제한 (`Allowed IPs`) 설정**:
    *   **Session IP Binding**: 로그인 이후 활성 HTTP 세션에 대한 클라이언트 IP 검증 엄격도(`IpBindingMode`)를 계정별로 설정합니다:
        *   `STRICT`: 로그인 시점의 IP와 완전히 동일할 때만 세션을 유지하며, IP가 변경되면 세션을 즉시 무효화합니다.
        *   `RELAXED`: 동일 IPv4 `/24` 서브넷 또는 IPv6 `/64` 대역 내의 IP 변경(예: 모바일/VPN 환경의 미세 대역 변동)을 허용합니다.
        *   `NONE`: 세션에 대한 IP 바인딩 검사를 수행하지 않습니다.
    *   **Allowed IPs**: 개별 운영자 계정별로 콘솔 접속이 허용되는 IP 패턴(`allowedIps`)을 지정하여 무단 접속을 엄격히 방어합니다. CIDR 표기(`192.168.1.0/24`), 단일 IP(`192.168.1.50`, `10.0.0.100`), 와일드카드(`192.168.1.*`, `10.0.*.*`), 쉼표 또는 공백으로 구분된 다중 패턴 입력을 지원합니다. (비워둘 경우 IP 제약 없이 어디서나 접속 허용)
    *   지정된 IP 패턴과 일치하지 않는 환경에서 접속 시도 시 비밀번호가 맞더라도 로그인이 즉시 거부되며 보안 감사 로그에 실시간으로 기록됩니다.
*   **역할 (Roles) 부여**:
    *   사용자에게 적용할 역할(Role)을 체크박스로 다중 선택하여 부여합니다.
    *   `SUPER_ADMIN`: 시스템 전체에 대한 최고 관리자 권한 (모든 관리 및 제어 기능에 완전한 접근 가능).
    *   `ADMIN`: 클러스터 노드 관리, 원격 명령 실행, 빌드 및 배포 등 실무 관리자 권한.
    *   `VIEWER`: 모니터링 대시보드 및 빌드 현황 조회 전용 읽기 권한.
    *   `DEMO`: 데모 및 기능 체험용 시뮬레이션 권한 (데이터 수정 및 삭제 차단).
    *   `BUILDER`: CI/CD 빌드 및 배포 파이프라인 스크립트 실행 및 이력 관리 전용 엔지니어 권한.

#### 역할별 권한 관리 모달

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-role-permissions-modal.png" class="border" alt="Role Permissions Modal Screen" %}

상단 툴바의 **Role Permissions** 버튼을 클릭하여 호출하며, `USER_MANAGE` 권한 또는 `SUPER_ADMIN` 역할을 보유한 관리자가 시스템 역할별 세부 기능 권한(RBAC)을 동적으로 구성하고 관리하는 화면입니다.

*   **역할 선택 드롭다운**:
    *   권한을 조회하거나 수정할 대상 역할(`SUPER_ADMIN`, `ADMIN`, `BUILDER`, `VIEWER`, `DEMO` 등)을 선택합니다.
    *   드롭다운에서 역할을 선택하면 해당 역할에 현재 할당되어 있는 세부 권한 체크박스가 실시간으로 자동 체크되어 표시됩니다.
*   **세부 기능 권한 목록**:
    *   `MONITOR_VIEW`: AppMon 실시간 모니터링 대시보드, 서버 리소스 지표 및 실시간 로그 뷰어 조회 권한.
    *   `MONITOR_CONTROL`: 실시간 모니터링 설정 변경 및 활성 세션 제어 권한.
    *   `USER_MANAGE`: 사용자 계정 생성, 수정, 삭제 및 역할별 세부 권한 매핑 관리 권한.
    *   `NODE_MANAGE`: 클러스터 노드 생존 감시 및 일시 정지(Pause), 재개(Resume), 핫 리로드/콜드 리부트(Restart) 제어 권한.
    *   `COMMAND_EXECUTE`: 원격 명령 센터(Remote Commands)를 통한 대화형 CLI/Shell 스크립트 실행 권한.
    *   `BUILD_VIEW`: 빌드 및 배포 현황 대시보드, 실시간 터미널 로그 스트림 및 빌드 감사 이력(Audit Trail) 조회 권한.
    *   `BUILD_EXECUTE`: 원격 Git 브랜치 체크아웃, Maven 빌드 및 단계별/전체 배포 스크립트 실행 및 중단(Abort) 권한.
*   **동적 권한 저장**:
    *   역할별 권한 체크박스를 조정한 후 `Save Changes` 버튼을 클릭하면 `asc_role_permission` 매핑 정보가 데이터베이스에 즉시 업데이트되며, 서버 재기동 없이 런타임에 즉각 반영됩니다.

### 8.2. 로그인 이력 탐색

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-login-history.png" class="border" alt="Login History Audit Screen" %}

콘솔에 로그인했던 사용자들의 접속 일시, 계정명(Username 클릭 시 해당 계정으로 즉시 필터링), 클라이언트 IP 주소(`DEMO` 계정은 개인정보 보호를 위해 IP 일부 마스킹), IP 기반 Geo Location(국가 국기 아이콘), **`Auto Login` 여부(`AUTO` 자동 로그인/Remember-Me 뱃지)**, 로그인 성공/실패 상태(`SUCCESS` / `FAILED`) 및 User-Agent 정보를 감사(Audit) 로그로 제공하여 시스템 접근 보안을 철저히 검증합니다. (로그인 실패 원인 등 세부 보안 이벤트는 [8.3. 보안 감사 로그](#83-보안-감사-로그)에서 확인할 수 있습니다.)

*   **기간 및 키워드 필터**: 상단 `Today`, `7D`, `30D` 빠른 기간 프리셋 버튼과 시작일/종료일 날짜 범위 필터, 그리고 계정명/IP 키워드 검색을 지원합니다. (`SUPER_ADMIN` 역할은 전체 사용자 이력을 조회하며, 일반 계정은 본인의 로그인 이력만 조회할 수 있습니다.)

### 8.3. 보안 감사 로그

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-audit-log.png" class="border" alt="Security Audit Log Screen" %}

콘솔 제어 권한 행사, 계정 설정 변경, Vault 보안 토큰 관리 등 시스템 전반의 고위험 작업 내역을 실시간으로 추적하고 감사하는 보안 모니터링 화면입니다.

*   **실시간 감사 대상 이벤트**:
    *   사용자 계정 생성, 수정, 삭제 및 계정 잠금/해제 처리
    *   역할(Role) 및 핀포인트 권한(Permission) 변경
    *   자동 로그인 토큰 발급·갱신·만료 (`REMEMBER_ME_*`)
    *   Vault 보안 토큰 발급, 수정, 폐기 및 마스터 암호화 비밀번호 열람 (`ENCRYPTION_PASSWORD_VIEW`)
    *   비허용 IP 접속 시도 차단 및 로그인 실패 이력 기록
*   **검색 및 필터링**: `Today`, `7D`, `30D` 기간 프리셋 버튼 및 시작일/종료일 날짜 범위 필터, 실행자 계정(테이블 내 Username 클릭 필터링 지원), 작업 유형 및 대상 리소스 키워드(`Keyword Search`) 조건으로 감사 로그를 정밀 조회합니다. (`SUPER_ADMIN` 이외의 계정은 본인의 감사 로그만 조회되며, `DEMO` 계정 접속 시 IP 마스킹이 적용됩니다.)
*   **감사 내역 표시 컬럼**: 별도의 팝업 모달 없이 테이블 행 내에서 실행 일시, 실행자 계정, 클라이언트 IP, 수행 액션(`Action`), 대상 자원(`Target Resource`), 상세 요약(`Details`)을 즉시 확인하여 신속한 보안 인시던트 추적을 지원합니다.

## 9. 실시간 알림 센터 및 PWA 관리

Aspectow Console은 브라우저 탭이나 창을 닫아두어도 시스템 장애 및 주요 운영 이벤트를 실시간으로 감지할 수 있도록 데스크톱·모바일 네이티브 앱 수준의 **프로그레시브 웹 앱(PWA)**과 **실시간 SSE 동기화 및 W3C 표준 Web Push 알림 시스템**을 제공합니다.

### 9.1. 상단 헤더 알림 컴포넌트 & PWA 앱 설치

화면 상단 네비게이션 헤더 우측(`About Console (?)` 및 `theme-toggler` 좌측)에는 알림 상태를 실시간으로 모니터링하고 앱을 설치할 수 있는 전용 컨트롤 바가 위치합니다.

*   **실시간 알림 벨 버튼 (🔔)**:
    *   부트스트랩 아이콘 `bi-bell`이 적용된 상시 노출 버튼입니다.
    *   **미확인 알림 뱃지**: 읽지 않은 알림이 1건 이상 존재할 경우 버튼 우측 상단에 빨간색 원형 뱃지(예: `3`, 99건 초과 시 `99+`)가 표시됩니다.
    *   **실시간 동기화**: 포그라운드에서 브라우저를 사용 중일 때는 **실시간 SSE(Server-Sent Events) 스트림**을 통해 신규 알림을 즉시 수신하고 멀티 탭 간 읽음 상태를 실시간 동기화하며, 브라우저나 앱이 백그라운드에 있을 때는 **Web Push(VAPID)**를 통해 OS 푸시를 수신합니다. 새 알림 도착 시 벨 아이콘에 진동 애니메이션이 적용되고 뱃지 카운트가 즉시 갱신됩니다.
    *   클릭 시 [알림 내역]과 [알림 설정]을 제어할 수 있는 2-Tab 모달 창(`#notificationModal`)을 호출합니다.
*   **PWA 앱 설치 (`Install`) 및 모바일 지원**:
    *   데스크톱 Chromium 브라우저(Chrome, Edge 등) 및 Android Chrome에서 접속 시 브라우저의 PWA 설치 가능 상태를 감지하여 다운로드 아이콘이 포함된 `Install` 버튼이 자동으로 노출됩니다. iOS(16.4+) Safari에서는 **공유 → 홈 화면에 추가**를 통해 동일한 Web Push 및 독립 앱 환경을 사용할 수 있습니다.
    *   설치 완료 시 주소창이나 탭 바가 없는 **독립 창(Standalone Window)** 모드로 실행되며, **앱 아이콘 뱃지 카운트(`App Badging API`) 동기화** 및 OS 작업 표시줄/홈 화면 롱프레스 **앱 바로가기(App Shortcuts: Live Monitoring, Cluster Nodes, Build & Deployment)**를 지원합니다.

> **심화 가이드**: PWA 서비스 워커, VAPID Web Push 암호화 아키텍처, 실시간 SSE 동기화, 모바일 환경별 설치 절차 및 알림 트러블슈팅에 대한 상세한 내용은 [Aspectow Console PWA 및 푸시 알림 가이드](/ko/docs/aspectow/console/pwa-and-notification-guide/) 문서를 참조하십시오.

### 9.2. 알림 센터 모달 (Notification Modal)

알림 벨 버튼을 클릭하면 화면 중앙에 호출되는 통합 알림 센터 모달(`#notificationModal`)로, **Notifications(알림 내역)** 탭과 **Settings(알림 설정)** 탭의 2개 탭으로 구성되어 있습니다.

#### Notifications 탭 (알림 내역 목록)

최근 시스템에서 발생한 경보 및 주요 이벤트 내역을 타임라인 카드 형태로 최신순 열람합니다.

*   **심각도(Severity) 및 테스트 뱃지**:
    *   초록색 체크 (`RESOLVED`): 리소스 임계치 정상 회복 또는 클러스터 노드 재합류(Joined).
    *   파란색 정보 (`INFO`): 빌드 & 배포 성공 완료, 원격 일괄 명령 성공 완료.
    *   파란색 테스트 (`TEST`): 알림 인프라 및 기기 수신 점검용 테스트 푸시 알림.
    *   노란색 경고 (`WARN`): 스케줄러 배치 잡 실패/예외, 비인가 IP 접근, 계정 잠김.
    *   빨간색 위험 (`CRITICAL`): 클러스터 노드 오프라인(Node Down), CPU/메모리 한계치 초과, 빌드 실패.
*   **카테고리 및 NEW 뱃지**:
    *   이벤트 출처(`MONITORING`, `SCHEDULER`, `BUILD`, `SECURITY`, `COMMAND`) 뱃지가 표기됩니다.
    *   아직 확인하지 않은 알림에는 파란색 `NEW` 뱃지와 은은한 파란색 하이라이트 배경이 적용되어 미확인 알림을 쉽게 식별할 수 있습니다.
*   **직관적인 상대 시간 및 현지 시간 툴팁**:
    *   알림 카드 우측 상단에 `방금 전`, `5m ago`, `3h ago`, `2d ago`, `45d ago` 등 사람이 인지하기 쉬운 상대 시간이 표기됩니다.
    *   상대 시간 항목에 마우스를 올리면(`title`) 브라우저의 현지 시간대(Local Timezone)로 변환된 전체 일시(예: "2026년 11월 23일 오후 9:45:10")를 툴팁으로 즉시 확인할 수 있습니다.
*   **스마트 딥링크(Deep Link) 클릭 액션**:
    *   알림 카드를 클릭하면 해당 알림이 즉시 **읽음(Read)** 처리되어 뱃지 카운트가 감소함과 동시에, 문제가 발생한 타깃 관리 화면으로 자동 이동합니다:
        *   노드 오프라인/복구 (`NODE_DOWN`, `NODE_RECOVERED`) ➔ 클러스터 노드 관리 화면 (`/cluster/nodes/`)
        *   CPU/메모리 경보 및 정상화 (`CPU_HIGH`, `MEMORY_HIGH`, `CPU_NORMAL`, `MEMORY_NORMAL`) ➔ AppMon 실시간 모니터링 화면 (`/appmon/dashboard/?nodeId={nodeId}`)
        *   스케줄러 실패 (`SCHEDULER_FAILED`) ➔ 분산 스케줄러 화면 (`/cluster/scheduler/`)
        *   빌드 완료/실패 (`BUILD_COMPLETED`, `BUILD_FAILED`) ➔ 빌드 & 배포 화면 (`/cluster/build/`)
        *   계정 잠금 (`USER_LOCKED`) ➔ 사용자 계정 관리 화면 (`/user/`)
        *   보안 감사 이상 (`AUDIT_WARN`, `SECURITY`) ➔ 보안 감사 로그 화면 (`/user/audit-log/`)
        *   원격 명령 완료 (`COMMAND_COMPLETED`, `COMMAND`) ➔ 원격 명령 센터 화면 (`/cluster/commands/`)
        *   테스트 알림 (`TEST`) ➔ 관리자 알림 센터(`/admin/notification/`) 또는 홈 대시보드(`/`)
*   **목록 일괄 관리 유틸리티**:
    *   **Mark All as Read (모두 읽음)**: 모든 미확인 알림을 일괄 읽음 처리하고 상단 헤더 벨 뱃지를 0으로 초기화합니다.
    *   **Clear ➔ Confirm? (2단계 안전 삭제)**: `Clear` 버튼을 누르면 별도의 브라우저 팝업 대신 버튼이 **`Confirm?`** 상태로 전환되며, 3.5초 내에 다시 클릭할 경우 축적된 알림 이력을 DB에서 깨끗하게 영구 삭제합니다.

#### Settings 탭 (알림 수신 및 전역 임계치 확인)

기기별 푸시 수신 여부와 수신 이벤트 소스를 맞춤형으로 설정하고, 시스템 전역 모니터링 경보 임계치를 확인합니다.

*   **Web Push 알림 마스터 스위치 (이 기기)**:
    *   스위치를 켜면 브라우저의 `Notification.requestPermission()`을 호출하여 푸시 권한을 획득하고, 서버의 VAPID 공개키를 기반으로 브라우저 푸시 서비스(FCM/APNs)에 암호화 구독 엔드포인트를 등록합니다.
    *   브라우저에서 권한이 차단된 경우 설정 가이드가 안내됩니다.
*   **모니터링 경보 임계치 정책 (Monitoring Alert Thresholds - Global Policy)**:
    *   `CPU Usage Alert Threshold (%)` 및 `Memory Usage Alert Threshold (%)`가 **시스템 전역 정책(Global Policy)**에 따라 읽기 전용(Read-only) 배지로 표시됩니다(기본값: 85%).
    *   `SUPER_ADMIN`(또는 미리보기용 `DEMO`) 역할의 관리자에게는 전역 임계치를 변경할 수 있는 **`Configure` 바로가기 링크**(`/admin/notification/`)가 함께 노출됩니다.
    *   **상태 머신 기반 2회 연속 초과 감지 및 정상 복구 1회 알림**: 평가 엔진이 **30초 주기로 연속 2회 임계치를 초과**할 때 `CRITICAL` 경보를 1회 발송하고 상태 지속 중에는 발송을 억제하며, 수치가 정상 범위로 내려오면 `[RESOLVED]` 정상 복구 알림을 단 1회 발송합니다.
*   **5대 이벤트 소스별 맞춤 선택 스위치**:
    *   `Cluster Node Offline (Node Down)`: 노드 비정상 중단 즉시 통보.
    *   `Scheduler Job Failure / Exception`: 분산 스케줄러 잡 실행 실패 즉시 통보.
    *   `Build & Deployment Completion / Failure`: 빌드 및 배포 성공/실패 결과 통보.
    *   `Security Audit & Login Anomaly`: 계정 잠김, 비인가 IP 접근 등 보안 이상 통보.
    *   `Remote Batch Commands Completion`: 원격 일괄 명령 실행 완료 통보.
*   **Send Test Notification (테스트 알림 발송)**: 현재 기기로 즉시 테스트 Web Push 메시지를 발송하여 OS 푸시 배너 정상 동작 여부를 검증합니다.
*   **Save Settings (설정 저장)**: 변경된 개인별 알림 수신 설정을 DB(`asc_user_notification_setting`)에 영구 보존합니다.

#### 역할 및 권한(RBAC) 기반 동적 설정 UI

알림 설정 화면은 사용자의 권한(Permissions)에 따라 동적으로 구성되어, 사용자가 소유하지 않은 비인가 설정 항목은 화면에서 자동으로 숨김 처리됩니다:

*   `MONITOR_VIEW` 또는 `MONITOR_CONTROL` 권한이 없는 경우: 모니터링 경보 임계치(`Monitoring Alert Thresholds`) 섹션이 숨겨집니다.
*   `MONITOR_VIEW` 권한이 없는 경우: `Cluster Node Offline` 스위치가 숨겨집니다.
*   `BUILD_VIEW` 권한만 가진 빌드 엔지니어(`BUILDER`): 모니터링, 스케줄러, 보안, 명령 스위치가 숨겨지고 **빌드 및 배포 결과 스위치만 깔끔하게 노출**됩니다.
*   `NODE_MANAGE` 권한: 스케줄러 실패 스위치 노출.
*   `USER_MANAGE` 권한: 보안 이상 및 계정 잠김 스위치 노출.
*   `COMMAND_EXECUTE` 권한: 원격 일괄 명령 스위치 노출.
*   수신 가능한 카테고리가 0건인 제한된 역할의 경우 안내 메시지 박스가 자동으로 표출됩니다.

### 9.3. 관리자 전용 알림 인프라 및 기기 구독 관리 (`/admin/notification/`)

`SUPER_ADMIN` 역할의 최고 관리자가 시스템 전역의 Web Push VAPID 인프라, 모니터링 경보 임계치 및 등록된 모든 사용자 단말기 엔드포인트를 중앙에서 관리하는 관리자 전용 화면(`Administration` > `Notifications`)입니다. (`DEMO` 역할은 읽기 조회 및 테스트 푸시 시뮬레이션만 가능하며 키 재생성·임계치 수정·구독 삭제는 차단됩니다.)

*   **VAPID Infrastructure Status (VAPID 암호화 키 인프라 관리)**:
    *   Web Push 메시지 서명 및 페이로드 암호화에 사용되는 VAPID 공개키/개인키 인프라 가동 상태와 공개키 프리뷰/복사 기능을 제공합니다.
    *   **Regenerate Keys (키 쌍 안전 재발급)**: 키 유출 의심 등 보안 대응 시 확인 입력창에 **`REGENERATE`** 문자열을 입력하여 새 VAPID 키 쌍을 발급할 수 있습니다. (재발급 시 기존 모든 브라우저 구독 토큰이 무효화되므로 주의가 필요합니다.)
*   **Send Test Notification (전체 구독 브로드캐스트 테스트)**:
    *   등록된 전체 기기를 대상으로 제목과 메시지를 지정해 테스트 Web Push 알림을 일괄 발송하는 검증 패널입니다.
*   **Monitoring Alert Thresholds (전역 모니터링 경보 임계치 설정)**:
    *   클러스터 전역의 CPU 및 메모리 경보 임계치를 **`10% ~ 100%`** 범위 내에서 중앙 설정(`Save Thresholds`)합니다. 저장된 임계치는 전체 노드에 공통 글로벌 정책으로 적용되며 알림 센터 모달의 Settings 탭에 즉시 반영됩니다.
*   **Active Device Subscriptions (기기 구독 목록 테이블)**:
    *   시스템에 등록된 모든 사용자 브라우저 및 모바일 기기의 푸시 구독(`asc_push_subscription`) 목록을 실시간 출력합니다.
*   **"This Device (현재 기기)" 자동 식별 뱃지**:
    *   페이지 로드 시 관리자 본인이 현재 접속 중인 단말기를 자동 감지하여 해당 행에 초록색 `[This Device]` 뱃지와 은은한 배경 하이라이트를 적용합니다. 본인 기기를 오인하여 삭제하는 실수를 방지할 수 있습니다.
*   **User-Agent 기반 친숙한 기기/OS/브라우저 파싱**:
    *   난해한 원시 User-Agent 문자열 대신 데스크톱(`bi-laptop`), 모바일(`bi-phone`), 태블릿(`bi-tablet`) 전용 아이콘과 함께 친숙한 명칭(예: `macOS • Chrome`, `Android (Galaxy) • Chrome`, `iOS (iPhone) • Safari`)을 자동 추출하여 표시합니다. 원시 문자열은 마우스 호버(`title`)로 확인 가능합니다.
*   **단일 기기 1:1 즉시 테스트 푸시 (Device Ping)**:
    *   각 행의 Action 열에 위치한 비행기 아이콘 버튼을 통해 특정 단말기로만 1:1 테스트 푸시를 즉시 발송합니다.
    *   발송 시 대상 기기의 푸시 토큰이 만료되었거나 앱이 삭제된 상태(Gone)인 경우 해당 구독 정보를 시스템에서 자동으로 정리합니다.
*   **활동 상태(Status) 뱃지 및 정밀 상대 시간**:
    *   최근 활동 일수를 기준으로 시각적 상태 뱃지를 제공합니다:
        *   🟢 **Active**: 최근 7일 이내 활동 (`방금 전`, `5m ago`, `2d ago` 상대 시간 병기)
        *   🟡 **Idle**: 7일 ~ 30일 이내 활동
        *   🔴 **Stale**: 30일 초과 미활동 (방치된 기기 강조)
    *   뱃지 하단에는 브라우저 현지 시간대로 변환된 전체 일시가 함께 제공됩니다.
*   **30일 이상 미활동 기기 일괄 정리 (`Prune Inactive (30d+)`)**:
    *   테이블 상단의 원클릭 정리 버튼을 통해 30일 이상 방치된 만료 구독들을 데이터베이스에서 일괄 삭제 청소합니다.
*   **글로벌 UTC 저장 및 클라이언트 현지 시간대(Local Timezone) 자동 변환**:
    *   서버 및 데이터베이스의 시각 데이터는 글로벌 UTC 표준으로 일관되게 관리되며, 화면에는 브라우저의 현지 시간대(Local Timezone) 및 로케일에 최적화된 포맷으로 오차 없이 변환되어 표출됩니다.
