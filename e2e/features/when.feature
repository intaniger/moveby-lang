Feature: WHEN — an override applies while its condition holds

  Background:
    Given the program:
      """
      dynamic { position }
      out field camera = 2
      object hello = text("HELLO") { alpha = 0, height = 7 }
      WHEN position > 20 { hello.alpha = 1 }
      WHEN position > 30 { hello.alpha = 0.5, camera = 3 }
      """
    When the program is compiled
    And the program is initialised

  @WHEN-01
  Scenario Outline: a property follows the condition on each side of its edge
    When frame "f" is drawn with dynamic:
      | position | <position> |
    Then in frame "f", hello.alpha is <alpha>
    And in frame "f", camera is <camera>
    And in frame "f", hello.height is 7

    Examples:
      | position  | alpha | camera |
      | 19        | 0     | 2      |
      | 19.999998 | 0     | 2      |
      | 20        | 0     | 2      |
      | 20.000002 | 1     | 2      |
      | 21        | 1     | 2      |
      | 30        | 1     | 2      |
      | 30.000002 | 0.5   | 3      |
      | 31        | 0.5   | 3      |
      | -Infinity | 0     | 2      |
      | Infinity  | 0.5   | 3      |
      | NaN       | 0     | 2      |

  @WHEN-02
  Scenario: the value resets when the condition turns false again
    When frame "before" is drawn with dynamic:
      | position | 0 |
    And frame "during" is drawn with dynamic:
      | position | 40 |
    And frame "after" is drawn with dynamic:
      | position | 0 |
    Then in frame "during", hello.alpha is 0.5
    And frames "before" and "after" are equal

  @WHEN-03
  Scenario Outline: only the value 0 is false
    Given the program:
      """
      dynamic { c }
      out field y = 1
      WHEN c { y = 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | c | <condition> |
    Then in frame "f", y is <value>

    Examples:
      | condition | value |
      | 0         | 1     |
      | -0        | 1     |
      | 1         | 2     |
      | -1        | 2     |
      | 0.5       | 2     |
      | NaN       | 2     |
      | Infinity  | 2     |
      | -Infinity | 2     |
      | 1e-45     | 2     |

  @WHEN-04
  Scenario Outline: the later block wins by file order, not by condition
    Given the program:
      """
      <program>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | program                                                              | value |
      | out field y = 1 WHEN 1 { y = 2 } WHEN 1 { y = 3 }                    | 3     |
      | out field y = 1 WHEN 1 { y = 3 } WHEN 1 { y = 2 }                    | 2     |
      | out field y = 1 WHEN 1 { y = 2 } WHEN 0 { y = 3 }                    | 2     |
      | out field y = 1 WHEN 0 { y = 2 } WHEN 0 { y = 3 }                    | 1     |
      | WHEN 1 { y = 2 } out field y = 1                                     | 2     |

  # The handbook states the order between blocks. It states nothing for one block that names a
  # target twice. Today the later entry wins.
  @WHEN-05
  Scenario: one block that names a target twice applies the later entry
    Given the program:
      """
      out field y = 1
      WHEN 1 { y = 2, y = 3 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 3

  @WHEN-06
  Scenario: a bare name in a WHEN reads the top-level name, never the target's sibling
    Given the program:
      """
      let v = 0
      object o = text("o") { v = 1, w = 5 }
      WHEN 1 { o.w = v }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.w is 0
    And in frame "f", o.v is 1

  @WHEN-07
  Scenario: a WHEN reads a sibling of its target by the dotted name
    Given the program:
      """
      object o = text("o") { v = 4, w = 5 }
      WHEN o.v > 3 { o.w = o.v + 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.w is 5

  @WHEN-08
  Scenario: a reader of an overridden output sees the override
    Given the program:
      """
      dynamic { c }
      out field a = 1
      out field b = a * 10
      WHEN c { a = 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | c | 1 |
    Then in frame "f", a is 2
    And in frame "f", b is 20

  @WHEN-09
  Scenario: a binding in a WHEN condition or value stays in its own expression
    Given the program:
      """
      out field y = 1
      WHEN let c = 1 in c { y = let v = 5 in v }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 5

  @WHEN-10
  Scenario: a WHEN sets a property of an object with a using argument and leaves $kind alone
    Given the program:
      """
      using { atlas { tree } }
      object o = image(atlas.tree) { v = 1 }
      WHEN 1 { o.v = 2 }
      """
    When the program is compiled
    And the program is initialised with using:
      | atlas.tree | 9 |
    And frame "f" is drawn
    Then in frame "f", o.v is 2
    And in frame "f", o.$kind is 0
    And in frame "f", o.$args is [9]

  @WHEN-11
  Scenario Outline: a target must name an output that exists
    Given the program:
      """
      dynamic { s }
      let g = 1
      using { k }
      out field y = 1
      object o = text("o") { v = 1 }
      WHEN 1 { <target> = 2 }
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | target | message                            |
      | z      | `z` names no output                |
      | g      | `g` names no output                |
      | k      | `k` names no output                |
      | o      | `o` names no output                |
      | o.nope | `o` has no property `nope`         |
      | y.v    | `y` is not a declared object       |
      | q.v    | `q` is not a declared object       |
      | s      | `s` names no output                |
      | constructor   | `constructor` names no output        |
      | toString      | `toString` names no output           |
      | o.constructor | `o` has no property `constructor`    |
      | o.__proto__   | `o` has no property `__proto__`      |

  @WHEN-12
  Scenario Outline: a WHEN that reads its own target is a cycle
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | program                                                    | message                |
      | out field y = 1 WHEN 1 { y = y }                           | `y` is recursive       |
      | out field y = 1 WHEN y > 0 { y = 2 }                       | `y` is recursive       |
      | object o = text("o") { v = 1 } WHEN o.v > 0 { o.v = 2 }    | `o.v` is recursive     |
      | out field a = 1 out field b = a WHEN b > 0 { a = 2 }       | `a` is recursive (a → b → a) |
      | out field a = 1 out field b = a WHEN 1 { a = b }           | `a` is recursive (a → b → a) |
      | object o = text("o") { v = 1, w = v } WHEN 1 { o.v = o.w } | `o.v` is recursive (o.v → o.w → o.v) |

  @WHEN-13
  Scenario: a bare property name in a WHEN condition is unknown
    Given the program:
      """
      object o = text("o") { v = 1 }
      WHEN v > 0 { o.v = 2 }
      """
    When the program is compiled
    Then compilation fails with "unknown name `v`"

  @WHEN-14
  Scenario Outline: an empty or incomplete block does not parse
    Given the program:
      """
      out field y = 1
      object o = text("o") { v = 1 }
      WHEN 1 { y = 2, o.v = 3 }
      """
    When the program is compiled
    Given the program:
      """
      out field y = 1
      object o = text("o") { v = 1 }
      <block>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | block                 | message              |
      | WHEN 1 { }            | Expecting            |
      | WHEN { y = 2 }        | Expecting            |
      | WHEN 1 y = 2          | Expecting            |
      | WHEN 1 { y = 2, }     | Expecting            |
      | WHEN 1 { y = 2 o.v = 3 } | Expecting         |
      | WHEN 1 { y }          | Expecting            |
      | WHEN 1 { y 2 }        | Expecting            |
      | WHEN 1 { y = }        | Expecting            |
      | WHEN 1 { o. = 2 }     | Expecting            |
      | WHEN 1 { o.v.w = 2 }  | Expecting            |
      | WHEN 1 { 2 = y }      | Expecting            |
      | WHEN 1 { y = 2        | Expecting            |
      | WHEN 1 { o.$kind = 2 } | unexpected character |
      | WHEN 1 { o.$args = 2 } | unexpected character |

  @WHEN-08
  Scenario: readers before and after an overridden output both see the override
    Given the program:
      """
      dynamic { c }
      out field before = a + 1
      out field a = 1
      out field after = a * 10
      WHEN c { a = 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "on" is drawn with dynamic:
      | c | 1 |
    And frame "off" is drawn with dynamic:
      | c | 0 |
    Then in frame "on", before is 3
    And in frame "on", after is 20
    And in frame "off", before is 2
    And in frame "off", after is 10

  # Handbook §02: a WHEN condition and value resolve outside every object block. Each top-level
  # name reads as it reads anywhere else.
  @WHEN-15
  Scenario Outline: a WHEN condition and value read a using input, a field and another object
    Given the program:
      """
      using { k }
      out field a = 4
      object p = text("p") { v = 6 }
      out field y = 1
      WHEN <condition> { y = <value> }
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 3 |
    And frame "f" is drawn
    Then in frame "f", y is <result>

    Examples:
      | condition | value     | result |
      | k > 2     | k + 1     | 4      |
      | k > 3     | k + 1     | 1      |
      | a > 3     | a + 1     | 5      |
      | a > 4     | a + 1     | 1      |
      | p.v > 5   | p.v + 1   | 7      |
      | p.v > 6   | p.v + 1   | 1      |

  @WHEN-16
  Scenario: a WHEN sets a field and a property named like object built-ins
    Given the program:
      """
      out field constructor = 1
      object o = text("o") { __proto__ = 1, toString = 1 }
      WHEN 1 { constructor = 2, o.__proto__ = 3, o.toString = 4 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", constructor is 2
    And in frame "f", o.__proto__ is 3
    And in frame "f", o.toString is 4
