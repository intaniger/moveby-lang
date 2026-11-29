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

    # One `f32` step each side of the two ends of `y`.
    Examples:
      | position  | y         | third |
      | 19.999998 | 100       | 1     |
      | 20.000002 | 100.000015 | 1    |
      | 29.999998 | 199.99998 | 1     |
      | 30.000002 | 200       | 1     |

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

  # Each inner form has its own input and bounds, so a value it left in an outer slot would show.
  @INT-07
  Scenario: an interpolate inside another keeps the outer values
    Given the program:
      """
      state { position }
      out field inInput = interpolate (interpolate position: 0..10 -> 0..100): 0..100 -> 1000..2000
      out field inBound = interpolate position: 1 .. (interpolate 100: 0..1 -> 0..9) -> 100..200
      out field inValue = interpolate position: 1..9 -> (interpolate 100: 0..1 -> 0..8) .. 100
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 5 |
    Then in frame "f", inInput is 1500
    And in frame "f", inBound is 150
    And in frame "f", inValue is 54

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
      let interpolated = 1 out field y = 2
      """
    When the program is compiled
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "interpolate"

    Examples:
      | program                               |
      | let interpolate = 1 out field y = 2   |
      | state { interpolate } out field y = 2 |
      | out field interpolate = 2             |
      | let f interpolate = 1 out field y = 2 |

  # Spring values: `100 - 100·y(S·u)`, `y(v) = e^-4v (cos Ωv + (4/Ω) sin Ωv)`, with Ω from the
  # preset's stiffness and damping and S its stretch, worked in `f64` outside the compiler.
  @INT-10
  Scenario Outline: each spring preset inside the range
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..100 [<curve>]
      """
    When the program is compiled
    And the program is initialised
    And frame "a" is drawn with state:
      | position | 0.25 |
    And frame "b" is drawn with state:
      | position | 0.5 |
    And frame "c" is drawn with state:
      | position | 0.75 |
    Then in frame "a", y is about <quarter>
    And in frame "b", y is about <half>
    And in frame "c", y is about <threeQuarters>

    Examples:
      | curve    | quarter | half   | threeQuarters |
      | gentle   | 106.09  | 99.91  | 99.95         |
      | wobbly   | 109.90  | 100.44 | 99.83         |
      | stiff    | 102.06  | 100.55 | 99.90         |
      | noWobble | 78.76   | 98.02  | 99.85         |

  @INT-11
  Scenario Outline: every curve holds exactly at and outside the ends
    Given the program:
      """
      state { position }
      out field y = interpolate position: 20..30 -> -13..-14.5 [<curve>]
      """
    When the program is compiled
    And the program is initialised
    And frame "before" is drawn with state:
      | position | -1000 |
    And frame "start" is drawn with state:
      | position | 20 |
    And frame "end" is drawn with state:
      | position | 30 |
    And frame "after" is drawn with state:
      | position | 1000 |
    Then in frame "before", y is -13
    And in frame "start", y is -13
    And in frame "end", y is -14.5
    And in frame "after", y is -14.5

    Examples:
      | curve    |
      | linear   |
      | gentle   |
      | wobbly   |
      | stiff    |
      | noWobble |

  # The peak of an under-damped step is at Ω·S·u = π, with Ω = 8 and S = 2.154 for `wobbly`,
  # and it passes the target by e^(-4π/8) = 0.20788.
  @INT-12
  Scenario: wobbly passes the output end on its way
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..100 [wobbly]
      """
    When the program is compiled
    And the program is initialised
    And frame "peak" is drawn with state:
      | position | 0.1823116 |
    Then in frame "peak", y is about 120.79

  @INT-13
  Scenario: [linear] gives the values of no curve
    Given the program:
      """
      state { position }
      out field named = interpolate position: 0..3 -> 0..1 [linear]
      out field bare = interpolate position: 0..3 -> 0..1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 1 |
    Then in frame "f", named is 0.33333334
    And in frame "f", bare is 0.33333334

  @INT-14
  Scenario Outline: an unknown curve is rejected by name
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..1 [stiff]
      """
    When the program is compiled
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..1 [<curve>]
      """
    When the program is compiled
    Then compilation fails with "unknown curve `<curve>`"

    Examples:
      | curve          |
      | wobly          |
      | Gentle         |
      | sin            |
      | _gentle        |
      | constructor    |
      | toString       |
      | valueOf        |
      | hasOwnProperty |
      | __proto__      |

  @INT-15
  Scenario: a curve name is still free for a program to use
    Given the program:
      """
      let stiff = 1
      let linear = 2
      let interpolated = 4
      let to = 8
      let with = 16
      out field gentle = stiff + linear + interpolated + to + with
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", gentle is 31

  @INT-16
  Scenario: nothing follows the curve clause without parentheses
    Given the program:
      """
      state { position }
      out field y = (interpolate position: 0..1 -> 0..1 [gentle]) + 5
      """
    When the program is compiled
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..1 [gentle] + 5
      """
    When the program is compiled
    Then compilation fails with "`+`"

  # Each value follows from `u = (x - a) / (b - a)` in IEEE arithmetic. A `NaN` bound makes
  # `u` NaN. An infinite input end makes `u` zero for a finite input.
  @INT-17
  Scenario Outline: bounds and ends that are NaN, infinite or a negative zero
    Given the program:
      """
      state { position }
      out field nanStart = interpolate position: 0/0..10 -> 1..2
      out field infiniteEnd = interpolate position: 0..1/0 -> 1..2
      out field nanValue = interpolate position: 0..10 -> 1..0/0
      out field negativeZero = interpolate position: 0..1 -> -0..1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", nanStart is 2
    And in frame "f", infiniteEnd is <infiniteEnd>
    And in frame "f", nanValue is <nanValue>
    And in frame "f", negativeZero is <negativeZero>

    Examples:
      | position | infiniteEnd | nanValue | negativeZero |
      | -1       | 1           | 1        | -0           |
      | -0       | 1           | 1        | -0           |
      | 5        | 1           | NaN      | 1            |
      | Infinity | 2           | NaN      | 1            |

  @INT-18
  Scenario Outline: two bounds that round to one f32 value are an empty range
    Given the program:
      """
      state { position }
      out field y = interpolate position: 16777216..16777217 -> 1..2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", y is <y>

    Examples:
      | position | y |
      | 16777214 | 1 |
      | 16777216 | 2 |
      | 16777218 | 2 |

  @INT-19
  Scenario Outline: a form with a part missing or out of place does not parse
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..1
      """
    When the program is compiled
    Given the program:
      """
      state { position }
      out field y = <form>
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | form                                                                    |
      | interpolate: 0..1 -> 0..1                                               |
      | interpolate position 0..1 -> 0..1                                       |
      | interpolate position: 0 -> 0..1                                         |
      | interpolate position: 0.1 -> 0..1                                       |
      | interpolate position: 0..1                                              |
      | interpolate position: 0..1 -> 0                                         |
      | interpolate position: 0..1 -> 0..1 []                                   |
      | interpolate position: 0..1 -> 0..1 [gentle                              |
      | interpolate position: 0..1 -> 0..1 ["gentle"]                           |
      | interpolate position: 0..1 -> 0..1 [if]                                 |
      | interpolate position > 0: 0..1 -> 0..1                                  |
      | interpolate position: 0..1 > 0 -> 0..1                                  |
      | 1 + interpolate position: 0..1 -> 0..1                                  |
      | interpolate position: 0..interpolate position: 0..1 -> 0..1 -> 0..1     |

  # The curve helper takes an argument, so the one-value cache of a frame must not reach it.
  @INT-20
  Scenario: one curve at two inputs in one frame, and the same frame twice
    Given the program:
      """
      state { position }
      let ramp = interpolate position: 0..1 -> 0..8
      out field low = interpolate position - 0.5: 0..1 -> 0..100 [gentle]
      out field high = interpolate position: 0..1 -> 0..100 [gentle]
      out field twice = ramp + ramp
      """
    When the program is compiled
    And the program is initialised
    And frame "first" is drawn with state:
      | position | 0.75 |
    And frame "between" is drawn with state:
      | position | 0.25 |
    And frame "again" is drawn with state:
      | position | 0.75 |
    Then in frame "first", low is about 106.09
    And in frame "first", high is about 99.95
    And in frame "first", twice is 12
    And frames "first" and "again" are equal

  @INT-21
  Scenario Outline: a read cycle through an interpolate is recursion
    Given the program:
      """
      state { position }
      let g = 1
      out field y = interpolate g: 0..g -> 0..g
      """
    When the program is compiled
    Given the program:
      """
      state { position }
      out field y = <form>
      """
    When the program is compiled
    Then compilation fails with "is recursive"

    Examples:
      | form                              |
      | interpolate y: 0..1 -> 0..1       |
      | interpolate position: y..1 -> 0..1 |
      | interpolate position: 0..y -> 0..1 |
      | interpolate position: 0..1 -> y..1 |
      | interpolate position: 0..1 -> 0..y |

  @INT-22
  Scenario Outline: which stage reports an unknown curve beside a second fault
    Given the program:
      """
      state { position }
      <program>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | program                                                  | message                |
      | out field y = interpolate y: 0..1 -> 0..1 [wobly]        | is recursive           |
      | out field y = interpolate q: 0..1 -> 0..1 [wobly]        | unknown curve `wobly`  |
      | out field y = interpolate q: 0..1 -> 0..1 [wobly]        | unknown name `q`       |
      | out field y = 1 out field y = interpolate q: 0..1 -> 0..1 [wobly] | duplicate field output |
      | out field y = interpolate q: 0..1 -> 0..1 [wobly] +      | Expecting              |

  @INT-23
  Scenario Outline: a bound that reads an overridden output sees the override
    Given the program:
      """
      state { position, far }
      out field edge = 10
      WHEN far { edge = 20 }
      out field y = interpolate position: 0..edge -> 0..100
      object o = text("O") { first = y, second = y }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 5     |
      | far      | <far> |
    Then in frame "f", y is <y>
    And in frame "f", o.first is <y>
    And in frame "f", o.second is <y>

    Examples:
      | far | y  |
      | 0   | 50 |
      | 1   | 25 |

  # `100 - 100·y(S · 0.99995)`: past each curve's settle point, and not yet forced to `d`.
  @INT-24
  Scenario Outline: just before b, at most 0.01% of the move remains
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..100 [<curve>]
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 0.99995 |
    Then in frame "f", y is about <y>

    Examples:
      | curve    | y       |
      | gentle   | 100.010 |
      | wobbly   | 100.010 |
      | stiff    | 100.010 |
      | noWobble | 99.990  |
