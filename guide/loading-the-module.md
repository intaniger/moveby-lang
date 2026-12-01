# Loading the module yourself

`toWasm` gives one `.wasm` file with no imports. Write your own loader when you want to compile it
asynchronously, to read values without building a record, or to run it outside JavaScript.

**The contract** is in the project README, under
[A host of the WebAssembly module](../README.md#a-host-of-the-webassembly-module). Read it first.
The module never traps on a misuse, so a broken rule shows only as wrong numbers.

## What the module holds

| Export | Use |
|---|---|
| `$memory` | the memory. It never grows, so one view stays valid. |
| `$init(…using)` | call once, before the first frame |
| `$fill(…dynamic)` | call once per frame |
| `$reset()` | drops every `delta` snapshot |

A custom section named `moveby.host` is the **host table**. `decodeHostTable` reads it:

| Field | Holds |
|---|---|
| `dynamic`, `using` | input paths, in argument order. A group is flattened. |
| `outOffset` | the byte position of the results in memory |
| `leaves` | the path of each result, in memory order |
| `objects` | for each object: `name`, `firstLeaf`, `leafCount`, and its `kind` (call name and arguments) |

Find the leaves of an object with `firstLeaf` and `leafCount`. Do not split a path at a dot: an
object name can contain one.

## A loader in JavaScript

<!-- file: loader.mjs -->
```js
import { compileSource, toWasm, decodeHostTable, loadWasm } from 'moveby-lang';

// Build step: normally you write `bytes` to a .wasm file.
const compiled = await compileSource(`dynamic { position }
using { atlas { tree }, start }
object tree_1 = image(atlas.tree) { x = 12, z = start - position }
out field near = tree_1.z < 10`);
const { bytes } = toWasm(compiled.bytecode);

// ── load: once ──────────────────────────────────────────────────────────────────
const module = await WebAssembly.compile(bytes);
const [section] = WebAssembly.Module.customSections(module, 'moveby.host');
const table = decodeHostTable(new Uint8Array(section));
const { exports } = await WebAssembly.instantiate(module, {});
const words = new Float32Array(exports.$memory.buffer);
const first = table.outOffset / 4;
const out = words.subarray(first, first + table.leaves.length); // read only

// Read one number from a nested object by its path, and refuse a missing one.
const at = (values, path) => {
    const value = path.split('.').reduce((level, key) => level?.[key], values);
    if (typeof value !== 'number') throw new Error(`no number for ${path}`);
    return value;
};

const using = { atlas: { tree: 7 }, start: 50 };
exports.$init(...table.using.map((path) => at(using, path)));

// Kind arguments are fixed after `$init`. Read them once.
for (const object of table.objects) {
    const args = object.kind.args.map((a) => (a.kind === 'literal' ? a.value : words[a.slot]));
    console.log('object', object.name, object.kind.name, JSON.stringify(args));
}

// ── frame: every frame ──────────────────────────────────────────────────────────
const draw = (values) => exports.$fill(...table.dynamic.map((path) => at(values, path)));

draw({ position: 45 });
table.leaves.forEach((path, i) => console.log(path, out[i]));

// ── test your loader against `loadWasm` ─────────────────────────────────────────
const reference = loadWasm(bytes).init(using).draw({ position: 45 });
const same = table.leaves.every((path, i) => {
    const object = table.objects.find((o) => i >= o.firstLeaf && i < o.firstLeaf + o.leafCount);
    const expected = object ? reference[object.name][path.slice(object.name.length + 1)] : reference[path];
    return Object.is(out[i], expected);
});
console.log('same as loadWasm:', same);
```

<!-- output: loader.mjs -->
```text
object tree_1 image [7]
tree_1.x 12
tree_1.z 5
near 1
same as loadWasm: true
```

Rules the sample follows:

- **Check your inputs.** JavaScript turns a missing argument into `NaN` without a word.
- **Never write into the results.** The module also uses them to skip unchanged leaves.
- **Read kind arguments from memory** at the slot the host table gives. Do not look them up in your
  own `using` values: a value that `with` computes exists only there.

The sample spreads an array into `$fill`, which allocates. In a loop that must not, pass the
arguments directly: `exports.$fill(state.position, state.time)`.

## In a browser

- Use `WebAssembly.compile`, as above. `loadWasm` compiles synchronously, and browsers limit that
  for large modules.
- You do not need the compiler in the page. Build the `.wasm` file ahead of time.

> **Known issue B5: there is no browser-only entry point.** The package entry also loads the
> compiler, which needs Node. In a page, import `decodeHostTable` or `loadWasm` from the built file
> `out/src/wasm.js`. It imports only two sibling files and nothing from Node. This path is internal
> and can change. It has not been tested in a browser.

## Stack depth

`toWasm` refuses a program whose chain of calls is over half the stack that **Node** gives a module.
Other engines can have less, Safari's in particular. Test a deep program in every browser you
support.
