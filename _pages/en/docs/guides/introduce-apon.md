---
title: Introduction to APON (Aspectran Parameters Object Notation)
subheadline: Core Guides
---

## 1. What is APON?

APON (Aspectran Parameters Object Notation) is a lightweight data exchange format for representing structured data.
It features a structure similar to JSON while enhancing readability to be as easy to read and write as YAML.

APON is specifically designed to allow concise configuration files for the Aspectran framework and to ensure that applications can accurately read configuration values.

### Key Features

*   **Excellent Readability**: Items can be flexibly separated using line breaks or commas (`,`). If a value does not contain special characters, quotes can be omitted, making the code concise and clear.
*   **Explicit Type Support**: Data types for values can be explicitly specified, ensuring the accuracy and stability of configuration values.
*   **Alternative Names (Aliases) and Polymorphic Parsing**: Multiple alternative names (altNames) can be assigned to a single parameter definition. This allows users to write various key names intuitively depending on the context in configuration files, while the parser automatically maps and collects them into a common list of the same data type, maximizing processing flexibility.
*   **Hierarchical Data Structure**: Data can be organized hierarchically using curly braces (`{ }`), allowing complex settings to be expressed systematically.
*   **Long String Support**: It supports the `text` type for writing multi-line text, which can be automatically converted into an escaped single-line string depending on the situation. In `AponWriter`'s `PRETTY` mode, strings containing newlines (`\n`) or `text`-type values are automatically emitted as multi-line blocks (`( |... )`).
*   **Inline Comment Support**: The `#` character can be used to add descriptions to code at the end of a line as well as on new lines.

### Comparison with JSON and YAML

APON is a data format that combines the features of JSON and YAML to improve readability and convenience. Key differences from each format are as follows:

| Category | JSON | YAML | APON |
| :--- | :--- | :--- | :--- |
| **Primary Purpose** | Data Exchange (API) | General Purpose Config | **Aspectran-specific Config** |
| **Structure Definition** | Braces (`{ }`, `[ ]`) | **Indentation** | Braces (`{ }`, `[ ]`) |
| **Item Separation** | Comma (`,`) | Line break + Indentation | **Line break or Comma** |
| **Comments** | Not Supported | Supported (`#`) | Supported (`#`) |

The biggest differences are the **way structures are defined** and the **way items are separated**. APON creates an explicit structure with braces like JSON, but primarily uses line breaks as item separators to maximize readability. Furthermore, using commas (`,`) allows multiple items to be listed on a single line, providing even more flexible writing. By making the use of commas optional, it prevents syntax errors that can occur when adding or deleting items and maintains a clean change history in version control systems like Git.

## 2. Basic Syntax

### Comments

In APON, a comment starts with the `#` character and continues to the end of that line.
It supports **inline comments** placed immediately after a parameter value, as well as comments on new lines.

```apon
# Example of correct comment usage
timeout: 30

# Example of inline comment (description can be added immediately after the value)
timeout: 30 # 30 seconds

# If the comment symbol (#) is part of the value, quotes must be used.
color: "#FF5733"
```

> 💡 **Note**\
> APON comments are **line-end comments**. When listing multiple items on one line, such as in the `SINGLE_LINE` style, if a `#` is inserted, all content following it is considered a comment and ignored.

### Parameter (Single Value)

The most basic unit in APON is a single value in the format `name: value`.
The key and value are separated by a colon (`:`), and everything after the colon until a comment symbol (#) or the **End of Line (EOL)** is considered the value.

This feature offers the following advantages:
*   Quotes are not required even if there are spaces in the middle of the value.
*   There is no need to enter a comma (`,`) to indicate the end of a value. (Except when writing multiple items on one line)

If the value contains the following conditions, it must be enclosed in double quotes (`"`), in which case standard escape rules (`\"`, `\'`, `\\`, `\b`, `\t`, `\n`, `\f`, `\r`, `\uXXXX`) apply. When parsing, single-quoted (`'`) strings are also supported.

*   The value **starts** with a space, `{`, `[`, `(`, or `#`.
*   The **inside** of the value contains `"`, `'`, `,`, `:`, `{`, `}`, `[`, `]`, `#`, `\n`, or `\r`.
*   The value **ends** with a space.
*   The value is an empty string.

```apon
# Example without quotes (recognized as a value until the end of the line)
name: John Doe
age: 30
city: New York

# Examples where quotes are required (due to structural characters or need for escaping)
url: "https://example.com/api?query=value" # Contains a colon (:)
color: "#FF5733" # Starts with a comment symbol (#)
message: "Hello, \"Aspectran\"" # Includes quotes and needs escaping
path: "C:\\Program Files\\Aspectran" # Backslash needs escaping
indented: "  Leading spaces"
indented: "Trailing spaces  "
empty: ""
```

### Parameters (Set)

A set of parameters is enclosed in curly braces (`{ }`). It can have a hierarchical structure containing other sub-parameters.

The default and most common root-level parameter style in APON is the "compact style," where the outer curly braces are omitted. A non-compact style, where root-level parameters are enclosed in curly braces, also exists to look similar to JSON, but there is no functional difference.

**Example of nested parameters set:**
```apon
user: {
  name: John Doe
  age: 30
  address: {
    city: New York
    zipCode: 10001
  }
}
```

**Root-level parameters in compact style (no outer braces):**
```apon
name: John Doe
age: 30
city: New York
```

### Array

An array is represented by putting multiple values inside square brackets (`[ ]`).

Separators for array elements are very flexible. You can use either line breaks or commas (`,`), or even a mix of both. This flexibility makes it very convenient by reducing concerns about separator handling when adding or deleting items.

APON also supports root-level arrays, which can be parsed directly into `ArrayParameters` objects.

```apon
# Separated by line breaks only
users: [
  John
  Jane
  Peter
]

# Separated by commas only
numbers: [ 1, 2, 3 ]

# Flexible expression mixing line breaks and commas
features: [
  HTTP2,
  SSL,
  Web Sockets
]
```

**Example of a root-level array:**
```apon
[
  apple
  banana
  cherry
]
```

## 3. Data Types

APON supports various data types, and the type can be explicitly specified in the form `name(type): value`.
If the type is omitted, it is automatically determined based on the format of the value. For numeric values, the parser attempts to infer the most appropriate type: integers are generally parsed as `java.lang.Integer` (or `java.lang.Long` for larger values), and numbers with a decimal point are parsed as `java.lang.Double`.

| Value Type | Java Object Type | Example |
| :--- | :--- | :--- |
| `string` | `java.lang.String` | `name(string): Hello, World.` |
| `text` | `java.lang.String` | See the `text` type example below |
| `int` | `java.lang.Integer` | `age(int): 30` |
| `long` | `java.lang.Long` | `id(long): 12345` |
| `float` | `java.lang.Float` | `score(float): 95.5` |
| `double` | `java.lang.Double` | `pi(double): 3.14159` |
| `boolean` | `java.lang.Boolean` | `isAdmin(boolean): true` |
| `parameters` | `com.aspectran.utils.apon.Parameters` | Nested Parameter structure |
| `variable` | (Determined at runtime) | Variable parameter with no fixed type |
| `object` | `java.lang.Object` | Arbitrary object with no specific type specified |

**Important Notes on `float` and `long`:**
- To parse a decimal number as `java.lang.Float`, you must explicitly specify the type as `float` in the APON text (e.g., `score(float): 95.5`) or define a `ParameterKey` with `ValueType.FLOAT`. Otherwise, decimal numbers are treated as `java.lang.Double` by default.
- Likewise, integers within the 32-bit `int` range (`-2,147,483,648` to `2,147,483,647`) are parsed as `java.lang.Integer` by default. If even small integers need to be parsed as `java.lang.Long`, declare `id(long): 12345` explicitly or use a `ValueType.LONG` schema.

### Example Using `text` Type

The `text` type is convenient for long strings consisting of multiple lines. It is enclosed in parentheses (`( )`) and each line starts with the `|` character.

```apon
description(text): (
  |This is multi-line text.
  |Each line starts with a pipe character.
  |Inside this block, special characters like "double quotes"
  |or 'single quotes' can be used freely.
)
```

> 💡 **Note**\
> When `text` type data is output in `SINGLE_LINE` or `COMPACT` style, it is automatically converted into an escaped string containing newline characters (`"line1\nline2"`) and written on a single line.

## 4. Using APON

Learn how to convert APON-formatted text into Java objects and vice versa.

### Defining a Schema with the `Parameters` Class

To match the APON data structure, you can define a class in Java that implements the `Parameters` interface—typically by extending `DefaultParameters`. Each class corresponds to the hierarchical structure of APON and defines the name, type, array semantics, and bracket behavior for each parameter via `ParameterKey`. You can also define alternative names (aliases) for parameters for more flexible parsing.

> 💡 **Choosing a `Parameters` Implementation**
> * **`DefaultParameters`**: Passing a `ParameterKey[]` creates a fixed schema that catches unknown keys early via `UnknownParameterException`. Calling the no-arg constructor (`new DefaultParameters()`) uses a dynamic schema, though `DefaultParameters` itself does not implement `Serializable`.
> * **`VariableParameters`**: A dynamic container that allows parameters to be added flexibly at runtime without a predefined schema, and implements `Serializable`.
> * **`ArrayParameters`**: A `Serializable` container representing a root-level array (`[ ... ]`). You can optionally enforce an element schema with `new ArrayParameters(ElementConfig.class)`. Note that single-name getters (e.g., `getString(name)`) throw `UnsupportedOperationException`; use `getValueList()`, `getStringList()`, `getParametersList()`, etc. instead.

**Example APON:**
```apon
server: {
  name: MyServer
  port: 8080
  features: [
    HTTP2
    SSL
  ]
}
```

**Java classes to map to the above APON:**

***RootConfig.java***
```java
import com.aspectran.utils.apon.DefaultParameters;
import com.aspectran.utils.apon.ParameterKey;
import com.aspectran.utils.apon.ValueType;
import com.aspectran.utils.apon.Parameters;

public class RootConfig extends DefaultParameters implements Parameters {

    public static final ParameterKey server;

    private static final ParameterKey[] parameterKeys;

    static {
        // Has a hierarchical structure containing another Parameter
        server = new ParameterKey("server", ServerConfig.class);

        parameterKeys = new ParameterKey[] {
                server
        };
    }

    public RootConfig() {
        super(parameterKeys);
    }
}
```

***ServerConfig.java***
```java
import com.aspectran.utils.apon.DefaultParameters;
import com.aspectran.utils.apon.ParameterKey;
import com.aspectran.utils.apon.ValueType;
import com.aspectran.utils.apon.Parameters;

public class ServerConfig extends DefaultParameters implements Parameters {

    public static final ParameterKey name;
    public static final ParameterKey port;
    public static final ParameterKey features;

    private static final ParameterKey[] parameterKeys;

    static {
        name = new ParameterKey("name", ValueType.STRING);
        port = new ParameterKey("port", ValueType.INT);
        // The features Parameter is of string type and is an array that can have multiple values (third argument true)
        features = new ParameterKey("features", ValueType.STRING, true);

        parameterKeys = new ParameterKey[] {
                name,
                port,
                features
        };
    }

    public ServerConfig() {
        super(parameterKeys);
    }
}
```

### Alternative Names (altNames) and Polymorphic Parsing

One of the powerful features of APON is the ability to define the structure of data beforehand as a schema using the `Parameters` class. During this process, you can specify **alternative names (altNames, aliases)** when creating a `ParameterKey`.

This enables **polymorphic parsing**, where even if data blocks with different key names are input, they are internally unified and collected into a single common parameter type for processing.

**Example of Schema Definition with Alternative Names:**

```java
import com.aspectran.utils.apon.DefaultParameters;
import com.aspectran.utils.apon.ParameterKey;

public class TransletParameters extends DefaultParameters {

    public static final ParameterKey action;

    static {
        // Assign "echo", "headers", "include", and "choose" as alternative names for the primary key "action"
        action = new ParameterKey("action", new String[] {"echo", "headers", "include", "choose"},
                ActionParameters.class, true, true);
    }
    
    // ...
}
```

**APON Configuration Example Applying the Above Schema:**

By specifying alternative names like this, configuration files can describe data using intuitive key names that fit the characteristics of each action.

```apon
# Written with different names (aliases), but all collected into the 'action' parameter list during parsing
echo: {
  id: "echoAction"
  item: [
    { name: "message", value: "Hello" }
  ]
}
include: {
  translet: "targetTranslet"
}
```

The parser engine analyzes all these blocks using the same `ActionParameters` structure and populates them into the `action` parameter array. In Java code, you can then call `actionParameters.getActualName()` to determine the actual key name written by the user (e.g., `"echo"`, `"include"`) and perform polymorphic conversion to rule objects accordingly.

```java
String actualName = actionParameters.getActualName(); // Returns "echo", "include", etc.
```

#### Using Repeated Keys Without Brackets (`noBrackets`)

Setting the fifth argument `noBrackets` of the `ParameterKey` constructor to `true` omits square brackets (`[ ]`) when serializing an array parameter and repeats the key instead. When parsed back, those repeated entries are collected into the same array list, which greatly improves configuration readability. Furthermore, if **exactly one** alias is provided in `altNames` along with `noBrackets = true` (e.g., primary name `"apps"`, alias `{"app"}`), serialization outputs that single alias (`app: { ... }`) rather than the primary name.

```java
// Primary key is "apps", with a single alias "app" and noBrackets=true
ParameterKey apps = new ParameterKey("apps", new String[] {"app"}, AppInfo.class, true, true);
```

Serializing with this schema produces clean repeated entries without `[` `]`, and reading it back with `AponReader` binds both entries into the `apps` list:

```apon
app: {
  id: app1
}
app: {
  id: app2
}
```

General data formats like JSON or YAML struggle to provide the same flexibility because their data parsing phase is not combined with schema binding information. With APON's schema definition capability, you can gain both convenience in syntax writing and flexibility in program logic.

### Reading APON Data (AponReader)

Use `AponReader` to convert APON-formatted text into Java objects. Currently, all APON parsing is handled by `AponParser`, a high-performance engine that works character by character, and `AponReader` acts as a wrapper to make it easier to use. `AponReader` supports not only `String` input, but also `Reader`, `File` (with optional encoding), and `AponReader.read(apon, RootConfig.class)` to instantiate and populate a typed container directly. Specifically, it handles multi-dimensional arrays and nested structures intuitively as Java `List` or `Parameters` objects.

**Example: Reading dynamic objects, typed schemas, and multi-dimensional arrays**

```java
import com.aspectran.utils.apon.AponReader;
import com.aspectran.utils.apon.Parameters;
import com.aspectran.utils.apon.ArrayParameters;
import java.util.List;

public class AponReadTest {
    public static void main(String[] args) {
        try {
            // 1. Reading into a dynamic schema (VariableParameters) from a string
            String apon1 = "name: John Doe, age: 30";
            Parameters params1 = AponReader.read(apon1);
            System.out.println("Name: " + params1.getString("name"));

            // 2. Reading into a fixed schema (RootConfig)
            String apon2 = """
                    server: {
                      name: MyServer
                      port: 8080
                    }
                    """;
            RootConfig rootConfig = AponReader.read(apon2, RootConfig.class);
            System.out.println("Server: " + rootConfig.getParameters(RootConfig.server).getString("name"));

            // 3. Parsing a multi-dimensional array (using ArrayParameters)
            String apon3 = "[[a, b], [c, d, e]]";
            ArrayParameters rootArray = AponReader.read(apon3, new ArrayParameters());
            @SuppressWarnings("unchecked")
            List<List<String>> matrix = (List<List<String>>) rootArray.getValueList();
            System.out.println("Matrix: " + matrix);
            // Output: Matrix: [[a, b], [c, d, e]]

        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
```

#### Automatic Resource Closing with `AponReaderCloseable`

Because `AponReader` does not implement `Closeable` directly, use `AponReaderCloseable` with `try-with-resources` when reading directly from files or streams:

```java
try (AponReaderCloseable reader = new AponReaderCloseable(new FileReader("config.apon"))) {
    Parameters params = reader.read();
}
```

### Writing APON Data (AponWriter)

Using the `AponWriter` class, you can convert `Parameters` Java objects into APON-formatted strings. `AponWriter` automatically determines whether quotes are needed based on the content of the value and performs appropriate escaping.

In particular, you can finely control the output format through `AponRenderStyle`.

1.  **PRETTY (Default)**: Applies indentation and line breaks for human readability. The `text` type is output as a multi-line block (`|`).
2.  **SINGLE_LINE**: Outputs everything on one line while maintaining readability. Items are separated by `, `, and the `text` type is automatically converted into an escaped string (`"line1\nline2"`).
3.  **COMPACT**: Compressed output on one line with minimal spaces to maximize transmission efficiency.

`AponWriter` and `Parameters` also provide fine-grained formatting controls:
- **Root Braces (`setBraceless`)**: Outer braces at the root level are omitted by default (`braceless = true`), while calling `params.setBraceless(false)` emits root `{ }` braces. Different `AponRenderStyle` values can also be mixed on nested `Parameters` blocks.
- **Type Hints (`enableValueTypeHints`)**: Calling `new AponWriter().enableValueTypeHints(true)` emits explicit type hints after parameter names (e.g., `port(int): 9090`).
- **Formatting Options & `StringifyContext`**: Supports `nullWritable(false)` (to omit null properties), `indentString("    ")`, `prettyPrint(false)`, `comment("...")` (inserts `#` comments in PRETTY mode), and `apply(StringifyContext)` for consistent date/time formatting and indentation.
- **Automatic Resource Closing (`AponWriterCloseable`)**: Use `AponWriterCloseable` with `File`, `Path`, or `Writer` inside `try-with-resources`.

**Example: Setting the output style**

```java
import com.aspectran.utils.apon.AponWriter;
import com.aspectran.utils.apon.AponRenderStyle;
import com.aspectran.utils.apon.Parameters;

public class AponWriteTest {
    public static void main(String[] args) {
        try {
            Parameters serverConfig = new ServerConfig();
            serverConfig.putValue("name", "NewServer");
            serverConfig.putValue("port", 9090);
            serverConfig.putValue("features", new String[] {"WebService", "Security"});

            AponWriter writer = new AponWriter();

            // Set output to SINGLE_LINE style
            serverConfig.setRenderStyle(AponRenderStyle.SINGLE_LINE);
            String result = writer.write(serverConfig).toString();
            System.out.println(result);
            // Output: name: NewServer, port: 9090, features: [WebService, Security]

        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
```

### Generating APON Programmatically (AponLines)

If you need to dynamically generate APON strings in code, the `AponLines` class provides a convenient fluent API. It supports nested blocks (`block(name)` / `block()`), arrays (`array(name)` / `array()`), multi-line text blocks (`text(name)` / `text()`), raw lines (`raw(line)`), and `format()` to normalize the generated text using default formatting rules.

```java
import com.aspectran.utils.apon.AponLines;

public class AponLinesTest {
    public static void main(String[] args) {
        AponLines lines = new AponLines()
            .block("server")
                .line("name", "MyWebApp")
                .line("port", 8080)
                .array("features")
                    .line("HTTP2")
                    .line("SSL")
                .end()
                .text("banner")
                    .line("Welcome to")
                    .line("Aspectran")
                .end()
            .end();

        String apon = lines.toString();
        System.out.println(apon);
    }
}
```

### Key Exception Classes

APON parsing and schema binding raise specific exceptions for clear diagnostics:
* **`AponParseException`**: Base exception thrown during APON parsing.
* **`MalformedAponException`**: Thrown when APON syntax is malformed.
* **`MissingClosingBracketException`**: Thrown when a closing `}`, `]`, or `)` is missing.
* **`UnknownParameterException`**: Thrown when accessing or assigning an undeclared parameter in a fixed schema (`DefaultParameters` with `ParameterKey[]`).
* **`ValueTypeMismatchException` / `IncompatibleValueTypeException` / `InvalidParameterValueException`**: Thrown when reading or assigning a value incompatible with the declared `ValueType` or in an invalid format.

## 5. Converting to APON from Other Formats

The `com.aspectran.utils.apon` package includes powerful utilities to directly convert data from other common formats such as JSON, XML, and Java objects into `Parameters` objects.

### Conversion from JSON

Use `JsonToParameters` to parse a JSON string or `Reader` into a `Parameters` object. You can pass `true` as the second argument to enable lenient parsing (comments, trailing commas, single quotes, etc.), or pass `ArrayParameters.class` / a custom `DefaultParameters` subclass for typed conversion. Conversely, to serialize a `Parameters` object to JSON, pass it directly to `com.aspectran.utils.json.JsonWriter`.

```java
import com.aspectran.utils.apon.JsonToParameters;
import com.aspectran.utils.apon.Parameters;

String json = "{\"name\":\"John\", \"age\":30, \"cars\":[\"Ford\", \"BMW\"]}";
Parameters params = JsonToParameters.from(json);

System.out.println(params.getString("name")); // John
System.out.println(params.getInt("age")); // 30
```

### Conversion from XML

Use `XmlToParameters` to convert XML from `String`, `Reader`, `InputStream`, `File`, or `InputSource` into a `Parameters` object (with an optional `EntityResolver`). Root and nested elements become hierarchical parameters, repeated sibling elements are collected as arrays/lists, and when an element has both attributes and text content (e.g., `<item id="56">bbb</item>`), both the attributes and the element-named key are stored under the nested parameter.

```java
import com.aspectran.utils.apon.XmlToParameters;
import com.aspectran.utils.apon.Parameters;

String xml = "<user><name>John</name><age>30</age></user>";
Parameters params = XmlToParameters.from(xml);

System.out.println(params.getParameters("user").getString("name")); // John
```

### Conversion from Java Objects and Maps

`ObjectToParameters` converts `Map`s, JavaBeans (POJOs), collections, arrays, and date/time types (`LocalDate`, `LocalDateTime`, `LocalTime`, `Instant`, `Date`) into `Parameters` objects. Applying a `StringifyContext` lets you control date/time formats and `nullWritable`, and circular references are detected automatically.

- **Converting a `Map` (`ObjectToParameters.from(map)`)**: Each entry in the `Map` is populated directly as a root parameter of the returned `Parameters`.
- **Converting a JavaBean (`ObjectToParameters.from(name, bean)`)**: Passing a plain JavaBean to `from(bean)` without a parameter name returns an empty container; supply a parameter name such as `ObjectToParameters.from("user", user)` so properties are read via reflection and attached as nested parameters under that name.

```java
import com.aspectran.utils.apon.ObjectToParameters;
import com.aspectran.utils.apon.Parameters;
import java.util.Map;

public class User {
    public String getName() { return "John"; }
    public int getAge() { return 30; }
}

// 1. Convert a JavaBean into nested parameters under "user"
User user = new User();
Parameters beanParams = ObjectToParameters.from("user", user);
System.out.println(beanParams.getParameters("user").getString("name")); // John
System.out.println(beanParams.getParameters("user").getInt("age")); // 30

// 2. Convert a Map's entries directly into root parameters
Map<String, Object> map = Map.of("name", "Jane", "age", 28);
Parameters mapParams = ObjectToParameters.from(map);
System.out.println(mapParams.getString("name")); // Jane
```

## 6. Using APON in JavaScript (apon.js)

In web and Node.js environments, you can use the official `apon.js` library to parse APON-formatted strings or convert objects into APON strings.

### Installation (npm)

You can install `apon.js` via npm.

```bash
npm install apon
```

### Related Links

*   **GitHub Repository**: [https://github.com/aspectran/apon.js](https://github.com/aspectran/apon.js)
*   **Live Demo**: [https://aspectran.github.io/apon.js/](https://aspectran.github.io/apon.js/)

For detailed API usage, please refer to the `README.md` file in the GitHub repository.

## 7. Library Information

APON-related classes are included in the common utility package of the Aspectran framework.

*   **Package Path**: `com.aspectran.utils.apon`
*   **Source Code**: [View on GitHub](https://github.com/aspectran/aspectran/tree/master/utils/src/main/java/com/aspectran/utils/apon)

{% include label-link-box.liquid label="Source" href="https://github.com/aspectran/aspectran/tree/master/utils/src/main/java/com/aspectran/utils/apon" %}
