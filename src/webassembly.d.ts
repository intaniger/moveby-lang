// The WebAssembly JavaScript API, as this project uses it.
//
// TypeScript puts the global in `lib.dom.d.ts` only, and this project does not include the
// DOM. The `esbuild` package (a transitive dev dependency) already declares a minimal
// global `WebAssembly` namespace for its own types; this file adds the surface the wasm
// backend needs, and the two merge.

declare global {
    namespace WebAssembly {
        /** One instantiated module. */
        interface Instance {
            /** The exports, keyed by name; `$memory` is the module's `Memory`. */
            readonly exports: Record<string, unknown>;
        }
        /** One linear memory. */
        interface Memory {
            readonly buffer: ArrayBuffer;
            grow(pages: number): number;
        }
        /** One export of a module, as `Module.exports` reports it. */
        interface ExportDescriptor {
            name: string;
            kind: 'function' | 'table' | 'memory' | 'global';
        }
        /** One import of a module, as `Module.imports` reports it. */
        interface ImportDescriptor {
            module: string;
            name: string;
            kind: 'function' | 'table' | 'memory' | 'global';
        }
    }
    var WebAssembly: {
        /** Compile bytes into a module. Throws `CompileError` on bytes that do not validate. */
        Module: {
            new (bytes: Uint8Array | ArrayBuffer): WebAssembly.Module;
            exports(module: WebAssembly.Module): WebAssembly.ExportDescriptor[];
            imports(module: WebAssembly.Module): WebAssembly.ImportDescriptor[];
            customSections(module: WebAssembly.Module, name: string): ArrayBuffer[];
        };
        Instance: {
            new (module: WebAssembly.Module, imports: object): WebAssembly.Instance;
        };
        validate(bytes: Uint8Array | ArrayBuffer): boolean;
    };
}

export {};
