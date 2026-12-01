# Overview

moveby-lang is a small, pure, functional language over numbers.

A program declares its **inputs** and its **outputs**. You give it the inputs, and it gives you one
record that holds every output. That record is a **frame**.

```moveby-lang
dynamic { position }
using { tree, road_width }

out field camera_y = 2

object tree_1 = image(tree) {
    x = road_width / 2, y = 0, z = 20,
    scale = 1 + 0.2 sin(0.7 position)
}
```

- `dynamic` inputs change from frame to frame. `position` is one.
- `using` inputs are given once, before the first frame.
- `camera_y` is a numeric output. `tree_1` is an output that holds several numbers.

## What it is not

It is not an animation system and not a renderer. It computes numbers. If you want something to
move, you run the program once per frame and draw the result yourself.

It has no collections, no loops, no recursion and no effects. The only strings in a result are the
literal arguments of a [kind](concepts.md#kinds).

## From source to frame

```
 build time              load time                      every frame

 program text            bytecode  ──► init(using)      draw(dynamic) ──► frame
      │                     │               or
      ▼                     ▼          .wasm bytes ──► loadWasm ──► init(using)
 compileSource  ──►  bytecode + manifest
                            └──► toWasm ──► .wasm bytes
```

## Two ways to run a program

| | Interpreter | WebAssembly module |
|---|---|---|
| You call | `init(bytecode, using)` | `toWasm(bytecode)`, then `loadWasm(bytes).init(using)` |
| You ship | the bytecode object, in the same JavaScript process | one `.wasm` file |
| Needs the compiler at run time | the bytecode comes from it | no |
| `stats()` | always | only in a debug build |

Both give the same frames, bit for bit. [Running a program](running.md) says when to use which.

Next: [Installation](installation.md).
