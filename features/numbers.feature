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
      state { a }
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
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
