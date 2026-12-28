---
subheadline: Case Study
title: "AI 어시스턴트와 함께한 SiblingClassLoader 성능 대개선기: 리소스 미스 탐색 48배, 초기 클래스 로딩 8.6배 빨라지기까지"
teaser: "오랫동안 묵묵히 동작하던 Aspectran의 핵심 클래스로더(SiblingClassLoader)와 자동 리로딩 메커니즘을 AI 코딩 어시스턴트와 함께 점검하여, O(N) 순차 탐색·예외 스택 트레이스·중복 stat 시스템 콜 같은 숨은 병목을 걷어내고 리소스 조회 성능을 최대 48배 끌어올린 과정을 공유합니다."
categories:
  - architecture
tags: [Aspectran, SiblingClassLoader, ClassLoader, Performance, Optimization, ContextReloading, JVM, Case Study, Refactoring]
published: true
mermaid: true
---

{% capture info_message %}
**사례 연구(Case Study):** 본 포스트는 Aspectran의 독자적인 형제 우선(Sibling-First) 클래스로더인 [`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java)와 리소스 감시 서브시스템(`ContextReloadingTask`, `ContextReloadingTimer`)을 **AI 어시스턴트(Gemini)**와 함께 심층 점검하여, 실제 동작에는 문제가 없지만 성능을 갉아먹고 있던 구조적 병목들을 진단하고 개선한 과정과 전후(Before/After) 실측 벤치마크 결과를 솔직하게 기록한 글입니다.
{% endcapture %}
{% include alert.liquid info=info_message %}

프레임워크를 오래 개발하고 유지보수하다 보면, 핵심 코어 컴포넌트일수록 **"지금까지 아무 문제 없이 잘 돌아가고 있으니 굳이 건드리지 말자"**는 마음이 들기 쉽습니다. 특히 자바 가상 머신(JVM)의 클래스 로딩처럼 민감한 영역은 기능적 정확성이 한 번 검증되고 나면, 그 내부에 얼마나 많은 객체 할당과 시스템 콜이 숨어 있는지 일일이 들여다볼 여유를 내기가 어렵습니다.

Aspectran의 [`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java) 역시 그런 컴포넌트 중 하나였습니다. 2014년 무렵 처음 설계한 이후 모듈형 클래스패스 공유와 무중단 리로딩([SiblingClassLoader 아키텍처](/ko/docs/mechanisms/aspectran-classloader/), [자동 리로딩 메커니즘](/ko/docs/mechanisms/aspectran-reloading-mechanism/))의 중추 역할을 충실히 해내고 있었지만, 최근 문득 **"성능적인 관점에서 더 개선할 여지가 있지 않을까?"**라는 생각이 들었습니다.

솔직히 고백하자면, 이번 최적화는 제가 혼자 처음부터 끝까지 파고들어 찾아낸 것이 아닙니다. AI 어시스턴트(Gemini)에게 `SiblingClassLoader.java`와 `ResourceManager.java`를 건네며 성능 점검을 요청했고, 이어서 리로딩 메커니즘(`ContextReloadingTask.java`, `ContextReloadingTimer.java`)까지 함께 리뷰하면서 그동안 무심코 지나쳤던 놀라운 병목 지점들을 하나씩 짚어낼 수 있었습니다.

그리고 그 결과를 실제 벤치마크로 측정해 보았을 때, 리소스 미스 탐색 **약 48배**, `java.*` 초기 클래스 로딩 **약 8.6배**, 50개 JAR 인덱싱 초기화 **약 37% 단축**이라는 기대 이상의 수치가 나왔습니다. 부끄럽기도 하지만, 이처럼 AI와의 코드 리뷰·협업을 통해 코어 엔진이 한 단계 도약한 과정을 투명하게 기록하고 공유하고자 합니다.
<!--more-->

## 1. 무엇이 성능을 갉아먹고 있었나: 5가지 숨은 병목

기존 `SiblingClassLoader`와 리소스 관리 계층은 기능적으로는 완벽히 동작했지만, 런타임 핫패스(Hot Path)와 초기화 경로를 프로파일링 관점에서 뜯어보니 다음과 같은 구조적 비효율이 겹쳐 있었습니다.

### 1.1 부모 위임 클래스마다 반복되던 `ClassNotFoundException` 생성 비용

`SiblingClassLoader`는 형제 우선(Sibling-First) 전략을 사용하므로, `loadClass()`가 호출되면 먼저 로컬 및 형제 저장소에서 클래스를 찾고 없을 때만 부모 클래스로더로 위임합니다. 기존 코드는 다음과 같이 작성되어 있었습니다.

```java
// 개선 전 SiblingClassLoader.loadClass()
if (c == null) {
    try {
        c = findClass(name);
    } catch (ClassNotFoundException e) {
        // ignored
    }
    if (c == null) {
        ClassLoader parent = root.getParent();
        if (parent != null) {
            c = Class.forName(name, false, parent);
        } ...
    }
}
```

겉보기에는 흔한 try-catch 패턴이지만, `findClass()`는 클래스 데이터를 찾지 못하면 `throw new ClassNotFoundException(name)`을 실행합니다. 자바에서 예외 객체를 생성한다는 것은 곧 **JVM이 현재 스레드의 스택 트레이스(`fillInStackTrace()`)를 채워 넣는 비용**을 치른다는 뜻입니다.

즉, `java.lang.String`, `java.util.List`, 서드파티 라이브러리 클래스처럼 부모 클래스로더가 책임져야 하는 **모든 클래스의 최초 로딩마다** 예외 객체를 만들고 스택 트레이스를 캡처한 뒤 곧바로 버리는 작업을 반복하고 있었던 것입니다. 심지어 JVM 명세상 사용자 정의 클래스로더가 아예 `defineClass()`를 호출할 수조차 없는 `java.*` 패키지 클래스들까지 이 과정을 매번 거치고 있었습니다.

### 1.2 매 조회마다 `O(N)` 형제 순회와 `ArrayDeque`·`Enumeration` 할당

`SiblingClassLoader`는 여러 디렉터리와 JAR 파일들을 트리 형태의 `SiblingClassLoader` 체인으로 관리합니다. 기존에는 리소스 하나를 찾거나(`findResource()`) 클래스 바이트코드를 읽을 때(`loadClassData()`)마다 다음과 같은 일이 벌어졌습니다.

1. `getAllSiblings()`를 호출할 때마다 `new ArrayDeque<>()`와 익명 `Iterator`를 새로 할당합니다.
2. BFS 순회를 돌면서 `CopyOnWriteArrayList` 기반의 `current.getSiblings()`를 `queue.addAll()`에 넘겨 내부 배열을 복사합니다.
3. `ResourceManager.findResources()`가 또 하나의 익명 `Enumeration` 객체를 할당합니다.
4. 형제 로더가 N개(예: `lib/` 폴더 내 50~100개 이상의 JAR)라면, 각 형제의 `ResourceEntries`(`LinkedHashMap`)를 처음부터 끝까지 순차 조회합니다.

특히 **리소스나 클래스를 찾지 못했을 때(Miss)**가 가장 치명적이었습니다. 부모 클래스로더로 위임되기 전, 50개 이상의 JAR에 해당하는 `LinkedHashMap`을 매번 전부 뒤져본 뒤에야 비로소 "없다"는 결론을 내렸기 때문입니다.

### 1.3 형제 수만큼 중복 실행되던 경로 문자열 정규화

`ResourceManager.findResources()`는 검색을 시작하기 전에 앞뒤 `/` 문자를 한 번 정리한 뒤 각 형제에게 조회를 요청했습니다. 그런데 정작 각 형제의 `ResourceEntries.get()` 내부에서는 `normalizeResourceName()`이 다시 호출되어 `\` → `/` 치환과 앞뒤 `/` 검사를 **모든 형제 로더마다 매번 반복**하고 있었습니다. 형제가 50개라면 동일한 검색어에 대해 정규화를 50번씩 실행한 셈입니다.

### 1.4 `File.toURI()`가 숨기고 있던 수만 번의 `stat` 시스템 콜

`LocalResourceManager`가 JAR 파일을 스캔할 때는 파일 잠금을 피하기 위해 임시 작업 디렉터리로 JAR을 복사한 뒤, 모든 `JarEntry`를 순회하며 `ResourceEntries.putResource(File, JarEntry)`를 호출합니다.

```java
// 개선 전 ResourceEntries.putResource(File, JarEntry)
url = new URI(JAR_URL_PREFIX + file.toURI() + JAR_URL_SEPARATOR + resourceName).toURL();
```

문제는 `file.toURI()`가 호출될 때마다 JDK 내부에서 `file.isDirectory()`를 확인하는 파일시스템 **`stat` 시스템 콜**이 발생한다는 점입니다. JAR 50개에 엔트리가 총 25,000개라면, 변하지도 않는 동일한 JAR 파일 경로에 대해 `file.toURI()`를 25,000번 호출하며 불필요한 시스템 콜과 `URI` 문자열 조립을 반복하고 있었습니다.

더불어 `reload()`나 `leave()`로 이전 JAR 형제 로더가 정리될 때 임시 작업 파일이 즉시 삭제되지 않고 `deleteOnExit()` 목록에만 계속 쌓이는 점, 그리고 `loadClassData()`가 클래스 파일 크기를 이미 알 수 있음에도 `input.readAllBytes()`의 기본 8KB 버퍼와 재할당을 거치는 점도 눈에 띄었습니다.

### 1.5 자동 리로딩 메커니즘(`ContextReloadingTask`, `ContextReloadingTimer`)의 숨은 낭비와 인터럽트 함정

`SiblingClassLoader`와 맞물려 동작하는 자동 리로딩 메커니즘에서도 유사한 패턴이 발견되었습니다.

* **`ContextReloadingTask.setResources()`**: `siblingClassLoader.getAllResources()`로 넘어온 수만 개의 `jar:` 엔트리 URL 하나하나마다 `url.openConnection()`(`JarURLConnection`)을 열고 `getJarFileURL()`을 거쳐 `file.exists()` + `file.lastModified()`를 반복 호출하고 있었습니다.
* **`ContextReloadingTask.hasChanged()`**: `Map<String, Long>`에 문자열 경로만 보관하다 보니, 스캔 주기마다 감시 대상 전체에 대해 **`new File(filePath)` 객체를 새로 할당**하고 `Long` 박싱/언박싱을 반복했습니다.
* **`ContextReloadingTimer`의 `shutdownNow()` 자기 인터럽트**: 타이머 스레드(`ContextReloading-`)가 변경을 감지해 `serviceLifeCycle.restart()`를 직접 호출하면, 종료 단계에서 `ContextReloadingTimer.stop()`이 `executor.shutdownNow()`를 실행하여 **정작 재시작을 수행 중인 자기 자신의 스레드에 interrupt 플래그를 세팅**해 버리는 잠재적 위험도 존재했습니다. 또한 `initialDelay = 0`으로 설정되어 있어, 막 타임스탬프를 기록한 직후(`t = 0`) 불필요한 첫 스캔을 한 번 더 수행하고 있었습니다.

## 2. 어떻게 개선했는가: 핵심 최적화 전략

이 병목들을 해결하기 위해 기능적 하위 호환성과 스레드 안전성을 유지하면서도 구조를 단순하고 빠르게 다듬는 방향으로 리팩토링을 진행했습니다.

```mermaid
flowchart LR
    Req["loadClass(name) / findResource(name)"] --> CheckJava{"java.* 패키지?"}
    CheckJava -->|Yes| Parent["즉시 부모 ClassLoader 위임"]
    CheckJava -->|No| IndexCheck{"Root ResourceIndex 비어있음?"}
    IndexCheck -->|Yes: IDE 등| Parent
    IndexCheck -->|No| MapLookup["O(1) HashMap 단일 조회<br/>(예외 생성 없는 findLocalClass)"]
    MapLookup -->|Hit| ReadBytes["Content-Length 기반 readNBytes() -> defineClass()"]
    MapLookup -->|Miss / Excluded| Parent
```

### 2.1 루트 `ResourceIndex` 캐싱으로 `O(N)` → `O(1)` 단축

형제 클래스로더 계층 구조는 애플리케이션 초기화 시점과 `reload()` 시점에만 변합니다. 따라서 `SiblingClassLoader`의 `root` 인스턴스가 평탄화된 `SiblingClassLoader[]` 스냅샷과 모든 형제의 리소스를 하나로 병합한 `HashMap<String, Object>`을 `volatile ResourceIndex`로 지연 캐싱하도록 변경했습니다.

* 단일 형제에만 존재하는 대부분의 리소스는 별도 컬렉션 래퍼 없이 **`URL` 객체를 값으로 직접 저장**하고, 여러 JAR에 중복 존재하는 키(`META-INF/MANIFEST.MF` 등)에 대해서만 BFS 순서의 `List<URL>`을 저장해 메모리 오버헤드를 최소화했습니다.
* 이로써 `findResource()`, `findResources()`, `loadClassData()`는 더 이상 `ArrayDeque`·`Iterator`·`Enumeration`을 할당하지 않으며, JAR가 50개든 500개든 **단 한 번의 `HashMap.get()`** 으로 결과를 얻습니다.
* `addSibling()`, `leave()`, `reload()`, 또는 `ResourceManager`의 리소스 변경 훅(`onResourceChanged()`)이 호출되면 루트의 `resourceIndex`를 즉시 무효화해 다음 조회 시 안전하게 재구축됩니다.

### 2.2 `loadClass()` 핫패스 경량화

* **`java.*` 조기 위임**: `name.startsWith("java.")`인 경우 로컬/형제 탐색을 완전히 건너뛰고 즉시 부모로 위임합니다.
* **예외 없는 `findLocalClass()` 분리**: `SiblingClassLoader`가 `final` 클래스라는 점을 활용해, `loadClass()` 내부에서는 미발견 시 예외를 던지지 않고 `null`을 반환하는 `findLocalClass()`를 호출합니다. (외부에서 `findClass()`를 직접 호출할 때는 기존과 동일하게 `ClassNotFoundException`을 던집니다.)
* **네이티브 호출 최소화 및 빈 로더 Fast-Path**: 일반 클래스명은 `Class.forName(name, false, parent)` 대신 `parent.loadClass(name)`을 직접 호출하며, IDE 실행 환경처럼 로컬 리소스가 전혀 없는 경우(`index.isEmpty()`)에는 문자열 변환조차 수행하지 않고 즉시 부모로 위임합니다.
* **사전 크기 지정 바이트 로딩**: `loadClassData()`에서는 `URLConnection.getContentLengthLong()`으로 바이트 길이가 확인되면 `input.readNBytes((int) contentLength)`를 사용해 불필요한 버퍼 재할당과 복사를 줄였습니다.

### 2.3 JAR URL 접두사 사전 계산, 단일 정규화, 즉시 임시 파일 정리

* `LocalResourceManager.findResourceFromJAR()`에서 JAR 파일당 `jarUrlPrefix`를 **단 1회**만 계산해 `ResourceEntries.putResource(jarUrlPrefix, entry)`로 전달함으로써, 엔트리 수만큼 반복되던 `file.toURI()` 시스템 콜을 제거했습니다.
* `ResourceEntries.normalizeName()`을 단일 패스 슬라이싱으로 최적화하고, 이미 정규화된 키를 받는 `getNormalized()`를 분리해 중복 정규화를 없앴습니다.
* `LocalResourceManager.release()`가 이전 임시 JAR 파일과 디렉터리(`workResourceFile`, `workResourceDir`)를 즉시 정리하도록 개선했습니다.
* 아울러 `reloadedCount`를 `AtomicInteger`로 전환하고, `excludePackage`/`excludeClass`를 `synchronized` + 불변 `Set.copyOf(...)` + `volatile` 조합으로 안전하게 발행하도록 다듬었습니다.

### 2.4 `ContextReloadingTask` 및 `ContextReloadingTimer` 정교화

* `ContextReloadingTask.setResources()`에서 `jar:` URL의 `!/` 앞 접두사를 `Set<String>`(`seenJarPrefixes`)으로 먼저 중복 제거해 동일 JAR에 대한 반복 `JarURLConnection` 생성을 차단했습니다.
* `MonitoredResource`(`File` + 원시 `long lastModified`)와 `ArrayList` 인덱스 순회를 도입해 주기 스캔 시 `File` 객체 할당과 `Long` 박싱을 완전히 없앴습니다.
* `ContextReloadingTimer`는 `scheduleWithFixedDelay(task, scanIntervalSeconds, scanIntervalSeconds, ...)`로 전환해 `t = 0` 중복 스캔과 실행 밀림을 방지했고, `stop()`에서는 `shutdownNow()` 대신 `shutdown()`을 호출하여 재시작 중인 타이머 스레드가 자기 자신을 인터럽트하지 않도록 바로잡았습니다.

## 3. 전후(Before/After) 벤치마크 검증

개선 효과를 감이 아닌 실제 수치로 확인하기 위해, 최적화 직전 커밋(`fbc57f2b8`)과 최적화 후 구현(`6fb60b18c`)을 동일한 조건에서 비교 측정했습니다.

* **테스트 환경**: Linux(WSL2), JDK 21
* **테스트 데이터**: 50개 JAR 아카이브(각 500개 `.class` 엔트리 + `META-INF/MANIFEST.MF`, 총 ~25,050개 엔트리), 충분한 JIT 워밍업 이후 측정

| 측정 항목 | 최적화 전 (`BEFORE`) | 최적화 후 (`AFTER`) | 개선 효과 |
| :--- | ---: | ---: | :--- |
| **초기화 + 인덱스 구축** (50 JAR, ~25k 엔트리) | `184.65 ms` | `116.66 ms` | **약 1.6배** (약 37% 단축) |
| **`findResource` 히트 — 첫 번째 JAR** (10만 회) | `75.18 ms` | `5.01 ms` | **약 15배** |
| **`findResource` 히트 — 마지막 JAR** (10만 회) | `28.40 ms` | `4.61 ms` | **약 6.2배** |
| **`findResource` 미스(Miss)** (10만 회) | `208.00 ms` | `4.34 ms` | **약 48배** |
| **`findResources` 다중 히트** (`MANIFEST.MF` 50개, 2만 회) | `43.06 ms` | `16.06 ms` | **약 2.7배** |
| **초기 `loadClass` — `java.*`** (50 JAR, 500회) | `6.93 ms` | `0.81 ms` | **약 8.6배** |
| **초기 `loadClass` — 부모 위임** (50 JAR, 200회) | `2.99 ms` | `0.54 ms` | **약 5.5배** |
| **초기 `loadClass` — 빈 로더/IDE 환경** (7,000회) | `27.84 ms` | `5.05 ms` | **약 5.5배** |

가장 인상적인 지점은 **리소스 미스(`findResource` Miss)** 성능이 **48배 이상(`208.00 ms` → `4.34 ms`)** 개선된 부분입니다. 기존에는 50개 JAR의 맵을 전부 순회해야 했기 때문에 JAR 개수가 늘수록 조회 시간이 선형으로 증가했지만, 개선 후에는 첫 번째 JAR든 마지막 JAR든 존재하지 않는 리소스든 모두 `4~5 ms`대의 일정한 `O(1)` 응답 시간을 보여주었습니다.

또한 `aspectran-core`의 기존 테스트 스위트와 새로 추가한 단위 테스트(`ResourceEntriesTest`, `SiblingClassLoaderTest`, `ContextReloadingTest`)를 포함한 전체 377건의 테스트가 모두 통과해 기능적 회귀가 없음을 확인했습니다.

## 4. 이번 작업을 통해 얻은 교훈

이번 개선은 단순히 코드 몇 줄을 빠르게 고친 것을 넘어, AI 시대에 오픈소스 프레임워크를 유지보수하는 개발 방식에 대해 많은 생각을 하게 해주었습니다.

1. **"잘 동작하는 코드"에도 보이지 않는 비용이 숨어 있다.**
   `ClassNotFoundException`을 try-catch로 삼키는 관용적 코드나 루프 안의 `file.toURI()` 호출처럼, 기능 테스트에서는 전혀 티가 나지 않지만 대규모 실행 시 수십 배의 성능 차이를 만들어내는 지점들이 있습니다.
2. **제3의 시각(AI 코드 리뷰)이 가져다주는 객관성**
   내가 직접 설계하고 오랫동안 익숙해진 코드는 의도와 배경을 이미 알고 있기 때문에 오히려 비효율을 놓치기 쉽습니다. AI 어시스턴트에게 선입견 없이 성능 관점의 분석을 맡겨보니, `SiblingClassLoader`의 구조적 병목부터 `ContextReloadingTimer.stop()`의 self-interrupt 가능성까지 사람이 일일이 짚기 어려운 세부 사항들을 빠르게 포착하고 검증 가능한 개선안까지 도출할 수 있었습니다.
3. **최적화의 마무리는 결국 측정과 테스트다.**
   아무리 그럴듯한 최적화 아이디어라도 실제 벤치마크로 수치를 재고, 단위 테스트(특히 IDE 경고로 잡힌 `AtomicInteger` 보완이나 스레드 인터럽트 검증 같은 세부 케이스)로 안정성을 확인해야 비로소 신뢰할 수 있는 개선이 됩니다.

앞으로도 Aspectran은 핵심 코어의 안정성 위에 이와 같은 지속적인 프로파일링과 아키텍처 정교화를 더해, 개발 생산성과 런타임 효율을 모두 갖춘 프레임워크로 발전해 나가겠습니다.

## 📚 관련 공식 문서

`SiblingClassLoader`의 형제 우선 위임 모델, 계층 구조, 예외 규칙 및 자동 리로딩 전체 동작 원리가 궁금하시다면 아래 공식 문서를 함께 참고해 보세요.

*   **[SiblingClassLoader: 동적이고 유연한 클래스 로딩의 핵심](/ko/docs/mechanisms/aspectran-classloader/)**
*   **[Aspectran 자동 리로딩 메커니즘 심층 분석](/ko/docs/mechanisms/aspectran-reloading-mechanism/)**
