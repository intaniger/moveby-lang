Feature: Outputs — a program states its results by name

  @OUT-01
  Scenario: a constant output
    Given the program:
      """
      out field total = 2 + 3 * 4
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", total is 14

  @OUT-02
  Scenario: several fields sit side by side at the top level of one frame
    Given the program:
      """
      out field first = 1
      out field second = 2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", first is 1
    And in frame "f", second is 2

  @OUT-03
  Scenario: an object is a record of its properties
    Given the program:
      """
      object tree = text("tree") { x = 4, y = 0, z = 20 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", tree.x is 4
    And in frame "f", tree.y is 0
    And in frame "f", tree.z is 20

  @OUT-04
  Scenario: a property does not appear at the top level
    Given the program:
      """
      object tree = text("tree") { x = 4 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", tree.x is 4
    And in frame "f", x is absent

  @OUT-05
  Scenario: inputs and functions are not outputs
    Given the program:
      """
      state { s }
      static input { k }
      let helper = 1
      let twice a = a + a
      out field y = twice(helper) + s + k
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 10 |
    And frame "f" is drawn with state:
      | s | 100 |
    Then in frame "f", y is 112
    And in frame "f", s is absent
    And in frame "f", k is absent
    And in frame "f", helper is absent
    And in frame "f", twice is absent

  @OUT-06
  Scenario: a field carries no kind and no arguments
    Given the program:
      """
      out field y = 1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 1
    And in frame "f", y.$kind is absent
    And in frame "f", y.$args is absent

  @OUT-07
  Scenario: a frame holds no key that the program did not declare
    Given the program:
      """
      object o = text("o") { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.v is 1
    And in frame "f", constructor is absent
    And in frame "f", toString is absent
    And in frame "f", o.constructor is absent
    And in frame "f", o.hasOwnProperty is absent

  @OUT-08
  Scenario Outline: an output may take the name of an object built-in
    Given the program:
      """
      out field <name> = 3
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", <name> is 3

    Examples:
      | name           |
      | constructor    |
      | toString       |
      | valueOf        |
      | hasOwnProperty |
      | prototype      |

  @OUT-09
  Scenario: an output named __proto__ appears in the frame
    Given the program:
      """
      out field __proto__ = 1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", __proto__ is 1

  @OUT-10
  Scenario: a property named __proto__ appears in its object
    Given the program:
      """
      object o = text("o") { __proto__ = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.__proto__ is 1

  @OUT-11
  Scenario Outline: lowercase `when` and names that start like a keyword are ordinary names
    Given the program:
      """
      out field <name> = 3
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", <name> is 3

    Examples:
      | name   |
      | when   |
      | inx    |
      | lets   |
      | iff    |
      | states |
      | _x     |
      | a2     |

  @OBJ-01
  Scenario Outline: a call kind gives $kind as the call name and $args as its literals
    Given the program:
      """
      object o = <kind> { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.$kind is <name>
    And in frame "f", o.$args is <args>

    Examples:
      | kind                   | name   | args                |
      | text("HELLO")          | "text" | ["HELLO"]           |
      | text('single')         | "text" | ["single"]          |
      | cell(17)               | "cell" | [17]                |
      | cell(007)              | "cell" | [7]                 |
      | cell(0.1)              | "cell" | [0.1]               |
      | cell(16777217)         | "cell" | [16777216]          |
      | grid(1, "a", 2.5, 'b') | "grid" | [1, "a", 2.5, "b"]  |
      | text("")               | "text" | [""]                |

  @OBJ-02
  Scenario Outline: a string argument is carried with its content
    Given the program:
      """
      object o = text(<source>) { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.$args is <args>

    Examples:
      | source           | args               |
      | "สวัสดี 🎉"        | ["สวัสดี 🎉"]         |
      | "a, b ] c"       | ["a, b ] c"]       |
      | "http://x /* y" | ["http://x /* y"]  |
      | "say 'hi'"       | ["say 'hi'"]       |
      | 'say "hi"'       | ["say \"hi\""]     |
      | " padded "       | [" padded "]       |

  # The handbook does not say what a backslash does inside a kind string. Today the lexer's
  # value converter reads it as an escape. This pins that behaviour until the owner decides.
  @OBJ-03
  Scenario Outline: a backslash in a kind string is read as an escape
    Given the program:
      """
      object o = text(<source>) { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.$args is <args>

    Examples:
      | source     | args       |
      | "a\\\\b"   | ["a\\\\b"] |
      | "a\\nb"    | ["a\\nb"]   |
      | "C:\\temp" | ["C:\\temp"] |

  @OBJ-04
  Scenario: a name kind gives $kind as the static input's value and no $args
    Given the program:
      """
      static input { tree }
      object o = tree { v = 1 }
      """
    When the program is compiled
    And the program is initialised with static input:
      | tree | 17 |
    And frame "f" is drawn
    Then in frame "f", o.$kind is 17
    And in frame "f", o.$args is absent

  @OBJ-05
  Scenario Outline: the $kind of a name kind is rounded and carried as any f32
    Given the program:
      """
      static input { tree }
      object o = tree { v = tree }
      """
    When the program is compiled
    And the program is initialised with static input:
      | tree | <given> |
    And frame "f" is drawn
    Then in frame "f", o.$kind is <seen>
    And in frame "f", o.v is <seen>

    Examples:
      | given     | seen      |
      | 0         | 0         |
      | -0        | -0        |
      | -3        | -3        |
      | 16777217  | 16777216  |
      | 0.1       | 0.1       |
      | NaN       | NaN       |
      | Infinity  | Infinity  |

  @OBJ-06
  Scenario: two objects can share one static kind
    Given the program:
      """
      static input { tree }
      object a = tree { v = 1 }
      object b = tree { v = 2 }
      """
    When the program is compiled
    And the program is initialised with static input:
      | tree | 5 |
    And frame "f" is drawn
    Then in frame "f", a.$kind is 5
    And in frame "f", b.$kind is 5
    And in frame "f", a.v is 1
    And in frame "f", b.v is 2

  @OBJ-07
  Scenario: the call name is not checked, so it may repeat a builtin or a function name
    Given the program:
      """
      let text = 5
      object a = sin(1) { v = text }
      object b = text(2) { v = 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", a.$kind is "sin"
    And in frame "f", a.v is 5
    And in frame "f", b.$kind is "text"

  # Handbook §03: fields at the top level, beside the objects, and in each object its
  # properties with `$kind` and `$args`. The two frames are equal only when the first holds
  # no key for an input, a function, a binding or a WHEN, under any name.
  @OUT-12
  Scenario: a frame holds the declared outputs and nothing else
    Given the program:
      """
      state { s }
      static input { k }
      let g a = a + k
      let h = s
      out field y = g(h)
      object o = text("o", 2) { p = y + 1, q = let t = 3 in t }
      WHEN s > 0 { o.q = 4 }
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 10 |
    And frame "full" is drawn with state:
      | s | 1 |
    Given the program:
      """
      out field y = 11
      object o = text("o", 2) { p = 12, q = 4 }
      """
    When the program is compiled
    And the program is initialised
    And frame "plain" is drawn
    Then frames "full" and "plain" are equal

  @OUT-13
  Scenario Outline: an object may take the name of an object built-in
    Given the program:
      """
      object <name> = text("t") { v = 3 }
      out field y = <name>.v + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", <name>.v is 3
    And in frame "f", <name>.$kind is "text"
    And in frame "f", y is 4

    Examples:
      | name           |
      | constructor    |
      | toString       |
      | valueOf        |
      | hasOwnProperty |
      | __proto__      |

  @OBJ-08
  Scenario Outline: a kind may take the name of an object built-in
    Given the program:
      """
      static input { constructor }
      object a = <kind> { v = 1 }
      """
    When the program is compiled
    And the program is initialised with static input:
      | constructor | 4 |
    And frame "f" is drawn
    Then in frame "f", a.$kind is <seen>
    And in frame "f", a.v is 1

    Examples:
      | kind           | seen          |
      | constructor    | 4             |
      | constructor(1) | "constructor" |
      | toString(1)    | "toString"    |
      | __proto__(1)   | "__proto__"   |

  # A bare kind is checked against the declared static inputs only, never against a name that
  # a plain object inherits.
  @OBJ-09
  Scenario Outline: a bare kind with the name of an undeclared object built-in is refused
    Given the program:
      """
      static input { tree }
      object o = tree { v = 1 }
      """
    When the program is compiled
    Given the program:
      """
      static input { tree }
      object o = <kind> { v = 1 }
      """
    When the program is compiled
    Then compilation fails with "`<kind>` is not a declared static input"

    Examples:
      | kind           |
      | constructor    |
      | toString       |
      | hasOwnProperty |

  # Handbook §01: the call kind's arguments "are carried literally into the result". A line
  # break is part of a STRING terminal, so it is carried too.
  @OBJ-10
  Scenario: a kind string that holds a line break carries it
    Given the program:
      """
      object o = text("two
      lines") { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.$args is ["two\nlines"]

  # Handbook §03: the numbers of `$args` are rounded to f32. The smallest f32 above zero is
  # 2^-149, and a decimal below half of it rounds to zero. Above the range, see NUM-02.
  @OBJ-11
  Scenario Outline: a kind number at the small end of f32 is rounded like any literal
    Given the program:
      """
      object o = cell(<written>) { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.$args is [<seen>]

    Examples:
      | written                                                | seen                   |
      | 0.000000000000000000000000000000000000000000001        | 1.401298464324817e-45  |
      | 0.00000000000000000000000000000000000000000000000001   | 0                      |
      | 340282346638528859811704183484516925440                | 3.4028234663852886e38  |

  # The handbook does not say what a literal above the f32 range gives (owner question 3).
  # Today a kind argument gives an infinity, like NUM-02.
  @OBJ-12
  Scenario: a kind number above the f32 range is an infinity
    Given the program:
      """
      object o = cell(400000000000000000000000000000000000000) { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.$args is [Infinity]
