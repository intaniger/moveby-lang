Feature: Skipped leaves — a leaf whose read-set did not change is not run again

  # `Instance.draw` keeps the value of each leaf and the record of the frame before. It runs a
  # leaf again only when a slot in its read-set changed under `Object.is`. `stats()` reports
  # three totals per leaf since init: `runs`, `skips` and `calls`.
  #
  # A value alone cannot show that a leaf was skipped, and `NaN` is `NaN` either way. So each
  # scenario that names a skip also reads the totals. The values come from the handbook's
  # arithmetic; the totals and the read-set rule from `.claude/tasks/leaf-memo.md`.

  # The two zeros are one value under IEEE equality and two under `Object.is`. A cache that
  # compared with `===` would return `Infinity` for the second frame.
  @MEMO-01
  Scenario: +0 to -0 is a change, so the leaf that reads the slot runs again
    Given the program:
      """
      dynamic { s }
      out field inv = 1 / s
      """
    When the program is compiled
    And the program is initialised
    And frame "pos" is drawn with dynamic:
      | s | 0 |
    And frame "neg" is drawn with dynamic:
      | s | -0 |
    Then in frame "pos", inv is Infinity
    And in frame "neg", inv is -Infinity
    And inv has 2 runs, 0 skips and 0 calls

  @MEMO-02
  Scenario: NaN to NaN is not a change, and the skipped leaf still gives NaN
    Given the program:
      """
      dynamic { s }
      out field y = s + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | NaN |
    And frame "two" is drawn with dynamic:
      | s | NaN |
    Then in frame "one", y is NaN
    And in frame "two", y is NaN
    And y has 1 run, 1 skip and 0 calls

  # `x` reads `a`, `y` reads `b`, and `z` reads both.
  @MEMO-03
  Scenario: a change in one slot keeps the leaf that does not read it, and moves the leaves that do
    Given the program:
      """
      dynamic { a, b }
      out field x = a * 10
      out field y = b * 10
      out field z = a + b
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | a | 1 |
      | b | 2 |
    And frame "two" is drawn with dynamic:
      | a | 1 |
      | b | 5 |
    Then in frame "two", x is 10
    And in frame "two", y is 50
    And in frame "two", z is 6
    And x has 1 run, 1 skip and 0 calls
    And z has 2 runs, 0 skips and 0 calls

  # `b` names no input. Its read-set is `a`'s, reached through the call.
  @MEMO-04
  Scenario: a field that reads a field of the changed slot follows it
    Given the program:
      """
      dynamic { s }
      out field a = s + 1
      out field b = a * 2
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 1 |
    And frame "two" is drawn with dynamic:
      | s | 3 |
    Then in frame "one", b is 4
    And in frame "two", a is 4
    And in frame "two", b is 8
    And b has 2 runs, 0 skips and 0 calls

  # Both values of the override name `a` only. The slot of `b` is in the read-set because the
  # condition names it: without it the second frame would keep 1.
  @MEMO-05
  Scenario: a WHEN whose condition reads a slot the body does not
    Given the program:
      """
      dynamic { a, b }
      out field y = a
      WHEN b > 0 { y = a + 100 }
      """
    When the program is compiled
    And the program is initialised
    And frame "off" is drawn with dynamic:
      | a | 1 |
      | b | 0 |
    And frame "on" is drawn with dynamic:
      | a | 1 |
      | b | 1 |
    And frame "off again" is drawn with dynamic:
      | a | 1 |
      | b | 0 |
    And frame "still off" is drawn with dynamic:
      | a | 1 |
      | b | 0 |
    Then in frame "off", y is 1
    And in frame "on", y is 101
    And in frame "off again", y is 1
    And y has 3 runs, 1 skip and 0 calls

  # `y` names no input. Its read-set is the `let`'s: `t`, and not `u`.
  @MEMO-06
  Scenario: a let that reads a slot the field's own expression does not
    Given the program:
      """
      dynamic { t, u }
      let g a = a + t
      out field y = g(1)
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | t | 1 |
      | u | 0 |
    And frame "two" is drawn with dynamic:
      | t | 5 |
      | u | 0 |
    And frame "three" is drawn with dynamic:
      | t | 5 |
      | u | 1 |
    Then in frame "two", y is 6
    And in frame "three", y is 6
    And y has 2 runs, 1 skip and 0 calls

  # While `a` is negative the run reads no `b`. The set is a fact of the code, so `y` runs when
  # `b` changes, and the `then` arm shows the new value once `a` turns positive.
  @MEMO-07
  Scenario: a slot read only in the then arm is in the set, so the arm shows the new value
    Given the program:
      """
      dynamic { a, b }
      out field y = if a > 0 then b else 0
      """
    When the program is compiled
    And the program is initialised
    And frame "else" is drawn with dynamic:
      | a | -1 |
      | b | 2 |
    And frame "else, b changed" is drawn with dynamic:
      | a | -1 |
      | b | 7 |
    And frame "then" is drawn with dynamic:
      | a | 1 |
      | b | 7 |
    And frame "then again" is drawn with dynamic:
      | a | 1 |
      | b | 7 |
    Then in frame "else", y is 0
    And in frame "else, b changed", y is 0
    And in frame "then", y is 7
    And y has 3 runs, 1 skip and 0 calls

  # `o.b` reads its sibling `o.a`, which reads `s`.
  @MEMO-08
  Scenario: a property that reads a sibling of the changed slot follows it
    Given the program:
      """
      dynamic { s, t }
      object o = text("o") { a = s, b = a + t }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 1 |
      | t | 10 |
    And frame "two" is drawn with dynamic:
      | s | 2 |
      | t | 10 |
    And frame "again" is drawn with dynamic:
      | s | 2 |
      | t | 10 |
    Then in frame "two", o.a is 2
    And in frame "two", o.b is 12
    And in frame "again", o.b is 12
    And o.b has 2 runs, 1 skip and 0 calls

  # No leaf here reads another, so no call is made: `calls` stays at 0.
  @MEMO-09
  Scenario: the same state twice gives each leaf one run, one skip and no call
    Given the program:
      """
      dynamic { s }
      out field x = s + 1
      out field y = s * 2
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 3 |
    And frame "two" is drawn with dynamic:
      | s | 3 |
    Then in frame "one", x is 4
    And in frame "two", y is 6
    And x has 1 run, 1 skip and 0 calls
    And y has 1 run, 1 skip and 0 calls

  @MEMO-10
  Scenario: only one slot changes, so its leaf runs again and the other is skipped
    Given the program:
      """
      dynamic { a, b }
      out field x = a
      out field y = b
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | a | 1 |
      | b | 2 |
    And frame "two" is drawn with dynamic:
      | a | 1 |
      | b | 5 |
    Then in frame "two", x is 1
    And in frame "two", y is 5
    And x has 1 run, 1 skip and 0 calls
    And y has 2 runs, 0 skips and 0 calls

  # `b` reads `a`. In the second frame `a` is skipped, and `b` reads its stored value, so `a`
  # is not entered again. The one call is from the first frame, where nothing was stored yet.
  @MEMO-11
  Scenario: a changed leaf reads an unchanged leaf without running it
    Given the program:
      """
      dynamic { s, t }
      out field a = s
      out field b = a + t
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 1 |
      | t | 1 |
    And frame "two" is drawn with dynamic:
      | s | 1 |
      | t | 5 |
    Then in frame "one", b is 2
    And in frame "two", a is 1
    And in frame "two", b is 6
    And a has 1 run, 1 skip and 1 call
    And b has 2 runs, 0 skips and 0 calls

  # ── the matrix walk of METHODOLOGY §3, 2026-11-30 ─────────────────────────────

  # §3.1, the sign of zero in a stored value. The skip must give back the `-0` the leaf gave,
  # and the last frame shows that `0` did not replace it.
  @MEMO-12
  Scenario: a skipped leaf gives back the -0 it stored
    Given the program:
      """
      dynamic { s }
      out field y = s * 0
      """
    When the program is compiled
    And the program is initialised
    And frame "pos" is drawn with dynamic:
      | s | 2 |
    And frame "neg" is drawn with dynamic:
      | s | -2 |
    And frame "neg again" is drawn with dynamic:
      | s | -2 |
    And frame "pos again" is drawn with dynamic:
      | s | 2 |
    Then in frame "neg", y is -0
    And in frame "neg again", y is -0
    And in frame "pos again", y is 0
    And y has 3 runs, 1 skip and 0 calls

  # §3.1, the infinities and NaN as slot values: the same infinity is not a change.
  @MEMO-13
  Scenario: the same infinity twice is not a change, and neither infinity is the other
    Given the program:
      """
      dynamic { s }
      out field y = s * 2
      """
    When the program is compiled
    And the program is initialised
    And frame "minus" is drawn with dynamic:
      | s | -Infinity |
    And frame "minus again" is drawn with dynamic:
      | s | -Infinity |
    And frame "plus" is drawn with dynamic:
      | s | Infinity |
    And frame "nan" is drawn with dynamic:
      | s | NaN |
    Then in frame "minus", y is -Infinity
    And in frame "plus", y is Infinity
    And in frame "nan", y is NaN
    And y has 3 runs, 1 skip and 0 calls

  # §3.2, the names a plain object inherits. `stats()` is a new table that a name reaches, so
  # each of these must be an own key in it, beside its value in the frame.
  @MEMO-14
  Scenario: stats holds a leaf named constructor and one named __proto__ as own keys
    Given the program:
      """
      dynamic { s }
      out field constructor = s + 1
      out field __proto__ = s * 2
      object o = text("o") { __proto__ = s * 3 }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 2 |
    And frame "two" is drawn with dynamic:
      | s | 2 |
    Then in frame "two", constructor is 3
    And in frame "two", __proto__ is 4
    And in frame "two", o.__proto__ is 6
    And constructor has 1 run, 1 skip and 0 calls
    And __proto__ has 1 run, 1 skip and 0 calls
    And o.__proto__ has 1 run, 1 skip and 0 calls

  # §3.4, the truth edge through the condition. The handbook (§02): a condition is false only
  # when it is 0; NaN counts as true. `-0` is off (DELTA-03). Under `Object.is`, `-0` and `0`
  # differ, so that frame runs the leaf and selects the same arm. Three NaN frames, so that an
  # equality that treats NaN as changed cannot hide behind one that treats -0 as 0.
  @MEMO-15
  Scenario: a WHEN on a bare slot at NaN, -0 and 0
    Given the program:
      """
      dynamic { s }
      out field y = 0
      WHEN s { y = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "nan" is drawn with dynamic:
      | s | NaN |
    And frame "nan again" is drawn with dynamic:
      | s | NaN |
    And frame "nan a third time" is drawn with dynamic:
      | s | NaN |
    And frame "minus zero" is drawn with dynamic:
      | s | -0 |
    And frame "zero" is drawn with dynamic:
      | s | 0 |
    Then in frame "nan", y is 1
    And in frame "nan again", y is 1
    And in frame "nan a third time", y is 1
    And in frame "minus zero", y is 0
    And in frame "zero", y is 0
    And y has 3 runs, 2 skips and 0 calls

  # §3.5, size. Fifty leaves read `a`, and one reads `b`. A change in `b` skips the fifty.
  @MEMO-16
  Scenario: fifty leaves of one slot are all skipped when another slot changes
    Given the program:
      """
      dynamic { a, b }
      out field x1 = a + 1
      out field x2 = a + 2
      out field x3 = a + 3
      out field x4 = a + 4
      out field x5 = a + 5
      out field x6 = a + 6
      out field x7 = a + 7
      out field x8 = a + 8
      out field x9 = a + 9
      out field x10 = a + 10
      out field x11 = a + 11
      out field x12 = a + 12
      out field x13 = a + 13
      out field x14 = a + 14
      out field x15 = a + 15
      out field x16 = a + 16
      out field x17 = a + 17
      out field x18 = a + 18
      out field x19 = a + 19
      out field x20 = a + 20
      out field x21 = a + 21
      out field x22 = a + 22
      out field x23 = a + 23
      out field x24 = a + 24
      out field x25 = a + 25
      out field x26 = a + 26
      out field x27 = a + 27
      out field x28 = a + 28
      out field x29 = a + 29
      out field x30 = a + 30
      out field x31 = a + 31
      out field x32 = a + 32
      out field x33 = a + 33
      out field x34 = a + 34
      out field x35 = a + 35
      out field x36 = a + 36
      out field x37 = a + 37
      out field x38 = a + 38
      out field x39 = a + 39
      out field x40 = a + 40
      out field x41 = a + 41
      out field x42 = a + 42
      out field x43 = a + 43
      out field x44 = a + 44
      out field x45 = a + 45
      out field x46 = a + 46
      out field x47 = a + 47
      out field x48 = a + 48
      out field x49 = a + 49
      out field x50 = a + 50
      out field z = b
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | a | 1 |
      | b | 1 |
    And frame "two" is drawn with dynamic:
      | a | 1 |
      | b | 5 |
    And frame "three" is drawn with dynamic:
      | a | 1 |
      | b | 5 |
    Then in frame "two", x1 is 2
    And in frame "two", x50 is 51
    And in frame "two", z is 5
    And x1 has 1 run, 2 skips and 0 calls
    And x50 has 1 run, 2 skips and 0 calls
    And z has 2 runs, 1 skip and 0 calls

  # §3.7, the cache is one frame deep. It compares with the frame before, not with any earlier
  # frame, so a state seen before still runs the leaf.
  @MEMO-17
  Scenario: a state seen before, but not in the frame before, runs the leaf again
    Given the program:
      """
      dynamic { s }
      out field y = s
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 1 |
    And frame "two" is drawn with dynamic:
      | s | 2 |
    And frame "three" is drawn with dynamic:
      | s | 1 |
    Then in frame "three", y is 1
    And frames "one" and "three" are equal
    And y has 3 runs, 0 skips and 0 calls

  # §3.7, a second init. The cache belongs to one instance: the new one runs every leaf in its
  # first frame, and its totals start again.
  @MEMO-18
  Scenario: a second init runs every leaf again and starts the totals again
    Given the program:
      """
      dynamic { s }
      out field x = s + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 1 |
    And frame "two" is drawn with dynamic:
      | s | 1 |
    And x has 1 run, 1 skip and 0 calls
    And the program is initialised
    And frame "three" is drawn with dynamic:
      | s | 1 |
    Then in frame "three", x is 2
    And x has 1 run, 0 skips and 0 calls
    And in frame "two", x is 2

  # §3.9, the frame of a skipped object: its property is there, with a fresh `$kind` and
  # `$args`. The absence beside it — `o.$kind` is not a leaf — is HARN-20.
  @MEMO-19
  Scenario: a skipped object property is in the frame, with the kind and the arguments
    Given the program:
      """
      dynamic { s }
      object o = text("o", 1) { v = s }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 2 |
    And frame "two" is drawn with dynamic:
      | s | 2 |
    Then frames "one" and "two" are equal
    And in frame "two", o.$kind is "text"
    And in frame "two", o.$args is ["o", 1]
    And in frame "two", o.v is 2
    And o.v has 1 run, 1 skip and 0 calls

  # §3.10, the reader before the source in the file. The read-set does not depend on the order.
  @MEMO-20
  Scenario: a field that reads a field declared after it follows it
    Given the program:
      """
      dynamic { s }
      out field b = a * 2
      out field a = s + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 1 |
    And frame "two" is drawn with dynamic:
      | s | 3 |
    And frame "three" is drawn with dynamic:
      | s | 3 |
    Then in frame "two", b is 8
    And in frame "three", b is 8
    And b has 2 runs, 1 skip and 0 calls

  # §3.10, a reader of an overridden output sees the override in each frame.
  @MEMO-21
  Scenario: a reader of an overridden output follows the arm each frame selects
    Given the program:
      """
      dynamic { s }
      out field a = 1
      out field r = a * 10
      WHEN s > 0 { a = 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "on" is drawn with dynamic:
      | s | 1 |
    And frame "on again" is drawn with dynamic:
      | s | 2 |
    And frame "off" is drawn with dynamic:
      | s | -1 |
    And frame "off again" is drawn with dynamic:
      | s | -1 |
    Then in frame "on again", r is 20
    And in frame "off", r is 10
    And in frame "off again", r is 10
    And r has 3 runs, 1 skip and 0 calls

  # A `delta` leaf reads its snapshot slot beside the field and the condition's slots. This row
  # pins that the cache is right around the step: the leaf is skipped while nothing changes, and
  # follows the block off and on again. The order of the change test and the step matters only
  # after `reset()`, which no sentence can reach; `test/compile.test.ts` holds that case
  # (`after reset, each frame equals the frame of a fresh instance`).
  @MEMO-22
  Scenario: a delta leaf is skipped while its slots hold, and follows its block off and on
    Given the program:
      """
      dynamic { t, gate }
      out field y = 0
      WHEN gate > 0 { y = delta t }
      """
    When the program is compiled
    And the program is initialised
    And frame "rise" is drawn with dynamic:
      | t | 1 |
      | gate | 1 |
    And frame "moved" is drawn with dynamic:
      | t | 5 |
      | gate | 1 |
    And frame "same" is drawn with dynamic:
      | t | 5 |
      | gate | 1 |
    And frame "off" is drawn with dynamic:
      | t | 5 |
      | gate | 0 |
    And frame "rise again" is drawn with dynamic:
      | t | 5 |
      | gate | 1 |
    Then in frame "rise", y is 0
    And in frame "moved", y is 4
    And in frame "same", y is 4
    And in frame "off", y is 0
    And in frame "rise again", y is 0
    And y has 4 runs, 1 skip and 0 calls

  # `a` is entered through a `Call` three times. The step runs the `delta` block's condition
  # once per frame, and it reads `a`: two entries. The first frame also runs `y`, whose own
  # code holds the same condition, folded in: one entry more. The second frame skips `a`, and
  # the step still enters it. So `a`'s code ran `runs + calls` = 4 times.
  @MEMO-23
  Scenario: a WHEN condition that reads a leaf enters it every frame, also when the leaf is skipped
    Given the program:
      """
      dynamic { s, t }
      out field a = s
      out field y = 0
      WHEN a > 0 { y = delta t }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | s | 1 |
      | t | 3 |
    And frame "two" is drawn with dynamic:
      | s | 1 |
      | t | 3 |
    Then in frame "one", y is 0
    And in frame "two", y is 0
    And a has 1 run, 1 skip and 3 calls
    And y has 1 run, 1 skip and 0 calls

  # The lowering puts the `then` arm on the fall-through path and the `else` arm at the jump
  # target. MEMO-07 has its slot in the first; this row has it in the second, where a scan that
  # stopped at the first jump would lose it. The second frame can show the loss only in the
  # totals. The fourth shows it in the value.
  @MEMO-24
  Scenario: a slot read only in the else arm is in the set
    Given the program:
      """
      dynamic { a, b }
      out field y = if a > 0 then 0 else b
      """
    When the program is compiled
    And the program is initialised
    And frame "then" is drawn with dynamic:
      | a | 1 |
      | b | 2 |
    And frame "then, b changed" is drawn with dynamic:
      | a | 1 |
      | b | 7 |
    And frame "else" is drawn with dynamic:
      | a | -1 |
      | b | 7 |
    And frame "else, b changed" is drawn with dynamic:
      | a | -1 |
      | b | 9 |
    Then in frame "then, b changed", y is 0
    And in frame "else", y is 7
    And in frame "else, b changed", y is 9
    And y has 4 runs, 0 skips and 0 calls
