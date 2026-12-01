// The modules gate: `import`, `move`, `as` and `with` — one program from many files.
//
// The tests compile a program from a set of texts, as a host would: the resolver is a map.
// `.claude/tasks/modules.md` holds the plan, and each `modules:` block is one phase's gate.

import { describe, expect, test } from 'vitest';
import {
    compileSource,
    evaluate,
    init,
    loadWasm,
    toWasm,
    type Bytecode,
    type CompileResult,
    type DrawValues,
    type UsingValues,
} from '../src/index.js';

/** The files of a program beside its root `scene.moveby`, keyed by path from that directory. */
type Files = Record<string, string>;

const ROOT = 'file:///program/scene.moveby';

/** Compile `root` against a set of files, as a host with those files would. */
function compileWith(files: Files, root: string): Promise<CompileResult> {
    return compileSource(root, ROOT, {
        resolve: (path, importer) => {
            const key = new URL(path, importer).toString().replace('file:///program/', '');
            return Object.hasOwn(files, key) ? files[key] : undefined;
        },
    });
}

/** Compile and fail the test on any diagnostic. */
async function build(files: Files, root: string): Promise<Bytecode> {
    const result = await compileWith(files, root);
    if (!result.ok) {
        throw new Error(
            'expected a clean compile, got:\n  ' + result.errors.map((e) => e.message).join('\n  '),
        );
    }
    return result.bytecode;
}

/** Compile and return the messages, failing if it unexpectedly succeeded. */
async function errorsWith(files: Files, root: string): Promise<string> {
    const result = await compileWith(files, root);
    if (result.ok) throw new Error('expected a rejection, but the program compiled');
    return result.errors.map((e) => e.message).join('\n');
}

/** One frame on the interpreter and on the module: the two must be the same record. */
function frameOf(b: Bytecode, using: UsingValues = {}, dynamic: DrawValues = {}) {
    const interpreted = init(b, using).draw(dynamic);
    const bytes = toWasm(b);
    if (!bytes.ok) throw new Error(bytes.diagnostic.message);
    const compiled = loadWasm(bytes.bytes).init(using).draw(dynamic);
    expect(compiled).toEqual(interpreted);
    return interpreted;
}

// ── phase 1: files and import ───────────────────────────────────────────────────

describe('modules: import', () => {
    test('an imported function is callable and gives the same bits as a local copy', async () => {
        const ramp = 'let ramp a b x = clamp((x - a) / (b - a), 0, 1)';
        const imported = await build(
            { 'lib.moveby': ramp },
            'import { ramp } from "./lib.moveby"\ndynamic { position }\nout field y = ramp(10, 20, position)',
        );
        const local = await build(
            {},
            `dynamic { position }\n${ramp}\nout field y = ramp(10, 20, position)`,
        );
        for (const position of [5, 10, 15, 20, 25, -0, 1e-45, NaN, Infinity]) {
            const a = evaluate(imported, [position]).y as number;
            const b = evaluate(local, [position]).y as number;
            expect(Object.is(a, b), `at position ${position}: ${a} and ${b}`).toBe(true);
        }
        expect(frameOf(imported, {}, { position: 15 }).y).toBe(0.5);
    });

    test('import as renames a function in the importing file', async () => {
        const files = { 'lib.moveby': 'let f x = x + 1' };
        const b = await build(files, 'import { f as g } from "./lib.moveby"\nout field y = g(4)');
        expect(frameOf(b).y).toBe(5);
        // The declared name is not in the importing file: only the alias is.
        expect(
            await errorsWith(files, 'import { f as g } from "./lib.moveby"\nout field y = f(4)'),
        ).toContain('unknown function `f`');
        // Two files with one function name, both imported, each under its own name.
        const two = await build(
            { 'a.moveby': 'let f = 1', 'b.moveby': 'let f = 20' },
            'import { f } from "./a.moveby"\nimport { f as other } from "./b.moveby"\nout field y = f() + other()',
        );
        expect(frameOf(two).y).toBe(21);
    });

    test('an imported function that reads an input, also through a call, is a diagnostic', async () => {
        const refused = async (lib: string): Promise<string> =>
            errorsWith({ 'lib.moveby': lib }, 'import { f } from "./lib.moveby"\nout field y = f(1)');
        // Directly.
        expect(await refused('dynamic { k }\nlet f x = x + k')).toContain(
            '`f` reads the input `k` of `lib.moveby`, so it cannot be imported',
        );
        // Through a call.
        expect(
            await refused('using { anchor }\nlet helper x = x + anchor\nlet f x = helper(x)'),
        ).toContain('`f` reads the input `anchor` of `lib.moveby`');
        // Through a bare read of a zero-parameter `let`: the other spelling of a call.
        expect(await refused('dynamic { k }\nlet base = k\nlet f x = x + base')).toContain(
            '`f` reads the input `k` of `lib.moveby`',
        );
        // A group leaf, and a read in a dead arm: the rule is about the text, not the run.
        expect(
            await refused('dynamic { camera { x } }\nlet f x = if 0 then camera.x else x'),
        ).toContain('`f` reads the input `camera.x` of `lib.moveby`');
        // An output of the exporting file cannot be read either.
        expect(await refused('out field o = 1\nlet f x = x + o')).toContain(
            '`f` reads the output `o` of `lib.moveby`',
        );
        expect(await refused('object o = text("o") { v = 1 }\nlet f x = x + o.v')).toContain(
            '`f` reads the output `o.v` of `lib.moveby`',
        );
        // Two files down: the diagnostic names the file that holds the read.
        expect(
            await errorsWith(
                {
                    'lib.moveby': 'import { g } from "./deep.moveby"\nlet f x = g(x)',
                    'deep.moveby': 'dynamic { k }\nlet g x = x + k',
                },
                'import { f } from "./lib.moveby"\nout field y = f(1)',
            ),
        ).toContain('`f` reads the input `k` of `deep.moveby`');
        // The good twins: a parameter and a `let … in` name that match an input's spelling
        // read no input.
        const shadowed = await build(
            { 'lib.moveby': 'dynamic { k }\nlet f k = k + 1\nlet g x = let k = x in k * 2' },
            'import { f, g } from "./lib.moveby"\nout field y = f(1) + g(3)',
        );
        expect(frameOf(shadowed).y).toBe(8);
    });

    test('a helper of an imported function does not enter the importer\'s namespace', async () => {
        const files = { 'lib.moveby': 'let helper x = x * 2\nlet f x = helper(x)' };
        const b = await build(files, 'import { f } from "./lib.moveby"\nout field y = f(3)');
        expect(frameOf(b).y).toBe(6);
        expect(
            await errorsWith(files, 'import { f } from "./lib.moveby"\nout field y = helper(3)'),
        ).toContain('unknown function `helper`');
        // So the importer can declare the helper's name for itself, and each reaches its own.
        const own = await build(
            files,
            'import { f } from "./lib.moveby"\nlet helper x = x + 100\nout field y = f(3) + helper(0)',
        );
        expect(frameOf(own).y).toBe(106);
    });

    test('two files can each have a helper with one name', async () => {
        // `a` declares its own `helper`; `b` imports a `helper` of the same spelling from `c`.
        const b = await build(
            {
                'a.moveby': 'let helper x = x + 1\nlet f x = helper(x)',
                'b.moveby': 'import { helper } from "./c.moveby"\nlet g x = helper(x)',
                'c.moveby': 'let helper x = x * 10',
            },
            'import { f } from "./a.moveby"\nimport { g } from "./b.moveby"\nout field y = f(1) + g(1)',
        );
        expect(frameOf(b).y).toBe(12);
        // A path is relative to the file that writes it.
        const nested = await build(
            {
                'lib/a.moveby': 'import { g } from "./b.moveby"\nlet f x = g(x)',
                'lib/b.moveby': 'let g x = x + 7',
            },
            'import { f } from "./lib/a.moveby"\nout field y = f(1)',
        );
        expect(frameOf(nested).y).toBe(8);
    });

    test('an import cycle is a diagnostic that names the cycle', async () => {
        const errors = await errorsWith(
            {
                'a.moveby': 'import { g } from "./b.moveby"\nlet f x = g(x)',
                'b.moveby': 'import { f } from "./a.moveby"\nlet g x = f(x)',
            },
            'import { f } from "./a.moveby"\nout field y = f(1)',
        );
        expect(errors).toContain('a cycle of files: a.moveby → b.moveby → a.moveby');
        // A file that names itself, and a cycle through the root.
        expect(
            await errorsWith(
                { 'a.moveby': 'import { f } from "./a.moveby"\nlet f = 1' },
                'import { f } from "./a.moveby"\nout field y = f()',
            ),
        ).toContain('a cycle of files: a.moveby → a.moveby');
        expect(
            await errorsWith(
                {
                    'a.moveby': 'import { r } from "./scene.moveby"\nlet f = 1',
                    'scene.moveby': 'let r = 1',
                },
                'import { f } from "./a.moveby"\nlet r = 1\nout field y = f()',
            ),
        ).toContain('a cycle of files: scene.moveby → a.moveby → scene.moveby');
        // A diamond is no cycle.
        const diamond = await build(
            {
                'a.moveby': 'import { base } from "./base.moveby"\nlet f = base() + 1',
                'b.moveby': 'import { base } from "./base.moveby"\nlet g = base() + 2',
                'base.moveby': 'let base = 10',
            },
            'import { f } from "./a.moveby"\nimport { g } from "./b.moveby"\nout field y = f() + g()',
        );
        expect(frameOf(diamond).y).toBe(23);
        // Recursion inside an imported file is the language's own rule, and names the file.
        expect(
            await errorsWith(
                { 'lib.moveby': 'let f x = g(x)\nlet g x = f(x)' },
                'import { f } from "./lib.moveby"\nout field y = f(1)',
            ),
        ).toContain('lib.moveby: `f` is recursive (f → g → f)');
    });

    test('a missing file and a missing name are diagnostics', async () => {
        const program = 'import { f } from "./x.moveby"\nout field y = f(1)';
        // No resolver at all.
        const bare = await compileSource(program);
        expect(bare.ok ? '' : bare.errors[0].message).toContain(
            '`./x.moveby` names a file, and this compile reads none',
        );
        // A resolver with no such file, and a resolver that throws.
        expect(await errorsWith({}, program)).toContain('`./x.moveby` resolves to no file');
        const thrown = await compileSource(program, ROOT, {
            resolve: async () => {
                throw new Error('disk on fire');
            },
        });
        expect(thrown.ok ? '' : thrown.errors[0].message).toContain(
            'The resolver failed: disk on fire',
        );
        expect(thrown.ok ? '' : thrown.errors[0].at).toBe('scene.moveby:1');
        // A path that no URL can hold.
        expect(
            await errorsWith({}, 'import { f } from "http://["\nout field y = 1'),
        ).toContain('is not a path a program can name');
        // A file with no such function. A name it only imports is not one of its `let`s.
        expect(await errorsWith({ 'x.moveby': 'let g x = x' }, program)).toContain(
            '`f` is not a `let` of `x.moveby`',
        );
        expect(
            await errorsWith(
                {
                    'x.moveby': 'import { f } from "./y.moveby"\nlet g = 1',
                    'y.moveby': 'let f x = x',
                },
                program,
            ),
        ).toContain('`f` is not a `let` of `x.moveby`');
        // A resolver may return a promise.
        const later = await compileSource(program, ROOT, { resolve: async () => 'let f x = x + 1' });
        expect(later.ok && evaluate(later.bytecode, []).y).toBe(2);
    });

    test('a fault inside a named file names that file', async () => {
        const importing = 'import { f } from "./lib.moveby"\nout field y = f()';
        expect(await errorsWith({ 'lib.moveby': 'let f = nope + 1' }, importing)).toContain(
            'lib.moveby: unknown name `nope`',
        );
        expect(await errorsWith({ 'lib.moveby': 'let f = 1\nlet f = 2' }, importing)).toContain(
            'lib.moveby: duplicate function `f`',
        );
        expect(await errorsWith({ 'lib.moveby': 'let f = 1 +' }, importing)).toContain(
            'lib.moveby: Expecting',
        );
        // An unused import of the named file is checked too.
        expect(
            await errorsWith(
                {
                    'lib.moveby': 'import { nope } from "./other.moveby"\nlet f = 1',
                    'other.moveby': 'let g = 1',
                },
                importing,
            ),
        ).toContain('lib.moveby: `nope` is not a `let` of `other.moveby`');
    });

    test('an imported name shares the importing file\'s one namespace', async () => {
        const files = { 'lib.moveby': 'let f = 1', 'other.moveby': 'let f = 2' };
        const refused = (root: string): Promise<string> => errorsWith(files, root);
        const line = 'import { f as N } from "./lib.moveby"\n';
        // The good twin first: a free name works beside every kind of declaration.
        await build(
            files,
            'import { f } from "./lib.moveby"\ndynamic { d, g { x } }\nusing { u }\n' +
                'object o = text("o") { v = 1 }\nlet h = 1\nout field y = f',
        );
        for (const [name, rest] of [
            ['d', 'dynamic { d }\nout field y = 1'],
            ['g', 'dynamic { g { x } }\nout field y = 1'],
            ['u', 'using { u }\nout field y = 1'],
            ['o', 'object o = text("o") { v = 1 }'],
            ['h', 'let h = 1\nout field y = 1'],
            ['y', 'out field y = 1'],
        ]) {
            expect(await refused(line.replace('N', name) + rest), name).toContain(
                `\`${name}\` is declared more than once`,
            );
        }
        expect(
            await refused(
                'import { f } from "./lib.moveby"\nimport { f } from "./other.moveby"\nout field y = f',
            ),
        ).toContain('`f` is declared more than once');
        expect(await refused(line.replace('N', 'sin') + 'out field y = 1')).toContain(
            '`sin` is a builtin, so no import can take its name',
        );
        expect(await refused(line.replace('N', 'pi') + 'out field y = 1')).toContain(
            '`pi` is a constant, so no import can take its name',
        );
    });

    test('a name an object inherits is an ordinary imported name', async () => {
        const b = await build(
            { 'lib.moveby': 'let constructor = 1\nlet toString x = x\nlet __proto__ = 3' },
            'import { constructor, toString, __proto__ } from "./lib.moveby"\n' +
                'out field y = constructor + toString(2) + __proto__',
        );
        expect(frameOf(b).y).toBe(6);
        expect(
            await errorsWith(
                { 'lib.moveby': 'let f = 1' },
                'import { valueOf } from "./lib.moveby"\nout field y = 1',
            ),
        ).toContain('`valueOf` is not a `let` of `lib.moveby`');
    });

    test('an imported file too deep for the main stack still loads and compiles', async () => {
        // The deep-stack thread gets every text from the loader, so a file it cannot parse on
        // the main thread is not reported as missing.
        const depth = 400;
        const lib = `let f = ${'('.repeat(depth)}1${')'.repeat(depth)}`;
        const b = await build(
            { 'lib.moveby': lib, 'other.moveby': 'let g = 2' },
            'import { f } from "./lib.moveby"\nimport { g } from "./other.moveby"\nout field y = f + g',
        );
        expect(evaluate(b, []).y).toBe(3);
    });

    test('a named file needs no `.moveby` extension', async () => {
        const b = await build(
            { lib: 'let f = 1', 'data.txt': 'let g = 2' },
            'import { f } from "lib"\nimport { g } from "./data.txt"\nout field y = f + g',
        );
        expect(frameOf(b).y).toBe(3);
        // The root's uri too.
        const root = await compileSource('out field y = 1', 'file:///program/scene');
        expect(root.ok && root.manifest.outputs[0].at).toBe('scene:1');
    });

    test('a link on an imported name points into the other file', async () => {
        const result = await compileWith(
            { 'lib.moveby': 'let f x = x' },
            'import { f as g } from "./lib.moveby"\nout field y = g(1)',
        );
        if (!result.ok) throw new Error(result.errors[0].message);
        const funcs = result.links.filter((l) => l.kind === 'func');
        expect(funcs.map((l) => [l.path, l.ref.start.line, l.ref.start.character])).toEqual([
            ['f', 0, 9],
            ['g', 0, 14],
            ['g', 1, 14],
        ]);
        for (const link of funcs) {
            expect(link.targetFile).toBe('file:///program/lib.moveby');
            expect(link.target?.start).toEqual({ line: 0, character: 4 });
        }
    });
});

// ── phase 2: move, without `as` and `with` ──────────────────────────────────────

/** Compile and return the manifest beside the bytecode. */
async function manifestOf(files: Files, root: string) {
    const result = await compileWith(files, root);
    if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('\n'));
    return result.manifest;
}

const PART = 'dynamic { position }\nobject board = text("B") { z = position + 25 }';

describe('modules: move', () => {
    test('a moved object appears in the result under its own name', async () => {
        const b = await build(
            { 'part.moveby': PART },
            'dynamic { position }\nmove "./part.moveby"\nout field far = board.z + 1',
        );
        expect(frameOf(b, {}, { position: 5 })).toEqual({
            board: { $kind: 0, $args: ['B'], z: 30 },
            far: 31,
        });
        // A file with only a `move` is a program, and a moved file moves further files.
        const deep = await build(
            { 'mid.moveby': 'move "./leaf.moveby"', 'leaf.moveby': 'out field y = 7' },
            'move "./mid.moveby"',
        );
        expect(frameOf(deep)).toEqual({ y: 7 });
        // A parent reads a child's output by its bare name, before and after the line.
        const read = await build(
            { 'leaf.moveby': 'out field y = 7' },
            'out field before = y + 1\nmove "./leaf.moveby"\nout field after = y + 2',
        );
        expect(frameOf(read)).toEqual({ before: 8, y: 7, after: 9 });
    });

    test('the outputs of a moved file take the place of the move line', async () => {
        const files = {
            'mid.moveby': 'out field m1 = 2\nmove "./leaf.moveby"\nout field m2 = 4',
            'leaf.moveby': 'object leaf = text("L") { v = 3 }',
        };
        const root = 'out field a = 1\nmove "./mid.moveby"\nout field z = 5';
        const b = await build(files, root);
        expect(Object.keys(frameOf(b))).toEqual(['a', 'm1', 'leaf', 'm2', 'z']);
        const manifest = await manifestOf(files, root);
        expect(manifest.outputs.map((o) => [o.name, o.at])).toEqual([
            ['a', 'scene.moveby:1'],
            ['m1', 'mid.moveby:1'],
            ['leaf', 'leaf.moveby:1'],
            ['m2', 'mid.moveby:3'],
            ['z', 'scene.moveby:3'],
        ]);
        expect(init(b, {}).stats()).toHaveProperty(['leaf.v']);
    });

    test('two moves with one output name are a diagnostic that names both files', async () => {
        const files = {
            'a.moveby': 'out field y = 1',
            'b.moveby': 'out field y = 2',
            'c.moveby': 'out field other = 3',
        };
        expect(await errorsWith(files, 'move "./a.moveby"\nmove "./b.moveby"')).toContain(
            '`y` is an output of both `a.moveby` and `b.moveby`',
        );
        // One file moved twice.
        expect(await errorsWith(files, 'move "./a.moveby"\nmove "./a.moveby"')).toContain(
            '`y` is an output of both `a.moveby` and `a.moveby`',
        );
        await build(files, 'move "./a.moveby"\nmove "./c.moveby"');
        // A moved output against each kind of name the parent declares.
        for (const rest of [
            'out field y = 1',
            'dynamic { y }',
            'using { y }',
            'using { y { x } }',
            'object y = text("t") { v = 1 }',
            'let y = 1',
        ]) {
            expect(await errorsWith(files, `move "./a.moveby"\n${rest}`), rest).toContain(
                '`y` is declared more than once',
            );
        }
        // Against an imported name.
        expect(
            await errorsWith(
                { ...files, 'lib.moveby': 'let y = 1' },
                'import { y } from "./lib.moveby"\nmove "./a.moveby"',
            ),
        ).toContain('`y` is declared more than once');
    });

    test('a moved dynamic reads the root\'s slot', async () => {
        const files = {
            'part.moveby': 'dynamic { camera { y }, position }\nout field seen = position * 1000 + camera.y',
        };
        // The root's order is the wire order, and it holds more than the part declares.
        const b = await build(
            files,
            'dynamic { extra, position, camera { x, y } }\nmove "./part.moveby"',
        );
        expect(b.dynamicFields).toEqual(['extra', 'position', 'camera.x', 'camera.y']);
        expect(evaluate(b, [9, 2, 3, 4]).seen).toBe(2004);
        expect(frameOf(b, {}, { extra: 9, position: 2, camera: { x: 3, y: 4 } }).seen).toBe(2004);
        // The middle file declares nothing: the leaf file reads the root by name.
        const through = await build(
            {
                'mid.moveby': 'move "./leaf.moveby"',
                'leaf.moveby': 'dynamic { position }\nout field y = position',
            },
            'dynamic { position }\nmove "./mid.moveby"',
        );
        expect(frameOf(through, {}, { position: 6 }).y).toBe(6);
    });

    test('a dynamic that the root does not declare is a diagnostic', async () => {
        const files = { 'part.moveby': PART };
        const result = await compileWith(files, 'dynamic { other }\n\nmove "./part.moveby"');
        expect(result.ok ? [] : result.errors).toEqual([
            {
                message:
                    '`part.moveby` declares `dynamic position`, and `scene.moveby` declares no ' +
                    "`dynamic position`. A moved file reads the root's dynamic inputs by name, " +
                    'so the root declares each one.',
                at: 'scene.moveby:3',
            },
        ]);
        // A `using` of that name does not serve, and a group member is matched by its path.
        expect(await errorsWith(files, 'using { position }\nmove "./part.moveby"')).toContain(
            'declares no `dynamic position`',
        );
        expect(
            await errorsWith(
                { 'part.moveby': 'dynamic { camera }\nout field y = camera' },
                'dynamic { camera { x } }\nmove "./part.moveby"',
            ),
        ).toContain('declares no `dynamic camera`');
        // The middle file moves it, but the root is what lacks the input.
        expect(
            await errorsWith(
                { 'mid.moveby': 'dynamic { position }\nmove "./part.moveby"', ...files },
                'move "./mid.moveby"',
            ),
        ).toContain('mid.moveby: `part.moveby` declares `dynamic position`, and `scene.moveby`');
    });

    test('a move with no with of a file that declares a using input is a diagnostic', async () => {
        const files = { 'part.moveby': 'using { anchor }\nout field y = anchor' };
        const result = await compileWith(files, 'using { anchor }\nmove "./part.moveby"');
        expect(result.ok ? [] : result.errors).toEqual([
            {
                message:
                    '`part.moveby` declares `using anchor`, and this move does not give it. ' +
                    "Write `anchor = …` to set it, or `anchor` to pass this file's value.",
                at: 'scene.moveby:2',
            },
        ]);
    });

    test('a move cycle is a diagnostic', async () => {
        expect(
            await errorsWith(
                { 'a.moveby': 'move "./b.moveby"', 'b.moveby': 'move "./a.moveby"' },
                'move "./a.moveby"',
            ),
        ).toContain('a cycle of files: a.moveby → b.moveby → a.moveby');
        // A cycle through one `import` and one `move`.
        expect(
            await errorsWith(
                {
                    'a.moveby': 'import { f } from "./b.moveby"\nout field y = f()',
                    'b.moveby': 'move "./a.moveby"\nlet f = 1',
                },
                'move "./a.moveby"',
            ),
        ).toContain('a cycle of files: a.moveby → b.moveby → a.moveby');
    });

    test('move is a reserved word in each name slot', async () => {
        for (const program of [
            'dynamic { move } out field y = 1',
            'using { move } out field y = 1',
            'dynamic { g { move } } out field y = 1',
            'out field move = 1',
            'let move = 1 out field y = 1',
            'let g move = 1 out field y = 1',
            'out field y = let move = 1 in 1',
            'object move = text("o") { v = 1 }',
            'object o = text("o") { move = 1 }',
            'object o = move(1) { v = 1 }',
            'out field y = move()',
            'out field y = 1 WHEN 1 { move = 2 }',
            'object o = text("o") { v = 1 } out field y = o.move',
            'import { move } from "x" out field y = 1',
        ]) {
            const result = await compileSource(program);
            expect(result.ok ? 'compiled' : result.errors[0].message, program).toContain('Expecting');
        }
        // A name that starts like the word stays free.
        await build({}, 'let moved = 1\nout field movement = moved');
    });

    test('a moved delta block keeps its own snapshot', async () => {
        const part = (name: string) =>
            `dynamic { position }\nout field ${name} = 0\nWHEN position > 10 { ${name} = delta position }`;
        const files = { 'a.moveby': part('a'), 'b.moveby': part('b').replace('> 10', '> 20') };
        const b = await build(files, 'dynamic { position }\nmove "./a.moveby"\nmove "./b.moveby"');
        const instance = init(b, {});
        expect(instance.draw({ position: 15 })).toEqual({ a: 0, b: 0 });
        expect(instance.draw({ position: 25 })).toEqual({ a: 10, b: 0 });
        expect(instance.draw({ position: 32 })).toEqual({ a: 17, b: 7 });
        expect(instance.snapshots()).toEqual([
            { index: 0, values: { position: 15 } },
            { index: 1, values: { position: 25 } },
        ]);
    });

    test('evaluate and the wasm module report one index for each block, in output order', async () => {
        // The root's blocks sit around its `move` line, and the moved file has its own.
        const files = {
            'part.moveby':
                'dynamic { position }\nout field p = 0\nWHEN position > 1 { p = delta position }',
        };
        const root =
            'dynamic { position }\nout field a = 0\nout field z = 0\n' +
            'WHEN position > 0 { z = delta position }\n' +
            'move "./part.moveby"\n' +
            'WHEN position > 100 { a = 1 }\n' +
            'WHEN position > 2 { a = delta position }';
        const b = await build(files, root);
        const manifest = await manifestOf(files, root);
        // Four `WHEN`s in the expanded program; index 2 holds no `delta`.
        expect(manifest.blocks).toEqual([
            { index: 0, at: 'scene.moveby:4' },
            { index: 1, at: 'part.moveby:3' },
            { index: 3, at: 'scene.moveby:7' },
        ]);
        const bytes = toWasm(b);
        if (!bytes.ok) throw new Error(bytes.diagnostic.message);
        const interpreted = init(b, {});
        const compiled = loadWasm(bytes.bytes).init({});
        for (const position of [3, 5, 8]) {
            expect(compiled.draw({ position })).toEqual(interpreted.draw({ position }));
        }
        expect(interpreted.snapshots().map((s) => s.index)).toEqual([0, 1, 3]);
        expect(compiled.snapshots()).toEqual(interpreted.snapshots());
    });

    test('each moved file resolves its own names, and its lets are its own', async () => {
        const b = await build(
            {
                'a.moveby': 'let k = 10\nlet f x = x + k\nout field a = f(1)',
                'b.moveby': 'let k = 20\nlet f x = x + k\nout field b = f(1)',
            },
            'let k = 1\nmove "./a.moveby"\nmove "./b.moveby"\nout field own = k',
        );
        expect(frameOf(b)).toEqual({ a: 11, b: 21, own: 1 });
        // A child never reads a name of its parent.
        expect(
            await errorsWith(
                { 'a.moveby': 'out field a = k' },
                'let k = 1\nmove "./a.moveby"',
            ),
        ).toContain('a.moveby: unknown name `k`');
        // A `WHEN` of a moved file overrides the file's own output, and the parent sees it.
        const when = await build(
            { 'a.moveby': 'out field a = 1\nWHEN 1 { a = 2 }' },
            'move "./a.moveby"\nout field seen = a',
        );
        expect(frameOf(when)).toEqual({ a: 2, seen: 2 });
        // And a loop through the parent's read of a child is a recursion, not a file cycle.
        expect(
            await errorsWith(
                { 'a.moveby': 'out field a = 1' },
                'move "./a.moveby"\nout field b = c + a\nout field c = b',
            ),
        ).toContain('is recursive');
    });
});

// ── phase 3: `as` and paths ─────────────────────────────────────────────────────

const BOARD = 'object board = text("B") { z = 25, scale = 1 }\nout field far = board.z + 1';

describe('modules: as', () => {
    test('a named move prefixes every key', async () => {
        const files = { 'part.moveby': BOARD };
        const b = await build(files, 'move "./part.moveby" as a\nout field own = 1');
        const frame = frameOf(b);
        expect(Object.keys(frame)).toEqual(['a.board', 'a.far', 'own']);
        expect(frame['a.board']).toEqual({ $kind: 0, $args: ['B'], z: 25, scale: 1 });
        expect(frame['a.far']).toBe(26);
        // The manifest carries the same keys, each at its own file and line.
        const manifest = await manifestOf(files, 'move "./part.moveby" as a');
        expect(manifest.outputs.map((o) => [o.name, o.at])).toEqual([
            ['a.board', 'part.moveby:1'],
            ['a.far', 'part.moveby:2'],
        ]);
        // The name of a move is not a name inside the file it moves.
        expect(
            await errorsWith({ 'part.moveby': 'out field y = a.y' }, 'move "./part.moveby" as a'),
        ).toContain('part.moveby: `a` is not a declared object');
    });

    test('two named levels give two prefixes', async () => {
        const b = await build(
            { 'act.moveby': 'move "./part.moveby" as p1', 'part.moveby': 'out field y = 7' },
            'move "./act.moveby" as act\nout field seen = act.p1.y',
        );
        expect(frameOf(b)).toEqual({ 'act.p1.y': 7, seen: 7 });
    });

    test('an unnamed level inside a named level adds no prefix', async () => {
        const b = await build(
            { 'act.moveby': 'move "./part.moveby"', 'part.moveby': BOARD },
            'move "./act.moveby" as act\nout field seen = act.board.z + act.far',
        );
        expect(Object.keys(frameOf(b))).toEqual(['act.board', 'act.far', 'seen']);
        expect(frameOf(b).seen).toBe(51);
        // And a named level inside an unnamed level keeps its name.
        const under = await build(
            { 'mid.moveby': 'move "./part.moveby" as p', 'part.moveby': 'out field y = 7' },
            'move "./mid.moveby"\nout field seen = p.y + 1',
        );
        expect(frameOf(under)).toEqual({ 'p.y': 7, seen: 8 });
    });

    test('one file moved twice under two names gives two sets of keys', async () => {
        const part =
            'dynamic { position }\nobject board = text("B") { z = position }\n' +
            'WHEN position > 10 { board.z = delta position }';
        const b = await build(
            { 'part.moveby': part },
            'dynamic { position }\nmove "./part.moveby" as a\nmove "./part.moveby" as b',
        );
        expect(Object.keys(init(b, {}).draw({ position: 1 }))).toEqual(['a.board', 'b.board']);
        const manifest = await manifestOf(
            { 'part.moveby': part },
            'dynamic { position }\nmove "./part.moveby" as a\nmove "./part.moveby" as b',
        );
        expect(manifest.blocks).toEqual([
            { index: 0, at: 'part.moveby:3', instance: 'a' },
            { index: 1, at: 'part.moveby:3', instance: 'b' },
        ]);
        // Two instances of one file keep two blocks, and their own snapshot slots.
        expect(b.blocks.map((block) => block.fields[0].snap)).toEqual([1, 2]);
        // A fault of a file moved twice is reported once.
        const result = await compileWith(
            { 'part.moveby': 'out field y = nope' },
            'move "./part.moveby" as a\nmove "./part.moveby" as b',
        );
        expect(result.ok ? [] : result.errors.map((e) => e.message)).toEqual([
            'part.moveby: unknown name `nope`',
        ]);
    });

    test('a parent reads a child property through its path', async () => {
        const files = { 'part.moveby': 'object board = text("B") { z = 25, near = z - 5 }' };
        const b = await build(
            files,
            'out field before = a.board.near\nmove "./part.moveby" as a\n' +
                'object own = text("o") { v = a.board.z * 2 }\nWHEN a.board.z > 20 { own.v = a.board.z + 30 }',
        );
        expect(frameOf(b)).toMatchObject({ before: 20, own: { v: 55 } });
        // What a path cannot reach.
        const refused = (read: string): Promise<string> =>
            errorsWith(
                { 'part.moveby': 'let k = 1\nobject board = text("B") { z = k }' },
                `move "./part.moveby" as a\nout field y = ${read}`,
            );
        expect(await refused('a')).toContain('`a` is the name of a move');
        expect(await refused('a.board')).toContain('`a.board` is an object, so it cannot be used as a value');
        expect(await refused('a.k')).toContain(
            '`a.k` names no output under `a`, a move of `part.moveby`. Only outputs cross',
        );
        expect(await refused('a.board.nope')).toContain('`a.board` has no property `nope`');
        expect(await refused('a.board.z.more')).toContain('names too many levels');
        expect(await refused('a()')).toContain('`a` is the name of a move, not a function');
        await build({ 'part.moveby': 'object board = text("B") { z = 1 }' }, 'move "./part.moveby" as a\nout field y = a.board.z');
    });

    test('a parent WHEN that names a child output is a diagnostic', async () => {
        const files = { 'part.moveby': 'out field y = 1\nobject o = text("o") { v = 1 }' };
        // Named: the path starts with the move's name.
        expect(
            await errorsWith(files, 'move "./part.moveby" as a\nWHEN 1 { a.y = 2 }'),
        ).toContain('`a.y` is under `a`, a move of `part.moveby`. A WHEN names only outputs of its own file.');
        // Unnamed: the child's output keeps its name, and is still not the parent's.
        for (const target of ['y', 'o.v']) {
            expect(
                await errorsWith(files, `move "./part.moveby"\nWHEN 1 { ${target} = 2 }`),
            ).toContain(`\`${target}\` is an output of \`part.moveby\`, which this file moves`);
        }
        // Three names do not parse: a WHEN target holds one dot.
        expect(
            await errorsWith(files, 'move "./part.moveby" as a\nWHEN 1 { a.o.v = 2 }'),
        ).toContain('Expecting');
        // The good twin: the child overrides its own, and the parent overrides its own.
        await build(files, 'move "./part.moveby" as a\nout field y = a.y\nWHEN 1 { y = 2 }');
    });

    test('as is a reserved word in each name slot', async () => {
        for (const program of [
            'dynamic { as } out field y = 1',
            'using { as } out field y = 1',
            'out field as = 1',
            'let as = 1 out field y = 1',
            'let g as = 1 out field y = 1',
            'out field y = let as = 1 in 1',
            'object as = text("o") { v = 1 }',
            'object o = text("o") { as = 1 }',
            'object o = as(1) { v = 1 }',
            'out field y = as()',
            'out field y = 1 WHEN 1 { as = 2 }',
            'object o = text("o") { v = 1 } out field y = o.as',
            'import { as } from "x" out field y = 1',
            'move "x" as as',
        ]) {
            const result = await compileSource(program);
            expect(result.ok ? 'compiled' : result.errors[0].message, program).toContain('Expecting');
        }
    });

    test('stats() reports a leaf under its full path', async () => {
        const b = await build(
            { 'act.moveby': 'move "./part.moveby" as p', 'part.moveby': BOARD },
            'move "./act.moveby" as act',
        );
        const instance = init(b, {});
        instance.draw({});
        expect(Object.keys(instance.stats())).toEqual([
            'act.p.board.z',
            'act.p.board.scale',
            'act.p.far',
        ]);
        const bytes = toWasm(b, { stats: true });
        if (!bytes.ok) throw new Error(bytes.diagnostic.message);
        const compiled = loadWasm(bytes.bytes).init({}) as ReturnType<typeof init>;
        compiled.draw({});
        expect(compiled.stats()).toEqual(instance.stats());
    });

    test('the names of moves and of outputs share one namespace', async () => {
        const files = { 'part.moveby': 'out field y = 1', 'other.moveby': 'out field z = 1' };
        const refused = (root: string): Promise<string> => errorsWith(files, root);
        for (const rest of [
            'out field a = 1',
            'dynamic { a }',
            'using { a }',
            'using { a { x } }',
            'object a = text("t") { v = 1 }',
            'let a = 1',
        ]) {
            expect(await refused(`move "./part.moveby" as a\n${rest}`), rest).toContain(
                '`a` is declared more than once',
            );
        }
        expect(
            await refused('move "./part.moveby" as a\nmove "./other.moveby" as a'),
        ).toContain('`a` is both a move of `part.moveby` and a move of `other.moveby`');
        expect(
            await errorsWith(
                { ...files, 'out.moveby': 'out field a = 1' },
                'move "./part.moveby" as a\nmove "./out.moveby"',
            ),
        ).toContain('`a` is both a move of `part.moveby` and an output of `out.moveby`');
        expect(await refused('move "./part.moveby" as pi')).toContain(
            '`pi` is a constant, so it cannot name a move',
        );
        // A builtin's name is free for a move, as it is for an object.
        const b = await build(files, 'move "./part.moveby" as sin\nout field s = sin.y + sin(0)');
        expect(frameOf(b)).toEqual({ 'sin.y': 1, s: 1 });
        // Two equal keys cannot be built through names: the prefix is a name of its own.
        await build(files, 'move "./part.moveby" as a\nmove "./part.moveby"');
    });

    test('a name a JavaScript object inherits works as a move name and in a path', async () => {
        const b = await build(
            { 'part.moveby': 'out field __proto__ = 1\nobject constructor = text("c") { toString = 2 }' },
            'move "./part.moveby" as __proto__\nmove "./part.moveby" as valueOf\n' +
                'out field y = __proto__.__proto__ + valueOf.constructor.toString',
        );
        const frame = frameOf(b);
        expect(Object.keys(frame)).toEqual([
            '__proto__.__proto__',
            '__proto__.constructor',
            'valueOf.__proto__',
            'valueOf.constructor',
            'y',
        ]);
        expect(frame.y).toBe(3);
    });

    test('a link on a child path points at the as name, the object and the property', async () => {
        const result = await compileWith(
            { 'part.moveby': 'object board = text("B") { z = 25 }' },
            'move "./part.moveby" as a\nout field y = a.board.z',
        );
        if (!result.ok) throw new Error(result.errors[0].message);
        expect(
            result.links.map((l) => [l.kind, l.path, l.ref.start.character, l.target?.start, l.targetFile]),
        ).toEqual([
            ['instance', 'a', 14, { line: 0, character: 24 }, undefined],
            ['object', 'a.board', 16, { line: 0, character: 7 }, 'file:///program/part.moveby'],
            ['leaf', 'a.board.z', 22, { line: 0, character: 27 }, 'file:///program/part.moveby'],
        ]);
    });
});

// ── phase 4: `with` ─────────────────────────────────────────────────────────────

/** A part with one using input, which it shows as a field. */
const ANCHORED = 'using { anchor }\nout field y = anchor';

describe('modules: with', () => {
    test('a literal value gives the same bits as a host value', async () => {
        const host = await build({}, 'using { k }\nout field y = k\nout field z = k * 3 + k');
        const part = 'using { k }\nout field y = k\nout field z = k * 3 + k';
        for (const written of ['0.1', '16777217', '0', '3e38', '380.5']) {
            if (written === '3e38') continue; // `NUMBER` has no exponent
            const moved = await build(
                { 'part.moveby': part },
                `move "./part.moveby" with { k = ${written} }`,
            );
            const literal = frameOf(moved);
            const fromHost = frameOf(host, { k: Number(written) });
            for (const key of ['y', 'z']) {
                expect(Object.is(literal[key], fromHost[key]), `${written} ${key}`).toBe(true);
            }
        }
        // A negated literal is an expression, and gives the same bits too: `-0` stays `-0`.
        const negative = await build({ 'part.moveby': ANCHORED }, 'move "./part.moveby" with { anchor = -0 }');
        expect(Object.is(frameOf(negative).y, -0)).toBe(true);
        // A literal is a constant: the part reads no slot, and its leaf is one `Push`.
        const bytes = await build({ 'part.moveby': ANCHORED }, 'move "./part.moveby" with { anchor = 380 }');
        expect(bytes.code).toEqual([{ op: 'Push', value: 380 }, { op: 'Ret' }]);
        expect(bytes.recordWidth).toBe(0);
    });

    test('a value computes from a using input of the parent', async () => {
        const b = await build(
            { 'part.moveby': ANCHORED },
            'using { anchor }\nmove "./part.moveby" with { anchor = anchor + 75 }',
        );
        expect(frameOf(b, { anchor: 10 }).y).toBe(85);
        expect(frameOf(b, { anchor: -75 }).y).toBe(0);
        // Every expression form: a builtin, a branch, a binding, a constant, an interpolate.
        const forms = await build(
            { 'part.moveby': ANCHORED },
            'using { k }\nmove "./part.moveby" with { anchor = let a = max(k, 2) in ' +
                'if a > 3 then interpolate a: 0..10 -> 0..100 else pi }',
        );
        expect(frameOf(forms, { k: 5 }).y).toBe(50);
        expect(frameOf(forms, { k: 1 }).y).toBe(Math.fround(Math.PI));
        // The value is the same with the fold off: no value is decided by the optimization.
        const bytecode = await build(
            { 'part.moveby': ANCHORED },
            'using { k }\nmove "./part.moveby" with { anchor = (2 + 3) * k }',
        );
        expect(frameOf(bytecode, { k: 4 }).y).toBe(20);
    });

    test('a value can call a let that reads no dynamic', async () => {
        const b = await build(
            { 'part.moveby': ANCHORED },
            'using { start }\nlet gap = 120\nlet lane n = start + n * gap\n' +
                'move "./part.moveby" with { anchor = lane(3) + 20 }',
        );
        expect(frameOf(b, { start: 5 }).y).toBe(385);
        // A bare zero-parameter `let`, and an imported function.
        const bare = await build(
            { 'part.moveby': ANCHORED, 'lib.moveby': 'let twice x = x * 2' },
            'import { twice } from "./lib.moveby"\nlet base = twice(21)\nmove "./part.moveby" with { anchor = base }',
        );
        expect(frameOf(bare).y).toBe(42);
    });

    test('a value that calls a let that reads a dynamic is a diagnostic that names the input', async () => {
        const refused = (lets: string, value: string): Promise<string> =>
            errorsWith(
                { 'part.moveby': ANCHORED },
                `dynamic { position }\n${lets}\nmove "./part.moveby" with { anchor = ${value} }`,
            );
        expect(await refused('let lane n = position + n', 'lane(3)')).toContain(
            'the value of `anchor` calls `lane`, which reads the dynamic input `position`',
        );
        expect(await refused('let a = position\nlet b = a + 1', 'b')).toContain(
            'calls `a`, which reads the dynamic input `position`',
        );
        // A dead arm still counts: the rule is about the text, not about the fold.
        expect(await refused('let f = if 0 then position else 1', 'f')).toContain(
            'the dynamic input `position`',
        );
        // An output is a value of the frame, directly or through a `let`.
        expect(
            await errorsWith(
                { 'part.moveby': ANCHORED },
                'out field o = 1\nlet f = o\nmove "./part.moveby" with { anchor = f }',
            ),
        ).toContain('calls `f`, which reads the output `o`');
        expect(
            await errorsWith(
                { 'part.moveby': ANCHORED },
                'out field o = 1\nmove "./part.moveby" with { anchor = o + 1 }',
            ),
        ).toContain('the value of `anchor` reads the output `o`');
        // The diagnostic sits on the `with` line.
        const result = await compileWith(
            { 'part.moveby': ANCHORED },
            'dynamic { position }\nmove "./part.moveby" with {\n    anchor = position\n}',
        );
        expect(result.ok ? '' : result.errors[0].at).toBe('scene.moveby:3');
    });

    test('a bare name passes the parent\'s value', async () => {
        const b = await build(
            { 'part.moveby': ANCHORED },
            'using { anchor }\nmove "./part.moveby" with { anchor }',
        );
        expect(frameOf(b, { anchor: 7 }).y).toBe(7);
        expect(b.recordWidth).toBe(1);
        expect(b.code).toEqual([{ op: 'LoadInput', index: 0 }, { op: 'Ret' }]);
        // Set to a bare using input is the same read, under another name.
        const renamed = await build(
            { 'part.moveby': ANCHORED },
            'using { other, start }\nmove "./part.moveby" with { anchor = start }',
        );
        expect(renamed.code).toEqual([{ op: 'LoadInput', index: 1 }, { op: 'Ret' }]);
    });

    test('a bare group passes every leaf', async () => {
        const part = 'using { atlas { tree, oak } }\nobject t = image(atlas.tree) { v = atlas.oak }';
        const b = await build({ 'part.moveby': part }, 'using { atlas { tree, oak } }\nmove "./part.moveby" with { atlas }');
        expect(frameOf(b, { atlas: { tree: 8, oak: 9 } }).t).toEqual({ $kind: 0, $args: [8], v: 9 });
        // A set group, nested groups, and one leaf set beside another passed.
        const set = await build(
            { 'part.moveby': 'using { a { b { c }, d } }\nout field y = a.b.c * 10 + a.d' },
            'using { f { b { c }, d } }\nmove "./part.moveby" with { a = f }',
        );
        expect(frameOf(set, { f: { b: { c: 2 }, d: 3 } }).y).toBe(23);
        const leaves = await build(
            { 'part.moveby': part },
            'using { atlas { tree, oak } }\nmove "./part.moveby" with { atlas.tree = atlas.oak, atlas.oak }',
        );
        expect(frameOf(leaves, { atlas: { tree: 8, oak: 9 } }).t).toEqual({ $kind: 0, $args: [9], v: 9 });
        // A dotted bare name passes one leaf.
        const dotted = await build(
            { 'part.moveby': part },
            'using { atlas { tree } }\nmove "./part.moveby" with { atlas.tree, atlas.oak = 1 }',
        );
        expect(frameOf(dotted, { atlas: { tree: 8 } }).t).toEqual({ $kind: 0, $args: [8], v: 1 });
    });

    test('a chain of bare names down three levels reads the root\'s slot', async () => {
        const b = await build(
            {
                'act.moveby': 'using { anchor, atlas { tree } }\nmove "./part.moveby" with { anchor, atlas }',
                'part.moveby': 'using { anchor, atlas { tree } }\nmove "./leaf.moveby" with { anchor, atlas }',
                'leaf.moveby': 'using { anchor, atlas { tree } }\nobject o = image(atlas.tree) { v = anchor }',
            },
            'using { atlas { tree }, anchor }\nmove "./act.moveby" with { anchor, atlas }',
        );
        expect(b.recordWidth).toBe(2);
        expect(b.code).toEqual([{ op: 'LoadInput', index: 1 }, { op: 'Ret' }]);
        expect(frameOf(b, { atlas: { tree: 4 }, anchor: 6 }).o).toEqual({ $kind: 0, $args: [4], v: 6 });
        // A computed value travels down the same way, and is one function.
        const computed = await build(
            {
                'act.moveby': 'using { k }\nmove "./part.moveby" with { k }',
                'part.moveby': 'using { k }\nobject o = image(k) { v = k + 1 }',
            },
            'using { start }\nmove "./act.moveby" with { k = start * 2 }',
        );
        expect(frameOf(computed, { start: 21 }).o).toEqual({ $kind: 0, $args: [42], v: 43 });
    });

    test('two instances of one file keep separate values', async () => {
        const part = 'using { k }\nlet f = k * 2\nobject o = image(k) { v = f }';
        const b = await build(
            { 'part.moveby': part },
            'using { s }\nmove "./part.moveby" as a with { k = s + 1 }\nmove "./part.moveby" as b with { k = 100 }',
        );
        expect(frameOf(b, { s: 4 })).toEqual({
            'a.o': { $kind: 0, $args: [5], v: 10 },
            'b.o': { $kind: 0, $args: [100], v: 200 },
        });
    });

    test('a value reaches only the file that its move names', async () => {
        const files = {
            'a.moveby': 'using { tree }\nout field a = tree',
            'b.moveby': 'using { tree }\nout field b = tree\nmove "./c.moveby" with { tree }',
            'c.moveby': 'using { tree }\nout field c = tree',
        };
        const b = await build(
            files,
            'using { tree, oak }\nmove "./a.moveby" with { tree }\nmove "./b.moveby" with { tree = oak }',
        );
        expect(frameOf(b, { tree: 8, oak: 9 })).toEqual({ a: 8, b: 9, c: 9 });
        // The grandchild takes nothing from the root: its own move must name the input.
        expect(
            await errorsWith(
                { ...files, 'b.moveby': 'using { tree }\nout field b = tree\nmove "./c.moveby"' },
                'using { tree, oak }\nmove "./b.moveby" with { tree = oak }',
            ),
        ).toContain('b.moveby: `c.moveby` declares `using tree`, and this move does not give it');
    });

    test('a using input that the move leaves out is a diagnostic at the move line', async () => {
        const result = await compileWith(
            { 'part.moveby': 'using { atlas { tree, oak }, anchor }\nout field y = anchor' },
            'using { atlas { tree, oak } }\n\nmove "./part.moveby" as a with { atlas }',
        );
        expect(result.ok ? [] : result.errors).toEqual([
            {
                message:
                    '`part.moveby` declares `using anchor`, and this move does not give it. ' +
                    "Write `anchor = …` to set it, or `anchor` to pass this file's value.",
                at: 'scene.moveby:3',
            },
        ]);
        // A whole group left out is one line; one leaf of a group left out names the leaf.
        const part = { 'part.moveby': 'using { atlas { tree, oak } }\nout field y = atlas.tree' };
        const whole = await compileWith(part, 'move "./part.moveby"');
        expect(whole.ok ? [] : whole.errors.map((e) => e.message)).toEqual([
            expect.stringContaining('declares `using atlas`, and this move'),
        ]);
        expect(await errorsWith(part, 'move "./part.moveby" with { atlas.tree = 1 }')).toContain(
            'declares `using atlas.oak`, and this move does not give it',
        );
    });

    test('a bare name that the parent does not declare is a diagnostic', async () => {
        const files = { 'part.moveby': ANCHORED };
        const result = await compileWith(files, 'move "./part.moveby" with { anchor }');
        expect(result.ok ? [] : result.errors).toEqual([
            {
                message:
                    "`anchor` passes this file's value, and `scene.moveby` declares no `using anchor`.",
                at: 'scene.moveby:1',
            },
        ]);
        // A `let`, an output or a group of that name does not serve. A dynamic says why.
        expect(await errorsWith(files, 'let anchor = 1\nmove "./part.moveby" with { anchor }')).toContain(
            'declares no `using anchor`',
        );
        expect(
            await errorsWith(files, 'dynamic { anchor }\nmove "./part.moveby" with { anchor }'),
        ).toContain('`anchor` is a dynamic input of `scene.moveby`');
        expect(
            await errorsWith(files, 'using { anchor { x } }\nmove "./part.moveby" with { anchor }'),
        ).toContain('`anchor` is a group of `scene.moveby`, and `part.moveby` declares `using anchor` as one input');
    });

    test('a file can declare part of a group', async () => {
        const b = await build(
            { 'part.moveby': 'using { atlas { oak } }\nout field y = atlas.oak' },
            'using { atlas { tree, oak, pine } }\nmove "./part.moveby" with { atlas }',
        );
        expect(frameOf(b, { atlas: { tree: 1, oak: 2, pine: 3 } }).y).toBe(2);
    });

    test('a bare group passes only the leaves that the moved file declares', async () => {
        // The middle file holds one leaf of the root's group, so it can pass no other on.
        const files = {
            'mid.moveby': 'using { atlas { tree } }\nmove "./leaf.moveby" with { atlas }',
            'leaf.moveby': 'using { atlas { tree, oak } }\nout field y = atlas.oak',
        };
        expect(
            await errorsWith(files, 'using { atlas { tree, oak } }\nmove "./mid.moveby" with { atlas }'),
        ).toContain('mid.moveby: `atlas` holds no `oak`, which `leaf.moveby` declares as `using atlas.oak`');
    });

    test('a group value that lacks a key of the moved file is a diagnostic that names the key', async () => {
        const files = { 'part.moveby': 'using { atlas { tree, oak } }\nout field y = atlas.oak' };
        const result = await compileWith(
            files,
            'using { forest { tree } }\nmove "./part.moveby" with { atlas = forest }',
        );
        expect(result.ok ? [] : result.errors).toEqual([
            {
                message: '`forest` holds no `oak`, which `part.moveby` declares as `using atlas.oak`.',
                at: 'scene.moveby:2',
            },
        ]);
        // A group value that is no group of using inputs.
        for (const value of ['1 + 2', '3', 'pi']) {
            expect(
                await errorsWith(files, `using { f { tree, oak } }\nmove "./part.moveby" with { atlas = ${value} }`),
            ).toContain('`atlas` is a group, so its value is a group of using inputs');
        }
        expect(await errorsWith(files, 'using { f }\nmove "./part.moveby" with { atlas = f }')).toContain(
            '`f` holds no `tree`',
        );
        expect(await errorsWith(files, 'move "./part.moveby" with { atlas = nope }')).toContain(
            '`scene.moveby` declares no `using nope`',
        );
        // A leaf set to a group is the language's own rule for a group as a value.
        expect(
            await errorsWith(
                { 'part.moveby': ANCHORED },
                'using { f { a } }\nmove "./part.moveby" with { anchor = f }',
            ),
        ).toContain('`f` is a group of inputs');
    });

    test('a group value with more keys than the moved file declares is legal', async () => {
        const b = await build(
            { 'part.moveby': 'using { atlas { tree } }\nout field y = atlas.tree' },
            'using { forest { tree, oak, pine } }\nmove "./part.moveby" with { atlas = forest }',
        );
        expect(frameOf(b, { forest: { tree: 4, oak: 5, pine: 6 } }).y).toBe(4);
    });

    test('a with that names an input the moved file does not declare is a diagnostic', async () => {
        const files = { 'part.moveby': ANCHORED };
        const refused = (bindings: string): Promise<string> =>
            errorsWith(files, `using { other }\nmove "./part.moveby" with { anchor = 1, ${bindings} }`);
        expect(await refused('other')).toContain('`part.moveby` declares no `using other`');
        expect(await refused('other = 1')).toContain('A `with` names only inputs that the moved file declares');
        expect(await refused('anchor.x = 1')).toContain('declares no `using anchor.x`');
        // A name given twice, also as a group and one of its leaves.
        expect(await refused('anchor = 2')).toContain('`anchor` is given twice');
        expect(
            await errorsWith(
                { 'part.moveby': 'using { a { b } }\nout field y = a.b' },
                'using { a { b } }\nmove "./part.moveby" with { a, a.b = 2 }',
            ),
        ).toContain('`a.b` is given twice');
        // A file with no using input takes no `with` name.
        expect(
            await errorsWith({ 'part.moveby': 'out field y = 1' }, 'move "./part.moveby" with { k = 1 }'),
        ).toContain('declares no `using k`');
        // An empty `with` does not parse.
        expect(await errorsWith(files, 'move "./part.moveby" with { }')).toContain('Expecting');
    });

    test('a value that reads a dynamic is a diagnostic', async () => {
        const files = { 'part.moveby': ANCHORED };
        for (const [declared, value, named] of [
            ['dynamic { position }', 'position', 'position'],
            ['dynamic { position }', 'position * 2', 'position'],
            ['dynamic { camera { x } }', 'camera.x', 'camera.x'],
            ['dynamic { position }', 'if 1 then 2 else position', 'position'],
        ]) {
            expect(
                await errorsWith(files, `${declared}\nmove "./part.moveby" with { anchor = ${value} }`),
                value,
            ).toContain(`the value of \`anchor\` reads the dynamic input \`${named}\``);
        }
        expect(
            await errorsWith(files, 'dynamic { position }\nmove "./part.moveby" with { anchor = delta position }'),
        ).toContain('`delta` is only legal in the value of a WHEN block');
        // And a moved using input is not a dynamic for `delta`.
        expect(
            await errorsWith(
                { 'part.moveby': 'using { k }\nout field y = 0\nWHEN 1 { y = delta k }' },
                'move "./part.moveby" with { k = 1 }',
            ),
        ).toContain('part.moveby: `delta k` must name a dynamic input: `k` is a using input');
    });

    test('a binding of a dynamic is a diagnostic', async () => {
        const files = { 'part.moveby': 'dynamic { position }\nusing { k }\nout field y = position + k' };
        for (const binding of ['position = 1', 'position']) {
            expect(
                await errorsWith(
                    files,
                    `dynamic { position }\nmove "./part.moveby" with { k = 1, ${binding} }`,
                ),
            ).toContain('`position` is a dynamic input of `part.moveby`. `with` cannot bind a dynamic');
        }
    });

    test('with is a reserved word in each name slot', async () => {
        for (const program of [
            'dynamic { with } out field y = 1',
            'using { with } out field y = 1',
            'out field with = 1',
            'let with = 1 out field y = 1',
            'let g with = 1 out field y = 1',
            'out field y = let with = 1 in 1',
            'object with = text("o") { v = 1 }',
            'object o = text("o") { with = 1 }',
            'object o = with(1) { v = 1 }',
            'out field y = with()',
            'out field y = 1 WHEN 1 { with = 2 }',
            'object o = text("o") { v = 1 } out field y = o.with',
            'import { with } from "x" out field y = 1',
            'move "x" as with',
            'move "x" with { with = 1 }',
        ]) {
            const result = await compileSource(program);
            expect(result.ok ? 'compiled' : result.errors[0].message, program).toContain('Expecting');
        }
        await build({}, 'let within = 1\nout field without = within');
    });

    test('a computed kind argument reaches $args on both paths, and the manifest says so', async () => {
        const files = {
            'part.moveby': 'using { a, b, c }\nobject o = k(a, b, c, "s") { v = a + b + c }',
        };
        const root =
            'using { base }\nmove "./part.moveby" with { a = sin(base) + 1, b = base, c = 5 }';
        const b = await build(files, root);
        const manifest = await manifestOf(files, root);
        const output = manifest.outputs[0];
        expect(output.type === 'object' && output.kind.args).toEqual([
            { computed: 'a' },
            { using: 'base' },
            5,
            's',
        ]);
        const a = Math.fround((init(b, { base: 2 }).draw({}).o as { $args: number[] }).$args[0]);
        const frame = frameOf(b, { base: 2 }).o as { $args: unknown[]; v: number };
        expect(frame.$args).toEqual([a, 2, 5, 's']);
        // sin(2) + 1 as the language computes it, in f32.
        expect(a).toBeCloseTo(Math.sin(2) + 1, 6);
        expect(evaluate(b, [2]).o).toEqual(frame);
        // The value is fixed for the life of an instance, over frames and a second instance.
        const first = init(b, { base: 2 });
        expect(first.draw({})).toEqual(first.draw({}));
        expect((init(b, { base: 0 }).draw({}).o as { $args: number[] }).$args[0]).toBe(1);
        // The debug module draws the same record and counts the same leaves.
        const debug = toWasm(b, { stats: true });
        if (!debug.ok) throw new Error(debug.diagnostic.message);
        const compiled = loadWasm(debug.bytes).init({ base: 2 }) as ReturnType<typeof init>;
        const interpreted = init(b, { base: 2 });
        for (let i = 0; i < 2; i++) expect(compiled.draw({})).toEqual(interpreted.draw({}));
        expect(compiled.stats()).toEqual(interpreted.stats());
    });

    test('the worked example of the plan', async () => {
        const files = {
            'lib.moveby': 'let ramp a b x = clamp((x - a) / (b - a), 0, 1)',
            'part.moveby':
                'import { ramp } from "./lib.moveby"\ndynamic { position }\n' +
                'using   { atlas { tree, oak }, anchor }\n\n' +
                'object board = image(atlas.tree) { x = 0, y = 0, z = anchor + 25, scale = ramp(anchor, anchor + 10, position) }',
        };
        const root =
            'dynamic { position }\nusing   { atlas { tree, oak }, start }\n\n' +
            'let lane n = start + n * 120\n\n' +
            'move "./part.moveby" as a with { atlas, anchor = lane(3) + 20 }\n\n' +
            'out field a_far = a.board.z + 30';
        const b = await build(files, root);
        expect(
            frameOf(b, { atlas: { tree: 8, oak: 9 }, start: 0 }, { position: 405 }),
        ).toEqual({
            'a.board': { $kind: 0, $args: [8], x: 0, y: 0, z: 405, scale: 1 },
            a_far: 435,
        });
        const forgot = await compileWith(
            files,
            root.replace('with { atlas, anchor = lane(3) + 20 }', 'with { atlas }'),
        );
        expect(forgot.ok ? [] : forgot.errors).toEqual([
            {
                message:
                    '`part.moveby` declares `using anchor`, and this move does not give it. ' +
                    "Write `anchor = …` to set it, or `anchor` to pass this file's value.",
                at: 'scene.moveby:6',
            },
        ]);
        expect(
            await errorsWith(files, root.replace('anchor = lane(3) + 20', 'anchor')),
        ).toContain("`anchor` passes this file's value, and `scene.moveby` declares no `using anchor`.");
    });
});

describe('modules: files', () => {
    test('one file has one identity, however its uri is spelled', async () => {
        // The root's own name holds characters that a uri may or may not encode.
        const result = await compileSource('move "./part.moveby"', 'file:///program/a (1).moveby', {
            resolve: (path) => (path.includes('part') ? 'move "./a (1).moveby"' : undefined),
        });
        expect(result.ok ? '' : result.errors[0].message).toContain(
            'a cycle of files: a (1).moveby → part.moveby → a (1).moveby',
        );
    });

    test('a file of functions keeps its one diagnostic and gains its links', async () => {
        const result = await compileSource('let f a = a\nlet g = f(1) + nope');
        expect(result.ok ? [] : result.errors.map((e) => e.message)).toEqual([
            expect.stringContaining('a program declares no output'),
        ]);
        expect(result.links.map((l) => [l.kind, l.path])).toEqual([
            ['local', 'a'],
            ['func', 'f'],
        ]);
    });
});

describe('modules: the requirements no sentence states', () => {
    const files = {
        'lib.moveby': 'let ramp a b x = clamp((x - a) / (b - a), 0, 1)',
        'part.moveby':
            'import { ramp } from "./lib.moveby"\ndynamic { position }\nusing { k }\n' +
            'let r = ramp(0, 100, position)\nobject o = image(k) { v = r * k, w = sin(r) + sqrt(r) }\n' +
            'out field travelled = 0\nWHEN position > 10 { travelled = delta position }',
    };
    const root =
        'dynamic { position }\nusing { base }\nmove "./part.moveby" as a with { k = base * 3 }\n' +
        'move "./part.moveby" with { k = base }\nout field sum = a.o.v + o.v + travelled';

    test('evaluate, Instance and the module give the same records', async () => {
        const b = await build(files, root);
        const bytes = toWasm(b);
        if (!bytes.ok) throw new Error(bytes.diagnostic.message);
        const interpreted = init(b, { base: 2 });
        const compiled = loadWasm(bytes.bytes).init({ base: 2 });
        for (const position of [0, 5, 20, 35, 7, 60]) {
            const frame = interpreted.draw({ position });
            expect(compiled.draw({ position }), `position ${position}`).toEqual(frame);
        }
        // `evaluate` is stateless, so the `delta` block is the instance's: compare a frame
        // where no block is on, with the record as the wire order gives it.
        const stateless = evaluate(b, [5, 2, ...new Array(b.recordWidth - 2).fill(0)]);
        expect(stateless).toEqual(init(b, { base: 2 }).draw({ position: 5 }));
    });

    test('the compiler core reads no file', async () => {
        const { readFile } = await import('node:fs/promises');
        for (const file of ['compile.ts', 'modules.ts', 'fold.ts']) {
            const source = await readFile(new URL(`../src/${file}`, import.meta.url), 'utf8');
            const imports = [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
            expect(imports.filter((i) => i.startsWith('node:') || i === 'fs'), file).toEqual([]);
        }
    });

    test('a dynamic that only a moved file reads is still the host\'s to give', async () => {
        const b = await build(
            { 'part.moveby': 'dynamic { s }\nout field y = s' },
            'dynamic { s }\nmove "./part.moveby"',
        );
        expect(() => init(b, {}).draw({})).toThrow(/dynamic/);
    });

    test('a long chain of moves, and of with values, compiles and draws', async () => {
        const depth = 300;
        const chain: Files = {};
        for (let i = 0; i < depth; i++) {
            chain[`f${i}`] =
                i === depth - 1
                    ? 'using { k }\nout field y = k'
                    : `using { k }\nmove "f${i + 1}" as m with { k = k + 1 }`;
        }
        const b = await build(chain, 'using { k }\nmove "f0" with { k }');
        const frame = frameOf(b, { k: 1 });
        expect(Object.values(frame)).toEqual([depth]);
        expect(Object.keys(frame)[0]).toBe(`${'m.'.repeat(depth - 1)}y`);
    });
});
