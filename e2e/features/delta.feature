Feature: delta — the change of a dynamic input since its block turned on

  # The Background is the good twin of every refusal below: a block value that takes
  # `delta` legally, in a program that compiles, initialises and draws.
  Background:
    Given the program:
      """
      dynamic { time }
      out field y = 0
      WHEN time > 1 { y = delta time }
      """
    When the program is compiled
    And the program is initialised

  # The rising edge is the first frame whose condition holds after a frame on which it did
  # not. `delta f` is 0 there, and the difference afterwards. Handbook §02 (WHEN, delta).
  @DELTA-01
  Scenario: delta is 0 on the rising edge and the difference after it
    When frame "before" is drawn with dynamic:
      | time | 0 |
    And frame "rise" is drawn with dynamic:
      | time | 2 |
    And frame "next" is drawn with dynamic:
      | time | 3 |
    And frame "later" is drawn with dynamic:
      | time | 5 |
    Then in frame "before", y is 0
    And in frame "rise", y is 0
    And in frame "next", y is 1
    And in frame "later", y is 3

  @DELTA-02
  Scenario: a falling edge drops the snapshot, and the next true frame rises again
    When frame "on" is drawn with dynamic:
      | time | 2 |
    And frame "held" is drawn with dynamic:
      | time | 3 |
    And frame "off" is drawn with dynamic:
      | time | 1 |
    And frame "rise" is drawn with dynamic:
      | time | 2 |
    And frame "again" is drawn with dynamic:
      | time | 3 |
    Then in frame "on", y is 0
    And in frame "held", y is 1
    And in frame "off", y is 0
    And in frame "rise", y is 0
    And in frame "again", y is 1

  # Handbook §02: a condition is false only at 0 and -0. NaN is true.
  @DELTA-03
  Scenario Outline: the condition's truth edge drives the snapshot
    Given the program:
      """
      dynamic { c, t }
      out field y = 0
      WHEN c { y = delta t }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | c | <c1> |
      | t | <t1> |
    And frame "two" is drawn with dynamic:
      | c | <c2> |
      | t | <t2> |
    Then in frame "one", y is <y1>
    And in frame "two", y is <y2>

    Examples:
      | description       | c1  | t1 | y1 | c2  | t2 | y2 |
      | NaN is on, rising | NaN | 5  | 0  | NaN | 9  | 4  |
      | -0 is off         | NaN | 5  | 0  | -0  | 9  | 0  |
      | a rise after -0   | -0  | 9  | 0  | NaN | 2  | 0  |

  @DELTA-04
  Scenario: a let … in inside the block value can hold the delta
    Given the program:
      """
      dynamic { time }
      out field y = 0
      WHEN time > 1 { y = let d = delta time in d * 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "a" is drawn with dynamic:
      | time | 0 |
    And frame "b" is drawn with dynamic:
      | time | 2 |
    And frame "c" is drawn with dynamic:
      | time | 4 |
    Then in frame "a", y is 0
    And in frame "b", y is 0
    And in frame "c", y is 4

  # Juxtaposition and `*` bind a Primary on each side, and `delta` sits at the Primary
  # level, so both spellings are products (handbook §04, §05).
  @DELTA-05
  Scenario: 1.5 * delta time and 2delta time are products
    Given the program:
      """
      dynamic { time }
      out field a = 0
      out field b = 0
      WHEN time > 1 { a = 1.5 * delta time, b = 2delta time }
      """
    When the program is compiled
    And the program is initialised
    And frame "off" is drawn with dynamic:
      | time | 0 |
    And frame "rise" is drawn with dynamic:
      | time | 5 |
    And frame "next" is drawn with dynamic:
      | time | 6 |
    Then in frame "off", a is 0
    And in frame "off", b is 0
    And in frame "rise", a is 0
    And in frame "rise", b is 0
    And in frame "next", a is 1.5
    And in frame "next", b is 2

  @DELTA-06
  Scenario: delta of an object's property is a compiler diagnostic, not a parse error
    Given the program:
      """
      object o = text("o") { v = 1 }
      WHEN 1 { o.v = delta o.v }
      """
    When the program is compiled
    Then compilation fails with "takes a bare dynamic-input name"

  # One slot per pair of block and field: two blocks never share a snapshot.
  @DELTA-07
  Scenario: two blocks on one field keep separate snapshots
    Given the program:
      """
      dynamic { time }
      out field a = 0
      out field b = 0
      WHEN time > 1 { a = delta time }
      WHEN time > 2 { b = delta time }
      """
    When the program is compiled
    And the program is initialised
    And frame "f0" is drawn with dynamic:
      | time | 0 |
    And frame "f2" is drawn with dynamic:
      | time | 2 |
    And frame "f3" is drawn with dynamic:
      | time | 3 |
    And frame "f5" is drawn with dynamic:
      | time | 5 |
    Then in frame "f2", a is 0
    And in frame "f2", b is 0
    And in frame "f3", a is 1
    And in frame "f3", b is 0
    And in frame "f5", a is 3
    And in frame "f5", b is 2

  # Each row's good twin is the Background, which takes `delta` where it is legal.
  @DELTA-08
  Scenario Outline: delta outside a WHEN value is a diagnostic
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "only legal in the value of a WHEN block"

    Examples:
      | program                                              |
      | out field y = delta t                                |
      | out field y = 0 WHEN delta t > 1 { y = 2 }           |
      | object o = text("o") { v = delta t }                 |
      | let f = delta t out field y = f                      |

  @DELTA-09
  Scenario Outline: delta of a using input, an output or a local is a diagnostic
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "must name a dynamic input"

    Examples:
      | program                                                               |
      | dynamic { t } using { k } out field y = 0 WHEN 1 { y = delta k } |
      | out field y = 0 WHEN 1 { y = delta y }                                |
      | dynamic { t } out field y = 0 WHEN 1 { y = let u = 5 in delta u }       |

  @DELTA-10
  Scenario: a let takes the delta as an argument
    Given the program:
      """
      dynamic { time }
      let walk d = d * 2
      out field y = 0
      WHEN time > 1 { y = walk(delta time) }
      """
    When the program is compiled
    And the program is initialised
    And frame "a" is drawn with dynamic:
      | time | 0 |
    And frame "b" is drawn with dynamic:
      | time | 2 |
    And frame "c" is drawn with dynamic:
      | time | 4 |
    Then in frame "a", y is 0
    And in frame "b", y is 0
    And in frame "c", y is 4

  # `delta` is a grammar keyword, the class DIAG-08 covers: a name slot cannot spell it.
  @DELTA-11
  Scenario Outline: delta cannot name anything
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "but found `delta`"

    Examples:
      | program                                      |
      | let delta = 1 out field y = 2                |
      | dynamic { delta } out field y = 1              |
      | using { delta } out field y = 1       |
      | out field delta = 1                          |
      | object delta = text("o") { v = 1 }           |
      | object o = text("o") { delta = 1 }           |
      | let f delta = 1 out field y = f(2)           |
      | dynamic { t } out field y = let delta = 1 in 2 |

  # A bare read of the word fails for want of the form's operand: `delta` always introduces
  # the form, so nothing follows.
  @DELTA-11
  Scenario: a bare read of delta does not parse
    Given the program:
      """
      out field y = delta
      """
    When the program is compiled
    Then compilation fails with "but found"

  # DELTA-12, a state array longer than declared, is n/a here: the draw step sends exactly
  # the declared fields. `test/compile.test.ts`, `delta: one block`, owns it (it was gap
  # GAP-01, defect D8, repaired in the plan that added this form).

  # IEEE 754 through the difference. The snapshot copies the field's bits, so each row is
  # the difference of two values the handbook's numeric rules state. `NaN − NaN` is `NaN`,
  # `∞ − ∞` is `NaN`, and a finite minus `∞` is `−∞`. No error (NUM-04's class).
  @DELTA-26
  Scenario Outline: a NaN field and an infinite field under delta
    Given the program:
      """
      dynamic { c, t }
      out field y = 0
      WHEN c > 0 { y = delta t }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | c | 1 |
      | t | <t1> |
    And frame "two" is drawn with dynamic:
      | c | 1 |
      | t | <t2> |
    Then in frame "one", y is <y1>
    And in frame "two", y is <y2>

    Examples:
      | description            | t1       | y1  | t2       | y2 |
      | a NaN field            | NaN      | NaN | NaN      | NaN |
      | an infinite field      | Infinity | NaN | Infinity | NaN |
      | finite minus infinite  | Infinity | NaN | 5        | -Infinity |

  # IEEE 754-2019 §6.3. The snapshot carries the field's bits, so the difference is exact
  # at the sign of zero: `x − x` is `+0` for either sign, `(−0) − (+0)` is `−0`, and
  # `(+0) − (−0)` is `+0`.
  @DELTA-27
  Scenario Outline: the sign of zero through the difference
    Given the program:
      """
      dynamic { c, t }
      out field y = 0
      WHEN c > 0 { y = delta t }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | c | 1 |
      | t | <t1> |
    And frame "two" is drawn with dynamic:
      | c | 1 |
      | t | <t2> |
    Then in frame "one", y is <y1>
    And in frame "two", y is <y2>

    Examples:
      | description              | t1 | y1 | t2 | y2 |
      | plus zero, twice         | 0  | 0  | 0  | 0  |
      | the rising edge kills the sign | -0 | 0 | 0 | 0 |
      | minus zero against plus  | 0  | 0  | -0 | -0 |

  @DELTA-28
  Scenario: names that start like the keyword, and its other case, are ordinary names
    Given the program:
      """
      dynamic { t }
      out field Delta = 5
      out field deltaX = Delta + 1
      out field y = 0
      WHEN t > 0 { y = delta t }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | t | 1 |
    Then in frame "f", Delta is 5
    And in frame "f", deltaX is 6
    And in frame "f", y is 0

  # The cost the Decision states: a frame depends on the frames drawn before it. State 4 is
  # drawn twice; the first visit reads the snapshot of the rise at 2, the second reads the
  # snapshot of the rise at 3, and the two frames differ.
  @DELTA-30
  Scenario: the same state drawn twice gives two different frames
    When frame "a" is drawn with dynamic:
      | time | 2 |
    And frame "b" is drawn with dynamic:
      | time | 4 |
    And frame "c" is drawn with dynamic:
      | time | 0 |
    And frame "d" is drawn with dynamic:
      | time | 3 |
    And frame "e" is drawn with dynamic:
      | time | 4 |
    Then in frame "a", y is 0
    And in frame "b", y is 2
    And in frame "c", y is 0
    And in frame "d", y is 0
    And in frame "e", y is 1

  # The stage order of §03 in the methodology, with a `delta` fault as the later one.
  # Collect stops before resolve, parse stops before everything, and a cycle reports alone.
  @DELTA-31
  Scenario Outline: a delta fault beside an earlier stage's fault
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | program                                                                | message                  |
      | out field y = 1 out field y = 2 out field w = delta t                  | declared more than once  |
      | dynamic { t } out field y = delta t out field z = ) (                    | Expecting                |
      | dynamic { t } out field y = z out field z = y out field w = delta t WHEN 1 { y = 2 } | is recursive  |

  # The table steps `clock`'s block first, so the first block's condition reads this frame's
  # clock, not last frame's. The `+ 1` on the clock matters: without it, a table left in
  # file order would re-converge on the same frames, and this scenario would pass for the
  # wrong reason. The `clock` here rises at time 2 and is `time - 1` from then on; `walk`
  # rises at clock 2 and is `time - 3` from then on.
  @DELTA-13
  Scenario: a condition reads an output of a later block in the file, in the same frame
    Given the program:
      """
      dynamic { time }
      out field clock = 0
      out field walk = 0
      WHEN clock > 1 { walk = delta time }
      WHEN time > 1 { clock = delta time + 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f0" is drawn with dynamic:
      | time | 0 |
    And frame "f2" is drawn with dynamic:
      | time | 2 |
    And frame "f3" is drawn with dynamic:
      | time | 3 |
    And frame "f4" is drawn with dynamic:
      | time | 4 |
    And frame "f5" is drawn with dynamic:
      | time | 5 |
    Then in frame "f2", clock is 1
    And in frame "f3", clock is 2
    And in frame "f4", clock is 3
    And in frame "f3", walk is 0
    And in frame "f4", walk is 1
    And in frame "f5", walk is 2

  # The offset `+ 5` covers the 0 that every `delta` gives on its own rising edge, so the
  # whole chain passes its threshold in one frame. The table runs the chain's tail first.
  # The frame at time 1 is the one that catches a table left in file order: there, the
  # stale reads cross their thresholds a frame early, and the snapshots part from these.
  @DELTA-14
  Scenario: a chain of three blocks turns on in one frame
    Given the program:
      """
      dynamic { time }
      out field a = 0
      out field b = 0
      out field c = 0
      WHEN b > 4 { a = delta time + 5 }
      WHEN c > 4 { b = delta time + 5 }
      WHEN time > 1 { c = delta time + 5 }
      """
    When the program is compiled
    And the program is initialised
    And frame "off" is drawn with dynamic:
      | time | 0 |
    And frame "early" is drawn with dynamic:
      | time | 1 |
    And frame "rise" is drawn with dynamic:
      | time | 2 |
    And frame "next" is drawn with dynamic:
      | time | 3 |
    And frame "later" is drawn with dynamic:
      | time | 9 |
    Then in frame "off", a is 0
    And in frame "off", b is 0
    And in frame "off", c is 0
    And in frame "early", a is 0
    And in frame "early", b is 0
    And in frame "early", c is 0
    And in frame "rise", a is 5
    And in frame "rise", b is 5
    And in frame "rise", c is 5
    And in frame "next", a is 6
    And in frame "next", b is 6
    And in frame "next", c is 6
    And in frame "later", a is 12
    And in frame "later", b is 12
    And in frame "later", c is 12

  # Each condition reads the other's target, so the dependencies form a cycle. Each
  # dependency is also a call edge, and stage 3 names the cycle (WHEN-12's class).
  @DELTA-15
  Scenario: a loop between blocks is a recursion diagnostic
    Given the program:
      """
      dynamic { time }
      out field clock = 0
      out field walk = 0
      WHEN clock > 1 { walk = delta time }
      WHEN walk > 1 { clock = delta time }
      """
    When the program is compiled
    Then compilation fails with "`clock` is recursive (clock → walk → clock)"
