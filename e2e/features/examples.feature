Feature: Examples — each program in `examples/` gives the values its source states

  # Each expected value comes from the formula in the source, evaluated step by step with
  # `Math.fround` outside the compiler. `is about` stands only on an arm that has a
  # transcendental, `sqrt` or `^` in it.

  @EX-01
  Scenario Outline: ramp, on its arms with plain arithmetic
    Given the example "ramp"
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | s | <s> |
    Then in frame "f", ramp is <value>

    Examples:
      | s   | value      |
      | -1  | 350.1      |
      | 344 | 350.1      |
      | 345 | 350.099976 |
      | 359 | 363.07379  |
      | 570 | 576        |
      | 700 | 744.12903  |

  @EX-02
  Scenario Outline: ramp, on its arm with a cosine
    Given the example "ramp"
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | s | <s> |
    Then in frame "f", ramp is about <value>

    Examples:
      | s   | value   |
      | 360 | 364.000 |
      | 400 | 404.175 |
      | 500 | 505.507 |
      | 569 | 574.811 |

  @EX-03
  Scenario Outline: projectile at rest before and after the arc
    Given the example "projectile"
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | t | <t> |
    Then in frame "f", height is 2

    Examples:
      | t  |
      | -1 |
      | 0  |
      | 3  |
      | 10 |

  @EX-04
  Scenario Outline: projectile on the arc
    Given the example "projectile"
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | t | <t> |
    Then in frame "f", height is about <height>

    Examples:
      | t    | height  |
      | 0.75 | 6.6435  |
      | 1.5  | 10.6745 |
      | 2.25 | 14.0930 |

  @EX-05
  Scenario Outline: scene, two objects and one read across them
    Given the example "scene"
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | t | <t> |
    Then in frame "f", sun.$kind is "text"
    And in frame "f", sun.$args is ["SUN"]
    And in frame "f", sun.x is <sun>
    And in frame "f", sun.y is 0
    And in frame "f", bird.$args is ["BIRD"]
    And in frame "f", bird.x is <bird>
    And in frame "f", bird.y is about <wave>

    Examples:
      | t    | sun  | bird | wave     |
      | 0    | 0    | 10   | 0.00000  |
      | 1    | 40   | 50   | 5.04883  |
      | -2.5 | -100 | -90  | -3.59083 |

  # `lift` is exact. `hop` has `^` in it: its clock is `(position - 10) / 40 * 1.5`, held at 0
  # and at 1.5, and the height is `2 + 8t - 4.9t^2`. `drop` is the `gentle` closed form from -13
  # to -14 over positions 10 to 40.
  @EX-06
  Scenario Outline: interpolate, a straight range, a spring and a clock for an arc
    Given the example "interpolate"
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", lift is <lift>
    And in frame "f", drop is about <drop>
    And in frame "f", hop is about <hop>

    Examples:
      | position | lift | drop      | hop     |
      | 0        | 100  | -13.00000 | 2.00000 |
      | 20       | 100  | -14.0617  | 4.31094 |
      | 25       | 125  | -13.9991  | 4.94961 |
      | 30       | 150  | -13.9971  | 5.24375 |
      | 40       | 200  | -14.00000 | 4.79844 |
      | 60       | 200  | -14.00000 | 2.97500 |
