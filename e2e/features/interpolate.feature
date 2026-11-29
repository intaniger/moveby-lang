Feature: Interpolate — one range of an input maps onto a range of values

  # Expected values come from the lowering the language defines, `u = (x - a) / (b - a)` and
  # `c + (d - c) * u`, worked in `f32` outside the compiler. `is about` stands only where a
  # transcendental is.

  @INT-01
  Scenario Outline: the value holds outside the input range and moves along the line inside it
    Given the program:
      """
      state { position }
      out field y = interpolate position: 20..30 -> 100..200
      out field third = interpolate position: 0..3 -> 0..1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", y is <y>
    And in frame "f", third is <third>

    Examples:
      | position | y   | third      |
      | -5       | 100 | 0          |
      | 1        | 100 | 0.33333334 |
      | 2        | 100 | 0.6666667  |
      | 20       | 100 | 1          |
      | 25       | 150 | 1          |
      | 30       | 200 | 1          |
      | 99       | 200 | 1          |

  @INT-02
  Scenario Outline: a reversed range runs the other way
    Given the program:
      """
      state { position }
      out field backward = interpolate position: 30..20 -> 100..200
      out field down = interpolate position: 20..30 -> 200..100
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", backward is <backward>
    And in frame "f", down is <down>

    Examples:
      | position | backward | down |
      | 10       | 200      | 200  |
      | 22.5     | 175      | 175  |
      | 27.5     | 125      | 125  |
      | 40       | 100      | 100  |

  @INT-03
  Scenario Outline: an empty input range is a step
    Given the program:
      """
      state { position }
      out field y = interpolate position: 20..20 -> 100..200
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", y is <y>

    Examples:
      | position | y   |
      | 19       | 100 |
      | 20       | 200 |
      | 21       | 200 |

  @INT-04
  Scenario Outline: the infinities hold at an end, and NaN gives the output end
    Given the program:
      """
      state { position }
      out field y = interpolate position: 20..30 -> 100..200
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", y is <y>

    Examples:
      | position  | y   |
      | -Infinity | 100 |
      | Infinity  | 200 |
      | NaN       | 200 |

  @INT-05
  Scenario: the right edge reaches as far as it can, and parentheses end it
    Given the program:
      """
      state { position }
      out field greedy = interpolate position: 0..1 -> 0..1 + 5
      out field grouped = (interpolate position: 0..1 -> 0..1) + 5
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 0.5 |
    Then in frame "f", greedy is 3
    And in frame "f", grouped is 5.5

  @INT-06
  Scenario: the input and the bounds read a sibling, another object and a let
    Given the program:
      """
      state { position }
      let far = 30
      object tree_1 = tree(1) { z = 20 }
      object sign = text("S") {
          near = 10,
          sibling = interpolate position - near: near .. far -> 0..1,
          dotted = interpolate position:tree_1.z..tree_1.z + 20->0..8
      }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 30 |
    Then in frame "f", sign.sibling is 0.5
    And in frame "f", sign.dotted is 4

  @INT-07
  Scenario: an interpolate inside another keeps the outer values
    Given the program:
      """
      state { position }
      out field inInput = interpolate (interpolate position: 0..10 -> 0..100): 0..100 -> 1000..2000
      out field inBound = interpolate position: 0 .. (interpolate position: 0..1 -> 0..10) -> 100..200
      out field inValue = interpolate position: 0..10 -> (interpolate position: 0..10 -> 0..8) .. 100
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 5 |
    Then in frame "f", inInput is 1500
    And in frame "f", inBound is 150
    And in frame "f", inValue is 52

  @INT-08
  Scenario Outline: interpolate in a WHEN condition and value
    Given the program:
      """
      state { position }
      out field y = 7
      WHEN interpolate position: 0..10 -> 0..1 { y = interpolate position: 0..10 -> 0..4 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", y is <y>

    Examples:
      | position | y |
      | 0        | 7 |
      | 5        | 2 |
      | 10       | 4 |

  @INT-09
  Scenario Outline: interpolate is a reserved word
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "interpolate"

    Examples:
      | program                                        |
      | let interpolate = 1 out field y = 2            |
      | state { interpolate } out field y = 2          |
