# Programs of many files

One program can be several files.

- `import { f } from "./lib.moveby"` brings `let` functions.
- `move "./part.moveby" as name with { … }` puts another file's outputs into your program. `with`
  gives that file its `using` inputs. Its `dynamic` inputs read yours, by the same name.

The files are joined when you compile. The bytecode and the module hold one flat program. The full
rules are in [the language chapter](../docs/02-language.md), under `import` and `move`.

## The files

`many-files/lib.moveby`, shared functions:

<!-- file: many-files/lib.moveby -->
```
let ramp a b x = clamp((x - a) / (b - a), 0, 1)
```

`many-files/sign.moveby`, a part:

<!-- file: many-files/sign.moveby -->
```
import { ramp } from "./lib.moveby"

dynamic { position }
using { look, anchor }

object board = image(look) {
    z = anchor - position,
    scale = ramp(anchor - 40, anchor, position)
}
```

`many-files/main.moveby`, which uses the part twice:

<!-- file: many-files/main.moveby -->
```
dynamic { position }
using { atlas { tree, oak }, start }

move "./sign.moveby" as first  with { look = atlas.tree, anchor = start + 100 }
move "./sign.moveby" as second with { look = atlas.oak,  anchor = start + 200 }

out field gap = second.board.z - first.board.z
```

## Reading the files

**The compiler opens no file.** You pass `resolve(path, importer)`, which returns the text of the
file, a promise of it, or `undefined` if there is none.

<!-- file: many-files.mjs -->
```js
import { readFile } from 'node:fs/promises';
import { compileSource, init } from 'moveby-lang';

// The compiler opens no file. You give it each file the program names.
// `path` is what the program wrote. `importer` is the URL of the file that wrote it.
const resolve = (path, importer) =>
    readFile(new URL(path, importer), 'utf8').catch(() => undefined);

const main = new URL('./many-files/main.moveby', import.meta.url);
const compiled = await compileSource(await readFile(main, 'utf8'), main.href, { resolve });
if (!compiled.ok) throw new Error(compiled.errors[0].message);

const instance = init(compiled.bytecode, { atlas: { tree: 8, oak: 9 }, start: 0 });
console.log(JSON.stringify(instance.draw({ position: 80 }), null, 2));

for (const output of compiled.manifest.outputs) console.log(output.name, output.at);
```

<!-- output: many-files.mjs -->
```text
{
  "first.board": {
    "$kind": 0,
    "$args": [
      8
    ],
    "z": 20,
    "scale": 0.5
  },
  "second.board": {
    "$kind": 0,
    "$args": [
      9
    ],
    "z": 120,
    "scale": 0
  },
  "gap": 100
}
first.board sign.moveby:6
second.board sign.moveby:6
gap main.moveby:7
```

Note the keys `first.board` and `second.board`: each is one key of the frame. In the manifest, `at`
names the file that declares the output.

A resolver can read from anywhere. For files held in memory:

```js
const resolve = (path, importer) => files.get(new URL(path, importer).href);
```

Without a resolver, a program that names a file gets a compile error that names the path.
