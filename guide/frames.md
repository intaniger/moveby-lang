# Reading a frame

A frame is one record:

- a numeric output is a number at the top level;
- an object is a record of its properties, plus `$kind` and `$args`.

<!-- file: frames.moveby -->
```moveby-lang
dynamic { position, camera { x } }
using { atlas { tree } }

out field camera_x = camera.x

object tree_1 = image(atlas.tree) { x = 12, z = 20 - position, scale = 1.5 }
object sign = text("EXIT") { x = camera.x + 2, z = tree_1.z + 4 }
```

<!-- file: frames.mjs -->
```js
import { readFileSync } from 'node:fs';
import { compileSource, init } from 'moveby-lang';

const source = readFileSync(new URL('./frames.moveby', import.meta.url), 'utf8');
const compiled = await compileSource(source);
if (!compiled.ok) throw new Error(compiled.errors[0].message);

const instance = init(compiled.bytecode, { atlas: { tree: 7 } });
const frame = instance.draw({ position: 8, camera: { x: 0.5 } });
console.log(JSON.stringify(frame, null, 2));

// `$kind` is a number. The manifest turns it back into the call name.
const { kinds } = compiled.manifest;
console.log('kinds', JSON.stringify(kinds));

for (const output of compiled.manifest.outputs) {
    if (output.type === 'field') {
        console.log(output.name, 'is the number', frame[output.name]);
    } else {
        const object = frame[output.name];
        console.log(output.name, 'is', kinds[object.$kind], 'with', JSON.stringify(object.$args), 'declared at', output.at);
    }
}
```

<!-- output: frames.mjs -->
```text
{
  "camera_x": 0.5,
  "tree_1": {
    "$kind": 0,
    "$args": [
      7
    ],
    "x": 12,
    "z": 12,
    "scale": 1.5
  },
  "sign": {
    "$kind": 1,
    "$args": [
      "EXIT"
    ],
    "x": 2.5,
    "z": 16
  }
}
kinds ["image","text"]
camera_x is the number 0.5
tree_1 is image with [7] declared at input.moveby:6
sign is text with ["EXIT"] declared at input.moveby:7
```

## `$kind`

`$kind` is a **number**: the position of the call name in `manifest.kinds`, which is sorted by name.

**Do not write the number into your code.** If the author adds a call name that sorts earlier, the
numbers after it move. Compare names: `manifest.kinds[object.$kind] === 'image'`.

On a module without a manifest, the same names are in its [host table](loading-the-module.md).

## `$args`

The arguments of the call, in order. A literal appears as written. A `using` path appears as the
value you gave to `init`. A string is the only value in a frame that is not a number.

## Keys

- An output keeps its name. An output that a `move … as` brings has a dot in its name, such as
  `a.board`. It is **one key**: read `frame['a.board']`, not `frame.a.board`.
- No program can declare a property called `$kind` or `$args`.

## Cost

Each `draw` builds a new record. If that matters in your frame loop, read the numbers from the
module's memory instead, as in [Loading the module yourself](loading-the-module.md).
