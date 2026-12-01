Feature: Builtins — the twelve functions of the language

  @BIF-01
  Scenario Outline: the exact builtins
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | expression              | value |
      | abs(-3)                 | 3     |
      | abs(3)                  | 3     |
      | abs(-0)                 | 0     |
      | abs(-1 / 0)             | Infinity |
      | sign(-3)                | -1    |
      | sign(3)                 | 1     |
      | sign(0)                 | 0     |
      | sign(-0)                | 0     |
      | sign(-1 / 0)            | -1    |
      | max(1, 2)               | 2     |
      | max(2, 1)               | 2     |
      | max(-1, -2)             | -1    |
      | max(-0, 0)              | 0     |
      | min(1, 2)               | 1     |
      | min(2, 1)               | 1     |
      | min(-1, -2)             | -2    |
      | min(0, -0)              | -0    |
      | step(2, 1)              | 0     |
      | step(2, 2)              | 1     |
      | step(2, 3)              | 1     |
      | mix(10, 20, 0)          | 10    |
      | mix(10, 20, 1)          | 20    |
      | mix(10, 20, 0.5)        | 15    |
      | mix(10, 20, 2)          | 30    |
      | mix(10, 20, -1)         | 0     |
      | clamp(5, 0, 10)         | 5     |
      | clamp(-5, 0, 10)        | 0     |
      | clamp(15, 0, 10)        | 10    |
      | clamp(0, 0, 10)         | 0     |
      | clamp(10, 0, 10)        | 10    |
      | select(2, 1, 100, 200)  | 100   |
      | select(2, 2, 100, 200)  | 200   |
      | select(2, 3, 100, 200)  | 200   |
      | max(0, -0)              | 0     |
      | min(-0, 0)              | -0    |
      | clamp(-0, 0, 1)         | 0     |
      | clamp(0, -0, 1)         | 0     |
      | step(2, 1.9999999)      | 0     |
      | step(2, 2.0000003)      | 1     |
      | step(0, -0)             | 1     |
      | step(-0, 0)             | 1     |
      | step(1/0, 1/0)          | 1     |
      | step(1/0, 5)            | 0     |
      | step(-1/0, -1/0)        | 1     |
      | select(1/0, 5, 100, 200) | 100  |
      | select(-1/0, -1/0, 100, 200) | 200 |
      | clamp(5, -1/0, 1/0)     | 5     |
      | clamp(1/0, 0, 10)       | 10    |
      | clamp(-1/0, 0, 10)      | 0     |
      | max(-1/0, 1/0)          | Infinity |
      | min(-1/0, 1/0)          | -Infinity |
      | mix(1, 1, 0.1)          | 1     |
      | mix(-1, 1, 0.5)         | 0     |
      | mix(10, 20, 1/0)        | NaN   |
      | abs(1/0)                | Infinity |
      | sign(1/0)               | 1     |

  @BIF-02
  Scenario Outline: sqrt and the transcendentals
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is about <value>

    Examples:
      | expression         | value      |
      | sqrt(9)            | 3.000000   |
      | sqrt(2)            | 1.414214   |
      | sin(0)             | 0.000000   |
      | sin(1.5707964)     | 1.000000   |
      | sin(-1.5707964)    | -1.000000  |
      | cos(0)             | 1.000000   |
      | cos(3.1415927)     | -1.000000  |
      | exp(0)             | 1.000000   |
      | exp(1)             | 2.718282   |
      | exp(-1)            | 0.367879   |

  @BIF-03
  Scenario Outline: an argument outside the domain follows IEEE 754
    Given the program:
      """
      dynamic { a }
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | a | <a> |
    Then in frame "f", y is <value>

    Examples:
      | expression | a         | value    |
      | sqrt(a)    | -1        | NaN      |
      | sqrt(a)    | -0        | -0       |
      | sqrt(a)    | Infinity  | Infinity |
      | sin(a)     | Infinity  | NaN      |
      | cos(a)     | Infinity  | NaN      |
      | exp(a)     | 1000      | Infinity |
      | exp(a)     | -Infinity | 0        |
      | sin(a)     | NaN       | NaN      |
      | cos(a)     | NaN       | NaN      |
      | exp(a)     | NaN       | NaN      |
      | abs(a)     | NaN       | NaN      |
      | sign(a)    | NaN       | NaN      |
      | sin(a)     | -0        | -0       |
      | cos(a)     | -0        | 1        |
      | exp(a)     | -0        | 1        |
      | exp(a)     | Infinity  | Infinity |
      | sqrt(a)    | -Infinity | NaN      |
      | abs(a)     | -Infinity | Infinity |
      | sin(a)     | -Infinity | NaN      |

  # Owner ruling, 2026-10-25: `max`, `min` and `clamp` give NaN when an input is NaN.
  @BIF-04
  Scenario Outline: NaN goes through max, min and clamp
    Given the program:
      """
      dynamic { n }
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | n | NaN |
    Then in frame "f", y is NaN

    Examples:
      | expression     |
      | max(n, 1)      |
      | max(1, n)      |
      | min(n, 1)      |
      | min(1, n)      |
      | clamp(n, 0, 1) |
      | clamp(0, n, 1) |
      | clamp(0, 0, n) |

  # `x < edge` is false for a NaN, so `step` gives 1 and `select` takes its second value.
  @BIF-05
  Scenario Outline: a NaN comparison inside step and select is false
    Given the program:
      """
      dynamic { n }
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | n | NaN |
    Then in frame "f", y is <value>

    Examples:
      | expression          | value |
      | step(n, 1)          | 1     |
      | step(1, n)          | 1     |
      | select(n, 1, 10, 20) | 20   |
      | select(1, n, 10, 20) | 20   |
      | select(2, 1, 10, n)  | 10   |
      | select(2, 3, n, 20)  | 20   |
      | step(n, n)           | 1    |
      | mix(10, 20, n)       | NaN  |
      | mix(n, 20, 0)        | NaN  |

  # The handbook says that `clamp` holds x inside [lo, hi]. It states nothing for lo > hi.
  # Today the upper limit wins.
  @BIF-06
  Scenario Outline: clamp with its limits reversed gives the upper limit
    Given the program:
      """
      out field y = clamp(<x>, 3, 1)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 1

    Examples:
      | x |
      | 0 |
      | 2 |
      | 5 |

  @BIF-07
  Scenario: mix rounds every step to f32, also (1 - t)
    Given the program:
      """
      out field y = mix(1000.1, 3.3, 0.001)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 999.1032104492188

  @BIF-08
  Scenario Outline: one argument too few or too many is refused
    Given the program:
      """
      out field y = <call>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | call                 | message                          |
      | sin()                | `sin` takes 1 argument(s), got 0 |
      | sin(1, 2)            | `sin` takes 1 argument(s), got 2 |
      | cos()                | `cos` takes 1 argument(s), got 0 |
      | cos(1, 2)            | `cos` takes 1 argument(s), got 2 |
      | sqrt()               | `sqrt` takes 1 argument(s), got 0 |
      | sqrt(1, 2)           | `sqrt` takes 1 argument(s), got 2 |
      | abs()                | `abs` takes 1 argument(s), got 0 |
      | abs(1, 2)            | `abs` takes 1 argument(s), got 2 |
      | sign()               | `sign` takes 1 argument(s), got 0 |
      | sign(1, 2)           | `sign` takes 1 argument(s), got 2 |
      | exp()                | `exp` takes 1 argument(s), got 0 |
      | exp(1, 2)            | `exp` takes 1 argument(s), got 2 |
      | max(1)               | `max` takes 2 argument(s), got 1 |
      | max(1, 2, 3)         | `max` takes 2 argument(s), got 3 |
      | min(1)               | `min` takes 2 argument(s), got 1 |
      | min(1, 2, 3)         | `min` takes 2 argument(s), got 3 |
      | step(1)              | `step` takes 2 argument(s), got 1 |
      | step(1, 2, 3)        | `step` takes 2 argument(s), got 3 |
      | mix(1, 2)            | `mix` takes 3 argument(s), got 2 |
      | mix(1, 2, 3, 4)      | `mix` takes 3 argument(s), got 4 |
      | clamp(1, 2)          | `clamp` takes 3 argument(s), got 2 |
      | clamp(1, 2, 3, 4)    | `clamp` takes 3 argument(s), got 4 |
      | select(1, 2, 3)      | `select` takes 4 argument(s), got 3 |
      | select(1, 2, 3, 4, 5) | `select` takes 4 argument(s), got 5 |

  # Owner ruling, 2026-10-04: a function may not take the name of a builtin.
  @BIF-09
  Scenario Outline: a function may not take the name of a builtin
    Given the program:
      """
      let <name>2 a = 42
      out field y = 1
      """
    When the program is compiled
    Given the program:
      """
      let <name> a = 42
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "`<name>` is a builtin, so it cannot name a function"
    And compilation fails with "the twelve builtins keep their names"

    Examples:
      | name   |
      | sin    |
      | cos    |
      | sqrt   |
      | abs    |
      | sign   |
      | exp    |
      | max    |
      | min    |
      | step   |
      | mix    |
      | clamp  |
      | select |

  @BIF-10
  Scenario: a name of a builtin stays free for numbers
    Given the program:
      """
      dynamic { max }
      using { min }
      object o = text("o") { sin = 1, y = sin(0) + sin + max + min + (let cos = 5 in cos) }
      """
    When the program is compiled
    And the program is initialised with using:
      | min | 10 |
    And frame "f" is drawn with dynamic:
      | max | 100 |
    Then in frame "f", o.y is 116

  @BIF-10
  Scenario: a field, an object and a parameter may take the name of a builtin
    Given the program:
      """
      out field max = 1
      object sin = text("s") { v = 2 }
      let g abs = abs + abs(-4)
      out field y = max + max(1, 8) + sin.v + sin(0) + g(16)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", max is 1
    And in frame "f", sin.v is 2
    And in frame "f", y is 31

  @BIF-11
  Scenario: a builtin is not a value
    Given the program:
      """
      out field y = sin
      """
    When the program is compiled
    Then compilation fails with "unknown name `sin`"
