Feature: Purity — a frame depends on its inputs and on nothing else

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
