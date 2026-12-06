# Language tour

For people who write programs. Each form is listed once. Its full rules are in the language
chapter of the handbook, in the source repository, in the section of the same name.

> **Known issue B3.** The front page of the handbook still describes an older language (one number
> out, no state between calls). The language chapter is current.

| Form | What it does |
|---|---|
| `dynamic { a, g { b } }` | declares the inputs of every frame |
| `using { a }` | declares the inputs given once |
| `out field name = …` | a numeric output |
| `object name = kind(…) { … }` | an output with several numbers |
| `let name a b = …` | a function, or a named value |
| `let … in …` | a local name inside an expression |
| `if … then … else …` | a choice |
| `WHEN condition { target = … }` | an override while the condition holds |
| `delta input` | the change of a dynamic input since the block turned on |
| `interpolate x: a..b -> c..d [curve]` | maps one range onto another, with an optional curve |
| `a % b` | the remainder, never negative: `-1 % 3` is 2 |
| `pi`, `tau` | constants |
| `2x`, `0.5 sin(t)` | multiplication without `*` |
| `import { f } from "…"` | brings functions from another file |
| `move "…" as name with { … }` | puts another file's outputs into this program |

All of them in one program:

```moveby-lang
dynamic { time }
using { speed }

let ramp a b = clamp((time - a) / (b - a), 0, 1)

out field phase = (time * speed) % tau
out field eased = interpolate time: 0..2 -> 0..10 [gentle]

object dot = marker() {
    x = let r = 3 in r cos(phase),
    y = if time > 1 then 2ramp(1, 3) else 0
}

out field since = 0
WHEN time > 1 { since = delta time }
```

The chapter also lists the reserved words, the twelve built-in functions and operator precedence.
A function is never a value, and no function can call itself.
