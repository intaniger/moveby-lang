# Running a program

## Which one to use

| You want | Use |
|---|---|
| to try a program, or write a tool or a test | `init` |
| to ship a program as a file, without the compiler | `toWasm` at build time, `loadWasm` at run time |
| a frame loop that allocates nothing, or a host that is not JavaScript | `toWasm`, and [your own loader](loading-the-module.md) |
| one value, with no instance | `evaluate` |

<!-- file: engines.mjs -->
```js
import { compileSource, evaluate, init, toWasm, loadWasm } from 'moveby-lang';

const compiled = await compileSource(`dynamic { time }
using { speed }
out field x = speed * time`);
const { bytecode } = compiled;

// The interpreter.
console.log(JSON.stringify(init(bytecode, { speed: 3 }).draw({ time: 2 })));

// The WebAssembly module.
const wasm = toWasm(bytecode);
if (!wasm.ok) throw new Error(wasm.diagnostic.message);
console.log(wasm.bytes.constructor.name, JSON.stringify(loadWasm(wasm.bytes).init({ speed: 3 }).draw({ time: 2 })));

// One stateless call. The input is a flat array: dynamic inputs first, then `using` inputs.
console.log(JSON.stringify(evaluate(bytecode, [2, 3])));

// Host mistakes throw, with a stable `code`.
try {
    init(bytecode, {});
} catch (error) {
    console.log(error.code, '| name:', error.name, '| path:', error.path);
}
try {
    init(bytecode, { speed: 3 }).draw({ tme: 2 });
} catch (error) {
    console.log(error.code, '| name:', error.name, '| path:', error.path);
}
```

<!-- output: engines.mjs -->
```text
{"x":6}
Uint8Array {"x":6}
{"x":6}
using_missing | name: speed | path: undefined
dynamic_missing | name: Error | path: time
```

## The instance

`init(bytecode, using)` and `loadWasm(bytes).init(using)` give an instance with the same methods:

| Method | Does |
|---|---|
| `draw(dynamic)` | computes one frame and returns a new record |
| `reset()` | forgets every `delta` snapshot ([delta](delta.md)) |
| `snapshots()` | lists the `delta` blocks that are on ([delta](delta.md)) |
| `stats()` | counts the work per leaf ([performance](performance.md)). On a module: debug builds only. |

A `draw` that throws leaves the instance as it was. Instances share nothing with each other.

## `toWasm`

`toWasm(bytecode, options?)` returns `{ ok: true, bytes }` or `{ ok: false, diagnostic }`. It
refuses a program whose chain of calls needs too much stack (`diagnostic.kind` is `'depth'`), or
that is over a limit of the WebAssembly engine (`'too_many_params'`, `'too_many_locals'`,
`'body_too_long'`). Such a program still runs on `init`. Bytecode that breaks a rule of the
verifier gives `diagnostic.kind === 'verify'` and a stable `diagnostic.code`.

`loadWasm` compiles the module synchronously. That is fine in Node. In a browser, read
[Loading the module yourself](loading-the-module.md).

## `evaluate`

`evaluate(bytecode, record)` computes one frame and keeps nothing. Its input is **not** a nested
object. It is a flat array: the `dynamic` inputs in declared order, then the `using` inputs. It checks
only the length: a short array throws `EvaluateError` with `code: 'input_too_short'`, and a value
that is not a number becomes `NaN`, with no error.

Do not use it for a program with `delta`: such a program also needs the stored snapshot values in
the array, and only an instance keeps them.
