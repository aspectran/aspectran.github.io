---
subheadline: Case Study
title: "Aspectow Console 하이브리드 SPA 아키텍처: No-Build Vue 3 ES Module과 App Shell의 결합"
teaser: "Thymeleaf SSR 기반의 관리 콘솔을 Node.js 빌드 파이프라인 없이 브라우저 네이티브 ES Module과 Vue 3 기반의 하이브리드 App Shell 아키텍처로 점진적 전환한 설계 배경과 기술적 해법을 공유합니다."
categories:
  - architecture
tags: [Aspectow, Aspectran, Vue 3, Hybrid SPA, App Shell, ES Modules, Import Maps, Thymeleaf, Architecture]
published: true
mermaid: true
---

{% capture info_message %}
**사례 연구:** 본 포스트는 Aspectow Console의 모든 관리 화면을 기존의 Thymeleaf 기반 다중 페이지 애플리케이션(MPA)에서 **No-Build Vue 3 ES Module + 하이브리드 App Shell** 아키텍처로 전환하면서 직면했던 기술적 과제(초기 상태 전달, 리소스 정리, AppMon 실시간 대시보드 통합, 팝업/인증 경계 설계 등)와 해결 과정을 정리한 글입니다.
{% endcapture %}
{% include alert.liquid info=info_message %}

백엔드 프레임워크를 중심으로 구축되는 엔터프라이즈 관리 콘솔을 설계할 때, 우리는 종종 프론트엔드 아키텍처를 두고 두 가지 극단적인 선택지 사이에서 고민하게 됩니다.

첫 번째는 전통적인 **서버 사이드 렌더링(SSR) 기반 MPA(Multi-Page Application)**입니다. 초기 구현이 단순하고 인증·권한 제어가 서버와 자연스럽게 통합되지만, 메뉴를 이동할 때마다 사이드바·헤더·공통 스크립트가 매번 새로 로딩되며 화면마다 흩어진 jQuery와 인라인 스크립트가 유지보수 부담으로 이어집니다.

두 번째는 React나 Vue CLI/Vite 기반의 **완전한 SPA(Single-Page Application)**입니다. 매끄러운 화면 전환과 풍부한 상태 관리를 제공하지만, 자바 기반 프로젝트에 별도의 Node.js 빌드 파이프라인과 번들링 인프라를 얹어야 하고, 인증 경계(로그인), 독립형 모듈(AppMon 대시보드), 팝업 창 같은 콘솔 고유의 요구사항을 모두 클라이언트 라우터 안으로 끌어안아야 하는 부담이 생깁니다.

Aspectow Console 4.5를 개발하면서 우리는 이 두 방식의 장점만을 결합한 **제3의 길, 즉 "No-Build Vue 3 ES Module 기반 하이브리드 App Shell" 아키텍처**를 설계하고 콘솔의 모든 단위 화면에 적용했습니다.
<!--more-->

## 1. 아키텍처 비전: 왜 하이브리드 App Shell인가?

우리가 목표로 삼은 구조는 명확했습니다.

1. **초기 셸은 SSR로 견고하게**: 최초 진입 시 Thymeleaf 템플릿([default.html](https://github.com/aspectran/aspectow/blob/main/console-demo/app/webapps/console/WEB-INF/thymeleaf/templates/default.html))이 사용자 권한에 맞는 사이드바 메뉴, 상단 헤더, 알림 모달, 테마/PWA 초기화 스크립트를 서버에서 안전하게 렌더링합니다.
2. **본문 영역(`#content-area`)만 SPA로 전환**: 사용자가 네비게이션 메뉴를 클릭하면 전체 페이지를 새로고침하는 대신, 중앙의 콘텐츠 영역만 비워서 해당 화면의 Vue 3 단위 앱을 동적으로 마운트합니다.
3. **Zero Build Pipeline (No-Build ESM)**: Webpack, Vite, Rollup 같은 프론트엔드 트랜스파일/번들러 없이, 브라우저 표준 **Import Maps**와 네이티브 ES Module(`import()`)만으로 Vue 3와 단위 앱 모듈을 실행합니다.

### 1.1 프로필에 따른 Import Map 전략

프론트엔드 빌드 도구를 제거할 수 있었던 핵심은 표준 `<script type="importmap">`입니다. `base-head.html`에서는 Aspectran의 실행 프로필(`dev`, `(!cdn-assets, !dev)`, `(cdn-assets, !dev)`)에 따라 Vue 런타임과 `@console/` 모듈 경로를 유연하게 매핑합니다.

```html
<!-- 개발 환경 (dev) -->
<script type="importmap" th:if="${#{currentEnvironment}.matchesProfiles('dev')}" th:inline="text">
    {
        "imports": {
            "vue": "https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.esm-browser.js",
            "@console/": "[[@{/assets/js/}]]"
        }
    }
</script>

<!-- 운영 환경 - 로컬 리소스 (!cdn-assets, !dev) -->
<script type="importmap" th:if="${#{currentEnvironment}.matchesProfiles('(!cdn-assets, !dev)')}" th:inline="text">
    {
        "imports": {
            "vue": "https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.esm-browser.prod.js",
            "@console/": "[[@{/assets/js/}]]"
        }
    }
</script>

<!-- 운영 환경 - CDN 리소스 (cdn-assets, !dev) -->
<script type="importmap" th:if="${#{currentEnvironment}.matchesProfiles('(cdn-assets, !dev)')}">
    {
        "imports": {
            "vue": "https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.esm-browser.prod.js",
            "@console/": "https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/console@4.5/js/"
        }
    }
</script>
```

덕분에 자바 소스나 JS 모듈을 수정한 뒤에도 별도의 프론트엔드 컴파일 단계 없이 브라우저 새로고침만으로 즉시 변경 사항을 확인할 수 있으며, 프로덕션에서는 자동으로 `vue.esm-browser.prod.js`와 CDN 경로로 전환됩니다.

## 2. 하이브리드 App Shell 라우터의 동작 원리

이 아키텍처의 심장부는 `assets/js/shell/console-shell.js`입니다. `console-shell.js`는 URL 패턴과 Vue 앱 모듈(`@console/apps/*.js`)을 매핑하고, 화면 전환 시 전체 수명 주기를 제어합니다.

```mermaid
flowchart TD
    A["사용자 액션 (초기 로드 또는 data-spa-route 클릭)"] --> B{"matchRoute(pathname)"}
    B -- "미매칭 (레거시 SSR)" --> C["일반 브라우저 이동 (Full Reload)"]
    B -- "라우트 매칭" --> D["cleanupActiveApp() 실행"]
    D --> E["이전 Vue 앱 언마운트 및 Bootstrap 잔여물 정리"]
    E --> F["동적 import(route.module) + navigationToken 검증"]
    F --> G["history.pushState 및 셸 UI 동기화 (제목, Breadcrumb, 사이드바)"]
    G --> H{"#initial-state 존재 여부 (초기 진입)"}
    H -- "있음 (SSR 하이드레이션)" --> I["DOM의 JSON 파싱 후 즉시 마운트"]
    H -- "없음 (SPA 전환)" --> J["/init API 호출로 초기 데이터 로드"]
    I --> K["mod.mount(mountEl, routeContext) -> cleanup 함수 보관"]
    J --> K
```

### 2.1 점진적 전환을 위한 `data-spa-route`와 안전장치

모든 화면을 하루아침에 전환할 수는 없으므로, 전환 초기부터 **전환된 화면과 미전환 SSR 화면이 공존**할 수 있어야 했습니다. `console-shell.js`의 클릭 인터셉터는 다음 두 가지 원칙을 지킵니다.

1. **`data-spa-route` 속성이 있는 링크만 가로챔**: 일반 외부 링크, 새 탭 열기(`Ctrl/Cmd+Click`, `target="_blank"`), 해시 링크 등은 브라우저 기본 동작을 그대로 존중합니다.
2. **현재 경로가 SPA 라우트일 때만 가로챔**: 만약 사용자가 아직 Vue로 전환되지 않은 레거시 SSR 페이지(타이머, 전역 변수, 페이지별 jQuery 이벤트가 남아 있는 상태)에 머물러 있다면, 다른 SPA 메뉴를 클릭하더라도 `history.pushState`로 가로채지 않고 **일반 페이지 이동(Full Reload)**을 발생시켜 이전 페이지의 잔여 리소스가 완전히 초기화되도록 안전장치를 두었습니다.

### 2.2 셸 UI 동기화와 레이스 컨디션 방어

SSR에서는 서버가 렌더링 시점에 `<title>`, `<body class="...">`, Breadcrumb, 사이드바 활성 상태를 결정합니다. SPA 전환에서는 각 Vue 앱 모듈이 `meta` 객체를 export하여 셸 UI를 선언적으로 동기화합니다.

```javascript
export const meta = {
    title: 'Vault',
    group: 'security-menu',
    groupLabel: 'Security',
    style: 'vault-page'
};
```

`console-shell.js`의 `syncShellUi(meta, routeId)`는 모듈이 로드되는 즉시 문서 제목, `body.className`(팝업 여부 유지), 상단 Breadcrumb, 사이드바의 `.active` 및 `.collapse.show` 아코디언 상태를 자동으로 맞춥니다.

또한 사용자가 빠른 속도로 메뉴를 연속 클릭할 때 발생할 수 있는 비동기 모듈 로딩 역전 현상(Race Condition)을 막기 위해, 단조 증가하는 `navigationToken`을 발급하여 `await import(route.module)` 직후와 `await mod.mount(...)` 직후에 토큰 일치 여부를 검증합니다. 중간에 취소된 마운트는 즉시 `cleanup()`을 호출해 폐기합니다.

## 3. 백엔드-프론트엔드 데이터 계약: SSR과 `/init`의 이원화 해소

하이브리드 SPA에서 가장 중요했던 백엔드 설계 과제는 **"직접 URL로 진입했을 때(SSR)"와 "메뉴 클릭으로 전환했을 때(SPA)"의 데이터 공급 방식을 어떻게 통일할 것인가**였습니다.

### 3.1 `create*Model()` 공유와 `/init` 엔드포인트

모든 Activity 클래스에서는 뷰 템플릿을 반환하는 기존 메서드와 SPA용 JSON 데이터를 반환하는 `/init` 메서드가 **단일 모델 생성 메서드를 공유**하도록 리팩토링했습니다.

```java
@Request("/init")
public RestResponse initList(@NonNull Translet translet, String searchKeyword) {
    return new SuccessResponse(createListModel(translet, searchKeyword)).ok();
}

@Request("/")
@Dispatch("vault/list")
@Action("page")
public Map<String, Object> list(@NonNull Translet translet, String searchKeyword) {
    return createListModel(translet, searchKeyword);
}
```

특히 서버 사이드 Thymeleaf 표현식(`${session.USER_INFO.hasRole('SUPER_ADMIN')}`)으로 처리하던 권한 분기 역시 `create*Model()` 내부에서 `permissions` 맵(`isSuperAdmin`, `canManageUsers`, `isDemo` 등)으로 계산해 내려주도록 통합했습니다. 덕분에 브라우저가 SSR로 열리든 SPA API로 열리든 동일한 권한 상태와 초기 데이터를 보장받습니다.

### 3.2 `#initial-state` 하이드레이션과 Thymeleaf `th:inline="javascript"`

최초 SSR 로딩 시에는 불필요한 `/init` 추가 API 왕복을 없애기 위해, 경량화된 Thymeleaf 템플릿이 본문 상단에 `<script id="initial-state" type="application/json" th:inline="javascript">` 블록을 함께 출력합니다.

```html
<th:block layout:fragment="content">
    <script id="initial-state" type="application/json" th:inline="javascript">
        {
            "vaultList": [[${page.vaultList}]],
            "pageInfo": [[${page.pageInfo}]],
            "searchKeyword": [[${page.searchKeyword}]],
            "encryptionAlgorithm": [[${page.encryptionAlgorithm}]],
            "encryptionSalt": [[${page.encryptionSalt}]],
            "now": [[${page.now}]],
            "permissions": [[${page.permissions}]]
        }
    </script>
    <div class="d-flex justify-content-center align-items-center py-5 text-muted">
        <div class="spinner-border spinner-border-sm me-2" role="status"></div>
        <span>Loading Vault...</span>
    </div>
</th:block>
```

이 과정에서 한 가지 실무적인 교훈을 얻었습니다. 처음에는 `th:utext="${T(...).toJson(...)}"`처럼 OGNL 정적 메서드 호출을 시도했으나, Thymeleaf의 보안 정책상 `T(...)` 정적 메서드 호출이 차단되어 템플릿 파싱 오류가 발생했습니다. 반면 Thymeleaf 기본 기능인 `th:inline="javascript"`의 인라인 표현식(`[[${page.*}]]`)을 사용하면 보안 제한에 걸리지 않으면서도 자바 객체·컬렉션·`Instant`까지 깔끔한 JSON 형태로 직렬화된다는 점을 확인하고 모든 템플릿을 이 패턴으로 통일했습니다.

Vue 앱 마운트 시에는 `readSsrInitialState()`로 `#initial-state`가 있으면 즉시 파싱해 사용하고, SPA 네비게이션으로 진입해 해당 엘리먼트가 없으면 자동으로 `/init` 엔드포인트를 `fetch()`합니다. (참고로 Aspectow Console의 REST 엔드포인트는 기본적으로 JSON 응답을 반환하므로 `fetch()` 호출 시 불필요한 `Accept: application/json` 헤더도 모두 생략했습니다.)

## 4. 가장 까다로웠던 과제: 리소스 정리와 AppMon 실시간 대시보드 통합

단순 CRUD 화면과 달리 **AppMon Dashboard(`appmon/dashboard`)**는 전환 난이도가 훨씬 높았습니다.

* 실시간 Chart.js 인스턴스 다수
* 메트릭 폴링 및 시계열 차트 갱신용 `setInterval` 타이머
* 실시간 로그 스트리밍 및 상태 동기화를 위한 WebSocket / SSE(`EventSource`) 연결
* 게다가 콘솔에 통합되는 버전(`console-demo`)과 독립형으로 실행되는 버전(`appmon-demo`)이 동일한 프론트엔드 대시보드 자산을 공유해야 했습니다.

AppMon Dashboard를 Vue 컴포넌트로 통째로 재작성하면 독립형 `appmon-demo`와의 코드 이원화가 발생합니다. 대신 우리는 **래퍼(Wrapper) 패턴**을 선택했습니다.

1. **`appmon-dashboard-app.js` 래퍼 작성**: 독립형 `appmon-bundle` JS/CSS가 아직 페이지에 로드되지 않았다면 마운트 시점에 동적으로 로드하고, 기존 AppMon 대시보드 엔진을 `#vue-app-mount` 내부에 초기화합니다.
2. **명시적인 `unmount()` 수명 주기 구현**: 사용자가 Monitoring 화면에서 다른 메뉴로 SPA 이동을 할 때, `console-shell.js`가 `cleanupActiveApp()`을 호출하면 `appmon-dashboard-app.js`의 `unmount()`가 실행되어 WebSocket 연결 종료, 타이머(`clearInterval`) 해제, Chart.js 인스턴스 `destroy()`를 빠짐없이 수행합니다.
3. **Bootstrap 잔여물 정리**: 다른 화면에서도 모달이 열린 상태에서 브라우저 뒤로가기(`popstate`)를 누를 때 `.modal-backdrop`이나 `body.modal-open` 클래스가 남는 문제를 막기 위해, `cleanupBootstrapArtifacts()`가 셸 레벨에서 모달 인스턴스 `hide()`와 백드롭 DOM 제거를 일괄 처리합니다.

## 5. 의도적으로 SPA 전환 대상에서 제외한 경계들

모든 화면을 무조건 SPA 라우터 안에 구겨 넣는 것이 능사는 아닙니다. 우리는 아키텍처의 단순성과 안정성을 위해 두 가지 명확한 경계를 설정했습니다.

### 5.1 인증 경계: 로그인 화면 (`auth/login.html`)

로그인 화면은 사이드바와 헤더, 알림 클라이언트가 없는 단독 SSR 페이지입니다. 로그인 성공 직후에는 로그인된 사용자의 권한에 따라 사이드바 메뉴 구성, 사용자 프로필, 알림 모달이 모두 새로 렌더링되어야 하므로, `auth/login.html`은 SPA 전환 없이 단독 SSR 페이지로 유지하고 로그인 후 전체 페이지 이동으로 App Shell에 진입하도록 했습니다.

### 5.2 레이아웃 셸 경계: 팝업 화면 (`popup.html`)

Cluster Nodes(`/cluster/nodes/popup/`), Build Audit(`/cluster/build/audit/`), Remote Commands(`/cluster/commands/popup/`) 화면은 데스크톱에서는 별도 팝업 창으로 열리고, PWA 또는 모바일 환경에서는 `base-head.html`의 `window.open` 오버라이드가 `console_parent_stack`을 쌓고 인앱 페이지로 이동시킵니다.

여기서 우리는 두 가지 층위를 분리했습니다.

* **팝업 내부 동작 → Vue SPA**: [popup.html](https://github.com/aspectran/aspectow/blob/main/console-demo/app/webapps/console/WEB-INF/thymeleaf/templates/popup.html)에도 `console-shell.js`가 포함되어 있어, 팝업 URL로 진입한 뒤에는 내부의 모든 필터, 페이지네이션, 명령 실행이 Vue 앱으로 동작합니다.
* **일반 셸(`default.html`) ↔ 팝업 셸(`popup.html`) 전환 → 전체 이동 유지**: 두 템플릿은 외부 HTML 구조(사이드바 유무, `#popup-header`, `in-app-popup` Safe Area 처리 등) 자체가 다릅니다. 이를 하나의 셸로 억지로 합치기보다 레이아웃 전환 시에만 전체 이동을 유지하고(정적 자산은 브라우저와 Service Worker에 캐시됨), 각 셸 내부에서 Vue 앱이 동작하도록 역할 책임을 명확히 분리했습니다.

## 6. 레거시 정리 및 공용 ES 모듈화

콘솔의 모든 단위 화면 전환을 마친 뒤, 기존 전역 스크립트인 `console-common.js`와 번들 구조도 함께 대청소했습니다.

1. **jQuery 및 전체 리로드 의존 레거시 제거**: `console-common.js`에 남아 있던 `initPageSizeControl()`(jQuery 의존 및 `window.location.search` 리로드 유발), `gotoPage()`(레거시 Thymeleaf 페이지네이션 전용), `formatLocalTime()` 자동 스캔, `DOMContentLoaded`의 `GET` 필터 폼 가로채기 리스너를 모두 제거했습니다.
2. **공용 ES 모듈 추출**: 여러 Vue 앱에 중복 작성되어 있던 SSR 상태 파싱, 쿠키 관리(`encodeURIComponent`/`decodeURIComponent` 통일), 클라이언트 타임존 조회, 자동 페이지 크기 계산, 날짜 포맷터, 데모 계정 IP 마스킹 함수를 `assets/js/utils/console-utils.js`로 통합하고, 5페이지 블록 Bootstrap 페이지네이션을 `assets/js/components/PaginationNav.js` 컴포넌트로 분리했습니다.
3. **클래식 번들과 ES 모듈의 역할 분담**: 기존 전역 스크립트(`console-common.js`, `apon.js`, `console-client.js`, `notification-client.js`)는 `.mvn/bundle-assets.js`를 통해 `console-bundle.min.js`로 압축 유지하고, `console-shell.js`와 Vue 앱·컴포넌트·유틸리티는 `<script type="module">` + `importmap`으로 지연 로딩(Lazy Loading)되도록 명확히 구분했습니다.

## 7. 결론: 프레임워크의 본질에 어울리는 실용적 프론트엔드

이번 마이그레이션을 통해 Aspectow Console은 Node.js 빌드 도구나 거대한 `node_modules` 의존성 트리를 추가하지 않고도, 모든 관리 화면(Home, Cluster Nodes/Build/Commands/Scheduler/Audit, AppMon Monitoring, Framework Anatomy/Components/Wildcard/AsEL/APON, Vault/Vault Tool, Users/Login History/Audit Log, Push & Notifications)을 반응형 Vue 3 기반의 App Shell 아키텍처로 전환하는 데 성공했습니다.

특히 얻은 핵심 가치는 다음과 같습니다.

* **점진성과 일관성의 공존**: `data-spa-route`와 `create*Model()` + `#initial-state` 패턴 덕분에 서버 사이드 보안/권한 모델의 견고함을 잃지 않으면서도 SPA 수준의 쾌적한 사용자 경험을 확보했습니다.
* **단순한 개발 및 배포 워크플로**: 브라우저 네이티브 ES Module과 Import Maps를 기반으로 하여, 별도의 프론트엔드 번들러 없이도 모듈 단위 lazy loading과 깔끔한 코드 분리를 달성했습니다.
* **명확한 수명 주기 관리**: 각 단위 앱이 `mount()` / `unmount()` 계약을 지키도록 강제함으로써, 실시간 모니터링·빌드 콘솔·다수의 모달이 오가는 환경에서도 메모리와 네트워크 리소스를 예측 가능하게 제어할 수 있게 되었습니다.

프레임워크의 프론트엔드 역시 백엔드와 마찬가지로 **"가장 적은 복잡도로 가장 높은 실용성과 유지보수성을 확보하는 것"**이 최선의 아키텍처임을 다시 한번 확인할 수 있었던 여정이었습니다.
