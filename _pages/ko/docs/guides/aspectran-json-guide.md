---
title: Aspectran JSON 유틸리티 가이드
subheadline: 핵심 가이드
---

Aspectran은 JSON 데이터를 처리하기 위한 경량의, 의존성 없는 유틸리티 세트를 제공합니다. 이 도구들을 사용하면 Jackson이나 Gson과 같은 외부 라이브러리 없이도 JSON 콘텐츠를 효율적으로 파싱, 생성 및 조작할 수 있습니다.

이 가이드에서는 핵심 구성 요소와 실제 사용 예제를 다룹니다.

## 핵심 개념

Aspectran의 JSON 모듈은 몇 가지 주요 클래스를 중심으로 구성됩니다:

- **`JsonParser`**: JSON 문자열을 표준 Java `Map`(`LinkedHashMap`) 및 `List`(`ArrayList`) 객체로 변환하는 간단한 일회성 파서입니다.
- **`JsonReader`**: JSON을 토큰 단위로 읽는 스트리밍 풀 파서로, 대용량 파일이나 세밀한 처리에 이상적입니다. `try-with-resources`를 위한 **`JsonReaderCloseable`**도 함께 제공됩니다.
- **`JsonWriter`**: JSON 텍스트를 생성하는 스트리밍 라이터로, 예쁜 출력(pretty-printing), `null` 값 처리, 날짜/시간 포맷 및 **`JsonSerializer`**를 통한 커스텀 직렬화 옵션을 제공합니다. `try-with-resources`를 위한 **`JsonWriterCloseable`**도 제공됩니다.
- **`JsonBuilder`**: 프로그래밍 방식으로 JSON 객체와 배열을 생성하기 위한 fluent API입니다.
- **`JsonString`**: 미리 포맷된 원시(raw) JSON을 이스케이프된 문자열 리터럴이 아닌 JSON 구조로 `JsonWriter` 스트림에 포함시키기 위한 래퍼입니다.
- **`JsonToParameters`**: JSON 텍스트를 Aspectran의 `Parameters` 객체로 직접 변환하는 유틸리티(`com.aspectran.utils.apon.JsonToParameters`)로, API 개발에 특히 유용합니다.

## 사용법 및 예제

### 1. `JsonParser`를 사용한 간단한 파싱

빠르고 간단한 사용 사례의 경우, `JsonParser`는 JSON 문자열을 `Map<String, Object>`(`LinkedHashMap`이므로 키 순서가 유지됨) 및 `List<Object>`(`ArrayList`)의 중첩된 구조로 변환할 수 있습니다. `null` 입력이 전달되면 `null`을 반환합니다.

숫자를 파싱할 때 `JsonParser`는 가장 적절한 Java 숫자 유형을 추론하려고 시도합니다:
- `int` 범위 내의 정수는 `java.lang.Integer`로 파싱됩니다.
- 더 큰 정수는 `java.lang.Long`으로 파싱됩니다.
- 소수점이 있거나 지수 표기 등을 포함한 나머지 숫자는 `java.lang.Double`로 파싱됩니다.

**예제:**

```java
String json = "{\"name\":\"John Doe\",\"age\":30,\"isStudent\":false,\"bigNumber\":123456789012345,\"pi\":3.14}";
Map<String, Object> result = (Map<String, Object>) JsonParser.parse(json);

assertEquals("John Doe", result.get("name"));
assertEquals(30, result.get("age")); // Integer로 파싱됨
assertTrue(result.get("bigNumber") instanceof Long); // Long으로 파싱됨
assertEquals(123456789012345L, result.get("bigNumber"));
assertTrue(result.get("pi") instanceof Double); // Double로 파싱됨
assertEquals(3.14, result.get("pi"));
```

#### 관대한 파싱 및 예외 처리

기본적으로 `JsonParser.parse(json)`은 엄격한(strict) JSON 문법만 허용하며, 문법이 잘못된 경우 `MalformedJsonException`, 입력이 중간에 끊긴 경우 `java.io.EOFException`을 던집니다(둘 다 `IOException`의 하위 클래스입니다). 비표준 JSON(주석, 작은따옴표, 후행 쉼표 등)을 허용하려면 두 번째 인자로 `lenient`를 전달합니다.

```java
String lenientJson = "{ 'name': 'John Doe', /* comment */ }";
@SuppressWarnings("unchecked")
Map<String, Object> result = (Map<String, Object>) JsonParser.parse(lenientJson, true);
assertEquals("John Doe", result.get("name"));
```

### 2. `JsonReader`를 사용한 스트리밍

`JsonReader`는 JSON 스트림을 한 번에 하나의 토큰씩 읽는 저수준 스트리밍 파서입니다. 이는 전체 콘텐츠를 메모리에 로드하지 않으므로 대용량 JSON 파일에 매우 효율적입니다. 생성자는 `Reader`뿐만 아니라 `String`도 직접 받으므로(`new JsonReader(json)`), 문자열을 읽을 때 별도로 `StringReader`로 감싸지 않아도 됩니다.

**예제: 간단한 객체 읽기**

`JsonReader`는 `nextInt()`, `nextLong()`, `nextDouble()`, `nextString()`, `nextBoolean()`, `nextNull()`과 같은 특정 메서드를 제공하여 값을 해당 유형으로 검색합니다. 예상되는 유형에 맞는 올바른 메서드를 사용하는 것이 중요합니다. 호환되지 않는 메서드로 값을 읽으려고 시도하면(예: 매우 큰 숫자나 소수를 `nextInt()`로 읽으려고 시도) `NumberFormatException` 또는 `IllegalStateException`이 발생할 수 있습니다.

```java
String json = "{\"name\":\"John Doe\",\"age\":30,\"balance\":123456789012345.67,\"count\":10000000000}";
JsonReader reader = new JsonReader(new StringReader(json));

reader.beginObject();
while (reader.hasNext()) {
    String name = reader.nextName();
    switch (name) {
        case "name":
            System.out.println("이름: " + reader.nextString());
            break;
        case "age":
            System.out.println("나이: " + reader.nextInt()); // int로 읽음
            break;
        case "balance":
            System.out.println("잔액: " + reader.nextDouble()); // double로 읽음
            break;
        case "count":
            System.out.println("개수: " + reader.nextLong()); // long으로 읽음
            break;
        default:
            reader.skipValue(); // 다른 속성은 무시
            break;
    }
}
reader.endObject();
```

#### `peek()`과 `JsonToken`으로 동적 타입 확인하기

입력 JSON의 값 타입이 고정되어 있지 않을 때는 `peek()` 메서드로 다음 토큰(`JsonToken`)을 소비하지 않고 먼저 검사할 수 있습니다. 또한 오류 위치를 추적하거나 디버깅할 때는 `getPath()` 메서드로 현재 JSONPath(예: `$.items[0].name`)를 확인할 수 있습니다.

```java
JsonReader reader = new JsonReader("{\"items\":[1, \"two\", null, true]}");
reader.beginObject();
while (reader.hasNext()) {
    String name = reader.nextName();
    if ("items".equals(name) && reader.peek() == JsonToken.BEGIN_ARRAY) {
        reader.beginArray();
        while (reader.hasNext()) {
            JsonToken token = reader.peek();
            switch (token) {
                case NUMBER -> System.out.println("숫자: " + reader.nextInt());
                case STRING -> System.out.println("문자열: " + reader.nextString());
                case BOOLEAN -> System.out.println("불리언: " + reader.nextBoolean());
                case NULL -> {
                    reader.nextNull();
                    System.out.println("null 값 (경로: " + reader.getPath() + ")");
                }
                default -> reader.skipValue();
            }
        }
        reader.endArray();
    } else {
        reader.skipValue();
    }
}
reader.endObject();
```

#### 관대한 파싱 (Lenient Parsing)

`JsonReader`는 관대한 모드를 활성화하여 표준 JSON 사양에서 벗어난 입력도 파싱하도록 구성할 수 있습니다. `setLenient(true)`를 설정하면 다음 구문들을 허용합니다:
- `//`, `#` 줄 끝 주석 및 C 스타일 블록 주석(`/* ... */`)
- 작은따옴표(`'`) 또는 따옴표 없는 키와 문자열 값
- 객체/배열의 후행 쉼표, 또는 쉼표 대신 세미콜론(`;`) 구분자
- 키와 값 사이의 콜론(`:`) 대신 `=` 또는 `=>` 구분자
- `NaN` 및 `Infinity` 숫자 리터럴
- 최상위 수준에서 객체/배열이 아닌 단일 리터럴 값이나 여러 최상위 값
- 스크립트 실행 방지 접두사(non-execute prefix, `})]}'\n`)

```java
String lenientJson = "{ 'key': \"value\", } // 후행 쉼표와 작은따옴표";
JsonReader reader = new JsonReader(new StringReader(lenientJson));
reader.setLenient(true); // 관대한 모드 활성화

reader.beginObject();
assertEquals("key", reader.nextName());
assertEquals("value", reader.nextString());
reader.endObject();
```

#### `JsonReaderCloseable`을 사용한 리소스 자동 해제

`JsonReader` 자체는 `java.io.Closeable`을 구현하지 않지만, 파일이나 네트워크 스트림처럼 리소스를 자동으로 닫아야 하는 경우에는 `Closeable`을 구현한 하위 클래스인 `JsonReaderCloseable`을 `try-with-resources` 문과 함께 사용할 수 있습니다.

```java
try (JsonReaderCloseable reader = new JsonReaderCloseable(Files.newBufferedReader(path))) {
    reader.beginObject();
    while (reader.hasNext()) {
        // 토큰 처리
        System.out.println(reader.nextName() + ": " + reader.nextString());
    }
    reader.endObject();
}
```

### 3. `JsonWriter`를 사용한 JSON 생성

`JsonWriter`는 JSON 문자열을 빌드하기 위한 스트리밍 API를 제공합니다. 기본적으로 가독성을 높이기 위한 예쁜 출력(`prettyPrint = true`, 2칸 공백 들여쓰기)과 `null` 값 출력(`nullWritable = true`)이 활성화되어 있습니다. 또한 문자열 이스케이프 시 HTML `<script>` 태그 내부에 JSON을 안전하게 삽입할 수 있도록 `</`를 `<\/`로 자동 이스케이프합니다.

**예제: 기본 JSON 생성**

```java
StringWriter stringWriter = new StringWriter();
JsonWriter writer = new JsonWriter(stringWriter);

writer.beginObject();
writer.name("id").value(1);
writer.name("name").value("Test Item");
writer.name("tags").beginArray().value("A").value("B").endArray();
writer.endObject();

// 압축된 출력을 얻으려면 prettyPrint(false)를 사용합니다.
// new JsonWriter(stringWriter).prettyPrint(false).value(myMap);

System.out.println(writer.toString());
```

**출력 (예쁜 출력):**

```json
{
  "id": 1,
  "name": "Test Item",
  "tags": [
    "A",
    "B"
  ]
}
```

#### 자동 객체 직렬화 및 지원 타입

`JsonWriter.value(Object)`는 `beginObject()`/`name()`을 일일이 호출하지 않고도 다양한 Java 객체를 재귀적으로 직렬화할 수 있습니다:
- **기본 타입 및 문자열**: `String`, `Character`, `Boolean`, `Number`
- **컨테이너 타입**: `Map`, `Collection`, `Iterator`, `Enumeration`, 배열(`Object[]` 및 원시 타입 배열), Aspectran `Parameters`(APON)
- **날짜/시간 및 타입 메타데이터**: `Instant`(ISO-8601 문자열), `LocalDateTime`, `LocalDate`, `LocalTime`, `java.util.Date`, `Class`, `java.lang.reflect.Type`
- **일반 JavaBean(POJO)**: 위 타입에 해당하지 않는 객체는 읽기 가능한 getter 프로퍼티를 추출하여 JSON 객체로 직렬화합니다(읽기 가능한 프로퍼티가 없으면 `object.toString()`을 문자열로 출력).

> **순환 참조 감지:** `JsonWriter`는 객체 그래프 직렬화 중 직계 부모/상위 객체와의 순환 참조를 감지하면 무한 재귀 대신 `IOException`("JSON Serialization Failure: Circular reference detected ...")을 발생시킵니다.

#### 포맷 옵션 및 `StringifyContext` 활용

`JsonWriter`는 체이닝 스타일의 다양한 출력 옵션을 제공합니다:
- **`prettyPrint(boolean)`**: `false`로 설정하면 줄바꿈과 들여쓰기 없는 압축된 JSON을 출력합니다(기본값: `true`). 참고로 `prettyPrint(false)`를 호출하면 `indentString`이 `null`로 초기화되며, 이후 다시 `prettyPrint(true)`를 호출하면 기본 들여쓰기(`"  "`)가 적용됩니다.
- **`indentString(String)`**: 예쁜 출력 시 사용할 들여쓰기 문자열을 지정합니다(예: `"    "` 또는 `"\t"`).
- **`nullWritable(boolean)`**: `false`로 설정하면 객체, `Map`, `Parameters`, JavaBean에서 값이 `null`인 속성을 JSON 출력에서 생략합니다(기본값: `true`). 단, **배열이나 컬렉션 내부의 `null` 요소**는 인덱스 위치 보존을 위해 `nullWritable(false)`일 때도 `null`로 출력됩니다.
- **`apply(StringifyContext)`**: `prettyPrint`, `indentSize`/`indentTab`, `nullWritable`뿐만 아니라 `LocalDate`, `LocalDateTime`, `LocalTime`, `Date`의 날짜·시간 포맷을 `StringifyContext`를 통해 일괄 적용할 수 있습니다.

**예제: `StringifyContext`와 `nullWritable(false)`로 Map/Bean 직렬화**

```java
StringifyContext context = new StringifyContext();
context.setPrettyPrint(true);
context.setIndentSize(4);
context.setNullWritable(false);
context.setDateFormat("yyyy-MM-dd");
context.setDateTimeFormat("yyyy-MM-dd HH:mm:ss");

Map<String, Object> data = new LinkedHashMap<>();
data.put("title", "Report");
data.put("emptyNote", null); // nullWritable(false)이므로 출력에서 생략됨
data.put("tags", new String[] {"daily", null}); // 배열 내부 null은 유지됨
data.put("createdDate", LocalDate.of(2026, 12, 15));

String json = new JsonWriter(new StringWriter())
        .apply(context)
        .value(data)
        .toString();
```

**출력:**

```json
{
    "title": "Report",
    "tags": [
        "daily",
        null
    ],
    "createdDate": "2026-12-15"
}
```

#### `JsonWriterCloseable`을 사용한 리소스 자동 해제

`JsonReaderCloseable`과 마찬가지로 `Closeable`을 구현한 `JsonWriterCloseable`을 사용하면 파일이나 스트림에 쓸 때 `try-with-resources` 문으로 리소스를 안전하게 닫을 수 있습니다.

```java
try (JsonWriterCloseable writer = new JsonWriterCloseable(Files.newBufferedWriter(path))) {
    writer.beginObject()
          .name("status").value("ok")
          .endObject();
}
```

#### 고급: `JsonSerializer`를 사용한 커스텀 직렬화

`JsonWriter`의 강력한 기능 중 하나는 모든 객체 유형에 대한 커스텀 직렬 변환기를 등록하는 기능입니다. 이를 통해 직렬화에 대한 세밀한 제어가 가능합니다. 등록된 직렬 변환기는 대상 객체의 정확한 런타임 클래스(`object.getClass()`)와 일치할 때 호출됩니다.

**예제: `BigDecimal`을 위한 커스텀 직렬 변환기**

```java
// BigDecimal을 소수점 이하 두 자리 문자열로 포맷하는 커스텀 직렬 변환기
JsonSerializer<BigDecimal> bigDecimalSerializer = (value, writer) -> {
    writer.value(value.setScale(2, RoundingMode.HALF_UP).toPlainString());
};

BigDecimal price = new BigDecimal("19.991");

StringWriter stringWriter = new StringWriter();
JsonWriter writer = new JsonWriter(stringWriter);
writer.registerSerializer(BigDecimal.class, bigDecimalSerializer);

writer.beginObject();
writer.name("price").value(price);
writer.endObject();

// 예상 출력: { "price": "19.99" }
assertEquals("{\n  \"price\": \"19.99\"\n}", writer.toString().trim());
```

#### `JsonString` 및 `writeJson()`으로 원시(Raw) JSON 포함하기

때로는 이미 유효한 JSON 형식의 문자열이 있고, 이를 문자열 리터럴이 아닌 JSON 객체나 배열로 포함하고 싶을 때가 있습니다. 일반 문자열을 `JsonWriter`에 전달하면 이스케이프 처리됩니다. 이를 방지하려면 `JsonString` 객체로 감싸거나 `writeJson(String)` 메서드를 사용할 수 있습니다.

- **`JsonString`으로 감싸서 `value(...)`에 전달**: `JsonWriter`가 해당 JSON 문자열을 내부적으로 파싱(`JsonParser.parse`)한 뒤 현재 `JsonWriter`의 출력 설정(예쁜 출력, 들여쓰기 크기 등)에 맞추어 다시 직렬화합니다. 내용이 비어 있거나 `null`이면 JSON `null`을 출력합니다.
- **`writer.writeJson(rawJson)` 호출**: 재파싱 과정 없이 원시 JSON 문자열을 줄바꿈과 현재 들여쓰기 깊이에 맞추어 그대로 출력합니다.

**예제:**

```java
String rawJson = "{\"active\":true,\"value\":100}";
JsonString jsonString = new JsonString(rawJson);

StringWriter stringWriter = new StringWriter();
JsonWriter writer = new JsonWriter(stringWriter);

writer.beginObject();
writer.name("config").value(jsonString); // 원시 JSON으로 포함 (재파싱 후 포맷팅 적용)
writer.name("rawArray").writeJson("[1, 2, 3]"); // 재파싱 없이 원시 JSON 그대로 출력
writer.name("description").value(rawJson); // 이스케이프된 문자열로 포함
writer.endObject();

System.out.println(writer.toString());
```

**출력 (예쁜 출력):**

```json
{
  "config": {
    "active": true,
    "value": 100
  },
  "rawArray": [1, 2, 3],
  "description": "{\"active\":true,\"value\":100}"
}
```

### 4. `JsonBuilder`를 사용한 Fluent JSON 생성

프로그래밍 방식으로 JSON을 구성할 때 `JsonBuilder`는 편리하고 가독성 높은 fluent API를 제공합니다. 내부 `JsonWriter`의 상태를 수동으로 관리할 필요 없이 복잡한 객체와 배열을 간단하게 생성할 수 있으며, 체크 예외인 `IOException`을 내부에서 `RuntimeException`으로 감싸 메서드 체이닝을 방해하지 않습니다.

`JsonBuilder`는 내부적으로 `JsonWriter`를 사용하므로 **기본적으로 예쁜 출력(`prettyPrint = true`, 2칸 들여쓰기)이 활성화**되어 있습니다. 압축된 출력이 필요하면 `.prettyPrint(false)`를 호출하세요. 중첩 객체(`object(String name)`), 루트 배열(`array()`), `indentString(String)`, `nullWritable(boolean)`, `apply(StringifyContext)`, 그리고 결과를 `JsonString`으로 반환하는 `toJsonString()`도 지원합니다.

**예제:**

```java
import com.aspectran.utils.json.JsonBuilder;

// 기본 출력은 예쁜 출력(pretty-printed)입니다.
// 압축된 출력을 얻으려면 .prettyPrint(false)를 사용하세요.
String json = new JsonBuilder()
    .prettyPrint(false)
    .object() // 루트 객체
        .put("id", 123)
        .put("name", "Product")
        .object("meta") // 중첩 객체
            .put("version", 1)
        .endObject()
        .array("tags")
            .put("A")
            .put("B")
        .endArray()
    .endObject()
    .toString();

System.out.println(json);
```

**출력 (`.prettyPrint(false)` 적용 시):**

```json
{"id":123,"name":"Product","meta":{"version":1},"tags":["A","B"]}
```

`JsonBuilder.toJsonString()`을 사용하면 생성된 JSON을 `JsonString`으로 바로 받아 다른 `JsonWriter`나 `Parameters`에 그대로 포함시킬 수 있습니다.

```java
JsonString payload = new JsonBuilder()
    .prettyPrint(false)
    .array() // 루트 배열
        .put("item1")
        .put("item2")
    .endArray()
    .toJsonString();
```

### 5. 실용 가이드: Aspectran API에서의 JSON

일반적인 Aspectran API에서는 들어오는 JSON 요청 본문을 `Parameters` 객체로 변환하여 트랜슬릿(translet) 내부에서 작업해야 하는 경우가 많습니다. `com.aspectran.utils.apon.JsonToParameters` 유틸리티는 바로 이러한 목적을 위해 설계되었습니다.

#### 기본 변환

간단한 경우, JSON 문자열이나 `Reader`를 `VariableParameters` 객체로 변환할 수 있습니다. 이는 유연하며 미리 정의된 구조를 필요로 하지 않습니다. 관대한 파싱이 필요하면 두 번째 인자로 `true`를 전달할 수 있습니다(`JsonToParameters.from(json, true)`).

**예제:**

```java
String jsonRequestBody = "{\"userId\": 123, \"query\":\"test\"}";

// JSON을 VariableParameters 객체로 변환
Parameters params = JsonToParameters.from(jsonRequestBody);

int userId = params.getInt("userId");
String query = params.getString("query");

assertEquals(123, userId);
assertEquals("test", query);
```

기존에 생성해 둔 `Parameters` 컨테이너 인스턴스에 채워 넣어야 한다면 `new JsonToParameters().read(json, existingParams)` 또는 `read(reader, existingParams)` 메서드를 사용할 수 있습니다.

#### 타입이 지정된 Parameters를 사용한 타입 안전 변환

더 견고하고 타입 안전한 처리를 위해 `DefaultParameters`를 확장하고 예상되는 파라미터와 해당 타입을 지정하는 클래스를 정의할 수 있습니다. 이는 런타임 타입 오류를 방지하므로 강력히 권장됩니다.

**예제: 타입이 지정된 `Parameters` 객체 사용**

먼저, 타입이 지정된 `Parameters` 클래스를 정의합니다:

```java
public class SearchQuery extends DefaultParameters {
    private static final ParameterKey userId = new ParameterKey("userId", ValueType.INT);
    private static final ParameterKey query = new ParameterKey("query", ValueType.STRING);
    private static final ParameterKey maxResults = new ParameterKey("maxResults", ValueType.FLOAT);

    private static final ParameterKey[] parameterKeys = { userId, query, maxResults };

    public SearchQuery() {
        super(parameterKeys);
    }

    public int getUserId() { return getInt(userId); }
    public String getQuery() { return getString(query); }
    public float getMaxResults() { return getFloat(maxResults); }
}
```

이제 `JsonToParameters`를 사용하여 JSON을 타입이 지정된 객체로 직접 파싱합니다. 파서가 미리 정의된 `ValueType`을 존중하므로 `float` 유형에도 작동합니다.

```java
String jsonRequestBody = "{\"userId\": 456, \"query\":\"advanced\", \"maxResults\":50.5}";

// JSON을 특정 SearchQuery 객체로 변환
SearchQuery searchQuery = JsonToParameters.from(jsonRequestBody, SearchQuery.class);

assertEquals(456, searchQuery.getUserId());
assertEquals("advanced", searchQuery.getQuery());
assertEquals(50.5f, searchQuery.getMaxResults());
```

#### 배열, 중첩 구조 및 원시 JSON 보존

`JsonToParameters`는 단순한 키-값 객체 외에 다음과 같은 구조도 지원합니다:
- **루트 JSON 배열**: 최상위 JSON이 `[ ... ]` 형태의 배열인 경우 `ArrayParameters`로 직접 변환할 수 있습니다.
  ```java
  String jsonArray = "[{\"id\":1}, {\"id\":2}]";
  ArrayParameters listParams = JsonToParameters.from(jsonArray, ArrayParameters.class);
  List<Parameters> items = listParams.getParametersList();
  ```
- **중첩 객체 배열 스키마**: `ParameterKey`를 `new ParameterKey("locations", LocationParameters.class, true)`처럼 하위 `Parameters` 타입의 배열로 선언하면, JSON 배열 내 각 객체 요소도 해당 스키마의 타입 규칙(`ValueType.LONG` 등)에 맞춰 파싱됩니다.
- **`ValueType.OBJECT`로 원시 JSON 보존**: 스키마에서 파라미터가 비배열 `ValueType.OBJECT`로 정의되어 있고 입력 JSON 값이 객체 또는 배열이면, `JsonToParameters`는 이를 압축된 `JsonString` 형태로 저장하여 JSON 구조를 그대로 유지합니다.
- **변환 예외 처리**: 잘못된 JSON 구문이 입력되면 내부의 `MalformedJsonException`을 감싼 `MalformedAponException`이 발생하며, 그 외 변환 오류 시 `AponParseException` 또는 `IOException`이 발생합니다.

이 접근 방식은 Aspectran 애플리케이션에서 JSON 페이로드를 처리할 때 컴파일 타임 안전성을 제공하고 코드를 더 깔끔하고 유지보수하기 쉽게 만듭니다.

#### Aspectran 웹/REST 처리와의 통합

실제 Aspectran 웹 애플리케이션에서는 개발자가 직접 `JsonToParameters`나 `JsonWriter`를 매번 호출하지 않더라도 프레임워크가 이를 자동으로 활용합니다:
- **요청 본문 파싱 (`WebRequestBodyParser`)**: HTTP 요청의 `Content-Type`이 JSON(`application/json`, `+json`)인 경우 `WebRequestBodyParser`가 내부적으로 `JsonToParameters`를 사용하여 요청 본문을 `Parameters` 또는 사용자 정의 `Parameters` 하위 타입으로 자동 변환합니다.
- **응답 변환 (`JsonTransformResponse` / `ContentsJsonWriter`)**: 트랜슬릿의 `transform` 타입이 `json`이거나 REST 응답(`DefaultRestResponse`)을 반환할 때, `JsonWriter`의 확장 클래스인 `ContentsJsonWriter`가 액티비티 실행 결과(`ProcessResult`)와 `StringifyContext` 설정(예쁜 출력, 들여쓰기 크기, `null` 출력 여부, 날짜 포맷 등)을 기반으로 JSON 응답을 생성합니다. 또한 요청에 `callback` 파라미터가 포함된 경우 JSONP 형식(`<callback>(...)`)으로 감싸 응답합니다.
