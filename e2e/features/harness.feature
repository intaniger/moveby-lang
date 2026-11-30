Feature: Harness — no check passes on nothing

  # Every scenario here must fail, with the message on its `Fails with:` line.
  # `e2e/scripts/expected-failures.mjs` runs each one in its own process and demands that.

  Background:
    Given the program:
      """
      state { a }
      static input { k }
      out field y = a + k
      object o = text("o") { v = 1 }
      """

  @HARN-01 @must-fail
  Scenario: initialise before compile
    Fails with: no compiled program

    When the program is initialised

  @HARN-01 @must-fail
  Scenario: draw before initialise
    Fails with: no instance

    When the program is compiled
    And frame "f" is drawn

  @HARN-02 @must-fail
  Scenario: a step after a failed compile names the diagnostics
    Fails with: compilation failed

    Given the program:
      """
      out field y = nope
      """
    When the program is compiled
    And the program is initialised

  @HARN-02 @must-fail
  Scenario: a step after a failed init names the code
    Fails with: initialisation failed: static_input_missing

    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | a | 1 |

  @HARN-03 @must-fail
  Scenario: a misspelled static input
    Fails with: is not a declared static input

    When the program is compiled
    And the program is initialised with static input:
      | kk | 1 |

  @HARN-03 @must-fail
  Scenario: a misspelled state field
    Fails with: is not a declared state field

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | aa | 1 |

  @HARN-04 @must-fail
  Scenario: a state table that leaves out a declared field
    Fails with: leaves out the declared field

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn

  @HARN-05 @must-fail
  Scenario: a check on a frame that no step drew
    Fails with: no frame "g" was drawn

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then in frame "g", y is 2

  @HARN-06 @must-fail
  Scenario: expect a compile failure from a good program
    Fails with: compilation did not fail

    When the program is compiled
    Then compilation fails with "anything"

  @HARN-06 @must-fail
  Scenario: expect an init failure from a good init
    Fails with: initialisation did not fail

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    Then initialisation fails with code "static_input_missing"

  @HARN-07 @must-fail
  Scenario: a compile failure that nothing checks
    Fails with: a failure was never checked

    Given the program:
      """
      out field y = nope
      """
    When the program is compiled

  @HARN-07 @must-fail
  Scenario: an init failure that nothing checks
    Fails with: a failure was never checked

    When the program is compiled
    And the program is initialised

  @HARN-08 @must-fail
  Scenario: a table that names one field twice
    Fails with: names `a` twice

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
      | a | 2 |

  @HARN-09 @must-fail
  Scenario: an empty expected message
    Fails with: the expected text is empty

    Given the program:
      """
      out field y = nope
      """
    When the program is compiled
    Then compilation fails with ""

  @HARN-09 @must-fail
  Scenario: an empty expected code
    Fails with: the expected text is empty

    When the program is compiled
    And the program is initialised
    Then initialisation fails with code ""

  @HARN-10 @must-fail
  Scenario: about NaN
    Fails with: Use `is`

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | NaN |
    Then in frame "f", y is about NaN

  @HARN-11 @must-fail
  Scenario: one frame name drawn twice
    Fails with: is already drawn

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    And frame "f" is drawn with state:
      | a | 2 |

  @HARN-12 @must-fail
  Scenario: a frame compared with itself
    Fails with: proves nothing

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then frames "f" and "f" are equal

  @HARN-13 @must-fail
  Scenario: absence inside an object that does not exist
    Fails with: no object `ob`

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then in frame "f", ob.v is absent

  # The negative controls: each Then sentence, given a wrong expectation.

  @HARN-14 @must-fail
  Scenario: is, with a wrong number
    Fails with: y is 2, expected 3

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then in frame "f", y is 3

  @HARN-14 @must-fail
  Scenario: is, with a number where the frame holds a string
    Fails with: o.$kind is "o"

    Given the program:
      """
      object o = o(1) { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.$kind is 0

  @HARN-14 @must-fail
  Scenario: is, with a shorter list
    Fails with: o.$args is [1, 2], expected [1]

    Given the program:
      """
      object o = o(1, 2) { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.$args is [1]

  @HARN-14 @must-fail
  Scenario: is 0, where the frame holds -0
    Fails with: y is -0, expected 0

    Given the program:
      """
      out field y = -0
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 0

  @HARN-14 @must-fail
  Scenario: is, on a path that the frame does not hold
    Fails with: has no constructor

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then in frame "f", constructor is 0

  @HARN-15 @must-fail
  Scenario: about, just outside half a unit of the last digit
    Fails with: expected about 2.01

    Given the program:
      """
      out field y = 2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is about 2.01

  @HARN-16 @must-fail
  Scenario: absent, on a key that the frame holds
    Fails with: o.v is present

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then in frame "f", o.v is absent

  @HARN-17 @must-fail
  Scenario: equal, on two frames that differ in one value
    Fails with: "g" is

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    And frame "g" is drawn with state:
      | a | 2 |
    Then frames "f" and "g" are equal

  @HARN-18 @must-fail
  Scenario: a compile failure with another message
    Fails with: no diagnostic contains

    Given the program:
      """
      out field y = nope
      """
    When the program is compiled
    Then compilation fails with "unknown name `other`"

  @HARN-19 @must-fail
  Scenario: an init failure with another code
    Fails with: static_input_missing

    When the program is compiled
    And the program is initialised
    Then initialisation fails with code "another_code"

  # The totals sentence. Each of its three numbers is compared on its own. `y` and `o.v` each
  # have 1 run, 0 skips and 0 calls after the frame below.

  @HARN-20 @must-fail
  Scenario: totals, with a wrong number of runs
    Fails with: y has 1 runs, 0 skips and 0 calls, expected 2, 0 and 0

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then y has 2 runs, 0 skips and 0 calls

  @HARN-20 @must-fail
  Scenario: totals, with a wrong number of skips
    Fails with: y has 1 runs, 0 skips and 0 calls, expected 1, 1 and 0

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then y has 1 run, 1 skip and 0 calls

  @HARN-20 @must-fail
  Scenario: totals, with a wrong number of calls
    Fails with: y has 1 runs, 0 skips and 0 calls, expected 1, 0 and 1

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then y has 1 run, 0 skips and 1 call

  # A presence beside the absence: `o.v` is a leaf and reads its totals; `o.$kind` is not a
  # leaf, and the sentence refuses it.
  @HARN-20 @must-fail
  Scenario: totals, on a path that is not a leaf
    Fails with: stats has no o.$kind

    When the program is compiled
    And the program is initialised with static input:
      | k | 1 |
    And frame "f" is drawn with state:
      | a | 1 |
    Then o.v has 1 run, 0 skips and 0 calls
    And o.$kind has 0 runs, 0 skips and 0 calls
