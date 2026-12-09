---
subheadline: Case Study
title: "Aspectow Console Hybrid SPA Architecture: Combining No-Build Vue 3 ES Modules with an App Shell"
teaser: "A deep dive into how we incrementally migrated Aspectow Console from a Thymeleaf SSR multi-page application to a hybrid App Shell powered by browser-native Vue 3 ES Modules—without introducing a Node.js build pipeline."
categories:
  - architecture
tags: [Aspectow, Aspectran, Vue 3, Hybrid SPA, App Shell, ES Modules, Import Maps, Thymeleaf, Architecture]
published: true
mermaid: true
---

{% capture info_message %}
**Case Study:** This post documents the technical challenges we faced—initial state hydration, lifecycle resource cleanup, integrating the real-time AppMon dashboard, and defining popup and authentication boundaries—and the architectural solutions we implemented while migrating every management view in Aspectow Console from a traditional Thymeleaf Multi-Page Application (MPA) to a **No-Build Vue 3 ES Module + Hybrid App Shell** architecture.
{% endcapture %}
{% include alert.liquid info=info_message %}

When designing an enterprise management console built on top of a backend framework, frontend architecture often presents a choice between two extremes.

The first option is a traditional **Server-Side Rendered (SSR) Multi-Page Application (MPA)**. It is simple to start with and integrates naturally with server-side authentication and authorization, but every menu click forces the browser to reload the entire sidebar, header, and shared scripts, while page-specific jQuery snippets and inline scripts accumulate into maintenance debt.

The second option is a **pure Client-Side SPA** backed by React or Vue CLI/Vite. While it delivers smooth transitions and rich state management, it forces a Java-centric project to adopt a heavy Node.js build and bundling pipeline and requires pulling every console-specific concern—authentication boundaries, standalone monitoring modules, and popup windows—into a single client-side router.

While building Aspectow Console 4.5, we took a pragmatic third path that combines the strengths of both worlds: a **No-Build Vue 3 ES Module Hybrid App Shell** architecture, applied across every console view.
<!--more-->

## 1. Architectural Vision: Why a Hybrid App Shell?

Our design goals were straightforward:

1. **Keep the outer shell rock-solid with SSR**: On initial load, the Thymeleaf layout template ([default.html](https://github.com/aspectran/aspectow/blob/main/console-demo/app/webapps/console/WEB-INF/thymeleaf/templates/default.html)) renders the permission-filtered sidebar navigation, header bar, notification modal, and theme/PWA initialization scripts on the server.
2. **Turn only `#content-area` into an SPA**: Clicking a navigation link swaps out only the main content container, dynamically mounting the target view's Vue 3 unit app without reloading the outer shell.
3. **Zero Build Pipeline (No-Build ESM)**: Instead of Webpack, Vite, or Rollup, we rely solely on browser-native **Import Maps** and dynamic ES Module `import()` calls to load Vue 3 and each view module on demand.

### 1.1 Profile-Aware Import Map Strategy

The key enabler for eliminating frontend build tooling is the standard `<script type="importmap">`. In `base-head.html`, Aspectran profiles (`dev`, `(!cdn-assets, !dev)`, and `(cdn-assets, !dev)`) dynamically map `"vue"` and `"@console/"` to the appropriate runtime and asset locations:

```html
<!-- Development profile (dev) -->
<script type="importmap" th:if="${#{currentEnvironment}.matchesProfiles('dev')}" th:inline="text">
    {
        "imports": {
            "vue": "https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.esm-browser.js",
            "@console/": "[[@{/assets/js/}]]"
        }
    }
</script>

<!-- Production profile with local assets (!cdn-assets, !dev) -->
<script type="importmap" th:if="${#{currentEnvironment}.matchesProfiles('(!cdn-assets, !dev)')}" th:inline="text">
    {
        "imports": {
            "vue": "https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.esm-browser.prod.js",
            "@console/": "[[@{/assets/js/}]]"
        }
    }
</script>

<!-- Production profile with CDN assets (cdn-assets, !dev) -->
<script type="importmap" th:if="${#{currentEnvironment}.matchesProfiles('(cdn-assets, !dev)')}">
    {
        "imports": {
            "vue": "https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.esm-browser.prod.js",
            "@console/": "https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/console@4.5/js/"
        }
    }
</script>
```

Developers can edit a Java controller or a Vue ES module and refresh the browser immediately with zero frontend compilation step, while production deployments automatically switch to `vue.esm-browser.prod.js` and optional CDN delivery.

## 2. How the Hybrid App Shell Router Works

At the heart of the client architecture sits `assets/js/shell/console-shell.js`. It maps URL patterns to Vue unit app modules (`@console/apps/*.js`) and orchestrates the full mount/unmount lifecycle across navigations.

```mermaid
flowchart TD
    A["User Action (Initial Load or data-spa-route Click)"] --> B{"matchRoute(pathname)"}
    B -- "No Match (Legacy SSR)" --> C["Standard Browser Navigation (Full Reload)"]
    B -- "Matched SPA Route" --> D["Execute cleanupActiveApp()"]
    D --> E["Unmount Previous Vue App & Clean Bootstrap Artifacts"]
    E --> F["Dynamic import(route.module) + Verify navigationToken"]
    F --> G["history.pushState & Sync Shell UI (Title, Breadcrumb, Sidebar)"]
    G --> H{"#initial-state Present (Initial SSR Load)?"}
    H -- "Yes (SSR Hydration)" --> I["Parse Inline JSON & Mount Immediately"]
    H -- "No (SPA Navigation)" --> J["Fetch Initial Data via /init Endpoint"]
    I --> K["mod.mount(mountEl, routeContext) -> Store cleanup Handle"]
    J --> K
```

### 2.1 Incremental Migration with `data-spa-route` and Safety Guards

Because a console cannot be rewritten in a single big-bang commit, migrated Vue views and unmigrated SSR pages had to coexist safely from day one. The click interceptor in `console-shell.js` enforces two strict rules:

1. **Intercept only `[data-spa-route]` links**: External links, modifier-key clicks (`Ctrl`/`Cmd`/`Shift`/`Alt`), `target="_blank"`, and hash links keep their native browser behavior.
2. **Intercept only when leaving a managed SPA route**: If the user is currently on an unmigrated legacy SSR page (which may hold page-scoped timers, globals, or jQuery handlers), clicking even a `data-spa-route` link deliberately falls back to a **full browser reload** rather than `history.pushState`, guaranteeing that legacy resources are completely wiped clean.

### 2.2 Shell UI Synchronization and Race-Condition Protection

In traditional SSR, the server sets `<title>`, `<body class="...">`, the breadcrumb trail, and active sidebar links on every response. In the hybrid SPA, each Vue app module exports a declarative `meta` object:

```javascript
export const meta = {
    title: 'Vault',
    group: 'security-menu',
    groupLabel: 'Security',
    style: 'vault-page'
};
```

Upon module load, `syncShellUi(meta, routeId)` updates `document.title`, preserves `popup` mode while updating `document.body.className`, rebuilds `#header-bar` breadcrumbs, and highlights the active sidebar item and `.collapse.show` accordion group.

To prevent out-of-order rendering when a user clicks rapidly between menu items, `console-shell.js` issues a monotonically increasing `navigationToken` per navigation and validates it both after `await import(route.module)` and after `await mod.mount(...)`. If a newer navigation has superseded an in-flight mount, the stale app's `cleanup()` is invoked immediately.

## 3. Bridging Backend and Frontend: SSR Hydration Meets `/init`

A central backend requirement of the hybrid model was ensuring that **direct URL loads (SSR)** and **in-app transitions (SPA)** receive the exact same model and permission state without duplicating controller logic.

### 3.1 Shared `create*Model()` Helpers and `/init` Endpoints

Every Activity class exposes a `/init` REST endpoint alongside its `@Dispatch` page handler, with both delegating to a shared `create*Model()` helper:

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

Permission checks that previously lived only inside Thymeleaf templates (such as `${session.USER_INFO.hasRole('SUPER_ADMIN')}`) are now computed inside `create*Model()` and returned as a `permissions` map (`isSuperAdmin`, `canManageUsers`, `isDemo`, etc.), ensuring consistent authorization state across both SSR and SPA modes.

### 3.2 `#initial-state` Hydration and Thymeleaf `th:inline="javascript"`

On direct SSR loads, we avoid an extra `/init` round trip by embedding the initial model inside a lightweight Thymeleaf fragment as `<script id="initial-state" type="application/json" th:inline="javascript">`:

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

We learned a practical lesson along the way: attempting `th:utext="${T(...).toJson(...)}"` triggers Thymeleaf's security restrictions against static `T(...)` OGNL method invocations. Switching to Thymeleaf's built-in `th:inline="javascript"` expressions (`[[${page.*}]]`) respects template security while cleanly serializing Java objects, collections, and `Instant` timestamps into valid JSON.

When a Vue app mounts, `readSsrInitialState()` consumes `#initial-state` if present; otherwise (during an SPA transition), it fetches the `/init` endpoint. Because Aspectow Console endpoints return JSON by default, all `fetch()` calls also omit redundant `Accept: application/json` headers.

## 4. The Hardest Challenge: Resource Lifecycle & Integrating AppMon Dashboard

Unlike standard CRUD views, **AppMon Dashboard (`appmon/dashboard`)** presented a much tougher lifecycle challenge:

* Multiple live `Chart.js` instances
* Polling and time-series refresh `setInterval` timers
* Active WebSocket and SSE (`EventSource`) streams
* Shared codebase requirements between the embedded console version (`console-demo`) and the standalone deployment (`appmon-demo`)

Rewriting the entire AppMon dashboard engine in Vue would have forked the codebase from `appmon-demo`. Instead, we applied a **Wrapper Pattern**:

1. **`appmon-dashboard-app.js` wrapper**: Dynamically loads the standalone `appmon-bundle` JS/CSS assets on demand if not already present, then initializes the existing AppMon dashboard engine inside `#vue-app-mount`.
2. **Explicit `unmount()` teardown**: When navigating away from Monitoring to another SPA route, `console-shell.js` invokes `cleanupActiveApp()`, which triggers `appmon-dashboard-app.js`'s `unmount()` hook to close WebSocket connections, clear all intervals, and destroy Chart.js instances.
3. **Global Bootstrap artifact cleanup**: To prevent orphaned `.modal-backdrop` overlays or locked `body.modal-open` states when users press the browser Back button (`popstate`) with an open modal, `cleanupBootstrapArtifacts()` closes active Bootstrap modal instances and cleans up leftover DOM artifacts at the shell level.

## 5. Intentional Boundaries Left Outside the SPA Router

Converting everything blindly into a single router is rarely the right engineering choice. We drew two explicit architectural boundaries to keep the system simple and reliable:

### 5.1 Authentication Boundary: Login Page (`auth/login.html`)

The login screen has no sidebar, header bar, or notification client. Once authentication succeeds, the server must render a fresh App Shell (`default.html`) tailored to the authenticated user's roles, profile, and notification settings. Keeping `auth/login.html` as a standalone SSR entry page guarantees a clean session boundary.

### 5.2 Layout Shell Boundary: Popup Views (`popup.html`)

Cluster Nodes (`/cluster/nodes/popup/`), Build Audit (`/cluster/build/audit/`), and Remote Commands (`/cluster/commands/popup/`) open in a dedicated browser popup window on desktop, or navigate in-app via `base-head.html`'s smart `window.open` override and `console_parent_stack` in PWA and mobile environments.

We separated this into two clean layers:

* **Inside each popup → Vue SPA**: [popup.html](https://github.com/aspectran/aspectow/blob/main/console-demo/app/webapps/console/WEB-INF/thymeleaf/templates/popup.html) also loads `console-shell.js`, so filtering, pagination, and remote execution inside a popup run as a Vue SPA.
* **Between `default.html` and `popup.html` → Full layout transition**: Because the two shells have fundamentally different outer HTML structures (sidebar vs. `#popup-header`, `in-app-popup` safe-area handling, and parent stack navigation), keeping layout switches as standard navigations—while static assets remain cached by the browser and Service Worker—avoids unnecessary complexity in `console-shell.js`.

## 6. Legacy Cleanup and Shared ES Module Utilities

Once all console views were migrated, we cleaned up `console-common.js` and consolidated duplicated helpers across the Vue apps:

1. **Removed obsolete jQuery and full-reload helpers**: Eliminated `initPageSizeControl()` (which depended on jQuery and mutated `window.location.search`), `gotoPage()` (replaced by `PaginationNav.js`), automatic `formatLocalTime()` DOM scanning, and the `DOMContentLoaded` `GET` filter-form submit interceptor from `console-common.js`.
2. **Extracted shared ES module utilities**: Consolidated `readSsrInitialState`, `getCookie`/`setCookie` (with consistent `encodeURIComponent`/`decodeURIComponent`), `getClientTimeZone`, `calcAutoPageSize`, `formatDateTime`, `formatTime`, and `maskIpForDemo` into `assets/js/utils/console-utils.js`, alongside the reusable 5-page-block `assets/js/components/PaginationNav.js` component.
3. **Clear separation between classic bundle and ES modules**: Legacy global scripts (`console-common.js`, `apon.js`, `console-client.js`, `notification-client.js`) remain bundled via `.mvn/bundle-assets.js` into `console-bundle.min.js`, whereas `console-shell.js` and all Vue apps, components, and utilities load lazily as native ES modules via `<script type="module">` and `importmap`.

## 7. Conclusion: A Pragmatic Frontend Architecture That Fits the Framework

Through this migration, Aspectow Console transitioned every management screen—Home, Cluster Nodes/Build/Commands/Scheduler/Audit, AppMon Monitoring, Framework Anatomy/Components/Wildcard/AsEL/APON, Vault/Vault Tool, Users/Login History/Audit Log, and Push & Notifications—to a reactive Vue 3 App Shell without introducing Node.js build tooling or a `node_modules` dependency tree.

Key takeaways from the architecture include:

* **Incrementalism without sacrificing consistency**: Pairing `data-spa-route` with shared `create*Model()` methods and `#initial-state` hydration preserved server-side security guarantees while delivering SPA responsiveness.
* **Zero-build simplicity**: Browser-native ES Modules and Import Maps enabled clean modularization and lazy loading with zero frontend compilation overhead.
* **Predictable resource management**: Enforcing an explicit `mount()` / `unmount()` contract across every unit app keeps memory, timers, charts, and WebSocket streams cleanly bounded across navigations.

Just like on the backend, the best frontend architecture for a framework console is the one that delivers **maximum practicality and maintainability with the least accidental complexity**.
