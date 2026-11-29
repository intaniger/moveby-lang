Feature: Outputs — a program states its results by name

  Scenario: a constant output
    Given the program:
      """
      out field total = 2 + 3 * 4
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", total is 14
