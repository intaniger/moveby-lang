Feature: Bindings — let … in, named functions and the first-order rule

  @LET-01
  Scenario Outline: a binding names a value for its body
    Given the program:
      """
      state { x }
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | x | 10 |
    Then in frame "f", y is <value>

    Examples:
      | expression                                  | value |
      | let a = 2 in a                              | 2     |
      | let a = 2 in a a                            | 4     |
      | let a = 1 in let b = 2 in 10a + b           | 12    |
      | let a = 1 in let a = 2 in a                 | 2     |
      | let a = 1 in let a = a + 1 in a             | 2     |
      | let x = 1 in x                              | 1     |
      | let x = x + 1 in x                          | 11    |
      | let y = 3 in y                              | 3     |
      | let a = let b = 2 in b in a + 1             | 3     |
      | (let a = 1 in a) + (let b = 2 in b)         | 3     |
      | let a = x in let b = a in let c = b in c    | 10    |

  @LET-02
  Scenario: a binding ends where its body ends
    Given the program:
      """
      state { x }
      out field y = (let x = 1 in x) + x
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | x | 10 |
    Then in frame "f", y is 11

  @LET-03
  Scenario: a bound name is unknown after its body
    Given the program:
      """
      out field y = (let a = 1 in a) + a
      """
    When the program is compiled
    Then compilation fails with "unknown name `a`"

  @LET-04
  Scenario: a binding does not reach another output
    Given the program:
      """
      out field a = let hidden = 1 in hidden
      out field b = hidden
      """
    When the program is compiled
    Then compilation fails with "unknown name `hidden`"

  @LET-05
  Scenario Outline: a binding has a name, a value, `in` and a body
    Given the program:
      """
      out field y = let a = 1 in a
      """
    When the program is compiled
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | expression           |
      | let a = 1 a          |
      | let a in a           |
      | let = 1 in 1         |
      | let a = in a         |
      | let a = 1 in         |
      | let 1 = 1 in 1       |
      | let a b = 1 in a     |
      | let a = 1, b = 2 in a |
      | 1 + let a = 1 in a   |

  @FN-01
  Scenario Outline: a call passes its arguments by position
    Given the program:
      """
      <program>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | program                                                                 | value |
      | let g a = a out field y = g(5)                                          | 5     |
      | let g a b = 10a + b out field y = g(1, 2)                               | 12    |
      | let g a b c = 100a + 10b + c out field y = g(1, 2, 3)                   | 123   |
      | let g a b = a - b out field y = g(g(10, 1), g(5, 3))                    | 7     |
      | let g a = a + 1 let h a = g(g(a)) out field y = h(0)                    | 2     |
      | out field y = h(1) let h a = g(a) + 1 let g a = a * 10                  | 11    |
      | let g a = let b = a + 1 in b b out field y = g(2) + g(3)                | 25    |
      | let g a = a out field y = let b = 7 in g(1) + b                         | 8     |
      | let k a = a let g b c = k(b) + c out field y = let d = 1 in g(d, 2) + d | 4     |

  @FN-02
  Scenario: a parameter shadows a state field, a static input and a field
    Given the program:
      """
      state { s }
      static input { k }
      out field a = 100
      let g s k a = s + k + a
      out field y = g(1, 2, 3)
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 100 |
    And frame "f" is drawn with state:
      | s | 100 |
    Then in frame "f", y is 6

  @FN-03
  Scenario: a function body reads the inputs and the outputs by name
    Given the program:
      """
      state { s }
      static input { k }
      out field base = 1
      let g = s + k + base
      out field y = g
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 10 |
    And frame "f" is drawn with state:
      | s | 100 |
    Then in frame "f", y is 111

  @FN-04
  Scenario Outline: a function is never a value
    Given the program:
      """
      let g a = a
      <rest>
      """
    When the program is compiled
    Then compilation fails with "`g` is a function, so it cannot be used as a value"

    Examples:
      | rest                         |
      | out field y = g              |
      | out field y = g + 1          |
      | out field y = 2g             |
      | out field y = max(g, 1)      |
      | out field y = g(g)           |
      | out field y = let h = g in 1 |

  @FN-05
  Scenario Outline: only a declared function can be called
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | program                                                    | message                          |
      | out field y = q(1)                                         | unknown function `q`             |
      | state { a } out field y = a(1)                             | `a` is a number, not a function  |
      | static input { k } out field y = k(1)                      | `k` is a number, not a function  |
      | let g a = a(1) out field y = g(1)                          | `a` is a number, not a function  |
      | out field y = let a = 1 in a(1)                            | `a` is a number, not a function  |
      | out field a = 1 out field y = a(1)                         | `a` is an output, not a function |
      | object o = text("o") { a = 1, b = a(1) }                   | `a` is a property, not a function |
      | object o = text("o") { a = 1 } out field y = o(1)          | `o` is an object, not a function |
      | object o = text("o") { v = 1 } out field y = 1 WHEN 1 { y = v(1) } | unknown function `v` |

  @FN-06
  Scenario Outline: a user function takes exactly its parameters
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | program                                   | message                        |
      | let g a = a out field y = g()             | `g` takes 1 argument(s), got 0 |
      | let g a = a out field y = g(1, 2)         | `g` takes 1 argument(s), got 2 |
      | let g = 1 out field y = g(1)              | `g` takes 0 argument(s), got 1 |
      | let g a b = a out field y = g(1)          | `g` takes 2 argument(s), got 1 |

  @FN-07
  Scenario Outline: a function with the name of an object built-in can be called
    Given the program:
      """
      let <name> = 1
      out field y = <name>()
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 1

    Examples:
      | name           |
      | constructor    |
      | toString       |
      | valueOf        |
      | hasOwnProperty |
      | __proto__      |

  @FN-08
  Scenario Outline: a call of an undeclared object built-in name is an unknown function
    Given the program:
      """
      out field y = <name>()
      """
    When the program is compiled
    Then compilation fails with "unknown function `<name>`"

    Examples:
      | name        |
      | constructor |
      | toString    |

  @FN-09
  Scenario: a zero-parameter function with the name of an object built-in reads by name
    Given the program:
      """
      let constructor = 4
      out field y = constructor
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 4

  @FN-10
  Scenario Outline: a declaration is not a lambda and not curried
    Given the program:
      """
      let g a b = a
      out field y = g(1, 2)
      """
    When the program is compiled
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | program                                 |
      | let g(a) = a out field y = g(1)         |
      | let g a, b = a out field y = g(1, 2)    |
      | let g a = a out field y = g(1)(2) +     |
      | out field y = (a => a)(1)               |

  @FN-11
  Scenario Outline: a declaration has a name, an equals sign and a body
    Given the program:
      """
      let g a = a
      out field y = g(1)
      """
    When the program is compiled
    Given the program:
      """
      <declaration>
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | declaration    |
      | let = 1        |
      | let g          |
      | let g =        |
      | let g a        |
      | let 1 = 1      |
      | let g 1 = 1    |
      | let g a = a in |
      | g a = a        |
