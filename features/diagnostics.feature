Feature: Diagnostics — a bad program is refused, and the message says why

  # Each outline first compiles a good twin of the bad program. A good twin that does not
  # compile leaves a failure that nothing checks, and the next compile reports it.

  @DIAG-01
  Scenario Outline: a program needs at least one output
    Given the program:
      """
      <program> out field y = 1
      """
    When the program is compiled
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "a program declares no output"

    Examples:
      | program                        |
      |                                |
      | state { s }                    |
      | static input { k }             |
      | let g = 1                      |
      | /* only a comment */           |
      | import { f } from "./x.moveby" |

  @DIAG-02
  Scenario Outline: one declaration of each input record
    Given the program:
      """
      <good>
      """
    When the program is compiled
    Given the program:
      """
      <bad>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | good                                       | bad                                                          | message                                |
      | state { a, b } out field y = 1             | state { a } state { b } out field y = 1                      | more than one `state` declaration      |
      | static input { a, b } out field y = 1      | static input { a } static input { b } out field y = 1        | more than one `static input` declaration |
      | state { a, b } out field y = 1             | state { a, a } out field y = 1                               | duplicate state field `a`              |
      | static input { a, b } out field y = 1      | static input { a, a } out field y = 1                        | duplicate static input `a`             |
      | out field a = 1 out field b = 1            | out field a = 1 out field a = 1                              | duplicate field output `a`             |
      | object o = text("o") { a = 1, b = 1 }      | object o = text("o") { a = 1, a = 1 }                        | duplicate property `a` in `o`          |
      | let a = 1 let b = 1 out field y = 1        | let a = 1 let a = 1 out field y = 1                          | duplicate function `a`                 |
      | let g a b = a out field y = 1              | let g a a = a out field y = 1                                | duplicate parameter `a` in `g`         |

  @DIAG-03
  Scenario Outline: the top level has one namespace
    Given the program:
      """
      <first> <second>
      """
    When the program is compiled
    Then compilation fails with "`n` is declared more than once"

    Examples:
      | first              | second                  |
      | state { n }        | static input { n } out field y = 1 |
      | state { n }        | out field n = 1         |
      | state { n }        | object n = text("n") { v = 1 } |
      | state { n }        | let n = 1 out field y = 1 |
      | static input { n } | out field n = 1         |
      | static input { n } | object n = text("n") { v = 1 } |
      | static input { n } | let n = 1 out field y = 1 |
      | out field n = 1    | object n = text("n") { v = 1 } |
      | out field n = 1    | let n = 1               |
      | object n = text("n") { v = 1 } | let n = 1   |
      | object n = text("n") { v = 1 } | object n = text("n") { v = 1 } |

  @DIAG-04
  Scenario Outline: a bare kind names a declared static input
    Given the program:
      """
      <declaration>
      object o = k { v = 1 }
      """
    When the program is compiled
    Then compilation fails with "`k` is not a declared static input"

    Examples:
      | declaration |
      |             |
      | state { k } |
      | let k = 1   |
      | out field k2 = 1 |

  @DIAG-05
  Scenario Outline: a call-kind argument is a literal, and the list is not empty
    Given the program:
      """
      state { s }
      object o = cell(<arguments>) { v = 1 }
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | arguments |
      |           |
      | -1        |
      | s         |
      | 1 + 1     |
      | 1,        |
      | cell(1)   |

  @DIAG-06
  Scenario Outline: an unterminated or escaped-quote string does not lex
    Given the program:
      """
      object o = text(<argument>) { v = 1 }
      """
    When the program is compiled
    Then compilation fails with "unexpected character"

    Examples:
      | argument  |
      | "open     |
      | 'open     |
      | "a\\"b"   |

  @DIAG-07
  Scenario Outline: an object needs at least one property, with commas between
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | program                                   |
      | object o = text("o") { }                  |
      | object o = text("o") { v = 1, }           |
      | object o = text("o") { v = 1 w = 2 + }    |
      | object o = text("o") v = 1                |
      | object o { v = 1 }                        |

  @DIAG-08
  Scenario Outline: a reserved word is not a name
    Given the program:
      """
      out field <word> = 1
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | word   |
      | state  |
      | static |
      | input  |
      | out    |
      | field  |
      | object |
      | WHEN   |
      | let    |
      | in     |
      | if     |
      | then   |
      | else   |
      | import |
      | from   |

  @DIAG-09
  Scenario Outline: a name is ASCII letters, digits and underscores, with no leading digit
    Given the program:
      """
      out field <name> = 1
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | name  | message              |
      | é     | unexpected character |
      | $kind | unexpected character |
      | a$b   | unexpected character |
      | 2a    | Expecting            |
      | a-b   | Expecting            |
      | a.b   | Expecting            |

  @DIAG-10
  Scenario Outline: no property can take the name $kind or $args
    Given the program:
      """
      object o = text("o") { <name> = 1 }
      """
    When the program is compiled
    Then compilation fails with "unexpected character"

    Examples:
      | name  |
      | $kind |
      | $args |

  @DIAG-11
  Scenario Outline: an unknown name or property is named
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | program                                                  | message                       |
      | out field y = nope                                       | unknown name `nope`           |
      | let g = nope out field y = 1                             | unknown name `nope`           |
      | out field y = if 0 then nope else 1                      | unknown name `nope`           |
      | state { s } out field y = S                              | unknown name `S`              |
      | object o = text("o") { v = 1 } out field y = o.nope      | `o` has no property `nope`    |
      | out field y = nope.v                                     | `nope` is not a declared object |
      | out field a = 1 out field y = a.v                        | `a` is not a declared object  |
      | state { s } out field y = s.v                            | `s` is not a declared object  |
      | object o = text("o") { v = 1 } out field y = o           | `o` is an object, so it cannot be used as a value |
      | object o = text("o") { v = 1 } object p = text("p") { w = v } | unknown name `v`         |

  @DIAG-12
  Scenario: every unknown name is reported in one compile
    Given the program:
      """
      out field y = first + second
      """
    When the program is compiled
    Then compilation fails with "unknown name `first`"
    And compilation fails with "unknown name `second`"

  @DIAG-13
  Scenario Outline: recursion is refused, and the cycle is named
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "<cycle>"

    Examples:
      | program                                                     | cycle                         |
      | let f = f out field y = 1                                   | `f` is recursive (f → f)      |
      | let f a = f(a) out field y = 1                              | `f` is recursive (f → f)      |
      | let f = g let g = f out field y = 1                         | `f` is recursive (f → g → f)  |
      | let f = g let g = h let h = f out field y = 1               | `f` is recursive (f → g → h → f) |
      | out field y = y                                             | `y` is recursive (y → y)      |
      | out field a = b out field b = a                             | `a` is recursive (a → b → a)  |
      | object o = text("o") { x = x + 1 }                          | `o.x` is recursive (o.x → o.x) |
      | object o = text("o") { x = o.x }                            | `o.x` is recursive (o.x → o.x) |
      | object o = text("o") { a = b, b = a }                       | `o.a` is recursive (o.a → o.b → o.a) |
      | object a = text("a") { x = b.x } object b = text("b") { x = a.x } | `a.x` is recursive (a.x → b.x → a.x) |
      | let f = y out field y = f                                   | is recursive                  |
      | static input { s } object o = s { s = s }                   | `o.s` is recursive (o.s → o.s) |
      | let f a = a out field y = f(y)                              | `y` is recursive (y → y)      |
      | out field y = if 0 then y else 1                            | `y` is recursive (y → y)      |

  @DIAG-14
  Scenario: two readers of one function are not a cycle
    Given the program:
      """
      let base = 1
      let left = base
      let right = base
      out field y = left + right
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 2

  @DIAG-15
  Scenario: a duplicate is reported before the names are resolved
    Given the program:
      """
      state { a, a }
      out field y = nope
      """
    When the program is compiled
    Then compilation fails with "duplicate state field `a`"

  @DIAG-16
  Scenario: an imported name is unknown, because the compiler does not follow an import
    Given the program:
      """
      import { spring } from "./lib/fn.moveby"
      out field y = spring(1)
      """
    When the program is compiled
    Then compilation fails with "unknown function `spring`"

  @DIAG-17
  Scenario: an import that nothing uses changes nothing
    Given the program:
      """
      import { spring, lerp } from './lib/fn.moveby'
      out field y = 1
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 1

  @DIAG-18
  Scenario: comments and any white space may stand between two tokens
    Given the program:
      """
      // a line comment
      /* a block
         comment */ out /* inside */ field
      y   =	/* before */ 1 + /* between */ 2 // after
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 3

  @DIAG-19
  Scenario: an unterminated block comment does not parse
    Given the program:
      """
      out field y = 1 /* never closed
      """
    When the program is compiled
    Then compilation fails with "Expecting"
