# Errors and troubleshooting

## Errors

| When | What you see | Meaning and fix |
|---|---|---|
| import or build | `TypeError: Object.groupBy is not a function` | Node is too old (18 or 20). Use 22 or newer. |
| import | `ERR_MODULE_NOT_FOUND` for `moveby-lang` | The package is not installed in this project. Install it: [installation](installation.md). |
| compile | `ok: false` with `errors` | A mistake in the program. Read `message`. The compiler does not throw for this. |
| compile | "names a file, and this compile reads none" | Pass [`resolve`](many-files.md). |
| compile | "nests deeper than the compiler can read" | The program outgrows even the deep-stack thread. Split the expression. |
| `toWasm` | `ok: false`, `diagnostic.kind === 'depth'` | The chain of calls is too deep for a module. The program still runs on `init`. |
| `toWasm` | `ok: false`, `diagnostic.kind` is `'too_many_params'`, `'too_many_locals'` or `'body_too_long'` | The program is over a limit of the WebAssembly engine: more than 1,000 inputs of one kind or parameters of one `let`, or more than 50,000 locals in one function. The program still runs on `init`. |
| `toWasm` | `ok: false`, `diagnostic.kind === 'verify'`, with `diagnostic.code` | The bytecode breaks a rule of the verifier. The compiler never writes such bytecode. Read `code`. |
| `init`, `evaluate` | `VerifyError`, with `error.code` | The same refusal of the verifier, from the interpreter. |
| `init` | `InitError`, `code: 'using_missing'` | A `using` input is missing or not a number. The path is in `error.path`. |
| `draw` | `DrawError`, `code: 'dynamic_missing'` | A `dynamic` input is missing or not a number. The path is in `error.path`. |
| `evaluate` | `EvaluateError`, `code: 'input_too_short'` | The flat array is too short. See [`evaluate`](running.md#evaluate). |
| `loadWasm` | `LoadError` | Not a moveby-lang module, or one from a different version of the compiler. |
| `loadWasm` | `WebAssembly.CompileError` | The bytes are not a WebAssembly module. |
| `toWasm` | `WasmError` thrown | A fault inside the compiler or `toWasm`: the verifier passed the program. Report it with the program. |

Test `error.code` where there is one, not the message.

## Odd values

| Symptom | Likely cause |
|---|---|
| a value is `NaN`, or `null` after `JSON.stringify` | `0 / 0`, or `sqrt` of a negative number, somewhere upstream |
| a `WHEN` block is always on | its condition is `NaN`, which counts as true |
| `0.2` comes back as `0.20000000298023224` | every number is a 32-bit float |
| `$kind` changed after an edit | a new call name moved the numbers ([frames](frames.md#kind)) |
| `delta` stays 0 | this is the rising edge, the condition was false on the frame before, or `reset()` was called |
| a trap while drawing, in one browser only | [stack depth](loading-the-module.md#stack-depth) |

## Known issues

| Id | Issue | What to do |
|---|---|---|
| B3 | The front pages of the handbook describe an older version of the language. | Trust this guide and [the language tour](language-tour.md). |
| B5 | There is no entry point for a browser that leaves out the compiler. | See [In a browser](loading-the-module.md#in-a-browser). |
