# Quick start

In five minutes you will write a program, compile it, draw three frames, and run the same program
as WebAssembly. [Install](installation.md) the language first.

> **Known issue B1.** Where the code says `'moveby-lang'`, write the path of your build, for example
> `'../moveby-lang/out/src/index.js'`.

## 1. Write a program

Save this as `quick-start.moveby`:

<!-- file: quick-start.moveby -->
```moveby-lang
dynamic { time }

let ramp a b = clamp((time - a) / (b - a), 0, 1)

out field sun_height = 2 + 8 ramp(0, 4)

object title = text("HELLO") {
    x = 0, y = sun_height + 1,
    alpha = ramp(0, 2)
}

WHEN time > 3 { title.alpha = 0.5 }
```

It reads one input, `time`. It gives two outputs: a number, `sun_height`, and an object, `title`.
`WHEN` overrides `title.alpha` while `time` is above 3.

## 2. Run it

Save this as `quick-start.mjs` beside the program:

<!-- file: quick-start.mjs -->
```js
import { readFileSync } from 'node:fs';
import { compileSource, init, toWasm, loadWasm } from 'moveby-lang';

// 1. Compile the text of a program.
const source = readFileSync(new URL('./quick-start.moveby', import.meta.url), 'utf8');
const compiled = await compileSource(source);
if (!compiled.ok) {
    throw new Error(compiled.errors.map((e) => e.message).join('\n'));
}

// 2. Make an instance. This program declares no `using` input, so the object is empty.
const instance = init(compiled.bytecode, {});

// 3. Draw frames. Each call takes the dynamic inputs and returns one record.
for (const time of [0, 1, 4]) {
    console.log(time, JSON.stringify(instance.draw({ time })));
}

// 4. The same program as a WebAssembly module.
const wasm = toWasm(compiled.bytecode);
if (!wasm.ok) throw new Error(wasm.diagnostic.message);
const player = loadWasm(wasm.bytes).init({});
console.log('wasm', JSON.stringify(player.draw({ time: 1 })));
```

Then run `node quick-start.mjs`. It prints:

<!-- output: quick-start.mjs -->
```text
0 {"sun_height":2,"title":{"$kind":0,"$args":["HELLO"],"x":0,"y":3,"alpha":0}}
1 {"sun_height":4,"title":{"$kind":0,"$args":["HELLO"],"x":0,"y":5,"alpha":0.5}}
4 {"sun_height":10,"title":{"$kind":0,"$args":["HELLO"],"x":0,"y":11,"alpha":0.5}}
wasm {"sun_height":4,"title":{"$kind":0,"$args":["HELLO"],"x":0,"y":5,"alpha":0.5}}
```

## 3. Read the result

- Each frame is one record. A numeric output sits at the top level. An object is a record of its
  own.
- `$kind` is the number of the call name, here `text`. `$args` holds the arguments of the call.
- At `time` 4 the `WHEN` block holds, so `alpha` is 0.5 and not 1.
- The WebAssembly module gives the same frame as the interpreter.

## Next

- [Concepts](concepts.md): the five ideas behind what you just ran.
- [Reading a frame](frames.md): how your code uses the record.
- [Compiling a program](compiling.md): what to do when a program has a mistake.
