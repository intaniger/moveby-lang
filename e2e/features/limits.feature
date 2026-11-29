Feature: Limits — a legal program of a large shape still runs

  @LIM-01
  Scenario: a long chain of functions
    Given the program:
      """
      let f0 = 1
      let f1 = f0 + 1
      let f2 = f1 + 1
      let f3 = f2 + 1
      let f4 = f3 + 1
      let f5 = f4 + 1
      let f6 = f5 + 1
      let f7 = f6 + 1
      let f8 = f7 + 1
      let f9 = f8 + 1
      let f10 = f9 + 1
      let f11 = f10 + 1
      let f12 = f11 + 1
      let f13 = f12 + 1
      let f14 = f13 + 1
      let f15 = f14 + 1
      let f16 = f15 + 1
      let f17 = f16 + 1
      let f18 = f17 + 1
      let f19 = f18 + 1
      let f20 = f19 + 1
      out field y = f20
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 21

  @LIM-02
  Scenario: a read fan-out of sixteen levels
    Given the program:
      """
      let f0 = 1
      let f1 = f0 + f0
      let f2 = f1 + f1
      let f3 = f2 + f2
      let f4 = f3 + f3
      let f5 = f4 + f4
      let f6 = f5 + f5
      let f7 = f6 + f6
      let f8 = f7 + f7
      let f9 = f8 + f8
      let f10 = f9 + f9
      let f11 = f10 + f10
      let f12 = f11 + f11
      let f13 = f12 + f12
      let f14 = f13 + f13
      let f15 = f14 + f14
      let f16 = f15 + f15
      out field y = f16
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 65536

  # A zero-argument call is computed once per frame, so the work of this program grows with
  # its size, not with its readers. The step ceiling then never fires on a legal program,
  # which is what §10 commitment 8 demands.
  @LIM-03
  Scenario: a read fan-out of twenty levels
    Given the program:
      """
      let f0 = 1
      let f1 = f0 + f0
      let f2 = f1 + f1
      let f3 = f2 + f2
      let f4 = f3 + f3
      let f5 = f4 + f4
      let f6 = f5 + f5
      let f7 = f6 + f6
      let f8 = f7 + f7
      let f9 = f8 + f8
      let f10 = f9 + f9
      let f11 = f10 + f10
      let f12 = f11 + f11
      let f13 = f12 + f12
      let f14 = f13 + f13
      let f15 = f14 + f14
      let f16 = f15 + f15
      let f17 = f16 + f16
      let f18 = f17 + f17
      let f19 = f18 + f18
      let f20 = f19 + f19
      out field y = f20
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 1048576

  # The depth that overflows depends on the stack that is left. A cold process overflows near
  # 45 parentheses, so a scenario that must pass stays far under that.
  @LIM-04
  Scenario: parentheses twenty deep
    Given the program:
      """
      out field y = ((((((((((((((((((((7))))))))))))))))))))
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 7

  # The grammar sets no depth limit, so this program is legal. One thread's stack is not:
  # the parser descends per `(`. The compiler re-runs a parse this deep on a thread whose
  # stack is sized for it, so it never throws on legal input.
  @LIM-05
  Scenario: parentheses two hundred deep
    Given the program:
      """
      out field y = ((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((7))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 7
