---
title: "Aspectran Session Manager: 상태 관리 및 세션 클러스터링 가이드"
subheadline: 핵심 가이드
permalink: /ko/docs/guides/aspectran-session-manager/
mermaid: true
---

Aspectran은 특정 웹 컨테이너나 서블릿 스펙에 얽매이지 않고, 독립 실행형 데몬, 대화형 CLI 셸, 마이크로서비스, 그리고 대규모 웹 애플리케이션 서버에 이르기까지 **모든 실행 환경에서 일관된 상태 관리(State Management)**를 지원하도록 자체 세션 관리 아키텍처를 제공합니다.

이 가이드에서는 Aspectran Session Manager의 내부 설계 원리와 컴포넌트 구조, 신규/일반 세션 분리 기반의 정교한 생명주기 제어, 파일 및 Redis 기반 분산 클러스터링 저장소 구성, 그리고 Aspectow Enterprise(Undertow)와 Aspectow Edge(Netty) 등 각 서버 환경에서의 구체적인 설정 방법과 API 활용법을 종합적으로 다룹니다.

## 1. 핵심 아키텍처와 설계 철학

웹 애플리케이션의 전유물로 여겨졌던 세션의 개념을 추상화하여 모든 애플리케이션 런타임에서 재사용할 수 있도록 설계되었습니다. 서블릿 컨테이너의 세션 메커니즘을 흉내 내는 것에 그치지 않고, 클라우드 네이티브 환경의 고가용성과 확장성을 충족하도록 역할별로 명확히 분리된 컴포넌트 생태계를 갖추고 있습니다.

### 1.1. 주요 컴포넌트 구성

* **[`SessionManager`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/SessionManager.java)** (기본 구현체: [`DefaultSessionManager`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/DefaultSessionManager.java))
  * 세션 관리의 전체 흐름을 관장하는 중앙 컨트롤러이자 진입점입니다.
  * 세션의 생성, 조회, 갱신, 무효화(Invalidation) 등 전체 수명주기 이벤트를 총괄합니다.
  * 내부적으로 `SessionCache`, `SessionStore`, `HouseKeeper` 등 핵심 컴포넌트를 조율하여 최적의 I/O 효율을 보장합니다. 세션 조회 요청 시 1차 메모리 캐시를 확인하고, 캐시 미스 발생 시 영속 저장소에서 데이터를 로드합니다.
* **[`Session`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/Session.java)** (구현체: [`ManagedSession`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/ManagedSession.java))
  * 개별 사용자의 상태 정보를 보관하는 세션 데이터 객체입니다.
  * 세션 고유 식별자(ID), 생성 시각, 최종 접근 시각, 최대 유휴 시간 등의 메타데이터와 사용자가 바인딩한 속성(Attribute) 맵을 관리합니다.
* **[`SessionCache`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/SessionCache.java)** (기본 구현체: [`DefaultSessionCache`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/DefaultSessionCache.java))
  * 활성 세션 객체를 JVM 힙 메모리에 상주시키는 고속 캐시 계층입니다.
  * 물리적 저장소(파일, Redis 등)로 향하는 디스크 및 네트워크 I/O를 최소화하여 동시성 처리 성능을 극대화합니다.
* **[`SessionStore`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/SessionStore.java)** (저장소 추상화 인터페이스)
  * 세션 데이터를 물리적으로 영속화하고 인스턴스 간에 공유하는 스토리지 계층입니다.
  * 저장소 플러그형(`Pluggable`) 아키텍처로 구현되어 있어 코드 변경 없이 설정을 통해 파일 스토리지나 Redis 분산 스토리지 등으로 자유롭게 교체할 수 있습니다.
* **`HouseKeeper`**
  * 백그라운드에서 주기적으로 가동되어 만료된 세션을 감지하고 정리하는 세션 청소부(Scavenger) 스레드입니다.
  * 장시간 방치된 비활성 세션을 영구 삭제하여 시스템 메모리와 저장소의 누수를 원천 차단합니다.
* **`SessionIdGenerator`**
  * 보안 난수(SecureRandom) 알고리즘을 활용하여 전역적으로 고유하며 추측 불가능한 세션 ID를 생성합니다. 클러스터 환경에서는 노드 식별 및 세션 고정(Sticky Session) 라우팅을 위한 라우트 식별자(`routeId`) 접미사를 조합할 수 있습니다.

### 1.2. 세션 수명주기 상호작용 흐름

1. **세션 생성 흐름**:
   * `SessionManager.createSession()` 호출
   * `SessionIdGenerator`를 통해 안전하고 유일한 세션 ID 발급
   * 신규 세션 메타데이터를 포함하는 `ManagedSession` 인스턴스 생성
   * `SessionCache` 메모리 계층에 세션 등록
   * 단일 서버 모드(지연 저장) 또는 클러스터 모드(즉시 저장) 정책에 따라 `SessionStore.save()` 수행
2. **세션 조회 흐름**:
   * 클라이언트 요청에 포함된 세션 ID로 `SessionManager.getSession(id)` 호출
   * 1차적으로 `SessionCache.get(id)`를 통해 메모리 캐시 탐색
   * 캐시 미스(Miss) 시 `SessionStore.load(id)`를 호출하여 영속 저장소에서 역직렬화 로드
   * 로드된 세션을 `SessionCache`에 재적재한 후 호출자에게 반환
3. **세션 정리(Scavenging) 흐름**:
   * 백그라운드 `SessionScheduler`가 설정된 주기마다 `HouseKeeper` 스레드 트리거
   * `HouseKeeper`가 활성 목록 및 영속 저장소의 세션 메타데이터를 순회하며 만료 여부 확인
   * 유효 시간이 초과된 세션에 대해 `session.invalidate()` 실행
   * 등록된 세션 소멸 리스너에게 통지하고, `SessionCache` 및 `SessionStore`에서 완전 제거

## 2. 저장소 플러그인과 클러스터링 전략

Aspectran Session Manager는 비즈니스 환경의 규모와 영속성 요구사항에 따라 세션 저장 방식을 매끄럽게 확장할 수 있도록 완벽히 분리된 스토리지 플러그인을 제공합니다. 특히 **`sessionStore`를 전혀 지정하지 않는 순수 인메모리 모드부터, 파일 시스템 영속화, 대규모 Redis 분산 클러스터링에 이르기까지 3단계 저장 전략**을 지원합니다.

### 2.1. 순수 인메모리 세션 (스토어리스 / SessionStore 생략)

* **동작 원리**: 세션 관리자 Bean 정의 시 `sessionStore` 프로퍼티를 명시하지 않고, 오직 [`SessionManagerConfig`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/config/SessionManagerConfig.java)만 주입하여 가동합니다.
* **특징**:
  * 외부 디스크 파일 I/O나 Redis 네트워크 통신이 전혀 발생하지 않으며, 오직 JVM 힙 메모리(`ConcurrentHashMap`) 내에서만 세션 데이터가 관리됩니다.
  * 디스크나 외부 서버 연결에 따른 오버헤드가 전무하므로, 현존하는 모든 구성 중 **가장 빠르고 가벼운 극상의 성능**을 제공합니다.
  * 세션 영속화가 불필요한 콘솔 데모 환경(예: `aspectow-demo-console`), 단기 테스트, 임시 세션 토큰 관리, 또는 상태 유지가 중요하지 않은 경량 서비스에 매우 이상적입니다.
  * 서버 프로세스가 재시작되면 기존 세션 데이터는 모두 초기화됩니다.

```xml
<!-- SessionStore가 없는 순수 인메모리 초경량 세션 관리자 구성 예시 -->
<bean id="netty.context.root.sessionManager"
      class="com.aspectran.netty.server.session.NettySessionManager"
      scope="prototype">
    <property name="sessionManagerConfig">
        <bean class="com.aspectran.core.context.config.SessionManagerConfig">
            <argument>
                routeId: rn0
                maxActiveSessions: 100
                maxIdleSeconds: 300
            </argument>
        </bean>
    </property>
</bean>
```

### 2.2. 로컬 파일 세션 스토어 (`FileSessionStore`)

* **동작 원리**: Java 직렬화 메커니즘을 사용하여 세션 객체를 로컬 디스크의 지정된 디렉터리에 개별 파일로 안전하게 기록합니다. 각 세션 파일의 이름 자체에 만료 타임스탬프가 포함되어 있어, 스캐빈징 시 전체 파일을 역직렬화하지 않고도 파일명만으로 만료 여부를 신속하게 판별할 수 있습니다.
* **장점**: 외부 데이터베이스나 인메모리 캐시 서버 없이도 동작하므로 로컬 개발 환경, 독립형 데몬, 단일 노드 운영 환경에서 가볍고 빠르게 사용할 수 있습니다.
* **안정성**: 애플리케이션 재시작 시 디스크에 남아있는 유효 세션 파일을 자동으로 복구하여 개발 편의성을 대폭 향상시킵니다.
* **운영 및 클러스터 적용 환경**:
  * **단일 노드(Standalone) 환경**: 별도의 Redis 등 분산 인프라 없이 프로세스 재시작 시 세션 연속성을 보존하기 위한 표준 영속화 스토어로 사용됩니다.
  * **클러스터(다중 노드) 환경 (Sticky Session 방식)**: L4/L7 로드밸런서가 세션 고정(Sticky Session / Session Affinity)을 지원하는 인프라에서는, 고비용의 Redis 클러스터를 별도로 구축·운영하지 않고도 각 WAS 노드가 독립적인 `FileSessionStore`를 활용하여 서버 재기동 및 롤링 무중단 배포(Rolling Restart) 시 세션 보존을 매우 경제적이고 가볍게 구현할 수 있습니다.
* **고려사항 및 한계**:
  * 노드의 물리적 하드웨어 장애(Crash/Down) 시 해당 노드의 파일 스토리지가 타 노드로 자동 공유되지 않으므로, 다른 노드로의 즉각적인 무중단 세션 인계(Failover)는 지원되지 않습니다 (해당 노드에 접속했던 사용자는 재로그인 필요).
  * 라운드로빈 등 Non-Sticky 분산 라우팅 환경에서는 노드 간 세션 동기화가 불가능하므로 적용할 수 없습니다.
* **파일 세션 스토어 전용 설정 파라미터 ([`FileSessionStoreFactoryBean`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/FileSessionStoreFactoryBean.java))**:
  * `storeDir`: 세션 데이터 파일이 저장될 로컬 디렉터리 경로 (예: `/work/_sessions/tow`, 미지정 시 `java.io.tmpdir`)
  * `deleteUnrestorableFiles`: 손상되거나 역직렬화할 수 없는 유효하지 않은 세션 파일의 자동 삭제 여부 (기본값: `true`)
  * 그 외 공통 스토어 옵션(`gracePeriodSecs`, `savePeriodSecs`, `nonPersistentAttributes`)도 함께 상속하여 지원합니다. *(참고: APON 설정 블록의 `fileStore`([`SessionFileStoreConfig`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/config/SessionFileStoreConfig.java))에서는 `gracePeriodSeconds`, `savePeriodSeconds`처럼 `-Seconds` 접미사 파라미터명을 사용합니다.)*

### 2.3. 고성능 Redis 세션 스토어 (`LettuceSessionStore`)

* **동작 원리**: 논블로킹 비동기 Redis 클라이언트인 **Lettuce**를 기반으로 세션 데이터를 중앙 집중형 Redis 서버 또는 Redis 클러스터에 영속화합니다.
* **데이터 구조**:
  * **세션 데이터 본체**: 각 세션은 Redis의 바이너리 세이프 `String` 타입으로 저장되며, 별도의 접두사(Prefix) 없이 **세션 ID(`id`) 문자열 자체**가 Redis 키로 사용됩니다. 값은 고속 직렬화된 세션 바이트 스트림입니다.
  * **ZSET 기반 만료 인덱스 (`expiryIndexKey`)**: 만료 세션 정리를 위해 전체 키스페이스를 스캔(`KEYS` 또는 `SCAN`)하는 *O*(*N*) 오버헤드를 원천 배제하고자 Redis 정렬 집합(Sorted Set) 인덱스(기본값: `aspectran:session:expiry`, `expiryIndexKey` 프로퍼티로 변경 가능)를 운용합니다.
    * 세션이 생성되거나 최종 접근 시각이 갱신되어 저장될 때 만료 타임스탬프(밀리초)를 점수(Score)로, 세션 ID를 멤버(Member)로 하여 `ZADD`로 인덱스를 원자적 동기화합니다.
    * 세션이 명시적으로 무효화되거나 삭제될 때는 `ZREM`을 통해 인덱스에서 즉시 제거됩니다.
    * 스캐빈저 및 만료 검사 시 `ZRANGEBYSCORE`를 사용하여 만료 시점에 도달한 세션 ID들만 *O*(log *N* + *M*)의 극도로 낮은 비용으로 정밀 조회합니다.
* **초경량 코덱 (`SessionDataCodec`) 매직 바이트 아키텍처**:
  * 세션 데이터와 ZSET 인덱스 멤버 간의 직렬화 오버헤드를 최적화하기 위해 바이트 스트림 선두에 1바이트 매직 바이트(`Magic Byte`)를 적용한 2단계 인코딩 전략을 사용합니다(태그가 없는 레거시 포맷에 대한 하위 호환 디코딩도 fallback으로 지원합니다).
    * `MAGIC_FULL (0x00)`: 세션 ID, 생성 시각, 최종 접근 시각, 유효 시간, 세션 속성(`attributes`) 맵 등 전체 세션 상태를 포함하는 완전 직렬화 바이너리 페이로드입니다.
    * `MAGIC_ID_ONLY (0x01)`: ZSET 멤버, 분산 락 토큰 등 세션 식별자 문자열만 필요할 때 전체 세션 역직렬화 비용 없이 고속으로 ID만 인코딩/디코딩하는 경량 페이로드입니다.
* **Redis 분산 락 기반 경합 제어 (Distributed Locking)**:
  * 다중 노드 클러스터 환경에서 만료 세션 정리 및 고아 세션 삭제 시 발생하는 노드 간 불필요한 중복 조회와 I/O 경합을 차단하기 위해 Redis의 원자적 분산 락(`SET key value NX EX lockTtl`)을 활용합니다.
  * **스토어 만료 세션 스윕 락 (`scavenge-lock`)**: `expiryIndexKey + ":scavenge-lock"` 키(락 TTL: `Math.max(30, gracePeriodSecs)`초)를 선점한 단 1개의 노드만 Redis ZSET 만료 인덱스를 조회하여 스토어 전용 만료 세션을 회수합니다.
  * **고아 세션 정리 락 (`clean-lock`)**: `expiryIndexKey + ":clean-lock"` 키(락 TTL: `Math.max(60, gracePeriodSecs)`초)를 선점한 단 1개의 노드만 장시간 방치된 고아 세션 물리 삭제(`doCleanOrphans`)를 수행합니다.
  * 두 작업의 분산 락 키가 완벽히 분리되어 있어 상호 간섭 없이 독립적으로 안전하게 병렬 실행됩니다.
* **장점**: 대규모 트래픽 분산 환경에서 여러 WAS 인스턴스가 완벽한 무상태(Stateless) 구조를 유지하면서 실시간으로 세션 상태를 공유할 수 있습니다. 노드가 예기치 않게 다운되더라도 클러스터 내 다른 노드가 즉시 세션을 이어받아 무중단 페일오버를 달성합니다.
* **Lock-Free 스트라이프 커넥션 풀링**:
  * Lettuce의 논블로킹 멀티플렉싱 커넥션을 스트라이핑(`poolSize`, 기본값: 8, 범위: 2~32)하여 `AtomicInteger` 기반 라운드로빈으로 고속 분배합니다.
  * 락 경합(Lock Contention)이 없는 Lock-Free 구조로 설계되어 Java 21+ 가상 스레드(Virtual Threads) 및 대규모 동시성 환경에서도 극대화된 I/O 처리량을 제공합니다.
* **Dynamic Proxy 및 자동 재연결(Auto-Reconnect) 보장**:
  * 공유 커넥션은 Dynamic Proxy로 래핑되어 `try-with-resources` 블록에서 `close()`를 호출하더라도 실제 TCP 소켓을 닫지 않고 no-op 처리됩니다.
  * 일시적인 네트워크 장애나 Redis 재시작 시 Lettuce 내부 Netty 채널의 자동 재연결(Auto-Reconnect) 메커니즘이 백그라운드에서 동작하여 인스턴스 재생성 없이 즉시 연결이 복구됩니다.
* **지원 토폴로지 및 팩토리 빈**:
  * **단일 노드(Standalone)**: [`DefaultLettuceSessionStoreFactoryBean`](https://github.com/aspectran/aspectran/blob/master/rss-lettuce/src/main/java/com/aspectran/core/component/session/redis/lettuce/DefaultLettuceSessionStoreFactoryBean.java) + [`RedisConnectionPoolConfig`](https://github.com/aspectran/aspectran/blob/master/rss-lettuce/src/main/java/com/aspectran/core/component/session/redis/lettuce/RedisConnectionPoolConfig.java) (기본 단일 인스턴스 및 `redis-sentinel://` 구성 지원)
  * **클러스터(Cluster)**: [`ClusterLettuceSessionStoreFactoryBean`](https://github.com/aspectran/aspectran/blob/master/rss-lettuce/src/main/java/com/aspectran/core/component/session/redis/lettuce/cluster/ClusterLettuceSessionStoreFactoryBean.java) + [`RedisClusterConnectionPoolConfig`](https://github.com/aspectran/aspectran/blob/master/rss-lettuce/src/main/java/com/aspectran/core/component/session/redis/lettuce/cluster/RedisClusterConnectionPoolConfig.java) (다중 마스터/슬레이브 자동 라우팅 및 토폴로지 갱신)
  * **주-복제(Primary-Replica)**: [`PrimaryReplicaLettuceSessionStoreFactoryBean`](https://github.com/aspectran/aspectran/blob/master/rss-lettuce/src/main/java/com/aspectran/core/component/session/redis/lettuce/primaryreplica/PrimaryReplicaLettuceSessionStoreFactoryBean.java) + [`RedisPrimaryReplicaConnectionPoolConfig`](https://github.com/aspectran/aspectran/blob/master/rss-lettuce/src/main/java/com/aspectran/core/component/session/redis/lettuce/primaryreplica/RedisPrimaryReplicaConnectionPoolConfig.java) (읽기/쓰기 분리 및 페일오버 지원)
* **Redis 커넥션 풀 공통 설정 파라미터 ([`AbstractConnectionPoolConfig`](https://github.com/aspectran/aspectran/blob/master/rss-lettuce/src/main/java/com/aspectran/core/component/session/redis/lettuce/AbstractConnectionPoolConfig.java)) 및 토폴로지별 엔드포인트 설정**:
  * **단일 노드 엔드포인트 (`RedisConnectionPoolConfig`)**: `uri`(단일 접속 URI 문자열, 예: `"redis://localhost:6379/0"`) 또는 `redisURI`(`RedisURI` 객체)
  * **클러스터 / 주-복제 엔드포인트 (`RedisClusterConnectionPoolConfig`, `RedisPrimaryReplicaConnectionPoolConfig`)**: `uri`(콤마로 구분된 다중 호스트 URI 문자열, 예: `"redis://node1:6379,node2:6379"`), `nodes`(개별 노드 URI 문자열 가변 인자), 또는 `redisURIs`(`RedisURI[]`)
  * `poolSize`: 스트라이프 풀 내 공유 멀티플렉싱 커넥션 개수 (기본값: `8`, 실제 생성 시 `Math.clamp(poolSize, 2, 32)`로 2~32 범위로 보정)
  * `timeout`: 커맨드 및 연결 타임아웃 (예: `"5s"`, `"5000ms"`, `"1m"` 등 `Duration` 또는 기간 문자열; 미지정 시 Lettuce `RedisURI` 기본 타임아웃 적용, `uri`/`redisURI` 설정 이후 지정 권장)
  * `clientOptions` (클러스터는 `clusterClientOptions`도 지원): 소켓 옵션(Keep-Alive, TCP NoDelay), SSL 설정, 단절 시 명령 버퍼링 정책(`DisconnectedBehavior`), 클러스터 토폴로지 자동 갱신(`ClusterTopologyRefreshOptions`) 등 Lettuce 클라이언트 동작 정밀 제어
  * `clientResources`: Netty `EventLoopGroup` 스레드 풀 공유, 커스텀 DNS/주소 해석기([`SocketAddressResolver`](https://lettuce.io/core/release/api/io/lettuce/core/resource/SocketAddressResolver.html), NAT 및 도커 포트 포워딩 환경 매핑용) 등 고급 리소스 설정

### 2.4. 세션 스토어 공통 설정 옵션 (`AbstractSessionStore`)

모든 영속화 세션 스토어([`FileSessionStore`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/FileSessionStore.java), [`LettuceSessionStore`](https://github.com/aspectran/aspectran/blob/master/rss-lettuce/src/main/java/com/aspectran/core/component/session/redis/lettuce/AbstractLettuceSessionStore.java) 등) 및 해당 팩토리([`AbstractSessionStoreFactory`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/AbstractSessionStoreFactory.java))는 다음과 같은 공통 생명주기 및 저장 최적화 파라미터를 제공합니다.

* **`gracePeriodSecs`**:
  * 스캐빈저(Scavenger)가 만료된 세션을 일괄 정리할 때 클러스터 노드 간 시계 오차(Clock Skew)나 파일/네트워크 I/O 지연으로 인한 조기 만료 및 오삭제를 방지하기 위해 부여하는 유예 시간(초)입니다 (기본값: `60`).
  * 최초 만료 검사 시에는 `gracePeriodSecs * 3` 이전 만료 세션만 조회하고, 이후 정기 검사 시에는 `gracePeriodSecs` 이전 만료 세션을 조회하여 안전하게 정리합니다.
* **`savePeriodSecs`**:
  * 세션 속성(`attributes`)의 변경(dirty) 없이 클라이언트의 단순 조회 요청(HTTP GET 등)으로 최종 접근 시간(`lastAccessedTime`)만 갱신될 때, 빈번한 영속 저장소 쓰기 네트워크/디스크 I/O를 최적화하기 위한 최소 저장 간격(초)입니다 (기본값: `0`).
  * **기본 동작 방식**:
    * **`savePeriodSecs: 0` (기본값)**: 세션 속성이 수정되지 않은 단순 조회 요청이라도 세션 만료 시간 최신화를 위해 매 요청 종료 시 즉시 영속 저장소에 저장합니다.
    * **`savePeriodSecs > 0`**: 세션 속성이 수정되지 않은 경우, 마지막으로 영속 저장소에 기록된 시각으로부터 `savePeriodSecs` 이상 경과했을 때만 저장소에 접근하여 최종 접근 시각과 만료 시간을 갱신합니다. (단, 세션 속성이 추가/수정/삭제되어 dirty 상태가 된 경우에는 `savePeriodSecs` 설정과 무관하게 요청 종료 즉시 저장소에 반영됩니다.)
  * **아키텍처 방식(Sticky vs Non-Sticky)에 따른 트레이드오프 분석**:
    세션 저장 아키텍처는 로드밸런서의 라우팅 방식과 스토어 유형에 따라 다음과 같이 동작 특성이 달라집니다.

    | 구분 | Sticky Session (`FileSessionStore` 또는 `LettuceSessionStore`) | Non-Sticky Session (`LettuceSessionStore`) |
    | :--- | :--- | :--- |
    | **적용 인프라** | 단일 노드 또는 L4/L7 세션 고정(Affinity) 클러스터 | L4/L7 라운드로빈 / 최소 연결 분산 클러스터 |
    | **라우팅 방식** | 동일 클라이언트의 모든 요청이 항상 특정 WAS 노드로 전달 | 매 요청마다 임의의 WAS 노드로 라우팅 |
    | **로컬 캐시 역할** | `DefaultSessionCache`가 최신 상태 및 `lastAccessedTime`을 완벽히 보존 | 타 노드가 세션을 변경하거나 접근할 수 있으므로 로컬 캐시만으로 불충분 |
    | **`savePeriodSecs` 요구사항** | **`savePeriodSecs > 0` (예: 60~180초) 강력 권장**<br>- 속성 변경 시에만 즉시 저장<br>- 단순 조회는 로컬 메모리에서만 갱신 후 주기적 스토어 동기화 | **`savePeriodSecs = 0` 필수 (기존 기본값)**<br>- 매 요청 종료 시 Redis에 즉시 저장해야 타 노드가 최신 접근 시각 및 만료 시간을 즉시 반영 |
    | **장점** | 스토어(파일/Redis) 쓰기 I/O 부하 90% 이상 절감, 극도의 처리 속도 | 노드 간 세션 정합성 100% 보장, 로드밸런서 부하 분산 극대화 |
    | **주의점** | `FileSessionStore`: 노드 다운 시 세션 유실로 재로그인 필요<br>`LettuceSessionStore`: Non-Sticky 인프라에서 `savePeriodSecs > 0` 설정 시 세션 정합성 훼손 | 대규모 트래픽 시 Redis 쓰기 I/O 폭증 (Redis 부하 가중) |

  * **기본값 정책 및 환경별 최적화 가이드**:
    * **기존 기본값(`savePeriodSecs = 0`) 유지의 당위성**: 프레임워크 레벨에서는 외부 인프라(로드밸런서)가 Sticky 모드인지 Non-Sticky 모드인지 런타임에 사전에 판별할 수 없습니다. 만약 기본값을 임의로 `savePeriodSecs > 0`으로 설정하면, Non-Sticky 클러스터 환경 사용자의 경우 요청이 노드 A에서 노드 B로 번갈아 유입될 때 세션 접근 시각 미동기화로 인한 조기 세션 만료나 캐시 불일치 문제가 발생할 수 있습니다. 따라서 **데이터 정합성과 안전성을 최우선으로 하는 프레임워크의 글로벌 기본값은 `0`을 유지**하는 것이 가장 안전한 방어적 기본값(Defensive Default)입니다.
    * **단일 노드 또는 Sticky 클러스터 + `FileSessionStore`**: 디스크 쓰기 I/O 절감 및 SSD 수명 보호를 위해 `savePeriodSecs: 60` ~ `180` 설정을 권장합니다.
    * **Sticky 클러스터 + `LettuceSessionStore`**: Redis 네트워크 쓰기 I/O 최소화 및 세션 폭풍 방어를 위해 `savePeriodSecs: 60` ~ `180` 설정을 권장합니다.
    * **Non-Sticky 클러스터 + `LettuceSessionStore`**: 노드 간 세션 정합성 및 접근 시각 즉시 동기화를 위해 `savePeriodSecs: 0` (기본값) 유지가 필수적입니다.
* **`nonPersistentAttributes` 및 비영속 속성 제어**:
  * 세션 속성 중 영속 스토어(File, Redis 등)에 직렬화하여 저장하지 않고 로컬 힙 메모리(세션 캐시)에서만 유지할 속성을 지정하는 두 가지 방법을 지원합니다.
  * **속성 이름 기반 지정 (`nonPersistentAttributes`)**: 세션 스토어 설정 시 제외할 속성 키 이름들의 문자열 배열을 등록하여 영속화 대상에서 제외합니다 (예: 임시 인증 토큰 등).
  * **마커 인터페이스 기반 지정 ([`NonPersistent`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/NonPersistent.java))**: 세션에 저장되는 객체 클래스가 `NonPersistent` 인터페이스를 구현하면, 속성 이름과 무관하게 직렬화 시 자동으로 영속화 대상에서 제외됩니다.
  * **래퍼 클래스 활용 ([`NonPersistentValue`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/NonPersistentValue.java))**: 클래스 소스코드를 직접 수정할 수 없는 외부 라이브러리 객체(예: Netty WebSocket 세션, Undertow 내부 속성 등)는 `NonPersistentValue.wrap(value)`로 감싸서 세션에 저장하면 비영속 속성으로 안전하게 관리되며, 필요 시 `NonPersistentValue.unwrap(value)`로 원본 객체를 추출할 수 있습니다.

### 2.5. 단일 서버 모드 vs 분산 클러스터 모드 동작 비교

[`SessionManagerConfig`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/config/SessionManagerConfig.java)의 `clusterEnabled` 설정값은 세션 데이터의 신뢰 원천과 동기화 빈도를 제어하는 핵심 분기점입니다.

| 구분 | 단일 서버 모드 (`clusterEnabled: false`) | 분산 클러스터 모드 (`clusterEnabled: true`) |
| :--- | :--- | :--- |
| **데이터 신뢰 기준 (Source of Truth)** | `SessionCache` (로컬 메모리)를 1차 신뢰 | `SessionStore` (중앙 Redis 등)를 절대적 신뢰 원천으로 취급 |
| **세션 로드 전략** | 메모리 캐시에 존재하면 외부 스토어에 일체 접근하지 않음 (최대 성능) | 캐시에 존재하더라도 타 노드에 의한 변경 가능성을 검증하여 최신 상태 동기화 |
| **세션 저장 시점** | 마지막 요청 처리 완료 시점 또는 캐시 축출 시점에 배치 저장 | 세션 생성 즉시, 매 요청 종료 시, 메모리 축출 시 즉각 영속화 |
| **설계 목표** | I/O 최소화를 통한 극한의 단일 처리량 확보 | 다중 인스턴스 간 완벽한 데이터 정합성 보장 |

## 3. 세션 생명주기 제어 및 타임아웃 최적화

웹 서비스 운영 중 발생하는 대표적인 성능 저하 및 메모리/스토리지 고갈 원인은 검색 엔진 크롤러, 모니터링 봇, L7 헬스 체크 프로브, 무상태 REST API 클라이언트 등이 남기고 가는 대량의 "유령 세션 폭풍(Session Creation Storm)"입니다.

Aspectran은 단순히 타임아웃을 줄이는 단편적 대응에 그치지 않고, 요청 수명 주기의 진입부터 뷰 렌더링, 사후 정리까지 아우르는 **3단계 다계층 세션 방어 체계(Defense-in-Depth Architecture)**를 통해 시스템을 완벽하게 보호합니다.

### 3.1. 무상태 요청과 검색 봇/크롤러에 대한 3단계 다계층 방어 체계

```mermaid
flowchart TD
    Req["클라이언트 요청 유입 (봇 / 크롤러 / 일반 방문자)"] --> L1["1단계: API 레벨 원천 차단 (SessionAdapter)<br/>- getId(), getCreationTime() 등의 순수 무상태 Getter 전환<br/>- 세션 부재 시 null 또는 0L 반환으로 강제 생성 방지"]
    L1 --> Biz["Translet Action / 비즈니스 로직 실행"]
    Biz --> L2["2단계: 뷰 렌더링 레벨 지연 평가 (Lazy Session)<br/>- JSP <%@ page session='true' %> 기본 사양에 대응<br/>- ActivityRequestWrapper + LazyHttpSession 도입<br/>- 실제 속성 쓰기(setAttribute) 전까지 물리적 세션 생성 유보 (0 byte)"]
    L2 --> L3["3단계: 인프라 레벨 초단기 자동 회수 (Two-Tier Lifecycle)<br/>- 신규 세션(New Session) 전용 초단기 타임아웃(30~60초) 적용<br/>- HouseKeeper를 통해 힙 메모리 및 Redis에서 즉각 회수"]
```

1. **1단계 (API 레벨 원천 차단 - Stateless Getter)**:
   * **원리**: 프레임워크 전반의 어드바이스(Advice), 로깅 필터, 모니터링 에이전트(AppMon 등)에서 세션 식별자를 조회(`sessionAdapter.getId()`)하거나 메타데이터를 조회할 때, 세션이 없으면 신규 세션을 강제로 발급하던 부작용을 제거했습니다.
   * **효과**: 세션이 존재하지 않는 요청에 대해 `null`을 반환하는 순수 무상태 조회를 수행하므로, 비즈니스 로직 진입 전후의 불필요한 세션 생성을 원천 차단합니다.
2. **2단계 (뷰 렌더링 레벨 지연 실체화 - Lazy Session Evaluation)**:
   * **원리**: 서블릿/JSP 표준 사양상 기본값(`<%@ page session="true" %>`)으로 인해 뷰 템플릿 포워딩 시 `request.getSession(true)`가 호출되더라도, `ActivityRequestWrapper`가 가상 세션 객체인 `LazyHttpSession`을 반환하여 컨테이너 세션 생성을 유보합니다.
   * **효과**: JSP 뷰에서 단순 모델 조회나 세션 속성 읽기(`getAttribute`)만 일어나는 경우 실제 물리적 세션은 단 1바이트도 생성되지 않으며, 사용자가 로그인하거나 장바구니에 상품을 담는 등 실제 세션 속성 쓰기(`setAttribute(name, value)`)가 일어나는 시점에만 실제 세션으로 자동 승격(Promote)됩니다.
3. **3단계 (인프라 레벨 초단기 유휴 회수 - Two-Tier Timeout)**:
   * **원리**: 사용자가 첫 페이지를 방문하여 부득이 세션이 생성되었으나 추가 요청 없이 이탈하는 경우, 신규 세션 전용 초단기 만료 정책(`maxIdleSecondsForNew: 30~60초`, `evictionIdleSecondsForNew: 15~30초`)을 적용합니다.
   * **효과**: 1회성 방문 후 재방문하지 않는 크롤러나 봇의 세션을 수십 초 이내에 힙 메모리와 중앙 Redis 저장소에서 즉각 회수하여 리소스 잠식을 방지합니다.

### 3.2. 신규 세션과 일반 세션의 분리 관리

* **신규 세션 (New Session)**: 클라이언트가 처음 방문하여 세션이 생성되었으나 아직 두 번째 요청을 발생시키지 않은 상태의 세션입니다.
* **일반 세션 (Normal Session)**: 동일 세션 쿠키를 지참하고 두 번째 이상의 유효한 요청을 정상적으로 수행한 상태입니다.
* **최적화 원리**: 웹 크롤러나 일회성 API 호출은 단 한 번의 요청 후 다시 방문하지 않습니다. Aspectran은 이러한 세션에 대해 `maxIdleSecondsForNew`를 매우 짧게 적용하여 메모리와 Redis 저장소를 잠식하기 전에 빠르게 회수합니다.

### 3.3. `SessionManagerConfig` 핵심 설정 파라미터

XML Bean 정의 또는 APON 설정 블록에서 사용되는 [`SessionManagerConfig`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/config/SessionManagerConfig.java)의 파라미터 명세는 다음과 같습니다.

```xml
<bean class="com.aspectran.core.context.config.SessionManagerConfig">
    <argument>
        routeId: node1
        maxActiveSessions: 50000
        maxIdleSeconds: 1800
        evictionIdleSeconds: 600
        maxIdleSecondsForNew: 60
        evictionIdleSecondsForNew: 30
        scavengingIntervalSeconds: 60
        clusterEnabled: true
        saveOnCreate: true
        removeUnloadableSessions: true
    </argument>
</bean>
```

* **`routeId`**:
  * 클러스터 및 로드밸런서(L4/L7) 연동 환경에서 Sticky Session 라우팅을 위해 세션 ID 뒤에 부착되는 고유한 라우트 식별자 접미사(예: `session123.node1`)입니다.
  * 세션 ID와 `routeId`를 구분하는 구분자로 `.`을 사용하므로 `routeId` 값에는 `.`(점)을 포함할 수 없습니다. 미지정 시 접미사 없이 순수 세션 ID가 발급되며, 분산 환경에서는 시스템 프로퍼티(`%{system:aspectow.node.route}`) 등을 통해 동적으로 주입하여 운영할 수 있습니다.
* **`maxActiveSessions`**:
  * 로컬 메모리 캐시(`DefaultSessionCache`)에 동시에 유지할 수 있는 최대 활성 세션 개수입니다 (기본값: `0`, 무제한).
  * `maxActiveSessions > 0`인 상태에서 캐시에 적재된 활성 세션 수(`getNumberOfActives()`)가 허용 한도에 도달하면, 기존 세션을 임의로 축출하지 않고 거부 카운터를 증가시킨 뒤 [`MaxSessionsExceededException`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/MaxSessionsExceededException.java)을 발생시켜 추가 세션 생성 및 로드를 거부(Reject)합니다. 따라서 `evictionIdleSeconds` 및 `evictionIdleSecondsForNew`와 함께 적절히 조합해 유휴 세션을 캐시에서 비워 주는 것이 중요합니다.
* **`maxIdleSeconds`**:
  * 일반 세션의 최대 유휴 시간(초 단위)입니다. (`DefaultSessionManager` / `AbstractSessionManager` 미설정 시 기본값: `1800`초 = 30분, `-1` 지정 시 타임아웃 없음)
  * 마지막 요청 이후 이 시간이 지나면 세션은 영구 만료 처리됩니다.
* **`maxIdleSecondsForNew`**:
  * 신규 세션에만 적용되는 최대 유휴 시간(초 단위)입니다. (기본값: `0` — 미적용, 권장: `30`~`60`)
  * 크롤러가 대량으로 세션을 발급받더라도 1분 이내에 만료 대상으로 분류되어 즉각 정리됩니다.
* **`evictionIdleSeconds`**:
  * 세션이 활성 상태이더라도 메모리 절약을 위해 **로컬 힙 캐시에서만 축출(Evict)**하기까지의 유휴 시간(초)입니다. (기본값: `-1` — 캐시 축출 비활성화 `NEVER_EVICT`)
  * 캐시에서 제거되어도 `SessionStore`에 데이터가 남아있으므로, 사용자가 다시 요청을 보내면 투명하게 복원됩니다.
  * **스토어리스 모드 자동 보정**: `sessionStore`가 구성되지 않은 순수 인메모리 모드에서는 캐시에서 축출 시 세션 데이터 자체가 유실되므로, `DefaultSessionManager` 초기화 시 `evictionIdleSeconds`와 `evictionIdleSecondsForNew`가 자동으로 `-1`로 고정됩니다.
* **`evictionIdleSecondsForNew`**:
  * 신규 세션에 대한 로컬 힙 캐시 축출 유휴 시간입니다. 별도로 지정하지 않거나 비활성(`NEVER_EVICT` 미만)인 경우 `evictionIdleSeconds` 설정값을 따릅니다.
* **`scavengingIntervalSeconds`**:
  * 백그라운드 청소부(`HouseKeeper`)가 실행되는 주기(초)입니다.
  * `DefaultSessionManager`에서는 `SessionManagerConfig`에 이 값을 명시하지 않으면 `0`으로 설정되어 `HouseKeeper`의 주기적 스캐빈징이 비활성화되며(`scavenging disabled`), 이 경우 비활성 타이머 만료 시 스캐빈징 대기열에 넣지 않고 즉시 `invalidate(..., TIMEOUT)`을 호출합니다.
  * 너무 자주 실행하면 CPU 오버헤드가 발생하고, 너무 길면 만료 세션이 오래 남아있으므로 일반적으로 `60`~`120`초가 권장됩니다.
* **`clusterEnabled`**:
  * `true` 설정 시 분산 클러스터링 모드로 가동되며 중앙 세션 스토어와의 일관성 동기화가 활성화됩니다 (기본값: `false`).
* **`saveOnCreate`**:
  * 신규 세션 생성 즉시 영속 저장소에 쓸 것인지 여부입니다 (기본값: `false`, `sessionStore`가 없으면 `false` 고정). 단일 서버 모드 최적화 옵션이며, `clusterEnabled: true`인 경우 이 설정과 무관하게 항상 생성 즉시 저장됩니다.
* **`removeUnloadableSessions`**:
  * 애플리케이션 클래스 구조 변경 등으로 인해 저장소의 세션 바이너리를 역직렬화할 수 없을 때, 에러를 반복 발생시키지 않고 해당 세션 데이터를 저장소에서 즉시 삭제할 것인지 여부입니다.
  * `SessionManagerConfig` 자체의 기본값은 `false`이지만, `DefaultSessionManager` 초기화 시 `sessionStore`가 존재하고 이 옵션을 명시적으로 지정하지 않으면 자동으로 **`true`** 로 활성화됩니다(`sessionStore`가 없으면 `false` 고정).

### 3.4. 대표 환경별 최적화 권장 설정 (Best Practice Profiles)

처음 Aspectran Session Manager를 도입할 때 각 타임아웃과 캐시 수치를 어떻게 조율해야 할지 고민하는 설계자를 위해, 실제 운영에서 검증된 대표적인 4가지 환경별 최적화 프로파일을 제시합니다.

#### 환경별 설정값 비교 매트릭스

| 설정 파라미터 | 1) 관리자 관제 콘솔 | 2) 대규모 대고객 서비스 | 3) 초경량 엣지 API | 4) 로컬 개발 및 테스트 |
| :--- | :--- | :--- | :--- | :--- |
| **`routeId`** | `cn0` | `rn0` | `edge0` | `dev0` |
| **`maxActiveSessions`** | `999` | `50000` | `5000` | `100` |
| **`maxIdleSeconds`** | `600` (10분) | `1800` (30분) | `300` (5분) | `3600` (1시간) |
| **`evictionIdleSeconds`** | `300` (5분) | `600` (10분) | `120` (2분) | `1800` (30분) |
| **`maxIdleSecondsForNew`** | `120` (2분) | `60` (1분) | `30` (30초) | `300` (5분) |
| **`evictionIdleSecondsForNew`** | `60` (1분) | `30` (30초) | `15` (15초) | `180` (3분) |
| **`scavengingIntervalSeconds`**| `180` (3분) | `60` (1분) | `60` (1분) | `300` (5분) |
| **`clusterEnabled`** | `false` | `true` | `false` | `false` |
| **권장 세션 저장소** | 순수 인메모리 또는 File | Redis Cluster (`Lettuce`) | 순수 인메모리 | File (`FileSessionStore`)|

#### 프로파일 1: 관리자 관제 콘솔 컨텍스트 (`cn0` / Console Context)

소수의 인가된 운영진만 접근하는 관리자 전용 평면(`/console`) 환경입니다.

```xml
<bean class="com.aspectran.core.context.config.SessionManagerConfig">
    <argument>
        routeId: cn0
        maxActiveSessions: 999
        maxIdleSeconds: 600
        evictionIdleSeconds: 300
        maxIdleSecondsForNew: 120
        evictionIdleSecondsForNew: 60
        scavengingIntervalSeconds: 180
        clusterEnabled: false
    </argument>
</bean>
```

* **설계 의도**:
  * **보안 강화**: 관리자 화면을 열어두고 자리를 비웠을 때의 보안 사고를 방지하기 위해 일반 유휴 시간을 10분(`maxIdleSeconds: 600`)으로 비교적 타이트하게 제한합니다.
  * **메모리 절약**: 5분(`evictionIdleSeconds: 300`)간 활동이 없으면 힙 메모리에서 우선 축출합니다.
  * **로그인 편의성**: 일반 웹 고객과 달리 관리자는 OTP 입력이나 복잡한 인증 절차를 거치므로 신규 세션 유예 시간을 2분(`maxIdleSecondsForNew: 120`)으로 충분히 부여합니다.
  * **스케줄러 오버헤드 최소화**: 접속자 수가 제한적이므로 청소 주기(`scavengingIntervalSeconds`)를 3분(180초)으로 늦춰 CPU 간섭을 줄입니다.

#### 프로파일 2: 대규모 대고객 웹 서비스 (High-Traffic Public Web / Enterprise)

수많은 동시 접속자와 불특정 다수의 검색 봇/크롤러가 유입되는 대규모 대외 서비스 환경입니다.

```xml
<bean class="com.aspectran.core.context.config.SessionManagerConfig">
    <argument>
        routeId: rn0
        maxActiveSessions: 50000
        maxIdleSeconds: 1800
        evictionIdleSeconds: 600
        maxIdleSecondsForNew: 60
        evictionIdleSecondsForNew: 30
        scavengingIntervalSeconds: 60
        clusterEnabled: true
        saveOnCreate: true
    </argument>
</bean>
```

* **설계 의도**:
  * **크롤러 방어 최적화**: 봇이나 크롤러는 첫 요청 후 재방문하지 않으므로, 신규 세션 타임아웃을 1분(`maxIdleSecondsForNew: 60`), 캐시 축출을 30초로 설정하여 유령 세션이 힙 메모리와 Redis를 잠식하는 것을 원천 차단합니다.
  * **고가용성 클러스터링**: `clusterEnabled: true`와 중앙 Redis 스토어를 결합하여 다중 WAS 노드 간 실시간 세션 동기화 및 무중단 페일오버를 달성합니다.
  * **신속한 청소**: 대량의 만료 세션이 빠르게 쌓이므로 청소 주기를 1분(60초)으로 기민하게 유지합니다.

#### 프로파일 3: 초경량 엣지 마이크로서비스 (Aspectow Edge / In-Memory)

서블릿 컨테이너 없이 Netty 채널 파이프라인에서 빠른 API 응답과 임시 상태만을 다루는 초경량 서비스 환경입니다.

```xml
<bean class="com.aspectran.core.context.config.SessionManagerConfig">
    <argument>
        routeId: edge0
        maxActiveSessions: 5000
        maxIdleSeconds: 300
        evictionIdleSeconds: 120
        maxIdleSecondsForNew: 30
        evictionIdleSecondsForNew: 15
        scavengingIntervalSeconds: 60
        clusterEnabled: false
    </argument>
</bean>
```

* **설계 의도**:
  * **순수 인메모리 극대화**: `sessionStore`를 완전히 생략하여 디스크/네트워크 I/O를 제로화하고 최고 처리량을 보장합니다. *(참고: 순수 인메모리 모드에서는 `DefaultSessionManager`가 `evictionIdleSeconds`와 `evictionIdleSecondsForNew`를 자동으로 `-1`로 고정하므로, 위 프로파일의 축출 시간 값은 추후 `FileSessionStore`나 `LettuceSessionStore`를 연동할 때 활성화됩니다.)*
  * **신속한 메모리 회수**: 5분(`maxIdleSeconds: 300`)의 짧은 유효 시간과 30초 신규 세션 정리로 힙 메모리 점유율을 항상 낮게 유지합니다.

#### 프로파일 4: 로컬 개발 및 테스트 환경 (Development & Testing)

개발자가 로컬 머신에서 기능을 개발하고 디버깅하는 환경입니다.

```xml
<bean class="com.aspectran.core.context.config.SessionManagerConfig">
    <argument>
        routeId: dev0
        maxActiveSessions: 100
        maxIdleSeconds: 3600
        evictionIdleSeconds: 1800
        maxIdleSecondsForNew: 300
        evictionIdleSecondsForNew: 180
        scavengingIntervalSeconds: 300
        clusterEnabled: false
    </argument>
</bean>
```

* **설계 의도**:
  * **개발 생산성**: 디버깅 중이나 코드 수정 중에 세션이 자주 끊기면 반복 로그인을 해야 하므로 유휴 시간을 1시간(`maxIdleSeconds: 3600`)으로 넉넉하게 설정합니다.
  * **재기동 복구**: `FileSessionStoreFactoryBean`을 함께 사용하여 서버를 재시작해도 로그인 상태가 그대로 유지되도록 합니다.

## 4. 분산 클러스터 환경에서의 고신뢰 스캐빈징 & 고아 세션 정리 아키텍처

다중 인스턴스가 로드밸런서(L4/L7) 뒤에서 클러스터로 묶여 동작할 때, 개별 노드의 로컬 캐시 수명 주기와 중앙 Redis 영속 스토어의 세션 수명 주기가 어긋나면서 발생할 수 있는 여러 난제(조기 만료 오삭제, 다중 노드 I/O 경합, 이벤트 중복 발행, 방치된 고아 세션 메모리 누수 등)를 완벽하게 해결하도록 정교한 4단계 고신뢰 스캐빈징 아키텍처를 제공합니다.

### 4.1. 로컬 캐시 비활성 축출 vs 스토어 세션 상태의 분리 (`Silent Eviction`)

* **문제 상황**: 클러스터 환경에서 사용자의 이전 요청이 노드 A에서 처리된 후 로컬 캐시에 적재되었으나, 이후 후속 요청들이 로드밸런서에 의해 노드 B로 라우팅되어 계속 활발히 사용 중일 수 있습니다. 이 상태에서 노드 A의 세션 비활성 타이머가 도래했을 때 무조건 `session.invalidate()`를 호출하면 Redis의 원본 세션까지 조기 삭제되어 다른 노드(노드 B)의 정상 사용자가 로그아웃되는 심각한 장애가 발생합니다.
* **해결 원리 (`checkActiveInStore`)**:
  * 노드 로컬에서 세션 비활성 타이머가 만료(`sessionInactivityTimerExpired`)되면, 즉시 무효화하지 않고 [`sessionCache.checkActiveInStore(session, now)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/AbstractSessionCache.java)를 호출하여 Redis 중앙 저장소의 실제 최종 접근 시각과 만료 여부를 사전 조회합니다.
  * **타 노드에서 활성 중인 경우**: Redis 상의 세션이 여전히 유효하고 활성 상태라면, 해당 세션은 노드 A의 힙 메모리에서만 조용히 축출(`SessionCache.evict()`, Silent Eviction)하며 `SessionListener.sessionEvicted()`만 통지합니다. 이 과정에서 Redis의 원본 세션 데이터와 세션 소멸 리스너 이벤트(`sessionDestroyed`)는 일체 건드리지 않습니다.
  * **저장소에서도 만료된 경우**: Redis 상에서도 비활성 유효 시간을 초과한 경우에만 비로소 정상적인 무효화(`session.invalidate()`) 및 소멸 통지 절차를 밟습니다.

```mermaid
flowchart TD
    A["로컬 비활성 타이머 만료<br/>(sessionInactivityTimerExpired)"] --> B{"스토어 활성 상태 검증<br/>(checkActiveInStore)"}
    B -- "타 노드에서 갱신되어 활성 중" --> C["로컬 캐시에서만 조용히 축출<br/>(SessionCache.evict / Silent Eviction)<br/>* 스토어 데이터 보존 & 리스너 미호출"]
    B -- "스토어에서도 만료/비활성" --> D["정상 무효화 파이프라인 가동<br/>(session.invalidate)"]
```

### 4.2. 이중화된 스캐빈징 파이프라인 (Local Candidates + Store Sweeper)

백그라운드 청소부(`HouseKeeper`)가 정기적으로 가동될 때, 로컬 캐시에 상주하는 세션과 어떤 노드의 캐시에도 존재하지 않는 스토어 전용(Store-Only) 만료 세션을 이원화하여 처리합니다.

```mermaid
sequenceDiagram
    autonumber
    participant HK as HouseKeeper
    participant SM as SessionManager
    participant SC as SessionCache
    participant SS as LettuceSessionStore (Redis)
    participant SL as SessionListener

    HK->>SM: scavenge(scavengingInterval)
    SM->>SC: 1. checkExpiration(candidates) [로컬 캐시 + 스토어 검사 위임]
    SC->>SS: 2. getExpired(candidates) [스토어 전용 만료 세션 수집]
    activate SS
    SS->>SS: SET expiryIndexKey:scavenge-lock NX EX (분산 락 선점 시도)
    alt 락 획득 성공 (단일 마스터 노드)
        SS->>SS: ZRANGEBYSCORE expiryIndexKey 0 (now - gracePeriod)
        SS-->>SC: 로컬 후보 + 스토어 전용 만료 세션 합집합 반환
    else 락 획득 실패 (타 노드 선점)
        SS-->>SC: 로컬 후보 세션만 반환 (스토어 스윕 스킵)
    end
    deactivate SS
    SC-->>SM: 최종 만료 대상 세션 목록 반환
    loop 수집된 만료 세션 무효화
        SM->>SS: 3. invalidate() -> delete() -> c.del(sessionKey) (원자적 삭제)
        alt 삭제 성공 (DEL == 1)
            SM->>SL: 4. sessionDestroyed(session) (정확히 1회 이벤트 통지)
        else 이미 타 노드가 삭제함 (DEL == 0)
            SM-->>SM: 리스너 통지 스킵
        end
    end
```

1. **1단계: 로컬 캐시 후보군 판별 (`sessionCache.checkExpiration(candidates)`)**:
   * `HouseKeeper`가 `SessionManager.scavenge()`를 호출하면, 세션 매니저는 자신의 로컬 메모리 캐시에서 수집한 만료 후보군을 `SessionCache.checkExpiration(candidates)`에 전달해 검증합니다.
   * 로컬 검증 과정에서는 외부 Redis 네트워크 락 획득 여부와 상관없이 각 노드가 독립적으로 자신의 유휴 캐시를 신속하게 정리합니다.
2. **2단계: 스토어 전용 만료 세션 스윕 (`sessionStore.getExpired()`) & `scavenge-lock` 분산 락**:
   * `SessionCache.checkExpiration()` 내부에서 `SessionStore.getExpired()`를 호출하여, 모든 노드의 메모리 캐시에서 이미 축출되었으나 Redis에만 남아있는 만료 세션을 수거합니다.
   * 클러스터 내 수십~수백 대의 노드가 동시에 Redis ZSET 만료 인덱스를 중복 조회하고 동일 세션들을 반복 로드하는 극심한 네트워크 I/O 경합을 방지하기 위해 **분산 락(`expiryIndexKey + ":scavenge-lock"`)을 선점한 단 1개의 노드만 ZSET 스윕을 수행**합니다.
   * 락을 획득하지 못한 노드는 불필요한 Redis ZSET 조회를 안전하게 건너뛰고 자신의 로컬 후보군 정리만 신속히 완료합니다.

### 4.3. 원자적 스토어 삭제 및 정확히 1회 소멸 이벤트 보장 (Exactly-Once Listener Notification)

* 만료 세션에 대해 `session.invalidate()`가 실행되면 세션 스토어의 `delete()`를 호출하여 Redis에서 해당 세션 키를 삭제합니다.
* Redis의 단일 커맨드 원자성(`DEL sessionKey`)에 의해 실제로 키를 삭제하는 데 성공한 단 1개의 노드만 `deletedInStore = true`를 반환받습니다.
* 세션 관리자는 오직 `deletedInStore == true`인 노드에서만 `SessionListener.sessionDestroyed()` 이벤트를 발행합니다.
* 이를 통해 클러스터 내 다중 노드가 동일 세션의 만료를 동시에 감지하더라도, 사용자 로그아웃 감사 로그 기록이나 세션 소멸 후속 로직이 **중복 실행되지 않고 클러스터 전체에서 정확히 1회만 실행**됩니다.

### 4.4. 장기 방치 고아 세션 물리적 청소 (`doCleanOrphans` & `clean-lock`)

* **고아 세션 발생 원인**: 서버 프로세스의 갑작스러운 비정상 강제 종료(OOM-Killer, 하드웨어 장애, 전원 차단 등)나 네트워크 단절로 인해 정상적인 스캐빈징 수명 주기에서 누락된 세션이 ZSET 만료 인덱스에 잔류할 수 있습니다.
* **안전한 물리 청소 (`doCleanOrphans`)**:
  * 스캐빈징 주기(`scavengingInterval`)의 10배에 해당하는 임계치(`now - scavengingInterval * 10L`, 예: 기본 스캐빈징 주기 `HouseKeeper.DEFAULT_SCAVENGING_INTERVAL = 600초` 기준 `now - 100분`, `scavengingIntervalSeconds: 60` 기준 `now - 10분`)를 초과하여 방치된 고아 세션들을 주기적으로 감지합니다.
  * 별도의 분산 락인 `expiryIndexKey + ":clean-lock"`(TTL: `Math.max(60, gracePeriodSecs)`초)을 선점한 단일 노드가 리스너 이벤트 호출 없이 Redis `c.del()` 및 `zremrangebyscore()`를 통해 일괄 물리 삭제합니다.
* **락 분리를 통한 동시성 최적화**:
  * 스토어 전용 세션 스윕 락(`scavenge-lock`)과 고아 세션 청소 락(`clean-lock`)이 분리되어 있으므로, 통상적인 1~2분 단위 세션 스캐빈징과 장기 고아 세션 청소 작업이 서로를 블로킹하지 않고 독립적으로 안전하게 병렬 가동됩니다.

## 5. 비영속 세션 속성 제어: `NonPersistent` & `NonPersistentValue`

분산 환경에서 세션을 Redis나 파일 저장소에 영속화(직렬화)할 때, 네트워크 소켓, 데이터베이스 커넥션, 대용량 버퍼와 같이 직렬화가 불가능하거나 외부 저장이 부적절한 객체가 포함되어 있으면 직렬화 예외가 발생하거나 네트워크 대역폭이 낭비됩니다.

Aspectran은 이러한 임시 데이터가 세션 캐시(로컬 힙 메모리)에는 유지되면서도 영속 스토어에는 저장되지 않도록 하는 **타입 안전한 비영속(Non-persistent) 제어 메커니즘**을 제공합니다.

### 5.1. 마커 인터페이스 (`NonPersistent`)

세션 속성으로 저장할 커스텀 도메인 객체가 [`NonPersistent`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/NonPersistent.java) 인터페이스를 구현하도록 선언하면, `SessionData` 직렬화 시 자동으로 저장 대상에서 제외됩니다.

```java
package com.aspectran.example;

import com.aspectran.core.component.session.NonPersistent;

/**
 * 힙 메모리 세션에는 유지되지만 Redis나 파일 저장소로는 전송/저장되지 않는 임시 데이터
 */
public class TemporarySecurityContext implements NonPersistent {

    private String temporaryToken;
    private Object activeConnection;

    public String getTemporaryToken() {
        return temporaryToken;
    }

    public void setTemporaryToken(String temporaryToken) {
        this.temporaryToken = temporaryToken;
    }

    public Object getActiveConnection() {
        return activeConnection;
    }

    public void setActiveConnection(Object activeConnection) {
        this.activeConnection = activeConnection;
    }

}
```

### 5.2. 래퍼 클래스 유틸리티 (`NonPersistentValue`)

서드파티 라이브러리 객체나 프레임워크 내부 리소스(예: Netty `Channel`, Undertow 내부 속성 등)처럼 **소스코드를 직접 수정하여 `NonPersistent`를 구현할 수 없는 경우**, [`NonPersistentValue`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/NonPersistentValue.java) 래퍼를 사용하여 손쉽게 비영속 속성으로 등록할 수 있습니다.

```java
import com.aspectran.core.component.session.NonPersistentValue;
import com.aspectran.core.component.session.Session;

// 1. 세션에 비영속 객체 저장
Object rawResource = getNativeConnection();
session.setAttribute("runtimeResource", NonPersistentValue.wrap(rawResource));

// 2. 세션에서 객체 조회 및 언래핑
Object retrieved = session.getAttribute("runtimeResource");
Connection conn = NonPersistentValue.unwrap(retrieved);
```

### 5.3. 비영속 속성 적용 대상 및 동작 원리

* **주요 적용 대상**:
  * 직렬화 불가능한 런타임 리소스 (`Socket`, `Connection`, `Thread`, `Channel`)
  * 민감한 일회성 보안 인증 토큰 (외부 스토리지 노출 방지)
  * 용량이 매우 큰 임시 렌더링 캐시 데이터 (Redis 직렬화/네트워크 전송 비용 절감)
* **동작 원리**:
  * `SessionData.serialize()` 수행 시 각 속성 값에 대해 `instanceof NonPersistent` 검사를 수행합니다.
  * `NonPersistent`를 구현한 객체(또는 `NonPersistentValue`로 래핑된 객체)는 직렬화 스트림에 기록되지 않고 스킵됩니다.
  * 로컬 메모리의 세션 캐시에는 원본 인스턴스가 그대로 보존되므로, 동일 요청이나 동일 노드 내에서는 제약 없이 빠르게 접근할 수 있습니다.

## 6. 실행 환경별 세션 구성 실전 가이드

Aspectran Session Manager의 가장 강력한 장점은 동일한 세션 라이프사이클 엔진을 기반으로, 실행 대상 인프라에 맞춰 최적화된 바인딩 구성을 손쉽게 적용할 수 있다는 점입니다.

### 6.1. Standalone / Shell / Daemon 환경 구성

웹 컨테이너가 없는 CLI 쉘 콘솔이나 백그라운드 데몬 프로세스에서도 사용자 로그인 상태나 작업 컨텍스트를 유지하기 위해 세션을 활용합니다. `aspectran-config.apon`에 직접 선언합니다.

`/app/config/aspectran-config.apon`:
```apon
shell: {
    session: {
        routeId: shell
        maxActiveSessions: 1
        maxIdleSeconds: 1800
        scavengingIntervalSeconds: 600
        fileStore: {
            storeDir: /work/_sessions/shell
            gracePeriodSeconds: 60
            savePeriodSeconds: 0
        }
        enabled: true
    }
}
daemon: {
    session: {
        enabled: true
    }
}
```
> *[`ShellConfig`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/config/ShellConfig.java)뿐 아니라 [`DaemonConfig`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/config/DaemonConfig.java) 역시 `daemon: { session: { ... } }` 블록으로 동일한 세션 설정을 지원합니다.*

### 6.2. Aspectow Enterprise 환경 구성 (Undertow 서블릿 바인딩)

Aspectow Enterprise에서는 [`TowSessionManager`](https://github.com/aspectran/aspectran/blob/master/with-undertow/src/main/java/com/aspectran/undertow/server/session/TowSessionManager.java)를 통해 서블릿 스펙(`io.undertow.server.session.SessionManager`)과 Aspectran 코어 세션 엔진을 브릿징합니다.

`/app/config/server/undertow/tow-context-root.xml`:
```xml
<environment>
    <property name="tow.context.root.name">root</property>
</environment>

<!-- 서블릿 웹 컨텍스트 정의 -->
<bean id="tow.context.root.servletContext"
      class="com.aspectran.undertow.server.servlet.TowServletContext"
      scope="prototype">
    <property name="deploymentName">%{tow.context.root.name}</property>
    <property name="contextPath">/</property>

    <!-- 서블릿 세션 관리자 바인딩 -->
    <property name="sessionManager">#{tow.context.root.sessionManager}</property>

    <!-- 서블릿 표준 세션 쿠키 정책 정의 (Undertow ServletSessionConfig) -->
    <property name="servletSessionConfig">
        <bean class="io.undertow.servlet.api.ServletSessionConfig">
            <property name="sessionTrackingModes" type="set">
                <value>#{class:jakarta.servlet.SessionTrackingMode^COOKIE}</value>
            </property>
            <property name="name">JSESSIONID</property>
            <property name="path">/</property>
            <property name="domain">.aspectran.com</property>
            <property name="httpOnly" valueType="boolean">true</property>
            <property name="secure" valueType="boolean">false</property>
        </bean>
    </property>
</bean>

<!-- Undertow 세션 관리자 및 저장소 프로파일 분기 -->
<bean id="tow.context.root.sessionManager"
      class="com.aspectran.undertow.server.session.TowSessionManager"
      scope="prototype">
    <property name="sessionManagerConfig">
        <bean class="com.aspectran.core.context.config.SessionManagerConfig">
            <argument>
                routeId: %{system:aspectow.node.route}
                maxActiveSessions: 10000
                maxIdleSeconds: 1800
                evictionIdleSeconds: 900
                maxIdleSecondsForNew: 60
                evictionIdleSecondsForNew: 30
                scavengingIntervalSeconds: 90
                clusterEnabled: false
            </argument>
        </bean>
    </property>

    <!-- 로컬 개발 환경: 파일 기반 세션 저장소 -->
    <properties profile="!prod">
        <item name="sessionStore">
            <bean class="com.aspectran.core.component.session.FileSessionStoreFactoryBean">
                <property name="storeDir">%{system:aspectran.workPath:/work}/_sessions/%{tow.context.root.name}</property>
                <property name="gracePeriodSecs" valueType="int">30</property>
            </bean>
        </item>
    </properties>

    <!-- 운영 환경: 고가용성 Redis 분산 세션 스토어 (단일/센티넬) -->
    <properties profile="prod">
        <item name="sessionStore">
            <bean class="com.aspectran.core.component.session.redis.lettuce.DefaultLettuceSessionStoreFactoryBean">
                <property name="poolConfig">
                    <bean class="com.aspectran.core.component.session.redis.lettuce.RedisConnectionPoolConfig">
                        <property name="uri">%{system:redis.uri}/10</property>
                    </bean>
                </property>
            </bean>
        </item>
    </properties>

    <!-- 참고: Redis Cluster 토폴로지 구성 시 ClusterLettuceSessionStoreFactoryBean 사용 -->
    <properties profile="prod-cluster">
        <item name="sessionStore">
            <bean class="com.aspectran.core.component.session.redis.lettuce.cluster.ClusterLettuceSessionStoreFactoryBean">
                <property name="poolConfig">
                    <bean class="com.aspectran.core.component.session.redis.lettuce.cluster.RedisClusterConnectionPoolConfig">
                        <property name="uri">redis://127.0.0.1:6379,127.0.0.1:6380,127.0.0.1:6381</property>
                    </bean>
                </property>
            </bean>
        </item>
    </properties>
</bean>
```

#### 서블릿/JSP 환경의 지연 세션 평가 메커니즘 (Lazy Session Evaluation)

전통적인 서블릿 웹 애플리케이션 및 JSP를 뷰 템플릿으로 사용하는 환경(예: JPetStore 등)에서는, 백엔드 비즈니스 로직이 완전히 무상태로 유지되더라도 뷰 렌더링 시점에 세션이 강제 발급되는 구조적 딜레마가 존재했습니다:

* **JSP 표준 사양의 세션 기본 활성화 (`session="true"`)**:
  * Jakarta Servlet 및 JSP 사양에 따라 모든 JSP 페이지는 별도로 `<%@ page session="false" %>`를 명시하지 않는 한 `<%@ page session="true" %>`가 기본 적용됩니다.
  * JSP 서블릿 컴파일러(Jasper 등)는 컴파일 시 내장 객체(Implicit Object)인 `session` 변수를 바인딩하기 위해 서블릿 서비스 루틴 시작부에 반드시 `session = request.getSession(true);` 코드를 삽입합니다.
  * 만약 이를 막고자 `<%@ page session="false" %>`를 선언하면 JSP 내에서 `session` 내장 변수 선언 자체가 제거되므로, 비즈니스 로직(로그인, 장바구니 등)에서 동적으로 생성한 세션을 JSP에서 참조할 수 없게 되는 치명적인 결함이 발생합니다.
* **`ActivityRequestWrapper`와 `LazyHttpSession`을 통한 해결**:
  * Aspectran의 웹 서블릿 계층은 이 문제를 근본적으로 해결하기 위해 [`ActivityRequestWrapper`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/activity/ActivityRequestWrapper.java)와 [`LazyHttpSession`](https://github.com/aspectran/aspectran/blob/master/web-servlet/src/main/java/com/aspectran/web/servlet/activity/LazyHttpSession.java)을 제공합니다.
  * `request.getSession(true)`가 호출되더라도 실제 컨테이너 세션을 즉시 생성하지 않고 가상 세션 래퍼인 `LazyHttpSession`을 반환합니다.
  * **읽기 연산 (Pure Read)**: `getAttribute()`, `getAttributeNames()`, `getId()` 등 세션 상태를 변경하지 않는 조회 연산은 실제 세션을 생성하지 않고 `null` 또는 빈 값을 반환하여 물리적 세션 생성을 유보합니다.
  * **쓰기 연산 (State-Changing Write)**: 비즈니스 로직에서 `setAttribute(name, value)`(단, `value != null`)나 `setMaxInactiveInterval()`을 호출하여 실제 상태를 변경할 때만 비로소 원본 컨테이너 세션을 생성(`getRealSession(true)`)하여 속성을 저장하고 응답 헤더에 `Set-Cookie: JSESSIONID=...`를 발행합니다.
  * **JSTL 내부 속성 예외 처리**: `<fmt:formatNumber>`, `<fmt:setLocale>` 같은 JSTL 태그가 내부적으로 기록하는 `jakarta.servlet.jsp.jstl.*` 네임스페이스 속성은 기존 실제 세션이 없을 때 세션을 새로 만들지 않고 무시하도록 구현되어 있어, JSTL 렌더링만으로 세션이 조기 생성되는 문제까지 차단합니다.
* **투명한 무상태성 보장 (Zero-Touch Statelessness)**:
  * JSP 파일 수백 개에 `<%@ page session="false" %>`를 추가할 필요가 전혀 없으며, JSP 뷰를 사용하는 애플리케이션에서도 단순 페이지 조회 및 검색 봇 요청 시 **세션 생성 0바이트(서버 메모리 및 스토어 부하 제로)**를 완벽하게 보장합니다.

### 6.3. Aspectow Edge 환경 구성 (Netty 논-서블릿 바인딩)

Aspectow Edge에서는 서블릿 컨테이너 오버헤드를 배제하고 Netty 채널 파이프라인에서 직접 가동되는 [`NettySessionManager`](https://github.com/aspectran/aspectran/blob/master/with-netty/src/main/java/com/aspectran/netty/server/session/NettySessionManager.java)와 [`NettySessionConfig`](https://github.com/aspectran/aspectran/blob/master/with-netty/src/main/java/com/aspectran/netty/server/session/NettySessionConfig.java)를 사용합니다.

`/app/config/server/netty/netty-context-root.xml`:
```xml
<environment>
    <property name="netty.context.root.name">root</property>
</environment>

<!-- Netty 컨텍스트 정의 -->
<bean id="netty.context.root"
      class="com.aspectran.netty.server.NettyContext"
      scope="prototype">
    <property name="contextPath">/</property>

    <!-- Netty 경량 세션 관리자 바인딩 -->
    <property name="sessionManager">#{netty.context.root.sessionManager}</property>
</bean>

<!-- Netty 세션 관리자 설정 -->
<bean id="netty.context.root.sessionManager"
      class="com.aspectran.netty.server.session.NettySessionManager"
      scope="prototype">
    <!-- Netty HTTP 세션 쿠키 정책 (NettyContext 또는 NettySessionManager 중 한 곳에 주입 가능) -->
    <property name="sessionConfig">
        <bean class="com.aspectran.netty.server.session.NettySessionConfig">
            <property name="cookieName">JSESSIONID</property>
            <property name="cookiePath">/</property>
            <property name="cookieDomain">.aspectran.com</property>
            <property name="httpOnly" valueType="boolean">true</property>
            <property name="secure" valueType="boolean">false</property>
            <property name="sameSite">Lax</property>
            <property name="maxAge" valueType="int">-1</property>
        </bean>
    </property>

    <!-- 세션 생명주기 및 클러스터 정책 -->
    <property name="sessionManagerConfig">
        <bean class="com.aspectran.core.context.config.SessionManagerConfig">
            <argument>
                routeId: %{system:aspectow.node.route}
                maxActiveSessions: 50000
                maxIdleSeconds: 1800
                evictionIdleSeconds: 600
                maxIdleSecondsForNew: 60
                evictionIdleSecondsForNew: 30
                scavengingIntervalSeconds: 60
                clusterEnabled: false
            </argument>
        </bean>
    </property>

    <!-- 로컬 개발 환경: 파일 세션 스토어 -->
    <properties profile="!prod">
        <item name="sessionStore">
            <bean class="com.aspectran.core.component.session.FileSessionStoreFactoryBean">
                <property name="storeDir">%{system:aspectran.workPath:/work}/_sessions/%{netty.context.root.name}</property>
                <property name="gracePeriodSecs" valueType="int">30</property>
            </bean>
        </item>
    </properties>

    <!-- 운영 환경: 고가용성 Redis 분산 클러스터링 -->
    <properties profile="prod">
        <item name="sessionStore">
            <bean class="com.aspectran.core.component.session.redis.lettuce.DefaultLettuceSessionStoreFactoryBean">
                <property name="poolConfig">
                    <bean class="com.aspectran.core.component.session.redis.lettuce.RedisConnectionPoolConfig">
                        <property name="uri">%{system:redis.uri}/10</property>
                    </bean>
                </property>
            </bean>
        </item>
    </properties>
</bean>
```

#### `NettySessionConfig` 쿠키 설정 파라미터

* **`cookieName`**: 세션 식별 쿠키 이름 (기본값: `JSESSIONID`)
* **`cookiePath`**: 세션 쿠키 유효 경로 (기본값: `/`, `null`로 명시 시 컨텍스트의 `displayContextPath`로 자동 보정됨)
* **`cookieDomain`**: 서브도메인 간 공유를 위한 도메인 범위 (예: `.example.com`)
* **`httpOnly`**: JavaScript의 `document.cookie` 접근을 차단하여 XSS 공격 방어 (기본값: `true`)
* **`secure`**: HTTPS 암호화 채널에서만 전송되도록 제어 (운영 환경 권장: `true`)
* **`sameSite`**: CSRF 공격 방어를 위한 SameSite 정책 (`Strict`, `Lax`, `None` 지원, 기본값: `Lax`)
* **`maxAge`**: 쿠키 생존 시간(초). 기본값 `-1`은 브라우저 종료 시 삭제되는 세션 쿠키 동작을 의미

### 6.4. 참고: Jetty 서블릿 환경 (`with-jetty`)

내장 Jetty 서버 모듈(`with-jetty`)에서는 Aspectran 코어의 `DefaultSessionManager` 대신 Jetty 자체 세션 엔진(`SessionHandler` / `DefaultSessionCache`)을 확장한 [`JettySessionHandler`](https://github.com/aspectran/aspectran/blob/master/with-jetty/src/main/java/com/aspectran/jetty/server/session/JettySessionHandler.java)와 [`JettyFileSessionDataStoreFactory`](https://github.com/aspectran/aspectran/blob/master/with-jetty/src/main/java/com/aspectran/jetty/server/session/JettyFileSessionDataStoreFactory.java)를 사용합니다. `JettySessionHandler` 역시 URL 기반 `;jsessionid=` 추적 파라미터를 기본적으로 비활성화(`setUsingUriParameters(false)`)하며, 서블릿 계층의 `LazyHttpSession` 지연 세션 평가는 동일하게 동작합니다.

## 7. 세션 생명주기 이벤트 리스너

세션의 생성, 소멸, 속성 변경 시 감사 로그 기록이나 접속자 수 통계를 집계하기 위해 세션 리스너를 등록할 수 있습니다.

### 7.1. 세션 리스너 구현

```java
package com.aspectran.example.listener;

import com.aspectran.core.component.session.Session;
import com.aspectran.core.component.session.SessionListener;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class UserSessionTrackingListener implements SessionListener {

    private static final Logger logger = LoggerFactory.getLogger(UserSessionTrackingListener.class);

    @Override
    public void sessionCreated(Session session) {
        logger.info("New session created: id={}", session.getId());
    }

    @Override
    public void sessionDestroyed(Session session) {
        logger.info("Session destroyed: id={}, lastAccessed={}", session.getId(), session.getLastAccessedTime());
    }

}
```

[`SessionListener`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/SessionListener.java) 인터페이스는 모두 `default` 메서드로 제공되므로 필요한 콜백만 선택적으로 오버라이드할 수 있습니다:

* `sessionCreated(Session session)`: 세션이 생성될 때 호출
* `sessionDestroyed(Session session)`: 세션이 무효화되어 파괴되기 직전에 호출
* `sessionEvicted(Session session)`: 세션이 메모리 캐시에서 축출될 때 호출
* `sessionResided(Session session)`: 임시 상주 세션 또는 스토어 세션이 캐시에 정착/복원될 때 호출
* `attributeAdded(Session session, String name, Object value)`: 세션 속성이 새로 추가될 때 호출
* `attributeUpdated(Session session, String name, Object newValue, Object oldValue)`: 기존 세션 속성이 변경될 때 호출
* `attributeRemoved(Session session, String name, Object oldValue)`: 세션 속성이 제거될 때 호출
* `sessionIdChanged(Session session, String oldSessionId)`: `changeSessionId()`로 세션 ID가 변경될 때 호출

### 7.2. 세션 리스너 등록 방법

Aspectran에서는 애플리케이션의 아키텍처와 요구사항에 맞춰 세션 리스너를 등록할 수 있도록 **두 가지 표준 등록 방식**을 제공합니다.

#### 방식 1: `DefaultSessionListenerRegistration` 빈을 이용한 간편 등록

[`SessionListenerRegistration`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/SessionListenerRegistration.java) 인터페이스의 표준 구현체인 [`DefaultSessionListenerRegistration`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/DefaultSessionListenerRegistration.java)을 Bean으로 선언하여 사용하는 선언적 등록 방식입니다.

* **동작 원리**:
  * 내장 WAS 서버 빈 ID(예: `tow.server`, `netty.server`) 및 기본 대상 컨텍스트 이름/경로(`root`, `/` 등)를 미리 지정하여 초기화할 수 있습니다.
  * 서버 빈 ID를 생략하면 BeanRegistry 내에 등록된 유일한 [`SessionManagerProvider`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/SessionManagerProvider.java) 빈(Undertow의 `TowServer` 또는 Netty의 `NettyServer`)을 **자동 감지(Auto-detect)**하여 바인딩합니다.
  * `nameOrPath`가 `null`, `""`, `"/"`, `"root"`인 경우 루트 컨텍스트 또는 단일 배포 컨텍스트의 `SessionManager`를 자동으로 해석하여 유연하게 연결합니다.

* **XML Bean 정의 (`support.xml`)**:

```xml
<!-- 1. 특정 서버 ID와 기본 컨텍스트(root)를 지정하여 선언 -->
<bean id="sessionListenerRegistration"
      class="com.aspectran.core.component.session.DefaultSessionListenerRegistration"
      lazyInit="true">
    <argument>netty.server</argument>
    <argument>root</argument>
</bean>

<!-- 2. 서버 ID 없이 SessionManagerProvider를 자동 감지하도록 선언 -->
<bean id="sessionListenerRegistration"
      class="com.aspectran.core.component.session.DefaultSessionListenerRegistration"
      lazyInit="true"/>
```

* **자바 코드에서의 리스너 등록 및 해제**:

```java
package com.aspectran.example.support;

import com.aspectran.core.component.bean.annotation.Autowired;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.ability.InitializableBean;
import com.aspectran.core.component.bean.ability.DisposableBean;
import com.aspectran.core.component.session.DefaultSessionListenerRegistration;
import com.aspectran.core.component.session.SessionListener;
import com.aspectran.example.listener.UserSessionTrackingListener;

@Component
public class SessionListenerManager implements InitializableBean, DisposableBean {

    private final DefaultSessionListenerRegistration registration;

    private final SessionListener trackingListener = new UserSessionTrackingListener();

    @Autowired
    public SessionListenerManager(DefaultSessionListenerRegistration registration) {
        this.registration = registration;
    }

    @Override
    public void initialize() {
        // 기본 지정된 컨텍스트(root)에 리스너 등록
        registration.register(trackingListener);

        // 특정 컨텍스트(예: "admin")를 지정하여 등록할 수도 있음 (컨텍스트 이름 및 경로 모두 지원)
        // registration.register(trackingListener, "admin");
    }

    @Override
    public void destroy() {
        // 리스너 등록 해제
        registration.remove(trackingListener);
    }

}
```

#### 방식 2: `SessionManagerProvider` 또는 `SessionManager` 빈을 통한 직접 등록

서버 빈 자체(`SessionManagerProvider`) 또는 개별 컨텍스트의 `SessionManager` 인스턴스를 직접 주입받아 리스너를 동적으로 등록하는 프로그래밍 방식입니다.

* **동작 원리**:
  * Undertow의 `TowServer`와 Netty의 `NettyServer`는 모두 [`SessionManagerProvider`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/SessionManagerProvider.java) 인터페이스를 구현하고 있습니다.
  * 서버 빈으로부터 `server.getSessionManager()` 또는 `server.getSessionManager(contextNameOrPath)`를 호출하여 대상 [`SessionManager`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/SessionManager.java)를 획득한 후 `addSessionListener(listener)`를 직접 호출합니다.
  * 세션 관리자 인스턴스를 이미 확보한 상태라면 별도의 `SessionListenerRegistration` 빈을 거치지 않고 가장 직관적이고 빠르게 리스너를 부착할 수 있습니다.

* **자바 컴포넌트 직접 등록 예시**:

```java
package com.aspectran.example.support;

import com.aspectran.core.component.bean.annotation.Autowired;
import com.aspectran.core.component.bean.annotation.Component;
import com.aspectran.core.component.bean.ability.InitializableBean;
import com.aspectran.core.component.bean.ability.DisposableBean;
import com.aspectran.core.component.session.SessionListener;
import com.aspectran.core.component.session.SessionManager;
import com.aspectran.core.component.session.SessionManagerProvider;
import com.aspectran.example.listener.UserSessionTrackingListener;

@Component
public class DirectSessionListenerRegistrar implements InitializableBean, DisposableBean {

    private final SessionManagerProvider sessionManagerProvider;

    private final SessionListener trackingListener = new UserSessionTrackingListener();

    @Autowired
    public DirectSessionListenerRegistrar(SessionManagerProvider sessionManagerProvider) {
        this.sessionManagerProvider = sessionManagerProvider;
    }

    @Override
    public void initialize() {
        // 루트 컨텍스트의 SessionManager 획득 후 리스너 직접 등록
        SessionManager sessionManager = sessionManagerProvider.getSessionManager();
        if (sessionManager != null) {
            sessionManager.addSessionListener(trackingListener);
        }

        // 특정 컨텍스트(예: "console")의 SessionManager에 등록하는 경우:
        // SessionManager consoleSessionManager = sessionManagerProvider.getSessionManager("console");
        // if (consoleSessionManager != null) {
        //     consoleSessionManager.addSessionListener(trackingListener);
        // }
    }

    @Override
    public void destroy() {
        SessionManager sessionManager = sessionManagerProvider.getSessionManager();
        if (sessionManager != null) {
            sessionManager.removeSessionListener(trackingListener);
        }
    }

}
```

### 7.3. 세션 리스너 및 활성 세션 순회 시 동시성 주의사항

대규모 트래픽이나 봇/크롤러 유입으로 인해 수천 개의 세션이 동시에 생성되거나 만료(`invalidate`)되는 환경에서는, `SessionListener` 콜백이나 활성 세션 순회 API(`forEachActiveSession`)를 사용할 때 **스레드 락 경합 및 데드락(Deadlock)을 방지하기 위한 내부 동작 원리와 주의사항**을 반드시 숙지해야 합니다.

#### 1) `SessionListener` 콜백은 세션 락(`AutoLock`) 보유 상태에서 실행됨

* `sessionDestroyed`, `sessionEvicted`, `sessionResided`, `attributeAdded`, `attributeUpdated`, `attributeRemoved` 등 대부분의 `SessionListener` 이벤트 콜백은 **해당 세션 객체(`ManagedSession`)의 내부 락을 획득한 상태에서 동기적으로 호출**됩니다.
* 특히 백그라운드 만료 타이머(`SessionInactivityTimer`)는 단일 스레드 스케줄러(`SessionScheduler`)에서 동작하므로, 리스너 내부에서 시간이 오래 걸리는 블로킹 I/O를 수행하거나 외부 `synchronized` 모니터 락을 대기하면 전체 세션 스케줄러와 클라이언트 요청 스레드가 연쇄적으로 블로킹될 수 있습니다.
* **권장 수칙**:
  * 리스너 콜백 내부에서는 무거운 동기화 블록(`synchronized`) 진입이나 다른 세션의 락을 직접 획득하는 작업을 피해야 합니다.
  * 리스너 내부에서 집계가 필요한 경우 `AtomicBoolean.compareAndSet()` 등을 활용한 논블로킹(Non-blocking) 가드 패턴을 사용하여, 이미 다른 스레드가 집계 중이면 대기하지 않고 캐시된 값을 즉시 반환하도록 구현하십시오.

#### 2) `forEachActiveSession()`과 `SessionSnapshot`을 활용한 안전한 조회

* `SessionManager.forEachActiveSession(Consumer<Session>)`은 메모리 캐시에 상주하는 활성 세션들을 순회하며 작업을 수행합니다.
* **논블로킹 `tryLock()` 기반 데드락 방지**:
  * `DefaultSessionCache.forEachActiveSession()`은 개별 세션에 접근할 때 블로킹 `lock()` 대신 **`tryLock()`**을 사용합니다.
  * 현재 다른 스레드에 의해 무효화(`invalidate`), 축출(`evict`), 또는 요청 처리 중이어서 락이 점유된(Busy) 세션은 대기하지 않고 즉시 건너뜁니다(Best-effort 스캔).
  * 이 설계 덕분에 한 세션의 리스너 콜백(세션 A 락 보유) 도중에 `forEachActiveSession()`이 호출되고 동시에 다른 스레드에서 반대 순서로 세션이 무효화되더라도 **락 순서 역전(Lock-Order Inversion)에 의한 데드락이 원천적으로 발생하지 않습니다.**
* **스냅샷(`SessionSnapshot`) 선추출 후처리 패턴**:
  * `forEachActiveSession()`에 전달된 `Consumer` 액션은 방문 중인 세션의 락을 쥔 상태에서 실행됩니다.
  * 따라서 루프 내부에서는 [`session.getSnapshot()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/component/session/SessionSnapshot.java)만 호출하여 불변(Read-only) 스냅샷 객체만 빠르게 수집하고, 사용자명 해석(Reflection/Bean 프로퍼티 조회)이나 JSON 직렬화 같은 후속 처리는 **루프 바깥(세션 락 해제 이후)**에서 수행하는 것이 권장됩니다.

```java
// 권장 패턴: 루프 안에서는 SessionSnapshot만 수집하고, 무거운 처리는 락 해제 후 수행
List<SessionSnapshot> snapshots = new ArrayList<>();
sessionManager.forEachActiveSession(session -> {
    SessionSnapshot snapshot = session.getSnapshot();
    if (snapshot != null) {
        snapshots.add(snapshot);
    }
});

for (SessionSnapshot snapshot : snapshots) {
    if (!snapshot.isTempResident()) {
        // 세션 락이 이미 해제된 상태이므로 안전하게 속성 조회 및 직렬화 수행
        String username = resolveUsername(snapshot);
    }
}
```

#### 3) 임시 세션(`isTempResident()`) 필터링을 통한 불필요한 집계 생략

* `maxIdleSecondsForNew`가 설정된 환경에서 처음 생성된 신규 세션은 두 번째 요청이 들어와 일반 세션으로 승격(`sessionResided`)되기 전까지 **임시 상주 세션(`session.isTempResident() == true`)** 상태를 가집니다.
* 이러한 임시 세션이 한 번의 요청만 남기고 만료되어 파괴(`sessionDestroyed`)되거나 캐시에서 축출(`sessionEvicted`)될 때도 `session.isTempResident()`는 여전히 `true`를 유지합니다.
* 따라서 실사용 접속자 수(Active Users) 등을 계산하는 리스너에서는 `if (!session.isTempResident())` 조건으로 임시 세션 이벤트를 필터링하면, 크롤러나 봇이 대량의 일회성 세션을 생성·만료시킬 때 발생하는 불필요한 전체 세션 스캔 부하를 완벽하게 제거할 수 있습니다.

## 8. 다중 컨텍스트 환경에서의 세션 격리 전략

Aspectow 서버 아키텍처의 강력한 보안 특징 중 하나는 **다중 컨텍스트 세션 완전 격리**입니다.

* **격리 원리**: 단일 서버 인스턴스 내에서 일반 사용자가 접속하는 메인 서비스 컨텍스트(`/`)와 운영진이 접속하는 관리자 관제 컨텍스트(`/console`)는 서로 다른 독립된 `SessionManager` 인스턴스를 소유합니다.
* **보안성**: 관리자 콘솔에서 로그인하여 생성된 세션 ID와 인증 정보는 메인 서비스 컨텍스트와 메모리 캐시 및 스토리지(별도 파일 디렉터리, 별도 Redis DB 번호 또는 `expiryIndexKey` 분리) 수준에서 완전히 격리됩니다. 메인 웹 애플리케이션의 세션 탈취 취약점이 관리자 권한 탈취로 전이되지 않습니다.
* **도메인 공유 패턴**: 필요에 따라 동일 호스트 또는 서브도메인 간 SSO(Single Sign-On)가 요구될 경우, 컨텍스트 간 쿠키 도메인(Undertow `domain` / Netty `cookieDomain`) 및 `path`를 일치시키고 동일한 Redis DB/`expiryIndexKey`를 바라보도록 `SessionStore`를 구성(`clusterEnabled: true`)하여 도메인 단위로 세션을 공유할 수 있습니다.

## 9. 코드 레벨의 일관된 세션 조작 (Session API)

비즈니스 로직(Translet 액션, 컨트롤러, 서비스 Bean) 및 가로채기 컴포넌트(Advice, Filter 등) 내부에서는 서블릿 API(`HttpServletRequest`, `HttpSession`)나 Netty 네이티브 객체에 종속되지 않고, Aspectran이 제공하는 통합 [`SessionAdapter`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/adapter/SessionAdapter.java) 인터페이스를 통해 세션을 다룹니다.

### 9.1. 기본 세션 조작 예제

```java
package com.aspectran.example.action;

import com.aspectran.core.activity.Translet;
import com.aspectran.core.adapter.SessionAdapter;
import com.aspectran.core.component.bean.annotation.Action;
import com.aspectran.core.component.bean.annotation.Component;

@Component
public class LoginAction {

    @Action("login")
    public String login(Translet translet) {
        String username = translet.getParameter("username");
        String password = translet.getParameter("password");

        if (authenticate(username, password)) {
            // 환경 독립적 SessionAdapter 획득
            SessionAdapter sessionAdapter = translet.getSessionAdapter();

            // 세션 속성 저장 (세션 실체화, 자동 캐싱 및 영속 스토어 동기화)
            sessionAdapter.setAttribute("currentUser", username);
            sessionAdapter.setAttribute("loginTime", System.currentTimeMillis());

            return "SUCCESS";
        }
        return "FAIL";
    }

    @Action("logout")
    public void logout(Translet translet) {
        SessionAdapter sessionAdapter = translet.getSessionAdapter();
        if (sessionAdapter != null && sessionAdapter.getId() != null) {
            // 세션 즉시 무효화 및 스토리지 삭제
            sessionAdapter.invalidate();
        }
    }

    private boolean authenticate(String u, String p) {
        return "admin".equals(u) && "secret".equals(p);
    }

}
```

* **환경 이식성**: 위 Java 코드는 Undertow 서블릿 환경이든, Netty 비동기 환경이든, 또는 자동화 테스트 쉘 환경이든 **단 1줄의 코드 수정 없이 100% 동일하게 실행**됩니다.
* **스레드 안전성**: `SessionAdapter` 내부의 속성 조작은 `DefaultSessionManager`에 의해 동시성 보호를 받으므로 멀티스레드 환경에서도 데이터 오염 없이 안전하게 작동합니다.

### 9.2. 순수 무상태 Getter와 부작용 없는(Side-Effect Free) API 명세

Aspectran의 `SessionAdapter`는 객체지향 설계 원칙(SRP 및 Idempotency)에 따라 **조회(Getter) 메서드가 시스템의 상태를 변경하지 않는 순수 무상태 조회**를 보장합니다:

| 메서드 시그니처 | 세션 존재 시 반환값 | 세션 부재 시 반환값 | 비고 |
| :--- | :--- | :--- | :--- |
| **`getId()`** | 현재 세션의 고유 식별자 문자열 | **`null`** | **신규 세션을 강제로 생성하지 않음 (`getSession(false)` 기반)** |
| **`getId(boolean create)`** | 현재 세션 ID | `create: true`인 경우 신규 세션 생성 후 ID 반환<br>`create: false`인 경우 `null` 반환 | 명시적 세션 강제 생성이 필요한 특수 상황에서 사용 |
| **`getAttribute(name)`** | 저장된 세션 속성 객체 | `null` | 세션 미생성 상태 유지 |
| **`getCreationTime()`** | 세션 생성 타임스탬프 (ms) | `0L` | 세션을 강제로 생성하지 않고 안전하게 0 반환 |
| **`getLastAccessedTime()`**| 세션 최종 접근 타임스탬프 (ms) | `0L` | 세션을 강제로 생성하지 않고 안전하게 0 반환 |
| **`getMaxInactiveInterval()`**| 세션 최대 유휴 시간 (초) | `0` | 세션을 강제로 생성하지 않고 0 반환 |
| **`getRemainingInactiveInterval()`**| 만료까지 남은 유휴 시간 (ms) | `-1L` | 무제한 세션이거나 세션 부재 시 `-1L` 반환 (`SessionAdapter` 기본 구현 기준) |
| **`containsAttribute(name)`** | 속성 존재 여부 (`true`/`false`) | `false` | 세션 미생성 상태 유지 |
| **`getAttribute(name, defaultValue)`** | 저장된 속성 또는 `defaultValue` | `defaultValue` | 세션 미생성 상태 유지 |
| **`changeSessionId()`** | 새로 발급된 세션 ID 문자열 | `null` | 로그인 직후 세션 고정(Session Fixation) 공격 방어를 위해 세션 ID 갱신 |

### 9.3. 무상태(Stateless) 안전 관찰 및 개발 모범 사례

로그 기록, 성능 측정 인터셉터, 감사 어드바이스(Advice) 등 비즈니스 로직 외곽에서 세션 정보를 관찰할 때는 **`sessionAdapter.getId()`가 `null`인지 검사하는 안전한 관찰 패턴**을 사용해야 합니다.

```java
import com.aspectran.web.support.util.WebUtils;

// 안전한 무상태 관찰 예시: 로깅 또는 모니터링 Advice
public void logAccess(Translet translet) {
    SessionAdapter sessionAdapter = translet.getSessionAdapter();

    // 1. 세션 존재 여부의 안전한 판별 (세션을 새로 만들지 않음)
    String sessionId = (sessionAdapter != null ? sessionAdapter.getId() : null);

    if (sessionId != null) {
        // 이미 인증되었거나 세션을 소유한 사용자
        logger.info("Authenticated user access: session={}, user={}",
                sessionId, sessionAdapter.getAttribute("currentUser"));
    } else {
        // 검색 봇, 크롤러, 또는 비로그인 방문자의 무상태 요청
        // 서버 세션을 전혀 생성하지 않고 순수 클라이언트 IP/헤더만으로 로깅
        logger.info("Stateless guest access: ip={}", WebUtils.getRemoteAddr(translet));
    }
}
```

* **핵심 권장 수칙**:
  * 단순 조회나 감사 로깅을 위해 세션을 선제적으로 발급받을 필요가 없습니다 (`getId()` 호출만으로 세션이 생성되지 않음).
  * 실제 사용자가 로그인하거나 상태를 영구 저장해야 하는 비즈니스 액션에서만 `sessionAdapter.setAttribute(...)`를 호출하십시오. 상태 변경 쓰기 호출 시점에 비로소 실제 세션이 투명하게 생성되고 클라이언트에 세션 쿠키가 발급됩니다.

## 10. 결론

Aspectran Session Manager는 단순한 키-값 저장소를 넘어선 **차세대 엔터프라이즈 상태 관리 솔루션**입니다.

* **인프라 독립성**: 서블릿, Netty, CLI, 데몬 전 영역에 걸친 단일한 개발 및 운영 패러다임을 확립합니다.
* **지능형 다계층 리소스 보호**: 순수 무상태 Getter(`getId()`), 서블릿/JSP 지연 세션 평가(`LazyHttpSession`), 그리고 신규/일반 세션 이원화 생명주기 관리로 이어지는 3단계 다계층 방어 체계를 통해 검색 봇과 크롤러의 세션 폭풍(Session Creation Storm)으로부터 힙 메모리와 백엔드 스토리지를 완벽하게 보호합니다.
* **유연한 확장성 및 I/O 최적화**: 설정 변경만으로 로컬 개발 및 Sticky 세션 클러스터 환경의 경제적인 파일 스토리지(`FileSessionStore`)부터 대규모 무상태 Redis 분산 세션 클러스터링(`LettuceSessionStore`)에 이르기까지 무중단 전환되며, L4/L7 라우팅 인프라 특성에 맞춘 `savePeriodSecs` 최적화 정책을 제공합니다.
* **고신뢰 분산 스캐빈징**: Sorted Set 만료 인덱스, 초경량 매직 바이트 코덱, 분산 락 기반 경합 제어, Silent Eviction, Exactly-Once 소멸 이벤트 보장을 통해 대규모 클러스터 환경에서도 무결점 동기화를 유지합니다.
* **보안과 성능의 양립**: `NonPersistent` 및 `NonPersistentValue`를 통한 선택적 영속화, 정교한 쿠키 보안 플래그(`HttpOnly`, `SameSite`, `Secure`), 다중 컨텍스트 완전 격리를 통해 엔터프라이즈 환경이 요구하는 엄격한 보안 요건을 충족합니다.
