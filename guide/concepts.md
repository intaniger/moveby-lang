# Concepts

## Inputs

There are two kinds of input.

| Declared with | Given to | When |
|---|---|---|
| `dynamic { … }` | `draw(values)` | every frame |
| `using { … }` | `init(bytecode, values)` | once |

Inputs can be grouped. This declares `camera.x`, `camera.y` and `atlas.tree`:

```moveby-lang
dynamic { camera { x, y } }
using { atlas { tree } }
out field side = camera.x + atlas.tree
```

Both calls take one nested object shaped like the declaration, here `{ camera: { x: 0, y: 2 } }`.
A key the program does not declare is ignored. A declared input that is missing, or is not a number,
is [an error](troubleshooting.md).

## Outputs

- `out field name = …` is one number.
- `object name = kind(…) { prop = …, … }` is a record of numbers.

Each number is a **leaf**, named by its path: `side`, or `tree_1.scale`. A program must declare at
least one output.

## Frames

A **frame** is the record that one `draw` call returns. It holds every output.
[Reading a frame](frames.md) shows its shape.

## Kinds

Every object has a **kind**, written as a call: `image(atlas.tree)`, `text("HELLO")`, `marker()`.

**The language gives a call name no meaning.** It does not know what `image` is, and it does not
check how many arguments you pass. Your code decides what each name means. An argument is a number,
a string, or the path of a `using` input.

## `WHEN`

A `WHEN` block overrides outputs while its condition holds. When two blocks that target one output
both hold, the later one in the file wins.

```moveby-lang
dynamic { time }
out field level = 0
WHEN time > 1 { level = 1 }
WHEN time > 2 { level = 2 }
```

## A frame depends only on its inputs, with one exception

The same inputs give the same frame. The exception is [`delta`](delta.md), which measures change
since a block turned on, so the instance remembers when that was.

## Numbers

There is one number type, a 32-bit float (`f32`). Your inputs are rounded to it, and so is every
result. A comparison gives 1 or 0. `sin` and `cos` take radians.

An invalid operation does not throw. It gives `NaN`, and `NaN` flows on. This program adds `0.2`
to an input and takes its square root:

<!-- file: numbers.mjs -->
```js
import { compileSource, init } from 'moveby-lang';

const compiled = await compileSource(`dynamic { a }
out field sum = a + 0.2
out field root = sqrt(a)`);
const instance = init(compiled.bytecode, {});

console.log(instance.draw({ a: 1 }));
console.log(instance.draw({ a: -1 }));
console.log(JSON.stringify(instance.draw({ a: -1 })));
```

<!-- output: numbers.mjs -->
```text
{ sum: 1.2000000476837158, root: 1 }
{ sum: -0.800000011920929, root: NaN }
{"sum":-0.800000011920929,"root":null}
```

Note two things. `1 + 0.2` is `1.2000000476837158`, because that is the nearest `f32`. And
`JSON.stringify` writes `NaN` as `null`. A `WHEN` condition that is `NaN` counts as **true**.
