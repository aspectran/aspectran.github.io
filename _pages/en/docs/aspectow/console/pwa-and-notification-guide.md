---
title: Aspectow Console PWA Installation & Web Push Notification User Guide
subheadline: Aspectow Console
---

Aspectow Console is an integrated web management platform designed to monitor, cluster, schedule, secure, build, and deploy distributed applications powered by the Aspectran framework.

Rather than remaining a conventional browser-bound web dashboard, Aspectow Console incorporates **Progressive Web App (PWA)** capabilities alongside a **W3C-standard Web Push, foreground real-time notification streaming, and integrated In-App Notification system**, delivering an enterprise-grade, desktop-native operational experience.

This guide provides step-by-step instructions for installing Aspectow Console as an independent desktop and mobile application and explains how operators and system administrators can receive, configure, and manage mission-critical alerts in real time.

## 1. Overview and Key Highlights

### Progressive Web App (PWA) Technology
*   **Standalone Window Mode**: Runs in an independent, dedicated application window free of browser address bars, tabs, or bookmark bars, providing the focused experience of a native desktop application.
*   **Taskbar Pinning & App Shortcuts**: Can be pinned to the Windows Taskbar, Start Menu, or mobile home screen for instant one-click access. Right-clicking or long-pressing the app icon also provides quick-launch shortcuts directly to key views (`Cluster Nodes`, `Monitoring Dashboard`, and `Build & Deployment`).
*   **Optimized Caching & Up-to-Date UI**: Efficiently caches static assets such as icons, fonts, and stylesheets for fast startup while prioritizing fresh resources whenever console updates are deployed so stale views never mix in. Authentication and real-time operational traffic bypass cache and communicate directly with the server to preserve security and live accuracy.
*   **App Icon Unread Badge & Theme Synchronization**: On supported OS and browser platforms, the installed console app icon displays the live unread notification count badge, and the app title bar theme color synchronizes dynamically with Light, Dark, and Auto theme modes.

### Standard Web Push & Real-Time Unified Notification System
*   **Dual Real-Time Delivery Channels (Background Web Push + Foreground Live Stream)**:
    *   **Background Real-Time Telemetry (Web Push)**: Even when the console tab or PWA window is minimized or closed, the background service worker receives urgent alerts dispatched from the server and displays native OS notification banners immediately.
    *   **Foreground Instant Delivery & Multi-Tab Sync**: While working in an open console screen, incoming alerts and read/clear state changes synchronize immediately across all open tabs without page reloads or polling delays. If an alert arrives through both channels simultaneously, duplicates are automatically suppressed so badges never double-count or flicker.
*   **IETF VAPID Standard Cryptography**: Guarantees secure, authenticated push delivery via public-key digital signatures (ECDSA secp256r1) and end-to-end encryption (RFC 8291/8292) without reliance on proprietary third-party push services.
*   **5 Core Operational Domains**: Detects cluster node offline events and CPU/memory threshold breaches, distributed scheduler batch exceptions, build & deployment completions and failures, security anomalies (such as account lockouts), and remote batch command completions in real time.
*   **Role-Based Access Control (RBAC) Governance**: Alerts are filtered and dispatched strictly according to assigned user permissions, and the notification settings interface dynamically renders only the controls authorized for the user.
*   **Explicit User Opt-In**: Push notifications are dispatched only after a user explicitly grants browser permissions and enables the switch, completely preventing alert fatigue.

## 2. Installing & Launching the PWA Desktop & Mobile App

Aspectow Console can be installed as a native desktop application with a single click in Chromium-based browsers (Google Chrome, Microsoft Edge, etc.).

### 2.1 Installing via the Header 'Install' Button

When navigating to Aspectow Console, the browser detects PWA installability and automatically displays an `Install` button on the right side of the navigation header.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-pwa-install-button.png" class="border" alt="PWA Install Button in Header" %}

1.  Click the **`Install` (download icon)** button on the right side of the header bar.
2.  An installation confirmation dialog appears at the top center of the browser: "Install app: Aspectow Console?".
3.  Click the **`Install`** button.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-pwa-install-dialog.png" class="border" alt="PWA Installation Dialog" %}

### 2.2 Installing via Browser Omnibox Icon

In addition to the header button, you can install the application by clicking the monitor-shaped **'Install Aspectow Console'** icon located at the far right of the browser address bar (Omnibox).

### 2.3 Standalone Window Mode & Taskbar Pinning

Upon installation, Aspectow Console immediately opens in a dedicated **standalone application window** completely decoupled from standard browser tabs.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-pwa-standalone-window.png" class="border" alt="Aspectow Console Standalone Window" %}

*   **Pinning to Taskbar & App Shortcuts**: Right-click the Aspectow icon in the Windows Taskbar or macOS Dock and select **'Pin to taskbar'** (or 'Keep in Dock') to launch the console directly as a standalone administration tool at any time. Right-clicking or long-pressing the pinned or home screen icon also exposes PWA shortcuts directly to `Cluster Nodes`, `Monitoring Dashboard`, and `Build & Deployment`.
*   **Custom Window Controls & In-App Navigation**: Standard browser forward/back buttons are replaced by a streamlined title bar with integrated navigation controls and a dedicated application menu, with top-bar colors updating dynamically as you toggle Light and Dark themes. In standalone PWA windows or mobile views, opening detail popups navigates smoothly within the app instead of spawning extra external browser tabs.

### 2.4 PWA App Updates & Uninstallation

*   **Automatic Updates & Logout Cache Cleanup**: Whenever a new console version is deployed, updated assets are refreshed automatically in the background so the latest UI takes effect immediately on relaunch. On logout, session-bound cached screens are cleared automatically to preserve security and view consistency on shared machines or across account switches.
*   **Uninstallation**: Click the three-dot menu (···) in the top right of the application window and select **'Uninstall Aspectow Console...'** to cleanly remove the desktop application at any time.

### 2.5 Installing PWA and Receiving Push Alerts on Mobile Devices (Android & iOS)

Aspectow Console's PWA and Web Push architecture functions seamlessly not only on desktops but also on **engineers' personal smartphones and tablets**. This enables on-call operators to receive immediate server failure notifications while on the move, without requiring expensive specialized monitoring apps.

#### Android (Google Chrome)
1.  Open Chrome on your mobile device, navigate to Aspectow Console, and log in.
2.  Tap the `Install` button in the header, or open the browser menu (⋮) and select **'Install app'** or **'Add to Home screen'**.
3.  Launch the application from the newly created Aspectow Console icon on your mobile home screen.
4.  Tap the notification bell 🔔 in the header, switch to the **Settings** tab, and **turn on the 'Web Push Notifications' toggle**.
5.  Tap **'Allow'** when prompted for notification permissions to complete device registration.

#### iOS / iPadOS (Safari, iOS 16.4+)
1.  Open Safari on your iPhone or iPad, navigate to Aspectow Console, and log in.
2.  Tap the **Share button (square box with an upward arrow)** in the bottom toolbar.
3.  Scroll down the share menu and select **'Add to Home Screen'**, then tap 'Add'.
4.  **Tap the Aspectow Console app icon on your home screen to launch it in full-screen standalone mode** (under iOS policies, Web Push requires the app to be launched from the home screen, not within a regular Safari browser tab).
5.  Open the notification modal, navigate to the **Settings** tab, **turn on 'Web Push Notifications', and tap 'Allow'** on the permission prompt.

> 💡 **Tip**\
> When installed on a mobile device, OS-level push notifications with vibration and sound alerts will notify you of critical server failures even when your screen is locked or the phone is asleep. Tapping an alert banner immediately takes you to the mobile-optimized console screen to initiate remote recovery actions.

## 3. Receiving Notifications & Event Management

Aspectow Console provides a centralized notification center accessible via the bell icon in the top header and a dedicated modal dialog to manage all incoming operational events.

### 3.1 Header 🔔 Button & Unread Counter Badge

The notification bell button is positioned on the right side of the navigation header to display real-time notification status.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-notification-bell-badge.png" class="border" alt="Notification Bell and Unread Badge" %}

*   **Unread & App Icon Counter Badges**: When unread notifications exist, a red badge displays the count (e.g., `3`, or `99+` if exceeding 99) in the top-right corner of the bell icon, and the installed PWA app icon badge synchronizes with the same unread count on supported OS platforms.
*   **Real-Time Multi-Channel Synchronization**:
    *   While viewing a console tab or PWA window, live streaming delivers new alerts, read states, and clear actions instantaneously across all open tabs while briefly highlighting the bell icon.
    *   When the window is minimized or moved to the background, idle connections are cleaned up automatically to save server resources; returning to the console resumes real-time updates and synchronizes any push notifications or unread counts received while in the background (including iOS mobile PWA background resume).
*   **Modal Activation**: Clicking the bell button opens the notification center modal containing two tabs: `Notifications` and `Settings`.

### 3.2 Reviewing Incoming Alerts (Notifications Tab)

The first tab, **Notifications**, displays recent system events and operational alerts (up to the latest 40 items) in chronological order using structured timeline cards.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-notification-modal-history.png" class="border" alt="Notification Modal History Tab" %}

Each notification card presents structured diagnostic information:

*   **Severity Icon**:
    *   **Resolved (`RESOLVED`)**: Green circular check icon. Indicates that an overloaded resource has normalized or a disconnected node has successfully rejoined the cluster.
    *   **Information (`INFO`)**: Blue circular information icon. Denotes successful build completions, routine batch command executions, or test notifications.
    *   **Warning (`WARN`)**: Yellow triangular alert icon. Signals scheduler task exceptions, remote command failures, account lockouts, or unauthorized IP access attempts.
    *   **Critical Alert (`CRITICAL`)**: Red octagonal stop icon. Warns of immediate threats such as cluster node disconnects, CPU/memory threshold breaches, build failures, or suspected automatic-login token theft.
*   **Category Badge**: Displays the originating event source (`MONITORING`, `SCHEDULER`, `BUILD`, `SECURITY`, `COMMAND`, `TEST`) in a grey badge.
*   **NEW Badge**: Unread notifications feature a blue `NEW` pill badge and a subtle right-side unread dot accompanied by a tinted highlight background.
*   **Timestamp & Relative Timing**:
    *   Displays intuitive relative elapsed times (e.g., `Just now` or `방금 전` depending on browser language, `5m ago`, `3h ago`, `2d ago`, `45d ago`) calculated in real time in the top right of each card. (For durations exceeding 30 days, precise elapsed day counts are displayed instead of ambiguous month approximations).
    *   Hovering over the relative timestamp reveals the exact date and time converted to the browser's local timezone (e.g., "Nov 23, 2026, 9:45:10 PM").
*   **Title & Message**: Concise summary outlining the affected node ID, failure diagnostics, or numeric threshold changes.

### 3.3 One-Click Navigation via Smart Deep Linking

Clicking any in-app notification card or OS Web Push banner performs these actions seamlessly:

1.  **Automatic Mark-as-Read & Multi-Tab Sync**:
    *   Clicking a card inside the modal marks it as read immediately and decrements both the header bell badge and the PWA app icon badge.
    *   Clicking a background OS push notification banner also marks that alert as read automatically and focuses an existing console window (or opens a new one) directly at the target screen.
2.  **Smooth View Switching**: When navigating to a console target view, the modal closes and transitions smoothly to the destination screen without reloading the entire page.
3.  **Target Screen Mapping by Operational Domain**:
    *   **Cluster Node Offline / Reconnected alert (`MONITORING`)** ➔ Navigates to Cluster Nodes (`/cluster/nodes/`) to inspect node health and initiate restarts.
    *   **High CPU / Memory & Recovery alert (`MONITORING`)** ➔ Navigates to AppMon Live Monitoring (`/appmon/dashboard/?nodeId={nodeId}`) to analyze active threads and heap allocation.
    *   **Scheduler Job Failed alert (`SCHEDULER`)** ➔ Navigates to Distributed Scheduler (`/cluster/scheduler/`) to examine trigger history and retry executions.
    *   **Build & Deployment alert (`BUILD`)** ➔ Navigates to Build & Deployment (`/cluster/build/`) to inspect live terminal logs and deployment status.
    *   **Security Audit / Account Alert (`SECURITY`)**:
        *   Unauthorized IP access attempts or suspected Remember-Me token theft ➔ Navigates to Security Audit Log (`/user/audit-log`).
        *   Account lockout due to consecutive failed logins ➔ Navigates to User Management (`/user/`) to inspect and unlock the account.
    *   **Remote Batch Commands alert (`COMMAND`)** ➔ Navigates to Remote Commands (`/cluster/commands/`) to review per-node execution results.
    *   **Test Notification (`TEST`)** ➔ User settings tests navigate to Home (`/`), while administrative broadcasts and device pings navigate to Push & Notifications Admin (`/admin/notification/`).

### 3.4 Mark All as Read & Clear History

*   **Mark All as Read**: Immediately clears all unread styling from the list UI, persists the batch read state on the server, and resets the bell counter across all open tabs and the PWA app icon badge to zero.
*   **Clear (Inline Two-Step Confirmation)**: Uses a two-click safeguard to prevent accidental deletion. The first click turns the `Clear` button into a red **`Confirm?`** button for 3.5 seconds; clicking again within 3.5 seconds permanently clears stored notification history and closes the modal shortly afterward.

## 4. Notification Preferences & Web Push Subscription (Settings Tab)

The **Settings** tab allows users to configure Web Push subscriptions for the current device, review the cluster-wide monitoring alert threshold policy, and customize event source subscriptions.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-notification-modal-settings.png" class="border" alt="Notification Modal Settings Tab" %}

### 4.1 Master Web Push Toggle for Current Device

Located at the top of the Settings tab, this master switch governs push reception on the active device (browser or PWA app).

*   **Switching ON**: Invoking this switch prompts the browser's permission dialog: *"aspectow.com wants to show notifications"*. Clicking **'Allow'** registers this device as an active push recipient and saves your notification preferences.
*   **Switching OFF**: Disabling the toggle safely unsubscribes the current device from push delivery. In-app alerts (header badges, modal history, and live updates while the console is open) remain fully operational even when push is disabled.
*   **Automatic Subscription Recovery**: When opening the Settings tab, if your local browser subscription was removed on the server or the server's VAPID key pair was regenerated, the client automatically cleans up stale state or re-subscribes with the current key so notifications continue uninterrupted.

### 4.2 Global Monitoring Alert Thresholds

The CPU and memory utilization thresholds used to trigger resource alerts across cluster nodes are managed as a consistent **Global Policy** applied to all subscribed operators.

*   **Read-Only Policy View in Settings**: Operators with monitoring permissions see the active **CPU threshold (default: `85%`)** and **Memory threshold (default: `85%`)** displayed in read-only form. Super Administrators (`SUPER_ADMIN`) and Demo users (`DEMO`) also see a **`Configure`** link in the top right to jump directly to the Admin settings screen (`/admin/notification/`).
*   **False-Alarm Prevention (Sustained Violation Debouncing)**: Each node's JVM process CPU load and JVM heap memory usage are evaluated every 30 seconds. To filter out brief transient spikes, a `CRITICAL` alert is fired **once** only after **2 consecutive evaluations** meet or exceed the threshold, and repeated alerts are suppressed while the condition persists.
*   **One-Time Auto-Recovery Notification (`RESOLVED`)**: Once traffic subsides and CPU or memory usage drops back below the threshold, a single `RESOLVED` notification is dispatched so operators clearly know the node has recovered without repetitive alert noise.

### 4.3 Notification Event Source Customization

Operators can selectively toggle specific operational event categories relevant to their responsibilities:

*   **Cluster Node Offline (Node Down)**: Immediate critical alerts when a participating cluster node disconnects due to network failures, hardware issues, or unexpected process terminations (also governs `MONITORING` node recovery and resource threshold alerts).
*   **Scheduler Job Failure / Exception**: Alerts when scheduled Cron tasks or asynchronous distributed jobs encounter runtime errors or exceptions.
*   **Build & Deployment Completion / Failure**: Notifications upon the completion or failure of remote build and deployment pipelines (excluding server restart scripts).
*   **Security Audit & Login Anomaly**: Critical security notifications regarding account lockouts from consecutive password failures, login attempts from unauthorized IP subnets, or suspected Remember-Me token theft.
*   **Remote Batch Commands Completion**: Notifications dispatched when remote batch commands executed across cluster nodes complete or return errors.

### 4.4 Direct Device Ping & Delivery Verification (Send Test Notification)

Clicking **`Send Test Notification`** in the bottom left of the Settings tab (enabled when Web Push is active on the current device) dispatches an immediate test Web Push message and in-app notification to all devices registered under your account.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-notification-os-toast.png" class="border" alt="OS-level Web Push Notification Toast" %}

*   Allows verifying that the OS notification banner (e.g., Windows Action Center or macOS Notification Center) appears with the Aspectow Console icon even when the app is minimized or behind other windows.
*   Clicking the notification banner brings the background Aspectow Console window directly into focus and marks the test notification as read automatically.

### 4.5 Saving Preferences (Save Settings)

Clicking **`Save Settings`** permanently saves your Web Push toggle state and five event source toggles. Upon completion, the button briefly switches to a green `Saved` state to provide immediate visual feedback. (Global CPU and memory thresholds are managed separately by administrators in `/admin/notification/` as described in Section 8.)

## 5. Role-Based Access Control (RBAC) Dynamic Settings UI

To comply with enterprise security governance, Aspectow Console strictly links both alert dispatching and the notification settings interface to assigned **Roles and Permissions**. Unauthorized event categories are excluded from delivery and hidden dynamically from the Settings UI:

*   **Super Administrators (`SUPER_ADMIN`)**: Full access to the read-only Monitoring Alert Thresholds view (with the `Configure` link) and all five event source toggles for comprehensive cluster oversight.
*   **Build Engineers (`BUILDER`)**: Without monitoring, node, security, or command permissions, the threshold section and the other four toggles are hidden automatically, leaving only the **"Build & Deployment Completion / Failure"** toggle cleanly exposed.
*   **Read-Only Viewers (`VIEWER`)**: With monitoring and build viewing permissions, only the read-only Monitoring Alert Thresholds (without the `Configure` link) and the toggles for **Cluster Node Offline** and **Build & Deployment** are displayed; scheduler, remote command, and security audit alerts remain hidden.
*   **Demonstration Users (`DEMO`)**: Displays all five event categories, global thresholds, and the `Configure` link for evaluation. While `/admin/notification/` viewing and broadcast test pushes are permitted for demonstration, mutating administrative actions (saving global thresholds, deleting subscriptions, pruning stale devices, regenerating VAPID keys, and single-device pings) are restricted.
*   **Users Without Notification Permissions**: If a custom role has none of the notification-related permissions assigned, the form displays a clear notice (*"No configurable notification categories available for your current role."*) instead of empty controls.

## 6. Enterprise Firewall & Security Architecture

Because Aspectow Console's notification subsystem is built on open W3C and IETF standards (Web Push & VAPID), it requires no third-party commercial push SaaS or SMS gateway contracts, resulting in **zero ongoing licensing or operational costs**.

However, in strictly governed enterprise networks or air-gapped server environments, outbound internet connectivity from application servers may be blocked by default. In such cases, standard outbound firewall rules must be established to deliver push alerts to mobile devices and remote engineers.

### 6.1 End-to-End Encryption & Enterprise Confidentiality

*   **VAPID-Based ECE Encryption (RFC 8291, RFC 8292)**:
    *   When dispatching push payloads, the server derives an **AES-GCM 128-bit symmetric encryption key** via ECDH using the public key (`p256dh`) and authentication secret (`auth`) generated by each client.
    *   Even though messages traverse intermediate push relays operated by Google (FCM), Apple (APNs), or Mozilla (Autopush), **these relay servers lack decryption keys and can never inspect or decrypt payload data** (such as internal IPs, error stack traces, or system names).
    *   This guarantees that sensitive enterprise infrastructure telemetry is never exposed to third-party cloud vendors.

### 6.2 Firewall Outbound Allowlist Guide

To allow the application server (the instance hosting Aspectow Console) to dispatch push notifications to engineers' smartphones and desktop browsers, only **outbound HTTPS (TCP port 443) traffic from the application server to push gateways** needs to be selectively allowed (no inbound ports ever need to be opened):

| Browser / Mobile OS | Push Relay Service Endpoint | Remarks |
| :--- | :--- | :--- |
| **Android / Google Chrome** | `fcm.googleapis.com` (Port 443) | Google FCM Web Push Endpoint |
| **iOS / Apple Safari** | `*.push.apple.com` (Port 443) | Apple APNs Web Push Gateway |
| **Mozilla Firefox** | `updates.push.services.mozilla.com` (Port 443) | Mozilla Auto-Push Endpoint |
| **Microsoft Edge (Windows)** | `*.notify.windows.com` (Port 443) | Windows WNS Push Endpoint |

*   Even when security policies prohibit general internet access, whitelisting outbound port 443 to these specific endpoints enables **real-time server alerts from internal data centers to reach on-call engineers' personal smartphones instantly and securely**.

### 6.3 Graceful Degradation & Channel Control in Air-Gapped Environments

For strictly air-gapped intranets or environments with proxy restrictions on outbound traffic or long-lived HTTP connections, administrators can combine environment properties and declarative bean definitions in `notification-rules.xml` to control notification channels hierarchically:

#### 1) Environment Properties & Channel Control (`notification-rules.xml`)
*   **`aspectow.console.notification.enabled`** (`true` / `false`): Master switch for the entire notification system. Setting this to `false` or removing the notification beans (`notificationService`, `webPushManager`, `monitoringAlertEvaluator`) prevents monitoring threads from starting and omits the header 🔔 icon and modal UI entirely with zero resource overhead.
*   **`aspectow.console.notification.sse.enabled`** (`true` / `false`, default `true` when notifications are enabled): Controls the optional foreground live notification stream and instant multi-tab unread count sync. In proxy or firewall setups that disallow long-lived HTTP streaming, set this to `false`; unread counts still sync cleanly whenever tabs gain focus or the modal opens. (When using live streaming behind proxies with idle timeouts, adjust `web.sse.heartbeatInterval` in `aspectran-config.apon`.)
*   **`aspectow.console.notification.webPush.enabled`** (`true` / `false`): Setting this to `false` or omitting `webPushManager` skips only external Web Push deliveries (FCM/APNs/Autopush) while keeping **header unread badges, foreground live updates, modal history, and monitoring alerts 100% operational** inside the intranet.
*   **`aspectow.console.notification.webPush.subject`** (default `mailto:admin@aspectran.com`): Contact URI (`mailto:` or `https://`) included in VAPID headers so push service operators (Google/Apple/Mozilla) can identify the administering operator.

#### 2) Declarative Configuration Matrix (`notification-rules.xml`)

| Operational Mode | `webPushManager` | `notificationService` | `monitoringAlertEvaluator` | `enabled` | `sse.enabled` | `webPush.enabled` | Detailed Operational Behavior |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **All Features Enabled (Default)** | O | O | O | `true` | `true` | `true` | Full operation: Web Push + Foreground live stream + In-app history + Monitoring alerts |
| **In-App Only (Air-Gapped)** | **Removed** (or Kept) | O | O | `true` | `true` | **`false`** | External push dispatches skipped; console 🔔 badge, live modal history, and metric alerts active |
| **Live Stream Disabled (Proxy-Constrained)** | O | O | O | `true` | **`false`** | `true` | Web Push + focus/modal-based synchronization without long-lived HTTP streams |
| **Exclude Metric Alerts Only** | O | O | **Removed** | `true` | `true` | `true` | Periodic CPU/memory evaluation disabled; node, build, scheduler, security, and command alerts active |
| **Complete Notification System Disabled** | **Removed** | **Removed** | **Removed** | **`false`** | `-` | **`false`** | Notification subsystem completely off; header 🔔 button hidden, zero monitoring threads allocated |

## 7. Troubleshooting & FAQ

### Q1. The Web Push toggle cannot be switched on, or the browser reports notifications are blocked.
*   **Cause**: The browser previously set notification permissions to 'Block' for this origin.
*   **Resolution**:
    1.  Click the **padlock or site settings icon** on the left side of the browser address bar.
    2.  Locate **'Notifications'** and change the setting from 'Block' to **'Allow'**.
    3.  Refresh the page (F5) and turn on the Web Push toggle in the Settings modal again.

### Q2. OS push notifications are not arriving in our corporate network or behind firewalls.
*   **Explanation**: Corporate network firewalls may block outbound traffic to external push gateways (such as Google FCM or Mozilla Autopush).
*   **Automatic Safe Mode**: Even when external push networks are unreachable, Aspectow Console's core application functionality remains unaffected. The header bell badge and the **in-app notifications within the Notifications tab operate at 100% fidelity across the internal network**.

### Q3. The 'Install' button does not appear in the header.
*   **Explanation**:
    1.  If the console is already installed and running in standalone window mode, the Install button is automatically omitted.
    2.  Under web security standards, PWA installation requires an **HTTPS connection** (or `localhost` for local development). In production, ensure the console is accessed via a domain secured by an SSL/TLS certificate.

### Q4. Can I receive notifications simultaneously across multiple PCs and mobile devices?
*   **Yes, absolutely.** Aspectow Console supports multi-endpoint subscriptions per user. When you log in and enable notifications across your office workstation, home laptop, and mobile smartphone, real-time alerts are dispatched concurrently to all registered devices.

## 8. Administrator Notification Infrastructure & Device Management (`/admin/notification/`)

Administrators holding the `SUPER_ADMIN` role can use **System Settings > Push & Notifications** (`/admin/notification/`) to inspect VAPID infrastructure status, dispatch administrative test pushes, configure global monitoring alert thresholds, and oversee all registered device subscriptions across the cluster. (`DEMO` users can view the page and try broadcast test pushes, whereas mutating actions such as key regeneration, threshold changes, subscription deletion, stale pruning, and device pings remain read-only or restricted.)

### 8.1 VAPID Infrastructure Status & Emergency Key Regeneration

*   **Public Key & Contact Subject**: Displays the cluster-wide VAPID public key with one-click clipboard copy, alongside the configured Contact Subject from `notification-rules.xml` and the Key Issued Date converted to your local timezone.
*   **Emergency Key Regeneration (`Regenerate Keys`, `SUPER_ADMIN` only)**: If the VAPID private key is suspected to be compromised or an environment reset is required, entering **`REGENERATE`** in the confirmation dialog immediately generates a new VAPID key pair across the cluster and clears invalidated device subscriptions so clients automatically re-subscribe with the new key on their next visit.

### 8.2 Administrative Test Notification Dispatch (`Send Test Notification`)

*   **Broadcast or Targeted User Delivery**: Select `All Registered Devices (Broadcast Test)` or a specific user, customize the title and message, and dispatch a test notification immediately.
*   Administrative test pushes are recorded in the target users' in-app notification history (`TEST` category) and delivered simultaneously through active foreground sessions and OS Web Push notifications.

### 8.3 Global Monitoring Alert Thresholds (`Cluster-wide Global Policy`)

*   **Cluster-Wide Threshold Configuration**: Administrators configure the global **CPU Usage Alert Threshold (`10–100%`)** and **Memory Usage Alert Threshold (`10–100%`)** applied to all nodes and monitoring subscribers.
*   When a `SUPER_ADMIN` clicks **`Save`**, the new policy takes effect immediately for subsequent 30-second monitoring evaluations across the console.

### 8.4 6 Core Capabilities of Active Device Subscriptions

1.  **"This Device" Automatic Identifier & Synchronized Unsubscribe**:
    *   Detects the active browser/device used by the currently logged-in administrator on page load and refresh.
    *   Applies a green `This Device` badge to distinguish the operator's current terminal from unattended devices.
    *   Displays a safety warning prompt when attempting to delete the current device, and automatically unsubscribes the current browser's local push registration upon deletion so UI state stays synchronized.
2.  **Friendly Device / OS / Browser & Push Service Identification**:
    *   Parses raw client information into clear hardware icons alongside readable labels (e.g., `Windows 10/11 • Edge`, `macOS • Chrome`, `Galaxy Tab • Chrome`, `iOS (iPhone) • Safari`, `iPadOS • Safari`), while keeping raw details viewable via hover tooltip.
    *   Identifies the push relay service automatically (`Google FCM`, `Apple APNs`, `Mozilla Autopush`, or `WebPush`).
3.  **Direct Device Ping (`SUPER_ADMIN` only)**:
    *   Clicking the send icon button in the Action column dispatches an immediate 1:1 test push targeted exclusively to that specific device.
    *   If the destination endpoint is expired or permissions were revoked, the stale subscription is removed automatically.
4.  **Activity Status Badges & Precise Relative Timestamps**:
    *   Categorizes device health based on recent activity:
        *   🟢 **Active**: Activity within the last 7 days (paired with relative timestamps like `Just now`, `5m ago`, `2d ago`)
        *   🟡 **Idle**: Activity between 7 and 30 days
        *   🔴 **Stale**: Inactive for over 30 days (highlighting abandoned devices)
    *   The badge is paired with a full timestamp converted to the browser's local timezone.
5.  **Bulk Pruning of Inactive Devices (`Prune Inactive (30d+)`, `SUPER_ADMIN` only)**:
    *   A one-click cleanup button above the table confirms and purges all subscriptions inactive for more than 30 days.
6.  **Global UTC Persistence & Client Local Timezone Automatic Conversion**:
    *   All timestamps on the server are managed consistently in standard UTC and converted on the screen to match the administrator's local browser timezone and locale.

## 9. Reliability Guarantees in Multi-Node Clusters

Aspectow Console incorporates dedicated mechanisms to guarantee reliable, consistent notification delivery and uninterrupted operations in distributed multi-node clusters.

### 9.1 Cluster-Coordinated Deduplication (Guaranteed Single Dispatch)
When a cluster node disconnects or rejoins, multiple surviving nodes may observe the membership change simultaneously. Cluster-wide distributed coordination (with an automatic per-node 15-second local deduplication fallback if shared coordination storage is unavailable) ensures that exactly one node dispatches the alert across the cluster, eliminating duplicate notification noise.

### 9.2 Zero-Configuration Cluster-Wide VAPID Key Sharing
The elliptic-curve key pair required for Web Push encryption is automatically generated on initial startup and shared across all nodes via the common database alongside local node backups. Administrators never need to copy key files manually between servers or inject cryptographic settings. If keys are regenerated, user browsers detect the change on their next visit and re-subscribe automatically.

### 9.3 Resilient Asynchronous Delivery & Expired Endpoint Cleanup
External push relay latency (e.g., Google FCM or Apple APNs response delays) is isolated asynchronously so it never slows down interactive console operations or database responsiveness. Any device endpoints reported as expired or unregistered during dispatch are automatically cleaned up to keep cluster push delivery fast and healthy.
