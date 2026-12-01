Feature: Numbers — one number type, f32, with IEEE 754 arithmetic

  @NUM-01
  Scenario Outline: a literal is a decimal rounded to f32
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | expression | value      |
      | 0          | 0          |
      | 007        | 7          |
      | 3.14       | 3.14       |
      | 220.788    | 220.788    |
      | 1000000    | 1000000    |
      | 16777217   | 16777216   |
      | -5         | -5         |
      | -0         | -0         |

  # The handbook does not say what a literal above the f32 range gives. Today it gives an
  # infinity, and no diagnostic.
  @NUM-02
  Scenario: a literal above the f32 range is an infinity
    Given the program:
      """
      out field y = 400000000000000000000000000000000000000
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is Infinity

  @NUM-03
  Scenario Outline: each step of the arithmetic rounds to f32
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | expression              | value               |
      | 16777216 + 1            | 16777216            |
      | 16777216 + 1 + 1        | 16777216            |
      | 16777216 + (1 + 1)      | 16777218            |
      | 0.1 + 0.2               | 0.30000001192092896 |
      | 1 / 3                   | 0.3333333432674408  |
      | 100000000 + 1 - 100000000 | 0                 |

  @NUM-04
  Scenario Outline: division by zero and invalid operations follow IEEE 754, with no error
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | expression    | value     |
      | 1 / 0         | Infinity  |
      | -1 / 0        | -Infinity |
      | 1 / -0        | -Infinity |
      | 0 / 0         | NaN       |
      | 1 / 0 - 1 / 0 | NaN       |
      | (1 / 0) * 0   | NaN       |
      | 1 / (1 / 0)   | 0         |
      | sqrt(-1)      | NaN       |

  @NUM-05
  Scenario Outline: a NaN or an infinity goes through the arithmetic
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
      | expression | a         | value     |
      | a + 1      | NaN       | NaN       |
      | a * 0      | NaN       | NaN       |
      | -a         | NaN       | NaN       |
      | a + 1      | Infinity  | Infinity  |
      | a - 1      | -Infinity | -Infinity |
      | -a         | Infinity  | -Infinity |
      | a * 2      | 3e38      | Infinity  |

  @NUM-06
  Scenario Outline: there is no exponent form, no bare point and no sign in a literal
    Given the program:
      """
      out field y = 1.5
      """
    When the program is compiled
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | expression | message          |
      | 1e5        | unknown name `e5` |
      | 2E3        | unknown name `E3` |
      | .5         | Expecting        |
      | 5.         | Expecting        |
      | 1.2.3      | Expecting        |
      | +1         | Expecting        |
      | 1_000      | unknown name `_000` |

  # The handbook says that a declared `e6` gives the first-order error. That holds for an `e6`
  # with a parameter. A zero-parameter `e6` reads like a value, so `1e6` multiplies by it.
  @NUM-07
  Scenario: 1e6 with a function e6 that takes a parameter is the first-order error
    Given the program:
      """
      let e6 a = a
      out field y = 1e6
      """
    When the program is compiled
    Then compilation fails with "`e6` is a function, so it cannot be used as a value"

  @NUM-08
  Scenario: 1e6 with a zero-parameter e6 multiplies one by it
    Given the program:
      """
      let e6 = 5
      out field y = 1e6
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 5

  # No operation touches these values, so nothing may change them: the call, branch and
  # local instructions are bit-exact (CLAUDE.md §10, numbers), and the shape the author wrote is
  # the shape that runs (commitment 7). A zero-parameter `let` also passes the per-frame cache.
  @NUM-09
  Scenario Outline: -0 and NaN pass unchanged through every read
    Given the program:
      """
      dynamic { n }
      let id a = a
      let z = n
      out field f = n
      out field viaField = f
      out field viaParam = id(n)
      out field viaLet = z
      out field viaLetAgain = z()
      out field viaBinding = let b = n in b
      out field viaIf = if 1 then n else 1
      out field viaWhen = 1
      WHEN 1 { viaWhen = n }
      object o = text("o") { p = n, sib = p, dot = o.p }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | n | <n> |
    Then in frame "f", viaField is <n>
    And in frame "f", viaParam is <n>
    And in frame "f", viaLet is <n>
    And in frame "f", viaLetAgain is <n>
    And in frame "f", viaBinding is <n>
    And in frame "f", viaIf is <n>
    And in frame "f", viaWhen is <n>
    And in frame "f", o.sib is <n>
    And in frame "f", o.dot is <n>

    Examples:
      | n   |
      | -0  |
      | NaN |

  # IEEE 754-2019 §6.3: an exact zero sum is +0 under round-to-nearest, unless both operands
  # are -0; a product or quotient takes the exclusive or of the signs.
  @NUM-10
  Scenario Outline: the sign of a zero result follows IEEE 754
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | expression   | value |
      | -0 + 0       | 0     |
      | 0 + -0       | 0     |
      | -0 + -0      | -0    |
      | -0 - 0       | -0    |
      | 0 - 0        | 0     |
      | 5 - 5        | 0     |
      | 0 * -1       | -0    |
      | -0 * -0      | 0     |
      | 2(-0)        | -0    |
      | 0 / -5       | -0    |
      | -0 / 5       | -0    |
      | -(0 - 0)     | -0    |

  # The smallest f32 above zero is 2^-149. A decimal below half of it rounds to 0. The largest
  # finite f32 is (2 - 2^-23) * 2^127.
  @NUM-11
  Scenario Outline: a literal at the small and the large end of f32
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | expression                                             | value                  |
      | 0.000000000000000000000000000000000000000000001        | 1.401298464324817e-45  |
      | 0.00000000000000000000000000000000000000000000000001   | 0                      |
      | -0.00000000000000000000000000000000000000000000000001  | -0                     |
      | 340282346638528859811704183484516925440                | 3.4028234663852886e38  |
      | 340282346638528859811704183484516925440 * 2            | Infinity               |

  # The constants: the f32 values nearest π and 2π (`mod-pi-tau`, Architecture).
  # Their source is Rust std::f32::consts::PI and TAU. The full decimal pins the exact f32.
  @CONST-01
  Scenario Outline: pi and tau read as their f32 values
    Given the program:
      """
      out field y = <name>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | name | value              |
      | pi   | 3.1415927410125732 |
      | tau  | 6.2831854820251465 |

  # A product by 2 is exact, so the three spellings of one turn agree bit for bit.
  @CONST-02
  Scenario: 2 * pi, tau and 2pi give one value
    Given the program:
      """
      out field twice = 2 * pi
      out field turn = tau
      out field juxta = 2pi
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", twice is 6.2831854820251465
    And in frame "f", turn is 6.2831854820251465
    And in frame "f", juxta is 6.2831854820251465

  # The constant wins only for the exact lower-case spelling. Every name beside it —
  # one that starts like a constant, its upper-case twin, one that contains it — stays
  # an ordinary name.
  @CONST-06
  Scenario Outline: names beside the constants are ordinary names
    Given the program:
      """
      <declaration>
      out field y = <read>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | declaration       | read  | value |
      | let pin = 7       | pin   | 7     |
      | let pi_2 = 7      | pi_2  | 7     |
      | let PI = 7        | PI    | 7     |
      | let TAU = 7       | TAU   | 7     |
      | let tau_x = 7     | tau_x | 7     |
      | out field pin = 7 | pin   | 7     |

  # The constant table is own-key (the builtin rule at BIF-10), so the names a JavaScript
  # object inherits stay ordinary names in every slot: no table lookup may find them through
  # the prototype chain.
  @CONST-07
  Scenario Outline: names a JavaScript object inherits are not constants
    Given the program:
      """
      let <name> = 7
      out field y = <name>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 7

    Examples:
      | name        |
      | constructor |
      | toString    |
      | valueOf     |

  # A constant reads in every expression position the language has: a let body, a WHEN value,
  # a function body, a branch arm, an object property, a call argument (handbook §04, §07).
  @CONST-08
  Scenario Outline: pi and tau read in every expression position
    Given the program:
      """
      dynamic { s }
      let twice x = x + pi
      object o = text("o") { p = tau }
      out field viaLet = let u = pi in u + u
      out field viaArm = if s < 0 then pi else tau
      out field viaCall = twice(pi)
      WHEN s > 0 { o.p = pi }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | s | <s> |
    Then in frame "f", viaLet is 6.2831854820251465
    And in frame "f", viaArm is <arm>
    And in frame "f", viaCall is 6.2831854820251465
    And in frame "f", o.p is <p>

    Examples:
      | s  | arm               | p                  |
      | -1 | 3.1415927410125732 | 6.2831854820251465 |
      | 1  | 6.2831854820251465 | 3.1415927410125732 |
