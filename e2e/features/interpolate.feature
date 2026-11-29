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

    # At each end, and one `f32` step to each side of it. `backward` starts at 30, `down` at 20.
    Examples:
      | position  | backward   | down       |
      | 30.000002 | 100        | 100        |
      | 30        | 100        | 100        |
      | 29.999998 | 100.000015 | 100.000015 |
      | 20.000002 | 199.99998  | 199.99998  |
      | 20        | 200        | 200        |
      | 19.999998 | 200        | 200        |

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

  # A `NaN` input fails both tests before the helper is called, so a spring gives `d` too.
  @INT-04
  Scenario Outline: every spring holds at an infinite input, and NaN gives the output end
    Given the program:
      """
      state { position }
      out field y = interpolate position: 20..30 -> 100..200 [<curve>]
      """
    When the program is compiled
    And the program is initialised
    And frame "low" is drawn with state:
      | position | -Infinity |
    And frame "high" is drawn with state:
      | position | Infinity |
    And frame "nan" is drawn with state:
      | position | NaN |
    Then in frame "low", y is 100
    And in frame "high", y is 200
    And in frame "nan", y is 200

    Examples:
      | curve    |
      | gentle   |
      | wobbly   |
      | stiff    |
      | noWobble |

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
  # The outer form stores its operands in reading order, so an inner form in any operand after
  # the input runs while some outer slots are already full.
  @INT-07
  Scenario: an interpolate inside another keeps the outer values
    Given the program:
      """
      state { position }
      out field inInput = interpolate (interpolate position: 0..10 -> 0..100): 0..100 -> 1000..2000
      out field inStart = interpolate position: (interpolate 100: 0..1 -> 0..1) .. 9 -> 100..200
      out field inBound = interpolate position: 1 .. (interpolate 100: 0..1 -> 0..9) -> 100..200
      out field inValue = interpolate position: 1..9 -> (interpolate 100: 0..1 -> 0..8) .. 100
      out field inEnd = interpolate position: 1..9 -> 100 .. (interpolate 100: 0..1 -> 0..300)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 5 |
    Then in frame "f", inInput is 1500
    And in frame "f", inStart is 150
    And in frame "f", inBound is 150
    And in frame "f", inValue is 54
    And in frame "f", inEnd is 200

  # The inner spring calls its helper while the outer one has stored four operands. The inner
  # is `wobbly` at u = 0.75, 99.826. The outer is `gentle` at u = 0.25 from 0 to that value,
  # 99.826 × 1.0609 = 105.905, from the closed form in `f64`.
  @INT-07
  Scenario: a spring inside an operand of another spring keeps the outer values
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0 .. (interpolate position + 0.5: 0..1 -> 0..100 [wobbly]) [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 0.25 |
    Then in frame "f", y is about 105.905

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

  # One row per name slot of the grammar. A read or a call of the word starts the form, so the
  # parser then asks for the input, or for the `:` after it.
  @INT-09
  Scenario Outline: interpolate is a reserved word
    Given the program:
      """
      <good>
      """
    When the program is compiled
    Given the program:
      """
      <bad>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | good                                                                | bad                                                                | message       |
      | let interpolated = 1 out field y = 2                                | let interpolate = 1 out field y = 2                                | interpolate   |
      | state { interpolated } out field y = 2                              | state { interpolate } out field y = 2                              | interpolate   |
      | out field interpolated = 2                                          | out field interpolate = 2                                          | interpolate   |
      | let f interpolated = 1 out field y = 2                              | let f interpolate = 1 out field y = 2                              | interpolate   |
      | static input { interpolated } out field y = 2                       | static input { interpolate } out field y = 2                       | interpolate   |
      | object interpolated = text("x") { v = 1 }                           | object interpolate = text("x") { v = 1 }                           | interpolate   |
      | object o = text("x") { interpolated = 1 }                           | object o = text("x") { interpolate = 1 }                           | interpolate   |
      | out field y = let interpolated = 1 in 2                             | out field y = let interpolate = 1 in 2                             | interpolate   |
      | object o = interpolated("x") { v = 1 }                              | object o = interpolate("x") { v = 1 }                              | interpolate   |
      | static input { interpolated } object o = interpolated { v = 1 }     | static input { k } object o = interpolate { v = 1 }                | interpolate   |
      | out field interpolated = 1 WHEN 1 { interpolated = 2 }              | out field y = 1 WHEN 1 { interpolate = 2 }                         | interpolate   |
      | object o = text("x") { interpolated = 1 } WHEN 1 { o.interpolated = 2 } | object o = text("x") { v = 1 } WHEN 1 { o.interpolate = 2 }    | interpolate   |
      | object o = text("x") { interpolated = 1 } out field y = o.interpolated | object o = text("x") { v = 1 } out field y = o.interpolate       | interpolate   |
      | import { interpolated } from "./x.moveby" out field y = 1          | import { interpolate } from "./x.moveby" out field y = 1          | interpolate   |
      | let interpolated = 1 out field y = interpolated                     | out field y = interpolate                                          | Expecting     |
      | let interpolated x = x out field y = interpolated(1)                | out field y = interpolate(1)                                       | Expecting token of type ':' |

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
  # and it passes the target by e^(-4π/8) = 0.20788. 0.02 to each side, the closed form gives
  # 119.073 and 119.424: lower on both sides, so the value at 0.1823116 is the peak.
  @INT-12
  Scenario: wobbly passes the output end on its way
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..100 [wobbly]
      """
    When the program is compiled
    And the program is initialised
    And frame "before" is drawn with state:
      | position | 0.1623116 |
    And frame "peak" is drawn with state:
      | position | 0.1823116 |
    And frame "after" is drawn with state:
      | position | 0.2023116 |
    Then in frame "before", y is about 119.07
    And in frame "peak", y is about 120.79
    And in frame "after", y is about 119.42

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
    And compilation fails with "A curve is one of `linear`, `gentle`, `wobbly`, `stiff`, `noWobble`"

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

    # A curve name with one character more, another case or an underscore. The helper's name
    # without its `$`.
    Examples:
      | curve         |
      | gentle_       |
      | gentler       |
      | Linear        |
      | LINEAR        |
      | NoWobble      |
      | nowobble      |
      | no_wobble     |
      | spring_gentle |

    # The other eleven builtins, and the other names that `Object.prototype` holds.
    Examples:
      | curve                |
      | cos                  |
      | sqrt                 |
      | abs                  |
      | sign                 |
      | exp                  |
      | max                  |
      | min                  |
      | step                 |
      | mix                  |
      | clamp                |
      | select               |
      | isPrototypeOf        |
      | propertyIsEnumerable |
      | toLocaleString       |
      | __defineGetter__     |
      | __lookupGetter__     |

  # Each name has its own power of two, so a name that read the wrong value would show.
  @INT-15
  Scenario: a curve name, and a name like interpolate, is still free for a program to use
    Given the program:
      """
      let stiff = 1
      let linear = 2
      let interpolated = 4
      let to = 8
      let with = 16
      let wobbly = 32
      let noWobble = 64
      let Interpolate = 128
      let INTERPOLATE = 256
      let interpolate_ = 512
      out field gentle = stiff + linear + interpolated + to + with + wobbly + noWobble
          + Interpolate + INTERPOLATE + interpolate_
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", gentle is 1023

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

  # At and outside the ends, each value is the end the handbook's rule names. Where that rule is
  # silent, the value follows from `u = (x - a) / (b - a)` in IEEE arithmetic: a `NaN` bound
  # makes `u` NaN, and an infinite input end makes `u` zero for a finite input. Where the rule
  # and the arithmetic disagree, see INT-41 and INT-43.
  @INT-17
  Scenario Outline: bounds and ends that are NaN, infinite or a negative zero
    Given the program:
      """
      state { position }
      out field nanStart = interpolate position: 0/0..10 -> 1..2
      out field infiniteEnd = interpolate position: 0..1/0 -> 1..2
      out field nanValue = interpolate position: 0..10 -> 1..0/0
      out field negativeZero = interpolate position: 0..1 -> -0..1
      out field negativeZeroEnd = interpolate position: 0..1 -> 1..-0
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", nanStart is 2
    And in frame "f", infiniteEnd is <infiniteEnd>
    And in frame "f", nanValue is <nanValue>
    And in frame "f", negativeZero is <negativeZero>
    And in frame "f", negativeZeroEnd is <negativeZeroEnd>

    Examples:
      | position | infiniteEnd | nanValue | negativeZero | negativeZeroEnd |
      | -1       | 1           | 1        | -0           | 1               |
      | -0       | 1           | 1        | -0           | 1               |
      | 5        | 1           | NaN      | 1            | -0              |
      | Infinity | 2           | NaN      | 1            | -0              |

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
      | interpolate position > 0: 0..1 -> 0..1                                  |
      | interpolate position: 0..1 > 0 -> 0..1                                  |
      | 1 + interpolate position: 0..1 -> 0..1                                  |
      | interpolate position: 0..interpolate position: 0..1 -> 0..1 -> 0..1     |

    # Each of the four bounds missing, the `[` missing, a doubled `:`, a split or a third dot, a
    # split arrow, a second range, a string bound, an unparenthesised form in a slot, and an
    # unterminated comment.
    Examples:
      | form                                                                    |
      | interpolate position: ..1 -> 0..1                                       |
      | interpolate position: 0.. -> 0..1                                       |
      | interpolate position: 0..1 -> ..1                                       |
      | interpolate position: 0..1 -> 0..                                       |
      | interpolate position: 0..1 -> 0..1 gentle]                              |
      | interpolate position:: 0..1 -> 0..1                                     |
      | interpolate position: 0. .1 -> 0..1                                     |
      | interpolate position: 0...1 -> 0..1                                     |
      | interpolate position: 0..1 - > 0..1                                     |
      | interpolate position: 0..1..2 -> 0..1                                   |
      | interpolate position: "a"..1 -> 0..1                                    |
      | interpolate interpolate position: 0..1 -> 0..1: 0..1 -> 0..1            |
      | interpolate position: 0..if position then 1 else 2 -> 0..1              |
      | interpolate position: 0..let k = 1 in k -> 0..1                         |
      | interpolate position: 0..1 -> 0..1 /* [gentle]                          |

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

  # Each good twin reads the state field `q` where its bad twin reads itself.
  @INT-21
  Scenario Outline: a read cycle through an interpolate is recursion
    Given the program:
      """
      state { position, q }
      <good>
      """
    When the program is compiled
    Given the program:
      """
      state { position, q }
      <bad>
      """
    When the program is compiled
    Then compilation fails with "is recursive"

    Examples:
      | good                                                   | bad                                                    |
      | out field y = interpolate q: 0..1 -> 0..1              | out field y = interpolate y: 0..1 -> 0..1              |
      | out field y = interpolate position: q..1 -> 0..1       | out field y = interpolate position: y..1 -> 0..1       |
      | out field y = interpolate position: 0..q -> 0..1       | out field y = interpolate position: 0..y -> 0..1       |
      | out field y = interpolate position: 0..1 -> q..1       | out field y = interpolate position: 0..1 -> y..1       |
      | out field y = interpolate position: 0..1 -> 0..q       | out field y = interpolate position: 0..1 -> 0..y       |

    # Through a sibling, a dotted read, two properties, two fields, a `WHEN` and a function.
    Examples:
      | good                                                                         | bad                                                                          |
      | object o = text("o") { p = interpolate q: 0..1 -> 0..1 }                     | object o = text("o") { p = interpolate p: 0..1 -> 0..1 }                     |
      | object o = text("o") { p = interpolate position: 0..q -> 0..1 }              | object o = text("o") { p = interpolate position: 0..o.p -> 0..1 }            |
      | object o = text("o") { p = interpolate position: 0..r -> 0..1, r = q }       | object o = text("o") { p = interpolate position: 0..r -> 0..1, r = p }       |
      | out field a = interpolate position: 0..b -> 0..1 out field b = q             | out field a = interpolate position: 0..b -> 0..1 out field b = interpolate a: 0..1 -> 0..1 |
      | out field y = 1 WHEN interpolate q: 0..1 -> 0..1 { y = 2 }                   | out field y = 1 WHEN interpolate y: 0..1 -> 0..1 { y = 2 }                   |
      | out field y = 1 WHEN 1 { y = interpolate position: 0..q -> 0..1 }            | out field y = 1 WHEN 1 { y = interpolate position: 0..y -> 0..1 }            |
      | let g = interpolate q: 0..1 -> 0..1 out field y = g                          | let g = interpolate g: 0..1 -> 0..1 out field y = g                          |
      | let f t = interpolate t: 0..q -> 0..1 out field y = f(1)                     | let f t = interpolate t: 0..f(t) -> 0..1 out field y = f(1)                  |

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
      | out field z = 1 out field z = 2 out field y = interpolate y: 0..1 -> 0..1 | duplicate field output `z` |
      | out field z = 1 out field z = 2 out field y = interpolate position: 0..1 -> 0..1 + | Expecting |

  # Name, arity and the first-order rule are checked in the same pass as the curve.
  @INT-22
  Scenario Outline: an unknown curve and a fault in an operand are reported together
    Given the program:
      """
      state { position }
      <program>
      """
    When the program is compiled
    Then compilation fails with "unknown curve `wobly`"
    And compilation fails with "<message>"

    Examples:
      | program                                                       | message                     |
      | out field y = interpolate sin(1, 2): 0..1 -> 0..1 [wobly]     | `sin` takes 1 argument      |
      | let g a = a out field y = interpolate g: 0..1 -> 0..1 [wobly] | moveby-lang is first-order  |

  @INT-23
  Scenario Outline: a bound that reads an overridden output sees the override
    Given the program:
      """
      state { position, far }
      out field early = y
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
    And in frame "f", early is <y>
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

  # A frame holds the declared outputs and nothing else. At and after `b` each spring gives `d`
  # exactly, so the frame equals one of a program that writes the same values as numbers. A
  # curve helper or a frame slot that reached the frame would be a key the other lacks.
  @INT-25
  Scenario: a curve helper and the frame slots stay out of the frame
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..100 [gentle]
      object o = text("o") { p = interpolate position: 0..1 -> 0..50 [wobbly], q = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "spring" is drawn with state:
      | position | 2 |
    Given the program:
      """
      state { position }
      out field y = 100
      object o = text("o") { p = 50, q = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "plain" is drawn with state:
      | position | 2 |
    Then frames "spring" and "plain" are equal

  @INT-27
  Scenario Outline: a curve clause holds one name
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
    Then compilation fails with "<message>"

    Examples:
      | curve          | message              |
      | 1              | Expecting            |
      | 1gentle        | Expecting            |
      | o.gentle       | Expecting            |
      | gentle, wobbly | Expecting            |
      | gentle][wobbly | Expecting            |
      | gentle()       | Expecting            |
      | gentle + 1     | Expecting            |
      | $spring_gentle | unexpected character |
      | ジェントル     | unexpected character |

  @INT-28
  Scenario Outline: a reserved word is not a curve
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..1 [stiff]
      """
    When the program is compiled
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..1 [<word>]
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | word        |
      | state       |
      | static      |
      | input       |
      | out         |
      | field       |
      | object      |
      | WHEN        |
      | let         |
      | in          |
      | if          |
      | then        |
      | else        |
      | import      |
      | from        |
      | interpolate |

  # A curve is looked up among the curves only. A program's own `gentle` and `linear` keep their
  # values beside the clause, and a declared `wobly` does not make the clause legal.
  @INT-29
  Scenario: a curve clause and a program name with the same spelling
    Given the program:
      """
      state { position }
      let gentle = 0
      out field linear = 5
      out field y = (interpolate position: 0..1 -> 0..100 [gentle]) + gentle
      out field z = interpolate position: 0..1 -> 0..linear [linear]
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 0.25 |
    Then in frame "f", y is about 106.09
    And in frame "f", z is 1.25
    And in frame "f", linear is 5
    Given the program:
      """
      state { position }
      let wobly = 1
      out field y = interpolate position: 0..1 -> 0..1 [wobly]
      """
    When the program is compiled
    Then compilation fails with "unknown curve `wobly`"

  # The values of INT-10 at u = 0.25. Each call must reach its own curve's helper.
  @INT-30
  Scenario: every curve in one program gives its own value
    Given the program:
      """
      state { position }
      out field n = interpolate position: 0..1 -> 0..100 [noWobble]
      out field s = interpolate position: 0..1 -> 0..100 [stiff]
      out field l = interpolate position: 0..1 -> 0..100 [linear]
      out field w = interpolate position: 0..1 -> 0..100 [wobbly]
      out field g = interpolate position: 0..1 -> 0..100 [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 0.25 |
    Then in frame "f", g is about 106.09
    And in frame "f", w is about 109.90
    And in frame "f", s is about 102.06
    And in frame "f", n is about 78.76
    And in frame "f", l is 25

  # The parameters take the first slots of the function's frame, in their own order. The
  # operands are read in another order, so a form whose slots began at 0 would overwrite a
  # parameter before it reads it.
  @INT-31
  Scenario Outline: an interpolate in a function reads its parameters
    Given the program:
      """
      state { position }
      let move c d a b x = interpolate x: a..b -> c..d
      out field y = move(100, 200, 20, 30, position)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", y is <y>

    Examples:
      | position | y   |
      | 10       | 100 |
      | 25       | 150 |
      | 40       | 200 |

  # Every grammar slot that takes an expression, beyond the field, property and WHEN of INT-08:
  # a call argument, the three parts of `if`, the value and body of `let … in`, a function body.
  @INT-32
  Scenario Outline: interpolate in every expression slot
    Given the program:
      """
      state { position }
      let half t = interpolate t: 0..10 -> 0..5
      out field inCall = max(interpolate position: 0..10 -> 0..3, 0)
      out field inIf = if interpolate position: 0..10 -> 0..1 then interpolate position: 0..10 -> 0..2 else interpolate position: 0..10 -> 10..4
      out field inLet = let k = interpolate position: 0..10 -> 0..6 in interpolate k: 0..6 -> 0..8
      out field inBody = half(position)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", inCall is <inCall>
    And in frame "f", inIf is <inIf>
    And in frame "f", inLet is <inLet>
    And in frame "f", inBody is <inBody>

    Examples:
      | position | inCall | inIf | inLet | inBody |
      | 0        | 0      | 10   | 0     | 0      |
      | 5        | 1.5    | 1    | 4     | 2.5    |
      | 10       | 3      | 2    | 8     | 5      |

  # The operands resolve like any expression in their place (handbook §07). In the block, the
  # sibling `top` (200) wins over the field `top` (300): `lift` is 10 + 190 · 0.5. In the WHEN,
  # a bare name is the top-level one: `level` is 300 · 0.5, where the sibling would give 100.
  @INT-33
  Scenario Outline: the operands read a local, a sibling, state, a static input, a let and a field
    Given the program:
      """
      state { position }
      static input { far }
      let start = 10
      out field top = 300
      object sign = text("S") {
          near = 0,
          top = 200,
          lift = let x = position in interpolate x: near .. far -> start .. top,
          dotted = interpolate abs(position): sign.near .. far -> 0 .. sign.top,
          level = 0
      }
      WHEN position >= 50 { sign.level = interpolate position: 0 .. far -> 0 .. top }
      """
    When the program is compiled
    And the program is initialised with static input:
      | far | 100 |
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", sign.lift is <lift>
    And in frame "f", sign.dotted is <dotted>
    And in frame "f", sign.level is <level>

    Examples:
      | position | lift | dotted | level |
      | 40       | 86   | 80     | 0     |
      | 50       | 105  | 100    | 150   |

  # `late` reads `early` before its declaration. `joined` reads `left` and `right`, which both
  # read `early`: a diamond, not a cycle.
  @INT-34
  Scenario: a chain and a diamond of reads through interpolate
    Given the program:
      """
      state { position }
      out field late = interpolate early: 0..10 -> 0..100
      out field early = interpolate position: 0..20 -> 0..10
      out field left = interpolate early: 0..10 -> 0..1
      out field right = interpolate early: 0..10 -> 1..0
      out field joined = interpolate left: 0..1 -> right .. right + 4
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 10 |
    Then in frame "f", early is 5
    And in frame "f", late is 50
    And in frame "f", left is 0.5
    And in frame "f", right is 0.5
    And in frame "f", joined is 2.5

  # Each step rounds to `f32`, in the order of the lowering (CLAUDE.md §10, commitment 7). In
  # `f32`, 0.7 - 0.1 is 0.59999996. At 1, `line` is 0.1 + 0.59999996 · 0.33333334 = 0.29999998,
  # where `mix(0.1, 0.7, u)` and one rounding of the real value both give 0.30000001. At 0.3,
  # `progress` is 0.20000002 / 0.59999996 = 0.33333337, where one rounding of 1/3 is 0.33333334.
  @INT-35
  Scenario Outline: the line rounds at each step, in the order of the lowering
    Given the program:
      """
      state { position }
      out field line = interpolate position: 0..3 -> 0.1..0.7
      out field progress = interpolate position: 0.1..0.7 -> 0..1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
    Then in frame "f", <output> is <value>

    Examples:
      | position | output   | value      |
      | 1        | line     | 0.29999998 |
      | 2        | line     | 0.49999997 |
      | 0.3      | progress | 0.33333337 |

  # In `f32`, `high - low` is infinity, so `u` is 0 inside the range and the value holds `c`
  # until `b`. `d - c` is infinity too, so the line gives infinity. IEEE 754 values, no error
  # (§10, commitment 8).
  @INT-36
  Scenario Outline: a range or a move longer than the f32 range
    Given the program:
      """
      state { position, low, high }
      out field wide = interpolate position: low..high -> 0..1
      out field tall = interpolate position: 0..1 -> low..high
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
      | low      | -3e38      |
      | high     | 3e38       |
    Then in frame "f", wide is <wide>
    And in frame "f", tall is <tall>

    Examples:
      | position | wide | tall     |
      | -3e38    | 0    | -3e38    |
      | 0        | 0    | -3e38    |
      | 0.5      | 0    | Infinity |
      | 3e38     | 1    | 3e38     |

  # Each level maps 0..9 onto itself, so the value is the input at any depth. A cold process
  # runs out of parser stack between 50 and 60 levels, and the compiler then parses again on a
  # thread sized for it. Measured cold: 35 ms at 50 levels, then 281 ms at 60 and 314 ms at 320.
  @INT-37
  Scenario: interpolate twenty deep in its input
    Given the program:
      """
      state { position }
      out field y =
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          position
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 5 |
    Then in frame "f", y is 5

  @INT-37
  Scenario: interpolate two hundred deep in its input, and the next program
    Given the program:
      """
      state { position }
      out field y =
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate (interpolate
          position
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
          : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9) : 0..9 -> 0..9)
      """
    When the program is compiled
    And the program is initialised
    And frame "deep" is drawn with state:
      | position | 5 |
    Then in frame "deep", y is 5
    Given the program:
      """
      state { s }
      out field y = s + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "next" is drawn with state:
      | s | 5 |
    Then in frame "next", y is 6

  # Ten forms take 60 frame slots, inside the 64 the runtime has. INT-26 is the case past it.
  @INT-38
  Scenario: ten interpolates side by side in one output
    Given the program:
      """
      state { position }
      out field y =
          (interpolate position: 0..10 -> 0..1) + (interpolate position: 0..10 -> 0..2)
          + (interpolate position: 0..10 -> 0..3) + (interpolate position: 0..10 -> 0..4)
          + (interpolate position: 0..10 -> 0..5) + (interpolate position: 0..10 -> 0..6)
          + (interpolate position: 0..10 -> 0..7) + (interpolate position: 0..10 -> 0..8)
          + (interpolate position: 0..10 -> 0..9) + (interpolate position: 0..10 -> 0..10)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 5 |
    Then in frame "f", y is 27.5

  @INT-39
  Scenario Outline: a compile after a refused interpolate program is not affected by it
    Given the program:
      """
      state { position }
      out field y = <refused>
      """
    When the program is compiled
    Then compilation fails with "<message>"
    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..1 -> 0..100 [stiff]
      """
    When the program is compiled
    And the program is initialised
    And frame "inside" is drawn with state:
      | position | 0.25 |
    And frame "after" is drawn with state:
      | position | 2 |
    Then in frame "inside", y is about 102.06
    And in frame "after", y is 100

    Examples:
      | refused                                            | message                    |
      | interpolate position: 0..1 -> 0..1 [wobly]         | unknown curve `wobly`      |
      | interpolate position: 0..1 -> 0..1 [constructor]   | unknown curve `constructor` |
      | interpolate position: 0..1 -> 0..1 [gentle] + 5    | Expecting                  |
      | interpolate position: 0..1 -> 0..1 [$spring_stiff] | unexpected character       |

  # `-0 == 0` (OP-04), so every range here is empty, and the handbook's step holds: `c` before
  # `a`, `d` from `a` onward. `mirrored` runs from `k` to `-k`. At k = 5 it is a reversed range.
  @INT-40
  Scenario Outline: an empty range at zero is a step, with either sign on each end
    Given the program:
      """
      state { position, k }
      out field zeros = interpolate position: 0..0 -> 1..2
      out field negativeStart = interpolate position: -0..0 -> 1..2
      out field negativeBoth = interpolate position: -0..-0 -> 1..2
      out field mirrored = interpolate position: k..-k -> 1..2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
      | k        | <k>        |
    Then in frame "f", zeros is <step>
    And in frame "f", negativeStart is <step>
    And in frame "f", negativeBoth is <step>
    And in frame "f", mirrored is <mirrored>

    Examples:
      | position | k | step | mirrored |
      | -1       | 5 | 1    | 1.6      |
      | -0       | 0 | 2    | 2        |
      | 0        | 0 | 2    | 2        |
      | 1        | 5 | 2    | 1.4      |

  # Defect D13. From +0 to -0, `b - a` is -0, so `u` has the wrong sign: the step runs backward.
  # A range `k..-k` meets it whenever the host sends k = 0.
  @INT-41 @bug @D13
  Scenario: an empty range from +0 to -0 gives c before a
    Fails with: mirrored is 2, expected 1

    Given the program:
      """
      state { position, k }
      out field mirrored = interpolate position: k..-k -> 1..2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | -1 |
      | k        | 0  |
    Then in frame "f", mirrored is 1

  @INT-41 @bug @D13
  Scenario: an empty range from +0 to -0 gives d after a
    Fails with: mirrored is 1, expected 2

    Given the program:
      """
      state { position, k }
      out field mirrored = interpolate position: k..-k -> 1..2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 1 |
      | k        | 0 |
    Then in frame "f", mirrored is 2

  @INT-41 @bug @D13
  Scenario: a spring over an empty range from +0 to -0 gives c before a
    Fails with: y is 2, expected 1

    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..-0 -> 1..2 [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | -1 |
    Then in frame "f", y is 1

  @INT-41 @bug @D13
  Scenario: a spring over an empty range from +0 to -0 gives d after a
    Fails with: y is 1, expected 2

    Given the program:
      """
      state { position }
      out field y = interpolate position: 0..-0 -> 1..2 [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 1 |
    Then in frame "f", y is 2

  # At and outside an end, the end rule gives the value. Inside an infinite range the rule is
  # silent, and the lowering gives it: `u` is 0 inside `0..Infinity` and NaN inside a range that
  # starts at -Infinity.
  @INT-42
  Scenario Outline: infinite bounds hold at and outside the ends
    Given the program:
      """
      state { position, start, end }
      out field y = interpolate position: start..end -> 1..2
      out field g = interpolate position: start..end -> 1..2 [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | <position> |
      | start    | <start>    |
      | end      | <end>      |
    Then in frame "f", y is <y>
    And in frame "f", g is <y>

    Examples:
      | position  | start     | end       | y |
      | 5         | -Infinity | -Infinity | 2 |
      | -Infinity | -Infinity | -Infinity | 2 |
      | Infinity  | Infinity  | Infinity  | 2 |
      | -5        | 0         | Infinity  | 1 |
      | Infinity  | 0         | Infinity  | 2 |
      | 0         | -Infinity | 0         | 2 |
      | 5         | -Infinity | 0         | 2 |
      | 0         | Infinity  | 0         | 2 |
      | -5        | Infinity  | 0         | 2 |

    # Inside the range.
    Examples:
      | position | start     | end      | y |
      | 5        | 0         | Infinity | 1 |
      | -5       | -Infinity | 0        | 2 |
      | 0        | -Infinity | Infinity | 2 |

  # Defect D14. When the input and `a` are one infinity, `x - a` is NaN. When both ends are
  # +Infinity, `b - a` is NaN. Either way `u` is NaN, and NaN gives `d`.
  @INT-43 @bug @D14
  Scenario: an input at an infinite start gives c
    Fails with: y is 2, expected 1

    Given the program:
      """
      state { position, start, end }
      out field y = interpolate position: start..end -> 1..2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | -Infinity |
      | start    | -Infinity |
      | end      | 0         |
    Then in frame "f", y is 1

  @INT-43 @bug @D14
  Scenario: an input at the infinite start of a reversed range gives c
    Fails with: y is 2, expected 1

    Given the program:
      """
      state { position, start, end }
      out field y = interpolate position: start..end -> 1..2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | Infinity |
      | start    | Infinity |
      | end      | 0        |
    Then in frame "f", y is 1

  @INT-43 @bug @D14
  Scenario: an empty range at +Infinity gives c before it
    Fails with: y is 2, expected 1

    Given the program:
      """
      state { position, start, end }
      out field y = interpolate position: start..end -> 1..2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 5        |
      | start    | Infinity |
      | end      | Infinity |
    Then in frame "f", y is 1

  @INT-43 @bug @D14
  Scenario: a spring with the input at an infinite start gives c
    Fails with: y is 2, expected 1

    Given the program:
      """
      state { position, start, end }
      out field y = interpolate position: start..end -> 1..2 [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | -Infinity |
      | start    | -Infinity |
      | end      | 0         |
    Then in frame "f", y is 1

  # The form's tokens are separate tokens: white space, line breaks and comments may stand
  # between any two of them. A line comment that hides the curve clause leaves the line.
  @INT-44
  Scenario: comments and line breaks between the parts of the form
    Given the program:
      """
      state { position }
      out field spaced =
          interpolate /* x */ position /* : */ :
              0 /* .. */ .. /* b */ 1
              -> /* c */ 0 .. 100 /* curve */ [ /* name */ gentle /* end */ ]
      out field commented = interpolate position: 0..1 -> 0..100 // [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | position | 0.25 |
    Then in frame "f", spaced is about 106.09
    And in frame "f", commented is 25
