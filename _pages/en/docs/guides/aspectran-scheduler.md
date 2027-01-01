---
title: "Aspectran Scheduler: Task Automation with Translets"
subheadline: Core Guides
---

Aspectran Scheduler is a powerful feature that allows specific tasks within an application to be executed at a set time or periodically. With this feature, developers can easily implement and manage various background tasks such as batch jobs, data synchronization, and report generation using Aspectran's core component, the **Translet**.

## 1. Core Architecture: Built-in Quartz-based Framework

The most important feature of Aspectran Scheduler is that it has a **powerful scheduling framework based on the Quartz scheduler built into its core**. Developers can immediately activate and use the scheduling feature with just the configuration rules provided by Aspectran, without the complex process of integrating a separate scheduling library themselves.

The core is the **`SchedulerService`** interface, and Aspectran provides `DefaultSchedulerService`, which uses Quartz as the default implementation of this interface. When a job fires, `ActivityLauncherJob` internally creates a `JobActivity` (`Mode.SCHEDULER`) and adapts Quartz's `JobExecutionContext` into Aspectran's standard request/response model via `QuartzJobRequestAdapter` and `QuartzJobResponseAdapter` to execute the target Translet. Therefore, developers do not need to worry about the complex internal workings of scheduling and can easily automate the tasks they want using the **Translet** they know best.

## 2. How to Configure the Scheduler

### Prerequisite: Enabling the Scheduler Service (`aspectran-config.apon`)

Even if you define `<schedule>` rules or `@Schedule` annotations, the scheduler service does not start by default. You must enable `scheduler.enabled` in `aspectran-config.apon` (or programmatically via `SchedulerConfig`) so that `DefaultSchedulerService` is created and started.

```apon
scheduler: {
    startDelaySeconds: 3
    waitOnShutdown: true
    enabled: true
}
```

| Option | Default | Description |
| :--- | :---: | :--- |
| `enabled` | `false` | Specifies whether the built-in scheduler service is enabled. Must be set to `true` for schedules to run. |
| `startDelaySeconds` | `0` | Global delay (in seconds) before the first execution after the scheduler service starts. This value is added to each trigger's `startDelaySeconds` and applied to the initial firing time (`firstFireTime`) of both `simple` and `cron` triggers. (If explicitly set to a negative number, it defaults to `3` seconds.) |
| `waitOnShutdown` | `false` | Specifies whether to wait for currently running scheduled jobs to complete when the application shuts down. |

Once the scheduler service is enabled, Aspectran provides two main ways to configure schedules.

1. **XML/APON-based Configuration**: A traditional and explicit method where all rules are defined in a configuration file.
2. **Annotation-based Configuration**: A modern method of defining scheduling rules directly in a Java class using annotations.

### Method 1: XML/APON-based Configuration

This approach explicitly defines the scheduler bean and schedule rules (`<schedule>`) in an XML or APON file.

#### Step 1: Define the Scheduler Bean

Define a bean that creates the scheduler instance. Using the `QuartzSchedulerFactoryBean` provided by Aspectran is the most concise and recommended method.

```xml
<bean id="scheduler1" class="com.aspectran.core.scheduler.support.QuartzSchedulerFactoryBean">
    <property type="properties" name="quartzProperties">
        <entry name="org.quartz.scheduler.instanceName">MyScheduler</entry>
        <entry name="org.quartz.threadPool.threadCount">10</entry>
        <!-- All other Quartz properties... -->
    </property>
</bean>
```

In addition to `quartzProperties`, `QuartzSchedulerFactoryBean` supports the following properties:

- **`schedulerName`**: Sets the Quartz `Scheduler` instance name (takes precedence over `org.quartz.scheduler.instanceName`).
- **`exposeSchedulerInRepository`**: Specifies whether to expose the created `Scheduler` in Quartz's global `SchedulerRepository`. Defaults to `false`, removing it from the global repository so that its lifecycle is exclusively managed by the Aspectran context. Set to `true` only if you need to look up the scheduler via `SchedulerRepository` from outside Aspectran.

> 💡 **Quartz Property Settings**
>
> The detailed behavior of the Quartz scheduler, such as the `threadPool` and `jobStore`, can be controlled through a wide variety of properties. For detailed information on all properties, please refer to the [Quartz Official Documentation](https://www.quartz-scheduler.org/documentation/). (Aspectran 9 embeds Quartz 2.5.x.)

#### Step 2: Define the `<schedule>` Rule

Using the defined scheduler bean, define a `<schedule>` rule group. This rule represents a **group of jobs that share a single execution cycle (trigger)**.

```xml
<schedule id="my-schedule">
    <description>Generates daily reports and archives logs every day at 2 AM.</description>

    <!-- 1. Define when to execute (trigger) -->
    <scheduler bean="scheduler1">
        <trigger type="cron">
            expression: 0 0 2 * * ?
        </trigger>
    </scheduler>

    <!-- 2. Define what to execute (job) -->
    <job translet="/batch/daily-report"/>
    <job translet="/batch/log-archive"/>
</schedule>
```

The same rule written in pure **APON** format looks like this:

```apon
schedule: {
    id: my-schedule
    description: {
        content: Generates daily reports and archives logs every day at 2 AM.
    }
    scheduler: {
        bean: scheduler1
        trigger: {
            type: cron
            expression: {
                expression: 0 0 2 * * ?
            }
        }
    }
    job: {
        translet: /batch/daily-report
    }
    job: {
        translet: /batch/log-archive
    }
}
```

#### Main Attributes of `<schedule>`, `<scheduler>`, and `<job>`

- **`<schedule>`**
  - `id` (Required): A unique identifier for the schedule rule. Used as Quartz's JobGroup and TriggerGroup name.
  - `isolated`: Whether to bypass distributed locking in a clustered environment and run independently on every node (`true` or `false`, default `false`).
  - `disabled`: Whether to initialize the entire schedule in a disabled state (`true` or `false`, default `false`).
- **`<scheduler>`**
  - `bean`: Specifies the ID (or `class:...` directive) of the Quartz `Scheduler` bean that manages this schedule. If omitted, the `defaultSchedulerBean` configured in `<settings>` is used:
    ```xml
    <settings>
        <setting name="defaultSchedulerBean" value="scheduler1"/>
    </settings>
    ```
- **`<job>`**
  - `translet` (Required): The name of the Translet to execute when the trigger fires.
  - `isolated`: Whether this individual job runs independently on every node without distributed locking (`true` or `false`, default `false`).
  - `disabled`: Whether this individual job is disabled (`true` or `false`, default `false`).

### Method 2: Annotation-based Configuration

Using the `@Schedule` annotation, you can declaratively handle everything from defining the scheduler bean to setting up jobs and triggers, all within a single Java class. This has the advantage of increasing code cohesion and minimizing XML configuration. (The class must be annotated with `@Component` and located in a package scanned by `context.scan` in `aspectran-config.apon`.)

#### `@Schedule` Annotation Usage Example

The following example defines a scheduler bean, a schedule rule, and the Translet that the job will execute, all in a single `AnnotatedScheduledTasks.java` class.

```java
@Component
@Bean("annotatedScheduledTasks")
@Schedule(
    id = "annotated-schedule",
    scheduler = "annotatedScheduler", // Scheduler bean created below (uses defaultSchedulerBean if omitted)
    cronTrigger = @CronTrigger(
        expression = "0/10 * * * * ?" // Run every 10 seconds
    ),
    jobs = {
        @Job(translet = "/annotated/job1") // Or shorthand @Job("/annotated/job1")
    }
)
public class AnnotatedScheduledTasks {

    // 1. Define the Translet that the job will execute
    @Request("/annotated/job1")
    @Transform(FormatType.TEXT)
    public String myScheduledTask() {
        return "Annotation-based job executed at " + LocalDateTime.now();
    }

    // 2. Define the scheduler bean
    @Bean("annotatedScheduler")
    public org.quartz.Scheduler createScheduler() throws SchedulerException {
        // Load or create Quartz properties as needed
        Properties props = new Properties();
        props.put("org.quartz.scheduler.instanceName", "AnnotatedScheduler");
        props.put("org.quartz.threadPool.threadCount", "5");

        SchedulerFactory factory = new StdSchedulerFactory(props);
        return factory.getScheduler();
    }

}
```

- **`@Schedule`**: Attached at the class level to define a schedule rule. It provides `id`, `scheduler` bean name (falls back to `defaultSchedulerBean` when omitted), trigger (`cronTrigger` or `simpleTrigger`), an array of `jobs`, as well as `isolated` and `disabled` attributes.
- **`@Job`**: Specifies the Translet to be executed within the `jobs` attribute of `@Schedule`. Because `value` is an alias for `translet`, you can write `@Job("/annotated/job1")` concisely. It also supports per-job `isolated` and `disabled` attributes.
- **`@Request`**: Defines the actual method that handles the `translet` name specified in `@Job`. In other words, this method becomes the body of the scheduled task.
- **`@Bean` Method**: Creates and registers as a bean the Quartz `Scheduler` instance that will be referenced by the `scheduler` attribute of `@Schedule`.

### Trigger Type Detailed Description

Triggers precisely control when a job group is executed. They can be configured through the `<trigger>` element in XML (defaults to `cron` if the `type` attribute is omitted) or the `@SimpleTrigger` and `@CronTrigger` annotations in the annotation-based approach.

#### `simple` Trigger: Interval-based Repetition

The `simple` trigger is used to repeat a task at simple intervals, such as "start 10 seconds from now, and run every hour, for a total of 5 times." It is best suited for repeating a task a set number of times or indefinitely at a specific interval.

**Main Attributes:**

| Attribute | Description |
| :--- | :--- |
| `startDelaySeconds` | The time to delay the first execution after the scheduler has started (in seconds) |
| `intervalInMilliseconds` | Repetition interval in milliseconds (`long`) |
| `intervalInSeconds` | Repetition interval in seconds |
| `intervalInMinutes` | Repetition interval in minutes |
| `intervalInHours` | Repetition interval in hours |
| `repeatCount` | The number of times to repeat after the first execution (defaults to `0` for a single execution; `-1` can be used for infinite repeat in XML/APON) |
| `repeatForever` | If set to `true`, repeats indefinitely |
| `misfirePolicy` | Misfire handling policy for missed executions (default: `smartPolicy`) |

> ⚠️ **Important Notes for `simple` Triggers**\
> 1. **Interval Required**: At least one of `intervalInMilliseconds`, `intervalInSeconds`, `intervalInMinutes`, or `intervalInHours` **must be specified**. Do not specify multiple interval properties at once—they are not summed, and the later property overwrites earlier ones.
> 2. **Infinite Repetition in Annotations**: While `repeatCount: -1` works in XML/APON configuration, `@SimpleTrigger` only applies positive values (`repeatCount > 0`). Therefore, **always use `repeatForever = true` for infinite repetition in `@SimpleTrigger`**.

- **Example (XML):** Repeat indefinitely every hour
  ```xml
  <trigger type="simple">
      startDelaySeconds: 10
      intervalInHours: 1
      repeatForever: true
  </trigger>
  ```

- **Example (Annotation):** Start after 5 minutes, and run a total of 10 times at 30-second intervals
  ```java
  @Schedule(
      // ...
      simpleTrigger = @SimpleTrigger(
          startDelaySeconds = 300,
          intervalInSeconds = 30,
          repeatCount = 9 // 1 initial execution + 9 repeats = 10 total executions
      )
      // ...
  )
  ```

#### `cron` Trigger: Schedule-based Reservation

The `cron` trigger is used to execute tasks according to a complex calendar-related schedule, such as "every Friday at 5:30 PM" or "at 1 AM on the last day of every month." It operates based on the powerful **Cron expression**, providing very flexible and powerful scheduling.

**Main Attributes:**

| Attribute | Description |
| :--- | :--- |
| `expression` | A **6-field** Cron expression string that defines the execution schedule (`seconds minutes hours day-of-month month day-of-week`) |
| `misfirePolicy` | Misfire handling policy for missed executions (default: `smartPolicy`) |

> 💡 **Aspectran Cron Expression Field Validation**
>
> Although Quartz itself optionally allows a 7th field for the year, Aspectran's `ScheduleRule` validator strictly requires **exactly 6 space-separated fields (`seconds minutes hours day-of-month month day-of-week`)**. Providing 7 fields throws an `IllegalArgumentException`. (Note that in XML `<trigger type="cron">`, `startDelaySeconds` can also be specified as an APON parameter.)

- **Example (XML):** Run every night at 11:50 PM
  ```xml
  <trigger type="cron">
      expression: 0 50 23 * * ?
  </trigger>
  ```

- **Example (Annotation):** Run every week from Monday to Friday, at 9:30 AM
  ```java
  @Schedule(
      // ...
      cronTrigger = @CronTrigger(expression = "0 30 9 ? * MON-FRI")
      // ...
  )
  ```

### Misfire Policies: Handling Missed Executions

A misfire occurs when a trigger "misses" its firing time because the scheduler was down or there were no available threads in the Quartz thread pool. You can define how the scheduler should handle such situations using the `misfirePolicy` attribute.

#### How Misfires are Detected: `misfireThreshold`

The decision of whether a trigger has "misfired" depends on the `org.quartz.jobStore.misfireThreshold` property (defined in milliseconds). This threshold represents the **"grace period"** that the scheduler allows before a trigger is officially considered to have misfired.

- **Within Threshold:** If the delay is within the threshold of the scheduled firing time, the scheduler simply fires the trigger as soon as possible without applying any misfire policy.
- **Exceeding Threshold:** If the delay exceeds the threshold, the trigger is marked as misfired, and the configured `misfirePolicy` is then applied.

By default, Quartz sets this to 60,000 milliseconds (1 minute). You can adjust this value in the `quartzProperties` of your scheduler bean:

```xml
<bean id="scheduler1" class="com.aspectran.core.scheduler.support.QuartzSchedulerFactoryBean">
    <property type="properties" name="quartzProperties">
        <!-- Set misfire threshold to 30 seconds -->
        <entry name="org.quartz.jobStore.misfireThreshold">30000</entry>
        <!-- ... other properties ... -->
    </property>
</bean>
```

#### Available Policies for `cron` Trigger

| Policy | Default | Description |
| :--- | :---: | :--- |
| `smartPolicy` | **Default** | Executes the first missed firing immediately and discards others (same as `fireOnceNow`). |
| `fireOnceNow` | - | Executes the first missed firing immediately and discards others. |
| `doNothing` | - | Discards all missed firings and waits for the next scheduled time. |
| `ignoreMisfires` | - | Executes all missed firings as soon as possible. |

#### Available Policies for `simple` Trigger

| Policy | Default | Description |
| :--- | :---: | :--- |
| `smartPolicy` | **Default** | Automatically determined based on repetition type:<br>• **One-shot (`repeatCount=0`)**: Same as `fireNow`<br>• **Fixed Repeat**: Same as `rescheduleNowWithExistingRepeatCount`<br>• **Infinite Repeat**: Same as `rescheduleNextWithRemainingCount` |
| `fireNow` | - | Executes the first missed firing immediately and discards others. |
| `rescheduleNowWithExistingRepeatCount` | - | Reschedules to fire immediately, keeping the remaining repeat count unchanged. |
| `rescheduleNowWithRemainingRepeatCount` | - | Reschedules to fire immediately, but the first missed firing counts toward the repeat count. |
| `rescheduleNextWithExistingCount` | - | Waits for the next scheduled time, keeping the remaining repeat count unchanged. |
| `rescheduleNextWithRemainingCount` | - | Reschedules to the next scheduled time, **updating (decrementing) the remaining `repeatCount` to reflect the number of missed firings**. |
| `ignoreMisfires` | - | Executes all missed firings as soon as possible. |

#### Configuration Examples

Use camelCase aliases (such as `doNothing`) in XML/APON configurations, and `MisfirePolicy` enum constants (such as `MisfirePolicy.DO_NOTHING`) in Java annotations.

- **Example (XML):**
  ```xml
  <trigger type="cron">
      expression: 0 0 2 * * ?
      misfirePolicy: doNothing
  </trigger>
  ```

- **Example (Annotation):**
  ```java
  @CronTrigger(
      expression = "0 0 2 * * ?",
      misfirePolicy = MisfirePolicy.DO_NOTHING
  )
  ```

### Understanding the Translet Execution Context

Translets executed by the scheduler run in a **`Mode.SCHEDULER`** context (`JobActivity`) rather than an HTTP web request:

- **Request Adapter (`QuartzJobRequestAdapter`)**: Wraps Quartz's `JobExecutionContext`. If your job logic needs the scheduled firing time or Quartz metadata, you can retrieve the underlying `JobExecutionContext` via `translet.getRequestAdaptee()`.
- **Response Adapter (`QuartzJobResponseAdapter`)**: Instead of sending a network response to a client, it captures the rendered output of the Translet into an in-memory `OutputStringWriter` so it can be recorded in job execution logs.

## 3. Schedule Job Logging and Monitoring

It is very important to check the execution status of scheduled tasks and to debug them. Aspectran supports detailed logging of schedule job execution events through Logback.

### Logging Mechanism

Aspectran Scheduler logs events such as the start (`START`), veto (`VETOED`), success (`SUCCESS`), and failure (`FAILURE`) of a job through the `com.aspectran.core.scheduler.activity.ActivityJobReporter` class. This reporter is linked with Quartz's `JobListener` (`ActivityJobListener`) to record key information that occurs during the job's lifecycle.

- **`DEBUG` level**: Normal execution events (`START`, `VETOED`, `SUCCESS`) are logged at `DEBUG` level. Therefore, you must set the `ActivityJobReporter` logger level to `debug` (or `trace`) to record execution history in your log files.
- **`ERROR` level**: Failures where an exception is thrown during job execution (`FAILURE`) are logged at `ERROR` level along with the stack trace.
- **`TRACE` level**: Skipped executions due to an inactive scheduler service (`service=inactive`) or a disabled schedule/job (`job=disabled`) are logged at `TRACE` level.

### Logging Job Execution Results

If you want to include the actual execution result of a task in the log message, you can specify a response method for the Translet that the job executes. When a Translet returns a value and has a transformation defined (e.g., `@Transform(FormatType.TEXT)`), Aspectran includes this response in the `SUCCESS` log entry.

For example, if a job is configured as follows:

```java
@Request("test/schedule/count.job")
@Transform(FormatType.TEXT)
public String count() {
    int count = counter.incrementAndGet();
    return "Count: " + count;
}
```

The success log will include the `response` field:

```log
DEBUG ... SUCCESS {group=countSchedule, name=test/schedule/count.job, ..., response=Count: 1}
```

> 💡 **Tip for Log Readability**\
> While Translets support various response formats, using a concise format like **`FormatType.TEXT`** is highly recommended for log messages to ensure the logs remain readable and efficient.

### Logback Configuration Example

To manage scheduler logs in a separate file, you can use Logback's `SiftingAppender` and Aspectran's `LoggingGroupDiscriminator`. The following is an example based on the configuration of the `gs-scheduler` example project.

```xml
<!-- app/config/logging/included/logback-scheduler.xml -->
<included>

    <appender name="SIFT-SCHEDULER" class="ch.qos.logback.classic.sift.SiftingAppender">
        <discriminator class="com.aspectran.logging.LoggingGroupDiscriminator">
            <key>LOGGING_GROUP</key>
            <defaultValue>root</defaultValue>
        </discriminator>
        <sift>
            <appender name="FILE-SCHEDULER-${LOGGING_GROUP}" class="ch.qos.logback.core.rolling.RollingFileAppender">
                <file>${aspectran.basePath:-app}/logs/${LOGGING_GROUP}-scheduler.log</file>
                <rollingPolicy class="ch.qos.logback.core.rolling.SizeAndTimeBasedRollingPolicy">
                    <fileNamePattern>${aspectran.basePath:-app}/logs/archived/${LOGGING_GROUP}-scheduler.%d{yyyy-MM-dd}.%i.log</fileNamePattern>
                    <maxFileSize>10MB</maxFileSize>
                    <maxHistory>30</maxHistory>
                    <totalSizeCap>1GB</totalSizeCap>
                </rollingPolicy>
                <encoder class="ch.qos.logback.classic.encoder.PatternLayoutEncoder">
                    <charset>UTF-8</charset>
                    <pattern>%-5level %d{yyyy-MM-dd HH:mm:ss.SSS} [%thread] %msg%n</pattern>
                </encoder>
            </appender>
        </sift>
    </appender>

    <!-- Sends logs from ActivityJobReporter to the SIFT-SCHEDULER appender. -->
    <logger name="com.aspectran.core.scheduler.activity.ActivityJobReporter" level="debug" additivity="false">
        <appender-ref ref="SIFT-SCHEDULER"/>
    </logger>

</included>
```

If you include the above configuration in your main `logback.xml` file (`<include file=".../logback-scheduler.xml"/>`), all logs from `ActivityJobReporter` will be recorded in a separate scheduler log file based on the `LOGGING_GROUP` value. `LOGGING_GROUP` is automatically populated from `context.name` in `aspectran-config.apon`, which separates scheduler logs per context in multi-context deployments. When `context.name` is not specified, the default `LOGGING_GROUP` is `root`, so the log file is created at `app/logs/root-scheduler.log`.

### Checking the Log File

After running the application, you can monitor the execution logs of the schedule jobs by checking the `root-scheduler.log` file in the `logs` directory under the configured `aspectran.basePath` (default `app`).

## 4. Dynamic Scheduler Control: Shell Command and Java API

You can inspect, pause, or resume specific schedules and jobs at runtime without restarting the application.

### Aspectran Shell Built-in `job` Command

In Aspectran Shell environments, the built-in `job` command (`com.aspectran.shell.command.builtins.JobCommand`) lets you inspect and toggle scheduled jobs from the CLI:

```text
job -l [keywords]             # List all scheduled jobs (optionally filtered by keywords)
job -d [translet_name]        # Show detailed APON rules for a job or all schedules
job -enable <translet_name>   # Enable an individual job
job -disable <translet_name>  # Disable an individual job
job -enableSchedule <id>      # Enable an entire schedule group
job -disableSchedule <id>     # Disable an entire schedule group
```

Note that schedules or jobs marked as `isolated="true"` cannot be enabled or disabled via the `job` command.

### `SchedulerService` Programmatic API

In Java code, you can obtain `SchedulerService` via `CoreService.getSchedulerService()` to pause or resume Quartz job executions directly:

- `pauseAll()` / `resumeAll()`: Pauses or resumes all registered Quartz schedulers.
- `pause(scheduleId)` / `resume(scheduleId)`: Pauses or resumes all jobs belonging to the specified `scheduleId`.
- `pauseJob(scheduleId, jobName)` / `resumeJob(scheduleId, jobName)`: Pauses or resumes an individual job (`jobName` = Translet name) within a schedule group.

## 5. Distributed Scheduling in a Clustered Environment

In an environment where multiple nodes operate as a single cluster, it is crucial to prevent the same schedule from being executed multiple times.

Aspectran Core provides the **`ScheduledJobLockProvider`** (`com.aspectran.core.component.schedule.ScheduledJobLockProvider`) SPI interface for this purpose. When running in **Aspectow**'s cluster Gateway mode, Aspectow automatically registers its Redis-based implementation, **`RedisScheduledJobLockProvider`** (`com.aspectran.aspectow.node.redis.RedisScheduledJobLockProvider`), ensuring safe distributed task execution across the cluster.

### How Distributed Locking Works

Just before a scheduled task executes, `ActivityLauncherJob` builds a unique lock key combining the context name, schedule ID, Translet name, and the scheduled fire time (`job-lock:[<contextName>:]<scheduleId>:<transletName>:<scheduledFireTimeMillis>`), and requests a lock from `ScheduledJobLockProvider`.

Aspectow's `RedisScheduledJobLockProvider` handles the lock in Redis as follows:

1. **Acquire Lock**: The node attempting to perform the task tries to acquire the lock using Redis's `SET NX` with a TTL expiration (`lockTimeout`, default `60` seconds).
2. **Execute Task**: Only the node that first reaches the execution time and acquires the lock performs the actual task.
3. **Skip Execution**: Other nodes that fail to acquire the lock automatically skip the task for that cycle.
4. **Duplicate Prevention & Safety Guarantee**: By default, `releasedOnUnlock` is set to `false`, meaning the lock key is kept in Redis until its TTL expires rather than being deleted immediately when `unlock()` is called after job completion. Combined with the timestamp-based (`scheduledFireTime`) lock key, this prevents nodes with slight clock drifts from re-executing the same execution slot. Even if a node terminates abnormally during a task, the key expires automatically after the TTL so subsequent cycles continue normally.

You can customize the lock timeout and unlock behavior under `cluster.scheduler` in Aspectow's `node-config`:

```apon
cluster: {
    id: my-cluster
    mode: gateway
    scheduler: {
        lockTimeout: 60          # Lock key TTL in seconds (default: 60)
        releasedOnUnlock: false  # Whether to delete the key immediately on unlock (default: false)
    }
}
```

### Execution Control via the `isolated` Attribute

Both schedule rules (`<schedule>`, `@Schedule`) and individual job rules (`<job>`, `@Job`) support the `isolated` attribute to determine whether a task participates in distributed locking or runs independently on every node. (If either the parent `<schedule>` or an individual `<job>` has `isolated="true"`, that job runs in isolated mode.)

| Value | Mode | Behavior | Recommended Use Case |
| :--- | :---: | :--- | :--- |
| `isolated="false"` | Distributed Mode<br>*(Default)* | Only **one node** across the cluster acquires the lock and executes the task (Distributed Lock applied) | Batch jobs, report generation, DB synchronization |
| `isolated="true"` | Isolated Mode | **Every node** executes the task independently at its scheduled time, regardless of cluster state | Local cache refresh, node-specific log collection |

> ⚠️ **Trigger Type Constraints with Distributed Locking (Important)**
>
> In a clustered environment, distributed locking (`isolated="false"`) works reliably only with **`cron` triggers**, where all nodes fire tasks at identical absolute timestamps based on the calendar (e.g., exactly at 00 seconds). This allows all nodes to share the exact same scheduled fire time (`scheduledFireTime`) to compete for the same distributed lock key.
>
> In contrast, **`simple` triggers** (interval-based repetition) compute scheduled fire times relative to node startup times and are susceptible to potential time drift across nodes. Because different nodes will produce different fire times, they cannot form a unified lock key for reliable distributed locking.
>
> For this reason, when cluster-wide distributed locking (`RedisScheduledJobLockProvider`) is enabled in Aspectow Gateway mode, **all schedules configured with a `simple` trigger are automatically forced into isolated mode (`isolated="true"`) by `NodeManagerBuilder`** and executed independently on each node. Therefore, tasks that must run on only a single node across the cluster must be configured using **`cron` triggers**.

### Real-time Control and Monitoring (Aspectow Console - Scheduler Manager)

**Aspectow Console** provides a **Scheduler Manager** screen that allows you to monitor and control schedulers across the entire cluster at a glance. Using the view switcher in the header, you can toggle between the **Dashboard View** for cluster-wide observation and the **Detail View** for controlling a specific node, while also checking whether distributed locking (`Distributed Lock`) is `ENABLED` or `DISABLED`.

#### Dashboard View

Provides macro-level visibility into scheduler status and aggregated logs across all nodes in the cluster.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-dashboard.png" class="border" alt="Scheduler Manager Dashboard View" %}

- **Summary Metric Counters**: Displays cluster-wide totals for `Active Schedules`, `Active Jobs`, `Isolated Items`, and the current `Target Node`.
- **Cluster Nodes Card Grid**: Renders each node as a card showing its title, ID, health indicator (`LIVE`/`DEAD`/`CONNECTING` LED), and counts for schedules, active jobs, and isolated items. Clicking a node card switches immediately to its Detail View with a pulsing animation.
- **Cluster-Wide Scheduler Log Console**: Streams live scheduler start, stop, execution, and error log events collected from all nodes in the cluster in real time.

#### Detail View

Focuses on monitoring and dynamically controlling scheduler services on a specific node selected via the node selector or dashboard cards.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-detail-view.png" class="border" alt="Scheduler Manager Detail View Screen" %}

- **Scheduler Service Cards**: Displays each active `SchedulerService` and its `Context` name on the selected node.
- **Schedule & Job Details Table**: Lists each Schedule ID, `Trigger / Expression`, and status badge (`ACTIVE`/`DISABLED`). Expanding a schedule row reveals the `Jobs in this Schedule` list and each job's state.
- **Isolation Indicator & Dynamic Switching**: Items configured with `isolated="true"` (including auto-isolated `simple` triggers in Gateway mode) display a lock icon and have their toggle switches disabled to preserve node-independent execution. Non-isolated schedules and jobs can be enabled or disabled immediately via toggle switches without redeploying the application.
- **Service-Specific Live Scheduler Logs**: Each scheduler service card includes a `Live Scheduler Logs` console tailing logs for that service in real time, with `Clear`, `Expand`, and `Auto-scroll` controls.

#### Bulk Control Modal

Clicking `Bulk Control` in the header lets you enable or disable a specific schedule or job across multiple cluster nodes at once.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-bulk-control.png" class="border" alt="Scheduler Manager Bulk Control Modal" %}

- **Target Node Selection**: Select live cluster nodes to target (with an option to exclude Console nodes).
- **Scope & Action**: Specify an optional service name, target type (`Schedule` or `Job`), and target ID, then execute a bulk `ENABLE` or `DISABLE` action.

## 6. Full Configuration Example and References

A complete example of how to actually configure and use the Aspectran Scheduler can be found in the following GitHub project. This project is a good reference that actually implements all the concepts described in this document.

- **Aspectran Scheduler Example Project**: [https://github.com/aspectran/gs-scheduler](https://github.com/aspectran/gs-scheduler)

## 7. Conclusion

Aspectran Scheduler is a feature that well demonstrates the framework's core philosophy of **abstraction and modularization**. Developers do not need to worry about the complexity of the Quartz API; they can easily automate the tasks they want using the **Translet** they know best, and can choose between **explicit XML/APON-based configuration** and **convenient annotation-based configuration** that best suits their project to perfectly integrate and manage the scheduler as part of the application. Furthermore, the `ScheduledJobLockProvider` SPI and Aspectow's Redis-based distributed locking ensure data integrity and system stability even in large-scale clustered environments.
