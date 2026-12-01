Feature: Branches — if, then, else

  @BR-01
  Scenario Outline: only the value 0 takes the else arm
    Given the program:
      """
      dynamic { c }
      out field y = if c then 1 else 2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | c | <condition> |
    Then in frame "f", y is <value>

    Examples:
      | condition | value |
      | 0         | 2     |
      | -0        | 2     |
      | 1         | 1     |
      | -1        | 1     |
      | 0.0000001 | 1     |
      | 1e-45     | 1     |
      | NaN       | 1     |
      | Infinity  | 1     |
      | -Infinity | 1     |

  @BR-02
  Scenario Outline: a chain selects one arm by interval
    Given the program:
      """
      dynamic { s }
      out field y = if s < 10 then 1 else if s < 20 then 2 else if s < 30 then 3 else 4
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | s | <s> |
    Then in frame "f", y is <value>

    Examples:
      | s   | value |
      | -Infinity | 1     |
      | -5        | 1     |
      | 9         | 1     |
      | 9.999999  | 1     |
      | 10        | 2     |
      | 10.000001 | 2     |
      | 19        | 2     |
      | 19.999998 | 2     |
      | 20        | 3     |
      | 29        | 3     |
      | 29.999998 | 3     |
      | 30        | 4     |
      | 30.000002 | 4     |
      | Infinity  | 4     |
      | NaN       | 4     |

  @BR-03
  Scenario Outline: a branch can stand wherever an expression stands
    Given the program:
      """
      dynamic { s }
      let g a = a + 1
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | s | 1 |
    Then in frame "f", y is <value>

    Examples:
      | expression                                       | value |
      | if if s then 0 else 1 then 10 else 20            | 20    |
      | (if s then 2 else 3) * 10                        | 20    |
      | 10 + (if s then 2 else 3)                        | 12    |
      | g(if s then 2 else 3)                            | 3     |
      | max(if s then 2 else 3, 1)                       | 2     |
      | if s then if s > 5 then 1 else 2 else 3          | 2     |
      | if s then 1 + 1 else 3                           | 2     |
      | if s then let a = 7 in a else 3                  | 7     |
      | let a = if s then 4 else 5 in a a                | 16    |

  @BR-04
  Scenario: the stack stays right when a branch sits between two operands
    Given the program:
      """
      dynamic { s }
      out field y = 100 - (if s then 1 else 2) - 10 (if s then 3 else 4)
      """
    When the program is compiled
    And the program is initialised
    And frame "taken" is drawn with dynamic:
      | s | 1 |
    And frame "skipped" is drawn with dynamic:
      | s | 0 |
    Then in frame "taken", y is 69
    And in frame "skipped", y is 58

  @BR-05
  Scenario Outline: every if has a then and an else
    Given the program:
      """
      out field y = 1 + (if 1 then 2 else 3)
      """
    When the program is compiled
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | expression                    |
      | if 1 then 2                   |
      | if 1 else 2                   |
      | if then 1 else 2              |
      | 1 + if 1 then 2 else 3        |
      | 2 if 1 then 2 else 3          |
      | if 1 then else 2              |
      | if 1 then 2 else              |
      | if 1 2 else 3                 |
      | then 1 else 2                 |
      | if 1 then 2 else 3 else 4     |
      | if 1 then 2 then 3 else 4     |
