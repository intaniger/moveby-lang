// The public surface: text in, bytecode out.
//
// `compileSource` is the whole front end. It parses with Langium, then runs the compiler stages
// in `compile.ts`, with the fold of `src/fold.ts` between emit and link. Nothing here touches the
// filesystem, so the same entry point serves a CLI, a test, and an editor with no disk.

import {
    createDefaultCoreModule,
    createDefaultSharedCoreModule,
    EmptyFileSystem,
    inject,
    URI,
    type LangiumCoreServices,
    type LangiumSharedCoreServices,
} from 'langium';
import { Worker } from 'node:worker_threads';
import { MovebyLangGeneratedModule, MovebyLangGeneratedSharedModule } from './generated/module.js';
import type { Program as AstProgram } from './generated/ast.js';
import { compile, type CompileResult, type Diagnostic } from './compile.js';

export * from './compile.js';
export {
    buildFrame,
    evaluate,
    init,
    InitError,
    DrawError,
    inputPlanOf,
    readInputValues,
    type DrawResult,
    type DrawValues,
    type FrameOutput,
    type InputSlot,
    type Instance,
    type LeafStats,
    type ObjectRecord,
    type SnapshotEntry,
    type UsingValues,
    type Stats,
} from './evaluate.js';
export {
    encodeHostTable,
    decodeHostTable,
    hostTableOf,
    loadWasm,
    toWasm,
    LoadError,
    WasmError,
    type HostBlock,
    type HostKind,
    type HostObject,
    type HostTable,
    type ToWasmResult,
    type WasmDiagnostic,
    type WasmInstance,
    type WasmLoader,
    type WasmOptions,
} from './wasm.js';

/** Build the language services. One set is enough for a whole process. */
export function createMovebyLangServices(): {
    shared: LangiumSharedCoreServices;
    MovebyLang: LangiumCoreServices;
} {
    const shared = inject(
        createDefaultSharedCoreModule(EmptyFileSystem),
        MovebyLangGeneratedSharedModule,
    );
    const MovebyLang = inject(createDefaultCoreModule({ shared }), MovebyLangGeneratedModule);
    shared.ServiceRegistry.register(MovebyLang);
    return { shared, MovebyLang };
}

let cached: ReturnType<typeof createMovebyLangServices> | undefined;

function services(): ReturnType<typeof createMovebyLangServices> {
    if (!cached) cached = createMovebyLangServices();
    return cached;
}

/** Parse one source string. Syntax errors come back as diagnostics, never as a throw. */
export async function parse(
    text: string,
    uri = 'file:///input.moveby',
): Promise<{ ok: true; ast: AstProgram } | { ok: false; errors: Diagnostic[] }> {
    const { shared } = services();
    const doc = shared.workspace.LangiumDocumentFactory.fromString<AstProgram>(
        text,
        URI.parse(uri),
    );
    await shared.workspace.DocumentBuilder.build([doc]);

    const errors: Diagnostic[] = [
        ...doc.parseResult.lexerErrors.map((e) => ({
            message: e.message,
            at: `line ${e.line ?? '?'}`,
        })),
        ...doc.parseResult.parserErrors.map((e) => ({
            message: e.message,
            at: e.token?.image,
        })),
    ];
    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, ast: doc.parseResult.value };
}

/** Parse, then compile. The one call a host needs. */
export async function compileSource(text: string, uri?: string): Promise<CompileResult> {
    try {
        const parsed = await parse(text, uri);
        if (!parsed.ok) return { ok: false, errors: parsed.errors, warnings: [], links: [] };
        return compile(parsed.ast);
    } catch (error) {
        // A legal program can nest deeper than one thread's stack: the parser descends per
        // `(`, and roughly fifty parenthesised groups exhaust the default stack. Re-run the
        // whole front end on a thread whose stack is sized for it, and rebuild the services
        // first — an unwind this deep leaves the shared parser reading a dead state.
        if (!(error instanceof RangeError)) throw error;
        cached = undefined;
        return compileOnDeepStack(text, uri);
    }
}

/** The worker's stack, in MB. 128 holds nesting the grammar accepts many times over. */
const DEEP_STACK_MB = 128;

/**
 * Parse and compile on a worker thread with a deep stack. The thread returns the same
 * `CompileResult`. If even it cannot run — a host without the worker file, or a program that
 * exhausts this stack too — the depth comes back as a diagnostic, never as a throw.
 */
function compileOnDeepStack(text: string, uri?: string): Promise<CompileResult> {
    return new Promise((resolve) => {
        const worker = new Worker(new URL('./parse-worker.mjs', import.meta.url), {
            resourceLimits: { stackSizeMb: DEEP_STACK_MB },
        });
        const finish = (result: CompileResult): void => {
            void worker.terminate();
            resolve(result);
        };
        worker.once('message', finish);
        worker.once('error', (error: Error) =>
            finish({
                ok: false,
                errors: [
                    {
                        message:
                            `the expression nests deeper than the compiler can read ` +
                            `(${error.message})`,
                    },
                ],
                warnings: [],
                links: [],
            }),
        );
        worker.postMessage({ text, uri });
    });
}
