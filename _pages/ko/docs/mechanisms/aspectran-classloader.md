---
title: "Aspectran 클래스로더 아키텍처: SiblingClassLoader 심층 분석"
subheadline: 메커니즘
mermaid: true
---

Aspectran 프레임워크는 표준 자바(Java) 가상 머신의 정적인 클래스 로딩 제약을 극복하고, 무중단 동적 리로딩(Hot Reloading)과 모듈형 아키텍처를 완벽하게 지원하기 위해 독자적인 클래스로더인 [`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java)를 설계하여 사용합니다.

표준 JVM의 클래스 로더가 채택하고 있는 엄격한 "부모 우선 위임(Parent-First Delegation)" 모델은 클래스의 중복 로드를 방지하는 안정성을 제공하지만, 한 번 로드된 클래스의 바이트코드를 런타임에 동적으로 교체하는 것을 원천 차단합니다. Aspectran은 이를 해결하기 위해 위임 흐름을 혁신적으로 재구성한 **"형제 우선(Sibling-First)" 위임 전략**과 전용 리소스 매니저([`ResourceManager`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/ResourceManager.java))를 결합했습니다.

## 1. 표준 부모 우선 모델의 한계와 Aspectran의 해결책

표준 자바 클래스 로딩 체계와 Aspectran의 형제 우선 모델은 위임 방향과 우선순위에서 근본적인 차이가 있습니다.

```mermaid
graph TD
    subgraph StandardModel["표준 Java 위임 모델 (Parent-First)"]
        CL_Req1[클래스 로딩 요청] --> AppCL[App ClassLoader]
        AppCL -->|1. 위임| PlatCL[Platform ClassLoader]
        PlatCL -->|2. 위임| BootCL[Bootstrap ClassLoader]
        BootCL -.->|3. 실패 시에만 탐색| PlatCL
        PlatCL -.->|4. 실패 시에만 탐색| AppCL
    end

    subgraph SiblingModel["Aspectran 위임 모델 (Sibling-First)"]
        CL_Req2[클래스 로딩 요청] --> Sibling1[SiblingClassLoader A]
        Sibling1 --> CacheCheck{findLoadedClass?}
        CacheCheck -->|로드 안 됨| SiblingSearch["자신 및 모든 형제(Siblings) 동시 탐색<br/>* SiblingClassLoader A (classes)<br/>* SiblingClassLoader B (lib/*.jar)<br/>* SiblingClassLoader C (plugins)"]
        SiblingSearch -->|자신/형제에서 발견| Define[defineClass 즉시 로드]
        SiblingSearch -.->|자신/형제 모두 없음| DelegateParent[최후의 수단으로 Root의 부모에게 위임<br/>App/System ClassLoader]
    end
```

### 표준 모델의 치명적 한계: 핫 리로딩 불가
- 부모 우선 모델에서는 애플리케이션 클래스로더(App ClassLoader)에 의해 한 번 클래스가 로드되면, 하위 클래스로더에 수정된 새 버전의 `.class` 파일이 존재하더라도 항상 부모가 캐시한 구버전 클래스가 우선 반환됩니다.
- 따라서 서버를 완전히 셧다운하고 JVM을 재시작하지 않는 한 비즈니스 코드나 설정을 동적으로 갱신할 수 없습니다.

### Aspectran의 혁신: "형제 우선(Sibling-First)" 탐색
- [`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java)는 클래스 로딩 요청 인입 시 상위 부모로 무조건 직행하지 않고, **자신과 자신에게 결속된 모든 형제(Sibling) 클래스로더들이 관리하는 리소스 저장소에서 바이트코드를 최우선으로 탐색**합니다.
- 복수의 디렉토리(`classes/`)나 독립된 JAR 파일들을 각각 전담하는 형제 로더들이 서로의 리소스를 수평적으로 공유함으로써, 마치 하나의 거대한 가상 클래스패스(Virtual Classpath)처럼 유기적으로 협력합니다.
- 자신과 형제들의 리소스 저장소 어디에서도 클래스를 찾지 못했을 때에만 최상위 부모(System/App ClassLoader)로 위임합니다.

## 2. `SiblingClassLoader`의 내부 아키텍처 및 계층 구조

[`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java)는 병렬 클래스 로딩([`ClassLoader.registerAsParallelCapable()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L68))을 완벽히 지원하며, 다음과 같은 내부 구조를 가집니다.

```mermaid
classDiagram
    direction TB
    class ClassLoader {
        <<JDK>>
    }
    class SiblingClassLoader {
        -int id
        -SiblingClassLoader root
        -boolean firstborn
        -String resourceLocation
        -ResourceManager resourceManager
        -List~SiblingClassLoader~ siblings
        -volatile Set~String~ excludeClassNames
        -volatile Set~String~ excludePackageNames
        -AtomicInteger reloadedCount
        -volatile ResourceIndex resourceIndex
        +loadClass(String, boolean) Class
        +findClass(String) Class
        +reload()
        +excludePackage(String...)
        +excludeClass(String...)
    }
    class ResourceIndex {
        -SiblingClassLoader[] siblings
        -Map~String, Object~ entries
        +findFirst(String) URL
        +findAll(String) Enumeration~URL~
    }
    class ResourceManager {
        -ResourceEntries resourceEntries
        +getResource(String) URL
        +reset()
        +release()
    }
    class LocalResourceManager {
        -String resourceLocation
        -File workResourceDir
        -File workResourceFile
        +reset()
        +release()
    }

    ClassLoader <|-- SiblingClassLoader
    SiblingClassLoader o-- SiblingClassLoader : siblings
    SiblingClassLoader *-- ResourceIndex : root cache
    SiblingClassLoader --> ResourceManager
    ResourceManager <|-- LocalResourceManager
```

### 1) 핵심 필드 및 역할
- **`root`**: 형제 그룹 전체의 최상위 앵커 역할을 하는 루트 클래스로더입니다. 부모 클래스로더와의 최종 위임 창구 역할을 전담하며, 통합 리소스 캐시인 `resourceIndex`를 보유합니다.
- **`firstborn`**: 부모의 첫 번째 자식 여부를 나타내는 플래그로, 오직 첫째(firstborn) 로더만이 다른 형제 로더들을 추가 생성하고 관리할 수 있는 권한을 갖습니다.
- **`resourceLocation`**: 해당 클래스로더 인스턴스가 전담하여 감시하고 클래스를 로드할 물리적 파일 시스템 경로(특정 디렉토리 또는 단일 JAR 파일)입니다.
- **[`ResourceManager`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/ResourceManager.java) / [`LocalResourceManager`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/LocalResourceManager.java)**:
  - 지정된 `resourceLocation`을 스캔하여 클래스 파일과 리소스를 메모리에 인덱싱([`ResourceEntries`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/ResourceEntries.java))하고 고속 검색을 지원하는 전용 리소스 관리자입니다.
  - `LocalResourceManager`는 JAR 파일 스캔(`findResourceFromJAR`) 시 파일 잠금을 피하기 위해 임시 작업 디렉터리(`_resource_*`)로 복사하되, JAR당 `jarUrlPrefix`를 1회만 사전 계산해 엔트리마다 반복되던 `file.toURI()` 시스템 콜을 제거하고, `release()` 호출 시 이전 임시 작업 파일을 즉시 정리합니다.
- **`siblings` (`CopyOnWriteArrayList<SiblingClassLoader>`)**:
  - 현재 로더와 수평적으로 연결된 형제 로더들의 스레드 안전한 목록입니다.
- **`resourceIndex` (`volatile ResourceIndex`)**:
  - 조회 시 `root`에서 너비 우선 탐색(BFS) 순서로 지연 생성되어 캐싱되는 통합 인덱스입니다. 평탄화된 `SiblingClassLoader[]` 배열 스냅샷과 통합 `HashMap<String, Object>`(단일 리소스는 `URL` 직접 저장, 중복 키는 BFS 순서의 `List<URL>` 저장)를 함께 보관하여, `findResource()` 및 `loadClassData()`가 매번 `ArrayDeque`·`Iterator`·`Enumeration`을 할당하며 모든 형제를 순회하는 대신 $O(1)$로 즉시 조회되도록 합니다. 구조 변경(`addSibling()`, `leave()`)이나 `reload()` 시 캐시가 무효화됩니다.

## 3. 클래스 로딩 3단계 실행 알고리즘

[`loadClass(String name, boolean resolve)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L462) 메서드는 세밀하게 조정된 동기화 블록([`getClassLoadingLock(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L463)) 안에서 3단계로 실행됩니다.

```mermaid
sequenceDiagram
    autonumber
    participant App as Application / Core
    participant SCL as SiblingClassLoader
    participant Index as Root ResourceIndex
    participant Parent as Parent ClassLoader

    App->>SCL: loadClass("com.example.MyService")
    
    Note over SCL: 1단계: 캐시 확인
    SCL->>SCL: findLoadedClass(name)
    alt 이미 로드된 경우
        SCL-->>App: 로드된 Class<?> 반환
    end

    Note over SCL,Index: 2단계: 형제 우선 탐색 (java.* 조기 위임)
    SCL->>SCL: !name.startsWith("java.") 확인
    alt java.*가 아닌 경우
        SCL->>Index: findLocalClass -> loadClassData (O(1) ResourceIndex.findFirst)
        alt 바이트코드 발견
            Index-->>SCL: byte[] classData (Content-Length 기반 readNBytes)
            SCL->>SCL: defineClass(name, classData, 0, length)
            SCL-->>App: 정의된 Class<?> 반환
        end
    end

    Note over SCL,Parent: 3단계: 부모 위임 (최후의 수단)
    SCL->>Parent: root.getParent().loadClass(name)
    Parent-->>SCL: 상위 시스템 Class<?>
    SCL-->>App: 최종 Class<?> 반환
```

1. **1단계: 로컬 캐시 조회 (`findLoadedClass`)**:
   JVM 내부 캐시에 이미 로드된 클래스인지 확인합니다. 이미 존재하면 즉시 반환합니다.
2. **2단계: 형제 저장소 우선 탐색 (`findLocalClass` -> `loadClassData`)**:
   - **`java.*` 패키지 조기 우회**: JVM 명세상 사용자 정의 클래스로더는 `java.*` 패키지의 클래스를 정의할 수 없으므로, `java.`로 시작하는 클래스명은 형제 탐색을 건너뛰고 즉시 3단계 부모 위임으로 넘어갑니다.
   - **예외 생성 없는 미발견 처리**: `loadClass()` 내부에서는 클래스가 없을 때 `ClassNotFoundException`을 생성·catch(스택 트레이스 캡처)하지 않고 `null`을 반환하는 [`findLocalClass(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L524)를 호출해 부모 위임 클래스 로딩 시의 오버헤드를 제거합니다. 외부에서 [`findClass(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L507)를 직접 호출할 때는 기존과 동일하게 `ClassNotFoundException`을 던집니다.
   - **고속 $O(1)$ 인덱스 조회 및 버퍼 사전 할당**: [`loadClassData(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L542)는 `ResourceIndex`가 비어 있거나(예: IDE 환경) 제외 규칙([`isExcluded(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L283))에 해당하면 즉시 `null`을 반환합니다. 그렇지 않으면 `index.findFirst(resourceName)`으로 $O(1)$ 조회 후 `URLConnection.getContentLengthLong()` 크기를 확인하여 `readNBytes()`로 바이트코드를 읽고 [`defineClass()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L528)를 호출합니다.
3. **3단계: 상위 위임 (최후의 수단)**:
   - 형제 로더들의 경로 어디에서도 바이트코드가 발견되지 않거나, `java.*` 패키지이거나, 명시적으로 제외된 클래스인 경우 최상위 부모([`root.getParent()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L478))에게 위임합니다. 일반 클래스는 `parent.loadClass(name)`을 직접 호출하고(배열 타입 디스크립터는 `Class.forName` 사용), JDK 표준 API나 호스트 컨테이너 클래스를 안전하게 로드합니다.

## 4. 클래스 충돌 방지를 위한 제외 규칙 (Exclusion)

형제 우선 모델을 무분별하게 적용할 경우, 여러 모듈이 공통으로 사용하는 기반 라이브러리(예: `org.slf4j.Logger`, 서블릿 API 등)가 각 형제 로더에 제각각 로드되어 서로 다른 클래스 로더에 의해 정의되는 문제가 발생합니다. 이 경우 클래스 패키지와 이름이 완전히 동일하더라도 JVM은 별개의 클래스로 취급하여 상호 참조 시 심각한 `ClassCastException`을 발생시킵니다.

`SiblingClassLoader`는 이를 방어하기 위해 동기화된 불변 스냅샷(`volatile` + `Set.copyOf(...)`) 기반의 스레드 안전한 제외 메커니즘을 지원합니다:
- **패키지 단위 제외 ([`excludePackage`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L245))**:
  ```java
  classLoader.excludePackage("org.slf4j", "jakarta.servlet");
  ```
  지정된 패키지에 속한 클래스는 형제 탐색 단계를 완전히 건너뛰고 항상 부모 클래스로더로 직행하여 로드되므로, 애플리케이션 전역에서 해당 라이브러리의 클래스 단일성(Uniqueness)이 철저히 보장됩니다.
- **클래스 단위 제외 ([`excludeClass`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L264))**:
  특정 FQCN 클래스명에 대해서만 개별적으로 제외를 적용할 수 있습니다.

## 5. 무중단 핫 리로딩(`reload()`)과 메모리 수거

`SiblingClassLoader`의 가장 강력한 역량은 애플리케이션의 재부팅 없이 변경된 클래스 바이트코드를 교체하는 무중단 핫 리로딩입니다.

```mermaid
graph TD
    Trigger[ContextReloadingTimer 변경 감지] --> Mode{리로드 모드?}

    subgraph SoftMode["Soft Reload: SiblingClassLoader.reload()"]
        Invalidate[루트 ResourceIndex 캐시 무효화]
        ReleaseRM[ResourceManager 리셋 및 구 임시 JAR 정리]
        LeaveSiblings[leave(): 비첫째 형제 로더 분리]
        Rescan[디렉터리 재스캔 및 신규 형제 항목 재등록]
        Invalidate --> ReleaseRM --> LeaveSiblings --> Rescan
    end

    subgraph HardMode["Hard Reload: 신규 SiblingClassLoader 생성"]
        NewSCL[신규 SiblingClassLoader 그룹 생성]
        OldClassLoader[구버전 ClassLoader 및 Class 객체<br/>참조 제거로 인한 완벽한 GC 수거]
        NewSCL --> OldClassLoader
    end

    Mode -->|Soft| SoftMode
    Mode -->|Hard| HardMode
```

- **Soft 리로드 (`SiblingClassLoader.reload()`)**:
  `root` 락으로 동기화된 [`reload()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L394)는 먼저 루트의 캐시된 `ResourceIndex`를 무효화([`invalidateResourceIndex()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L670))한 뒤, 첫째(firstborn) 체인을 따라 각 `ResourceManager.reset()`을 호출하고(`LocalResourceManager.release()`에서 이전 임시 JAR 파일 즉시 삭제), [`leave()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L441)로 비첫째 형제 JAR 로더를 정리한 다음 디렉터리를 재스캔하여 새 형제 항목을 구성합니다. 이후 다음 리소스 조회 시 `ResourceIndex`가 지연 재구축됩니다.
- **Hard 리로드 (클래스로더 그룹 전체 교체 및 메타스페이스 GC)**:
  자바 가상 머신 사양상 같은 클래스로더에 한 번 로드된 `Class<?>` 객체 자체는 재정의할 수 없습니다. 따라서 바이트코드 교체가 필요한 경우(`reloadMode: "hard"`) 컨텍스트 빌더가 기존 `SiblingClassLoader`에 대한 참조를 끊고, 디스크에서 최신 바이트코드를 새로 읽는 완전히 새로운 `SiblingClassLoader` 그룹을 인스턴스화합니다. 이전 클래스를 로드했던 구버전 클래스로더에 대한 참조가 끊어지면서, 해당 로더와 메타스페이스(Metaspace) 메모리는 가비지 컬렉터(GC)에 의해 깨끗하게 수거되어 메모리 누수를 방지합니다.
- **리로딩 카운터 ([`reloadedCount`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L96))**:
  해당 클래스로더 인스턴스가 몇 번 갱신되었는지를 `AtomicInteger`로 원자적으로 추적하여 `toString()` 모니터링 메트릭으로 제공합니다.

> 🔍 **관련 세부 메커니즘**
> - 클래스로더의 `reload()`를 주기적으로 트리거하는 전체 감시 메커니즘은 [Aspectran 자동 리로딩 메커니즘](/ko/docs/mechanisms/aspectran-reloading-mechanism/) 문서를 참고하십시오.
> - 클래스로더가 생성되어 `ActivityContext`에 바인딩되는 과정은 [ActivityContext 빌드 과정](/ko/docs/mechanisms/activity-context-building/) 문서를 참고하십시오.
> - 서비스 계층에서 클래스로더를 격리하고 라우팅하는 방식은 [Aspectran 서비스 아키텍처](/ko/docs/mechanisms/aspectran-services/) 문서를 참고하십시오.

## 6. 다음 단계: 세부 메커니즘 탐색

파일 시스템의 변경 사항을 실시간 감지하여 클래스로더와 컨텍스트의 재빌드를 조율하는 타이머 스케줄러의 동작 원리는 [Aspectran 자동 리로딩 메커니즘](/ko/docs/mechanisms/aspectran-reloading-mechanism/) 문서에서 확인할 수 있습니다.

전체 메커니즘 및 패키지 명세의 유기적 연결 관계를 확인하려면 **[Aspectran 세부 메커니즘 색인](/ko/docs/mechanisms/)**을 확인하십시오.
