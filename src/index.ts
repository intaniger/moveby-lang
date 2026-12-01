// The public surface: text in, bytecode out.
//
// `compileSource` is the whole front end. It loads every file the program names, parses each with
// Langium, then runs the compiler stages in `compile.ts`, with the fold of `src/fold.ts` between
// emit and link. Nothing here touches the filesystem: a file the program names comes from the
// host's `resolve`, so the same entry point serves a CLI, a test, and an editor with no disk.

import {
    createDefaultCoreModule,
    createDefaultSharedCoreModule,
    EmptyFileSystem,
    inject,
    URI,
    ValueConverter,
    type LangiumCoreServices,
    type LangiumSharedCoreServices,
} from 'langium';
import { Worker } from 'node:worker_threads';
import { MovebyLangGeneratedModule, MovebyLangGeneratedSharedModule } from './generated/module.js';
import type { Program as AstProgram } from './generated/ast.js';
import { compileProgram, type CompileResult, type Diagnostic } from './compile.js';
import { labelsOf, targetUriOf, type SourceFile } from './modules.js';

export * from './compile.js';
export {
    buildFrame,
    evaluate,
    EvaluateError,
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
export { verify, VerifyError, VERIFY_CODES, type VerifyCode, type VerifyResult } from './verify.js';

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
    // Langium picks a language by the extension. A host or a path may name a file with any,
    // or with none, and every file of a program is this language.
    const named = URI.parse(uri);
    const doc = shared.workspace.LangiumDocumentFactory.fromString<AstProgram>(
        text,
        named.path.endsWith('.moveby') ? named : named.with({ path: `${named.path}.moveby` }),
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

/**
 * Reads one file the program names. `path` is the path as the program wrote it and
 * `importer` is the uri of the file that wrote it; the value is the file's text, or a
 * promise of it. `undefined` says the host has no such file.
 */
export type Resolver = (
    path: string,
    importer: string,
) => string | undefined | null | Promise<string | undefined | null>;

/** The options `compileSource` takes. */
export interface CompileSourceOptions {
    /** Reads every file the program names. Without it, a program that names a file is refused. */
    resolve?: Resolver;
}

/** The texts of one program, as the loader read them. Plain data, so it can cross to a thread. */
export interface LoadedProgram {
    /** The root first, then every file it names, each once. */
    files: { uri: string; text: string }[];
    /** Why a uri has no text here. */
    unread: Record<string, string>;
}

/**
 * The paths one text names, in text order, from its tokens: the string after `from` or
 * `move`. The
 * lexer does not recurse, so a file of any depth gives its paths here, before any parse.
 */
function namedPaths(text: string): string[] {
    const { tokens } = services().MovebyLang.parser.Lexer.tokenize(text);
    const all = tokens as { image: string; tokenType: { name: string } }[];
    const paths: string[] = [];
    for (let i = 1; i < all.length; i++) {
        const keyword = all[i - 1].tokenType.name;
        if (all[i].tokenType.name === 'STRING' && (keyword === 'from' || keyword === 'move')) {
            paths.push(ValueConverter.convertString(all[i].image));
        }
    }
    return paths;
}

/** Load every file the program names, breadth first from the root, each file once. */
async function loadProgram(
    text: string,
    uri: string,
    resolve: Resolver | undefined,
): Promise<LoadedProgram> {
    const files = [{ uri, text }];
    const unread: Record<string, string> = {};
    const seen = new Set([uri]);
    for (let i = 0; i < files.length; i++) {
        for (const path of namedPaths(files[i].text)) {
            const target = targetUriOf(path, files[i].uri);
            // A path that is no URL is the compiler's to report.
            if (target === undefined || seen.has(target)) continue;
            seen.add(target);
            if (resolve === undefined) {
                unread[target] =
                    'names a file, and this compile reads none. Pass { resolve } to compileSource: ' +
                    'it returns the text of every file the program names.';
                continue;
            }
            let read: string | undefined | null;
            let reason = 'The resolver returned no text for it.';
            try {
                read = await resolve(path, files[i].uri);
            } catch (error) {
                // A host that cannot read the file may throw. The compiler returns
                // diagnostics, so the throw becomes one.
                reason = `The resolver failed: ${error instanceof Error ? error.message : String(error)}`;
            }
            if (typeof read === 'string') files.push({ uri: target, text: read });
            else unread[target] = `resolves to no file. ${reason}`;
        }
    }
    return { files, unread };
}

/**
 * Parse every loaded file, then compile them as one program. The deep-stack thread calls
 * this too (`src/parse-worker.mjs`), so it never starts a thread itself: a program too deep
 * for the stack it runs on throws a `RangeError` to its caller.
 */
export async function compileLoaded(program: LoadedProgram): Promise<CompileResult> {
    const labels = labelsOf(program.files.map((f) => f.uri));
    const sources: SourceFile[] = [];
    const errors: Diagnostic[] = [];
    for (const [i, file] of program.files.entries()) {
        const parsed = await parse(file.text, file.uri);
        if (parsed.ok) {
            sources.push({ ast: parsed.ast, uri: file.uri });
        } else if (i === 0) {
            errors.push(...parsed.errors);
        } else {
            errors.push(
                ...parsed.errors.map((e) => ({
                    message: `${labels[i]}: ${e.message}`,
                    at: e.at === undefined ? labels[i] : `${labels[i]}:${e.at}`,
                })),
            );
        }
    }
    if (errors.length > 0) return { ok: false, errors, warnings: [], links: [] };
    return compileProgram(sources, { unread: program.unread });
}

/** Load, parse, then compile. The one call a host needs. */
export async function compileSource(
    text: string,
    uri = 'file:///input.moveby',
    options: CompileSourceOptions = {},
): Promise<CompileResult> {
    const program = await loadProgram(text, URI.parse(uri).toString(), options.resolve);
    try {
        return await compileLoaded(program);
    } catch (error) {
        // A legal program can nest deeper than one thread's stack: the parser descends per
        // `(`, and roughly fifty parenthesised groups exhaust the default stack. Re-run the
        // whole front end on a thread whose stack is sized for it, and rebuild the services
        // first — an unwind this deep leaves the shared parser reading a dead state.
        if (!(error instanceof RangeError)) throw error;
        cached = undefined;
        return compileOnDeepStack(program);
    }
}

/** The worker's stack, in MB. 128 holds nesting the grammar accepts many times over. */
const DEEP_STACK_MB = 128;

/**
 * Parse and compile on a worker thread with a deep stack. The thread returns the same
 * `CompileResult`. If even it cannot run — a host without the worker file, or a program that
 * exhausts this stack too — the depth comes back as a diagnostic, never as a throw.
 */
function compileOnDeepStack(program: LoadedProgram): Promise<CompileResult> {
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
        // The texts travel: a resolver is a function, and a function cannot cross to a thread.
        worker.postMessage(program);
    });
}
