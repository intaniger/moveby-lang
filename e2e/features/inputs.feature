Feature: Inputs — the state of each frame, and the static inputs of init

  @IN-01
  Scenario: a state table binds by name, whatever the order of its rows
    Given the program:
      """
      state { a, b, c }
      out field y = 100a + 10b + c
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | c | 3 |
      | a | 1 |
      | b | 2 |
    Then in frame "f", y is 123

  @IN-02
  Scenario: a static input is read beside the state, and neither takes the other's slot
    Given the program:
      """
      state { a, b }
      static input { j, k }
      out field y = 1000a + 100b + 10j + k
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 4 |
      | j | 3 |
    And frame "f" is drawn with state:
      | a | 1 |
      | b | 2 |
    Then in frame "f", y is 1234

  @IN-03
  Scenario: a program with static inputs and no state
    Given the program:
      """
      static input { k }
      out field y = k + 1
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 4 |
    And frame "f" is drawn
    Then in frame "f", y is 5

  @IN-04
  Scenario Outline: a state value is read as the nearest f32
    Given the program:
      """
      state { s }
      out field y = s
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | s | <given> |
    Then in frame "f", y is <seen>

    Examples:
      | given     | seen      |
      | 0.1       | 0.1       |
      | 16777217  | 16777216  |
      | -0        | -0        |
      | -5        | -5        |
      | 1e39      | Infinity  |
      | -1e39     | -Infinity |
      | 1e-50     | 0         |
      | 1e-45     | 1.401298464324817e-45 |
      | NaN       | NaN       |
      | Infinity  | Infinity  |

  @IN-05
  Scenario Outline: every declared static input needs a value at init
    Given the program:
      """
      static input { j, k }
      out field y = 1
      """
    When the program is compiled
    And the program is initialised with static input:
      | <given> | 1 |
    Then initialisation fails with code "static_input_missing"

    Examples:
      | given |
      | j     |
      | k     |

  @IN-06
  Scenario: init with no value at all fails
    Given the program:
      """
      static input { k }
      out field y = k
      """
    When the program is compiled
    And the program is initialised
    Then initialisation fails with code "static_input_missing"

  @IN-07
  Scenario: a declared static input that nothing reads still needs a value
    Given the program:
      """
      static input { unused }
      out field y = 1
      """
    When the program is compiled
    And the program is initialised
    Then initialisation fails with code "static_input_missing"

  @IN-08
  Scenario: an instance keeps its static values across frames
    Given the program:
      """
      state { s }
      static input { k }
      out field y = s + k
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 100 |
    And frame "a" is drawn with state:
      | s | 1 |
    And frame "b" is drawn with state:
      | s | 2 |
    Then in frame "a", y is 101
    And in frame "b", y is 102

  @IN-09
  Scenario: a second init takes its own static values and leaves old frames alone
    Given the program:
      """
      static input { k }
      out field y = k
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "first" is drawn
    And the program is initialised with static input:
      | k | 2 |
    And frame "second" is drawn
    Then in frame "first", y is 1
    And in frame "second", y is 2

  @IN-10
  Scenario Outline: a state field may take the name of an object built-in
    Given the program:
      """
      state { <name> }
      out field y = <name>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | <name> | 3 |
    Then in frame "f", y is 3

    Examples:
      | name           |
      | constructor    |
      | toString       |
      | __proto__      |
      | hasOwnProperty |

  @IN-11
  Scenario Outline: a supplied static input may take the name of an object built-in
    Given the program:
      """
      static input { <name> }
      out field y = <name>
      """
    When the program is compiled
    And the program is initialised with static input:
      | <name> | 3 |
    And frame "f" is drawn
    Then in frame "f", y is 3

    Examples:
      | name        |
      | constructor |
      | toString    |
      | __proto__   |

  @IN-12
  Scenario Outline: a missing static input with the name of an object built-in is reported
    Given the program:
      """
      static input { <name> }
      out field y = <name>
      """
    When the program is compiled
    And the program is initialised
    Then initialisation fails with code "static_input_missing"

    Examples:
      | name        |
      | constructor |
      | toString    |
      | __proto__   |

  @IN-13
  Scenario Outline: an input declaration is a non-empty list with commas between its names
    Given the program:
      """
      state { a, b }
      static input { c, d }
      out field y = 1
      """
    When the program is compiled
    Given the program:
      """
      <declaration>
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | declaration            | message              |
      | state { }              | Expecting            |
      | state { a, }           | Expecting            |
      | state { a b }          | Expecting            |
      | state { 1 }            | Expecting            |
      | state a                | Expecting            |
      | state { a, b           | Expecting            |
      | state { a; b }         | unexpected character |
      | state { a } { b }      | Expecting            |
      | static input { }       | Expecting            |
      | static input { a, }    | Expecting            |
      | static input a         | Expecting            |
      | static input { c d }   | Expecting            |
      | static { a }           | Expecting            |
      | input { a }            | Expecting            |
      | input static { a }     | Expecting            |

  # Handbook §02 with §10: the runtime holds every value as an f32, a static value too.
  @IN-14
  Scenario Outline: a static value is read as the nearest f32
    Given the program:
      """
      static input { k }
      out field y = k
      """
    When the program is compiled
    And the program is initialised with static input:
      | k | <given> |
    And frame "f" is drawn
    Then in frame "f", y is <seen>

    Examples:
      | given     | seen                  |
      | 0.1       | 0.1                   |
      | 16777217  | 16777216              |
      | -0        | -0                    |
      | 1e39      | Infinity              |
      | -1e39     | -Infinity             |
      | 1e-50     | 0                     |
      | 1e-45     | 1.401298464324817e-45 |
      | NaN       | NaN                   |
      | -Infinity | -Infinity             |

  # The lifecycle: a refused init leaves the compiled program as it was, so the next init can
  # bind it.
  @IN-15
  Scenario: an init after a refused init binds the program
    Given the program:
      """
      static input { j, k }
      out field y = j + k
      """
    When the program is compiled
    And the program is initialised with static input:
      | j | 1 |
    Then initialisation fails with code "static_input_missing"
    When the program is initialised with static input:
      | j | 1 |
      | k | 2 |
    And frame "f" is drawn
    Then in frame "f", y is 3
