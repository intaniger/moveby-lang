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
      | dynamic { s }                    |
      | using { k }             |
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
      | dynamic { a, b } out field y = 1             | dynamic { a } dynamic { b } out field y = 1                      | more than one `dynamic` declaration      |
      | using { a, b } out field y = 1      | using { a } using { b } out field y = 1        | more than one `using` declaration |
      | dynamic { a, b } out field y = 1             | dynamic { a, a } out field y = 1                               | duplicate dynamic input `a`              |
      | using { a, b } out field y = 1      | using { a, a } out field y = 1                        | duplicate using input `a`              |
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
    And compilation fails with "one top-level namespace"

    Examples:
      | first              | second                  |
      | dynamic { n }        | using { n } out field y = 1 |
      | dynamic { n }        | out field n = 1         |
      | dynamic { n }        | object n = text("n") { v = 1 } |
      | dynamic { n }        | let n = 1 out field y = 1 |
      | using { n } | out field n = 1         |
      | using { n } | object n = text("n") { v = 1 } |
      | using { n } | let n = 1 out field y = 1 |
      | out field n = 1    | object n = text("n") { v = 1 } |
      | out field n = 1    | let n = 1               |
      | object n = text("n") { v = 1 } | let n = 1   |
      | object n = text("n") { v = 1 } | object n = text("n") { v = 1 } |

  @DIAG-04
  Scenario Outline: a kind argument names a declared using leaf
    Given the program:
      """
      <declaration>
      object o = image(k) { v = 1 }
      """
    When the program is compiled
    Then compilation fails with "`k` is"
    And compilation fails with "A kind argument names a using"

    Examples:
      | declaration |
      |             |
      | dynamic { k } |
      | let k = 1   |
      | out field k2 = 1 |

  @DIAG-05
  Scenario Outline: a call-kind argument is a literal
    Given the program:
      """
      dynamic { s }
      object o = cell(1, "a", 'b') { v = 1 }
      """
    When the program is compiled
    Given the program:
      """
      dynamic { s }
      object o = cell(<arguments>) { v = 1 }
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | arguments |
      | -1        |
      | 1 + 1     |
      | 1,        |
      | cell(1)   |
      | 1 2       |
      | (1)       |
      | ,1        |

  @DIAG-06
  Scenario Outline: an unterminated or escaped-quote string does not lex
    Given the program:
      """
      object o = text("closed", 'too') { v = 1 }
      """
    When the program is compiled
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
      | "mixed'   |

  @DIAG-07
  Scenario Outline: an object needs at least one property, with commas between
    Given the program:
      """
      object o = text("o") { v = 1, w = 2 }
      """
    When the program is compiled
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
      | object o = { v = 1 }                      |
      | object o text("o") { v = 1 }              |
      | object = text("o") { v = 1 }              |
      | object o = text("o") { v }                |
      | object o = text("o") { v = }              |
      | object o = text("o")                      |
      | object o = text("o") { o.v = 1 }          |
      | object o = text("o") { v = 1              |

  # Every slot that declares or reads a name, with each reserved word. Each row first compiles
  # its good twin, with the ordinary name `ok` in the slot, so a typo in the row cannot pass.
  @DIAG-08
  Scenario Outline: a reserved word is no name in any slot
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
    Then compilation fails with "Expecting"

    Examples:
      | slot              | good                                                         | bad                                                          |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { dynamic } out field y = 1                            |
      | a using input     | using { ok } out field y = 1                          | using { dynamic } out field y = 1                     |
      | a field           | out field ok = 1                                             | out field dynamic = 1                                         |
      | a function        | let ok = 1 out field y = 1                                   | let dynamic = 1 out field y = 1                               |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g dynamic = 1 out field y = 1                             |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let dynamic = 1 in 1                            |
      | an object         | object ok = text("o") { v = 1 }                              | object dynamic = text("o") { v = 1 }                          |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { dynamic = 1 }                          |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(dynamic) { v = 1 }                   |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = dynamic(1) { v = 1 }                               |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { dynamic = 2 }                        |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.dynamic        |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = dynamic()                            |
      | an import         | import { ok } from "x" out field y = 1                       | import { dynamic } from "x" out field y = 1                   |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { using } out field y = 1                              |
      | a using input     | using { ok } out field y = 1                          | using { using } out field y = 1                       |
      | a field           | out field ok = 1                                             | out field using = 1                                          |
      | a function        | let ok = 1 out field y = 1                                   | let using = 1 out field y = 1                                |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g using = 1 out field y = 1                              |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let using = 1 in 1                             |
      | an object         | object ok = text("o") { v = 1 }                              | object using = text("o") { v = 1 }                           |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { using = 1 }                           |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(using) { v = 1 }                   |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = using(1) { v = 1 }                                |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { using = 2 }                         |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.using         |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = using()                             |
      | an import         | import { ok } from "x" out field y = 1                       | import { using } from "x" out field y = 1                    |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { out } out field y = 1                                |
      | a using input     | using { ok } out field y = 1                          | using { out } out field y = 1                         |
      | a field           | out field ok = 1                                             | out field out = 1                                            |
      | a function        | let ok = 1 out field y = 1                                   | let out = 1 out field y = 1                                  |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g out = 1 out field y = 1                                |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let out = 1 in 1                               |
      | an object         | object ok = text("o") { v = 1 }                              | object out = text("o") { v = 1 }                             |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { out = 1 }                             |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(out) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = out(1) { v = 1 }                                  |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { out = 2 }                           |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.out           |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = out()                               |
      | an import         | import { ok } from "x" out field y = 1                       | import { out } from "x" out field y = 1                      |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { field } out field y = 1                              |
      | a using input     | using { ok } out field y = 1                          | using { field } out field y = 1                       |
      | a field           | out field ok = 1                                             | out field field = 1                                          |
      | a function        | let ok = 1 out field y = 1                                   | let field = 1 out field y = 1                                |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g field = 1 out field y = 1                              |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let field = 1 in 1                             |
      | an object         | object ok = text("o") { v = 1 }                              | object field = text("o") { v = 1 }                           |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { field = 1 }                           |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(field) { v = 1 }                   |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = field(1) { v = 1 }                                |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { field = 2 }                         |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.field         |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = field()                             |
      | an import         | import { ok } from "x" out field y = 1                       | import { field } from "x" out field y = 1                    |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { object } out field y = 1                             |
      | a using input     | using { ok } out field y = 1                          | using { object } out field y = 1                      |
      | a field           | out field ok = 1                                             | out field object = 1                                         |
      | a function        | let ok = 1 out field y = 1                                   | let object = 1 out field y = 1                               |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g object = 1 out field y = 1                             |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let object = 1 in 1                            |
      | an object         | object ok = text("o") { v = 1 }                              | object object = text("o") { v = 1 }                          |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { object = 1 }                          |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(object) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = object(1) { v = 1 }                               |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { object = 2 }                        |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.object        |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = object()                            |
      | an import         | import { ok } from "x" out field y = 1                       | import { object } from "x" out field y = 1                   |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { WHEN } out field y = 1                               |
      | a using input     | using { ok } out field y = 1                          | using { WHEN } out field y = 1                        |
      | a field           | out field ok = 1                                             | out field WHEN = 1                                           |
      | a function        | let ok = 1 out field y = 1                                   | let WHEN = 1 out field y = 1                                 |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g WHEN = 1 out field y = 1                               |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let WHEN = 1 in 1                              |
      | an object         | object ok = text("o") { v = 1 }                              | object WHEN = text("o") { v = 1 }                            |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { WHEN = 1 }                            |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(WHEN) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = WHEN(1) { v = 1 }                                 |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { WHEN = 2 }                          |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.WHEN          |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = WHEN()                              |
      | an import         | import { ok } from "x" out field y = 1                       | import { WHEN } from "x" out field y = 1                     |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { let } out field y = 1                                |
      | a using input     | using { ok } out field y = 1                          | using { let } out field y = 1                         |
      | a field           | out field ok = 1                                             | out field let = 1                                            |
      | a function        | let ok = 1 out field y = 1                                   | let let = 1 out field y = 1                                  |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g let = 1 out field y = 1                                |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let let = 1 in 1                               |
      | an object         | object ok = text("o") { v = 1 }                              | object let = text("o") { v = 1 }                             |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { let = 1 }                             |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(let) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = let(1) { v = 1 }                                  |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { let = 2 }                           |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.let           |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = let()                               |
      | an import         | import { ok } from "x" out field y = 1                       | import { let } from "x" out field y = 1                      |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { in } out field y = 1                                 |
      | a using input     | using { ok } out field y = 1                          | using { in } out field y = 1                          |
      | a field           | out field ok = 1                                             | out field in = 1                                             |
      | a function        | let ok = 1 out field y = 1                                   | let in = 1 out field y = 1                                   |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g in = 1 out field y = 1                                 |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let in = 1 in 1                                |
      | an object         | object ok = text("o") { v = 1 }                              | object in = text("o") { v = 1 }                              |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { in = 1 }                              |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(in) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = in(1) { v = 1 }                                   |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { in = 2 }                            |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.in            |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = in()                                |
      | an import         | import { ok } from "x" out field y = 1                       | import { in } from "x" out field y = 1                       |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { if } out field y = 1                                 |
      | a using input     | using { ok } out field y = 1                          | using { if } out field y = 1                          |
      | a field           | out field ok = 1                                             | out field if = 1                                             |
      | a function        | let ok = 1 out field y = 1                                   | let if = 1 out field y = 1                                   |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g if = 1 out field y = 1                                 |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let if = 1 in 1                                |
      | an object         | object ok = text("o") { v = 1 }                              | object if = text("o") { v = 1 }                              |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { if = 1 }                              |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(if) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = if(1) { v = 1 }                                   |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { if = 2 }                            |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.if            |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = if()                                |
      | an import         | import { ok } from "x" out field y = 1                       | import { if } from "x" out field y = 1                       |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { then } out field y = 1                               |
      | a using input     | using { ok } out field y = 1                          | using { then } out field y = 1                        |
      | a field           | out field ok = 1                                             | out field then = 1                                           |
      | a function        | let ok = 1 out field y = 1                                   | let then = 1 out field y = 1                                 |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g then = 1 out field y = 1                               |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let then = 1 in 1                              |
      | an object         | object ok = text("o") { v = 1 }                              | object then = text("o") { v = 1 }                            |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { then = 1 }                            |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(then) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = then(1) { v = 1 }                                 |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { then = 2 }                          |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.then          |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = then()                              |
      | an import         | import { ok } from "x" out field y = 1                       | import { then } from "x" out field y = 1                     |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { else } out field y = 1                               |
      | a using input     | using { ok } out field y = 1                          | using { else } out field y = 1                        |
      | a field           | out field ok = 1                                             | out field else = 1                                           |
      | a function        | let ok = 1 out field y = 1                                   | let else = 1 out field y = 1                                 |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g else = 1 out field y = 1                               |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let else = 1 in 1                              |
      | an object         | object ok = text("o") { v = 1 }                              | object else = text("o") { v = 1 }                            |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { else = 1 }                            |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(else) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = else(1) { v = 1 }                                 |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { else = 2 }                          |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.else          |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = else()                              |
      | an import         | import { ok } from "x" out field y = 1                       | import { else } from "x" out field y = 1                     |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { import } out field y = 1                             |
      | a using input     | using { ok } out field y = 1                          | using { import } out field y = 1                      |
      | a field           | out field ok = 1                                             | out field import = 1                                         |
      | a function        | let ok = 1 out field y = 1                                   | let import = 1 out field y = 1                               |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g import = 1 out field y = 1                             |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let import = 1 in 1                            |
      | an object         | object ok = text("o") { v = 1 }                              | object import = text("o") { v = 1 }                          |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { import = 1 }                          |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(import) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = import(1) { v = 1 }                               |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { import = 2 }                        |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.import        |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = import()                            |
      | an import         | import { ok } from "x" out field y = 1                       | import { import } from "x" out field y = 1                   |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { from } out field y = 1                               |
      | a using input     | using { ok } out field y = 1                          | using { from } out field y = 1                        |
      | a field           | out field ok = 1                                             | out field from = 1                                           |
      | a function        | let ok = 1 out field y = 1                                   | let from = 1 out field y = 1                                 |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g from = 1 out field y = 1                               |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let from = 1 in 1                              |
      | an object         | object ok = text("o") { v = 1 }                              | object from = text("o") { v = 1 }                            |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { from = 1 }                            |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(from) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = from(1) { v = 1 }                                 |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { from = 2 }                          |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.from          |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = from()                              |
      | an import         | import { ok } from "x" out field y = 1                       | import { from } from "x" out field y = 1                     |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { move } out field y = 1                               |
      | a using input     | using { ok } out field y = 1                          | using { move } out field y = 1                        |
      | a field           | out field ok = 1                                             | out field move = 1                                           |
      | a function        | let ok = 1 out field y = 1                                   | let move = 1 out field y = 1                                 |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g move = 1 out field y = 1                               |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let move = 1 in 1                              |
      | an object         | object ok = text("o") { v = 1 }                              | object move = text("o") { v = 1 }                            |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { move = 1 }                            |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(move) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = move(1) { v = 1 }                                 |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { move = 2 }                          |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.move          |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = move()                              |
      | an import         | import { ok } from "x" out field y = 1                       | import { move } from "x" out field y = 1                     |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { as } out field y = 1                                 |
      | a using input     | using { ok } out field y = 1                          | using { as } out field y = 1                          |
      | a field           | out field ok = 1                                             | out field as = 1                                             |
      | a function        | let ok = 1 out field y = 1                                   | let as = 1 out field y = 1                                   |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g as = 1 out field y = 1                                 |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let as = 1 in 1                                |
      | an object         | object ok = text("o") { v = 1 }                              | object as = text("o") { v = 1 }                              |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { as = 1 }                              |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(as) { v = 1 }                    |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = as(1) { v = 1 }                                   |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { as = 2 }                            |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.as            |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = as()                                |
      | an import         | import { ok } from "x" out field y = 1                       | import { as } from "x" out field y = 1                       |
      | a dynamic input    | dynamic { ok } out field y = 1                                 | dynamic { with } out field y = 1                               |
      | a using input     | using { ok } out field y = 1                          | using { with } out field y = 1                        |
      | a field           | out field ok = 1                                             | out field with = 1                                           |
      | a function        | let ok = 1 out field y = 1                                   | let with = 1 out field y = 1                                 |
      | a parameter       | let g ok = 1 out field y = 1                                 | let g with = 1 out field y = 1                               |
      | a binding         | out field y = let ok = 1 in 1                                | out field y = let with = 1 in 1                              |
      | an object         | object ok = text("o") { v = 1 }                              | object with = text("o") { v = 1 }                            |
      | a property        | object o = text("o") { ok = 1 }                              | object o = text("o") { with = 1 }                            |
      | a kind argument   | using { ok } object o = image(ok) { v = 1 }                  | using { k } object o = image(with) { v = 1 }                  |
      | a call kind       | object o = ok(1) { v = 1 }                                   | object o = with(1) { v = 1 }                                 |
      | a WHEN target     | out field ok = 1 WHEN 1 { ok = 2 }                           | out field y = 1 WHEN 1 { with = 2 }                          |
      | a dotted property | object o = text("o") { ok = 1 } out field y = o.ok           | object o = text("o") { v = 1 } out field y = o.with          |
      | a call            | let ok = 1 out field y = ok()                                | let ok = 1 out field y = with()                              |
      | an import         | import { ok } from "x" out field y = 1                       | import { with } from "x" out field y = 1                     |

  @DIAG-09
  Scenario Outline: a name is ASCII letters, digits and underscores, with no leading digit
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
      | slot            | good                                         | bad                                          | message              |
      | a field         | out field ok = 1                             | out field é = 1                              | unexpected character |
      | a dynamic input  | dynamic { ok } out field y = 1                 | dynamic { é } out field y = 1                  | unexpected character |
      | a using input  | using { ok } out field y = 1          | using { é } out field y = 1           | unexpected character |
      | a function      | let ok = 1 out field y = 1                   | let é = 1 out field y = 1                    | unexpected character |
      | a parameter     | let g ok = 1 out field y = 1                 | let g é = 1 out field y = 1                  | unexpected character |
      | a binding       | out field y = let ok = 1 in 1                | out field y = let é = 1 in 1                 | unexpected character |
      | an object       | object ok = text("o") { v = 1 }              | object é = text("o") { v = 1 }               | unexpected character |
      | a property      | object o = text("o") { ok = 1 }              | object o = text("o") { é = 1 }               | unexpected character |
      | a WHEN target   | out field ok = 1 WHEN 1 { ok = 2 }           | out field y = 1 WHEN 1 { é = 2 }             | unexpected character |
      | a field         | out field ok = 1                             | out field $a = 1                             | unexpected character |
      | a dynamic input  | dynamic { ok } out field y = 1                 | dynamic { $a } out field y = 1                 | unexpected character |
      | a using input  | using { ok } out field y = 1          | using { $a } out field y = 1          | unexpected character |
      | a function      | let ok = 1 out field y = 1                   | let $a = 1 out field y = 1                   | unexpected character |
      | a parameter     | let g ok = 1 out field y = 1                 | let g $a = 1 out field y = 1                 | unexpected character |
      | a binding       | out field y = let ok = 1 in 1                | out field y = let $a = 1 in 1                | unexpected character |
      | an object       | object ok = text("o") { v = 1 }              | object $a = text("o") { v = 1 }              | unexpected character |
      | a property      | object o = text("o") { ok = 1 }              | object o = text("o") { $a = 1 }              | unexpected character |
      | a WHEN target   | out field ok = 1 WHEN 1 { ok = 2 }           | out field y = 1 WHEN 1 { $a = 2 }            | unexpected character |
      | a field         | out field ok = 1                             | out field a$b = 1                            | unexpected character |
      | a dynamic input  | dynamic { ok } out field y = 1                 | dynamic { a$b } out field y = 1                | unexpected character |
      | a using input  | using { ok } out field y = 1          | using { a$b } out field y = 1         | unexpected character |
      | a function      | let ok = 1 out field y = 1                   | let a$b = 1 out field y = 1                  | unexpected character |
      | a parameter     | let g ok = 1 out field y = 1                 | let g a$b = 1 out field y = 1                | unexpected character |
      | a binding       | out field y = let ok = 1 in 1                | out field y = let a$b = 1 in 1               | unexpected character |
      | an object       | object ok = text("o") { v = 1 }              | object a$b = text("o") { v = 1 }             | unexpected character |
      | a property      | object o = text("o") { ok = 1 }              | object o = text("o") { a$b = 1 }             | unexpected character |
      | a WHEN target   | out field ok = 1 WHEN 1 { ok = 2 }           | out field y = 1 WHEN 1 { a$b = 2 }           | unexpected character |
      | a field         | out field ok = 1                             | out field 2a = 1                             | Expecting            |
      | a dynamic input  | dynamic { ok } out field y = 1                 | dynamic { 2a } out field y = 1                 | Expecting            |
      | a using input  | using { ok } out field y = 1          | using { 2a } out field y = 1          | Expecting            |
      | a function      | let ok = 1 out field y = 1                   | let 2a = 1 out field y = 1                   | Expecting            |
      | a parameter     | let g ok = 1 out field y = 1                 | let g 2a = 1 out field y = 1                 | Expecting            |
      | a binding       | out field y = let ok = 1 in 1                | out field y = let 2a = 1 in 1                | Expecting            |
      | an object       | object ok = text("o") { v = 1 }              | object 2a = text("o") { v = 1 }              | Expecting            |
      | a property      | object o = text("o") { ok = 1 }              | object o = text("o") { 2a = 1 }              | Expecting            |
      | a WHEN target   | out field ok = 1 WHEN 1 { ok = 2 }           | out field y = 1 WHEN 1 { 2a = 2 }            | Expecting            |
      | a field         | out field ok = 1                             | out field a-b = 1                            | Expecting            |
      | a dynamic input  | dynamic { ok } out field y = 1                 | dynamic { a-b } out field y = 1                | Expecting            |
      | a using input  | using { ok } out field y = 1          | using { a-b } out field y = 1         | Expecting            |
      | a function      | let ok = 1 out field y = 1                   | let a-b = 1 out field y = 1                  | Expecting            |
      | a parameter     | let g ok = 1 out field y = 1                 | let g a-b = 1 out field y = 1                | Expecting            |
      | a binding       | out field y = let ok = 1 in 1                | out field y = let a-b = 1 in 1               | Expecting            |
      | an object       | object ok = text("o") { v = 1 }              | object a-b = text("o") { v = 1 }             | Expecting            |
      | a property      | object o = text("o") { ok = 1 }              | object o = text("o") { a-b = 1 }             | Expecting            |
      | a WHEN target   | out field ok = 1 WHEN 1 { ok = 2 }           | out field y = 1 WHEN 1 { a-b = 2 }           | Expecting            |
      | a field         | out field ok = 1                             | out field a.b = 1                            | Expecting            |
      | a dynamic input  | dynamic { ok } out field y = 1                 | dynamic { a.b } out field y = 1                | Expecting            |
      | a using input  | using { ok } out field y = 1          | using { a.b } out field y = 1         | Expecting            |
      | a function      | let ok = 1 out field y = 1                   | let a.b = 1 out field y = 1                  | Expecting            |
      | a parameter     | let g ok = 1 out field y = 1                 | let g a.b = 1 out field y = 1                | Expecting            |
      | a binding       | out field y = let ok = 1 in 1                | out field y = let a.b = 1 in 1               | Expecting            |
      | an object       | object ok = text("o") { v = 1 }              | object a.b = text("o") { v = 1 }             | Expecting            |
      | a property      | object o = text("o") { ok = 1 }              | object o = text("o") { a.b = 1 }             | Expecting            |

  @DIAG-10
  Scenario Outline: no property can take the name $kind or $args
    Given the program:
      """
      object o = text("o") { kind = 1, args = 1 }
      """
    When the program is compiled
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
      | dynamic { s } out field y = S                              | unknown name `S`              |
      | object o = text("o") { v = 1 } out field y = o.nope      | `o` has no property `nope`    |
      | out field y = nope.v                                     | `nope` is not a declared object |
      | out field a = 1 out field y = a.v                        | `a` is not a declared object  |
      | dynamic { s } out field y = s.v                            | `s` is one input leaf, and a leaf holds no members |
      | object o = text("o") { v = 1 } out field y = o           | `o` is an object, so it cannot be used as a value |
      | object o = text("o") { v = 1 } object p = text("p") { w = v } | unknown name `v`         |
      | using { k } out field y = k.v                     | `k` is one input leaf, and a leaf holds no members  |
      | let g = 1 out field y = g.v                              | `g` is not a declared object  |
      | let g a = a out field y = g.v                            | `g` is not a declared object  |
      | object o = text("o") { v = 1 } out field y = v           | unknown name `v`              |
      | object o = text("o") { v = 1 } let g = v out field y = g | unknown name `v`              |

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
    And compilation fails with "moveby-lang forbids recursion"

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
      | using { s } object o = image(s) { s = s }            | `o.s` is recursive (o.s → o.s) |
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
      dynamic { a, a }
      out field y = nope
      """
    When the program is compiled
    Then compilation fails with "duplicate dynamic input `a`"

  @DIAG-16
  Scenario: an imported function is callable
    Given the program:
      """
      import { spring } from "./lib/fn.moveby"
      out field y = spring(3)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 9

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
      out field y = 1 /* closed */
      """
    When the program is compiled
    Given the program:
      """
      out field y = 1 /* never closed
      """
    When the program is compiled
    Then compilation fails with "Expecting"

  @DIAG-20
  Scenario Outline: a field has `out field`, a name, an equals sign and one value
    Given the program:
      """
      out field y = 1
      """
    When the program is compiled
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | program               |
      | out field = 1         |
      | out field y 1         |
      | out field y =         |
      | field y = 1           |
      | out y = 1             |
      | out field y = 1 = 2   |
      | out field y, z = 1    |
      | out field field y = 1 |
      | out out field y = 1   |

  @DIAG-21
  Scenario Outline: an import has a non-empty list of names, `from` and a string
    Given the program:
      """
      import { a, b } from "x"
      out field y = 1
      """
    When the program is compiled
    Given the program:
      """
      <import>
      out field y = 1
      """
    When the program is compiled
    Then compilation fails with "Expecting"

    Examples:
      | import                 |
      | import { } from "x"    |
      | import { a } "x"       |
      | import { a } from x    |
      | import { a, } from "x" |
      | import a from "x"      |
      | import { a b } from "x" |
      | import { a } from      |
      | import { "a" } from "x" |

  # The stage order (src/compile.ts, header): parse, then collect, then the cycle, then resolve
  # and check together. A parse or lexer error stops the compile, so the semantic fault beside it
  # never reports. The message that comes back shows which stage answered.
  @DIAG-22
  Scenario Outline: a syntax error beside a semantic fault reports the syntax error
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | program                                     | message              |
      | dynamic { a, a } out field y = 1 +            | Expecting            |
      | out field y = y +                           | Expecting            |
      | out field y = nope +                        | Expecting            |
      | using { k } object o = q { v = }     | Expecting            |
      | dynamic { s } out field y = 1 $               | unexpected character |
      | dynamic { s } let                             | Expecting            |

  @DIAG-22
  Scenario: a lexer error and a parse error report together
    Given the program:
      """
      out field y = $ +
      """
    When the program is compiled
    Then compilation fails with "unexpected character"
    And compilation fails with "Expecting"

  # A stage that stops the compile hides the faults of the later stages. Each program holds
  # one fault of each of two stages, and the message that comes back names the earlier stage.
  @DIAG-23
  Scenario Outline: an earlier stage that stops hides the fault of a later stage
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "<message>"

    Examples:
      | program                                          | message                          |
      | dynamic { a, a } out field y = y                   | duplicate dynamic input `a`        |
      | let f = f let f = 1 out field y = 1              | duplicate function `f`           |
      | object o = image(k) { v = o.v }                   | `k` is not a declared using leaf  |
      | out field y = nope WHEN 1 { z = 1 }              | `z` names no output              |
      | out field y = y + nope                           | `y` is recursive (y → y)         |
      | out field y = y + max(1)                         | `y` is recursive (y → y)         |
      | let g a = a out field y = y + g                  | `y` is recursive (y → y)         |

  # Collect reports every fault it finds before it stops, and so do resolve and check.
  @DIAG-24
  Scenario Outline: the faults of one stage report together
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "<first>"
    And compilation fails with "<second>"

    Examples:
      | program                                                 | first                       | second                         |
      | dynamic { a, a } out field y = 1 WHEN 1 { z = 1 }         | duplicate dynamic input `a`   | `z` names no output            |
      | dynamic { a, a }                                          | duplicate dynamic input `a`   | a program declares no output   |
      | object o = image(k) { v = 1 } object o = image(k) { v = 2 } | `k` is not a declared using leaf | `o` is declared more than once |
      | out field y = nope + max(1)                             | unknown name `nope`         | `max` takes 2 argument(s), got 1 |
      | let g a = a out field y = g + nope                      | `g` is a function           | unknown name `nope`            |
      | let g a b = a out field y = max(1) + g(1)               | `max` takes 2 argument(s), got 1 | `g` takes 2 argument(s), got 1 |
      | object o = text("o") { v = 1 } out field y = o + o.w    | `o` is an object            | `o` has no property `w`        |

  # OQ1 (a), owner ruling 2026-11-30 (`mod-pi-tau`): no declaration slot may take `pi` or
  # `tau`, so nothing can shadow a constant. Each row is its own program, and the message
  # names the slot and states the rule. The good twin that reads the constants is CONST-01.
  # The last row is DIAG-24's rule with the new check: the duplicate reports beside it, so
  # the constant check does not stop collect.
  @CONST-04
  Scenario Outline: no declaration slot takes pi or tau
    Given the program:
      """
      <program>
      """
    When the program is compiled
    Then compilation fails with "is a constant, so it cannot name"

    Examples:
      | program                            |
      | dynamic { pi } out field y = 1       |
      | dynamic { tau } out field y = 1      |
      | using { pi } out field y = 1 |
      | out field pi = 1                   |
      | out field tau = 1                  |
      | object pi = text("P") { x = 0 }    |
      | object t = text("T") { pi = 0 }    |
      | object t = text("T") { tau = 0 }   |
      | let pi = 1 out field y = 1         |
      | let f tau = tau out field y = f(1) |
      | out field y = let pi = 1 in pi     |
      | dynamic { pi, pi } out field y = 1   |

  # A call names a function, and a constant is not one: the same first-order rule that
  # refuses `s(1)` (FN-05). The good twin is CONST-01.
  @CONST-05
  Scenario Outline: a constant cannot be called
    Given the program:
      """
      out field y = 2
      """
    When the program is compiled
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    Then compilation fails with "is a constant, so it cannot be called"
    And compilation fails with "first-order"

    Examples:
      | expression |
      | pi(1)      |
      | tau()      |
      | pi(pi)     |
