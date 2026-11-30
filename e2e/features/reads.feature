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

  # Handbook §02 and §07: a zero-parameter `let` is one name with two spellings, and a sibling
  # is one property with two spellings. Each pair must agree in one frame.
  @RD-11
  Scenario: two spellings of one value agree in the same frame
    Given the program:
      """
      state { s }
      let g = s * 3
      out field bare = g
      out field called = g()
      object o = text("o") { a = s + 1, bare = a, dotted = o.a }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | s | 2 |
    Then in frame "f", bare is 6
    And in frame "f", called is 6
    And in frame "f", o.bare is 3
    And in frame "f", o.dotted is 3

  # Handbook §04 and §07: "a call always names a function". A local or a sibling with the
  # function's name shadows the bare name only.
  @RD-12
  Scenario Outline: a call names the function even where a local or a sibling has its name
    Given the program:
      """
      let g a = a * 10
      <rest>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", <path> is 21

    Examples:
      | rest                                                  | path |
      | let h g = g + g(2) out field y = h(1)                 | y    |
      | out field y = let g = 1 in g + g(2)                   | y    |
      | object o = text("o") { g = 1, y = g + g(2) }          | o.y  |

  @RD-12
  Scenario: a binding with the name of a zero-parameter let leaves the call to the function
    Given the program:
      """
      let g = 7
      out field y = let g = 1 in g + g()
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 8

  @RD-12
  Scenario: a parameter with the name of a zero-parameter let leaves the call to the function
    Given the program:
      """
      let g = 7
      let h g = g + g()
      out field y = h(1)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 8

  @RD-13
  Scenario: a parameter may take its own function's name, and a bare read reaches the parameter
    Given the program:
      """
      let g g = g + 1
      out field y = g(1)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 2

  @RD-13
  Scenario: a call of the function's own name inside its body is recursion, even under a parameter
    Given the program:
      """
      let g a = a
      out field y = g(1)
      """
    When the program is compiled
    Given the program:
      """
      let g g = g(1)
      out field y = g(1)
      """
    When the program is compiled
    Then compilation fails with "`g` is recursive (g → g)"

  # Handbook §07: inside the block a bare name is the sibling. A dotted name always names the
  # object's property, in every scope.
  @RD-14
  Scenario Outline: a property named like an object reads as the sibling, and the dotted name as the object
    Given the program:
      """
      object p = text("p") { v = 5 }
      object o = text("o") { <name> = 1, y = <read> }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.y is <value>

    Examples:
      | name | read      | value |
      | p    | p + p.v   | 6     |
      | o    | o + o.o   | 2     |

  @RD-15
  Scenario Outline: a property, a parameter and a binding may take the name of an object built-in
    Given the program:
      """
      let g <name> = <name> + 1
      object o = text("o") { <name> = 2, a = <name>, b = o.<name> }
      out field y = g(10) + (let <name> = 100 in <name>)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.a is 2
    And in frame "f", o.b is 2
    And in frame "f", y is 111

    Examples:
      | name           |
      | constructor    |
      | toString       |
      | valueOf        |
      | hasOwnProperty |
      | __proto__      |

  @RD-15
  Scenario Outline: a dotted read of a property that a plain object inherits is no property
    Given the program:
      """
      object o = text("o") { v = 1 }
      out field y = o.v
      """
    When the program is compiled
    Given the program:
      """
      object o = text("o") { v = 1 }
      out field y = o.<name>
      """
    When the program is compiled
    Then compilation fails with "`o` has no property `<name>`"

    Examples:
      | name           |
      | constructor    |
      | toString       |
      | __proto__      |
      | hasOwnProperty |

  # Handbook §07, step 3: a `let` with parameters keeps the first-order error, an object is not
  # a value, and a builtin is no name. The rule follows the name, in every position a read can
  # sit: an object block, a WHEN condition and value, a `let` body.
  @RD-16
  Scenario Outline: a function with parameters, an object or a builtin is not a value anywhere
    Given the program:
      """
      let g a = a
      object p = text("p") { v = 1 }
      object o = text("o") { w = 1 }
      out field y = 1
      let h = 1
      """
    When the program is compiled
    Given the program:
      """
      let g a = a
      object p = text("p") { v = 1 }
      object o = text("o") { w = 1 }
      out field y = 1
      <use>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | use                          | message                                            |
      | object q = text("q") { u = g } | `g` is a function, so it cannot be used as a value |
      | WHEN g { y = 2 }             | `g` is a function, so it cannot be used as a value |
      | WHEN 1 { y = g }             | `g` is a function, so it cannot be used as a value |
      | let h = g                    | `g` is a function, so it cannot be used as a value |
      | object q = text("q") { u = p } | `p` is an object, so it cannot be used as a value  |
      | WHEN p { y = 2 }             | `p` is an object, so it cannot be used as a value  |
      | WHEN 1 { y = p }             | `p` is an object, so it cannot be used as a value  |
      | let h = p                    | `p` is an object, so it cannot be used as a value  |
      | object q = text("q") { u = sin } | unknown name `sin`                             |
      | WHEN sin { y = 2 }           | unknown name `sin`                                 |
      | WHEN 1 { y = sin }           | unknown name `sin`                                 |
      | let h = sin                  | unknown name `sin`                                 |

  @RD-16
  Scenario: an object block reads its own object's bare name as the object, which is no value
    Given the program:
      """
      object o = text("o") { v = 1, w = o.v }
      """
    When the program is compiled
    Given the program:
      """
      object o = text("o") { v = 1, w = o }
      """
    When the program is compiled
    Then compilation fails with "`o` is an object, so it cannot be used as a value"

  # Handbook §07, step 1: a local shadows everything else.
  @RD-17
  Scenario Outline: a binding shadows a field, a zero-parameter let and an object
    Given the program:
      """
      out field a = 1
      let g = 2
      object o = text("o") { v = 3 }
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | expression                | value |
      | let a = 50 in a + a       | 100   |
      | let g = 50 in g + g()     | 52    |
      | let o = 50 in o + o.v     | 53    |
