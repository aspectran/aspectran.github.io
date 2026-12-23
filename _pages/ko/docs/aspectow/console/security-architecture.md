---
title: Aspectow Console 운영 보안 아키텍처 및 보안 강화 가이드
subheadline: Aspectow Console
---

본 문서는 엔터프라이즈 환경 및 소규모 서버 환경에서 Aspectow WAS(Web Application Server)를 도입하여 운용하는 고객사를 위한 **Aspectow Console 운영 보안 가이드**입니다.

Aspectow Console의 아키텍처적 위협 요소를 파악하고, 전용 관리 노드 그룹 배포 아키텍처, 단일 노드 통합 환경에서의 IP 통제 방안, 그리고 **내장 보안 메커니즘의 운용 방법**을 체계적으로 안내합니다.

## 1. 개요 및 보안 관리의 필요성

Aspectow Console은 각각의 Aspectran 노드(서버 인스턴스) 및 클러스터를 중앙에서 모니터링하고 제어하는 통합 웹 관리 콘솔입니다.

콘솔 내부에는 다음과 같이 시스템 전체에 영향을 미치는 인프라 핵심 제어 권한이 통합되어 있습니다:

* 노드 생명주기 관리 (Start, Stop, Restart, Pause, Resume)
* 원격 빌드 및 배포 파이프라인 실행 (Build & Deployment — `BUILD_VIEW` / `BUILD_EXECUTE`)
* 인프라 원격 명령어 실행 (Remote Command Execution — `COMMAND_EXECUTE`)
* 암호화 자산 및 마스터 키 관리 (System Vault / Encryption Configuration)
* 사용자 계정 및 역할 기반 권한 통제 (User Management & RBAC Permissions)
* 스케줄러 및 배치 작업 제어 (Scheduler Management)
* 실시간 애플리케이션 모니터링 및 프레임워크 진단 (AppMon Telemetry, Framework Components & Anatomy)
* 실시간 Web Push / SSE 알림 및 기기 구독 엔드포인트 관리 (Web Push & Notification Infrastructure)

이처럼 강력한 제어 권한이 통합되어 있으므로, 콘솔 웹 인터페이스가 공개 인터넷 망에 무분별하게 노출되거나 권한 관리가 미흡할 경우 전체 인프라가 위험에 노출될 수 있습니다. 따라서 고객사는 본 가이드에 따라 배포 아키텍처를 격리하고 내장 보안 메커니즘을 적극 활용해야 합니다.

## 2. 주요 보안 위협 및 방어 전략

### 2.1 무차별 대입 공격 (Brute Force / Credential Stuffing)
콘솔 접속 엔드포인트가 노출될 경우 자동화된 공격 도구에 의해 관리자 계정이 무차별 대입 공격의 표적이 될 수 있습니다.
* **방어 전략**: 계정 임시 잠금(Account Lockout) 메커니즘을 활성화하고, IP 허용 목록(IP Whitelist) 필터링 또는 VPN/Private IP 망에서만 콘솔에 접근하도록 접근 제어를 적용합니다.

### 2.2 원격 명령어 실행(RCE) 및 제어 권한 탈취
관리자 세션이 하이재킹되거나 권한이 남용될 경우, 서버에 임의의 명령어가 실행되어 시스템 전체의 통제권이 공격자에게 넘어갈 수 있습니다.
* **방어 전략**: 사용자별 세션 IP 바인딩 정책(`STRICT`, `RELAXED`, `NONE`)을 통해 접속 IP 또는 클라이언트 컨텍스트(User-Agent 및 국가) 변경 시 세션을 즉시 파기하고, 모든 제어 명령어 및 자산 접근 이력을 보안 감사 로그(Audit Log)에 실시간 기록합니다.

### 2.3 암호화 자산 유출로 인한 2차 피해
Vault 및 System Encryption 영역에는 DB 접속 자격증명, 외부 API 키, 암호화 키 등 핵심 자산이 저장되어 있습니다.
* **방어 전략**: 암호화 키 접근 권한을 최상위 관리자(`SUPER_ADMIN`)로 엄격히 제한하고, 화면 표출 시 비밀번호 해시 소거 및 민감 데이터 마스킹 조치를 적용합니다.

## 3. 권장 배포 아키텍처 및 환경별 구성 가이드

### 3.1 노드 그룹 분리 아키텍처 (Enterprise Production 환경 권장)

대규모 엔터프라이즈 운영 환경에서는 비즈니스 서비스를 제공하는 노드 그룹과 Aspectow Console 관리 노드 그룹을 네트워크상에서 엄격히 분리해야 합니다.

#### 비즈니스 서비스 노드 그룹 (Business Service Node Group)
* 순수 고객 서비스 트랜잭션만 전담하는 인스턴스들의 집합입니다.
* 외부 사용자가 직접 접근하는 네트워크 망(Public Subnet / DMZ)에 위치합니다.
* Aspectow Console Web UI 모듈은 배포 패키지에서 제거하거나 비활성화하여 외부 공격 표면(Attack Surface)을 최소화합니다.

#### 전용 관리 노드 그룹 (Management Console Node Group)
* **1개의 독립된 전용 Aspectow Console 노드**를 독립 배치합니다.
* 별도의 독립된 관리용 IP(Private IP 또는 사내 VPN 전용 IP)를 부여합니다.
* 내부 관리 망(Internal Management VPC / Private Subnet)에 배치하고, 사내 VPN 또는 Bastion Host를 통해서만 접근 가능하도록 방화벽 ACL을 적용합니다.
* 이 전용 콘솔 노드가 클러스터 내부 통신(`Redis Pub/Sub` 릴레이 기반 `gateway` 모드 또는 내부 HTTP/WebSocket 기반 `direct` 모드)을 통해 각 비즈니스 서비스 노드들을 통합 모니터링하고 제어하도록 구성합니다.

### 3.2 단일 노드 소규모 통합 구동 환경 가이드 (Single-Node Integrated Environments)

서버 자원이 한정적인 소규모 업체나 간단한 비즈니스 서비스 제공을 목적으로 **단일 노드(인스턴스)에 비즈니스 서비스와 Aspectow Console을 함께 구동하는 환경**도 존재합니다.

이러한 통합 구동 환경에서는 콘솔 접속 경로가 외부망에 노출될 수 있으므로 아래의 **접속 허용 IP 통제(IP Whitelisting)**가 핵심적인 필수 보안 방어선이 됩니다:

* **Console 접속 허용 IP 목록(IP Whitelist) 지정**: 사내 고정 IP, 관리자 전용 IP 대역(예: `192.168.1.0/24`)만 Console에 접속할 수 있도록 IP 필터링을 활성화합니다.
* **방화벽 Port 분리 통제**: 비즈니스 서비스 포트(예: 8080)와 Console 관리 포트(예: 9090)를 다르게 지정하고, 관리 포트에 대해서만 인바운드 방화벽(Security Group) IP 제한 규칙을 적용합니다.

### 3.3 단일 프로젝트 기반 프로필 제어 배포 전략 (Profile-based Deployment Strategy)

Aspectow는 별도의 콘솔 전용 배포 패키지를 유지 관리할 필요 없이, 단일 애플리케이션 프로젝트를 기반으로 실행 프로필(`console.ui` / `console.custom-ui`)을 제어하여 독립 전용 콘솔 서버, Headless 워커 노드, 올인원 통합 서버를 자유롭게 구축할 수 있습니다.

* **독립 전용 콘솔 서버 구축**: 배포 아티팩트를 전용 관리 서버에 배치하고 `console.ui`(또는 커스텀 템플릿 경로 사용 시 `console.custom-ui`) 프로필(예: `mariadb,console.ui`)을 활성화하여 웹 콘솔 서비스를 구동합니다.
* **Headless 워커 노드 구축**: 동일한 아티팩트를 비즈니스 서비스 노드에 배치하되 `console.ui` / `console.custom-ui` 프로필을 제외(예: `mariadb`)하여 구동합니다. 웹 UI 엔드포인트(`web.xml`, `web-security.xml`, `asel-test-rules.xml`)는 로딩 자체에서 원천 제외(`404 Not Found`)되며 순수 노드 및 스케줄러 엔진만 동작하여 공격 표면을 최소화하고 가볍고 안전한 구동 환경을 보장합니다.

## 4. Console 내장 핵심 보안 메커니즘 및 활용 가이드

Aspectow Console에는 고객사의 안전한 운용을 위해 핵심 보안 메커니즘이 코드베이스 수준에서 기본 탑재되어 있습니다.

### 4.1 사용자/역할별 접속 허용 IP 제어 (User/Role-based IP Restriction)
* **운영자 단위 정교한 IP 제약**: 소수의 전용 시스템 관리자 및 운영진으로 구성되는 웹 콘솔 특성에 맞추어, 개별 사용자(`User`) 단위로 접속 허용 IP 패턴(`allowedIps`)을 지정할 수 있습니다.
* **CIDR, 와일드카드 및 다중 IP 지원**: `IpAddressUtils.isAllowedIp()`를 통해 단일 IP(`192.168.1.50`, `10.0.0.100`), **CIDR 서브넷 표기(`192.168.1.0/24`)**, IP 대역 와일드카드(`192.168.1.*`, `10.0.*.*`), 쉼표/공백 구분 다중 패턴을 모두 지원합니다. (`null` 또는 미입력 시 IP 제약 없이 접속 허용)
* **로그인 및 자동 로그인 시점 차단 & 감사 로그 기록**: 비밀번호 인증 성공 직후뿐만 아니라 Remember-Me 자동 로그인 시점에도 접속자 IP를 검증하여 허용된 IP 패턴이 아니면 즉시 로그인을 거부하고, 감사 로그(`asc_audit_log`)에 `LOGIN_FAILED_UNALLOWED_IP` 사유 및 시도 IP를 실시간으로 기록합니다.
* **세션 IP 바인딩 연동**: 로그인 통과 후에는 각 사용자에게 설정된 세션 IP 바인딩 모드(`ipBindingMode`)에 따라 `STRICT` 모드에서는 접속 중 IP 변경 시 즉시 세션을 무효화하며, 유동 IP 환경 등을 위해 `RELAXED` 모드가 설정된 경우에도 `User-Agent`와 국가 코드가 일치하지 않으면 세션을 즉시 무효화하여 2중 보안을 유지합니다.
* **사용자 관리 UI 탑재**: 웹 콘솔 **Accounts > Users** 메뉴의 사용자 생성/수정 모달에서 각 운영자 계정별 접속 허용 IP를 손쉽게 등록 및 관리할 수 있습니다.

### 4.2 계정 무차별 대입 방지 및 계정 잠금 (Account Lockout)
* **자동 잠금 메커니즘**: 동일 계정으로 비밀번호 5회 연속 오류 발생 시 해당 계정은 자동으로 **`LOCKED`** 상태로 전환되어 배정된 모든 접근 권한이 차단되며, `asc_audit_log`에 `USER_LOCKED` 감사 로그가 기록됩니다.
* **초기 `SUPER_ADMIN` 비밀번호 설정 강제 및 Open Redirect 차단**: 생성 후 1시간 이내의 평문 초기 비밀번호 상태인 `SUPER_ADMIN` 계정은 로그인 시 비밀번호 변경(`/auth/setup-password`)을 강제(`setup_required`)합니다. 또한 로그인 후 `referrer` 리다이렉트 시 `LoginActivity.isSafeLocalUrl()`을 통해 `//`, `:/` 등 외부 URL 이동(Open Redirect)을 원천 차단합니다.
* **운영자 관리 방안**:
  * 계정이 잠긴 경우 로그인 화면에 잠금 안내 메시지가 표시됩니다.
  * 운영자는 웹 콘솔 **Accounts > Users** 메뉴에서 해당 계정의 상태를 `NORMAL`로 변경하면 실패 횟수(`failedAttempts`)가 `0`으로 초기화되며 잠금이 해제됩니다.

### 4.3 세션 보안 및 세션 하이재킹 차단 (Session Security Hardening)
* **세션 고정 공격 차단 (Session Fixation Protection)**: 로그인 성공 시 기존 세션 객체를 완전 파기(`sessionAdapter.invalidate()`)하고 새로운 세션 ID를 발급·바인딩하여 세션 고정 공격을 방지합니다.
* **세션 IP 바인딩 (Session Hijacking Protection)**: 최초 로그인 시점의 클라이언트 IP, `User-Agent`, 국가 코드(`IPCountryResolver` 활성 시)를 세션(`UserInfo`)에 함께 바인딩하고, 이후 요청마다 `AccessControlAspect`에서 사용자별 **Session IP Binding 모드(`ipBindingMode`)**에 따라 세션 유효성을 검증합니다. 웹 콘솔 **Accounts > Users** 메뉴의 사용자 생성/수정 모달에서 계정별로 다음 3가지 모드를 지정할 수 있습니다:
  * **`STRICT` (기본값, IP 완전 일치)**: 로그인 시점의 IP와 현재 요청 IP가 다르면 즉시 세션을 무효화하고 차단합니다. 고정 IP 및 폐쇄망 환경이나 `SUPER_ADMIN` 계정에 권장됩니다.
  * **`RELAXED` (User-Agent 및 국가 코드 일치)**: 기업 내 유동 IP(Wi-Fi/유선 전환, VPN 재접속)나 모바일 이동 환경처럼 정상 사용자의 IP가 변경될 수 있는 경우를 위해, IP가 달라지더라도 브라우저 `User-Agent`와 국가 코드(`IPCountryResolver` 기준)가 로그인 시점과 모두 일치하면 세션을 유지합니다. 반면 `User-Agent` 또는 국가가 달라지면 탈취 시도로 간주하여 즉시 세션을 무효화합니다. (단, `IPCountryResolver` 빈이 비활성화된 환경에서는 국가 코드 비교가 생략되어 `User-Agent`만 검증되므로 운영 환경에서는 `MaxMindIPCountryResolver` 등 국가 코드 해석기를 함께 구성할 것을 권장합니다.)
  * **`NONE` (비활성화)**: IP 바인딩 검증을 수행하지 않습니다. (특수 프록시/멀티 리전 환경 등 예외적인 경우에만 제한적으로 사용)
* **30분 무활동 타임아웃**: 30분간 무활동 시 세션이 자동 만료되며, 로그아웃 시 서버 측 세션을 즉시 완전 파기합니다.

### 4.4 보안 감사 로그 (Security Audit Logging) 운용
* **다중 RDB 지원 스키마**: H2, MySQL(MariaDB), Oracle, PostgreSQL 데이터베이스 전용 `asc_audit_log` 테이블 DDL을 기본 제공합니다.
* **실시간 추적 기록**: 사용자 계정 생성/수정/삭제, 역할 권한 변경, Remember-Me 토큰 이상(`REMEMBER_ME_*`), Vault 자산 등록/수정/폐기, System Encryption 비밀번호 조회(`ENCRYPTION_PASSWORD_VIEW`) 등 고위험 작업 실행 시 **실행자 ID, 작업 유형, 대상 자원, 상세 내역, 접속 IP**를 실시간으로 DB에 기록합니다.
* **감사 로그 모니터링**: 운영자는 콘솔 **Accounts > Audit Log** 메뉴를 통해 사용자별/키워드별/기간별(`Today`, `7D`, `30D`) 감사 로그를 조회하고 실시간으로 보안 이행을 모니터링할 수 있습니다. (`SUPER_ADMIN` 이외 계정은 본인 로그만 조회할 수 있습니다.)

### 4.5 선언적 보안 HTTP 응답 헤더 및 프로필 기반 통제 (Web Security Headers & XSS)
* **독립된 보안 헤더 설정 분리 (`web-security.xml`)**: 웹 보안 헤더 설정은 일반 웹 설정(`web.xml`)과 분리된 전용 설정 파일(`web-security.xml`)로 모듈화되어 관리됩니다.
* **선언적 보안 헤더 자동 적용**: `web-security.xml`의 `htmlWebSecuritySettings` Aspect 조인포인트(`headers: [ "Accept=text/html" ]`)를 통해 브라우저로 전송되는 모든 HTML 뷰 응답에 **5대 핵심 웹 보안 헤더**가 자동 적용되며, `web.xml`의 `thymeleafViewDispatcher` 및 `webTransletSettings`를 통해 `Content-Type: text/html; charset=utf-8`이 강제 적용됩니다:
  * `Content-Security-Policy`: XSS 공격 차단 및 허용된 외부 CDN/폰트/WebSocket 도메인 지정
  * `X-Frame-Options: SAMEORIGIN`: 클릭재킹(Clickjacking) 공격 방지
  * `X-Content-Type-Options: nosniff`: `Content-Type: text/html; charset=utf-8`과 결합하여 MIME-sniffing 변조 스크립트 실행 및 소스코드 Plain Text 노출 차단
  * `X-XSS-Protection: 1; mode=block`: 구형 브라우저 내장 XSS 필터 활성화
  * `Referrer-Policy: strict-origin-when-cross-origin`: 민감 URL 경로 유출 방지
* **프로필 기반 보안 헤더 비활성화 지원 (`no-web-security`)**:
  * Nginx/Cloudflare 등 상위 리버스 프록시에서 보안 헤더를 전역으로 일괄 주입하거나, 사내 통합 포털의 `<iframe>` 내에 콘솔을 임베딩해야 하는 특수 환경을 위해 프로필 제어 기능이 제공됩니다 (`root.xml` 조건: `([console.ui, console.custom-ui], !console.no-web-security)`).
  * 실행 프로필에 `console.no-web-security` (Appmon의 경우 `appmon.no-web-security`)를 지정하면 `web-security.xml` 로드가 제외되어 헤더 중복 및 정책 충돌을 방지할 수 있습니다.
* **XSS Sanitizer 유틸리티**: `ConsoleWebUtils`의 `escapeHtml` 및 `cleanInput` 메서드를 통해 사용자 입력 태그 및 텍스트 데이터의 스크립트 실행을 방어합니다.

### 4.6 민감 데이터 응답 마스킹 및 마스터 키 보호 (Sensitive Data Masking)
* **비밀번호 해시 소거**: 사용자 목록 조회(`UserManagementActivity`) 시 `User` 객체의 `password` 해시 필드를 서버 응답 단계에서 소거(`null` 처리)하여 DOM 및 JSON 데이터 노출을 원천 차단합니다.
* **데이터 및 APON 설정 마스킹 유틸리티**: `ConsoleWebUtils` 내 이메일(`maskEmail`), IP 주소(`maskIpAddress`), 시크릿 키(`maskSecret`) 마스킹과 함께, **`maskSensitiveApon()`** 헬퍼가 Framework Anatomy 뷰어 등의 출력에서 `password`, `secret`, `passphrase`, `privatekey`, `secretkey` 항목을 정규식 기반으로 자동 마스킹합니다.
* **시스템 암호화 마스터 비밀번호 이중 보호**: `/vault/encryption-password` 엔드포인트는 `AccessControlAspect`와 `VaultActivity` 양쪽에서 **`SUPER_ADMIN` 역할만 허용**하며, 열람 시 `asc_audit_log`에 `ENCRYPTION_PASSWORD_VIEW` 감사 이벤트를 즉시 기록합니다.

### 4.7 영속적 토큰 기반 Remember-Me 보안 아키텍처 (Persistent Token Rotation & Theft Detection)
Aspectow Console은 세션 만료 후에도 로그인을 유지할 수 있는 Remember-Me 기능을 제공하지만, 일반 B2C 서비스와 달리 서버 프로세스 제어 및 원격 명령 실행 등 고권한을 다루므로 **엔터프라이즈급 다층 보안 방어선**을 기본 내장하고 있습니다.

* **환경 기반 Opt-In 제어 (기본값: 완전 비활성화)**:
  * 일반 운영(Production) 환경에서는 보안을 위해 기능이 기본적으로 비활성화(`false`)됩니다.
  * `console-rules.xml`에 `<property name="aspectow.console.auth.rememberMe.enabled" valueType="boolean">true</property>`를 명시한 경우에만 선언적으로 활성화됩니다.
  * 비활성화 시 로그인 화면에 "Stay signed in" 체크박스 자체가 노출되지 않으며 서버 측 토큰 발급이 원천 차단됩니다.
* **Series & Token 순환 메커니즘 (Token Rotation)**:
  * 단순 해시 쿠키의 한계를 극복하기 위해 `asc_persistent_login` 테이블 기반의 이중 키(`series`, `token`) 모델을 사용합니다.
  * `series`: 특정 브라우저/기기 인스턴스를 식별하는 고유 UUID(PK)입니다.
  * `token`: 매 자동 로그인 성공 시마다 새롭게 갱신되는 일회용(Single-Use) 암호화 난수입니다.
  * 사용자가 세션 없이 자동 로그인할 때마다 **서버는 즉시 새로운 `token`을 발급하여 DB를 업데이트하고 브라우저 쿠키를 새로 교체(Rotation)**합니다.
* **토큰 탈취 감지 및 전역 세션 강제 무효화 (Theft Detection & Global Invalidation)**:
  * 공격자가 사용자의 Remember-Me 쿠키를 훔치더라도, 정상 사용자가 접속하는 순간 새 토큰으로 순환되어 이전 토큰은 무효화됩니다.
  * 이후 탈취자가 훔친 이전 토큰으로 접속을 시도하면 `series`는 존재하지만 DB의 `token`과 일치하지 않는 **토큰 탈취 이상 징후**가 즉시 감지됩니다.
  * 탈취 감지 시 해당 사용자의 **모든 Persistent Login 토큰을 DB에서 일괄 강제 삭제**하고 보안 감사 로그(`asc_audit_log`)에 `REMEMBER_ME_THEFT_DETECTED` 이벤트를 기록하여 추가 피해를 원천 봉쇄합니다.
* **다중 환경 컨텍스트 바인딩 (IP & User-Agent Verification)**:
  * 토큰 발급 시점의 접속 IP와 브라우저 `User-Agent`를 DB에 함께 기록합니다.
  * 자동 로그인 시도 시 현재 클라이언트의 `User-Agent`가 발급 시점과 다를 경우 즉시 차단하고 감사 로그(`REMEMBER_ME_DEVICE_MISMATCH`)를 남긴 후 쿠키를 파기합니다.
  * IP 변경 여부는 해당 사용자의 `ipBindingMode` 정책을 따릅니다. `STRICT` 모드(기본값)에서는 IP가 다르면 즉시 차단(`REMEMBER_ME_IP_MISMATCH`)하며, `RELAXED` 모드에서는 `IPCountryResolver`를 통해 국가 코드가 달라진 경우에만 차단(`REMEMBER_ME_IP_MISMATCH`)하여 동일 국가 내 유동 IP 이동을 허용합니다. `NONE` 모드에서는 IP 일치 검증을 생략합니다(토큰 순환 및 탈취 감지 검증은 모든 모드에서 동일하게 유지).
* **PBE 암호화 쿠키 및 HTTP 전송 보안**:
  * 쿠키 값(`series:token`)은 평문 노출 없이 Aspectran 내장 암호화 유틸리티(`PBEncryptionUtils.encrypt`)를 통해 강력하게 암호화되어 클라이언트에 저장됩니다.
  * 쿠키에 `HttpOnly: true`, `SameSite: Lax`, `Path: /` 속성을 강제 적용하여 XSS 스크립트에 의한 쿠키 탈취 및 CSRF 공격을 차단합니다.
* **명시적 로그아웃 시 완전 폐기**:
  * 사용자가 콘솔에서 [Logout]을 실행하면 활성 세션 무효화뿐만 아니라 DB에 등록된 해당 `series` 레코드를 영구 삭제하고 쿠키를 즉시 만료(`Max-Age=0`)시킵니다.

### 4.8 Web Push 및 실시간 알림 시스템의 보안 아키텍처

Aspectow Console의 알림 시스템은 서버 내부의 민감한 상태 정보(노드 다운, 리소스 과부하, 빌드 실패, 보안 침해 등)를 실시간 통보하는 핵심 관제 채널이므로, 강력한 종단간 암호화와 엄격한 권한 격리 체계를 내장하고 있습니다.

* **VAPID 기반 ECE 종단간 암호화 (RFC 8291, RFC 8292)**:
  * 웹 서버가 브라우저 푸시 게이트웨이(Google FCM, Apple APNs, Mozilla Autopush 등)로 메시지를 전송할 때, 각 브라우저 클라이언트가 등록한 타원곡선 공개키(`p256dh`) 및 인증 비밀키(`auth`)를 기반으로 **AES-GCM 128비트 대칭키를 유도하여 페이로드를 완전히 암호화(Content-Encoding: aes128gcm)**합니다.
  * 서버에서 서명한 VAPID JWT 토큰으로 발신자 신원을 보증하므로 중간 중계 서버나 제3자가 메시지를 위조할 수 없습니다.
  * 가장 중요한 점은 **중간 푸시 중계 서버(빅테크 클라우드)는 복호화 키를 전혀 보유하지 못하므로, 기업 내부의 서버 IP, 시스템 식별자, 장애 로그 전문을 결코 열람하거나 가로챌 수 없습니다.**
* **역할 및 권한(RBAC) 기반 2단계 알림 메시지 필터링 (Security Gate)**:
  * 알림 메시지에는 원격 실행 쉘 명령 결과, 계정 잠김 감사 내역, 소스 브랜치 및 컴파일 오류 등 인프라의 민감 정보가 포함될 수 있습니다.
  * 권한이 없는 뷰어(`VIEWER`)에게 이러한 정보가 도달하여 정보 유출(Information Leakage)이 발생하는 것을 차단하기 위해, 디스패치 단계에서 **1단계 Security Gate(요구 권한 검증)**를 거칩니다:
    * `COMMAND` 이벤트 ➔ `COMMAND_EXECUTE` 권한 검증
    * `BUILD` 이벤트 ➔ `BUILD_VIEW` 권한 검증
    * `SECURITY` 이벤트 ➔ `USER_MANAGE` 권한 검증
    * `MONITORING` / `NODE` / `SYSTEM` 이벤트 ➔ `MONITOR_VIEW` 권한 검증
    * `SCHEDULER` 이벤트 ➔ `NODE_MANAGE` 권한 검증
  * 1단계를 통과한 권한 보유자 중, 사용자의 2단계 개인별 수신 설정(`isCategoryAllowed`)에 부합하는 사용자에게만 인앱 알림 DB 저장, 포그라운드 SSE 스트림(`userId`별 에미터 격리) 및 Web Push 발송을 수행합니다.
* **엔터프라이즈 폐쇄망 대응 2단계 계층적 비활성화 모델 (Graceful Degradation)**:
  * 외부 인터넷(포트 443) 연결이 차단된 사내 폐쇄망 환경에서 외부 푸시 서버 전송을 시도하면 소켓 타임아웃, 커넥션 풀 고갈 및 불필요한 에러 로그가 발생합니다.
  * `notification-rules.xml`의 선언적 설정을 통해:
    * **레벨 1 (Selective Web Push Disable)**: `aspectow.console.notification.webPush.enabled: false` 설정 시 외부 Web Push 발송 비동기 작업만 안전하게 Skip하며, 사내망 내부에서의 상단 헤더 벨 뱃지, 실시간 SSE 스트림(`aspectow.console.notification.sse.enabled`, 기본값 `true`), 알림 센터 모달, 알림 내역 DB 보관 기능은 100% 정상 작동합니다.
    * **레벨 2 (Full Notification System Disable)**: `aspectow.console.notification.enabled: false` 설정 시 알림 관련 모든 빈과 스레드 풀, SSE 스트림, 메트릭 감시 스케줄러 생성을 원천 차단하고 UI 헤더 🔔 버튼 자체를 렌더링하지 않아 시스템 리소스 점유를 0으로 만듭니다.
* **기기 구독 엔드포인트 및 관리자 API 접근 통제**:
  * 단말기 엔드포인트(`asc_push_subscription`)는 사용자가 로그인 후 명시적으로 허용(Explicit Opt-in)했을 때만 등록되며, `user_id` 외래키를 통해 계정 삭제 시 자동 캐스케이드 삭제됩니다.
  * 관리자 알림 인프라 관리 화면(`/admin/notification/*`, VAPID 키 재생성·구독 삭제·비활성 기기 정리·임계치 설정 등)은 `SUPER_ADMIN` 권한 전용으로 엄격히 보호됩니다.
  * 푸시 발송 시 FCM/APNs로부터 `404 Not Found` 또는 `410 Gone` 응답을 수신하면 만료되거나 제거된 엔드포인트를 DB에서 즉시 자동 삭제 정리하여 데이터 무결성을 유지합니다.

### 4.9 WebSocket 실시간 채널의 단기 PBE 토큰 인가 (`ConsoleTokenIssuer`)
AppMon 모니터링, 클러스터 노드 감시, 원격 명령 실행, 분산 스케줄러 및 빌드 터미널 스트리밍 등 WebSocket 기반 실시간 채널은 HTTP 세션 쿠키를 직접 노출하거나 재사용하지 않도록 별도의 단기 토큰 인가 계층을 적용합니다:

* **시간 제한 PBE 암호화 토큰 발급 (`TimeLimitedPBTokenIssuer`)**: `ConsoleTokenIssuer`가 기본 **30분(`1,800`초)** 유효기간을 갖는 PBE 암호화 토큰을 발급하며, 페이로드에 인증된 `username`과 `maxAgeInSeconds`를 안전하게 봉인합니다.
* **핸드셰이크 검증 및 인증 주체 식별**: 각 WebSocket 브릿지(`WebsocketBuildDeployBridge`, `WebsocketCommandBridge`, `WebsocketSchedulerBridge`, `WebsocketNodeBridge`)는 연결 핸드셰이크 시 `validateToken()`으로 만료·위변조 여부를 검증해 비인가 연결을 차단하며, 명령·빌드 채널은 토큰에서 복원한 `username`으로 실행 주체를 추적합니다.

## 5. 고객사 운영 보안 체크리스트

Aspectow Console을 운영 환경에 배치할 때 고객사 보안 담당자는 다음 항목을 반드시 점검해야 합니다.

1. **단일 노드 구동 시 IP 허용 목록 적용**: 소규모 통합 구동 환경인 경우 콘솔 접근 허용 IP Whitelist 및 인바운드 방화벽 규칙이 적용되어 있는지 점검합니다.
2. **네트워크 격리 점검**: 대규모 환경의 경우 Console 웹 바인딩 포트가 공인 망(`0.0.0.0`)에 포함되지 않고 사내 VPN 또는 Private IP로 바인딩되어 있는지 확인합니다.
3. **SUPER_ADMIN 계정 및 세션 IP 바인딩 정책 관리**: 마스터 키 및 암호화 설정 접근 권한을 최상위 관리자(`SUPER_ADMIN`)로 최소화하고, 초기 평문 비밀번호를 사용하는 `SUPER_ADMIN` 계정은 즉시 비밀번호를 변경합니다. 또한 고정 IP 또는 폐쇄망 환경의 관리자 계정은 세션 IP 바인딩 모드를 `STRICT`로 유지하고, 유동 IP 환경으로 인해 `RELAXED` 모드가 필요한 계정에 한해서만 제한적으로 허용되어 있는지(`MaxMindIPCountryResolver` 등 국가 코드 해석기 활성화 포함) 점검합니다.
4. **감사 로그 DB 주기적 백업**: `asc_audit_log` 테이블 데이터를 정기적으로 백업하고 권한 없는 자에 의한 감사 로그 수정을 차단합니다.
5. **외부 CDN 및 도메인 정책 점검**: 신규 정적 라이브러리가 필요한 경우 사내 자체 정적 자원 디렉터리(`/assets/`)로 배치하거나, 외부 CDN 사용 시 `web-security.xml`의 `Content-Security-Policy` 허용 도메인을 점검합니다.
6. **리버스 프록시 연동, TLS 종단 및 보안 헤더 중복 점검**: 운영 환경에서는 앞단 리버스 프록시(Nginx, HAProxy 등) 또는 서버 리스너에서 HTTPS(TLS) 암호화 통신을 적용하고, 상위 프록시에서 보안 헤더를 전역 관리하는 경우 `console.no-web-security` 프로필을 활성화하거나 `proxy_hide_header`를 지정하여 헤더 중복을 방지합니다.
7. **Remember-Me 자동 로그인 활성화 정책 점검**: 서버 제어 권한을 포함하는 프로덕션 운영 환경에서는 `aspectow.console.auth.rememberMe.enabled`가 `false`(또는 미설정) 상태인지 점검하여 불필요한 장기 인증 토큰 발급을 차단합니다.
8. **Web Push 아웃바운드 및 폐쇄망 격리 정책 점검**: 외부 인터넷 통신이 차단된 폐쇄망 환경에서는 `aspectow.console.notification.webPush.enabled: false`로 설정하여 불필요한 외부 통신 시도 및 타임아웃을 차단하거나, 모바일/원격 엔지니어 알림이 필요한 경우 푸시 게이트웨이(Google `fcm.googleapis.com`, Apple `*.push.apple.com`, Mozilla `updates.push.services.mozilla.com`, MS `*.notify.windows.com`)의 443/HTTPS 아웃바운드 화이트리스트가 방화벽에 정상 등록되어 있는지 확인합니다.
9. **알림 수신 권한(RBAC) 거버넌스 점검**: 원격 명령, 시스템 빌드, 계정 보안 등 인프라 핵심 제어 권한을 가진 사용자에게만 해당 이벤트 카테고리 알림이 전달되도록 역할별 기능 권한(`COMMAND_EXECUTE`, `BUILD_VIEW`, `USER_MANAGE` 등)이 올바르게 매핑되어 있는지 주기적으로 점검합니다.
10. **데모 프로파일 및 데모 계정 비활성화 점검**: 실제 운영(Production) 환경에서는 `demo` 실행 프로파일이 비활성화되어 있는지 확인하고, 공개 시연용 `DEMO` 역할 및 데모 계정을 제거하거나 비활성화하여 불필요한 노출을 차단합니다.
