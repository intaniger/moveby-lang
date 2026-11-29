Feature: Reads — one output reads another, and every name has one target

  @RD-01
  Scenario Outline: one value reads another by name
    Given the program:
      """
      <program>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | program                                                     | value |
      | out field a = 2 out field y = a + 1                         | 3     |
      | out field y = a + 1 out field a = 2                         | 3     |
      | object o = text("o") { v = 7 } out field y = o.v            | 7     |
      | out field y = o.v object o = text("o") { v = 7 }            | 7     |
      | let g = 4 out field y = g                                   | 4     |
      | let g = 4 out field y = g()                                 | 4     |
      | out field y = g let g = 4                                   | 4     |
      | out field a = 1 out field b = a + 1 out field y = b + 1     | 3     |
      | let g = 2 out field y = g + g                               | 4     |

  @RD-02
  Scenario: a property reads its sibling by the bare name
    Given the program:
      """
      object o = text("o") { a = 2, b = a + 1, c = d, d = 9 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.b is 3
    And in frame "f", o.c is 9

  @RD-03
  Scenario: a property reads its own object's property by the dotted name
    Given the program:
      """
      object o = text("o") { a = 2, b = o.a + 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.b is 3

  @RD-04
  Scenario Outline: inside an object a sibling shadows a top-level name
    Given the program:
      """
      <program>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.y is 2

    Examples:
      | program                                                  |
      | let x = 100 object o = text("o") { x = 2, y = x }        |
      | out field x = 100 object o = text("o") { x = 2, y = x }  |

  @RD-05
  Scenario: inside an object a sibling shadows a state field and a static input
    Given the program:
      """
      state { s }
      static input { k }
      object o = text("o") { s = 2, k = 3, y = s + k }
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 100 |
    And frame "f" is drawn with state:
      | s | 100 |
    Then in frame "f", o.y is 5

  @RD-06
  Scenario: a shadowed zero-parameter let stays reachable as a call
    Given the program:
      """
      let x = 100
      object o = text("o") { x = 2, y = x() + x }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.y is 102

  @RD-07
  Scenario: a let function body never sees a sibling
    Given the program:
      """
      let h = 5
      let g = h
      object o = text("o") { h = 2, y = g }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.y is 5

  @RD-08
  Scenario: a local binding shadows a sibling, a state field and a static input
    Given the program:
      """
      state { s }
      static input { k }
      object o = text("o") { x = 1, y = (let x = 10 in x) + (let s = 20 in s) + (let k = 30 in k) }
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 100 |
    And frame "f" is drawn with state:
      | s | 100 |
    Then in frame "f", o.y is 60

  @RD-09
  Scenario: a dotted read names the object's property even where a local has its name
    Given the program:
      """
      object o = text("o") { v = 7 }
      let g o = o + o.v
      out field y = g(1)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 8

  @RD-10
  Scenario: a leaf that many outputs read gives the same value to each
    Given the program:
      """
      state { s }
      out field base = s * 2
      out field a = base + 1
      out field b = base + 2
      object o = text("o") { c = base + a + b }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | s | 5 |
    Then in frame "f", base is 10
    And in frame "f", a is 11
    And in frame "f", b is 12
    And in frame "f", o.c is 33
