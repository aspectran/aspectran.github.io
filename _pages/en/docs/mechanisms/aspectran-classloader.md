---
title: "Aspectran ClassLoader Architecture: Deep Dive into SiblingClassLoader"
subheadline: Mechanisms
mermaid: true
---

To overcome the static class-loading limitations of the standard Java Virtual Machine (JVM) and deliver robust zero-downtime hot reloading alongside modular application design, the Aspectran framework incorporates a proprietary classloader: [`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java).

The strict "Parent-First Delegation" model enforced by standard JVM classloaders guarantees stability by preventing duplicate class loading, but fundamentally prohibits replacing class bytecode dynamically at runtime once loaded. Aspectran resolves this bottleneck by pioneering an innovative **"Sibling-First" delegation strategy** coupled with a high-performance resource indexing manager ([`ResourceManager`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/ResourceManager.java)).

## 1. Limitations of the Standard Model and Aspectran's Solution

The standard Java delegation model and Aspectran's sibling model diverge fundamentally in delegation direction and lookup priority.

```mermaid
graph TD
    subgraph StandardModel["Standard Java Delegation (Parent-First)"]
        CL_Req1[Class Load Request] --> AppCL[App ClassLoader]
        AppCL -->|1. Delegate| PlatCL[Platform ClassLoader]
        PlatCL -->|2. Delegate| BootCL[Bootstrap ClassLoader]
        BootCL -.->|3. Search only on failure| PlatCL
        PlatCL -.->|4. Search only on failure| AppCL
    end

    subgraph SiblingModel["Aspectran Delegation (Sibling-First)"]
        CL_Req2[Class Load Request] --> Sibling1[SiblingClassLoader A]
        Sibling1 --> CacheCheck{findLoadedClass?}
        CacheCheck -->|Not Loaded| SiblingSearch["Search Self and All Connected Siblings<br/>* SiblingClassLoader A (classes)<br/>* SiblingClassLoader B (lib/*.jar)<br/>* SiblingClassLoader C (plugins)"]
        SiblingSearch -->|Found in Sibling/Self| Define[defineClass Dynamic Definition]
        SiblingSearch -.->|Absent across all Siblings| DelegateParent[Delegate to Root Parent as Last Resort<br/>App/System ClassLoader]
    end
```

### Critical Limitation of the Standard Model: Hot Reloading Impossibility
- In the parent-first model, once an application class is loaded by the App ClassLoader, any modified `.class` file introduced in a child classloader is ignored in favor of the parent's cached version.
- Consequently, business code or configuration updates cannot take effect dynamically without stopping the process and rebooting the JVM.

### Aspectran's Innovation: "Sibling-First" Lookup
- Rather than delegating unconditionally to parent loaders, [`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java) **prioritizes searching the resource repositories managed by itself and all associated sibling classloaders**.
- Sibling loaders dedicated to separate directories (`classes/`) or independent JAR archives share access horizontally, behaving cohesively like a single virtual classpath.
- The framework delegates upward to the parent (System/App ClassLoader) only when neither the current loader nor any of its siblings find the requested bytecode.

## 2. Internal Architecture and Hierarchy of `SiblingClassLoader`

[`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java) fully supports parallel class loading ([`ClassLoader.registerAsParallelCapable()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L68)) and exhibits the following structural composition:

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

### 1) Core Fields and Structural Roles
- **`root`**: The root classloader serving as the anchor for the entire sibling group. Acts as the designated gateway for ultimate delegation to the parent classloader and holds the shared `resourceIndex` cache.
- **`firstborn`**: Flag indicating whether this instance is the first child of the parent. Only the firstborn loader holds the privilege of creating and managing additional sibling loaders.
- **`resourceLocation`**: The physical filesystem path (specific directory or standalone JAR archive) monitored and served by this specific classloader instance.
- **[`ResourceManager`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/ResourceManager.java) / [`LocalResourceManager`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/LocalResourceManager.java)**:
  - Scans and indexes class files and assets into in-memory metadata ([`ResourceEntries`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/ResourceEntries.java)) for wire-speed lookup.
  - When indexing a JAR file (`findResourceFromJAR`), `LocalResourceManager` copies it to a temporary working directory (`_resource_*`) to avoid file locks, precomputes the `jarUrlPrefix` once per JAR (eliminating per-entry `file.toURI()` filesystem stat calls), and deletes those temporary working files eagerly when `release()` is invoked.
- **`siblings` (`CopyOnWriteArrayList<SiblingClassLoader>`)**:
  - Thread-safe collection of peer loaders connected horizontally to the current loader.
- **`resourceIndex` (`volatile ResourceIndex`)**:
  - Lazily built on `root` in breadth-first order and cached across lookups. Stores a flattened `SiblingClassLoader[]` snapshot alongside a unified `HashMap<String, Object>` (mapping unique keys directly to a `URL` and multi-sibling collisions to a `List<URL>` in BFS order), reducing both `findResource()` and `loadClassData()` lookups from $O(N)$ sibling scans to $O(1)$ without per-lookup `ArrayDeque`, `Iterator`, or `Enumeration` allocations. Any structural change (`addSibling()`, `leave()`) or `reload()` invalidates this cache.

## 3. Three-Phase Class Loading Algorithm

The [`loadClass(String name, boolean resolve)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L462) method executes in three deterministic phases inside fine-grained lock boundaries ([`getClassLoadingLock(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L463)):

```mermaid
sequenceDiagram
    autonumber
    participant App as Application / Core
    participant SCL as SiblingClassLoader
    participant Index as Root ResourceIndex
    participant Parent as Parent ClassLoader

    App->>SCL: loadClass("com.example.MyService")
    
    Note over SCL: Phase 1: Local Cache Inspection
    SCL->>SCL: findLoadedClass(name)
    alt Already Loaded
        SCL-->>App: Return loaded Class<?>
    end

    Note over SCL,Index: Phase 2: Sibling-First Priority Search (Skip java.*)
    SCL->>SCL: Check !name.startsWith("java.")
    alt Not java.*
        SCL->>Index: findLocalClass -> loadClassData (O(1) ResourceIndex.findFirst)
        alt Bytecode Discovered
            Index-->>SCL: byte[] classData (readNBytes via Content-Length)
            SCL->>SCL: defineClass(name, classData, 0, length)
            SCL-->>App: Return defined Class<?>
        end
    end

    Note over SCL,Parent: Phase 3: Parent Delegation (Last Resort)
    SCL->>Parent: root.getParent().loadClass(name)
    Parent-->>SCL: Parent System Class<?>
    SCL-->>App: Return final Class<?>
```

1. **Phase 1: Local Cache Check (`findLoadedClass`)**:
   Verifies whether the class is already cached inside the current JVM classloader instance. If present, returns immediately.
2. **Phase 2: Sibling-First Priority Search (`findLocalClass` -> `loadClassData`)**:
   - **Early `java.*` Bypass**: Because the JVM specification prohibits user-defined classloaders from defining classes in `java.*` packages, `loadClass()` skips sibling searching entirely for `java.*` names and proceeds straight to Phase 3.
   - **Exception-Free Miss Path**: Internally, `loadClass()` calls [`findLocalClass(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L524), which returns `null` when a class is absent rather than constructing and throwing a `ClassNotFoundException` (eliminating stack-trace capture overhead on parent-delegated classes). Direct callers of [`findClass(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L507) still receive `ClassNotFoundException` as specified by `java.lang.ClassLoader`.
   - **Fast $O(1)$ Indexed Lookup & Byte Reading**: Inside [`loadClassData(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L542), if the cached `ResourceIndex` is empty (for example, in IDE runs where `resourceLocations` are bypassed) or the class matches exclusion criteria ([`isExcluded(name)`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L283)), it returns `null` immediately. Otherwise, it performs a single $O(1)$ lookup via `index.findFirst(resourceName)`, opens the connection using `URLConnection.getContentLengthLong()` to pre-size the read buffer with `readNBytes()`, and invokes [`defineClass()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L528) to define the class dynamically.
3. **Phase 3: Parent Delegation as Last Resort**:
   - If bytecode is absent across all siblings, belongs to `java.*`, or is explicitly marked for exclusion, the loader delegates upward to the top-level parent ([`root.getParent()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L478)) via `parent.loadClass(name)` for standard class names (falling back to `Class.forName(name, false, parent)` for array descriptors) to load standard JDK runtime classes or host server APIs.

## 4. Exclusion Rules for Preventing Class Conflicts

Indiscriminate sibling-first loading of shared foundational libraries (e.g., `org.slf4j.Logger`, Servlet APIs) would cause each sibling loader to define its own isolated copy of the same class. In Java, identical class names loaded by different classloaders are treated as incompatible types, triggering catastrophic `ClassCastException` errors when instances cross module boundaries.

`SiblingClassLoader` provides thread-safe, immutable-snapshot exclusion mechanisms (`volatile` `Set.copyOf(...)` references updated under synchronization) to guarantee type uniqueness:
- **Package-Level Exclusion ([`excludePackage`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L245))**:
  ```java
  classLoader.excludePackage("org.slf4j", "jakarta.servlet");
  ```
  Classes belonging to excluded package prefixes bypass sibling searching entirely and route straight to the parent classloader, ensuring single-instance class identity application-wide.
- **Class-Level Exclusion ([`excludeClass`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L264))**:
  Allows targeting specific individual FQCN class names for exclusion.

## 5. Zero-Downtime Hot Reloading (`reload()`) and Garbage Collection

The signature capability of `SiblingClassLoader` is enabling zero-downtime hot reloading of modified application classes without restarting the JVM process.

```mermaid
graph TD
    Trigger[ContextReloadingTimer Detects File Change] --> Mode{Reload Mode?}

    subgraph SoftMode["Soft Reload: SiblingClassLoader.reload()"]
        Invalidate[Invalidate Root ResourceIndex]
        ReleaseRM[Reset ResourceManagers & Delete Old Temp JARs]
        LeaveSiblings[leave(): Detach Non-Firstborn Siblings]
        Rescan[Re-scan Directories & Recreate Sibling Entries]
        Invalidate --> ReleaseRM --> LeaveSiblings --> Rescan
    end

    subgraph HardMode["Hard Reload: Instantiate New SiblingClassLoader"]
        NewSCL[Create Fresh SiblingClassLoader Group]
        OldClassLoader[Old ClassLoaders & Class Instances<br/>Unreferenced and Collected by JVM GC]
        NewSCL --> OldClassLoader
    end

    Mode -->|Soft| SoftMode
    Mode -->|Hard| HardMode
```

- **Soft Reload (`SiblingClassLoader.reload()`)**:
  Synchronizing on `root`, [`reload()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L394) invalidates the cached `ResourceIndex` ([`invalidateResourceIndex()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L670)), calls `reset()` on each `ResourceManager` along the firstborn chain (which deletes previous temporary working JAR copies in `LocalResourceManager.release()`), detaches non-firstborn JAR siblings via [`leave()`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L441), and re-scans directories to attach fresh sibling entries. The `ResourceIndex` is rebuilt lazily on the next lookup.
- **Hard Reload (Full ClassLoader Group Replacement & Metaspace GC)**:
  Because the JVM specification forbids re-defining an already loaded `Class<?>` instance within the same `ClassLoader`, when bytecode replacement is required (`reloadMode: "hard"`), the context builder severs references to the previous `SiblingClassLoader` and spawns an entirely fresh `SiblingClassLoader` group initialized from disk. With all references severed, the obsolete classloader and its loaded class definitions in JVM Metaspace become eligible for full Garbage Collection (GC), preventing Metaspace memory leaks.
- **Reload Counter Metric ([`reloadedCount`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java#L96))**:
  Atomically tracks (`AtomicInteger`) the total number of reload events performed per classloader instance, exposing operational observability metrics via `toString()`.

> 🔍 **Related Detailed Mechanisms**
> - For the periodic filesystem monitoring pipeline triggering `reload()`, see [Aspectran Reloading Mechanism](/en/docs/mechanisms/aspectran-reloading-mechanism/).
> - For how classloaders are instantiated and bound into containers, see [ActivityContext Building Process](/en/docs/mechanisms/activity-context-building/).
> - For how services isolate and look up classloaders, see [Aspectran Service Architecture](/en/docs/mechanisms/aspectran-services/).

## 6. Next Steps: Exploring Detailed Mechanisms

To examine how filesystem modifications are detected in real time to coordinate zero-downtime classloader and context reloads, refer to the [Aspectran Reloading Mechanism](/en/docs/mechanisms/aspectran-reloading-mechanism/) guide.

To inspect how all mechanisms and packages interconnect across the entire framework, refer to the **[Aspectran Detailed Mechanisms Index](/en/docs/mechanisms/)**.
