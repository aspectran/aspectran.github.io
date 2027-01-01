---
title: "Aspectran Scheduler: Translet을 이용한 작업 자동화"
subheadline: 핵심 가이드
---

Aspectran Scheduler는 애플리케이션 내의 특정 작업을 정해진 시간에 또는 주기적으로 실행할 수 있도록 하는 강력한 기능입니다. 이 기능을 통해 개발자는 배치(Batch) 작업, 데이터 동기화, 리포트 생성 등 다양한 백그라운드 태스크를 Aspectran의 핵심 컴포넌트인 **Translet**을 사용하여 손쉽게 구현하고 관리할 수 있습니다.

## 1. 핵심 아키텍처: 내장된 Quartz 기반 프레임워크

Aspectran Scheduler의 가장 중요한 특징은 **Quartz 스케줄러 기반의 강력한 스케줄링 프레임워크를 코어에 내장**하고 있다는 점입니다. 개발자는 별도의 스케줄링 라이브러리를 직접 통합하는 복잡한 과정 없이, Aspectran이 제공하는 설정 규칙만으로 즉시 스케줄링 기능을 활성화하고 사용할 수 있습니다.

핵심은 **`SchedulerService`** 인터페이스이며, Aspectran은 이 인터페이스의 기본 구현체로 Quartz를 사용하는 `DefaultSchedulerService`를 제공합니다. 스케줄러가 잡을 실행할 때는 내부적으로 `ActivityLauncherJob`이 `JobActivity`(`Mode.SCHEDULER`)를 생성하고, `QuartzJobRequestAdapter`와 `QuartzJobResponseAdapter`를 통해 Quartz의 `JobExecutionContext`를 Aspectran의 표준 요청/응답 모델로 변환하여 Translet을 수행합니다. 따라서 개발자는 스케줄링의 복잡한 내부 동작을 신경 쓸 필요 없이, 자신이 가장 잘 아는 **Translet**을 사용하여 원하는 작업을 손쉽게 자동화할 수 있습니다.

## 2. 스케줄러 설정 방법

### 사전 필수 설정: 스케줄러 서비스 활성화 (`aspectran-config.apon`)

`<schedule>` 규칙이나 `@Schedule` 어노테이션을 정의하더라도, 기본 설정에서는 스케줄러 서비스가 구동되지 않습니다. `aspectran-config.apon`(또는 프로그래밍 방식의 `SchedulerConfig`)에서 `scheduler.enabled`를 `true`로 설정해야 `DefaultSchedulerService`가 생성되고 스케줄링이 동작합니다.

```apon
scheduler: {
    startDelaySeconds: 3
    waitOnShutdown: true
    enabled: true
}
```

| 옵션명 | 기본값 | 설명 |
| :--- | :---: | :--- |
| `enabled` | `false` | 내장 스케줄러 서비스의 활성화 여부를 지정합니다. 반드시 `true`로 설정해야 스케줄이 실행됩니다. |
| `startDelaySeconds` | `0` | 스케줄러 서비스가 시작된 후 첫 실행까지 지연할 전역 시간(초)입니다. 각 트리거의 `startDelaySeconds`와 합산되어 `simple` 및 `cron` 트리거 모두의 최초 실행 시각(`firstFireTime`)에 반영됩니다. (단, 명시적으로 음수를 지정하면 `3`초로 기본 설정됩니다.) |
| `waitOnShutdown` | `false` | 애플리케이션 종료 시 현재 실행 중인 스케줄 잡이 완료될 때까지 대기할지 여부를 지정합니다. |

스케줄러 서비스가 활성화되면, Aspectran은 스케줄 규칙을 정의하는 두 가지 주요 방법을 제공합니다.

1. **XML/APON 기반 설정**: 전통적이고 명시적인 방법으로, 모든 규칙을 설정 파일에 정의합니다.
2. **어노테이션 기반 설정**: Java 클래스 내에서 어노테이션을 사용하여 스케줄링 규칙을 직접 정의하는 현대적인 방법입니다.

### 방법 1: XML/APON 기반 설정

이 방식은 스케줄러 빈(Bean)과 스케줄 규칙(`<schedule>`)을 XML 또는 APON 파일에 명시적으로 정의합니다.

#### 1단계: 스케줄러 빈(Bean) 정의하기

스케줄러 인스턴스를 생성하는 빈을 정의합니다. Aspectran이 제공하는 `QuartzSchedulerFactoryBean`을 사용하는 것이 가장 간결하고 권장되는 방법입니다.

```xml
<bean id="scheduler1" class="com.aspectran.core.scheduler.support.QuartzSchedulerFactoryBean">
    <property type="properties" name="quartzProperties">
        <entry name="org.quartz.scheduler.instanceName">MyScheduler</entry>
        <entry name="org.quartz.threadPool.threadCount">10</entry>
        <!-- 기타 모든 Quartz 속성... -->
    </property>
</bean>
```

`QuartzSchedulerFactoryBean`은 `quartzProperties` 외에도 다음 속성을 추가로 지원합니다.

- **`schedulerName`**: Quartz `Scheduler`의 인스턴스 이름을 지정합니다(`org.quartz.scheduler.instanceName` 속성보다 우선 적용됩니다).
- **`exposeSchedulerInRepository`**: 생성된 `Scheduler`를 Quartz의 전역 `SchedulerRepository`에 노출할지 여부를 지정합니다. 기본값은 `false`이며, Aspectran 컨텍스트가 스케줄러 생명주기를 독점 관리하도록 전역 저장소에서 제거합니다. Aspectran 외부에서 `SchedulerRepository`를 통해 직접 스케줄러를 조회해야 하는 경우에만 `true`로 설정하십시오.

> 💡 **Quartz 속성 설정**\
> 스레드 풀(`threadPool`), 잡 스토어(`jobStore`) 등 Quartz 스케줄러의 세부 동작은 매우 다양한 속성을 통해 제어할 수 있습니다. 모든 속성에 대한 자세한 내용은 [Quartz 공식 문서](https://www.quartz-scheduler.org/documentation/)를 참고하시기 바랍니다. (Aspectran 9는 Quartz 2.5.x를 내장합니다.)

#### 2단계: `<schedule>` 규칙 정의하기

정의된 스케줄러 빈을 사용하여, `<schedule>` 규칙 그룹을 정의합니다. 이 규칙은 **하나의 실행 주기(트리거)를 공유하는 잡(Job)들의 그룹**을 의미합니다.

```xml
<schedule id="my-schedule">
    <description>매일 새벽 2시에 일일 리포트와 로그 아카이빙을 실행합니다.</description>

    <!-- 1. 언제 실행할지 정의 (트리거) -->
    <scheduler bean="scheduler1">
        <trigger type="cron">
            expression: 0 0 2 * * ?
        </trigger>
    </scheduler>

    <!-- 2. 무엇을 실행할지 정의 (잡) -->
    <job translet="/batch/daily-report"/>
    <job translet="/batch/log-archive"/>
</schedule>
```

동일한 규칙을 순수 **APON** 형식으로 작성하면 다음과 같습니다.

```apon
schedule: {
    id: my-schedule
    description: {
        content: 매일 새벽 2시에 일일 리포트와 로그 아카이빙을 실행합니다.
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

#### `<schedule>`, `<scheduler>`, `<job>` 주요 속성

- **`<schedule>`**
  - `id` (필수): 스케줄 규칙을 식별하는 고유 ID입니다. Quartz의 JobGroup 및 TriggerGroup 이름으로 사용됩니다.
  - `isolated`: 클러스터 환경에서 분산 락을 무시하고 각 노드가 독립적으로 실행할지 여부를 지정합니다(`true` 또는 `false`, 기본값 `false`).
  - `disabled`: 스케줄 전체를 초기 비활성화 상태로 둘지 지정합니다(`true` 또는 `false`, 기본값 `false`).
- **`<scheduler>`**
  - `bean`: 이 스케줄 규칙을 실행할 Quartz `Scheduler` 빈의 ID(또는 `class:...` 지시자)를 지정합니다. 생략하면 `<settings>`에 정의된 `defaultSchedulerBean` 설정이 사용됩니다.
    ```xml
    <settings>
        <setting name="defaultSchedulerBean" value="scheduler1"/>
    </settings>
    ```
- **`<job>`**
  - `translet` (필수): 트리거가 발동할 때 실행할 Translet의 이름입니다.
  - `isolated`: 해당 개별 잡만 분산 락 없이 각 노드에서 독립 실행할지 지정합니다(`true` 또는 `false`, 기본값 `false`).
  - `disabled`: 해당 개별 잡만 비활성화할지 지정합니다(`true` 또는 `false`, 기본값 `false`).

### 방법 2: 어노테이션 기반 설정

`@Schedule` 어노테이션을 사용하면, 스케줄러 빈 정의부터 잡(Job)과 트리거(Trigger) 설정까지 모든 것을 하나의 Java 클래스 안에서 선언적으로 처리할 수 있습니다. 이는 코드의 응집도를 높이고, XML 설정을 최소화하는 장점이 있습니다. (`@Component`로 빈을 등록하고 `aspectran-config.apon`의 `context.scan` 대상 패키지에 포함되어야 스캔됩니다.)

#### `@Schedule` 어노테이션 사용 예제

다음 예제는 `AnnotatedScheduledTasks.java` 클래스 하나에 스케줄러 빈, 스케줄 규칙, 그리고 잡이 실행할 Translet까지 모두 정의한 것입니다.

```java
@Component
@Bean("annotatedScheduledTasks")
@Schedule(
    id = "annotated-schedule",
    scheduler = "annotatedScheduler", // 아래 @Bean 메소드에서 생성될 스케줄러 빈의 이름 (생략 시 defaultSchedulerBean 사용)
    cronTrigger = @CronTrigger(
        expression = "0/10 * * * * ?" // 10초마다 실행
    ),
    jobs = {
        @Job(translet = "/annotated/job1") // 또는 축약형 @Job("/annotated/job1")
    }
)
public class AnnotatedScheduledTasks {

    // 1. 잡(Job)이 실행할 Translet을 정의
    @Request("/annotated/job1")
    @Transform(FormatType.TEXT)
    public String myScheduledTask() {
        return "Annotation-based job executed at " + LocalDateTime.now();
    }

    // 2. 스케줄러 빈(Bean)을 정의
    @Bean("annotatedScheduler")
    public org.quartz.Scheduler createScheduler() throws SchedulerException {
        // 필요에 따라 Quartz 속성을 로드하거나 생성
        Properties props = new Properties();
        props.put("org.quartz.scheduler.instanceName", "AnnotatedScheduler");
        props.put("org.quartz.threadPool.threadCount", "5");

        SchedulerFactory factory = new StdSchedulerFactory(props);
        return factory.getScheduler();
    }

}
```

- **`@Schedule`**: 클래스 레벨에 붙여 스케줄 규칙을 정의합니다. `id`, `scheduler` 빈 이름(생략 시 `defaultSchedulerBean` 사용), 트리거(`cronTrigger` 또는 `simpleTrigger`), 실행할 `jobs` 배열, 그리고 `isolated` 및 `disabled` 속성을 가집니다.
- **`@Job`**: `@Schedule`의 `jobs` 속성 내에서 실행할 Translet을 지정합니다. `value` 속성이 `translet`의 별칭이므로 `@Job("/annotated/job1")`처럼 간결하게 작성할 수 있으며, 개별 잡 단위의 `isolated`와 `disabled` 속성도 지원합니다.
- **`@Request`**: `@Job`에 지정된 `translet` 이름을 처리하는 실제 메소드를 정의합니다. 즉, 이 메소드가 스케줄링된 작업의 본체가 됩니다.
- **`@Bean` 메소드**: `@Schedule`의 `scheduler` 속성에서 참조할 Quartz `Scheduler` 인스턴스를 생성하여 빈으로 등록합니다.

### 트리거(Trigger) 타입 상세 설명

트리거는 잡(Job) 그룹이 실행될 시점을 정교하게 제어합니다. XML 방식의 `<trigger>` 요소(`type` 속성 생략 시 기본값은 `cron`)와 어노테이션 방식의 `@SimpleTrigger`, `@CronTrigger` 어노테이션을 통해 설정할 수 있습니다.

#### `simple` 트리거: 간격 기반 반복

`simple` 트리거는 "지금부터 10초 후에 시작해서, 1시간마다, 총 5번 실행"과 같이 단순한 간격으로 작업을 반복할 때 사용합니다. 특정 간격으로 정해진 횟수만큼 또는 무한히 작업을 반복하는 데 가장 적합합니다.

**주요 속성:**

| 속성명 | 설명 |
| :--- | :--- |
| `startDelaySeconds` | 스케줄러가 시작된 후, 첫 실행을 지연할 시간 (초 단위) |
| `intervalInMilliseconds` | 밀리초 단위 반복 시간 간격 (`long`) |
| `intervalInSeconds` | 초 단위 반복 시간 간격 |
| `intervalInMinutes` | 분 단위 반복 시간 간격 |
| `intervalInHours` | 시간 단위 반복 시간 간격 |
| `repeatCount` | 첫 실행 후 추가로 반복할 횟수 (미지정 시 `0`으로 최초 1회만 실행. XML/APON에서는 `-1`로 무한 반복 지정 가능) |
| `repeatForever` | `true`로 설정 시 무한 반복 |
| `misfirePolicy` | 트리거 실행 누락(오작동) 시 처리 정책 (기본값: `smartPolicy`) |

> ⚠️ **`simple` 트리거 설정 시 주의사항**
>
> 1. **반복 간격 필수**: `intervalInMilliseconds`, `intervalInSeconds`, `intervalInMinutes`, `intervalInHours` 중 **최소 하나는 반드시 지정**해야 합니다. 또한 여러 간격 속성을 동시에 지정하면 합산되지 않고 마지막 속성으로 덮어써지므로 하나만 지정해야 합니다.
> 2. **어노테이션에서의 무한 반복**: XML/APON 설정에서는 `repeatCount: -1`로 무한 반복을 지정할 수 있지만, `@SimpleTrigger` 어노테이션은 양수(`repeatCount > 0`)만 반영하므로 **`@SimpleTrigger`에서 무한 반복을 설정할 때는 반드시 `repeatForever = true`를 사용**해야 합니다.

- **예제 (XML):** 1시간마다 무한히 반복
  ```xml
  <trigger type="simple">
      startDelaySeconds: 10
      intervalInHours: 1
      repeatForever: true
  </trigger>
  ```

- **예제 (어노테이션):** 5분 후에 시작하여, 30초 간격으로 총 10번 실행
  ```java
  @Schedule(
      // ...
      simpleTrigger = @SimpleTrigger(
          startDelaySeconds = 300,
          intervalInSeconds = 30,
          repeatCount = 9 // 최초 1회 실행 + 9회 반복 = 총 10회
      )
      // ...
  )
  ```

#### `cron` 트리거: 시간표 기반 예약

`cron` 트리거는 "매주 금요일 오후 5시 30분" 또는 "매달 마지막 날 새벽 1시"와 같이 달력과 연관된 복잡한 시간표에 따라 작업을 실행할 때 사용합니다. 이는 강력한 **Cron 표현식**을 기반으로 동작하여 매우 유연하고 강력한 스케줄링을 제공합니다.

**주요 속성:**

| 속성명 | 설명 |
| :--- | :--- |
| `expression` | 실행 시간표를 정의하는 **6필드** Cron 표현식 문자열 (`초 분 시 일 월 요일`) |
| `misfirePolicy` | 트리거 실행 누락(오작동) 시 처리 정책 (기본값: `smartPolicy`) |

> 💡 **Aspectran Cron 표현식 필드 규칙**\
> Quartz 자체는 선택적으로 연도(Year)를 포함한 7필드 표현식을 허용하기도 하지만, Aspectran의 `ScheduleRule` 검증기는 공백으로 구분된 **정확히 6개 필드(`초 분 시 일 월 요일`)**만 허용합니다. 7개 필드를 입력하면 `IllegalArgumentException`이 발생하므로 주의하시기 바랍니다. (참고로 XML `<trigger type="cron">`에서는 `startDelaySeconds`도 APON 파라미터로 함께 지정할 수 있습니다.)

- **예제 (XML):** 매일 밤 11시 50분에 실행
  ```xml
  <trigger type="cron">
      expression: 0 50 23 * * ?
  </trigger>
  ```

- **예제 (어노테이션):** 매주 월요일부터 금요일까지, 오전 9시 30분에 실행
  ```java
  @Schedule(
      // ...
      cronTrigger = @CronTrigger(expression = "0 30 9 ? * MON-FRI")
      // ...
  )
  ```

### 오작동 정책(Misfire Policy): 누락된 실행 처리

오작동(misfire)은 스케줄러가 중지되어 있었거나 Quartz 스레드 풀에 여유 스레드가 없어 트리거가 예정된 시간에 실행되지 못했을 때 발생합니다. `misfirePolicy` 속성을 통해 이러한 상황을 어떻게 처리할지 정의할 수 있습니다.

#### 오작동 감지 기준: `misfireThreshold`

트리거가 실제로 '오작동(misfire)'했는지 여부는 `org.quartz.jobStore.misfireThreshold` 속성(밀리초 단위)에 의해 결정됩니다. 이 임계값은 스케줄러가 트리거의 실행 지연을 허용하는 **'유예 기간'**을 의미합니다.

- **임계값 이내:** 현재 시간이 예정된 실행 시간으로부터 임계값 이내라면, 스케줄러는 오작동 정책을 적용하지 않고 가능한 한 빨리 트리거를 실행합니다.
- **임계값 초과:** 지연 시간이 임계값을 초과하면 트리거는 공식적으로 '오작동'으로 간주되며, 이때 설정된 `misfirePolicy`가 적용됩니다.

Quartz의 기본값은 60,000밀리초(1분)입니다. 스케줄러 빈 설정의 `quartzProperties`에서 이 값을 조정할 수 있습니다:

```xml
<bean id="scheduler1" class="com.aspectran.core.scheduler.support.QuartzSchedulerFactoryBean">
    <property type="properties" name="quartzProperties">
        <!-- 오작동 임계값을 30초로 설정 -->
        <entry name="org.quartz.jobStore.misfireThreshold">30000</entry>
        <!-- ... 기타 속성 ... -->
    </property>
</bean>
```

#### `cron` 트리거에서 사용 가능한 정책

| 정책명 | 기본 여부 | 동작 설명 |
| :--- | :---: | :--- |
| `smartPolicy` | **기본값** | 누락된 실행 중 첫 번째 것만 즉시 실행하고 나머지는 폐기합니다 (`fireOnceNow`와 동일). |
| `fireOnceNow` | - | 누락된 실행 중 첫 번째 것만 즉시 실행하고 나머지는 폐기합니다. |
| `doNothing` | - | 누락된 모든 실행을 폐기하고 다음 예정된 시간까지 대기합니다. |
| `ignoreMisfires` | - | 누락된 모든 실행을 가능한 한 빨리 실행합니다. |

#### `simple` 트리거에서 사용 가능한 정책

| 정책명 | 기본 여부 | 동작 설명 |
| :--- | :---: | :--- |
| `smartPolicy` | **기본값** | 반복 유형에 따라 자동 결정됩니다.<br>• **단발 실행(`repeatCount=0`)**: `fireNow`와 동일<br>• **고정 반복(Fixed Repeat)**: `rescheduleNowWithExistingRepeatCount`와 동일<br>• **무한 반복(Infinite Repeat)**: `rescheduleNextWithRemainingCount`와 동일 |
| `fireNow` | - | 누락된 첫 번째 실행을 즉시 수행하고 나머지는 폐기합니다. |
| `rescheduleNowWithExistingRepeatCount` | - | 즉시 재실행하며, 남은 반복 횟수는 유지됩니다. |
| `rescheduleNowWithRemainingRepeatCount` | - | 즉시 재실행하지만, 첫 번째 누락분이 반복 횟수에 포함됩니다. |
| `rescheduleNextWithExistingCount` | - | 다음 예정된 시간까지 대기하며, 남은 반복 횟수는 유지됩니다. |
| `rescheduleNextWithRemainingCount` | - | 다음 예정된 시간으로 재조정하되, **누락된 실행 횟수만큼 남은 반복 횟수(`repeatCount`)를 차감하여 갱신**합니다. |
| `ignoreMisfires` | - | 누락된 모든 실행을 가능한 한 빨리 실행합니다. |

#### 설정 예제

XML/APON 설정에서는 `doNothing`과 같은 camelCase 별칭을 사용하며, Java 어노테이션에서는 `MisfirePolicy` 열거형 상수(`MisfirePolicy.DO_NOTHING` 등)를 사용합니다.

- **예제 (XML):**
  ```xml
  <trigger type="cron">
      expression: 0 0 2 * * ?
      misfirePolicy: doNothing
  </trigger>
  ```

- **예제 (어노테이션):**
  ```java
  @CronTrigger(
      expression = "0 0 2 * * ?",
      misfirePolicy = MisfirePolicy.DO_NOTHING
  )
  ```

### Translet 실행 컨텍스트 이해하기

스케줄러에 의해 실행되는 Translet은 HTTP 웹 요청이 아닌 **`Mode.SCHEDULER`** 컨텍스트(`JobActivity`)에서 동작합니다.

- **요청 어댑터 (`QuartzJobRequestAdapter`)**: Quartz의 `JobExecutionContext`를 감싸고 있습니다. 작업 로직 내에서 현재 실행 트리거 시각이나 Quartz 메타데이터가 필요하다면 `translet.getRequestAdaptee()`를 통해 원본 `JobExecutionContext`에 접근할 수 있습니다.
- **응답 어댑터 (`QuartzJobResponseAdapter`)**: 클라이언트로 네트워크 응답을 전송하는 대신, Translet이 렌더링한 응답 결과를 인메모리 `OutputStringWriter`에 캡처하여 실행 결과 로깅에 활용할 수 있도록 합니다.

## 3. 스케줄 잡 로깅 및 모니터링

스케줄링된 작업의 실행 상태를 확인하고 디버깅하는 것은 매우 중요합니다. Aspectran은 스케줄 잡의 실행 이벤트를 Logback을 통해 상세하게 기록할 수 있도록 지원합니다.

### 로깅 메커니즘

Aspectran 스케줄러는 `com.aspectran.core.scheduler.activity.ActivityJobReporter` 클래스를 통해 잡의 시작(`START`), 거부(`VETOED`), 성공(`SUCCESS`), 실패(`FAILURE`) 등의 이벤트를 로깅합니다. 이 리포터는 Quartz의 `JobListener`(`ActivityJobListener`)와 연동되어 잡의 생명주기 동안 발생하는 주요 정보를 기록합니다.

- **`DEBUG` 레벨**: 정상 실행 흐름(`START`, `VETOED`, `SUCCESS`)이 기록됩니다. 따라서 스케줄러 실행 이력을 로그 파일에 남기려면 `ActivityJobReporter` 로거 레벨을 반드시 `debug`(또는 `trace`)로 설정해야 합니다.
- **`ERROR` 레벨**: 잡 실행 중 예외가 발생한 경우(`FAILURE`) 스택 트레이스와 함께 기록됩니다.
- **`TRACE` 레벨**: 스케줄러 서비스가 비활성 상태이거나(`service=inactive`), 스케줄/잡이 `disabled="true"`로 설정되어 실행을 건너뛴 경우(`job=disabled`)가 기록됩니다.

### 잡(Job) 실행 결과 로깅

스케줄 작업의 실제 실행 결과를 로그 메시지에 포함하고 싶다면, 잡이 실행하는 Translet에 응답 방식을 지정하면 됩니다. 메소드가 값을 반환하고 해당 Translet에 변환 작업(예: `@Transform(FormatType.TEXT)`)이 정의되어 있으면, Aspectran은 이 응답 내용을 `SUCCESS` 로그 엔트리에 포함합니다.

예를 들어, 잡이 다음과 같이 설정되어 있다면:

```java
@Request("test/schedule/count.job")
@Transform(FormatType.TEXT)
public String count() {
    int count = counter.incrementAndGet();
    return "Count: " + count;
}
```

성공 로그에는 다음과 같이 `response` 필드가 포함됩니다:

```log
DEBUG ... SUCCESS {group=countSchedule, name=test/schedule/count.job, ..., response=Count: 1}
```

> 💡 **로그 가독성을 위한 팁**\
> Translet은 다양한 응답 형식을 지원하지만, 로그 메시지의 가독성을 유지하고 효율적인 로그 관리를 위해 **`FormatType.TEXT`**와 같은 간결한 텍스트 형식을 사용하는 것이 좋습니다.

### Logback 설정 예제

스케줄러 로그를 별도의 파일로 분리하여 관리하려면 Logback의 `SiftingAppender`와 Aspectran의 `LoggingGroupDiscriminator`를 활용할 수 있습니다. 다음은 `gs-scheduler` 예제 프로젝트의 설정을 참고한 예시입니다.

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

    <!-- ActivityJobReporter에서 발생하는 로그를 SIFT-SCHEDULER 앱펜더로 보냅니다. -->
    <logger name="com.aspectran.core.scheduler.activity.ActivityJobReporter" level="debug" additivity="false">
        <appender-ref ref="SIFT-SCHEDULER"/>
    </logger>

</included>
```

메인 `logback.xml` 파일에서 위 설정을 포함하면 (`<include file=".../logback-scheduler.xml"/>`), `ActivityJobReporter`에서 발생하는 모든 로그는 `LOGGING_GROUP` 값에 따라 별도의 스케줄러 로그 파일로 기록됩니다. `LOGGING_GROUP` 값은 `aspectran-config.apon`의 `context.name`에서 자동으로 설정되므로, 멀티 컨텍스트 환경에서는 각 컨텍스트 이름별로 로그 파일이 분리됩니다. `context.name`이 지정되지 않은 경우 기본 `LOGGING_GROUP`은 `root`이며, 로그 파일은 `app/logs/root-scheduler.log`에 생성됩니다.

### 로그 파일 확인

애플리케이션 실행 후, 설정된 `aspectran.basePath` (기본값 `app`) 아래의 `logs` 디렉터리에서 `root-scheduler.log` 파일을 확인하여 스케줄 잡의 실행 로그를 모니터링할 수 있습니다.

## 4. 스케줄러 동적 제어: Shell 명령어 및 Java API

애플리케이션을 재시작하지 않고도 운영 중 특정 스케줄이나 잡을 일시 중지하거나 재개할 수 있습니다.

### Aspectran Shell `job` 내장 명령어

Aspectran Shell 환경에서는 내장 명령어 `job`(`com.aspectran.shell.command.builtins.JobCommand`)을 통해 등록된 스케줄과 잡을 조회하고 실시간으로 활성화/비활성화할 수 있습니다.

```text
job -l [keywords]             # 등록된 전체 스케줄 잡 목록 조회 (키워드 필터 가능)
job -d [translet_name]        # 특정 잡 또는 전체 스케줄 규칙의 상세 APON 명세 출력
job -enable <translet_name>   # 개별 잡 활성화
job -disable <translet_name>  # 개별 잡 비활성화
job -enableSchedule <id>      # 스케줄 그룹 전체 활성화
job -disableSchedule <id>     # 스케줄 그룹 전체 비활성화
```

단, `isolated="true"`로 설정된 스케줄이나 잡은 `job` 명령어로 상태를 변경할 수 없습니다.

### `SchedulerService` 프로그래밍 API

Java 코드 내에서는 `CoreService.getSchedulerService()`를 통해 `SchedulerService` 인스턴스를 얻어 다음과 같이 Quartz 스케줄러 수준의 일시 중지/재개 메서드를 직접 호출할 수 있습니다.

- `pauseAll()` / `resumeAll()`: 등록된 모든 Quartz 스케줄러의 잡 실행을 일시 중지/재개합니다.
- `pause(scheduleId)` / `resume(scheduleId)`: 특정 스케줄 그룹(`scheduleId`)에 속한 모든 잡을 일시 중지/재개합니다.
- `pauseJob(scheduleId, jobName)` / `resumeJob(scheduleId, jobName)`: 특정 스케줄 그룹 내 개별 잡(`jobName` = Translet 이름)만 일시 중지/재개합니다.

## 5. 클러스터 환경에서의 분산 스케줄링

여러 노드가 하나의 클러스터로 동작하는 환경에서는 동일한 스케줄이 중복 실행되는 것을 방지하는 것이 매우 중요합니다.

Aspectran 코어는 이를 위해 **`ScheduledJobLockProvider`**(`com.aspectran.core.component.schedule.ScheduledJobLockProvider`) SPI 인터페이스를 제공합니다. 그리고 **Aspectow** 플랫폼은 클러스터 Gateway 모드에서 이 SPI의 Redis 기반 구현체인 **`RedisScheduledJobLockProvider`**(`com.aspectran.aspectow.node.redis.RedisScheduledJobLockProvider`)를 자동으로 등록하여 클러스터 전역에서 안전한 분산 작업 실행을 보장합니다.

### 분산 락(Distributed Lock)의 작동 원리

스케줄 작업 실행 직전, `ActivityLauncherJob`은 컨텍스트 이름, 스케줄 ID, Translet 이름, 그리고 예정 실행 시각(`scheduledFireTime`)을 조합한 고유 락 키(`job-lock:[<contextName>:]<scheduleId>:<transletName>:<scheduledFireTimeMillis>`)를 생성하여 `ScheduledJobLockProvider`에 락 획득을 요청합니다.

Aspectow의 `RedisScheduledJobLockProvider`는 Redis를 사용하여 다음과 같이 동작합니다:

1. **락 획득 시도**: 작업을 수행하려는 노드는 Redis의 `SET NX` 기능과 TTL 만료 시간(`lockTimeout`, 기본값 `60`초)을 사용하여 락 획득을 시도합니다.
2. **작업 실행**: 가장 먼저 실행 시점에 도달하여 락을 획득한 노드만 실제 작업을 수행합니다.
3. **실행 스킵**: 락 획득에 실패한 나머지 노드들은 해당 주기에서 작업을 자동으로 건너뜁니다.
4. **중복 실행 방지 및 안전성 보장**: 기본적으로 `releasedOnUnlock` 옵션이 `false`로 동작하여, 작업이 정상 완료된 후에도 락 키를 즉시 삭제하지 않고 TTL이 만료될 때까지 Redis에 유지합니다. 이는 실행 예정 시각(`scheduledFireTime`) 기반의 락 키와 결합되어, 노드 간 미세한 시간 오차(Clock Drift)로 인해 다른 노드가 뒤늦게 동일 주기의 작업을 재실행하는 상황을 원천 차단합니다. 또한 작업 도중 노드가 비정상 종료되더라도 TTL이 지나면 키가 자동 만료되므로 다음 주기의 작업은 정상적으로 이어집니다.

Aspectow 노드 설정(`node-config`의 `cluster.scheduler`)에서 락 유지 시간과 해제 동작을 조정할 수 있습니다:

```apon
cluster: {
    id: my-cluster
    mode: gateway
    scheduler: {
        lockTimeout: 60          # 락 키의 TTL(초, 기본값: 60)
        releasedOnUnlock: false  # 작업 종료 시 즉시 락 키 삭제 여부 (기본값: false)
    }
}
```

### `isolated` 속성을 통한 실행 제어

스케줄 규칙(`<schedule>`, `@Schedule`)과 개별 잡 규칙(`<job>`, `@Job`)에는 해당 작업이 분산 락 대상인지, 아니면 각 노드마다 독립적으로 항상 실행되어야 하는지를 결정하는 `isolated` 속성이 있습니다. (상위 `<schedule>` 또는 개별 `<job>` 중 어느 한쪽이라도 `isolated="true"`이면 해당 잡은 격리 모드로 실행됩니다.)

| 설정값 | 모드 | 동작 방식 | 권장 용도 |
| :--- | :---: | :--- | :--- |
| `isolated="false"` | 분산 모드<br>*(기본값)* | 클러스터 전역에서 **단 하나의 노드**만 작업을 선점하여 실행 (분산 락 적용) | 일배치, 리포트 생성, DB 동기화 |
| `isolated="true"` | 격리 모드 | 클러스터 상태와 무관하게 **모든 노드**가 각자 정해진 시간에 독립 실행 | 로컬 캐시 갱신, 노드별 로그 수집 |

> ⚠️ **분산 락 적용 시 트리거 유형별 제약사항 (중요)**
>
> 클러스터 환경에서 분산 락(`isolated="false"`)은 모든 노드가 정확히 동일한 절대 시각에 작업을 트리거하는 **`cron` 트리거**에서만 안정적으로 동작합니다. `cron` 트리거는 달력 기반 절대 시각(예: 매 정각 0초)을 기준으로 모든 노드의 실행 예정 시각(`scheduledFireTime`)이 일치하여 동일한 락 키로 경쟁할 수 있습니다.
>
> 반면, **`simple` 트리거**(간격 기반 반복)는 노드마다 기동 시점(부팅 시간)의 차이 및 타임 드리프트(Time Drift)로 인해 각 노드의 실행 예정 시각이 서로 다르게 계산됩니다. 따라서 동일한 락 키를 형성할 수 없어 클러스터 분산 락을 신뢰성 있게 적용할 수 없습니다.
>
> 이러한 이유로 Aspectow Gateway 모드에서 클러스터 분산 락(`RedisScheduledJobLockProvider`)이 활성화되면, **`simple` 트리거로 설정된 모든 스케줄은 `NodeManagerBuilder`에 의해 자동으로 `isolated="true"`(격리 모드)로 강제 전환**되어 각 노드에서 개별 실행됩니다. 따라서 클러스터 전역에서 단 하나의 노드만 실행해야 하는 작업은 반드시 **`cron` 트리거**를 사용해야 합니다.

### 실시간 제어 및 모니터링 (Aspectow Console - Scheduler Manager)

**Aspectow Console**은 클러스터 전역의 스케줄러를 한눈에 파악하고 조작할 수 있는 **Scheduler Manager** 화면을 제공합니다. 상단 뷰 전환 컨트롤을 통해 클러스터 전체 노드를 관찰하는 **대시보드 뷰**와 특정 노드를 집중 제어하는 **상세 보기 뷰**를 오가며 관리할 수 있으며, 화면 상단에서는 분산 락(`Distributed Lock`) 활성화 여부(`ENABLED`/`DISABLED`)도 함께 확인할 수 있습니다.

#### 대시보드 뷰 (Dashboard View)

클러스터 전체 노드의 스케줄러 가동 상태와 통합 로그를 종합적으로 관찰하는 뷰 모드입니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-dashboard.png" class="border" alt="Scheduler Manager Dashboard View" %}

- **요약 지표 카운터**: 클러스터 전체의 활성 스케줄 수(`Active Schedules`), 활성 잡 수(`Active Jobs`), 격리 항목 수(`Isolated Items`) 및 대상 노드(`Target Node`)를 한눈에 조망합니다.
- **전체 노드 카드 그리드**: 클러스터 내 각 노드가 카드로 렌더링되며, 노드 타이틀, ID, 연결 상태(`LIVE`/`DEAD`/`CONNECTING` LED 인디케이터) 및 스케줄/활성 잡/격리 항목 수치가 표시됩니다. 특정 노드 카드를 클릭하면 펄싱(Pulsing) 애니메이션과 함께 해당 노드의 상세 보기 뷰로 즉시 전환됩니다.
- **클러스터 통합 스케줄러 로그 콘솔**: 화면 우측(또는 하단)에 위치한 콘솔 창을 통해 클러스터 내 모든 노드에서 발생하는 스케줄러 시작, 종료, 실행 및 에러 로그를 실시간 스트리밍으로 모니터링합니다.

#### 상세 보기 뷰 (Detail View)

노드 셀렉터 또는 노드 카드를 통해 선택한 특정 노드의 스케줄러 서비스를 집중 모니터링하고 스케줄/잡을 동적으로 통제하는 뷰 모드입니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-detail-view.png" class="border" alt="Scheduler Manager Detail View Screen" %}

- **스케줄러 서비스 카드**: 선택된 노드에서 실행 중인 `SchedulerService` 이름과 컨텍스트(`Context`)별로 스케줄 목록을 표시합니다.
- **스케줄 및 잡 상세 테이블**: 각 스케줄 ID, 트리거 표현식(`Trigger / Expression`), 현재 상태 뱃지(`ACTIVE`/`DISABLED`)를 표시하며, 행을 펼치면 해당 스케줄에 속한 개별 잡(`Jobs in this Schedule`) 목록과 상태를 확인할 수 있습니다.
- **격리 모드 표시 및 동적 스위칭**: `isolated="true"`로 설정되었거나 Gateway 모드에서 자동 격리된 `simple` 트리거 항목에는 자물쇠 아이콘이 표시되며, 노드별 독립 실행 보장을 위해 동적 Enable/Disable 토글 스위치가 잠금 처리됩니다. 일반 스케줄 및 잡은 애플리케이션 재배포 없이 토글 스위치로 즉시 활성화(Enable)하거나 비활성화(Disable)할 수 있습니다.
- **노드 전용 실시간 스케줄러 로그**: 각 스케줄러 서비스 카드 하단의 `Live Scheduler Logs` 콘솔을 통해 해당 서비스의 실행 로그만 실시간으로 확인하며, 로그 지우기(`Clear`), 전체 화면 확장(`Expand`), 자동 스크롤(`Auto-scroll`) 기능을 지원합니다.

#### 일괄 제어 모달 (Bulk Control)

상단의 `Bulk Control` 버튼을 통해 클러스터 내 여러 노드에 분산 등록된 특정 스케줄이나 잡을 한 번에 일괄 활성화 또는 비활성화할 수 있습니다.

{% include image.liquid src="https://cdn.jsdelivr.net/gh/aspectran/aspectow@main/assets/screenshots/console-scheduler-bulk-control.png" class="border" alt="Scheduler Manager Bulk Control Modal" %}

- **대상 노드 선택**: 클러스터 내 라이브 노드 중 제어를 적용할 노드들을 선택(또는 Console 노드 제외)할 수 있습니다.
- **대상 범위 및 액션 지정**: 서비스 이름(선택 사항), 대상 유형(`Schedule` 또는 `Job`), 대상 ID를 지정한 뒤 일괄 `ENABLE` 또는 `DISABLE` 명령을 실행합니다.

## 6. 전체 설정 예제 및 참고 자료

Aspectran 스케줄러를 실제로 어떻게 구성하고 사용하는지에 대한 완전한 예제는 다음 GitHub 프로젝트에서 확인하실 수 있습니다. 이 프로젝트는 이 문서에서 설명한 모든 개념을 실제로 구현한 좋은 참고 자료입니다.

- **Aspectran Scheduler 예제 프로젝트**: [https://github.com/aspectran/gs-scheduler](https://github.com/aspectran/gs-scheduler)

## 7. 결론

Aspectran Scheduler는 프레임워크의 핵심 사상인 **추상화와 모듈화**를 잘 보여주는 기능입니다. 개발자는 Quartz API의 복잡함을 신경 쓸 필요 없이, 자신이 가장 잘 아는 **Translet**을 사용하여 원하는 작업을 손쉽게 자동화하고, **XML/APON 기반의 명시적 설정**과 **어노테이션 기반의 편리한 설정** 중 프로젝트에 가장 적합한 방식을 선택하여 스케줄러를 애플리케이션의 일부로 완벽하게 통합하고 관리할 수 있습니다. 나아가 `ScheduledJobLockProvider` SPI와 Aspectow의 Redis 기반 분산 락 통합은 대규모 클러스터 환경에서도 데이터 무결성과 시스템 안정성을 완벽하게 보장합니다.
