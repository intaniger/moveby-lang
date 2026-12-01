// A program of many files: which file each directive names, and what the files look like
// together. Nothing here reads a file. The front end loads every text first (`src/index.ts`),
// and these functions work on the parsed set, so the compiler core stays free of the disk.

import { URI } from 'langium';
import {
    isFieldDecl,
    isImportDecl,
    isMoveDecl,
    isObjectDecl,
    isWhenDecl,
    type FieldDecl,
    type ImportDecl,
    type MoveDecl,
    type ObjectDecl,
    type Program as AstProgram,
    type WhenDecl,
} from './generated/ast.js';
import type { Diagnostic } from './compile.js';

/** One file of a program, parsed. `uri` is the key its importers resolve to. */
export interface SourceFile {
    ast: AstProgram;
    uri: string;
}

/** A directive that names a file. */
export type Directive = ImportDecl | MoveDecl;

/**
 * The uri the path `path` names in the file at `importer`, by the rules of a relative URL.
 * `undefined` when the two do not make a URL. The loader and the compiler both come through
 * here, so the file the loader read is the file the compiler looks up. The result has the
 * one spelling `URI` gives, the root's too: `a(1).moveby` and `a%281%29.moveby` are one
 * file.
 */
export function targetUriOf(path: string, importer: string): string | undefined {
    try {
        return URI.parse(new URL(path, importer).toString()).toString();
    } catch {
        return undefined;
    }
}

/** The 1-based line a declaration starts on, for a diagnostic's `file:line`. */
export function lineOf(node: { $cstNode?: { range: { start: { line: number } } } }): number {
    return (node.$cstNode?.range.start.line ?? 0) + 1;
}

/**
 * The name each file carries in a diagnostic: its path from the root's directory, so a file
 * beside the root reads as `part.moveby` and one below it as `lib/fn.moveby`. A file outside
 * that directory reads as its basename. `uris[0]` is the root.
 */
export function labelsOf(uris: readonly string[]): string[] {
    const decode = (text: string): string => {
        try {
            return decodeURIComponent(text);
        } catch {
            return text;
        }
    };
    const root = uris[0] ?? '';
    const directory = root.slice(0, root.lastIndexOf('/') + 1);
    return uris.map((uri) =>
        decode(
            directory !== '' && uri.startsWith(directory)
                ? uri.slice(directory.length)
                : uri.slice(uri.lastIndexOf('/') + 1),
        ),
    );
}

export interface FileGraph {
    /** The file each directive names, by index. A directive with a fault has no entry. */
    targets: Map<Directive, number>;
    /** A path that names no file, and a cycle of files. */
    errors: Diagnostic[];
}

/** The directives of one file that name another file, in file order. */
function directivesOf(ast: AstProgram): Directive[] {
    return ast.declarations.filter((d): d is Directive => isImportDecl(d) || isMoveDecl(d));
}

/**
 * Join the files by their directives, and reject what makes them no program: a path that
 * names no file, and a cycle of files (owner, OQ7). `unread` says why the front end could
 * not read a uri.
 */
export function fileGraph(
    files: readonly SourceFile[],
    labels: readonly string[],
    unread: Readonly<Record<string, string>>,
): FileGraph {
    const indexOf = new Map(files.map((f, i) => [f.uri, i] as const));
    const targets = new Map<Directive, number>();
    const errors: Diagnostic[] = [];
    files.forEach((file, i) => {
        for (const d of directivesOf(file.ast)) {
            const uri = targetUriOf(d.path, file.uri);
            const target = uri === undefined ? undefined : indexOf.get(uri);
            if (target !== undefined) {
                targets.set(d, target);
                continue;
            }
            const why =
                uri === undefined
                    ? `\`${d.path}\` is not a path a program can name from \`${labels[i]}\`. ` +
                      'A path is relative to the file that writes it.'
                    : Object.hasOwn(unread, uri)
                      ? `\`${d.path}\` ${unread[uri]}`
                      : `\`${d.path}\` names no file of this program. ` +
                        'Compile with { resolve }: it returns the text of every file the program names.';
            errors.push({
                message: i === 0 ? why : `${labels[i]}: ${why}`,
                at: `${labels[i]}:${lineOf(d)}`,
            });
        }
    });

    // The cycle search: depth first from the root, which reaches every file the loader read.
    const done = new Set<number>();
    const stack: number[] = [];
    const visit = (i: number): void => {
        if (done.has(i)) return;
        stack.push(i);
        for (const d of directivesOf(files[i].ast)) {
            const target = targets.get(d);
            if (target === undefined) continue;
            const open = stack.indexOf(target);
            if (open === -1) {
                visit(target);
                continue;
            }
            const cycle = [...stack.slice(open), target].map((f) => labels[f]);
            errors.push({
                message:
                    `a cycle of files: ${cycle.join(' → ')}. ` +
                    'A file cannot name a file that names it, directly or through other files.',
                at: `${labels[i]}:${lineOf(d)}`,
            });
        }
        stack.pop();
        done.add(i);
    };
    if (files.length > 0) visit(0);
    return { targets, errors };
}

// ── instances ───────────────────────────────────────────────────────────────────

/** One declaration of an instance that has a place in output order. */
export type Item =
    | { kind: 'output'; decl: FieldDecl | ObjectDecl }
    | { kind: 'when'; decl: WhenDecl }
    | { kind: 'move'; instance: Instance };

/**
 * One file as the program holds it: the root once, and one instance for each `move` that
 * reaches a file. Two moves of one file give two instances.
 */
export interface Instance {
    /** 0 is the root; the others count up in the order the program names them. */
    id: number;
    file: number;
    /** What stands before each of this instance's output names in the result. */
    prefix: string;
    /** The instance that moves this one, and the line that does. The root has neither. */
    parent: Instance | null;
    move: MoveDecl | null;
    /** The outputs, `WHEN` blocks and moves of the file, in file order. */
    items: Item[];
}

/**
 * Expand every `move` from the root. The file graph has no cycle, so this ends. `all` holds
 * every instance, each parent before its children.
 */
export function instancesOf(
    files: readonly SourceFile[],
    targets: ReadonlyMap<Directive, number>,
    from = 0,
): { root: Instance; all: Instance[] } {
    const all: Instance[] = [];
    const expand = (
        file: number,
        prefix: string,
        parent: Instance | null,
        move: MoveDecl | null,
    ): Instance => {
        const instance: Instance = { id: all.length, file, prefix, parent, move, items: [] };
        all.push(instance);
        for (const decl of files[file].ast.declarations) {
            if (isFieldDecl(decl) || isObjectDecl(decl)) {
                instance.items.push({ kind: 'output', decl });
            } else if (isWhenDecl(decl)) {
                instance.items.push({ kind: 'when', decl });
            } else if (isMoveDecl(decl)) {
                const target = targets.get(decl);
                if (target === undefined) continue; // the file graph reported it
                const under = decl.name === undefined ? prefix : `${prefix}${decl.name}.`;
                const child = expand(target, under, instance, decl);
                instance.items.push({ kind: 'move', instance: child });
            }
        }
        return instance;
    };
    return { root: expand(from, '', null, null), all };
}

/** One name a file brings up to a file that moves it. */
export interface Exported {
    /** The file it comes from: the output's, or the one a named move names. */
    file: number;
    /** True for the name of a `move … as name`: the outputs under it are read by path. */
    move: boolean;
}

/**
 * The names a `move` without `as` puts into the moving file's namespace: the file's own
 * output names, the names its named moves give, and what its unnamed moves bring up.
 */
export function exportsOf(
    files: readonly SourceFile[],
    targets: ReadonlyMap<Directive, number>,
): (file: number) => ReadonlyMap<string, Exported> {
    const memo = new Map<number, Map<string, Exported>>();
    const of = (file: number): Map<string, Exported> => {
        let names = memo.get(file);
        if (names === undefined) {
            names = new Map();
            memo.set(file, names);
            for (const decl of files[file].ast.declarations) {
                if (isFieldDecl(decl) || isObjectDecl(decl)) {
                    names.set(decl.name, { file, move: false });
                } else if (isMoveDecl(decl)) {
                    const target = targets.get(decl);
                    if (target === undefined) continue;
                    if (decl.name !== undefined) {
                        names.set(decl.name, { file: target, move: true });
                    } else {
                        for (const [name, exported] of of(target)) names.set(name, exported);
                    }
                }
            }
        }
        return names;
    };
    return of;
}

/**
 * Every output and `WHEN` block under `instance`, with the instance that declares it, in
 * output order: a moved file's items take the place of its `move` line (owner, OQ4).
 */
export function* itemsUnder(
    instance: Instance,
): Generator<{ owner: Instance; item: Exclude<Item, { kind: 'move' }> }> {
    for (const item of instance.items) {
        if (item.kind === 'move') yield* itemsUnder(item.instance);
        else yield { owner: instance, item };
    }
}
