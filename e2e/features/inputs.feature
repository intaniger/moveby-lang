Feature: Inputs — the dynamic inputs of each frame, and the using inputs of init

  @IN-01
  Scenario: a dynamic table binds by name, whatever the order of its rows
    Given the program:
      """
      dynamic { a, b, c }
      out field y = 100a + 10b + c
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | c | 3 |
      | a | 1 |
      | b | 2 |
    Then in frame "f", y is 123

  @IN-02
  Scenario: a using input is read beside the dynamic inputs, and neither takes the other's slot
    Given the program:
      """
      dynamic { a, b }
      using { j, k }
      out field y = 1000a + 100b + 10j + k
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 4 |
      | j | 3 |
    And frame "f" is drawn with dynamic:
      | a | 1 |
      | b | 2 |
    Then in frame "f", y is 1234

  @IN-03
  Scenario: a program with using inputs and no dynamic input
    Given the program:
      """
      using { k }
      out field y = k + 1
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 4 |
    And frame "f" is drawn
    Then in frame "f", y is 5

  @IN-04
  Scenario Outline: a dynamic value is read as the nearest f32
    Given the program:
      """
      dynamic { s }
      out field y = s
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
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
  Scenario Outline: every declared using input needs a value at init
    Given the program:
      """
      using { j, k }
      out field y = 1
      """
    When the program is compiled
    And the program is initialised with using:
      | <given> | 1 |
    Then initialisation fails with code "using_missing"

    Examples:
      | given |
      | j     |
      | k     |

  @IN-06
  Scenario: init with no value at all fails
    Given the program:
      """
      using { k }
      out field y = k
      """
    When the program is compiled
    And the program is initialised
    Then initialisation fails with code "using_missing"

  @IN-07
  Scenario: a declared using input that nothing reads still needs a value
    Given the program:
      """
      using { unused }
      out field y = 1
      """
    When the program is compiled
    And the program is initialised
    Then initialisation fails with code "using_missing"

  @IN-08
  Scenario: an instance keeps its using values across frames
    Given the program:
      """
      dynamic { s }
      using { k }
      out field y = s + k
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 100 |
    And frame "a" is drawn with dynamic:
      | s | 1 |
    And frame "b" is drawn with dynamic:
      | s | 2 |
    Then in frame "a", y is 101
    And in frame "b", y is 102

  @IN-09
  Scenario: a second init takes its own using values and leaves old frames alone
    Given the program:
      """
      using { k }
      out field y = k
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 1 |
    And frame "first" is drawn
    And the program is initialised with using:
      | k | 2 |
    And frame "second" is drawn
    Then in frame "first", y is 1
    And in frame "second", y is 2

  @IN-10
  Scenario Outline: a dynamic input may take the name of an object built-in
    Given the program:
      """
      dynamic { <name> }
      out field y = <name>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | <name> | 3 |
    Then in frame "f", y is 3

    Examples:
      | name           |
      | constructor    |
      | toString       |
      | __proto__      |
      | hasOwnProperty |

  @IN-11
  Scenario Outline: a supplied using input may take the name of an object built-in
    Given the program:
      """
      using { <name> }
      out field y = <name>
      """
    When the program is compiled
    And the program is initialised with using:
      | <name> | 3 |
    And frame "f" is drawn
    Then in frame "f", y is 3

    Examples:
      | name        |
      | constructor |
      | toString    |
      | __proto__   |

  @IN-12
  Scenario Outline: a missing using input with the name of an object built-in is reported
    Given the program:
      """
      using { <name> }
      out field y = <name>
      """
    When the program is compiled
    And the program is initialised
    Then initialisation fails with code "using_missing"

    Examples:
      | name        |
      | constructor |
      | toString    |
      | __proto__   |

  @IN-13
  Scenario Outline: an input declaration is a non-empty list with commas between its names
    Given the program:
      """
      dynamic { a, b }
      using { c, d }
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
      | dynamic { }              | Expecting            |
      | dynamic { a, }           | Expecting            |
      | dynamic { a b }          | Expecting            |
      | dynamic { 1 }            | Expecting            |
      | dynamic { camera { } }   | Expecting            |
      | dynamic { camera { x }   | Expecting            |
      | dynamic { camera { x y } } | Expecting          |
      | state a                | Expecting            |
      | dynamic { a, b           | Expecting            |
      | dynamic { a; b }         | unexpected character |
      | dynamic { a } { b }      | Expecting            |
      | using { }       | Expecting            |
      | using { a, }    | Expecting            |
      | using a                | Expecting            |
      | using { c d }   | Expecting            |
      | using { atlas { tree, oak | Expecting          |
      | static { a }           | Expecting            |
      | input { a }            | Expecting            |
      | input static { a }     | Expecting            |

  # Handbook §02 with §10: the runtime holds every value as an f32, a using value too.
  @IN-14
  Scenario Outline: a using value is read as the nearest f32
    Given the program:
      """
      using { k }
      out field y = k
      """
    When the program is compiled
    And the program is initialised with using:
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
      using { j, k }
      out field y = j + k
      """
    When the program is compiled
    And the program is initialised with using:
      | j | 1 |
    Then initialisation fails with code "using_missing"
    When the program is initialised with using:
      | j | 1 |
      | k | 2 |
    And frame "f" is drawn
    Then in frame "f", y is 3

  # The rename of 2026-12-01 (inputs-rename.md): `dynamic` and `using` declare the two input
  # kinds, the old spellings declare nothing, and their words are ordinary names. That a
  # reserved word is no name in any of the fourteen slots is DIAG-08, which carries the two
  # new words beside the rest.

  @IN-16
  Scenario: the old spellings declare nothing, the new words declare beside them
    Given the program:
      """
      dynamic { a }
      using { b }
      out field y = a + b
      """
    When the program is compiled
    Given the program:
      """
      state { a }
      out field y = a
      """
    When the program is compiled
    Then compilation fails with "Expecting token of type 'EOF'"
    Given the program:
      """
      static input { a }
      out field y = a
      """
    When the program is compiled
    Then compilation fails with "Expecting token of type 'EOF'"
    Given the program:
      """
      using input { a }
      out field y = a
      """
    When the program is compiled
    Then compilation fails with "Expecting token of type '{'"

  @IN-17
  Scenario: `state` is an ordinary name
    Given the program:
      """
      dynamic { state }
      out field y = state + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | state | 2 |
    Then in frame "f", y is 3

  @IN-17
  Scenario: `static` names a function and reads beside an output
    Given the program:
      """
      let static a = a * 2
      out field y = static(3)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 6

  @IN-17
  Scenario: `input` names a using input and reads beside an object
    Given the program:
      """
      using { input }
      object frame = text("i") { x = input }
      """
    When the program is compiled
    And the program is initialised with using:
      | input | 4 |
    And frame "f" is drawn
    Then in frame "f", frame.x is 4
    And in frame "f", frame.$kind is 0

  @IN-18
  Scenario: a second declaration of one kind is the collect stage's refusal
    Given the program:
      """
      dynamic { a }
      out field y = a
      """
    When the program is compiled
    Given the program:
      """
      dynamic { a }
      dynamic { b }
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "more than one `dynamic` declaration"
    Given the program:
      """
      using { a }
      using { b }
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "more than one `using` declaration"

  # The frame carries the outputs only: an input is a slot of the record, never a key (§03).
  @IN-19
  Scenario: an input's name is not a key of the frame
    Given the program:
      """
      dynamic { k }
      out field y = k + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | k | 4 |
    Then in frame "f", y is 5
    And in frame "f", k is absent

  # The record of `evaluate` is the dynamic inputs, then the using inputs, then the snapshot
  # slots of `delta`. The step first evaluates the full width, which must give a frame.
  @IN-22
  Scenario: evaluate on a record that is too short gives input_too_short
    Given the program:
      """
      dynamic { t }
      using { k }
      out field y = t + k
      WHEN t > 1 { y = delta t }
      """
    When the program is compiled
    Then evaluate on a record of 0 numbers fails with code "input_too_short"
    And evaluate on a record of 1 number fails with code "input_too_short"
    And evaluate on a record of 2 numbers fails with code "input_too_short"
