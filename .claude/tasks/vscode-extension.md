# vscode-extension

> Prose only — the status lives on the board (`_index.md`). Written in ASD-STE100
> (`CLAUDE.md` §5).

## Summary

Add `editors/vscode/`, a declarative VS Code extension. It highlights `.moveby` files with a
TextMate grammar and one language configuration. It runs no code. After a local install, VS
Code opens every `.moveby` file as the moveby language, with keywords, numbers, strings,
comments, builtins, constants and curves colored.

## Context

The repository has no editor support. VS Code opens a `.moveby` file as plain text, and the six
programs under `examples/` read undecorated. The Langium grammar
(`src/moveby-lang.langium:42-183`) is the source of truth for the surface: 16 word keywords, the
two-word forms `out field` and `static input`, the operators `..` and `->` beside the arithmetic
and comparison set, two comment forms, two string quotes, and one number form. The compiler
reserves twelve builtins (`src/compile.ts:210-223`), two constants `pi` and `tau`
(`src/compile.ts:306-317`), and the interpolate curves `linear` plus four spring presets
(`src/compile.ts:243-257`). A highlighter that misses one of these names shows a reserved name
as a plain identifier.

## Decision

Build a TextMate grammar. It is one static JSON file. It needs no `main`, no build step, and no
bundled `node_modules`. Its cost is a second list of the language's words, and a test holds the
two lists in sync. A Langium language-server extension was rejected for this plan: it buys
diagnostics and IntelliSense, but it needs a compiled server and a bundle — more than this plan
owes. An LSP plan can layer semantic tokens on top of this grammar later, at no rework.

## Architecture

    editors/vscode/
      package.json                  the manifest: contributes languages + grammars
      language-configuration.json   comments, brackets, auto-closing, surrounding
      syntaxes/
        moveby.tmLanguage.json      the TextMate grammar, scopeName source.moveby
      README.md                     install instructions

The grammar maps each shape the compiler knows to a scope:

    comments, strings          first, so no keyword matches inside them
    out field N                keyword.declaration + variable.other.property
    let N p1 p2 =              keyword.declaration + entity.name.function + variable.parameter
    let N =                    keyword.declaration + variable.other.readwrite
    object N                   keyword.declaration + entity.name.type
    .prop                      variable.other.property
    pi tau                     constant.language
    the twelve builtins        support.function          (src/compile.ts:210-223)
    linear + the 4 springs     support.constant.curve    (src/compile.ts:243-257)
    WHEN interpolate delta ... keyword.control
    out field object state ... keyword.declaration
    numbers                    constant.numeric
    .. -> <= >= == ... :       keyword.operator
    call f(x)                  entity.name.function
    key =                      variable.other.property

Rule order carries the semantics. The builtins sit before the call rule, so `sin(30)` keeps its
builtin color. The name rules sit before the key rule, so `b` in `let wave a b = ...` colors as
a parameter, not a property. The key rule looks ahead to `=` but not to `==`, `<=` or `>=`, so a
comparison never colors its left operand.

A vitest test (`test/editor.test.ts`) holds the grammar in sync with the Langium grammar and the
compiler. It extracts every quoted word literal from `src/moveby-lang.langium` and asserts each
one sits in a keyword rule. It asserts the twelve builtins, `pi`, `tau`, the five curves, the
range and comparison operators, and that every `#include` of the grammar resolves. The test joins
the gate through `npm test`.

## Non-goals

- No language server. Diagnostics, IntelliSense and semantic tokens stay out. They need a
  compiled `main` and a bundle. A later plan can add them on top of this grammar.
- No snippets. Nobody asked for them.
- No marketplace publish. The install path is local; the README documents it.
- No icon and no custom theme. The grammar uses standard scopes, so the default themes color it.

## Open questions

None. The one fork — TextMate grammar or language-server extension — is closed in the Decision,
with the rejected option's cost named.

## Constraints

- Commitment 2 (the runtime never parses): untouched. The grammar is a front-end artifact under
  `editors/`; no file in `runtime/` changes.
- Commitment 8 (every error is compile- or verify-time): untouched. The extension is data; it
  has no error path.
- The gate `npm run check` stays the exit condition. The new test joins it through `npm test`.
- A new surface id `S` (`editors/vscode/**`) is added to the §10 surface table, so the board's
  write-set legend stays closed.

## Phases

| # | what | writes | test gate |
|---|------|--------|-----------|
| 1 | the manifest, the language configuration, the TextMate grammar, the sync test, the README, surface `S` in §10 | `S` `T` (`test/editor.test.ts`), `CLAUDE.md` §10, `.gitignore` | `npx vitest run test/editor.test.ts`, then `npm run check` |

Comprehension gate (phase 1): the question on the board row, debt `D`. Posed at the boundary;
deferred by the executive order (R3, R8).

## References

- Tier 3, `src/moveby-lang.langium:42-183` — keywords, operators, comments, strings, numbers.
  Verified against the current tree.
- Tier 3, `src/compile.ts:210-223` — the twelve builtins and their arities.
- Tier 3, `src/compile.ts:243-257` — `linear` and the spring presets `gentle`, `wobbly`,
  `stiff`, `noWobble`.
- Tier 3, `src/compile.ts:306-317` — `pi` and `tau` as unshadowable constants.
- Tier 2, the TextMate grammar schema (martinring/tmlanguage) — the JSON shape of a grammar.
