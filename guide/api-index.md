# moveby-lang API

Everything the package entry exports. Guides and examples are in the `guide/` folder of the
repository.

## What you will use

| Group | Names |
|---|---|
| Compile | `compileSource`, `parse`, `CompileResult`, `Diagnostic`, `Manifest`, `Resolver` |
| Run | `init`, `evaluate`, `Instance`, `DrawValues`, `UsingValues`, `DrawResult`, `ObjectRecord` |
| Observe | `Stats`, `LeafStats`, `SnapshotEntry` |
| Module | `toWasm`, `loadWasm`, `ToWasmResult`, `WasmInstance`, `WasmOptions`, `decodeHostTable`, `HostTable` |
| Errors | `InitError`, `DrawError`, `LoadError`, `WasmError` |

## Exported for tools

These serve the editor extension, the test suite and other tooling inside the repository. They are
listed in this reference because they are exported, but they can change without notice:

`compile`, `compileProgram`, `compileLoaded`, `createMovebyLangServices`, `inputPlanOf`,
`readInputValues`, `buildFrame`, `hostTableOf`, `encodeHostTable`, the link types, the bytecode
types.
