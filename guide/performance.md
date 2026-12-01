# Performance and `stats()`

## Unchanged outputs are not recomputed

An instance remembers the inputs of the frame before and the value of each leaf. A leaf runs again
only when an input it reads has changed. A constant leaf runs once.

You do not turn this on, and it does not change any value.

## `stats()`

`stats()` counts, for each leaf path, since `init`:

| Count | Means |
|---|---|
| `runs` | frames in which the leaf was computed |
| `skips` | frames in which its stored value was used |
| `calls` | extra times the leaf was computed because another output read it |

`runs + skips` is the number of frames drawn. No call clears the counts. The result is a copy.

<!-- file: stats.mjs -->
```js
import { compileSource, init, toWasm, loadWasm } from 'moveby-lang';

const { bytecode } = await compileSource(`dynamic { time }
out field ground = 0
out field sun = time * 2`);

const instance = init(bytecode, {});
for (const time of [1, 1, 2]) instance.draw({ time });
console.log(JSON.stringify(instance.stats()));

// The module has `stats()` only in a debug build.
const player = (options) => loadWasm(toWasm(bytecode, options).bytes).init({});
console.log('ordinary build:', typeof player().stats);

const debug = player({ stats: true });
for (const time of [1, 1, 2]) debug.draw({ time });
console.log('debug build:', JSON.stringify(debug.stats()));
```

<!-- output: stats.mjs -->
```text
{"ground":{"runs":1,"skips":2,"calls":0},"sun":{"runs":2,"skips":1,"calls":0}}
ordinary build: undefined
debug build: {"ground":{"runs":1,"skips":2,"calls":0},"sun":{"runs":2,"skips":1,"calls":0}}
```

On the interpreter, `stats()` is always there. A module has it only when you build it with
`toWasm(bytecode, { stats: true })`. Use that build to measure, and ship the ordinary one.

## A faster frame loop

`draw` reads your nested object and builds a new record on every call. A loop that must not allocate
reads the module's memory directly: see [Loading the module yourself](loading-the-module.md).
