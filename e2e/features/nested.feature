Feature: Nested inputs — groups of keys in `dynamic` and `using`

  A declaration holds members: a bare leaf, or a named group that holds members to any
  depth. A leaf is read by its path, and the host's table names the path.

  @NEST-01
  Scenario: a group's leaves are read by path, each from its own slot
    Given the program:
      """
      dynamic { position, camera { x, y } }
      out field y = 100position + 10camera.x + camera.y
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | position | 4 |
      | camera.x | 5 |
      | camera.y | 6 |
    Then in frame "f", y is 456

  @NEST-02
  Scenario: a path of three levels reads its own leaf
    Given the program:
      """
      dynamic { rig { gimbal { tilt, pan } } }
      out field y = rig.gimbal.tilt - rig.gimbal.pan
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | rig.gimbal.tilt | 9 |
      | rig.gimbal.pan  | 4 |
    Then in frame "f", y is 5

  @NEST-03
  Scenario: delta of a group leaf measures the leaf's own slot
    Given the program:
      """
      dynamic { t, camera { x } }
      out field y = 0
      WHEN t > 0 { y = delta camera.x }
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn with dynamic:
      | t        | 1 |
      | camera.x | 5 |
    And frame "two" is drawn with dynamic:
      | t        | 1 |
      | camera.x | 8 |
    Then in frame "one", y is 0
    And in frame "two", y is 3

  @NEST-04
  Scenario: a group under `using` binds its leaves by path
    Given the program:
      """
      using { atlas { tree } }
      out field y = atlas.tree
      """
    When the program is compiled
    And the program is initialised with using:
      | atlas.tree | 17 |
    And frame "f" is drawn
    Then in frame "f", y is 17

  @NEST-13
  Scenario: init takes one nested object for the using leaves
    Given the program:
      """
      using { atlas { tree, oak } }
      out field y = atlas.tree + atlas.oak
      """
    When the program is compiled
    And the program is initialised with using:
      | atlas.tree | 10 |
      | atlas.oak | 7 |
    And frame "f" is drawn
    Then in frame "f", y is 17

  @NEST-05
  Scenario: a bare group is refused, and the message states the first-order rule
    Given the program:
      """
      dynamic { camera { x, y } }
      out field y = camera.x
      """
    When the program is compiled
    Given the program:
      """
      dynamic { camera { x, y } }
      out field y = camera
      """
    When the program is compiled
    Then compilation fails with "`camera` is a group of inputs, so it cannot be used as a value"

  @NEST-06
  Scenario: a group and an object cannot share one name
    Given the program:
      """
      dynamic { camera { x } }
      object bird = text("S") { v = 1 }
      """
    When the program is compiled
    Given the program:
      """
      dynamic { camera { x } }
      object camera = text("S") { v = 1 }
      """
    When the program is compiled
    Then compilation fails with "`camera` is declared more than once"

  @NEST-07
  Scenario: a path that names no leaf is refused
    Given the program:
      """
      dynamic { camera { x, y } }
      out field y = camera.x
      """
    When the program is compiled
    Given the program:
      """
      dynamic { camera { x, y } }
      out field y = camera.z
      """
    When the program is compiled
    Then compilation fails with "names no leaf of the group"

  @NEST-08
  Scenario: an empty group fails to parse
    Given the program:
      """
      dynamic { camera { } }
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "Expecting"
