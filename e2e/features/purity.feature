Feature: Purity — a frame of a program with no `delta` depends on its inputs and on nothing else

  # A program that uses `delta` is excluded: its frames depend by design on the frames drawn
  # before them. Everything here pins the rest of the language, where a frame depends on its
  # inputs alone.

  Background:
    Given the program:
      """
      state { s }
      static input { k }
      let ramp a b = clamp((s - a) / (b - a), 0, 1)
      out field y = ramp(0, k)
      object o = text("o", 1) { v = if s > 5 then y else -y, w = let u = s in u u }
      WHEN s == 7 { o.v = 100 }
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 10 |

  @PURE-01
  Scenario: the same state gives the same frame, with other frames between
    When frame "a" is drawn with state:
      | s | 6 |
    And frame "b" is drawn with state:
      | s | 7 |
    And frame "c" is drawn with state:
      | s | 6 |
    Then frames "a" and "c" are equal
    And in frame "b", o.v is 100
    And in frame "a", o.w is 36

  @PURE-02
  Scenario: a frame already drawn does not change when a later one is drawn
    When frame "a" is drawn with state:
      | s | 2 |
    And frame "b" is drawn with state:
      | s | 8 |
    Then in frame "a", o.w is 4
    And in frame "b", o.w is 64

  @PURE-03
  Scenario: a second init with the same static values gives the same frame
    When frame "a" is drawn with state:
      | s | 3 |
    And the program is initialised with static input:
      | k | 10 |
    And frame "b" is drawn with state:
      | s | 3 |
    Then frames "a" and "b" are equal

  @PURE-04
  Scenario: a second compile of the same program gives the same frame
    When frame "a" is drawn with state:
      | s | 3 |
    And the program is compiled
    And the program is initialised with static input:
      | k | 10 |
    And frame "b" is drawn with state:
      | s | 3 |
    Then frames "a" and "b" are equal

  # A refused compile must leave nothing behind in the shared parser.
  @PURE-05
  Scenario: a compile after a refused program is not affected by it
    When frame "a" is drawn with state:
      | s | 3 |
    Given the program:
      """
      out field y = ) (
      """
    When the program is compiled
    Then compilation fails with "Expecting"
    Given the program:
      """
      state { s }
      out field y = s
      """
    When the program is compiled
    And the program is initialised
    And frame "b" is drawn with state:
      | s | 3 |
    Then in frame "b", y is 3
    And in frame "a", o.w is 9

  # src/evaluate.ts remembers the value of a zero-argument call for one draw (METHODOLOGY §3.7).
  # The cache must not reach a second frame, a second instance, or a WHEN arm that another
  # state selects. Each check reads a remembered value in the frame after the one that filled it.
  @PURE-06
  Scenario: a value remembered in one frame does not reach the next frame
    Given the program:
      """
      state { s }
      let g = s * 2
      out field a = g
      out field b = g + 1
      object o = text("o") { c = a + g() }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with state:
      | s | 1 |
    And frame "five" is drawn with state:
      | s | 5 |
    And frame "again" is drawn with state:
      | s | 1 |
    Then in frame "five", a is 10
    And in frame "five", b is 11
    And in frame "five", o.c is 20
    And in frame "one", o.c is 4
    And frames "one" and "again" are equal

  @PURE-07
  Scenario: a value remembered by one instance does not reach the next instance
    Given the program:
      """
      static input { k }
      let g = k * 2
      out field a = g
      out field b = g()
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "first" is drawn
    And the program is initialised with static input:
      | k | 5 |
    And frame "second" is drawn
    Then in frame "first", a is 2
    And in frame "second", a is 10
    And in frame "second", b is 10

  @PURE-08
  Scenario: an overridden output read by two readers follows the arm each frame selects
    Given the program:
      """
      state { s }
      out field a = 1
      out field r1 = a * 10
      out field r2 = a + 100
      WHEN s > 0 { a = 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "on" is drawn with state:
      | s | 1 |
    And frame "off" is drawn with state:
      | s | 0 |
    And frame "on again" is drawn with state:
      | s | 1 |
    Then in frame "on", r1 is 20
    And in frame "on", r2 is 102
    And in frame "off", r1 is 10
    And in frame "off", r2 is 101
    And frames "on" and "on again" are equal
