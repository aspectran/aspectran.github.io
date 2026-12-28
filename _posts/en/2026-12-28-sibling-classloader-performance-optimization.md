---
subheadline: Case Study
title: "Optimizing SiblingClassLoader with an AI Assistant: 48x Faster Resource Miss Lookups and 8.6x Faster Cold Class Loading"
teaser: "How an AI-assisted performance audit of Aspectran's long-standing SiblingClassLoader and auto-reloading subsystem uncovered hidden O(N) scans, exception stack-trace overhead, and redundant stat syscalls—delivering up to a 48x speedup."
categories:
  - architecture
tags: [Aspectran, SiblingClassLoader, ClassLoader, Performance, Optimization, ContextReloading, JVM, Case Study, Refactoring]
published: true
mermaid: true
---

{% capture info_message %}
**Case Study:** This article candidly documents how Aspectran's proprietary sibling-first classloader ([`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java)) and resource monitoring subsystem (`ContextReloadingTask`, `ContextReloadingTimer`) were thoroughly audited in collaboration with an **AI coding assistant (Gemini)** to diagnose structural bottlenecks that had been silently hurting performance, implement targeted optimizations, and verify the gains with before/after benchmarks.
{% endcapture %}
{% include alert.liquid info=info_message %}

When developing and maintaining a framework over many years, it is tempting to leave core components untouched under the comforting rationale that **"it has been working reliably without issues, so why risk changing it?"** This is especially true for sensitive subsystems like JVM class loading—once functional correctness is established, it is rarely a top priority to inspect how many hidden object allocations or system calls happen under the hood.

Aspectran's [`SiblingClassLoader`](https://github.com/aspectran/aspectran/blob/master/core/src/main/java/com/aspectran/core/context/resource/SiblingClassLoader.java) was one such component. Designed back in 2014, it had faithfully served as the backbone for modular virtual classpaths and zero-downtime reloading ([`SiblingClassLoader` Architecture](/en/docs/mechanisms/aspectran-classloader/), [Auto-Reloading Mechanism](/en/docs/mechanisms/aspectran-reloading-mechanism/)). Recently, however, a simple question came to mind: **"Is there still room to improve `SiblingClassLoader` from a performance standpoint?"**

To be completely transparent, I did not uncover and implement these optimizations entirely on my own. I handed `SiblingClassLoader.java` and `ResourceManager.java` to an AI assistant (Gemini) for a performance review, and then extended the audit to the reloading mechanism (`ContextReloadingTask.java`, `ContextReloadingTimer.java`). Together, we pinpointed several surprising bottlenecks that had gone unnoticed for years.

When we measured the resulting changes with a benchmark, the numbers exceeded expectations: resource miss lookups became **roughly 48x faster**, cold `java.*` class loading **roughly 8.6x faster**, and initialization across 50 JARs **about 37% shorter**. Although it feels a little humbling, I want to share this transparent engineering story of how collaborating with an AI assistant elevated Aspectran's core engine to the next level.
<!--more-->

## 1. What Was Hurting Performance: Five Hidden Bottlenecks

While the previous `SiblingClassLoader` and resource management layer worked cleanly from a functional standpoint, examining the runtime hot paths and startup initialization paths from a profiling perspective revealed five compounding inefficiencies.

### 1.1 `ClassNotFoundException` Overhead on Every Parent-Delegated Class Load

Because `SiblingClassLoader` uses a sibling-first delegation strategy, `loadClass()` searches local and sibling repositories before delegating upward to the parent classloader. The previous code looked like this:

```java
// SiblingClassLoader.loadClass() before optimization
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

On the surface, this looks like a harmless try-catch block. However, when `findClass()` fails to locate bytecode, it executes `throw new ClassNotFoundException(name)`. Constructing an exception in Java forces the **JVM to capture and populate the current thread's stack trace (`fillInStackTrace()`)**.

That meant **every single initial load** of a parent-delegated class—`java.lang.String`, `java.util.List`, third-party library classes, and framework internals—allocated an exception object and captured a stack trace only to immediately catch and discard it. Even `java.*` classes, which user-defined classloaders are prohibited from defining by the JVM specification, went through this full sibling scan and exception path every time.

### 1.2 Per-Lookup `O(N)` Sibling Traversal and `ArrayDeque` / `Enumeration` Allocations

`SiblingClassLoader` organizes directories and JAR archives as a tree of linked sibling loaders. Previously, every call to `findResource()` or `loadClassData()` performed the following work:

1. Calling `getAllSiblings()` allocated a new `ArrayDeque<>()` and an anonymous `Iterator`.
2. During breadth-first traversal, `queue.addAll(current.getSiblings())` copied the internal array of each `CopyOnWriteArrayList`.
3. `ResourceManager.findResources()` allocated yet another anonymous `Enumeration` wrapper.
4. Across `N` sibling loaders (for example, 50 to 100+ JARs in a `lib/` directory), it sequentially probed every sibling's `ResourceEntries` (`LinkedHashMap`) from start to finish.

The worst-case cost occurred on **misses**. Before delegating to the parent classloader, `SiblingClassLoader` scanned all 50+ JAR maps sequentially only to conclude that the class or resource was not present locally.

### 1.3 Redundant Path Normalization Repeated for Every Sibling

`ResourceManager.findResources()` stripped leading and trailing `/` characters once before iterating over siblings. Yet inside the loop, each sibling's `ResourceEntries.get()` invoked `normalizeResourceName()` all over again—replacing `\` with `/` and re-checking leading and trailing slashes **once per sibling**. With 50 siblings, the exact same lookup string was normalized 50 times in a row.

### 1.4 Tens of Thousands of Hidden `stat` Syscalls Inside `File.toURI()`

To avoid file locking, `LocalResourceManager` copies each JAR file into a temporary working directory (`_resource_*`) and iterates through all `JarEntry` items, calling `ResourceEntries.putResource(File, JarEntry)`:

```java
// ResourceEntries.putResource(File, JarEntry) before optimization
url = new URI(JAR_URL_PREFIX + file.toURI() + JAR_URL_SEPARATOR + resourceName).toURL();
```

The catch is that `File.toURI()` internally invokes `file.isDirectory()`, which triggers a filesystem **`stat` syscall** every single time. Across 50 JARs totaling 25,000 entries, it called `file.toURI()` 25,000 times on the exact same unchanging JAR path—wasting tens of thousands of syscalls and URI string concatenations.

In addition, temporary working JAR files lingered on disk and accumulated in `deleteOnExit()` hooks across `reload()` or `leave()` cycles instead of being cleaned up eagerly, and `loadClassData()` always read bytes through `input.readAllBytes()` (allocating an 8KB buffer and copying arrays) even when the exact class file size was already known.

### 1.5 Hidden Waste and Self-Interruption Risk in Auto-Reloading (`ContextReloadingTask`, `ContextReloadingTimer`)

Auditing the auto-reloading subsystem alongside `SiblingClassLoader` uncovered similar issues:

* **`ContextReloadingTask.setResources()`**: For every single one of the tens of thousands of `jar:` entry URLs returned by `siblingClassLoader.getAllResources()`, it opened a `JarURLConnection`, resolved `getJarFileURL()`, and called `file.exists()` + `file.lastModified()` redundantly for the same host JAR.
* **`ContextReloadingTask.hasChanged()`**: Storing only `Map<String, Long>` (string path to boxed `Long`) forced `hasChanged()` to allocate a brand-new `new File(filePath)` object for every monitored file on every scan interval, along with `Long` boxing and unboxing.
* **Self-Interruption via `ContextReloadingTimer.stop()`**: When the `ContextReloading-` timer thread detected a change and invoked `serviceLifeCycle.restart()`, the teardown phase called `ContextReloadingTimer.stop()`, which executed `executor.shutdownNow()`. That **set the interrupt flag on the `ContextReloading-` thread itself while it was in the middle of tearing down and rebuilding the application context**. Furthermore, scheduling with `initialDelay = 0` triggered a redundant scan immediately after startup timestamps had just been recorded.

## 2. How We Fixed It: Core Optimization Strategies

To eliminate these bottlenecks while preserving full backward compatibility and thread safety, we refactored the resource and reloading layers with the following strategies.

```mermaid
flowchart LR
    Req["loadClass(name) / findResource(name)"] --> CheckJava{"java.* package?"}
    CheckJava -->|Yes| Parent["Delegate directly to parent ClassLoader"]
    CheckJava -->|No| IndexCheck{"Root ResourceIndex empty?"}
    IndexCheck -->|Yes: IDE, etc.| Parent
    IndexCheck -->|No| MapLookup["O(1) single HashMap lookup<br/>(exception-free findLocalClass)"]
    MapLookup -->|Hit| ReadBytes["Content-Length sized readNBytes() -> defineClass()"]
    MapLookup -->|Miss / Excluded| Parent
```

### 2.1 Root `ResourceIndex` Caching: Reducing `O(N)` Scans to `O(1)`

Because the sibling hierarchy only changes during initialization and `reload()`, the `root` `SiblingClassLoader` now lazily constructs and caches an immutable `volatile ResourceIndex` snapshot containing a flattened `SiblingClassLoader[]` array and a unified `HashMap<String, Object>` of all sibling resources.

* Unique entries (the vast majority of classes and resources) store the **`URL` directly as the map value** without any wrapper list allocation; only keys present in multiple siblings (such as `META-INF/MANIFEST.MF`) store a breadth-first `List<URL>`.
* `findResource()`, `findResources()`, and `loadClassData()` no longer allocate `ArrayDeque`, `Iterator`, or `Enumeration` objects per lookup—whether there are 50 JARs or 500 JARs, resolution takes a **single `HashMap.get()`**.
* Any structural mutation (`addSibling()`, `leave()`, `reload()`, or `ResourceManager.onResourceChanged()`) invalidates `root.resourceIndex` so it is rebuilt cleanly on the next lookup.

### 2.2 Streamlining the `loadClass()` Hot Path

* **Early `java.*` Delegation**: If `name.startsWith("java.")`, `loadClass()` bypasses local and sibling searching altogether and delegates straight to the parent classloader.
* **Exception-Free `findLocalClass()`**: Since `SiblingClassLoader` is `final`, `loadClass()` calls an internal `findLocalClass()` helper that returns `null` on a miss instead of throwing and catching `ClassNotFoundException`. Direct external callers of `findClass()` still receive `ClassNotFoundException` per the standard contract.
* **Direct `parent.loadClass()` & Empty-Loader Fast-Path**: Standard class names delegate via `parent.loadClass(name)` instead of `@CallerSensitive`/JNI `Class.forName(name, false, parent)`, and when `index.isEmpty()` (such as in IDE runs where `resourceLocations` are bypassed), `loadClassData()` returns `null` immediately without string conversion.
* **Pre-Sized Bytecode Reads**: `loadClassData()` checks `URLConnection.getContentLengthLong()` and uses `input.readNBytes((int) contentLength)` when known to avoid intermediate buffer resizing copies.

### 2.3 JAR URL Prefix Precomputation, Single Normalization, and Eager Temp Cleanup

* `LocalResourceManager.findResourceFromJAR()` computes `jarUrlPrefix` **once per JAR** and passes it to `ResourceEntries.putResource(jarUrlPrefix, entry)`, eliminating thousands of `file.toURI()` `stat` syscalls.
* `ResourceEntries.normalizeName()` uses single-pass index slicing, and `getNormalized()` looks up pre-normalized keys directly without re-normalizing across siblings.
* `LocalResourceManager.release()` eagerly deletes obsolete temporary JAR files and working directories (`workResourceFile`, `workResourceDir`) during `reload()` or `leave()`.
* `reloadedCount` was also updated to `AtomicInteger`, and `excludePackage`/`excludeClass` were hardened with `synchronized` immutable `Set.copyOf(...)` snapshots published via `volatile`.

### 2.4 Refining `ContextReloadingTask` and `ContextReloadingTimer`

* `ContextReloadingTask.setResources()` deduplicates `jar:` URL prefixes before `!/` in a `Set<String>` (`seenJarPrefixes`), resolving each physical JAR archive via `JarURLConnection` only once.
* Introducing `MonitoredResource` (`File` + primitive `long lastModified`) backed by an indexed `ArrayList` eliminates all per-scan `File` allocations, `Iterator` allocations, and `Long` boxing.
* `ContextReloadingTimer` switches to `scheduleWithFixedDelay(task, scanIntervalSeconds, scanIntervalSeconds, ...)` to skip the redundant `t = 0` scan and prevent catch-up bursts, while `stop()` uses `executor.shutdown()` under `synchronized` control so an active restart running on the timer thread never interrupts itself.

## 3. Before/After Benchmark Verification

To verify the real-world impact rather than relying on theory, we benchmarked the commit immediately before optimization (`fbc57f2b8`) against the optimized implementation (`6fb60b18c`) under identical conditions.

* **Environment**: Linux (WSL2), JDK 21
* **Dataset**: 50 JAR archives (500 `.class` entries + `META-INF/MANIFEST.MF` each, ~25,050 entries total), measured after JIT warmup

| Benchmark Scenario | Before (`BEFORE`) | After (`AFTER`) | Speedup |
| :--- | ---: | ---: | :--- |
| **Init + Index Build** (50 JARs, ~25k entries) | `184.65 ms` | `116.66 ms` | **~1.6x** (~37% faster) |
| **`findResource` Hit — First JAR** (100k calls) | `75.18 ms` | `5.01 ms` | **~15x** |
| **`findResource` Hit — Last JAR** (100k calls) | `28.40 ms` | `4.61 ms` | **~6.2x** |
| **`findResource` Miss** (100k calls) | `208.00 ms` | `4.34 ms` | **~48x** |
| **`findResources` Multi-Hit** (50 × `MANIFEST.MF`, 20k calls) | `43.06 ms` | `16.06 ms` | **~2.7x** |
| **Cold `loadClass` — `java.*`** (50 JARs, 500 loads) | `6.93 ms` | `0.81 ms` | **~8.6x** |
| **Cold `loadClass` — Parent Class** (50 JARs, 200 loads) | `2.99 ms` | `0.54 ms` | **~5.5x** |
| **Cold `loadClass` — Empty/IDE Loader** (7,000 loads) | `27.84 ms` | `5.05 ms` | **~5.5x** |

The standout result is the **over 48x speedup on resource misses (`208.00 ms` → `4.34 ms`)**. Previously, lookup latency scaled linearly with the number of JARs; after optimization, first-JAR hits, last-JAR hits, and complete misses all settle into a flat `4–5 ms` `O(1)` band for 100,000 calls.

In addition, all 377 tests in `aspectran-core`—including new unit tests added to `ResourceEntriesTest`, `SiblingClassLoaderTest`, and `ContextReloadingTest`—passed with zero failures or regressions.

## 4. Lessons Learned

Beyond a handful of targeted code improvements, this experience offered three valuable takeaways on maintaining an open-source framework in the AI era:

1. **Invisible costs hide even in "rock-solid" code.**
   Idiomatic patterns like catching an expected `ClassNotFoundException` or calling `File.toURI()` inside an indexing loop pass every functional test silently, yet create order-of-magnitude overhead at scale.
2. **The objectivity of a fresh perspective (AI-assisted code review).**
   When you authored a codebase yourself, knowing its original intent makes it easy to overlook incidental inefficiencies. Asking an AI assistant for an unbiased performance audit surfaced everything from `SiblingClassLoader`'s `O(N)` lookup path down to the subtle self-interruption risk inside `ContextReloadingTimer.stop()`.
3. **Optimization always ends with measurement and tests.**
   Every optimization hypothesis still needs concrete benchmarks and rigorous tests—such as verifying `AtomicInteger` thread-safety inspections and ensuring timer threads are never interrupted during self-restarts—before it earns its place in production.

Aspectran will continue combining proven core stability with ongoing profiling and architectural refinement to deliver both developer productivity and peak runtime efficiency.

## 📚 Official Documentation

If you are new to `SiblingClassLoader` or want to explore its sibling-first delegation strategy, exclusion rules, and the full context auto-reloading pipeline in detail, check out the official documentation below:

*   **[SiblingClassLoader: Dynamic and Flexible Class Loading](/en/docs/mechanisms/aspectran-classloader/)**
*   **[Aspectran Auto-Reloading Mechanism: Deep Dive](/en/docs/mechanisms/aspectran-reloading-mechanism/)**
