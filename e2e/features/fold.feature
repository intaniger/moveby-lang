Feature: Constant folding — a constant is computed in f32, one instruction at a time, and never regrouped

  # Stage 5b (`src/fold.ts`) computes each constant with the arithmetic of `src/evaluate.ts`.
  # `4 + 3` is one `Push 7` before a frame is drawn. The suite cannot read an instruction, so
  # each scenario pins a value at an edge where a fold that took a shortcut would give another
  # number: a sum that must round at its first step, and a value that no literal can spell.
  #
  # The values come from the arithmetic of `CLAUDE.md` §10 (per-step `f32`, `NUM-03`) and from
  # the rules of `.claude/tasks/fold.md`. The code shapes are pinned in vitest (`fold: constants`).

  # f32 rounds 2^24 + 1 to 2^24 at the first Add. A fold that added from the right would
  # give 16777218.
  @FOLD-02
  Scenario: the fold keeps the order of the instructions
    Given the program:
      """
      out field value = 16777216 + 1 + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 16777216

  @FOLD-01
  Scenario: a constant expression gives its value
    Given the program:
      """
      out field value = 4 + 3
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 7

  # `NUMBER` has no sign. `-0` is `Push 0, Neg`, and the fold makes it one `Push -0`. The
  # infinity keeps the sign of the zero (NUM-09).
  @FOLD-03
  Scenario: a folded negative zero keeps its sign
    Given the program:
      """
      out field value = 1 / -0
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is -Infinity

  @FOLD-04
  Scenario: a folded NaN is NaN
    Given the program:
      """
      out field value = 0 / 0
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is NaN

  # A property of an object, under a call kind. `^` is not folded (owner, 2026-11-30), and the
  # value is the same either way.
  @FOLD-05
  Scenario: a property of an object folds like a field
    Given the program:
      """
      object box = thing(1) { x = 2 ^ 10, y = 4 + 3 }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", box.x is 1024
    And in frame "one", box.y is 7
    And in frame "one", box.$kind is "thing"
    And in frame "one", box.$args is [1]

  # clamp(5, 0, 4): the builtin is computed on the folded argument.
  @FOLD-06
  Scenario: a builtin on a folded constant
    Given the program:
      """
      out field value = clamp(2 + 3, 0, 4)
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 4

  # A WHEN whose condition folds to true. The value is the override, at every state.
  @FOLD-07
  Scenario: a WHEN that always holds
    Given the program:
      """
      dynamic { s }
      WHEN 1 > 0 { y = 4 + 3 }
      out field y = s
      """
    When the program is compiled
    And the program is initialised
    And frame "zero" is drawn with dynamic:
      | s | 0 |
    And frame "fifty" is drawn with dynamic:
      | s | 50 |
    Then in frame "zero", y is 7
    And in frame "fifty", y is 7

  # The binding of a `let … in`. Its store and its load leave the code; the value is the same.
  @FOLD-08
  Scenario: a let of a constant gives its value
    Given the program:
      """
      out field y = let k = 4 in k + 3
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", y is 7

  # The handbook rule for `interpolate`: a is not b, x is not a, u = (5 - 0) / (10 - 0) = 0.5,
  # and 0 <= u < 1 gives c + (d - c) * u = 0 + 100 * 0.5.
  @FOLD-09
  Scenario: a constant interpolate gives the value of the handbook rule
    Given the program:
      """
      out field y = interpolate 5: 0..10 -> 0..100
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", y is 50

  # The arm with `delta s` is dead: `0 > 1` folds to false, and the arm leaves the code. It never
  # ran before the fold either. The block turns on at its rising edge as before. The snapshot
  # itself is read in vitest (`fold: bindings`): no sentence here reaches `snapshots()`.
  @FOLD-10
  Scenario: a dead arm that uses delta
    Given the program:
      """
      dynamic { s }
      out field y = 0
      WHEN s > 5 { y = if 0 > 1 then delta s else s }
      """
    When the program is compiled
    And the program is initialised
    And frame "off" is drawn with dynamic:
      | s | 3 |
    And frame "on" is drawn with dynamic:
      | s | 10 |
    Then in frame "off", y is 0
    And in frame "on", y is 10

  # A constant spring. The bounds fold, `u` is one Push, and the call to the spring helper
  # stays: `exp`, `cos` and `sin` are not folded (owner, 2026-11-30). No handbook number
  # settles a spring in the middle of its move, so the oracle is the same form read from
  # the state at that input: the two frames must be equal, by the exact rule. (INT-25 does
  # the same for a frame's shape.)
  @FOLD-11
  Scenario: a constant spring gives what the form gives for that input
    Given the program:
      """
      out field y = interpolate 5: 0..10 -> 0..100 [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "constant" is drawn
    Given the program:
      """
      dynamic { x }
      out field y = interpolate x: 0..10 -> 0..100 [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "from state" is drawn with dynamic:
      | x | 5 |
    Then frames "constant" and "from state" are equal

  # Past `b` the value is exactly `d` (handbook, Curves). The arm with the spring is dead,
  # so it leaves the code, and no transcendental runs.
  @FOLD-12
  Scenario: a constant spring past its end is exactly d
    Given the program:
      """
      out field y = interpolate 15: 0..10 -> 0..100 [gentle]
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", y is 100

  # A constant output, read by two others. Each reader holds the value, not a call.
  @FOLD-13
  Scenario: a constant output folds into two readers
    Given the program:
      """
      out field k = 4 + 3
      out field y = k * 2
      out field z = k + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", k is 7
    And in frame "one", y is 14
    And in frame "one", z is 8

  # A `let` with constant arguments that reads another output. The callee runs with 1 in
  # its frame, reads the constant leaf, and the call leaves the code.
  @FOLD-14
  Scenario: a call with constant arguments reads a constant output
    Given the program:
      """
      out field k = 4 + 3
      let f x = x + k
      out field y = f(1)
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", y is 8

  # The identities of stage 5b are the ones IEEE 754 makes exact. Each row reads a state value,
  # so the identity applies to an unknown operand. `-0` is the value that tells an exact identity
  # from a near one (NUM-09).
  @FOLD-15
  Scenario: x * 1 keeps a negative zero
    Given the program:
      """
      dynamic { x }
      out field v = x * 1
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | x | -0 |
    Then in frame "one", v is -0

  @FOLD-16
  Scenario: x - 0 keeps a negative zero
    Given the program:
      """
      dynamic { x }
      out field v = x - 0
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | x | -0 |
    Then in frame "one", v is -0

  # `x + 0` is not an identity: `-0 + 0` is `+0`. The operation stays, and so does its value.
  @FOLD-17
  Scenario: x + 0 is not an identity, and turns a negative zero
    Given the program:
      """
      dynamic { x }
      out field v = x + 0
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | x | -0 |
    Then in frame "one", v is 0

  # ── the matrix walk (METHODOLOGY §3), 2026-11-30 ─────────────────────────────

  # §3.1 overflow. The product of two finite decimals is above the range of `f32`, and the
  # default result is `+Infinity` (IEEE 754; `CLAUDE.md` §10, one number type).
  @FOLD-18
  Scenario: a constant product that overflows gives Infinity
    Given the program:
      """
      out field value = 340282350000000000000000000000000000000 * 2
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is Infinity

  # §3.1 underflow. A quotient below the smallest subnormal gives a zero with the sign of its
  # numerator: `+0` here.
  @FOLD-19
  Scenario: a constant quotient that underflows gives zero
    Given the program:
      """
      out field value = 0.000000000000000000000000000000000000000000000001 / 2
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 0

  # … and `-0` from a negative numerator: the sign survives the underflow.
  @FOLD-20
  Scenario: a negative constant quotient that underflows gives a negative zero
    Given the program:
      """
      out field value = -0.000000000000000000000000000000000000000000000001 / 2
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is -0

  # §3.1 and §3.4, the truth edge of a folded condition. Only `0` and `-0` are false; `NaN` is
  # true (handbook §02). The fold evaluates the condition, so the arm it keeps is the one that
  # the truth rule picks.
  @FOLD-21
  Scenario: a folded condition of NaN keeps the arm for true
    Given the program:
      """
      out field value = if 0 / 0 then 1 else 2
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 1

  @FOLD-22
  Scenario: a folded condition of +0 keeps the arm for false
    Given the program:
      """
      out field value = if 1 - 1 then 1 else 2
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 2

  @FOLD-23
  Scenario: a folded condition of -0 keeps the arm for false
    Given the program:
      """
      out field value = if -0 then 1 else 2
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 2

  # §3.4 and `delta`. A block whose condition folds to false never turns on, so its override
  # never applies. The block keeps its table entry (the plan's Non-goals); the instance steps it
  # and it stays off. `snapshots()` is never reported: pinned in vitest (`fold: bindings`).
  @FOLD-24
  Scenario: a WHEN that never holds, with a delta block
    Given the program:
      """
      dynamic { s }
      out field y = 1
      WHEN 0 > 1 { y = delta s }
      """
    When the program is compiled
    And the program is initialised
    And frame "low" is drawn with dynamic:
      | s | 3 |
    And frame "high" is drawn with dynamic:
      | s | 9 |
    Then in frame "low", y is 1
    And in frame "high", y is 1

  # §3.6 host input. A using input is a slot the host fills at init, not a constant: the fold
  # leaves the read. A second init with a new value gives new frames.
  @FOLD-25
  Scenario: a using input is not a constant to the fold
    Given the program:
      """
      using { k }
      out field y = k * 2
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 3 |
    And frame "three" is drawn
    When the program is initialised with using:
      | k | 4 |
    And frame "four" is drawn
    Then in frame "three", y is 6
    And in frame "four", y is 8

  # §3.7 purity. The same state twice gives the same frame.
  @FOLD-26
  Scenario: a folded program gives the same frame for the same state
    Given the program:
      """
      dynamic { s }
      out field value = (4 + 3) * s
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 6 |
    And frame "two" is drawn with dynamic:
      | s | 6 |
    Then frames "one" and "two" are equal
    And in frame "one", value is 42

  # §3.8 stage order. The fold runs after every check, so a fault inside an arm that it would
  # drop still reports. The good twin compiles first: a refusal with no control can pass for a
  # reason the case did not intend.
  @FOLD-27
  Scenario: a fault inside an arm that would be dead still reports
    Given the program:
      """
      out field value = if 0 > 1 then 0 else 1
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 1
    Given the program:
      """
      out field value = if 0 > 1 then nosuchname else 1
      """
    When the program is compiled
    Then compilation fails with "unknown name `nosuchname`"

  # §3.8 again. A cycle is named before any callee could run at compile time.
  @FOLD-28
  Scenario: a cycle is reported, though every call has a constant argument
    Given the program:
      """
      let g x = x + 1
      let f x = g(x) * 2
      out field value = f(3)
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 8
    Given the program:
      """
      let f x = f(x)
      out field value = f(1)
      """
    When the program is compiled
    Then compilation fails with "is recursive"

  # §3.10 values from other values. The reader comes before its source in the file.
  @FOLD-29
  Scenario: a reader before its source in the file
    Given the program:
      """
      out field y = k * 2
      out field k = 4 + 3
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", y is 14
    And in frame "one", k is 7

  # … a chain of three constant reads.
  @FOLD-30
  Scenario: a chain of constant outputs
    Given the program:
      """
      out field a = 2 + 3
      out field b = a * 2
      out field c = b + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", a is 5
    And in frame "one", b is 10
    And in frame "one", c is 11

  # … and an overridden output is not constant: the reader keeps its call and sees the override.
  @FOLD-31
  Scenario: a reader of an overridden output sees the override
    Given the program:
      """
      dynamic { s }
      out field k = 4
      WHEN s > 0 { k = 5 }
      out field y = k + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "on" is drawn with dynamic:
      | s | 1 |
    And frame "off" is drawn with dynamic:
      | s | -1 |
    Then in frame "on", y is 6
    And in frame "off", y is 5

  # §3.5 width. Five hundred terms, one Push.
  @FOLD-32
  Scenario: a wide constant expression folds
    Given the program:
      """
      out field value =       1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 +
      1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", value is 500

  # §3.4, `interpolate` with a constant input at each side of its range. The handbook rule:
  # `x == a` gives exactly `c`; past `b` gives `d`; below `a` gives `c` (the step).
  @FOLD-33
  Scenario: a constant interpolate at its start gives exactly c
    Given the program:
      """
      out field y = interpolate 0: 0..10 -> 0..100
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", y is 0

  @FOLD-34
  Scenario: a constant interpolate at its end gives exactly d
    Given the program:
      """
      out field y = interpolate 10: 0..10 -> 0..100
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", y is 100

  @FOLD-35
  Scenario: a constant interpolate below its start gives c
    Given the program:
      """
      out field y = interpolate -5: 0..10 -> 0..100
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", y is 0
