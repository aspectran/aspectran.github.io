---
title: Nginx 리버스 프록시 및 클러스터링 가이드
subheadline: Aspectow
---

Aspectow/Aspectran 기반의 웹 애플리케이션을 실제 운영 환경에 배포할 때는 Nginx와 같은 리버스 프록시 웹 서버를 앞단에 두는 것이 일반적입니다.

이 가이드는 Nginx를 사용하여 Aspectow 애플리케이션을 위한 리버스 프록시 설정, 로드 밸런싱, SSL 적용 및 성능 최적화 방법을 안내합니다.

## 1. 왜 리버스 프록시를 사용해야 하는가?

리버스 프록시를 사용하면 다음과 같은 장점을 얻을 수 있습니다.

- **로드 밸런싱**: 여러 대의 WAS(Web Application Server)로 트래픽을 분산하여 가용성과 확장성을 확보합니다.
- **보안**: SSL/TLS 암호화를 Nginx에서 중앙 관리(SSL Termination)하고, WAS는 내부 네트워크에 안전하게 위치시킬 수 있습니다.
- **성능 최적화**: 정적 리소스(이미지, CSS, JS)를 Nginx가 직접 처리하게 하여 WAS의 부담을 줄이고, 캐싱을 통해 응답 속도를 향상시킬 수 있습니다.
- **유연한 배포**: 컨텍스트 경로를 숨기거나, 여러 도메인을 단일 서버에서 호스팅하는 등 유연한 URL 라우팅이 가능합니다.

## 2. 배포 전략 선택

Nginx를 구성하기 전에, 어떤 배포 전략을 사용할지 결정해야 합니다. 각 전략은 장단점이 있으며, 운영 환경의 요구사항과 리소스에 따라 선택이 달라집니다.

#### 1. 단일 인스턴스 (통합 관리) 전략
하나의 서버 인스턴스에서 여러 애플리케이션(컨텍스트)을 함께 실행하는 방식입니다.
- **장점**: 서버 리소스를 아낄 수 있으며, 관리가 단일 지점에서 이루어집니다.
- **적합한 환경**: 개인 프로젝트, 데모, 또는 메모리나 CPU가 제한적인 저사양 환경.
- **가이드 섹션**: [9. 고급 활용: 다중 컨텍스트 라우팅](#9-고급-활용-다중-컨텍스트-라우팅)

#### 2. 다중 인스턴스 (MSA 지향) 전략
각 애플리케이션을 독립된 서버 인스턴스로 배포하고, Nginx가 이들을 묶어 로드 밸런싱하는 방식입니다.
- **장점**: 서비스별 독립적인 배포와 확장이 가능하여 안정성과 유연성이 높습니다. 마이크로서비스 아키텍처(MSA)의 기본 원칙에 부합합니다.
- **적합한 환경**: 높은 트래픽을 처리해야 하는 상용 서비스, 안정성이 중요한 기업 환경.
- **가이드 섹션**: [6. 클러스터링과 로드 밸런싱](#6-클러스터링과-로드-밸런싱)

## 3. 기본 리버스 프록시 설정 (단일 서버)

가장 먼저, 단일 WAS 인스턴스에 연결하는 기본 리버스 프록시 설정입니다.

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        # WAS 서버 주소와 포트
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;

        # WebSocket 업그레이드 지원 (Aspectow Console / AppMon 실시간 통신 필수)
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $http_connection;
        proxy_cache_bypass $http_upgrade;

        # 표준 프록시 헤더 설정
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Port $server_port;
    }
}
```

> 💡 **참고: 실시간 WebSocket 및 SSE(Server-Sent Events) 프록시**\
> Aspectow Console 및 AppMon은 실시간 로그 스트리밍, 원격 명령 터미널, 포그라운드 SSE 알림(`/console/notification/stream`)을 위해 **WebSocket**과 **SSE**를 사용합니다.
> * WebSocket 통신을 위해서는 반드시 `proxy_http_version 1.1;`과 `Upgrade`/`Connection` 헤더 전달이 필요합니다.
> * SSE 실시간 알림 스트림(`/notification/stream`) 전용 `location`에는 `proxy_buffering off;`와 `proxy_read_timeout 3600s;` 등을 추가해 Nginx 응답 버퍼링으로 인한 알림 지연 및 조기 타임아웃을 방지하는 것이 좋습니다.

### 프록시 헤더 설정과 IP 스푸핑(Spoofing) 방어

WAS가 클라이언트의 원본 요청 정보(도메인, 프로토콜, 실제 IP)를 정확하게 인지할 수 있도록 프록시 헤더를 올바르게 구성해야 합니다.

- **`Host $host`**: 클라이언트가 요청한 원본 호스트 도메인을 백엔드로 전달합니다.
- **`X-Forwarded-For $remote_addr`**: 클라이언트의 실제 IP 주소를 전달합니다.
- **`X-Forwarded-Proto $scheme`**: 클라이언트가 요청에 사용한 프로토콜(`http` 또는 `https`)을 전달합니다. 백엔드에서 보안 리다이렉트나 절대 경로 URL을 생성할 때 필수적입니다.
- **`X-Forwarded-Host $host` / `X-Forwarded-Port $server_port`**: 클라이언트가 접속한 원래의 호스트 및 포트 번호를 전달합니다.

#### `$proxy_add_x_forwarded_for` 대신 `$remote_addr`를 권장하는 이유

인터넷에 널리 퍼진 예전 Nginx 템플릿에서는 관행적으로 `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`를 사용해 왔습니다. 하지만 Nginx가 인터넷 최전방(Edge)에서 외부 접속을 직접 수신하는 단독 서버 환경에서는 심각한 보안 문제를 일으킬 수 있습니다:

1. **외부 클라이언트의 IP 위조(Spoofing)**: 악의적인 스캐너나 공격자가 HTTP 요청 시 임의로 `X-Forwarded-For: 127.0.0.1` 또는 사내망 IP를 조작하여 전송할 수 있습니다.
2. **헤더 누적으로 인한 오인**: `$proxy_add_x_forwarded_for`는 클라이언트가 보낸 기존 헤더 뒤에 실제 접속 IP를 덧붙여 `127.0.0.1, [실제공인IP]` 형태로 백엔드에 전달합니다. 백엔드(WAS)가 첫 번째 IP를 클라이언트 IP로 간주할 경우, **헤더 조작만으로 관리자 페이지 IP 화이트리스트 접근 제어가 무력화**될 수 있습니다.
3. **`$remote_addr`로 원천 차단**: 최전방 프록시 환경에서는 외부 요청 헤더를 덮어쓰고 Nginx 소켓의 실제 연결 IP인 `$remote_addr`만 전달함으로써 가짜 IP 헤더 주입 공격을 완벽하게 방어할 수 있습니다.

> 💡 **참고: Cloudflare, CDN 또는 L7 로드밸런서가 앞단에 있는 경우**\
> Nginx 앞단에 신뢰할 수 있는 상위 프록시(CDN/WAF)가 위치한 다단 프록시 구조라면, Nginx 소켓의 `$remote_addr`는 상위 프록시 IP가 됩니다.
> 이 경우에는 Nginx의 `ngx_http_realip_module`을 사용하여 상위 프록시 IP 대역을 `set_real_ip_from`에 등록하고, `real_ip_header CF-Connecting-IP;` (또는 `X-Forwarded-For`)를 설정하여 Nginx의 `$remote_addr` 변수를 실제 방문자 IP로 복원한 뒤 백엔드에 전달하는 것이 정석입니다.

> 💡 **참고: `X-Real-IP` 헤더에 대하여**\
> `X-Real-IP`는 Nginx 커뮤니티에서 만들어 쓴 비표준 헤더입니다. Aspectran, Undertow, Tomcat, Spring 등 대부분의 Java/WAS 생태계는 글로벌 표준인 `X-Forwarded-For`를 기본으로 인식하므로, `X-Forwarded-For $remote_addr;` 하나만 전달하면 충분하며 불필요한 헤더 중복을 제거할 수 있습니다.

## 4. Aspectran을 위한 핵심 설정: `X-Forwarded-Path`

만약 WAS에 애플리케이션이 `/myapp`과 같은 특정 컨텍스트 경로로 배포되었지만, 외부에서는 `your-domain.com/`으로 접근하게 하고 싶다면 `X-Forwarded-Path` 헤더를 사용해야 합니다. 이는 Aspectran의 고유 기능으로, 애플리케이션이 자신의 컨텍스트 경로를 동적으로 인식하게 해줍니다.

```nginx
location / {
    # WAS에는 /myapp 컨텍스트 경로를 붙여서 전달
    proxy_pass http://127.0.0.1:8080/myapp/;

    # Aspectran 앱에게는 컨텍스트 경로가 없는 것처럼 인식시킴
    proxy_set_header X-Forwarded-Path /;

    # 표준 프록시 헤더
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Port $server_port;
}
```

## 5. 정적 리소스 처리

성능 향상을 위해 이미지, CSS, JavaScript와 같은 정적 리소스는 Nginx가 직접 처리하도록 설정합니다. 이렇게 하면 WAS의 부하가 크게 줄어듭니다.

```nginx
# /assets/ 경로의 요청은 실제 파일 시스템 경로에서 찾아 반환
location /assets/ {
    # 실제 정적 리소스가 위치한 경로
    root /path/to/your/webapp/static/;

    # 브라우저 캐시 기간 설정
    expires 1y;
    access_log off;
    add_header Cache-Control "public";
}
```

## 6. 클러스터링과 로드 밸런싱

`upstream` 블록을 사용하여 여러 대의 WAS를 하나의 그룹으로 묶고, 로드 밸런싱을 설정할 수 있습니다.

```nginx
# 로드 밸런싱할 WAS 서버 그룹 정의
upstream backend_servers {
    # 알고리즘 선택 (기본값: round-robin)
    # ip_hash; # 클라이언트 IP를 해시하여 항상 같은 서버로 연결

    server 10.0.0.2:8080 max_fails=3 fail_timeout=10s;
    server 10.0.0.3:8080 max_fails=3 fail_timeout=10s;

    keepalive 16; # 백엔드와의 연결 재사용으로 TCP 핸드셰이크 오버헤드 감소
}

server {
    # ...
    location / {
        proxy_pass http://backend_servers/myapp/;
        proxy_http_version 1.1;
        proxy_set_header X-Forwarded-Path /;
        # ...
    }
}
```

### 로드 밸런싱 알고리즘

로드 밸런싱 알고리즘 선택은 Aspectran의 세션 클러스터링 설정과 직접적인 관련이 있습니다.

- **round-robin (기본)**: 요청을 서버 그룹에 순서대로 분배합니다. Aspectran의 세션 관리자에서 **Redis(`DefaultLettuceSessionStoreFactoryBean`) 등 공유 세션 저장소와 함께 `clusterEnabled: true`로 지정**하면 세션 정보가 인스턴스 간에 공유되므로, 이 방식이 가장 효율적이고 높은 가용성을 보장합니다.

- **ip_hash**: 클라이언트의 IP 주소를 기반으로 특정 서버에만 요청을 보내는 'Sticky Session' 방식입니다. 만약 `clusterEnabled: false`로 분산 세션 저장소를 사용하지 않는다면, 세션 유지를 위해 반드시 이 방식을 사용해야 합니다. 그렇지 않으면 `round-robin`으로 요청이 다른 서버에 전달될 때 세션을 잃게 됩니다.

> 📌 **요약**
> - **`clusterEnabled: true` + 공유 세션 스토어 (권장):** `round-robin` 사용.
> - **`clusterEnabled: false`:** `ip_hash` 사용 필수.
> - **`max_fails=3 fail_timeout=10s`:** 백엔드 노드가 연속 3회 실패 시 10초간 트래픽에서 자동 격리하여 장애 전파를 방지합니다.

## 7. SSL/TLS 적용 (HTTPS) 및 보안 헤더 정비

보안을 위해 HTTPS를 적용하는 것은 필수입니다. Let's Encrypt와 Certbot을 사용하면 무료로 SSL 인증서를 발급받고 자동으로 갱신할 수 있으며, HTTP/2(`http2 on;`)와 최신 TLS 프로토콜(`TLSv1.2 TLSv1.3`)을 함께 활성화하는 것을 권장합니다.

```nginx
server {
    listen 443 ssl;
    http2 on; # Nginx 1.25.1+ 기준 (구버전은 listen 443 ssl http2;)
    server_name your-domain.com;

    # Let's Encrypt로 발급받은 인증서 경로
    ssl_certificate /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    # ... location 설정 ...
}

# HTTP -> HTTPS 리디렉션
server {
    listen 80;
    server_name your-domain.com;
    return 301 https://$host$request_uri;
}
```

### 보안 헤더 중복 방지 및 불필요한 요청 차단

* **보안 헤더 중복 방지 (`proxy_hide_header`)**: `nginx.conf`의 `http` 블록 등에서 전역으로 `add_header X-Frame-Options "SAMEORIGIN" always;`, `X-Content-Type-Options`, `X-XSS-Protection`을 주입하는 경우, WAS가 동일 헤더를 또 내보내면 브라우저에서 중복 헤더가 발생할 수 있습니다. 이 경우 `location` 블록에 `proxy_hide_header X-Frame-Options;` 등을 지정하거나, Aspectow Console 사용 시 `console.no-web-security` 프로필을 활성화해 헤더를 일원화하십시오.
* **악성 스캔 및 숨김 파일 차단 스니펫 (`snippets/security.conf`)**: `.env`, `.git` 같은 숨김 파일이나 백업(`.bak`, `.old`), `.php` 스캔 요청은 WAS로 전달하지 않고 Nginx 선에서 즉시 차단하는 것이 안전합니다.
  ```nginx
  # /etc/nginx/snippets/security.conf
  location ~ /\. {
      deny all;
      access_log off;
  }
  location ~* \.(bak|backup|old|tmp)$ {
      deny all;
  }
  location ~ \.(php|php7)$ {
      return 403;
  }
  ```

## 8. 트래픽 보호: Rate Limiting 및 Connection Limiting

외부 인터넷에 서비스를 공개하면 무차별 대입 공격(Brute Force), 악성 크롤러, 또는 DDoS성 트래픽 폭주로 인해 백엔드 WAS 스레드 풀이나 DB 커넥션 풀이 고갈될 수 있습니다. Nginx의 `ngx_http_limit_req_module`과 `ngx_http_limit_conn_module`을 활용하면 **WAS에 도달하기 전 Edge 단계에서 과도한 요청과 동시 연결을 효과적으로 제어**할 수 있습니다.

### 8.1. 공유 메모리 존(Zone) 정의

요청 빈도 제한(`limit_req_zone`)과 동시 연결 수 제한(`limit_conn_zone`)은 반드시 `server` 블록 바깥(보통 `nginx.conf`의 `http` 컨텍스트 또는 `/etc/nginx/conf.d/*.conf` 최상단)에 선언해야 합니다.

```nginx
# Rate Limiting & Connection Limiting Zones
# 외부 접속자의 일반적인 부하/성능 테스트(wrk, jmeter 등)는 충분히 수용할 수 있도록
# 넉넉한 처리량(초당 60회, 버스트 120회)을 허용하고,
# 인스턴스가 다운될 수 있는 극단적인 무차별 폭격(DDoS)만 안전하게 방어
limit_req_zone  $binary_remote_addr  zone=app_req_limit:10m  rate=60r/s;
limit_conn_zone $binary_remote_addr  zone=app_conn_limit:10m;
```

* **`$binary_remote_addr`**: 클라이언트 IP 문자열(`$remote_addr`) 대신 4바이트(IPv4) 또는 16바이트(IPv6) 바이너리 포맷을 키로 사용하여 공유 메모리 효율을 극대화합니다. `10m`(10MB) 존 하나로 약 16만 개(IPv4 기준)의 IP 상태를 추적할 수 있습니다.
* **다단 프록시 환경 주의**: Nginx 앞단에 Cloudflare나 L7 로드밸런서가 있는 경우, 반드시 3장에서 설명한 `ngx_http_realip_module`(`set_real_ip_from`, `real_ip_header`)을 먼저 설정하여 `$binary_remote_addr`가 프록시 IP가 아닌 **실제 방문자 IP**를 가리키도록 해야 정상 트래픽이 일괄 차단되는 사고를 막을 수 있습니다.

### 8.2. 서버 및 로케이션별 제한 정책 적용

정의한 존은 `server` 또는 `location` 블록 내에서 다음과 같이 적용합니다.

```nginx
server {
    # ...

    # IP당 동시 TCP 연결 수 제한 (부하 테스트 도구의 Concurrency 40~50 수준을 수용할 수 있도록 60개 허용)
    limit_conn app_conn_limit 60;

    # 한도 초과 시 기본 503 대신 HTTP 429(Too Many Requests) 반환 및 경고 로깅
    limit_req_status 429;
    limit_conn_status 429;
    limit_req_log_level warn;

    # 악의적인 특정 IP 수동 차단이 필요한 경우
    # deny 203.0.113.10;

    location / {
        # 초당 60회 기준, 순간 버스트 최대 120회까지 지연(nodelay) 없이 즉시 통과
        # 정상 브라우저의 다중 자원 요청이나 벤치마크는 통과시키면서, 극단적 마비 공격만 차단
        limit_req zone=app_req_limit burst=120 nodelay;

        proxy_pass http://backend_servers;
        # ...
    }
}
```

* **`burst`와 `nodelay` 조합**: 웹 페이지 로드 시 브라우저는 한꺼번에 여러 API·비동기 요청을 보낼 수 있습니다. `burst=120 nodelay`를 지정하면 초과 요청을 큐에 세워 인위적으로 느리게 만드는(`sleep`) 대신, 버스트 한도(`120`회) 이내의 순간 집중 요청은 지연 없이 즉시 처리하고 버스트 한도까지 초과한 폭주 요청만 즉시 거부합니다.
* **`limit_req_status 429` / `limit_conn_status 429`**: Nginx 기본값은 `503 Service Unavailable`이지만, `429 Too Many Requests`로 명시하면 모니터링 및 클라이언트 재시도 로직에서 서버 장애(`5xx`)와 트래픽 제한(`429`)을 명확히 구분할 수 있습니다.
* **정적 리소스는 제외 권장**: 이미지, CSS, JS 등 정적 파일을 서빙하는 `location`에까지 `limit_req`를 엄격히 걸면 페이지 로딩 시 정상 사용자가 차단될 수 있으므로, 동적 WAS 프록시 `location /`에 집중 적용하거나 별도의 여유로운 존을 분리하는 것이 좋습니다.

## 9. 고급 활용: 다중 컨텍스트 라우팅

하나의 Aspectow 서버 인스턴스에서 여러 개의 독립된 웹 애플리케이션(컨텍스트)을 운영하고, Nginx를 통해 각기 다른 도메인으로 라우팅할 수 있습니다.

#### 사용 사례

이 방식은 서버의 메모리가 1GB 미만으로 제한되는 등, 여러 개의 JVM 인스턴스를 실행하기 어려운 환경에서 매우 유용합니다. 각 애플리케이션을 별도의 서버 인스턴스로 띄우는 대신, 단일 인스턴스 내에서 여러 컨텍스트(`examples`, `jpetstore`, `petclinic` 등)를 함께 실행하여 리소스를 효율적으로 사용할 수 있습니다.

#### Nginx 설정 예시

`jpetstore.your-domain.com`은 `/jpetstore` 컨텍스트로, `petclinic.your-domain.com`은 `/petclinic` 컨텍스트로 라우팅하는 예시입니다.

```nginx
# 단일 Aspectow 인스턴스를 가리킴
upstream single_aspectow_instance {
    server 127.0.0.1:8080;
}

# jpetstore.your-domain.com 서버 블록
server {
    listen 443 ssl;
    server_name jpetstore.your-domain.com;

    # ... SSL 설정 ...

    location / {
        proxy_pass http://single_aspectow_instance/jpetstore/;
        proxy_set_header X-Forwarded-Path /;
        # ... 기타 헤더 ...
    }
}

# petclinic.your-domain.com 서버 블록
server {
    listen 443 ssl;
    server_name petclinic.your-domain.com;

    # ... SSL 설정 ...

    location / {
        proxy_pass http://single_aspectow_instance/petclinic/;
        proxy_set_header X-Forwarded-Path /;
        # ... 기타 헤더 ...
    }
}
```

> 💡 **참고: MSA 환경에서의 고려사항**\
> [aspectow-demo](https://github.com/aspectran/aspectow-demo)에서 보여주는 이 구성은 리소스 제약 환경을 위한 실용적인 예시입니다.
> 실제 엔터프라이즈 환경에서 마이크로서비스 아키텍처(MSA)를 지향한다면, 각 서비스(컨텍스트)는 독립적으로 배포, 확장, 관리될 수 있도록 별도의 인스턴스로 구성하는 것이 일반적인 원칙입니다.

## 10. 전체 설정 예시

아래는 `jpetstore.aspectran.com` 도메인에 대한 실제 운영 설정 예시(`jpetstore.aspectran.com.conf` 기반)입니다.

- **요구사항**:
    - 2대의 WAS(`10.0.0.2`, `10.0.0.3`)로 로드 밸런싱 및 헬스체크(`max_fails`, `keepalive`)
    - `Rate Limiting` (`60r/s`, `burst=120 nodelay`) 및 `Connection Limiting` (`60`) 적용과 초과 시 `429` 응답
    - WAS에는 `/jpetstore` 컨텍스트로 배포되어 있으나 외부에는 `https://jpetstore.aspectran.com`으로 서비스 (`X-Forwarded-Path /`)
    - HTTPS/TLS 및 WebSocket 업그레이드 지원, 보안 헤더 중복 제거(`proxy_hide_header`), 정적 리소스 직접 처리

```nginx
# 1. Rate Limiting & Connection Limiting Zones 정의
limit_req_zone  $binary_remote_addr  zone=jpetstore_req_limit:10m  rate=60r/s;
limit_conn_zone $binary_remote_addr  zone=jpetstore_conn_limit:10m;

# 2. WAS 서버 그룹 정의
upstream backend-jpetstore {
    # ip_hash; # 세션 클러스터링 미사용 시 Sticky Session 활성화
    server 10.0.0.2:8080 max_fails=3 fail_timeout=10s;
    server 10.0.0.3:8080 max_fails=3 fail_timeout=10s;
    keepalive 16;
}

# 3. 메인 서버 (HTTPS)
server {
    listen 443 ssl;
    http2 on;
    server_name jpetstore.aspectran.com;

    # SSL 인증서 설정 (Let's Encrypt)
    ssl_certificate /etc/letsencrypt/live/jpetstore.aspectran.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/jpetstore.aspectran.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    # 보안 스니펫 (숨김 파일, 백업 파일, PHP 스캔 요청 차단)
    include /etc/nginx/snippets/security.conf;

    # IP당 동시 연결 수 제한 및 한도 초과 시 429 응답
    limit_conn jpetstore_conn_limit 60;
    limit_req_status 429;
    limit_conn_status 429;
    limit_req_log_level warn;

    # 기본 동적 요청 처리
    location / {
        limit_req zone=jpetstore_req_limit burst=120 nodelay;

        # upstream으로 요청 전달 및 /jpetstore 컨텍스트 경로 추가
        proxy_pass          http://backend-jpetstore/jpetstore/;
        proxy_http_version  1.1;
        proxy_buffering     on;
        proxy_cache_bypass  $http_upgrade;

        # WebSocket 지원 헤더
        proxy_set_header    Upgrade             $http_upgrade;
        proxy_set_header    Connection          $http_connection;

        # Aspectran을 위한 핵심 헤더
        proxy_set_header    X-Forwarded-Path    /;

        # 표준 프록시 헤더 (IP 스푸핑 방지를 위해 $remote_addr 로 덮어쓰기)
        proxy_set_header    Host                $host;
        proxy_set_header    X-Forwarded-For     $remote_addr;
        proxy_set_header    X-Forwarded-Proto   $scheme;
        proxy_set_header    X-Forwarded-Host    $host;
        proxy_set_header    X-Forwarded-Port    $server_port;

        # Nginx 전역 보안 헤더와 중복 방지
        proxy_hide_header   X-Frame-Options;
        proxy_hide_header   X-Content-Type-Options;
        proxy_hide_header   X-XSS-Protection;
    }

    # 정적 리소스 직접 처리 예시
    location = /favicon.ico {
        alias  /home/aspectran/aspectow-demo/app/webapps/jpetstore/favicon.ico;
        access_log     off;
        log_not_found  off;
    }

    location /assets/ {
        root  /home/aspectran/aspectow-demo/app/webapps/jpetstore/;
        expires 1y;
        access_log off;
        add_header Cache-Control "public";
    }
}

# 4. HTTP를 HTTPS로 리디렉션
server {
    listen 80;
    server_name jpetstore.aspectran.com;
    return 301 https://$host$request_uri;
}
```
