*moveby-lang Handbook · Part 2 of 9 — The language*

# Grammar and surface syntax

**Every form the language accepts, and where each invariant appears in the grammar.** This part
describes the surface only. Part 3 describes what the compiler does with it.

[Index](README.md) · [1 Overview](01-overview.md) · **2 Language** ·
[3 Compiler](03-compiler.md) · [4 Bytecode](04-bytecode.md) ·
[5 Verification](05-verification.md) · [6 Runtime](06-runtime.md) ·
[7 Testing](07-testing.md) · [8 Recipes](08-recipes.md) · [9 Roadmap](09-roadmap.md)

---

## Contents

- [01 · A complete program](#01--a-complete-program)
- [02 · Declarations](#02--declarations)
- [03 · The result of one frame](#03--the-result-of-one-frame)
- [04 · Expressions](#04--expressions)
- [05 · Operator precedence](#05--operator-precedence)
- [06 · The twelve builtins](#06--the-twelve-builtins)
- [07 · Name resolution](#07--name-resolution)
- [08 · Where the invariants live in the grammar](#08--where-the-invariants-live-in-the-grammar)
- [09 · Terminals and comments](#09--terminals-and-comments)
- [10 · What the grammar accepts and what the host supplies](#10--what-the-grammar-accepts-and-what-the-host-supplies)

---

## 01 · A complete program

A program declares its inputs and its results. The inputs are a `dynamic` record, which the
host supplies every frame, and a `using` record, which the host supplies once, at init. The
results are **outputs**: numeric fields and object records. A top-level `WHEN` block overrides
one output while its condition holds.

```moveby-lang
// A scene: two kinds of output, and one override.

dynamic { position }
using { tree, road_width }

let ramp a b = clamp((position - a) / (b - a), 0, 1)

out field camera_y = 2

object tree_1 = image(tree) {
    x = road_width / 2, y = 0, z = 20,
    scale = 1 + 0.2 sin(0.7 position)
}

object hello = text("HELLO") {
    x = 0, y = 6, z = tree_1.z + 30,
    alpha = 0, height = 3 ramp(20, 35)
}

WHEN position > 20 { hello.alpha = 1 }
WHEN position > 30 { hello.alpha = 0.5, camera_y = 3 }
```

Read four things from it. `0.2 sin(0.7 position)` is implicit multiplication. `tree_1.z` is a
dotted read of another output's property, and it costs a call. Every kind is a call:
`image(tree)` binds the using leaf `tree`, and `text("HELLO")` carries its argument
literally — the language knows no call name, so the name is only a tag. The two `WHEN`
blocks sit at the top level, outside every object block, and the later one wins where both
conditions hold.

---

## 02 · Declarations

Seven forms appear at the top level. `src/moveby-lang.langium:44`

### `dynamic { … }`

```
dynamic { s, t, clock }
```

The record the host supplies every frame, one nested object shaped as the declaration is:
a number per leaf, a group of them per group. **Leaf order is the wire order.** The host's
values land in that order, and the instruction `LoadInput(i)` reads the i-th leaf. A leaf
that is missing, or holds anything but a number, throws `DrawError` with the stable code
`dynamic_missing` and the leaf's path; a key the program does not declare is ignored.
`src/moveby-lang.langium:91`

```moveby-lang
dynamic { position, camera { x, y } }
out field y = camera.x
```

```js
instance.draw({ position: 405, camera: { x: 0, y: 2 } })
```

| Rule | Where it is checked | What it rejects |
|------|---------------------|-----------------|
| At most one `dynamic` declaration | `src/compile.ts` (collect) | A second declaration, which would make the input order ambiguous |
| No duplicate input name | `src/compile.ts` (collect) | `dynamic { x, x }`, where `LoadInput` could mean either slot |

A program with no `dynamic` declaration is legal.

### `using { … }`

```moveby-lang
dynamic { position }
using { tree, road_width }
out field value = road_width / 2
```

The values the host supplies once, at init. They are appended to the input record **after the
dynamic inputs**, so a read costs the same `LoadInput`. The host binds them with
`init(bytecode, values)`, one nested object shaped as the declaration is. A declared leaf
that is missing, or holds anything but a number, throws `InitError` with the stable code
`using_missing` and the leaf's path. `src/moveby-lang.langium:99`, `src/evaluate.ts:61`

| Rule | Where it is checked | What it rejects |
|------|---------------------|-----------------|
| At most one `using` declaration | `src/compile.ts` (collect) | A second declaration |
| No duplicate using name | `src/compile.ts` (collect) | Two slots that could mean the same value |

### `out field <name> = <expr>`

```moveby-lang
out field camera_y = 2
out field focus = camera_y + 1
```

A named numeric result. Each field compiles to its own **leaf function**, and the result record
carries it under its own name. Another output reads it by its bare name — that read is a call
to the leaf. `src/moveby-lang.langium:62`

A program that declares no output is rejected: nothing would be computed. `src/compile.ts:443`

### `object <name> = <kind> { <prop> = <expr>, … }`

```moveby-lang
using { tree }
object tree_1 = image(tree) { x = 1, y = 0 }
```

A named result that is a record of numeric properties. One leaf per property, and the leaf is
named `object.property` — `tree_1.x` above. The `ID` terminal cannot spell a dot, so no user
name can ever collide with a leaf. `src/moveby-lang.langium:68`

The **kind** is a call: `name(argument, …)`. The name is any identifier, and the language
checks neither the name nor the argument count — moveby checks both from the manifest (§07).
An argument is a literal, or the path of a declared `using` leaf, whose bound value the kind
carries.
`src/moveby-lang.langium:75`, argument check at `src/compile.ts:897`

```moveby-lang
using { atlas { tree } }
object hello = text("HELLO") { x = 0, y = 6 }
object art   = image(atlas.tree) { x = 0 }
```

A literal argument is a `NUMBER` or a `STRING`. `-1` is not a literal, so `cell(-1)` does not
parse. `src/moveby-lang.langium:86`

| Rule | Where it is checked | What it rejects |
|------|---------------------|-----------------|
| No duplicate property in one object | `src/compile.ts:839` | `object t = text("t") { x = 1, x = 2 }` |
| A kind argument names a `using` leaf | `src/compile.ts:897` | `image(nope)` with no such leaf; `image(camera)` where `camera` is a group; a dynamic input |
| One top-level namespace | `src/compile.ts:877` | An object and a `let` with one name |

### `let <name> <params…> = <expr>`

```moveby-lang
let phase x = 0.6133x - 220.788
out field value = phase(400)
```

A named function. Parameters are written bare and juxtaposed. `src/moveby-lang.langium:114`

**The declaration syntax does not make the language curried.** A call site always uses
parentheses. §05 explains why that distinction carries the implicit-multiplication rule.

A zero-parameter `let` can be read by its bare name, and it can still be called — one name,
two spellings. Both cost a call.

| Rule | Where it is checked | What it rejects |
|------|---------------------|-----------------|
| No duplicate function name | `src/compile.ts` (collect) | Two `let f` declarations, where a call could mean either |
| No duplicate parameter name | `src/compile.ts` (`resolveUnit`) | `let f a a = a`, where a frame slot could mean either |

### `WHEN <condition> { <target> = <expr>, … }`

```moveby-lang
dynamic { position }
out field camera_y = 2
WHEN position > 50 { camera_y = 3 }
```

An override of one or more outputs while the condition holds. The condition is false only when
it is `0.0`; a `NaN` condition counts as true. `src/moveby-lang.langium:53`

A target names an output: an object's property as `object.property`, or a field by its bare
name. Anything else is rejected, and the message names the target. `src/compile.ts:450`

The compiler folds every block that targets one output into that output's leaf, as nested
`if`. **The last block in the file is the outermost, so it wins where two conditions both
hold.** Each block's condition and value resolve outside every object block: a bare name there
reads a top-level name, never the target's sibling — the sibling is written dotted.
`src/compile.ts` (`resolveUnit`)

### `delta <field>` — in a `WHEN` block value

```moveby-lang
dynamic { time }
out field walked = 0
WHEN time > 1 { walked = delta time }
```

The change of a dynamic input since the block turned on. `delta f` is the value of `f` now,
minus its value at the **rising edge** of the enclosing block — the first frame whose
condition holds after a frame on which it did not. On the rising edge itself, `delta f` is
`0`. A falling edge drops the snapshot, and the next rising edge takes a new one.

A frame of a program that uses `delta` depends on the frames drawn before it. The instance
holds one snapshot per pair of block and field; `init(bytecode, values)` gives you one, and
`instance.reset()` drops every snapshot, so the next frame that holds is a rising edge again.
`instance.snapshots()` reports the blocks that are on, in file order, as
`{ index: 1, values: { time: 2 } }` — a copy, which the host can read but not write, save or
restore. `index` is the block's position in its source file, on every frame; the manifest
beside the bytecode maps that index to the block's `file:line`.

The rules, and where each one is checked:

| Rule | Where it is checked | What it rejects |
|------|---------------------|-----------------|
| Only in a `WHEN` block value | `src/compile.ts` (resolve) | `delta` in a condition, a field, a property, or a function body |
| Only on a dynamic input | `src/compile.ts` (resolve) | `delta` of a using input, an output, a local, a dotted name, or an expression |
| One snapshot per pair of block and field | the compiler (collect) | Two blocks never share a slot, so their clocks are independent |
| Blocks step in dependency order | the compiler, and `verify` a second time | A condition that reads a `delta` output of a later block is sorted first; a loop between blocks is a recursion diagnostic |
| A condition that reads the field its value measures | the compiler (warning) | Not an error: the block turns on when the field passes the condition, and the measurement restarts from exactly that frame |

Two consequences worth stating. A page that jumps from 0 to 300 turns every block on in one
frame, each with its snapshot at 300, so every `delta` is `0` there. A reload restarts every
clock. And `delta` sits at the `Primary` level, so `1.5 * delta time` and `2delta time` are
products, and a `let … in` inside a block value can hold one.

### `import` and `move` — a program of many files

One program can be many files. `import` brings functions from a file. `move` puts a whole file
into the program: its outputs become outputs of the program. Both disappear at compile time. The
bytecode holds one flat program, and the runtime sees no file. `src/modules.ts`

A library file holds functions:

```
// lib.moveby
let ramp a b x = clamp((x - a) / (b - a), 0, 1)
```

A part declares every input it reads. `part.moveby`:

```moveby-lang
import { ramp } from "./lib.moveby"
dynamic { position }
using   { atlas { tree }, anchor }

object board = image(atlas.tree) { z = anchor + 25, scale = ramp(anchor, anchor + 10, position) }
```

The root is the host's contract. It moves the part, and it says what each `using` input of the
part is:

```moveby-lang
dynamic { position }
using   { atlas { tree, oak }, start }

let lane n = start + n * 120

move "./part.moveby" as a with { atlas, anchor = lane(3) + 20 }

out field a_far = a.board.z + 30
```

With `start = 0`, `atlas.tree = 8` and `position = 405` the frame is:

```
{ "a.board": { "$kind": 0, "$args": [8], "z": 405, "scale": 1 }, "a_far": 435 }
```

**`import`.**

- `import { f, g as h } from "<path>"` brings `let` functions that the named file declares. `as`
  renames one in the importing file. A name a file only imports is not one of its `let`s.
- An imported function reads **no input and no output**, directly or through a call: nothing at
  the call could supply them. Pass the value as a parameter.
- An imported name joins the importing file's one namespace. It cannot take a builtin's or a
  constant's name.
- A function that an imported function calls comes with it, and the importing file cannot call
  that helper.

**`move`.**

- `move "<path>" [as <name>] [with { … }]`. The outputs of the file take the place of the line, so
  the order of a frame's keys follows the files as if they were written in line.
- With `as a`, each key of the file gets `a.` before it: `a.board` is one key that holds one
  object. The result stays two levels deep at any depth of `move`: `act.a.board`.
- Without `as`, the keys stay. Two equal names are an error that names both files.
- A file reads a child's output by its path (`a.board.z`). It reads no `let` and no input of the
  child, and its `WHEN` cannot override a child's output.
- Each file resolves its own names. A child never reads a name of its parent.
- Every `dynamic` input of a moved file reads the root's input of the same path. The root
  declares each one, and `with` cannot bind it.

**`with`.** Each `using` input of a moved file gets its value from the `with` of its own `move`,
and from nothing else. A `move` can leave `with` out only when the file declares no `using` input.

| binding | gives |
|---------|-------|
| `anchor` | this file's `using anchor`, passed by name |
| `anchor = start + 75` | the value of the expression |
| `atlas` | each leaf of the group the moved file declares, from this file's `atlas` |
| `atlas = forest` | the same leaves, from this file's group `forest` |
| `atlas.tree = oak` | one leaf |

- A value reads literals, this file's `using` inputs and `let` functions that read no `dynamic`.
  It is fixed at init, so it reads no output either.
- A group value must hold each leaf the moved file declares. It may hold more.
- A name that the `move` leaves out is an error at the `move` line. So is a name that the moved
  file does not declare, and an input given twice.
- A middle file that passes a value declares it, also when it does not read it.

**The host reads the files.** The compiler opens nothing: `compileSource(text, uri, { resolve })`
calls `resolve(path, importer)` for each file the program names, and takes the text or a promise
of it. A path is relative to the file that writes it. A cycle of files is an error.

### Reserved words

`dynamic`, `using`, `out`, `field`, `object`, `WHEN`, `let`, `in`, `if`, `then`,
`else`, `import`, `from`, `as`, `move`, `with`, `interpolate`, `delta`. No program can use one of
them as a name.
`WHEN` keeps the owner's
capital spelling; the other keywords are lowercase.

---

## 03 · The result of one frame

`evaluate(bytecode, input)` returns the result record: fields at the top level, beside the
objects. Each object carries `$kind`, and each `$args` beside it. `src/evaluate.ts:83`

```
{
  "camera_y": 2,
  "tree_1": { "$kind": 0, "$args": [17], "x": 8, "y": 0, "z": 20, "scale": 1.2 },
  "hello":  { "$kind": 1, "$args": ["HELLO"], "x": 0, "y": 6, "z": 50,
              "alpha": 0, "height": 3 }
}
```

`$kind` is the number of the object's call name: its index in the manifest's `kinds` list,
which holds the program's kind names in name order. `$args` holds each argument's value —
a literal as written, and for a using argument the value bound at init — with numbers
rounded to `f32`. A kind with no argument gives `[]`. Every value of a frame is a number,
except the string literals in `$args`. No expression can read either key: the `ID`
terminal has no `$`.

The manifest beside the bytecode lists the same declarations for a host that validates the
program against its own rules: `kinds`, `dynamic`, `using`, one entry per output with its
type, kind, property names and `file:line`, and one entry per `delta` block as
`{ index, at }` in file order — the map from a `snapshots()` entry's `index` to the
block's line. `src/compile.ts:623`

A program of many files gives the same shape. A key behind a named move holds dots (`a.board`),
`file:line` names the file that declares the output, and a block of a named instance also says
which (`{ index, at, instance }`). A kind argument that names a `using` leaf of a moved file is
listed as what it is bound to: the root's leaf (`{ using }`), a literal, or `{ computed }` when
its `with` sets an expression, whose value only `$args` holds.

---

## 04 · Expressions

```mermaid
flowchart TD
  E["Expression"] --> L["LetIn<br/><code>let x = e in body</code>"]
  L --> IP["Interpolate<br/><code>interpolate x: a..b -&gt; c..d</code>"]
  IP --> I["IfElse<br/><code>if c then a else b</code>"]
  I --> CP["Comparison<br/><code>&lt; &gt; &lt;= &gt;= ==</code>"]
  CP --> AD["Additive<br/><code>+ -</code>"]
  AD --> ML["Multiplicative<br/><code>* / %</code>"]
  ML --> PW["Power<br/><code>^</code>"]
  PW --> UN["Unary<br/><code>-x</code>"]
  UN --> JX["Juxtaposition<br/><code>15exp(x)</code>"]
  JX --> PR["Primary<br/>call · number · name · dotted name · parens"]
```

**Fig 1** The chain is the precedence ladder, loosest at the top. Each rule delegates to the next,
so a `let` body can hold anything and a `Primary` can hold a parenthesised `let`.
`src/moveby-lang.langium:120-174`

### `let … in` — a local binding

```moveby-lang
dynamic { s }
out field value =
    let u = (s - 570) / 3 in
    2 + 25.7u - 4.9(u^2)
```

The binding is scoped to the body. `src/moveby-lang.langium:125`

Two reasons to use it, and the first is the stronger one.

1. **It removes a second copy of a value.** `(s - 570) / 3` written twice is two places for the
   same number to go stale. Change the `570` in one copy and the result is wrong in a way that
   still compiles.
2. **It computes the value once.** That saving is small. Do not use it as the argument.

A local shadows a dynamic input, a using input and a sibling of the same name — inside its own
expression only. A binding never reaches another expression, which is what keeps a `WHEN`
condition's `let` from leaking into a leaf's rest value.

### `if … then … else …`

```moveby-lang
dynamic { s }
let phase x = 0.6133x - 220.788
out field value =
    if s < 345 then 350.1
    else if s < 360 then 0.9267s + 30.3885
    else if s < 570 then s + 5 - cos(phase(s))
    else 1.2933s - 161.181
```

**The `else` is mandatory.** `src/moveby-lang.langium:144`

A branch with no `else` could produce no value. Part 5 §02 shows the proof that this requirement
serves: both arms must leave the operand stack at the same height, and an arm that produces
nothing has a different height.

### `interpolate x: a..b -> c..d [curve]` — one range onto another

```moveby-lang
dynamic { position }
out field alpha = interpolate position: 20..35 -> 0..1
out field lateral = interpolate position: 20..35 -> -13..-14 [gentle]
```

As `x` moves from `a` to `b`, the value moves from `c` to `d`. The value is exactly `c` at and
before `a`, and exactly `d` at and after `b`, for every curve. `x` and the four bounds are
expressions, so a bound can read a dynamic input, a sibling or `tree_1.z`.
`src/moveby-lang.langium:136`

It lowers to instructions the language already has. All five operands run once each, before any
branch. The end rule speaks first, and the lowering only where the rule is silent.

```
if a == b then if x < a then c else d
else if x == a then c
else
    u = (x - a) / (b - a)
    if u <= 0 then c else if u < 1 then c + (d - c) * u else d
```

| Case | Result |
|------|--------|
| `b < a` | The input range runs backward: `c` at and above `a`, `d` at and below `b`. |
| `d < c` | The value runs down. |
| `a == b` | A step: `c` before `a`, `d` from `a` onward. `-0 == 0`, so this holds from `+0` to `-0` too, where `b - a` would be `-0`. |
| `x == a` with `a` infinite | `c`, from the rule. The lowering alone would give `d` there: `x - a` is `NaN`. |
| `x` is `NaN` | `d`. It fails every comparison it enters. |
| `u` is `NaN` | `d`, at a `NaN` bound and inside an infinite range. Both progress comparisons are false. |

Three rules of shape:

- The right edge reaches as far as it can, like `if`. `-> 0..1 + 5` ends the output range at 6.
  Write `(interpolate x: 0..1 -> 0..1) + 5` to add to the result.
- Each bound is an additive expression. A comparison or another `interpolate` in a bound needs
  parentheses.
- `]` closes the form. `-> 0..1 [gentle] + 5` is a syntax error.

#### Curves

The curve is optional. With none, or with `[linear]`, the move is a straight line. The other
four are the spring presets of beat-lang. A curve name is not a reserved word.

| Curve | Passes `d` by at most | Left to move just before `b` | Stretch |
|-------|-----------------------|------------------------------|---------|
| `gentle` | 7.35% | 0.0099% | 2.273 |
| `wobbly` | 20.79% | 0.0099% | 2.154 |
| `stiff` | 5.00% | 0.0100% | 2.378 |
| `noWobble` | none before `b` | 0.0100% | 2.897 |

Percentages are of `d - c`. A spring approaches its target for ever, so each curve is run
**stretch** times faster than beat runs it. It has then all but arrived at `b`, where the value
becomes exactly `d`.

```
if u <= 0 then c else if u < 1 then d + (c - d) * y(stretch * u) else d
y(v) = exp(-4v) (cos(w v) + (4 / w) sin(w v))      w from the preset's stiffness and damping
```

The compiler writes one helper function for each spring curve a program uses, named
`$spring_gentle` and so on. A helper is not an output, and no program can name it.

> ### Two ceilings the compiler does not check
>
> One `interpolate` takes six frame slots, of the 64 the runtime has. A spring adds one level to
> the call depth, of 16. `compile` and `evaluate` accept a program past either ceiling. The Rust
> verifier rejects it with `frame_overflow` or `call_depth_overflow`.

#### Porting from beat-lang

A beat spring released at a trigger, with `OVER L`, keeps its motion when the input range starts
at the trigger and is `L` times the stretch long. Beat's default preset is `gentle`, and its
default `OVER` is 15 m.

```moveby-lang
// 1.beat-i.beat:45 — lateral BY SPRING(to -14m) OVER 15m, rest -13, trigger 30 m before the sign
dynamic { position }
object cleverse = text("CLEVERSE") {
    s = 50,
    lateral = interpolate position: s - 30 .. s - 30 + 15 * 2.273 -> -13 .. -14 [gentle]
}
```

`EXPR … OVER L RANGE t0..t1` needs no stretch. It is the straight form, into the formula's own
clock.

```moveby-lang
// 10.languages-selection.beat:105 — EXPR(motion_projectile(16, 0, t)) OVER 32.2222975719m
// RANGE 0..1.5649215929
dynamic { position }
let motion_projectile e0 v0 t = e0 + v0 t - 4.9(t^2)
let start = 100    // a placeholder for this line's trigger position
out field elevation =
    let t = interpolate position: start .. start + 32.2222975719 -> 0 .. 1.5649215929
    in motion_projectile(16, 0, t)
```

### `f(a, b)` — a call

```moveby-lang
let arc e0 v0 u = e0 + v0 u - 4.9(u^2)
out field height = arc(2, 20, 0.5)
```

Parentheses are required. This is the only application form in the language, and a call always
names a function — a call never reads a sibling or an output.
`src/moveby-lang.langium:170`

### `object.property` — a dotted read

```moveby-lang
object tree_1 = text("t") { z = 20 }
object hello = text("HELLO") { z = tree_1.z + 30 }
```

A dotted read names an object, then one of its properties. It is legal everywhere, also inside
that object's own block, where it is the one spelling that bypasses the sibling rule. The read
compiles to a call to the other leaf, and the leaf re-runs per read — nothing caches a value
inside a frame.

### Implicit multiplication

```moveby-lang
dynamic { t }
out field value = 15exp(-1.2 t) + 4.9(t^2)
```

A term next to a term means multiplication. `src/moveby-lang.langium:167`

### `a % b` — the Euclidean remainder

```moveby-lang
dynamic { time }
out field u = (time - 3) % 4 / 4
```

`%` binds like `*` and `/`, from left to right, at the same level (`src/moveby-lang.langium:155`).
Its value is the Euclidean remainder, `a - |b|·trunc(a / |b|)`, always in `[0, |b|)`. The value is
computed the way Rust's `f32::rem_euclid` computes it.

A negative dividend is normal — a drive by scroll position, a negative phase — and it is where
`%` differs from the remainder of C or JavaScript:

| Expression | C, JavaScript | moveby-lang |
|------------|---------------|-------------|
| `-1 % 3`   | −1            | 2           |
| `1 % -3`   | 1             | 1           |
| `-1 % -3`  | −1            | 2           |

The fold of an oscillator is the reason. The beat engine folds `time + phase` into one cycle
before it reads the wave off the fold:

```
  time ──► + phase ──► rem_euclid(period) ──► ÷ period ──► u ∈ [0, 1) ──► wave(u) ──► × amp
                       └──── the fold ────┘                              │
                                                     sine:     sin(TAU · u)
                                                     triangle: 1 − 4·|((u + 0.25) mod 1) − 0.5|
```

With `%` an oscillator is an ordinary `let`, and it follows the engine's own steps up to the
`sin`:

```moveby-lang
dynamic { time }
let tri time amp period phase =
    let u = (time + phase) % period / period in
    amp * (1 - 4 * abs((u + 0.25) % 1 - 0.5))
out field bob = tri(time, 2, 4, -3)
```

The edge values, each measured against `f32::rem_euclid`:

| Expression       | Value      | Why |
|------------------|------------|-----|
| `x % 0`          | `NaN`      | No trap, as for `x / 0`. |
| `-0 % 3`         | `-0`       | The fix `r < 0` never runs, so the sign survives. |
| `Infinity % 3`   | `NaN`      | The truncated remainder of an infinity is `NaN`. |
| `5 % Infinity`   | `5`        | |
| `-5 % Infinity`  | `Infinity` | The fix adds `|b|`. |
| `-1e-10 % 1`     | `1`        | The fix rounds up to `|b|`. Every wave gives the same value at `u = 1` as at `u = 0`, so the wrap stays seamless. |

### The constants `pi` and `tau`

```moveby-lang
out field turn = tau
```

`pi` is the `f32` value nearest π, and `tau` is the `f32` value nearest 2π — one turn.
`2 * pi` and `tau` give the same bits, because a product by 2 is exact. A constant reads by
its bare name and compiles to one `Push`, with no call. `2pi` is `2 * pi`, by juxtaposition.

No declaration may take either name — not a dynamic input, a using input, a field, an object, a
property, a function, a parameter or a local binding — so nothing can shadow a constant, and
`pi(1)` is a diagnostic. Names beside them — `pin`, `PI`, `tau_x` — stay ordinary names.

---

## 05 · Operator precedence

Loosest first. Every row cites the grammar rule that sets it.

| Level | Operators | Associativity | Grammar |
|-------|-----------|---------------|---------|
| 1 | `let … in` | — | `src/moveby-lang.langium:125` |
| 2 | `interpolate … : a..b -> c..d [curve]` | — | `src/moveby-lang.langium:136` |
| 3 | `if … then … else` | — | `src/moveby-lang.langium:144` |
| 4 | `<` `>` `<=` `>=` `==` | **None.** `a < b < c` is a syntax error. | `src/moveby-lang.langium:149` |
| 5 | `+` `-` | Left | `src/moveby-lang.langium:152` |
| 6 | `*` `/` `%` | Left | `src/moveby-lang.langium:155` |
| 7 | `^` | **Right.** `2^3^2` is `2^(3^2)` = 512. | `src/moveby-lang.langium:159` |
| 8 | unary `-` | Prefix | `src/moveby-lang.langium:162` |
| 9 | juxtaposition | Left | `src/moveby-lang.langium:167` |
| 10 | call · number · name · dotted name · `delta …` · `( … )` | — | `src/moveby-lang.langium:170` |

> ### Comparison is not chainable, and that is deliberate
>
> `src/moveby-lang.langium:149` uses `?` and not `*`. So the rule accepts **at most one** comparison
> operator.
>
> `1 < 2 < 3` is therefore a syntax error, not a silently grouped expression. In a language that
> chained it left, `1 < 2 < 3` would evaluate as `(1 < 2) < 3`, which is `1 < 3`, which is `1`.
> That result is true for the wrong reason and gives no warning.
>
> A rejected program is cheaper than a program that computes the wrong number.

---

## 06 · The twelve builtins

Six take one argument, three take two, two take three, and one takes four.
`src/compile.ts` (builtins table)

| Builtin | Arity | Definition | Note |
|---------|-------|------------|------|
| `sin(x)` | 1 | sine, radians | |
| `cos(x)` | 1 | cosine, radians | |
| `sqrt(x)` | 1 | square root | A negative argument gives `NaN`. No check. |
| `abs(x)` | 1 | absolute value | |
| `sign(x)` | 1 | `-1`, `0`, or `1` | **`sign(0)` is `0`.** See the note below. |
| `exp(x)` | 1 | e to the power x | |
| `max(a, b)` | 2 | the larger | |
| `min(a, b)` | 2 | the smaller | |
| `step(edge, x)` | 2 | `0.0` when `x < edge`, else `1.0` | `runtime/src/eval.rs` |
| `mix(a, b, t)` | 3 | `(1 - t) * a + t * b` | A linear blend. |
| `clamp(x, lo, hi)` | 3 | `x` held inside `[lo, hi]` | |
| `select(edge, x, a, b)` | 4 | `a` when `x < edge`, else `b` | |

> ### `sign(0)` is zero, and the Rust standard library disagrees
>
> Rust's `f32::signum` returns `1.0` for positive zero. That is not the sign function this
> language means, so `runtime/src/eval.rs` tests for zero first and returns `0.0`.
>
> The test `sign_of_zero_is_zero` in `runtime/tests/runtime.rs` pins this. Without it a later
> simplification to `x.signum()` would look correct and change every program that reads
> `sign(0)`.

### `step`, `mix` and `select` encode a choice as arithmetic

These three compute a branch without taking one. `mix(a, b, step(e, x))` gives `a` when
`x < e`, and `b` otherwise.

They are in the language because the instruction set carries them. **Prefer `if` for a real
choice.** The arithmetic form computes every arm on every call, including the arm it discards. A
real branch evaluates one arm.

---

## 07 · Name resolution

One namespace holds every top-level name: dynamic inputs, using inputs, `let` functions, fields
and objects. Two top-level declarations with one name are a compile error, and the message says
so. `src/compile.ts:413`

A bare name resolves in this order. `src/compile.ts` (`resolveUnit`)

1. **A local**: a parameter, or a `let … in` binding. It shadows everything else.
2. **A sibling**, inside an object block only: a property of that object. The read is a call to
   that leaf.
3. **The top-level namespace**: a dynamic input or a using input reads its wire slot; a field
   and a zero-parameter `let` cost a call to their leaf; a `let` with parameters keeps the
   first-order error; an object is not a value, and the message names the dotted read.

The sibling rule has consequences worth stating:

- A property that reads its own bare name is a cycle. `x = x + 1` does not read a top-level `x`.
- A shadowed zero-parameter `let` stays reachable as `name()`. A call always names a function.
- A shadowed dynamic input, using input or field has no spelling inside that block.
- A `let` function body never sees a sibling. The rule follows the position in the source.
- The kind slot is not a read. It is always a call; its argument is a literal or a using path.

A **dotted** name `tree_1.z` always names the object's property, in every scope.

A **`WHEN`** condition and value sit outside every object block, so step 2 never applies there.
A sibling is written dotted.

The outputs a `move` brings are in the top-level namespace too. Without `as`, each keeps its
name. With `as`, the move's name is the top-level name, and a path through it names one output
(`act.a.board.z`). The names of moves and the names of outputs share the one namespace, so a path
has one reading.

---

## 08 · Where the invariants live in the grammar

Part 1 §04 names four invariants. Each one is a specific absence or a specific requirement in
`src/moveby-lang.langium`.

| Invariant | Where in the grammar | What enforces it |
|-----------|----------------------|------------------|
| **First-order** | No lambda rule exists. `Param` is a bare `name=ID` at `:117`. The only application form is `ID '(' args ')'` at `:170`. | The grammar cannot express a function value. The compiler also rejects a mention of a function name outside a call, in `resolveUnit`. |
| **Strict** | Not in the grammar. There is no `lazy` form and no thunk syntax. | The evaluator. `runtime/src/eval.rs` evaluates operands before the operation. |
| **No recursion** | Not in the grammar. The grammar cannot express the restriction. | Two layers: the compiler finds the cycle over the resolved call edges (`src/compile.ts:1205`), and `runtime/src/verify.rs` rejects it on the call graph. The compiler's check covers leaves and value reads, not only functions. |
| **Total branches** | `IfElse` at `:144` requires `'else' whenFalse=Expression`. There is no optional-else alternative. | The grammar. A missing `else` is a parse error. |

> ### Two invariants the grammar cannot state
>
> **Strictness** and **no recursion** are absent from the grammar on purpose. A grammar describes
> shape. Neither property is a shape.
>
> Strictness is a property of the evaluator. Recursion is a property of the whole call graph, and
> a rule in `src/moveby-lang.langium` can see only one declaration at a time.
>
> So both live where they can be checked. This is why the compiler's cycle check exists, and why
> `runtime/src/verify.rs` exists even though the compiler already checked. Part 1 §02 gives
> the reason for the second copy.

---

## 09 · Terminals and comments

```
hidden terminal WS:         /\s+/              src/moveby-lang.langium:176
hidden terminal ML_COMMENT: /\/\*[\s\S]*?\*\// src/moveby-lang.langium:177
hidden terminal SL_COMMENT: /\/\/[^\n\r]*/     src/moveby-lang.langium:178

terminal NUMBER:            /[0-9]+(\.[0-9]+)?/  src/moveby-lang.langium:180
terminal ID:                /[_a-zA-Z][\w_]*/    src/moveby-lang.langium:181
terminal STRING:            /"[^"]*"|'[^']*'/    src/moveby-lang.langium:182
```

| Terminal | What it accepts | What it rejects, and the consequence |
|----------|-----------------|-------------------------------------|
| `NUMBER` | `0`, `1`, `3.14`, `220.788` | No sign, no exponent. `-5` is unary minus applied to `5`. `1e6` does not parse — write `1000000`. |
| `ID` | `s`, `_clock`, `phase2` | No leading digit, and no `$` — which is why no property can collide with `$kind` or `$args`. A leading underscore is allowed and carries no special meaning. |
| `STRING` | Either quote style | Used by an `import`'s path, and by a call kind's arguments. |

> ### `1e6` parses, and it does not mean a million
>
> `src/moveby-lang.langium:180` accepts digits and one optional decimal point. There is no exponent
> form.
>
> The interesting part is that `1e6` **does not fail at the lexer**. `NUMBER` matches `1`, `ID`
> matches `e6`, and the juxtaposition rule at `:167` reads the pair as multiplication. So `1e6`
> compiles as `1 * e6` and the error is:
>
> ```
> unknown name `e6`
> ```
>
> That message is true and it does not name the cause. Worse, a program that happens to declare
> `e6` gets a different error again — the first-order rule, because `e6` is then a function:
>
> ```
> `e6` is a function, so it cannot be used as a value. moveby-lang is first-order: write `e6(…)` to call it.
> ```
>
> **This is the cost of implicit multiplication, and it is a real cost.** Write large constants
> in full: `1000000` parses and gives the expected value. Part 9 lists an exponent form as a
> to-do item.

## 10 · What the grammar accepts and what the host supplies

A program that names a file asks the host for it.

```moveby-lang
import { spring, lerp } from './lib/fn.moveby'
out field value = 1
```

The compiler follows each `import` and `move` (§02), and each file comes from the host:
`compileSource(text, uri, { resolve })`. A compile with no resolver, or a resolver that returns
nothing, is a diagnostic that names the path. A file the program names is checked like the root:
a duplicate in it, or an unknown name in it, is a diagnostic of the program, with the file's name
in it.

---

> Sources read for this part: `src/moveby-lang.langium` in full, `src/compile.ts`, `src/evaluate.ts`,
> `runtime/src/eval.rs`, `runtime/tests/runtime.rs`, and `examples/`. The precedence table in §05 was
> derived from the delegation chain in the grammar, not from a comment. The `import` behaviour in
> §10 was checked by reading which declaration types the compiler's collect stage filters for. Line
> references point at the source as read on **2026-11-29**. **Names and rules are stable. Line
> numbers move.**
