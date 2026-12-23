---
title: Aspectow Console Operational Security Architecture & Hardening Guide
subheadline: Aspectow Console
---

This document is the **Aspectow Console Operational Security Guide** intended for enterprise and small-to-medium server environments adopting and running Aspectow WAS (Web Application Server).

It identifies architectural threat vectors against Aspectow Console, provides deployment topologies for dedicated management node groups, covers IP restriction strategies in single-node integrated environments, and systematically details the operation of **built-in security mechanisms**.

## 1. Overview and the Necessity of Security Governance

Aspectow Console is an integrated web management platform designed to centrally monitor and manage individual Aspectran nodes (server instances) and clusters.

The console integrates core infrastructure control privileges that directly impact the entire system:

* Node lifecycle management (Start, Stop, Restart, Pause, Resume)
* Remote build & deployment pipeline execution (Build & Deployment — `BUILD_VIEW` / `BUILD_EXECUTE`)
* Infrastructure remote command execution (Remote Command Execution — `COMMAND_EXECUTE`)
* Encrypted asset and master key management (System Vault / Encryption Configuration)
* User account and role-based access control (User Management & RBAC Permissions)
* Scheduler and batch job management (Scheduler Management)
* Live application monitoring and framework diagnostics (AppMon Telemetry, Framework Components & Anatomy)
* Real-time Web Push / SSE notifications and device endpoint management (Web Push & Notification Infrastructure)

Because these powerful control privileges are consolidated within the console, exposing the web interface to public networks or failing to enforce strict access controls can put the entire infrastructure at risk. Therefore, operators must isolate the deployment architecture according to this guide and actively leverage built-in security mechanisms.

## 2. Key Security Threats and Defense Strategies

### 2.1 Brute Force & Credential Stuffing Attacks
If console endpoints are exposed publicly, automated attacking tools may target administrative accounts via brute-force or credential stuffing attacks.
* **Defense Strategy**: Enable automated account lockout, enforce IP allowlisting, and restrict console access strictly through corporate VPNs or private subnets.

### 2.2 Remote Command Execution (RCE) & Control Hijacking
If an administrator session is compromised or privileges are abused, arbitrary system commands may be executed on servers, granting full control to an attacker.
* **Defense Strategy**: Enforce per-user session IP binding policies (`STRICT`, `RELAXED`, `NONE`) to invalidate sessions immediately upon unauthorized client IP or context (User-Agent and country) changes, and record all executed control commands and asset access events in the real-time security audit log.

### 2.3 Secondary Damage from Encrypted Asset Leakage
Vault and System Encryption stores critical infrastructure assets, including database credentials, external API keys, and master encryption keys.
* **Defense Strategy**: Restrict encryption key access strictly to top-tier administrators (`SUPER_ADMIN`), erase password hashes on the response layer, and apply sensitive data masking across UI presentations.

## 3. Recommended Deployment Architecture & Environment Configuration Guide

### 3.1 Node Group Separation Architecture (Recommended for Enterprise Production)

In large-scale enterprise production environments, business service node groups and Aspectow Console management node groups must be strictly isolated at the network layer.

#### Business Service Node Group
* A dedicated pool of instances serving customer business transactions exclusively.
* Deployed in network tiers directly accessible to external traffic (Public Subnet / DMZ).
* The Aspectow Console Web UI module is excluded or deactivated in deployment packages to minimize the external attack surface.

#### Dedicated Management Node Group
* Deploys **one isolated, dedicated Aspectow Console node**.
* Assigned a distinct, dedicated management IP (Private IP or corporate VPN-only IP).
* Placed in an internal management tier (Internal Management VPC / Private Subnet), protected by firewall ACLs permitting access solely via corporate VPNs or Bastion Hosts.
* Centrally monitors and manages all business service nodes via internal cluster communication channels (`Redis Pub/Sub` relays in `gateway` mode or internal HTTP/WebSocket connections in `direct` mode).

### 3.2 Single-Node Integrated Environments Guide

In small-scale operations with limited server resources, environments may exist where **business services and Aspectow Console run concurrently on a single node (instance)**.

Because console endpoints may be exposed on public network interfaces in such integrated environments, **IP Allowlisting** serves as the primary critical defense line:

* **Specify Console Allowed IP Whitelist**: Enable IP filtering to permit console access exclusively from corporate static IPs or dedicated administrator subnets (e.g., `192.168.1.0/24`).
* **Firewall Port Separation**: Assign distinct ports for business services (e.g., 8080) and console management (e.g., 9090), applying inbound firewall (Security Group) IP restrictions exclusively to the management port.

### 3.3 Profile-Based Deployment Strategy via Single Project

Without the overhead of maintaining separate deployment artifacts for consoles and workers, Aspectow enables administrators to deploy dedicated console servers, headless worker nodes, or all-in-one integrated servers from a single application project using execution profile controls (`console.ui` / `console.custom-ui`):

* **Dedicated Standalone Console Server**: Deploy the build artifact to the dedicated management server and activate the `console.ui` (or `console.custom-ui` when overriding template paths) profile (e.g., `mariadb,console.ui`) to launch the web console interface.
* **Headless Worker Node**: Deploy the exact same artifact to business service nodes while omitting `console.ui` / `console.custom-ui` profiles (e.g., `mariadb`). Web UI endpoints (`web.xml`, `web-security.xml`, `asel-test-rules.xml`) are excluded from loading altogether (`404 Not Found`), running only the core engine and distributed schedulers to minimize the attack surface with a lightweight, secure footprint.

## 4. Built-in Core Security Mechanisms & Operational Guide

Aspectow Console includes essential security mechanisms built in at the codebase level to ensure safe enterprise operation.

### 4.1 User- and Role-Based IP Restriction
* **Operator-Level Granular IP Restrictions**: Tailored for administrative consoles accessed by a select group of operators, allowed IP patterns (`allowedIps`) can be specified per individual `User`.
* **CIDR, Wildcards, and Multi-IP Support**: Through `IpAddressUtils.isAllowedIp()`, supports single IPs (`192.168.1.50`, `10.0.0.100`), **CIDR subnet notation (`192.168.1.0/24`)**, subnet wildcards (`192.168.1.*`, `10.0.*.*`), and comma/space-separated multi-patterns (`null` or blank permits unrestricted access).
* **Login & Auto-Login Verification & Audit Logging**: Evaluates client IP immediately upon successful password authentication as well as during Remember-Me automatic login; rejects login if the IP is disallowed and records `LOGIN_FAILED_UNALLOWED_IP` with the attempted IP in the security audit log (`asc_audit_log`).
* **Session IP Binding Integration**: Following login approval, the session IP binding mechanism evaluates the user's configured IP binding mode (`ipBindingMode`): under `STRICT` mode, any mid-session IP change invalidates the session immediately; even under `RELAXED` mode for dynamic IP environments, any mismatch in `User-Agent` or country code invalidates the session immediately, providing dual-layer defense.
* **Integrated User Management UI**: Allowed IPs can be configured and managed easily via the user create/edit modal in **Accounts > Users**.

### 4.2 Account Lockout Mechanism
* **Automated Lockout**: If an account fails password authentication 5 consecutive times, it is automatically transitioned to **`LOCKED`** status, immediately disabling all assigned access permissions and recording a `USER_LOCKED` audit event in `asc_audit_log`.
* **Forced Setup of Initial `SUPER_ADMIN` Passwords & Open Redirect Prevention**: `SUPER_ADMIN` accounts created with a temporary plaintext initial password within the first hour are required to set a new password upon login (`setup_required` / `/auth/setup-password`). In addition, login redirects (`referrer`) are validated via `LoginActivity.isSafeLocalUrl()` to block open redirect patterns such as `//` or `:/`.
* **Operator Management**:
  * When an account is locked, an explanatory notice is displayed on the login page.
  * Administrators can unlock the account by switching its status back to `NORMAL` in the **Accounts > Users** menu, which resets `failedAttempts` to `0`.

### 4.3 Session Security Hardening & Hijacking Prevention
* **Session Fixation Protection**: Upon successful authentication, the existing session object is completely invalidated (`sessionAdapter.invalidate()`) and a fresh session ID is issued and bound to eliminate session fixation vectors.
* **Session IP Binding (Hijacking Protection)**: Captures the client IP address, `User-Agent`, and country code (when `IPCountryResolver` is active) at initial login in the session (`UserInfo`), and validates every subsequent request in `AccessControlAspect` according to the user's **Session IP Binding mode (`ipBindingMode`)**. Administrators can configure one of three modes per account in the user create/edit modal under **Accounts > Users**:
  * **`STRICT` (Default, Exact IP Match)**: Invalidates the session immediately and blocks access if the current request IP differs from the login IP. Recommended for static IP or air-gapped environments and `SUPER_ADMIN` accounts.
  * **`RELAXED` (User-Agent & Country Match)**: Designed for environments where legitimate users experience IP changes (e.g., corporate dynamic IPs, Wi-Fi/wired switching, VPN reconnects, or mobile networks). Allows IP changes as long as both the browser `User-Agent` and the country code (via `IPCountryResolver`) match the login context; if either `User-Agent` or country differs, the session is treated as compromised and invalidated immediately. (Note: if no `IPCountryResolver` bean is configured, country comparison is skipped and only `User-Agent` is checked; configuring `MaxMindIPCountryResolver` or another resolver is therefore recommended in production.)
  * **`NONE` (Disabled)**: Skips IP binding validation. (Should be used sparingly for exceptional multi-region or proxy environments.)
* **30-Minute Inactivity Timeout**: Sessions expire automatically after 30 minutes of inactivity, and explicit logouts destroy server-side sessions completely.

### 4.4 Security Audit Logging Operation
* **Multi-RDB Schema Support**: Out-of-the-box DDL scripts for `asc_audit_log` are provided for H2, MySQL (MariaDB), Oracle, and PostgreSQL databases.
* **Real-Time Traceability**: High-risk operations—such as creating, modifying, or deleting user accounts, updating role permissions, Remember-Me token anomalies (`REMEMBER_ME_*`), issuing, updating, or revoking Vault secrets, or viewing encryption passwords (`ENCRYPTION_PASSWORD_VIEW`)—are logged to the database in real time with **operator ID, action type, target resource, details, and client IP**.
* **Audit Log Monitoring**: Operators can search and review audit records by username, keyword, or date range (`Today`, `7D`, `30D`) in **Accounts > Audit Log** to monitor real-time security compliance (non-`SUPER_ADMIN` users see only their own records).

### 4.5 Declarative Web Security Headers & Profile Control
* **Modularized Security Header Configuration (`web-security.xml`)**: Web security header configurations are managed in an independent configuration file (`web-security.xml`) separate from general web definitions (`web.xml`).
* **Declarative Automatic Security Header Injection**: Via the `htmlWebSecuritySettings` Aspect joinpoint (`headers: [ "Accept=text/html" ]`) defined in `web-security.xml`, five core web security headers are automatically applied to all outgoing HTML view responses, paired with `Content-Type: text/html; charset=utf-8` configured by `thymeleafViewDispatcher` and `webTransletSettings` in `web.xml`:
  * `Content-Security-Policy`: Mitigates XSS attacks and specifies trusted domains for external CDNs, fonts, and WebSocket endpoints.
  * `X-Frame-Options: SAMEORIGIN`: Prevents Clickjacking attacks.
  * `X-Content-Type-Options: nosniff`: Combined with `Content-Type: text/html; charset=utf-8`, blocks execution of MIME-sniffing script variations and prevents HTML from being rendered as plain text.
  * `X-XSS-Protection: 1; mode=block`: Activates built-in XSS filters in legacy browsers.
  * `Referrer-Policy: strict-origin-when-cross-origin`: Restricts sensitive URL path leakage.
* **Profile-Based Security Header Disabling (`no-web-security`)**:
  * For environments where reverse proxies (Nginx, Cloudflare) inject global security headers or where the console must be embedded within an enterprise portal `<iframe>`, profile control is provided (`root.xml` condition: `([console.ui, console.custom-ui], !console.no-web-security)`).
  * Activating the `console.no-web-security` profile (or `appmon.no-web-security` for Appmon) skips loading `web-security.xml` cleanly to avoid header duplication or policy collisions.
* **XSS Sanitizer Utility**: Defends against malicious script execution in user-submitted tags and text via the `escapeHtml` and `cleanInput` methods in `ConsoleWebUtils`.

### 4.6 Sensitive Data Masking & Master Key Protection
* **Password Hash Erasure**: When retrieving user lists (`UserManagementActivity`), the `password` hash field in `User` transfer objects is nulled out on the server response layer to eliminate DOM and JSON exposure.
* **Data & APON Masking Utilities**: Masking helpers in `ConsoleWebUtils` for email addresses (`maskEmail`), IP addresses (`maskIpAddress`), and secret keys (`maskSecret`), together with **`maskSensitiveApon()`**, automatically mask `password`, `secret`, `passphrase`, `privatekey`, and `secretkey` properties in outputs such as the Framework Anatomy viewer.
* **Dual Protection for System Encryption Password**: The `/vault/encryption-password` endpoint is restricted exclusively to the **`SUPER_ADMIN` role** by both `AccessControlAspect` and `VaultActivity`, and each view automatically records an `ENCRYPTION_PASSWORD_VIEW` audit event in `asc_audit_log`.

### 4.7 Persistent Token-Based Remember-Me Security Architecture
While Aspectow Console supports persistent Remember-Me authentication allowing administrators to stay logged in past session timeouts, it incorporates an **enterprise-grade multi-layered security defense line** given the sensitive nature of server process control and remote command execution:

* **Environment-Based Opt-In Control (Default: Fully Disabled)**:
  * In standard production environments, Remember-Me is disabled (`false`) by default for security hygiene.
  * It is enabled declaratively only when explicitly defined in `console-rules.xml` via `<property name="aspectow.console.auth.rememberMe.enabled" valueType="boolean">true</property>`.
  * When disabled, the "Stay signed in" checkbox is not rendered on the login screen, completely blocking server-side token generation.
* **Series & Token Rotation Mechanism**:
  * Overcoming the limitations of simple hashed cookies, Aspectow utilizes a two-key (`series`, `token`) persistence model backed by the `asc_persistent_login` database table.
  * `series`: A unique UUID (Primary Key) identifying a specific browser/device instance.
  * `token`: A single-use cryptographically random token regenerated upon each successful automated login.
  * Each time an administrator accesses the console via automated login without an active session, **the server immediately issues a fresh `token`, updates the database record, and rotates the browser cookie**.
* **Token Theft Detection & Global Invalidation**:
  * If an attacker steals a user's Remember-Me cookie, the legitimate user accessing the system will trigger a token rotation, rendering the stolen token invalid.
  * When the attacker subsequently attempts access with the stolen, outdated token, the server identifies matching `series` but mismatched `token` values, immediately flagging **token theft anomaly**.
  * Upon detecting theft, **all persistent login tokens for that user are purged from the database**, and a `REMEMBER_ME_THEFT_DETECTED` event is recorded in `asc_audit_log` to contain the breach.
* **Multi-Environment Context Binding (IP & User-Agent Verification)**:
  * Both client IP and browser `User-Agent` captured at token issuance are persisted in the database.
  * When an automated login is attempted, if the client `User-Agent` deviates from the issued context, automated login is immediately rejected, an audit log (`REMEMBER_ME_DEVICE_MISMATCH`) is emitted, and the cookie is destroyed.
  * IP verification follows the user's `ipBindingMode` policy: under `STRICT` mode (default), any IP mismatch is blocked immediately (`REMEMBER_ME_IP_MISMATCH`); under `RELAXED` mode, automated login is blocked (`REMEMBER_ME_IP_MISMATCH`) only when the resolved country code differs via `IPCountryResolver`, allowing seamless transitions across dynamic IPs within the same country; under `NONE` mode, IP matching is skipped (token rotation and theft detection remain active across all modes).
* **PBE-Encrypted Cookie & HTTP Transport Security**:
  * The cookie payload (`series:token`) is never transmitted or stored in plaintext; it is strongly encrypted using Aspectran's password-based encryption utility (`PBEncryptionUtils.encrypt`).
  * Cookies enforce `HttpOnly: true`, `SameSite: Lax`, and `Path: /` attributes to prevent XSS script access and mitigate cross-site request forgery (CSRF).
* **Complete Revocation on Explicit Logout**:
  * When an administrator clicks [Logout], the server invalidates the active HTTP session, permanently deletes the corresponding `series` record from the database, and expires the browser cookie immediately (`Max-Age=0`).

### 4.8 Web Push & Real-Time Notification System Security Architecture

Because the notification engine communicates critical infrastructure events (node disconnects, resource exhaustion, build failures, and security incidents), it incorporates end-to-end payload encryption and strict privilege isolation:

* **VAPID-based ECE End-to-End Encryption (RFC 8291, RFC 8292)**:
  * When dispatching push messages to browser vendor gateways (Google FCM, Apple APNs, Mozilla Autopush), the server derives an **AES-GCM 128-bit symmetric key** via ECDH using the client's public key (`p256dh`) and authentication secret (`auth`), completely encrypting the payload (`Content-Encoding: aes128gcm`).
  * Outbound dispatches are signed with a VAPID JWT token proving server identity and preventing message tampering.
  * Crucially, **intermediate push relay servers (third-party cloud vendors) lack the decryption secret and can never inspect, decrypt, or log notification payloads** (such as internal IPs, node IDs, or error logs).
* **Two-Tier RBAC Notification Filtering (Security Gate)**:
  * Notification messages may contain sensitive infrastructure information, such as the output of remotely executed shell commands, account lockout audit details, source branches, and compilation errors.
  * To prevent operational information leakage to unprivileged viewers (`VIEWER`), the notification pipeline enforces a **Tier 1 Security Gate (Required Permission Verification)** during dispatch:
    * `COMMAND` events ➔ Requires `COMMAND_EXECUTE`
    * `BUILD` events ➔ Requires `BUILD_VIEW`
    * `SECURITY` events ➔ Requires `USER_MANAGE`
    * `MONITORING` / `NODE` / `SYSTEM` events ➔ Requires `MONITOR_VIEW`
    * `SCHEDULER` events ➔ Requires `NODE_MANAGE`
  * Only users passing Tier 1 verification are evaluated against Tier 2 personal category preferences (`isCategoryAllowed`) for database storage, foreground SSE streaming (isolated per `userId` emitter), and Web Push dispatch.
* **Declarative 2-Tier Air-Gapped Deactivation Model (Graceful Degradation)**:
  * In strictly air-gapped environments where outbound internet traffic is blocked, attempting external push dispatches causes network timeouts and connection pool exhaustion.
  * Via `notification-rules.xml`:
    * **Tier 1 (Selective Web Push Deactivation)**: Setting `aspectow.console.notification.webPush.enabled: false` safely bypasses external push delivery while keeping internal in-app alerts (header bell badges, real-time SSE streams via `aspectow.console.notification.sse.enabled`, unread counter, and modal history) fully operational within the intranet.
    * **Tier 2 (Complete Notification Deactivation)**: Setting `aspectow.console.notification.enabled: false` disables all background threads, SSE streams, evaluators, and UI header bell rendering, yielding zero resource overhead.
* **Device Subscription Endpoint & Admin API Governance**:
  * Device push endpoints (`asc_push_subscription`) are created only upon explicit user opt-in and cascade-deleted if the user account is removed.
  * The administrative notification endpoint group (`/admin/notification/*`, including VAPID key regeneration, subscription deletion, stale device pruning, and global threshold updates) is strictly restricted to `SUPER_ADMIN` accounts.
  * Expired or uninstalled client endpoints returning `404 Not Found` or `410 Gone` from vendor gateways are pruned from the database automatically upon delivery failure.

### 4.9 WebSocket Real-Time Channel PBE Token Authorization (`ConsoleTokenIssuer`)
Real-time WebSocket channels—supporting AppMon telemetry, cluster node monitoring, remote commands, distributed scheduling, and build terminal streams—employ a dedicated short-lived token authorization layer rather than reusing or exposing HTTP session cookies directly:

* **Time-Limited PBE Token Issuance (`TimeLimitedPBTokenIssuer`)**: `ConsoleTokenIssuer` issues PBE-encrypted tokens valid for **30 minutes (`1,800` seconds)** by default, sealing authenticated `username` and `maxAgeInSeconds` inside the encrypted payload.
* **Handshake Verification & Actor Attribution**: Each WebSocket bridge (`WebsocketBuildDeployBridge`, `WebsocketCommandBridge`, `WebsocketSchedulerBridge`, `WebsocketNodeBridge`) validates token expiration and tampering via `validateToken()` during handshake to block unauthorized connections, while command and build bridges track execution actors using the restored `username`.

## 5. Customer Operational Security Checklist

When deploying Aspectow Console in production environments, customer security administrators must verify the following items:

1. **Apply IP Whitelisting in Single-Node Deployments**: For small-scale integrated environments, verify that the console access IP Whitelist and inbound firewall rules are properly applied.
2. **Network Isolation Inspection**: For enterprise environments, ensure that the Console web binding port is not exposed to public interfaces (`0.0.0.0`) and is bound exclusively to internal VPN or Private IPs.
3. **SUPER_ADMIN Account Hygiene & Session IP Binding Policy**: Restrict access permissions for master keys and encryption configurations to `SUPER_ADMIN` only, immediately change initial plaintext passwords on newly provisioned `SUPER_ADMIN` accounts, and rotate administrator passwords periodically. Ensure that accounts in static IP or air-gapped environments (including `SUPER_ADMIN`) retain `STRICT` session IP binding, and that `RELAXED` mode is granted strictly to accounts requiring dynamic IP mobility (with `MaxMindIPCountryResolver` or another `IPCountryResolver` enabled).
4. **Regular Audit Log Database Backups**: Periodically back up data in the `asc_audit_log` table and block unauthorized modifications to audit logs.
5. **External CDN & Domain Policy Verification**: When new static libraries are required, place them in the local static resource directory (`/assets/`), or inspect allowed domains in `web-security.xml`'s `Content-Security-Policy` when using external CDNs.
6. **Reverse Proxy Integration, TLS Termination & Header Deduplication**: In production environments, terminate HTTPS (TLS) encryption at upstream reverse proxies (e.g., Nginx, Cloudflare, HAProxy) or server listeners; when an upstream reverse proxy globally manages security headers, activate the `console.no-web-security` profile or configure `proxy_hide_header` in the proxy to prevent duplicate response headers.
7. **Remember-Me Operational Policy Verification**: In production environments with sensitive server control privileges, verify that `aspectow.console.auth.rememberMe.enabled` is `false` (or unconfigured) to prevent the issuance of unnecessary long-lived authentication tokens.
8. **Web Push Outbound & Air-Gapped Policy Verification**: In air-gapped environments without internet access, set `aspectow.console.notification.webPush.enabled: false` to eliminate redundant connection timeouts. If mobile push alerts are required, verify that outbound HTTPS (port 443) allowlists are configured on corporate firewalls for push gateway endpoints (Google `fcm.googleapis.com`, Apple `*.push.apple.com`, Mozilla `updates.push.services.mozilla.com`, MS `*.notify.windows.com`).
9. **Notification RBAC Governance Review**: Periodically review role permission mappings (`COMMAND_EXECUTE`, `BUILD_VIEW`, `USER_MANAGE`) to ensure that critical operational alerts reach only authorized personnel.
10. **Demo Profile & Demo Account Deactivation**: Ensure that the `demo` execution profile is disabled in production environments, and remove or disable any public demonstration `DEMO` roles and demo accounts to prevent unintended exposure.
