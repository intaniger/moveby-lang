Feature: Operators — precedence, associativity, comparison and implicit multiplication

  @OP-01
  Scenario Outline: each arithmetic operator
    Given the program:
      """
      state { a, b }
      out field y = a <operator> b
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | a | <a> |
      | b | <b> |
    Then in frame "f", y is <value>

    Examples:
      | a  | operator | b  | value |
      | 6  | +        | 3  | 9     |
      | 6  | -        | 3  | 3     |
      | 3  | -        | 6  | -3    |
      | 6  | *        | 3  | 18    |
      | 6  | /        | 3  | 2     |
      | 3  | /        | 6  | 0.5   |
      | 2  | ^        | 3  | 8     |
      | -2 | ^        | 2  | 4     |
      | -2 | ^        | 3  | -8    |
      | 4  | ^        | 0.5 | 2    |
      | 0  | ^        | 0  | 1     |
      | 2  | ^        | -1 | 0.5   |
      | 0  | ^        | -1 | Infinity |
      | -8 | ^        | 0.3333333 | NaN |

  @OP-02
  Scenario Outline: precedence and associativity
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | expression    | value |
      | 2 + 3 * 4     | 14    |
      | (2 + 3) * 4   | 20    |
      | 10 - 4 - 3    | 3     |
      | 10 - (4 - 3)  | 9     |
      | 100 / 10 / 5  | 2     |
      | 2 * 3 ^ 2     | 18    |
      | 2 ^ 3 ^ 2     | 512   |
      | (2 ^ 3) ^ 2   | 64    |
      | -2 ^ 2        | 4     |
      | -(2 ^ 2)      | -4    |
      | 2 ^ -1        | 0.5   |
      | --2           | 2     |
      | 2 - -3        | 5     |
      | -2 * 3        | -6    |
      | 1 + 2 < 4     | 1     |
      | 1 < 2 + 3     | 1     |
      | 2 * 3 == 6    | 1     |
      | (1 < 2) < 3   | 1     |
      | (2 > 1) + 5   | 6     |

  @OP-03
  Scenario Outline: each comparison below, at and above its edge gives one or zero
    Given the program:
      """
      state { x }
      out field lt = x < 5
      out field gt = x > 5
      out field le = x <= 5
      out field ge = x >= 5
      out field eq = x == 5
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | x | <x> |
    Then in frame "f", lt is <lt>
    And in frame "f", gt is <gt>
    And in frame "f", le is <le>
    And in frame "f", ge is <ge>
    And in frame "f", eq is <eq>

    Examples:
      | x         | lt | gt | le | ge | eq |
      | 4.9999995 | 1  | 0  | 1  | 0  | 0  |
      | 5         | 0  | 0  | 1  | 1  | 1  |
      | 5.0000005 | 0  | 1  | 0  | 1  | 0  |
      | -Infinity | 1  | 0  | 1  | 0  | 0  |
      | Infinity  | 0  | 1  | 0  | 1  | 0  |
      | NaN       | 0  | 0  | 0  | 0  | 0  |

  @OP-04
  Scenario Outline: negative zero equals zero, and NaN does not equal itself
    Given the program:
      """
      state { a, b }
      out field y = a == b
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | a | <a> |
      | b | <b> |
    Then in frame "f", y is <value>

    Examples:
      | a        | b        | value |
      | -0       | 0        | 1     |
      | NaN      | NaN      | 0     |
      | Infinity | Infinity | 1     |
      | 16777217 | 16777216 | 1     |

  @OP-05
  Scenario Outline: comparison does not chain, and there is no other comparison operator
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | expression | message              |
      | 1 < 2 < 3  | Expecting            |
      | 1 == 1 == 1 | Expecting           |
      | 1 != 2     | unexpected character |
      | 1 && 1     | unexpected character |
      | !1         | unexpected character |
      | 5 % 2      | unexpected character |
      | 1 = 1      | Expecting            |

  @OP-06
  Scenario Outline: an incomplete or unbalanced expression does not parse
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | expression |
      | 1 +        |
      | * 2        |
      | (1         |
      | 1)         |
      | ()         |
      | max(1, 2,) |
      | max(,1)    |

  @JUX-01
  Scenario Outline: a term next to a term multiplies
    Given the program:
      """
      state { x }
      let two = 2
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | x | 3 |
    Then in frame "f", y is <value>

    Examples:
      | expression   | value |
      | 2x           | 6     |
      | 2 x          | 6     |
      | 2(3)         | 6     |
      | (2)(3)       | 6     |
      | (x)x         | 9     |
      | 2 3          | 6     |
      | 2 two        | 4     |
      | 2 x x        | 18    |
      | 15exp(0)     | 15    |
      | 2 max(x, 5)  | 10    |
      | 2 (-3)       | -6    |

  @JUX-02
  Scenario Outline: implicit multiplication binds tighter than unary minus and power
    Given the program:
      """
      state { x }
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | x | 3 |
    Then in frame "f", y is <value>

    Examples:
      | expression | value |
      | 2x^2       | 36    |
      | 2(x^2)     | 18    |
      | -x^2       | 9     |
      | -2x        | -6    |
      | 2^x 1      | 8     |
      | 2^1 x      | 8     |
      | 12 / 2x    | 2     |

  @JUX-03
  Scenario: a minus sign between two terms is a subtraction, not a product
    Given the program:
      """
      state { x }
      out field a = 2 -3
      out field b = x -1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | x | 3 |
    Then in frame "f", a is -1
    And in frame "f", b is 2

  @JUX-04
  Scenario: a name next to parentheses is a call, so a number name there is an error
    Given the program:
      """
      state { s }
      out field y = s (3)
      """
    When the program is compiled
    Then compilation fails with "`s` is a number, not a function"
