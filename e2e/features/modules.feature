Feature: Modules — `import`, `move` and `using` across files

  # `.claude/tasks/modules.md`. A path in a program names a file of `e2e/files/`; each row has
  # its own files under `e2e/files/mod/`, and its comment shows what they hold.

  # Two files declare one function name. `as` renames one of them in the importing file.
  #   mod/01-a.moveby: let twice x = x * 2
  #   mod/01-b.moveby: let twice x = x * 20
  @MOD-01
  Scenario: an imported function is callable, and as gives it a name of its own
    Given the program:
      """
      import { twice } from "./mod/01-a.moveby"
      import { twice as big } from "./mod/01-b.moveby"
      out field small = twice(3)
      out field large = big(3)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", small is 6
    And in frame "f", large is 60

  # OQ1: directly, through a call, through a bare zero-parameter `let`, or in an arm that never
  # runs. The good twin has a parameter and a binding that share the spelling of an input.
  #   mod/02-direct.moveby: dynamic { k } ; let f x = x + k
  #   mod/02-using.moveby: using { k } ; let f x = x + k
  #   mod/02-call.moveby: dynamic { k } ; let g x = x + k ; let f x = g(x)
  #   mod/02-bare.moveby: dynamic { k } ; let base = k ; let f x = x + base
  #   mod/02-dead.moveby: dynamic { k } ; let f x = if 0 then k else x
  #   mod/02-group.moveby: dynamic { c { k } } ; let f x = x + c.k
  #   mod/02-free.moveby: dynamic { k } ; let f k = k + 1 ; let g x = let k = x in k * 2
  @MOD-02
  Scenario Outline: an import of a function that reads an input is refused
    Given the program:
      """
      import { f, g } from "./mod/02-free.moveby"
      out field y = f(1) + g(3)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 8
    Given the program:
      """
      import { f } from "./mod/<file>.moveby"
      out field y = f(1)
      """
    When the program is compiled
    Then compilation fails with "reads the input `<input>` of `mod/<file>.moveby`, so it cannot be imported"

    Examples:
      | file      | input |
      | 02-direct | k     |
      | 02-using  | k     |
      | 02-call   | k     |
      | 02-bare   | k     |
      | 02-dead   | k     |
      | 02-group  | c.k   |

  # Pinned: the RFC names inputs only (owner question 10). A function of the same file that reads
  # nothing imports.
  #   mod/03-field.moveby: out field o = 1 ; let f x = x + o ; let plain x = x
  #   mod/03-object.moveby: object o = text("o") { v = 1 } ; let f x = x + o.v ; let plain x = x
  @MOD-03
  Scenario Outline: an import of a function that reads an output of its file is refused
    Given the program:
      """
      import { plain } from "./mod/<file>.moveby"
      out field y = plain(1)
      """
    When the program is compiled
    Given the program:
      """
      import { f } from "./mod/<file>.moveby"
      out field y = f(1)
      """
    When the program is compiled
    Then compilation fails with "reads the output `<output>`"

    Examples:
      | file      | output |
      | 03-field  | o      |
      | 03-object | o.v    |

  # Two files each declare `helper`, and the importer declares a third. Each call reaches the
  # helper of its own file. Without its own, the importer has no `helper` to call.
  #   mod/04-a.moveby: let helper x = x + 1 ; let f x = helper(x)
  #   mod/04-b.moveby: let helper x = x * 10 ; let g x = helper(x)
  @MOD-04
  Scenario: a helper of an imported function stays in its file
    Given the program:
      """
      import { f } from "./mod/04-a.moveby"
      import { g } from "./mod/04-b.moveby"
      let helper x = x + 100
      out field y = f(1) + g(1) + helper(0)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 112
    Given the program:
      """
      import { f } from "./mod/04-a.moveby"
      out field y = helper(0)
      """
    When the program is compiled
    Then compilation fails with "unknown function `helper`"

  # The good twin renames the import, so the file keeps its own `f`.
  #   mod/05-a.moveby: let f = 1
  #   mod/05-b.moveby: let f = 2
  @MOD-05
  Scenario Outline: an imported name shares the one namespace of the importing file
    Given the program:
      """
      import { f as g } from "./mod/05-a.moveby"
      let f = 2
      out field y = g * 10 + f
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 12
    Given the program:
      """
      import { f <as> } from "./mod/05-a.moveby"
      <rest>
      out field z = 1
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | as     | rest                                  | message                                            |
      |        | let f = 2                             | `f` is declared more than once                     |
      |        | dynamic { f }                         | `f` is declared more than once                     |
      |        | using { f }                           | `f` is declared more than once                     |
      |        | using { f { x } }                     | `f` is declared more than once                     |
      |        | out field f = 1                       | `f` is declared more than once                     |
      |        | object f = text("f") { v = 1 }        | `f` is declared more than once                     |
      |        | import { f } from "./mod/05-b.moveby" | `f` is declared more than once                     |
      | as sin | let q = 1                             | `sin` is a builtin, so no import can take its name |
      | as pi  | let q = 1                             | `pi` is a constant, so no import can take its name |

  # Pinned: the RFC says `import` brings `let` functions (owner question 11).
  #   mod/06-mid.moveby: import { f } from "./06-leaf.moveby" ; let g = f + 1
  #   mod/06-leaf.moveby: let f = 1
  @MOD-06
  Scenario: a name that a file only imports is not one of its lets
    Given the program:
      """
      import { g } from "./mod/06-mid.moveby"
      out field y = g
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 2
    Given the program:
      """
      import { f } from "./mod/06-mid.moveby"
      out field y = f
      """
    When the program is compiled
    Then compilation fails with "`f` is not a `let` of `mod/06-mid.moveby`"

  #   mod/07-lib.moveby: let f = 1
  @MOD-07
  Scenario Outline: a missing file and a missing name are diagnostics that name them
    Given the program:
      """
      import { f } from "./mod/07-lib.moveby"
      out field y = f
      """
    When the program is compiled
    Given the program:
      """
      <line>
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | line                                       | message                                      |
      | import { f } from "./mod/07-none.moveby"   | `./mod/07-none.moveby` resolves to no file   |
      | move "./mod/07-none.moveby"                | `./mod/07-none.moveby` resolves to no file   |
      | import { nope } from "./mod/07-lib.moveby" | `nope` is not a `let` of `mod/07-lib.moveby` |

  # OQ7. The cycle can run through `import`, through `move`, through one of each, or from a
  # file to itself.
  #   mod/08-a.moveby: import { g } from "./08-b.moveby" ; let f = g
  #   mod/08-b.moveby: import { f } from "./08-a.moveby" ; let g = f
  #   mod/08-c.moveby: move "./08-d.moveby"
  #   mod/08-d.moveby: move "./08-c.moveby"
  #   mod/08-e.moveby: import { f } from "./08-g.moveby" ; out field e = f
  #   mod/08-g.moveby: move "./08-e.moveby" ; let f = 1
  #   mod/08-self.moveby: move "./08-self.moveby"
  #   mod/08-left.moveby: import { base } from "./08-base.moveby" ; let left = base + 1
  #   mod/08-right.moveby: import { base } from "./08-base.moveby" ; let right = base + 2
  #   mod/08-base.moveby: let base = 10
  @MOD-08
  Scenario Outline: a cycle of files is an error, and a diamond is not
    Given the program:
      """
      import { left } from "./mod/08-left.moveby"
      import { right } from "./mod/08-right.moveby"
      out field y = left + right
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 23
    Given the program:
      """
      <line>
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "a cycle of files: <cycle>"

    Examples:
      | line                                  | cycle                                               |
      | import { f } from "./mod/08-a.moveby" | mod/08-a.moveby → mod/08-b.moveby → mod/08-a.moveby |
      | move "./mod/08-c.moveby"              | mod/08-c.moveby → mod/08-d.moveby → mod/08-c.moveby |
      | move "./mod/08-e.moveby"              | mod/08-e.moveby → mod/08-g.moveby → mod/08-e.moveby |
      | move "./mod/08-self.moveby"           | mod/08-self.moveby → mod/08-self.moveby             |

  # The RFC: a diagnostic states the rule and the file.
  #   mod/09-unknown.moveby: let f = nope
  #   mod/09-duplicate.moveby: let f = 1 ; let f = 2
  #   mod/09-syntax.moveby: let f = 1 +
  #   mod/09-moved.moveby: out field o = nope
  #   mod/09-recursive.moveby: let f x = g(x) ; let g x = f(x)
  #   mod/09-good.moveby: let f x = x
  @MOD-09
  Scenario Outline: a fault inside a named file names that file
    Given the program:
      """
      import { f } from "./mod/09-good.moveby"
      out field y = f(1)
      """
    When the program is compiled
    Given the program:
      """
      <line>
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | line                                          | message                                         |
      | import { f } from "./mod/09-unknown.moveby"   | mod/09-unknown.moveby: unknown name `nope`      |
      | import { f } from "./mod/09-duplicate.moveby" | mod/09-duplicate.moveby: duplicate function `f` |
      | import { f } from "./mod/09-syntax.moveby"    | mod/09-syntax.moveby: Expecting                 |
      | move "./mod/09-moved.moveby"                  | mod/09-moved.moveby: unknown name `nope`        |
      | import { f } from "./mod/09-recursive.moveby" | mod/09-recursive.moveby: `f` is recursive       |

  #   mod/10-sub/a.moveby: import { g } from "./b.moveby" ; let f = g
  #   mod/10-sub/b.moveby: let g = 7
  #   mod/10-plain: let h = 2
  @MOD-10
  Scenario: a path is relative to the file that writes it, and takes any extension
    Given the program:
      """
      import { f } from "./mod/10-sub/a.moveby"
      import { h } from "mod/10-plain"
      out field y = f * 10 + h
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 72

  # Without `as` the outputs keep their names. A read before the line and one after it agree.
  #   mod/11-leaf.moveby: out field y = 7 ; object o = text("o") { v = y + 1 }
  @MOD-11
  Scenario: a moved file puts its outputs in the frame, and the parent reads them
    Given the program:
      """
      out field before = y + 1
      move "./mod/11-leaf.moveby"
      out field after = o.v + 2
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", before is 8
    And in frame "f", y is 7
    And in frame "f", o.v is 8
    And in frame "f", o.$kind is 0
    And in frame "f", o.$args is ["o"]
    And in frame "f", after is 10

  # The message names both files for two moves.
  #   mod/12-a.moveby: out field y = 1
  #   mod/12-b.moveby: out field y = 2
  #   mod/12-c.moveby: out field z = 3
  @MOD-12
  Scenario Outline: two equal names from a move are an error
    Given the program:
      """
      move "./mod/12-a.moveby"
      move "./mod/12-c.moveby"
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 1
    And in frame "f", z is 3
    Given the program:
      """
      move "./mod/12-a.moveby"
      <rest>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | rest                           | message                                                          |
      | move "./mod/12-b.moveby"       | `y` is an output of both `mod/12-a.moveby` and `mod/12-b.moveby` |
      | move "./mod/12-a.moveby"       | `y` is an output of both `mod/12-a.moveby` and `mod/12-a.moveby` |
      | out field y = 1                | `y` is declared more than once                                   |
      | let y = 1                      | `y` is declared more than once                                   |
      | dynamic { y }                  | `y` is declared more than once                                   |
      | using { y }                    | `y` is declared more than once                                   |
      | object y = text("y") { v = 1 } | `y` is declared more than once                                   |

  # The root declares more, and in another order. A middle file declares nothing.
  #   mod/13-part.moveby: dynamic { camera { y }, position } ; out field seen = position * 1000 + camera.y
  #   mod/13-mid.moveby: move "./13-part.moveby"
  @MOD-13
  Scenario Outline: a dynamic of a moved file reads the root input of the same path
    Given the program:
      """
      dynamic { extra, position, camera { x, y } }
      move "./mod/<file>.moveby"
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | extra    | 9 |
      | position | 2 |
      | camera.x | 3 |
      | camera.y | 4 |
    Then in frame "f", seen is 2004

    Examples:
      | file    |
      | 13-part |
      | 13-mid  |

  #   mod/14-part.moveby: dynamic { position } ; out field y = position
  @MOD-14
  Scenario Outline: a dynamic that the root does not declare is an error
    Given the program:
      """
      dynamic { position }
      move "./mod/14-part.moveby"
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | position | 6 |
    Then in frame "f", y is 6
    Given the program:
      """
      <declared>
      move "./mod/14-part.moveby"
      """
    When the program is compiled
    Then compilation fails with "`mod/14-part.moveby` declares `dynamic position`, and `input.moveby` declares no `dynamic position`"

    Examples:
      | declared                   |
      | dynamic { other }          |
      | using { position }         |
      | dynamic { position { x } } |
      | let q = 1                  |

  #   mod/15-part.moveby: using { anchor } ; out field y = anchor
  @MOD-15
  Scenario: a move with no with of a file that declares a using input is an error
    Given the program:
      """
      using { anchor }
      move "./mod/15-part.moveby" with { anchor }
      """
    When the program is compiled
    And the program is initialised with using:
      | anchor | 4 |
    And frame "f" is drawn
    Then in frame "f", y is 4
    Given the program:
      """
      using { anchor }
      move "./mod/15-part.moveby"
      """
    When the program is compiled
    Then compilation fails with "declares `using anchor`, and this move does not give it. Write `anchor = …` to set it, or `anchor` to pass"

  # The RFC: a name inside a file never reads a name of the parent.
  #   mod/16-a.moveby: let k = 10 ; let f x = x + k ; out field a = f(1)
  #   mod/16-b.moveby: let k = 20 ; let f x = x + k ; out field b = f(1)
  #   mod/16-c.moveby: out field c = k
  @MOD-16
  Scenario: each file resolves its own names
    Given the program:
      """
      let k = 1
      move "./mod/16-a.moveby"
      move "./mod/16-b.moveby"
      out field own = k
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", a is 11
    And in frame "f", b is 21
    And in frame "f", own is 1
    Given the program:
      """
      let k = 1
      move "./mod/16-c.moveby"
      """
    When the program is compiled
    Then compilation fails with "mod/16-c.moveby: unknown name `k`"

  #   mod/17-a.moveby: dynamic { s } ; out field a = 1 ; WHEN s > 0 { a = 2 }
  @MOD-17
  Scenario: a WHEN of a moved file overrides its own output, and the parent reads the override
    Given the program:
      """
      dynamic { s }
      move "./mod/17-a.moveby"
      out field seen = a * 10
      out field twice = a + a
      """
    When the program is compiled
    And the program is initialised
    And frame "off" is drawn with dynamic:
      | s | 0 |
    And frame "on" is drawn with dynamic:
      | s | 1 |
    Then in frame "off", a is 1
    And in frame "off", seen is 10
    And in frame "off", twice is 2
    And in frame "on", a is 2
    And in frame "on", seen is 20
    And in frame "on", twice is 4

  # Each block measures from the frame it turned on, and starts again after a falling edge.
  #   mod/18-a.moveby: dynamic { position } ; out field a = 0 ; WHEN position > 10 { a = delta position }
  #   mod/18-b.moveby: dynamic { position } ; out field b = 0 ; WHEN position > 20 { b = delta position }
  @MOD-18
  Scenario: each moved delta block keeps its own snapshot
    Given the program:
      """
      dynamic { position }
      move "./mod/18-a.moveby"
      move "./mod/18-b.moveby"
      """
    When the program is compiled
    And the program is initialised
    And frame "f1" is drawn with dynamic:
      | position | 15 |
    And frame "f2" is drawn with dynamic:
      | position | 25 |
    And frame "f3" is drawn with dynamic:
      | position | 32 |
    And frame "f4" is drawn with dynamic:
      | position | 5 |
    And frame "f5" is drawn with dynamic:
      | position | 27 |
    Then in frame "f1", a is 0
    And in frame "f1", b is 0
    And in frame "f2", a is 10
    And in frame "f2", b is 0
    And in frame "f3", a is 17
    And in frame "f3", b is 7
    And in frame "f4", a is 0
    And in frame "f4", b is 0
    And in frame "f5", a is 0
    And in frame "f5", b is 0

  # A root of moves alone is a program. A moved file with no output adds nothing (owner question 17).
  # A program with no output in any file is refused.
  #   mod/19-mid.moveby: move "./19-leaf.moveby"
  #   mod/19-leaf.moveby: out field y = 7
  #   mod/19-empty.moveby: let f = 1
  @MOD-19
  Scenario: the outputs of a program are those of every file it moves
    Given the program:
      """
      move "./mod/19-mid.moveby"
      """
    When the program is compiled
    And the program is initialised
    And frame "moves" is drawn
    Then in frame "moves", y is 7
    Given the program:
      """
      move "./mod/19-empty.moveby"
      out field z = 1
      """
    When the program is compiled
    And the program is initialised
    And frame "empty" is drawn
    And in frame "empty", z is 1
    And in frame "empty", f is absent
    Given the program:
      """
      move "./mod/19-empty.moveby"
      """
    When the program is compiled
    And compilation fails with "a program declares no output"

  #   mod/20-a.moveby: out field a = 1
  @MOD-20
  Scenario: a cycle through a read of a moved output is a recursion
    Given the program:
      """
      move "./mod/20-a.moveby"
      out field b = a + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", b is 2
    Given the program:
      """
      move "./mod/20-a.moveby"
      out field b = c + a
      out field c = b
      """
    When the program is compiled
    Then compilation fails with "`b` is recursive"

  # The result stays two levels deep at any depth of `move`.
  #   mod/21-part.moveby: out field y = 7 ; object o = text("o") { v = 1 }
  #   mod/21-act.moveby: move "./21-part.moveby" as p1
  #   mod/21-mid.moveby: move "./21-part.moveby"
  @MOD-21
  Scenario: a named move puts its name before each key, and an unnamed level adds none
    Given the program:
      """
      move "./mod/21-part.moveby" as a
      out field own = 2
      """
    When the program is compiled
    And the program is initialised
    And frame "one" is drawn
    Then in frame "one", a.y is 7
    And in frame "one", a.o.v is 1
    And in frame "one", own is 2
    And in frame "one", y is absent
    And in frame "one", o is absent
    Given the program:
      """
      move "./mod/21-act.moveby" as act
      out field seen = act.p1.y + 1
      """
    When the program is compiled
    And the program is initialised
    And frame "two" is drawn
    And in frame "two", act.p1.y is 7
    And in frame "two", act.p1.o.v is 1
    And in frame "two", seen is 8
    And in frame "two", y is absent
    Given the program:
      """
      move "./mod/21-mid.moveby" as act
      """
    When the program is compiled
    And the program is initialised
    And frame "mid" is drawn
    And in frame "mid", act.y is 7
    And in frame "mid", act.o.v is 1
    And in frame "mid", y is absent
    Given the program:
      """
      move "./mod/21-act.moveby"
      out field seen = p1.y + 2
      """
    When the program is compiled
    And the program is initialised
    And frame "under" is drawn
    And in frame "under", p1.y is 7
    And in frame "under", seen is 9
    And in frame "under", y is absent

  #   mod/22-part.moveby: using { k } ; object o = text("o") { v = k * 2 }
  @MOD-22
  Scenario: one file moved twice under two names gives two sets of keys
    Given the program:
      """
      move "./mod/22-part.moveby" as a with { k = 1 }
      move "./mod/22-part.moveby" as b with { k = 5 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", a.o.v is 2
    And in frame "f", b.o.v is 10
    And in frame "f", o is absent

  # In a field before the line, in a property, in a WHEN condition and in a WHEN value.
  #   mod/23-part.moveby: object board = text("B") { z = 25 }
  @MOD-23
  Scenario: a parent reads a child property through its path, wherever it reads
    Given the program:
      """
      out field before = a.board.z + 1
      move "./mod/23-part.moveby" as a
      object own = text("o") { v = a.board.z * 2 }
      WHEN a.board.z > 20 { own.v = a.board.z + 30 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", before is 26
    And in frame "f", own.v is 55
    And in frame "f", a.board.z is 25

  #   mod/24-part.moveby: using { u } ; let k = 1 ; object board = text("B") { z = k + u } ; out field f = 2
  @MOD-24
  Scenario Outline: a path reads an output, and nothing else of a moved file
    Given the program:
      """
      move "./mod/24-part.moveby" as a with { u = 1 }
      out field y = a.board.z * 10 + a.f
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 22
    Given the program:
      """
      move "./mod/24-part.moveby" as a with { u = 1 }
      out field y = <read>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | read           | message                                                    |
      | a              | `a` is the name of a move, so it cannot be used as a value |
      | a.board        | `a.board` is an object, so it cannot be used as a value    |
      | a.k            | `a.k` names no output under `a`                            |
      | a.u            | Only outputs cross a file boundary                         |
      | a.nope         | `a.nope` names no output under `a`                         |
      | a.board.nope   | `a.board` has no property `nope`                           |
      | a.board.z.more | `a.board.z.more` names too many levels                     |
      | a()            | `a` is the name of a move, not a function                  |

  # OQ3. The good twin overrides an output of the parent that reads the child.
  # A target of three names does not parse: a WHEN target holds one dot (owner question 18).
  #   mod/25-part.moveby: out field y = 1 ; object o = text("o") { v = 1 }
  @MOD-25
  Scenario Outline: a parent WHEN cannot override an output of a child
    Given the program:
      """
      move "./mod/25-part.moveby" as a
      out field y = a.y
      WHEN 1 { y = 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 2
    And in frame "f", a.y is 1
    Given the program:
      """
      move "./mod/25-part.moveby" <as>
      WHEN 1 { <target> = 2 }
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | as   | target | message                                                           |
      | as a | a.y    | A WHEN names only outputs of its own file                         |
      |      | y      | `y` is an output of `mod/25-part.moveby`, which this file moves   |
      |      | o.v    | `o.v` is an output of `mod/25-part.moveby`, which this file moves |
      | as a | a.o.v  | Expecting                                                         |

  # A move can take the name of a builtin, as an object can.
  #   mod/26-part.moveby: out field y = 1
  #   mod/26-other.moveby: out field z = 1
  #   mod/26-outa.moveby: out field a = 1
  @MOD-26
  Scenario Outline: the names of moves and the names of outputs share one namespace
    Given the program:
      """
      move "./mod/26-part.moveby" as sin
      out field y = sin.y + sin(0)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", sin.y is 1
    And in frame "f", y is 1
    Given the program:
      """
      move "./mod/26-part.moveby" as <name>
      <rest>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | name | rest                              | message                                                                          |
      | a    | out field a = 1                   | `a` is declared more than once                                                   |
      | a    | let a = 1                         | `a` is declared more than once                                                   |
      | a    | dynamic { a }                     | `a` is declared more than once                                                   |
      | a    | using { a }                       | `a` is declared more than once                                                   |
      | a    | object a = text("a") { v = 1 }    | `a` is declared more than once                                                   |
      | a    | move "./mod/26-other.moveby" as a | `a` is both a move of `mod/26-part.moveby` and a move of `mod/26-other.moveby`   |
      | a    | move "./mod/26-outa.moveby"       | `a` is both a move of `mod/26-part.moveby` and an output of `mod/26-outa.moveby` |
      | pi   | let q = 1                         | `pi` is a constant, so it cannot name a move                                     |
      | tau  | let q = 1                         | `tau` is a constant, so it cannot name a move                                    |

  # As an import, an import alias, a move name, a binding, an output behind a path.
  #   mod/27-part.moveby: using { hasOwnProperty } ; out field __proto__ = hasOwnProperty ; object constructor = text("c") { toString = 2 }
  #   mod/27-lib.moveby: let constructor = 1 ; let valueOf = 3
  @MOD-27
  Scenario: a name that a JavaScript object inherits is ordinary in every module slot
    Given the program:
      """
      import { constructor, valueOf as hasOwnProperty } from "./mod/27-lib.moveby"
      move "./mod/27-part.moveby" as __proto__ with { hasOwnProperty = 4 }
      move "./mod/27-part.moveby" as toString with { hasOwnProperty = 5 }
      out field y = constructor + hasOwnProperty * 10 + __proto__.__proto__ * 100 + toString.constructor.toString * 1000
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", __proto__.__proto__ is 4
    And in frame "f", toString.__proto__ is 5
    And in frame "f", __proto__.constructor.toString is 2
    And in frame "f", y is 2431
    And in frame "f", valueOf is absent
    Given the program:
      """
      import { toLocaleString } from "./mod/27-lib.moveby"
      """
    When the program is compiled
    And compilation fails with "`toLocaleString` is not a `let` of `mod/27-lib.moveby`"

  #   mod/28-act.moveby: move "./28-part.moveby" as p
  #   mod/28-part.moveby: object o = text("o") { v = 1 }
  @MOD-28
  Scenario: stats reports a leaf under its full path
    Given the program:
      """
      move "./mod/28-act.moveby" as act
      """
    When the program is compiled
    And the program is initialised
    And frame "a" is drawn
    And frame "b" is drawn
    Then act.p.o.v has 1 run, 1 skip and 0 calls

  @MOD-29
  Scenario: a word that only starts like a new keyword, or differs in case, is free
    Given the program:
      """
      let moved = 1
      let mover = 2
      let without = 4
      let asset = 8
      let within = 16
      let Move = 32
      let WITH = 64
      let As = 128
      out field y = moved + mover + without + asset + within + Move + WITH + As
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 255

  # One part broken at a time from a line that compiles.
  #   mod/30-part.moveby: using { k } ; out field y = k
  @MOD-30
  Scenario Outline: a directive with a broken shape is a parse diagnostic
    Given the program:
      """
      move "./mod/30-part.moveby" as a with { k = 1 }
      """
    When the program is compiled
    Given the program:
      """
      <line>
      out field z = 1
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | line                     | message              |
      | move                     | Expecting            |
      | move mod                 | Expecting            |
      | move "x" as              | Expecting            |
      | move "x" with            | Expecting            |
      | move "x" with { }        | Expecting            |
      | move "x" with { k = }    | Expecting            |
      | move "x" with { k, }     | Expecting            |
      | move "x" with { k j }    | Expecting            |
      | move "x" with { 1 }      | Expecting            |
      | move "x" with { k = 1    | Expecting            |
      | move "x" as a b          | Expecting            |
      | move "x" with { k } as a | Expecting            |
      | import { f as } from "x" | Expecting            |
      | import { as g } from "x" | Expecting            |
      | move 1                   | Expecting            |
      | move "x                  | unexpected character |
      | move "x" as $a           | unexpected character |
      | move "x" as é            | unexpected character |
      | move "x" as 1a           | Expecting            |
      | move "x" with { é = 1 }  | unexpected character |

  # CLAUDE.md §10: arithmetic is bit-exact in f32. `-0` stays `-0`. A literal above the f32
  # range is the infinity, and one below it is zero.
  #   mod/31-part.moveby: using { k } ; out field y = k
  @MOD-31
  Scenario Outline: a value that sets a literal or a constant expression gives the f32 value
    Given the program:
      """
      move "./mod/31-part.moveby" with { k = <value> }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <y>

    Examples:
      | value                                                | y         |
      | 0.1                                                  | 0.1       |
      | 16777217                                             | 16777216  |
      | 0                                                    | 0         |
      | -0                                                   | -0        |
      | 0 / 0                                                | NaN       |
      | 1 / 0                                                | Infinity  |
      | -1 / 0                                               | -Infinity |
      | 1000000000000000000000000000000000000000             | Infinity  |
      | 0.00000000000000000000000000000000000000000000000001 | 0         |

  # The same part, once with a `with` literal and once with the host value of the same text.
  @MOD-32
  Scenario Outline: a literal value and a host value give the same frame
    Given the program:
      """
      move "./mod/31-part.moveby" with { k = <value> }
      """
    When the program is compiled
    And the program is initialised
    And frame "literal" is drawn
    Given the program:
      """
      using { k }
      move "./mod/31-part.moveby" with { k }
      """
    When the program is compiled
    And the program is initialised with using:
      | k | <value> |
    And frame "host" is drawn
    Then frames "literal" and "host" are equal

    Examples:
      | value    |
      | 0.1      |
      | 16777217 |
      | 380.5    |
      | 0        |

  # OQ8. The part starts 75 after its parent in the second move.
  #   mod/33-part.moveby: using { anchor } ; out field y = anchor
  #   mod/33-lib.moveby: let twice x = x * 2
  @MOD-33
  Scenario: a value computes from using inputs, lets that read no dynamic and imports
    Given the program:
      """
      using { start }
      import { twice } from "./mod/33-lib.moveby"
      let gap = 120
      let lane n = start + n * gap
      move "./mod/33-part.moveby" as a with { anchor = lane(3) + 20 }
      move "./mod/33-part.moveby" as b with { anchor = start + 75 }
      move "./mod/33-part.moveby" as c with { anchor = twice(start) }
      move "./mod/33-part.moveby" as d with { anchor = max(start, 8) + (if start > 1 then 1 else 0) }
      """
    When the program is compiled
    And the program is initialised with using:
      | start | 5 |
    And frame "f" is drawn
    Then in frame "f", a.y is 385
    And in frame "f", b.y is 80
    And in frame "f", c.y is 10
    And in frame "f", d.y is 9

  # OQ8. Directly, through a `let`, through a bare `let`, or in an arm that never runs.
  #   mod/34-part.moveby: using { anchor } ; out field y = anchor
  @MOD-34
  Scenario Outline: a value that reads a dynamic is an error that names the input
    Given the program:
      """
      dynamic { position }
      using { start }
      move "./mod/34-part.moveby" with { anchor = start }
      """
    When the program is compiled
    Given the program:
      """
      dynamic { position, camera { x } }
      <let>
      move "./mod/34-part.moveby" with { anchor = <value> }
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | let                       | value                     | message                                                  |
      | let q = 1                 | position                  | the value of `anchor` reads the dynamic input `position` |
      | let q = 1                 | camera.x                  | the value of `anchor` reads the dynamic input `camera.x` |
      | let lane n = position + n | lane(3)                   | calls `lane`, which reads the dynamic input `position`   |
      | let q = position          | q                         | calls `q`, which reads the dynamic input `position`      |
      | let q = 1                 | if 0 then position else q | reads the dynamic input `position`                       |
      | let q = 1                 | delta position            | `delta` is only legal in the value of a WHEN block       |

  # Three levels. The second move passes another input of the root under the name.
  #   mod/35-act.moveby: using { k } ; move "./35-part.moveby" with { k }
  #   mod/35-part.moveby: using { k } ; move "./35-leaf.moveby" with { k }
  #   mod/35-leaf.moveby: using { k } ; out field y = k
  @MOD-35
  Scenario: a bare name passes the value of the parent, one move at a time
    Given the program:
      """
      using { k, j }
      move "./mod/35-act.moveby" as x with { k }
      move "./mod/35-act.moveby" as z with { k = j }
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 6 |
      | j | 9 |
    And frame "f" is drawn
    Then in frame "f", x.y is 6
    And in frame "f", z.y is 9

  # OQ13. The grandchild takes what its own parent passes. A grandchild whose move names
  # nothing takes nothing from above.
  #   mod/36-a.moveby: using { tree } ; out field a = tree
  #   mod/36-b.moveby: using { tree } ; out field b = tree ; move "./36-c.moveby" with { tree }
  #   mod/36-c.moveby: using { tree } ; out field c = tree
  #   mod/36-d.moveby: using { tree } ; out field d = tree ; move "./36-c.moveby"
  @MOD-36
  Scenario: a value reaches only the file that its move names
    Given the program:
      """
      using { tree, oak }
      move "./mod/36-a.moveby" with { tree }
      move "./mod/36-b.moveby" with { tree = oak }
      """
    When the program is compiled
    And the program is initialised with using:
      | tree | 8 |
      | oak  | 9 |
    And frame "f" is drawn
    Then in frame "f", a is 8
    And in frame "f", b is 9
    And in frame "f", c is 9
    Given the program:
      """
      using { tree, oak }
      move "./mod/36-d.moveby" with { tree = oak }
      """
    When the program is compiled
    And compilation fails with "mod/36-d.moveby: `mod/36-c.moveby` declares `using tree`, and this move does not give it"

  # OQ14. Bare and set, part of a group, a group with more keys, one leaf set beside one passed,
  # and a nested group.
  #   mod/37-part.moveby: using { atlas { tree, oak } } ; out field y = atlas.tree * 10 + atlas.oak
  #   mod/37-half.moveby: using { atlas { oak } } ; out field h = atlas.oak
  #   mod/37-deep.moveby: using { a { b { c }, d } } ; out field n = a.b.c * 10 + a.d
  @MOD-37
  Scenario: a group passes, or sets, each leaf that the moved file declares
    Given the program:
      """
      using { atlas { tree, oak }, forest { tree, oak, pine }, f { b { c }, d } }
      move "./mod/37-part.moveby" as p with { atlas }
      move "./mod/37-part.moveby" as q with { atlas = forest }
      move "./mod/37-half.moveby" as h with { atlas }
      move "./mod/37-part.moveby" as r with { atlas.tree = forest.pine, atlas.oak }
      move "./mod/37-deep.moveby" as n with { a = f }
      """
    When the program is compiled
    And the program is initialised with using:
      | atlas.tree  | 1 |
      | atlas.oak   | 2 |
      | forest.tree | 3 |
      | forest.oak  | 4 |
      | forest.pine | 5 |
      | f.b.c       | 6 |
      | f.d         | 7 |
    And frame "f" is drawn
    Then in frame "f", p.y is 12
    And in frame "f", q.y is 34
    And in frame "f", h.h is 2
    And in frame "f", r.y is 52
    And in frame "f", n.n is 67

  #   mod/38-part.moveby: using { atlas { tree, oak } } ; out field y = atlas.oak
  @MOD-38
  Scenario Outline: a group value that lacks a key, or is no group, is an error
    Given the program:
      """
      using { forest { tree, oak } }
      move "./mod/38-part.moveby" with { atlas = forest }
      """
    When the program is compiled
    And the program is initialised with using:
      | forest.tree | 1 |
      | forest.oak  | 2 |
    And frame "f" is drawn
    Then in frame "f", y is 2
    Given the program:
      """
      <using>
      move "./mod/38-part.moveby" with { <binding> }
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | using                     | binding        | message                                                                           |
      | using { forest { tree } } | atlas = forest | `forest` holds no `oak`, which `mod/38-part.moveby` declares as `using atlas.oak` |
      | using { atlas { tree } }  | atlas          | `atlas` holds no `oak`                                                            |
      | using { forest { tree } } | atlas = 1 + 2  | `atlas` is a group, so its value is a group of using inputs                       |
      | using { f }               | atlas = f      | `f` holds no `tree`                                                               |
      | using { f }               | atlas          | declares no `using atlas`                                                         |

  # OQ13. A group of which nothing is given is named once.
  #   mod/39-part.moveby: using { atlas { tree, oak }, anchor } ; out field y = anchor
  @MOD-39
  Scenario Outline: a using input that the move leaves out is an error that names it
    Given the program:
      """
      using { atlas { tree, oak } }
      move "./mod/39-part.moveby" with { atlas, anchor = 1 }
      """
    When the program is compiled
    And the program is initialised with using:
      | atlas.tree | 1 |
      | atlas.oak  | 2 |
    And frame "f" is drawn
    Then in frame "f", y is 1
    Given the program:
      """
      using { atlas { tree, oak } }
      move "./mod/39-part.moveby" with { <bindings> }
      """
    When the program is compiled
    Then compilation fails with "declares `using <missing>`, and this move does not give it"

    Examples:
      | bindings                   | missing   |
      | atlas                      | anchor    |
      | anchor = 1, atlas.tree = 1 | atlas.oak |
      | anchor = 1                 | atlas     |

  #   mod/40-part.moveby: using { anchor } ; out field y = anchor
  @MOD-40
  Scenario Outline: a bare name that the parent does not declare is an error
    Given the program:
      """
      using { anchor }
      move "./mod/40-part.moveby" with { anchor }
      """
    When the program is compiled
    And the program is initialised with using:
      | anchor | 3 |
    And frame "f" is drawn
    Then in frame "f", y is 3
    Given the program:
      """
      <declared>
      move "./mod/40-part.moveby" with { anchor }
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | declared               | message                                                                          |
      | using { other }        | `anchor` passes this file's value, and `input.moveby` declares no `using anchor` |
      | let anchor = 1         | declares no `using anchor`                                                       |
      | out field anchor = 1   | declares no `using anchor`                                                       |
      | dynamic { anchor }     | `anchor` is a dynamic input of `input.moveby`                                    |
      | using { anchor { x } } | declares `using anchor` as one input                                             |

  # OQ12.
  #   mod/41-part.moveby: dynamic { position } ; using { anchor } ; out field y = position + anchor
  #   mod/41-none.moveby: out field n = 1
  @MOD-41
  Scenario Outline: a with names only inputs that the moved file declares, and never a dynamic
    Given the program:
      """
      dynamic { position }
      move "./mod/41-part.moveby" with { anchor = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with dynamic:
      | position | 2 |
    Then in frame "f", y is 3
    Given the program:
      """
      dynamic { position }
      using { other }
      move "./mod/<file>.moveby" with { <bindings> }
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | file    | bindings                 | message                                                                             |
      | 41-part | anchor = 1, other = 2    | declares no `using other`                                                           |
      | 41-part | anchor = 1, other        | declares no `using other`                                                           |
      | 41-part | anchor = 1, anchor.x = 2 | declares no `using anchor.x`                                                        |
      | 41-part | anchor = 1, position = 2 | `position` is a dynamic input of `mod/41-part.moveby`. `with` cannot bind a dynamic |
      | 41-part | anchor = 1, position     | `with` cannot bind a dynamic                                                        |
      | 41-none | other                    | declares no `using other`                                                           |

  # Pinned: no source says what a second value does (owner question 12).
  #   mod/42-part.moveby: using { a { b } } ; out field y = a.b
  @MOD-42
  Scenario Outline: one input given twice is an error
    Given the program:
      """
      move "./mod/42-part.moveby" with { a.b = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 1
    Given the program:
      """
      using { a { b } }
      move "./mod/42-part.moveby" with { <bindings> }
      """
    When the program is compiled
    Then compilation fails with "`a.b` is given twice"

    Examples:
      | bindings         |
      | a.b = 1, a.b = 2 |
      | a, a.b = 2       |
      | a.b, a           |

  # The value bound at init (handbook §03): an expression, a name of the root, a literal.
  # It is fixed for the life of the instance, and a second instance gets its own.
  #   mod/43-part.moveby: using { a, b, c } ; object o = k(a, b, c, "s") { v = a + b + c }
  @MOD-43
  Scenario: a kind argument holds the value its moved using input has
    Given the program:
      """
      using { base }
      move "./mod/43-part.moveby" with { a = base * 2 + 1, b = base, c = 5 }
      """
    When the program is compiled
    And the program is initialised with using:
      | base | 3 |
    And frame "f" is drawn
    And frame "g" is drawn
    Then in frame "f", o.$args is [7, 3, 5, "s"]
    And in frame "f", o.v is 15
    And in frame "f", o.$kind is 0
    And in frame "g", o.$args is [7, 3, 5, "s"]
    When the program is initialised with using:
      | base | 0 |
    And frame "h" is drawn
    Then in frame "h", o.$args is [1, 0, 5, "s"]
    And in frame "h", o.v is 6

  # A `delta` names a dynamic input, whatever the move gives the `using` input.
  #   mod/44-part.moveby: using { k } ; out field y = 0 ; WHEN 1 { y = delta k }
  #   mod/44-good.moveby: using { k } ; out field y = 0 ; WHEN 1 { y = k }
  @MOD-44
  Scenario: delta of a moved using input is refused
    Given the program:
      """
      move "./mod/44-good.moveby" with { k = 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 2
    Given the program:
      """
      move "./mod/44-part.moveby" with { k = 2 }
      """
    When the program is compiled
    And compilation fails with "`delta k` must name a dynamic input: `k` is a using input"

  # OQ11. The part's `anchor` is not a host input.
  #   mod/45-part.moveby: using { anchor } ; out field y = anchor
  @MOD-45
  Scenario: the host gives the using inputs of the root, and no others
    Given the program:
      """
      using { start }
      move "./mod/45-part.moveby" with { anchor = start + 1 }
      """
    When the program is compiled
    And the program is initialised with using:
      | start | 4 |
    And frame "f" is drawn
    Then in frame "f", y is 5
    When the program is initialised
    Then initialisation fails with code "using_missing"

  # A refused compile between two good ones changes nothing.
  #   mod/46-part.moveby: dynamic { s } ; using { k } ; out field y = s + k
  #   mod/46-cycle.moveby: move "./46-cycle.moveby"
  @MOD-46
  Scenario: a moved program is pure over frames, instances and compiles
    Given the program:
      """
      dynamic { s }
      using { k }
      move "./mod/46-part.moveby" with { k = k * 2 }
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 1 |
    And frame "a" is drawn with dynamic:
      | s | 1 |
    And frame "b" is drawn with dynamic:
      | s | 5 |
    And frame "c" is drawn with dynamic:
      | s | 1 |
    When the program is initialised with using:
      | k | 10 |
    And frame "d" is drawn with dynamic:
      | s | 1 |
    When the program is compiled
    And the program is initialised with using:
      | k | 1 |
    And frame "e" is drawn with dynamic:
      | s | 1 |
    Given the program:
      """
      move "./mod/46-cycle.moveby"
      """
    When the program is compiled
    Then compilation fails with "a cycle of files"
    Given the program:
      """
      dynamic { s }
      using { k }
      move "./mod/46-part.moveby" with { k = k * 2 }
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 1 |
    And frame "g" is drawn with dynamic:
      | s | 1 |
    Then in frame "a", y is 3
    And in frame "b", y is 7
    And in frame "d", y is 21
    And frames "a" and "c" are equal
    And frames "a" and "e" are equal
    And frames "a" and "g" are equal

  # Parse, then the files, then collect, then resolve (METHODOLOGY §2.2).
  #   mod/47-part.moveby: using { k } ; out field z = k
  #   mod/47-self.moveby: move "./47-self.moveby"
  @MOD-47
  Scenario Outline: the stages of a program of files report in order
    Given the program:
      """
      <line>
      out field y = <value>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | line                                                                                       | value                 | message             |
      | import { f } from "./mod/47-none.moveby"                                                   | 1 +                   | Expecting           |
      | import { f } from "./mod/47-none.moveby"                                                   | nope                  | resolves to no file |
      | move "./mod/47-self.moveby"                                                                | nope                  | a cycle of files    |
      | move "./mod/47-part.moveby"                                                                | nope                  | does not give it    |
      | import { f } from "./mod/47-none.moveby"                                                   | 1 let q = 1 let q = 2 | resolves to no file |
      | dynamic { position } let a = b let b = a move "./mod/47-part.moveby" with { k = position } | 1                     | is recursive        |

  #   mod/48-part.moveby: using { anchor } ; out field y = anchor
  @MOD-48
  Scenario: a with fault reports beside a name fault of the same stage
    Given the program:
      """
      dynamic { position }
      move "./mod/48-part.moveby" with { anchor = position }
      out field z = nope
      """
    When the program is compiled
    Then compilation fails with "unknown name `nope`"
    And compilation fails with "the value of `anchor` reads the dynamic input `position`"

  #   mod/49-base.moveby: out field base = 3
  #   mod/49-mid.moveby: move "./49-base.moveby" as b ; out field doubled = b.base * 2
  @MOD-49
  Scenario: values travel through paths in chains and diamonds
    Given the program:
      """
      move "./mod/49-mid.moveby" as m
      out field sum = m.b.base + m.doubled
      out field twice = m.doubled + m.doubled
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", m.b.base is 3
    And in frame "f", m.doubled is 6
    And in frame "f", sum is 9
    And in frame "f", twice is 12

  #   mod/50-part.moveby: dynamic { s } ; using { k } ; out field y = k + k ; WHEN s > 0 { y = k * 10 }
  @MOD-50
  Scenario: a computed value belongs to its instance, in each arm and each frame
    Given the program:
      """
      dynamic { s }
      using { base }
      move "./mod/50-part.moveby" as a with { k = base + 1 }
      move "./mod/50-part.moveby" as b with { k = base + 2 }
      """
    When the program is compiled
    And the program is initialised with using:
      | base | 1 |
    And frame "off" is drawn with dynamic:
      | s | 0 |
    And frame "on" is drawn with dynamic:
      | s | 1 |
    And frame "again" is drawn with dynamic:
      | s | 0 |
    Then in frame "off", a.y is 4
    And in frame "off", b.y is 6
    And in frame "on", a.y is 20
    And in frame "on", b.y is 30
    And in frame "again", a.y is 4
    And in frame "again", b.y is 6

  # nested-inputs OQ3: a name's number is its place in the sorted list of the program's names.
  #   mod/51-part.moveby: object p = zeta(1) { v = 1 }
  @MOD-51
  Scenario: call names from every file share one sorted number list
    Given the program:
      """
      object o = alpha(2) { v = 1 }
      move "./mod/51-part.moveby" as a
      object q = mid(3) { v = 1 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.$kind is 0
    And in frame "f", a.p.$kind is 2
    And in frame "f", q.$kind is 1
    And in frame "f", a.p.$args is [1]

  # A bare group, the group set to itself, and one leaf at a time.
  #   mod/52-part.moveby: using { atlas { tree, oak } } ; object t = image(atlas.tree) { v = atlas.oak }
  @MOD-52
  Scenario: two spellings of one binding give equal frames
    Given the program:
      """
      using { atlas { tree, oak } }
      move "./mod/52-part.moveby" with { atlas }
      """
    When the program is compiled
    And the program is initialised with using:
      | atlas.tree | 8 |
      | atlas.oak  | 9 |
    And frame "bare" is drawn
    Given the program:
      """
      using { atlas { tree, oak } }
      move "./mod/52-part.moveby" with { atlas = atlas }
      """
    When the program is compiled
    And the program is initialised with using:
      | atlas.tree | 8 |
      | atlas.oak  | 9 |
    And frame "set" is drawn
    Given the program:
      """
      using { atlas { tree, oak } }
      move "./mod/52-part.moveby" with { atlas.tree, atlas.oak = atlas.oak }
      """
    When the program is compiled
    And the program is initialised with using:
      | atlas.tree | 8 |
      | atlas.oak  | 9 |
    And frame "leaves" is drawn
    Then in frame "bare", t.$args is [8]
    And in frame "bare", t.v is 9
    And frames "bare" and "set" are equal
    And frames "bare" and "leaves" are equal

  # `modules.md`, A worked example. `anchor` is `lane(3) + 20`, which is 380.
  #   mod/53-lib.moveby: let ramp a b x = clamp((x - a) / (b - a), 0, 1)
  #   mod/53-part.moveby: import { ramp } from "./53-lib.moveby" ; dynamic { position } ; using { atlas { tree, oak }, anchor } ; object board = image(atlas.tree) { x = 0, y = 0, z = anchor + 25, scale = ramp(anchor, anchor + 10, position) }
  @MOD-53
  Scenario: the worked example of the plan gives its frame
    Given the program:
      """
      dynamic { position }
      using { atlas { tree, oak }, start }
      let lane n = start + n * 120
      move "./mod/53-part.moveby" as a with { atlas, anchor = lane(3) + 20 }
      out field a_far = a.board.z + 30
      """
    When the program is compiled
    And the program is initialised with using:
      | atlas.tree | 8 |
      | atlas.oak  | 9 |
      | start      | 0 |
    And frame "f" is drawn with dynamic:
      | position | 405 |
    Then in frame "f", a.board.$kind is 0
    And in frame "f", a.board.$args is [8]
    And in frame "f", a.board.x is 0
    And in frame "f", a.board.y is 0
    And in frame "f", a.board.z is 405
    And in frame "f", a.board.scale is 1
    And in frame "f", a_far is 435

  # Both directives disappear at compile time. Below and above the WHEN threshold.
  #   mod/54-part.moveby: import { ramp } from "./54-lib.moveby" ; dynamic { s } ; using { from_here } ; let half = ramp(0, 10, s) / 2 ; object o = text("o") { v = half + from_here, w = v * 2 } ; WHEN s > 5 { o.w = 0 }
  #   mod/54-lib.moveby: let ramp a b x = clamp((x - a) / (b - a), 0, 1)
  @MOD-54
  Scenario: a moved program gives the frames of the same program written in one file
    Given the program:
      """
      dynamic { s }
      using { k }
      move "./mod/54-part.moveby" with { from_here = k * 3 }
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 2 |
    And frame "low" is drawn with dynamic:
      | s | 4 |
    And frame "high" is drawn with dynamic:
      | s | 8 |
    Given the program:
      """
      dynamic { s }
      using { k }
      let ramp a b x = clamp((x - a) / (b - a), 0, 1)
      let from_here = k * 3
      let half = ramp(0, 10, s) / 2
      object o = text("o") { v = half + from_here, w = v * 2 }
      WHEN s > 5 { o.w = 0 }
      """
    When the program is compiled
    And the program is initialised with using:
      | k | 2 |
    And frame "flatlow" is drawn with dynamic:
      | s | 4 |
    And frame "flathigh" is drawn with dynamic:
      | s | 8 |
    Then in frame "low", o.v is 6.2
    And in frame "low", o.w is 12.4
    And in frame "high", o.v is 6.4
    And in frame "high", o.w is 0
    And frames "low" and "flatlow" are equal
    And frames "high" and "flathigh" are equal

  # Handbook §07: a local first, then a sibling, then the top level. A call names a function.
  #   mod/55-lib.moveby: let f = 100
  #   mod/55-part.moveby: out field v = 200
  @MOD-55
  Scenario: a local and a sibling shadow an imported name and a moved output
    Given the program:
      """
      import { f } from "./mod/55-lib.moveby"
      move "./mod/55-part.moveby"
      let g f = f + 1
      object o = text("o") { v = 1, f = 2, sum = f + v + f() }
      out field top = f + v
      out field param = g(5)
      out field bound = let v = 7 in v
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", o.sum is 103
    And in frame "f", top is 300
    And in frame "f", param is 6
    And in frame "f", bound is 7
    And in frame "f", v is 200

  # Pinned (owner question 13): refused directly and through a `let`, also for an output that
  # never changes. The good twin sets the same number as a literal.
  #   mod/56-part.moveby: using { anchor } ; out field y = anchor
  #   mod/56-leaf.moveby: out field seven = 7
  @MOD-56
  Scenario Outline: a value cannot reach an output, which is a value of the frame
    Given the program:
      """
      let q = 7
      move "./mod/56-part.moveby" with { anchor = q }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 7
    Given the program:
      """
      <declared>
      move "./mod/56-part.moveby" with { anchor = <value> }
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | declared                         | value       | message                                    |
      | out field o = 7                  | o           | the value of `anchor` reads the output `o` |
      | out field o = 7 let q = o        | q           | calls `q`, which reads the output `o`      |
      | move "./mod/56-leaf.moveby" as a | a.seven + 1 | reads the output `a.seven`                 |
