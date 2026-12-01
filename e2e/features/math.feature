Feature: the language's sin, cos, exp and ^

  # CLAUDE.md §10, Numbers: `sin`, `cos`, `exp` and `pow` are defined by `src/math.ts`, musl's
  # `f32` algorithms as one list of exact operations (wasm-backend, phase 7). The expected
  # values come from an oracle outside the compiler: `Math.sin`, `Math.cos`, `Math.exp` and
  # `Math.pow` in f64 on the f32 input, rounded once to f32. `is about` because each arm is a
  # transcendental (METHODOLOGY §1); each written value leaves at least one f32 step on each
  # side of the oracle inside its tolerance. A result the f32 range settles alone — an
  # overflow to Infinity, an underflow to 0 — uses `is`. So does `exp(-103)`: the true value
  # is 1.32 units of the smallest subnormal, and the oracle's correctly rounded value, 2^-149,
  # is the one `is` can state. A result one unit away would be a wrong rounding.

  # The large path of the reduction: |x| from 2^28·π/2 up. 421657440 is its first input
  # (bits 0x4dc90fdb); 7925487620 (0x4fec32ac) recomputes with one more term of 2/π;
  # 317114615000000 (0x57903500) is one of the 28 inputs that recompute with two
  # (test/proofs/rem-pio2-recompute.mjs). The last two leave a remainder near 0, so an
  # inexact reduction moves their small results by orders of magnitude.
  @MATH-01
  Scenario Outline: sin and cos of a huge argument are reduced exactly
    Given the program:
      """
      dynamic { a }
      out field s = sin(a)
      out field c = cos(a)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | a | <a> |
    Then in frame "f", s is about <sin>
    And in frame "f", c is about <cos>

    Examples:
      | a               | sin          | cos       |
      | 1e30            | -0.79116     | -0.61160  |
      | 3.40282347e+38  | -0.52188     | 0.85302   |
      | 421657440       | -0.73974     | 0.67289   |
      | 7925487620      | -0.0000077510 | -1.00000 |
      | 317114615000000 | 1.00000      | 8.8262e-8 |

  @MATH-02
  Scenario Outline: exp at the edges of the f32 range
    Given the program:
      """
      dynamic { a }
      out field y = exp(a)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | a | <a> |
    Then in frame "f", y is <check>

    Examples:
      | a    | check                        |
      | 88   | about 1.65164e+38            |
      | 89   | Infinity                     |
      | -87  | about 1.64581e-38            |
      | -103 | 1.401298464324817e-45        |
      | -110 | 0                            |

  @MATH-03
  Scenario Outline: ^ off its exact cells, and at the edges of the f32 range
    Given the program:
      """
      dynamic { a, b }
      out field y = a ^ b
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | a | <a> |
      | b | <b> |
    Then in frame "f", y is <check>

    Examples:
      | a   | b    | check             |
      | 2   | 0.5  | about 1.41421     |
      | 10  | 38.5 | about 3.16228e+38 |
      | 10  | 39   | Infinity          |
      | 0.5 | 160  | 0                 |
