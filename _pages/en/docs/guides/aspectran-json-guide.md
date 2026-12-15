---
title: Aspectran JSON Utilities Guide
subheadline: Core Guides
---

Aspectran provides a set of lightweight, dependency-free utilities for handling JSON data. These tools allow you to parse, generate, and manipulate JSON content efficiently without needing external libraries like Jackson or Gson.

This guide covers the core components and provides practical examples for their use.

## Core Concepts

Aspectran's JSON module is built around a few key classes:

- **`JsonParser`**: A simple, one-shot parser for converting a JSON string into standard Java `Map` (`LinkedHashMap`) and `List` (`ArrayList`) objects.
- **`JsonReader`**: A streaming pull-parser for reading JSON token by token, ideal for large files or fine-grained processing. **`JsonReaderCloseable`** is also provided for `try-with-resources`.
- **`JsonWriter`**: A streaming writer for producing JSON text, with options for pretty-printing, `null` value handling, date/time formatting, and custom serialization via **`JsonSerializer`**. **`JsonWriterCloseable`** is also provided for `try-with-resources`.
- **`JsonBuilder`**: A fluent API for programmatically constructing JSON objects and arrays.
- **`JsonString`**: A wrapper to embed raw, pre-formatted JSON into a `JsonWriter` stream as a JSON structure rather than an escaped string literal.
- **`JsonToParameters`**: A utility (`com.aspectran.utils.apon.JsonToParameters`) to convert JSON text directly into Aspectran's `Parameters` objects, which is particularly useful in API development.

## Usage and Examples

### 1. Simple Parsing with `JsonParser`

For quick and simple use cases, `JsonParser` can convert a JSON string into a nested structure of `Map<String, Object>` (`LinkedHashMap`, preserving key insertion order) and `List<Object>` (`ArrayList`). Passing `null` as input returns `null`.

When parsing numbers, `JsonParser` attempts to infer the most appropriate Java numeric type:
- Integers that fit within `int` range are parsed as `java.lang.Integer`.
- Larger integers are parsed as `java.lang.Long`.
- Remaining numbers (including decimals or scientific notation) are parsed as `java.lang.Double`.

**Example:**

```java
String json = "{\"name\":\"John Doe\",\"age\":30,\"isStudent\":false,\"bigNumber\":123456789012345,\"pi\":3.14}";
Map<String, Object> result = (Map<String, Object>) JsonParser.parse(json);

assertEquals("John Doe", result.get("name"));
assertEquals(30, result.get("age")); // Parsed as Integer
assertTrue(result.get("bigNumber") instanceof Long); // Parsed as Long
assertEquals(123456789012345L, result.get("bigNumber"));
assertTrue(result.get("pi") instanceof Double); // Parsed as Double
assertEquals(3.14, result.get("pi"));
```

#### Lenient Parsing and Exception Handling

By default, `JsonParser.parse(json)` enforces strict JSON syntax, throwing `MalformedJsonException` for invalid syntax or `java.io.EOFException` for truncated input (both extend `IOException`). To allow non-standard JSON (comments, single quotes, trailing commas, etc.), pass `true` as the second `lenient` argument:

```java
String lenientJson = "{ 'name': 'John Doe', /* comment */ }";
@SuppressWarnings("unchecked")
Map<String, Object> result = (Map<String, Object>) JsonParser.parse(lenientJson, true);
assertEquals("John Doe", result.get("name"));
```

### 2. Streaming with `JsonReader`

`JsonReader` is a low-level streaming parser that reads a JSON stream one token at a time. This is highly efficient for large JSON files as it doesn't load the entire content into memory. Its constructors accept both `Reader` and `String` directly (`new JsonReader(json)`), so you do not need to wrap a `String` in a `StringReader`.

**Example: Reading a simple object**

`JsonReader` provides specific methods like `nextInt()`, `nextLong()`, `nextDouble()`, `nextString()`, `nextBoolean()`, and `nextNull()` to retrieve values as their respective types. It's important to use the correct method for the expected type, as attempting to read a value with an incompatible method (e.g., `nextInt()` for a very large number or a decimal) may result in a `NumberFormatException` or `IllegalStateException`.

```java
String json = "{\"name\":\"John Doe\",\"age\":30,\"balance\":123456789012345.67,\"count\":10000000000}";
JsonReader reader = new JsonReader(new StringReader(json));

reader.beginObject();
while (reader.hasNext()) {
    String name = reader.nextName();
    switch (name) {
        case "name":
            System.out.println("Name: " + reader.nextString());
            break;
        case "age":
            System.out.println("Age: " + reader.nextInt()); // Reads as int
            break;
        case "balance":
            System.out.println("Balance: " + reader.nextDouble()); // Reads as double
            break;
        case "count":
            System.out.println("Count: " + reader.nextLong()); // Reads as long
            break;
        default:
            reader.skipValue(); // Ignore other properties
            break;
    }
}
reader.endObject();
```

#### Inspecting Dynamic Types with `peek()` and `JsonToken`

When the value types in the input JSON are not fixed ahead of time, you can inspect the next token (`JsonToken`) without consuming it using `peek()`. For debugging or error reporting, `getPath()` returns the current JSONPath (e.g., `$.items[0].name`).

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
                case NUMBER -> System.out.println("Number: " + reader.nextInt());
                case STRING -> System.out.println("String: " + reader.nextString());
                case BOOLEAN -> System.out.println("Boolean: " + reader.nextBoolean());
                case NULL -> {
                    reader.nextNull();
                    System.out.println("null value (path: " + reader.getPath() + ")");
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

#### Lenient Parsing

`JsonReader` can be configured to parse non-standard JSON by enabling lenient mode. Calling `setLenient(true)` permits the following extensions:
- End-of-line comments (`//`, `#`) and C-style block comments (`/* ... */`)
- Single-quoted (`'`) or unquoted names and strings
- Trailing commas or semicolons (`;`) as array/name-value separators
- `=` or `=>` instead of `:` between names and values
- `NaN` and `Infinity` numeric literals
- Top-level values of any type (not just objects or arrays) and multiple top-level values
- Non-execute prefix (`})]}'\n`)

```java
String lenientJson = "{ 'key': \"value\", } // Trailing comma and single quotes";
JsonReader reader = new JsonReader(new StringReader(lenientJson));
reader.setLenient(true); // Enable lenient mode

reader.beginObject();
assertEquals("key", reader.nextName());
assertEquals("value", reader.nextString());
reader.endObject();
```

#### Automatic Resource Closing with `JsonReaderCloseable`

`JsonReader` itself does not implement `java.io.Closeable`. When reading from files or network streams where automatic closing is required, use its `Closeable` subclass `JsonReaderCloseable` with `try-with-resources`:

```java
try (JsonReaderCloseable reader = new JsonReaderCloseable(Files.newBufferedReader(path))) {
    reader.beginObject();
    while (reader.hasNext()) {
        // Process tokens
        System.out.println(reader.nextName() + ": " + reader.nextString());
    }
    reader.endObject();
}
```

### 3. Generating JSON with `JsonWriter`

`JsonWriter` provides a streaming API to build JSON strings. By default, pretty-printing (`prettyPrint = true`, two-space indentation) and null output (`nullWritable = true`) are enabled. When escaping strings, `</` is automatically escaped as `<\/` so JSON can be safely embedded inside HTML `<script>` tags.

**Example: Basic JSON generation**

```java
StringWriter stringWriter = new StringWriter();
JsonWriter writer = new JsonWriter(stringWriter);

writer.beginObject();
writer.name("id").value(1);
writer.name("name").value("Test Item");
writer.name("tags").beginArray().value("A").value("B").endArray();
writer.endObject();

// To get compact output, use prettyPrint(false)
// new JsonWriter(stringWriter).prettyPrint(false).value(myMap);

System.out.println(writer.toString());
```

**Output (pretty-printed):**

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

#### Automatic Object Serialization and Supported Types

`JsonWriter.value(Object)` can recursively serialize a wide variety of Java objects without manual `beginObject()`/`name()` calls:
- **Primitives and Strings**: `String`, `Character`, `Boolean`, `Number`
- **Containers**: `Map`, `Collection`, `Iterator`, `Enumeration`, arrays (`Object[]` and primitive arrays), and Aspectran `Parameters` (APON)
- **Date/Time and Type Metadata**: `Instant` (ISO-8601 string), `LocalDateTime`, `LocalDate`, `LocalTime`, `java.util.Date`, `Class`, and `java.lang.reflect.Type`
- **Plain JavaBeans (POJOs)**: Any other object has its readable getter properties extracted and serialized as a JSON object (if no readable properties exist, `object.toString()` is written as a string).

> **Circular Reference Detection:** If `JsonWriter` detects a circular reference to an immediate parent/enclosing container while traversing an object graph, it throws an `IOException` (`"JSON Serialization Failure: Circular reference detected ..."`) rather than overflowing the stack.

#### Formatting Options and `StringifyContext`

`JsonWriter` supports fluent configuration methods:
- **`prettyPrint(boolean)`**: Set to `false` for compact output without newlines or indentation (default: `true`). Note that calling `prettyPrint(false)` resets `indentString` to `null`; calling `prettyPrint(true)` later restores the default two-space indent (`"  "`).
- **`indentString(String)`**: Customizes the indentation string for pretty-printing (e.g., `"    "` or `"\t"`).
- **`nullWritable(boolean)`**: Set to `false` to omit `null`-valued properties on objects, `Map`, `Parameters`, and JavaBeans (default: `true`). Note that `null` elements **inside arrays or collections** are still written as `null` even when `nullWritable` is `false`, preserving positional indices.
- **`apply(StringifyContext)`**: Applies `prettyPrint`, `indentSize`/`indentTab`, `nullWritable`, and date/time formatting patterns for `LocalDate`, `LocalDateTime`, `LocalTime`, and `Date` in a single step.

**Example: Serializing a Map/Bean with `StringifyContext` and `nullWritable(false)`**

```java
StringifyContext context = new StringifyContext();
context.setPrettyPrint(true);
context.setIndentSize(4);
context.setNullWritable(false);
context.setDateFormat("yyyy-MM-dd");
context.setDateTimeFormat("yyyy-MM-dd HH:mm:ss");

Map<String, Object> data = new LinkedHashMap<>();
data.put("title", "Report");
data.put("emptyNote", null); // Omitted because nullWritable is false
data.put("tags", new String[] {"daily", null}); // Array null elements are preserved
data.put("createdDate", LocalDate.of(2026, 12, 15));

String json = new JsonWriter(new StringWriter())
        .apply(context)
        .value(data)
        .toString();
```

**Output:**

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

#### Automatic Resource Closing with `JsonWriterCloseable`

Like `JsonReaderCloseable`, `JsonWriterCloseable` implements `Closeable` so you can safely close output writers with `try-with-resources`:

```java
try (JsonWriterCloseable writer = new JsonWriterCloseable(Files.newBufferedWriter(path))) {
    writer.beginObject()
          .name("status").value("ok")
          .endObject();
}
```

#### Advanced: Custom Serialization with `JsonSerializer`

A powerful feature of `JsonWriter` is the ability to register custom serializers for any object type. This allows for fine-grained control over serialization. Registered serializers are matched by exact runtime class equality (`object.getClass()`).

**Example: Custom serializer for `BigDecimal`**

```java
// Custom serializer to format BigDecimal as a string with two decimal places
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

// Expected output: { "price": "19.99" }
assertEquals("{\n  \"price\": \"19.99\"\n}", writer.toString().trim());
```

#### Embedding Raw JSON with `JsonString` and `writeJson()`

Sometimes, you may have a string that is already valid JSON and you want to embed it as a JSON object or array, not as a string literal. If you pass a regular string to `JsonWriter`, it will be escaped. To prevent this, wrap it in a `JsonString` object or call `writeJson(String)`:

- **Wrapping with `JsonString` via `value(...)`**: `JsonWriter` internally parses the JSON string (`JsonParser.parse`) and re-serializes it using the current `JsonWriter` formatting settings (pretty-printing, indent size, etc.). An empty or `null` `JsonString` is written as JSON `null`.
- **Calling `writer.writeJson(rawJson)`**: Writes the raw JSON string directly without re-parsing, aligning multi-line content with the current indentation depth.

**Example:**

```java
String rawJson = "{\"active\":true,\"value\":100}";
JsonString jsonString = new JsonString(rawJson);

StringWriter stringWriter = new StringWriter();
JsonWriter writer = new JsonWriter(stringWriter);

writer.beginObject();
writer.name("config").value(jsonString); // Embed as raw JSON (re-formatted)
writer.name("rawArray").writeJson("[1, 2, 3]"); // Write raw JSON directly without re-parsing
writer.name("description").value(rawJson); // Embed as an escaped string
writer.endObject();

System.out.println(writer.toString());
```

**Output (pretty-printed):**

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

### 4. Fluent JSON Generation with `JsonBuilder`

For programmatically constructing JSON, `JsonBuilder` offers a convenient and readable fluent API. It simplifies the creation of complex objects and arrays without managing the underlying `JsonWriter` state manually, and wraps checked `IOException`s into `RuntimeException` so method chaining remains uninterrupted.

Because `JsonBuilder` delegates to `JsonWriter` internally, **pretty-printing (`prettyPrint = true`, two-space indentation) is enabled by default**. Call `.prettyPrint(false)` when compact output is desired. It also supports nested objects (`object(String name)`), root arrays (`array()`), `indentString(String)`, `nullWritable(boolean)`, `apply(StringifyContext)`, and `toJsonString()` to obtain the result directly as a `JsonString`.

**Example:**

```java
import com.aspectran.utils.json.JsonBuilder;

// Pretty-printing is enabled by default.
// Call .prettyPrint(false) to obtain compact output.
String json = new JsonBuilder()
    .prettyPrint(false)
    .object() // Root object
        .put("id", 123)
        .put("name", "Product")
        .object("meta") // Nested object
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

**Output (with `.prettyPrint(false)`):**

```json
{"id":123,"name":"Product","meta":{"version":1},"tags":["A","B"]}
```

You can call `JsonBuilder.toJsonString()` to obtain the generated JSON as a `JsonString` for direct embedding into another `JsonWriter` or `Parameters`:

```java
JsonString payload = new JsonBuilder()
    .prettyPrint(false)
    .array() // Root array
        .put("item1")
        .put("item2")
    .endArray()
    .toJsonString();
```

### 5. Practical Guide: JSON in Aspectran APIs

In a typical Aspectran API, you often need to convert an incoming JSON request body into a `Parameters` object to work with it inside your translets. The `com.aspectran.utils.apon.JsonToParameters` utility is designed for this exact purpose.

#### Basic Conversion

For simple cases, you can convert a JSON string or `Reader` into a `VariableParameters` object, which is flexible and does not require a predefined structure. Pass `true` as the second argument (`JsonToParameters.from(json, true)`) when lenient parsing is needed.

**Example:**

```java
String jsonRequestBody = "{\"userId\": 123, \"query\":\"test\"}";

// Convert JSON to a VariableParameters object
Parameters params = JsonToParameters.from(jsonRequestBody);

int userId = params.getInt("userId");
String query = params.getString("query");

assertEquals(123, userId);
assertEquals("test", query);
```

If you want to populate an already-instantiated `Parameters` container, use `new JsonToParameters().read(json, existingParams)` or `read(reader, existingParams)`.

#### Type-Safe Conversion with Typed Parameters

For more robust and type-safe handling, you can define a class that extends `DefaultParameters` and specifies the expected parameters and their types. This is highly recommended as it prevents runtime type errors.

**Example: Using a typed `Parameters` object**

First, define your typed `Parameters` class:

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

Now, use `JsonToParameters` to parse the JSON directly into your typed object. This works even for `float` types because the parser respects the predefined `ValueType`.

```java
String jsonRequestBody = "{\"userId\": 456, \"query\":\"advanced\", \"maxResults\":50.5}";

// Convert JSON into your specific SearchQuery object
SearchQuery searchQuery = JsonToParameters.from(jsonRequestBody, SearchQuery.class);

assertEquals(456, searchQuery.getUserId());
assertEquals("advanced", searchQuery.getQuery());
assertEquals(50.5f, searchQuery.getMaxResults());
```

#### Arrays, Nested Schemas, and Preserving Raw JSON

Beyond flat objects, `JsonToParameters` also handles:
- **Root JSON Arrays**: When the top-level JSON is an array (`[ ... ]`), convert it directly into an `ArrayParameters` container:
  ```java
  String jsonArray = "[{\"id\":1}, {\"id\":2}]";
  ArrayParameters listParams = JsonToParameters.from(jsonArray, ArrayParameters.class);
  List<Parameters> items = listParams.getParametersList();
  ```
- **Nested Typed Object Arrays**: Declaring a `ParameterKey` as an array of a nested `Parameters` subtype (e.g., `new ParameterKey("locations", LocationParameters.class, true)`) ensures every JSON object element in that array obeys the nested schema's type rules (such as `ValueType.LONG`).
- **Preserving Raw JSON with `ValueType.OBJECT`**: If a schema parameter is defined as non-array `ValueType.OBJECT` and the incoming JSON value is an object or array, `JsonToParameters` stores it as a compact `JsonString` so the raw JSON structure is preserved.
- **Conversion Exceptions**: Invalid JSON syntax raises `MalformedAponException` wrapping `MalformedJsonException`, while other conversion failures throw `AponParseException` or `IOException`.

This approach provides compile-time safety and makes your code cleaner and more maintainable when handling JSON payloads in your Aspectran applications.

#### Integration with Aspectran Web/REST Processing

In Aspectran web applications, the framework leverages these utilities automatically without requiring manual conversion in every action:
- **Request Body Parsing (`WebRequestBodyParser`)**: When an incoming HTTP request has a JSON `Content-Type` (`application/json`, `+json`), `WebRequestBodyParser` uses `JsonToParameters` internally to parse the request body into `Parameters` or a typed `Parameters` subclass.
- **Response Transformation (`JsonTransformResponse` / `ContentsJsonWriter`)**: For translets using the `json` transform or returning a REST response (`DefaultRestResponse`), `ContentsJsonWriter` (a specialized subclass of `JsonWriter`) serializes `ProcessResult` and Java objects according to `StringifyContext` settings (pretty-printing, indent size, null handling, date formats, etc.). If a `callback` request parameter is present, it also wraps the output in JSONP format (`<callback>(...)`).
