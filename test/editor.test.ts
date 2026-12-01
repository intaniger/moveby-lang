// The editor extension's gate: the TextMate grammar stays in sync with the Langium grammar
// and with the names the compiler reserves. See `.claude/tasks/vscode-extension.md`.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../editors/vscode/core.cjs';
import { compileSource, type Link } from '../src/index.js';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const ext = join(repo, 'editors', 'vscode');

const readJson = (p: string): any => JSON.parse(readFileSync(join(ext, p), 'utf8'));

const manifest = readJson('package.json');
const grammar = readJson('syntaxes/moveby.tmLanguage.json');
const langConfig = readJson('language-configuration.json');

/**
 * Every match/begin rule of the grammar, flattened, in order. An `#include` resolves through
 * the repository, so a dangling include fails the walk itself.
 */
function* rules(node: any): Generator<any> {
    const list = Array.isArray(node) ? node : node?.patterns ?? [];
    for (const r of list) {
        if (typeof r?.include === 'string') {
            const target = r.include.startsWith('#') ? grammar.repository[r.include.slice(1)] : undefined;
            expect(target, `include ${r.include} resolves`).toBeTruthy();
            yield* rules(target);
        } else if (r?.match || r?.begin) {
            yield r;
        } else if (r?.patterns) {
            yield* rules(r);
        }
    }
}
const all = [...rules(grammar.patterns)];
const byScope = (prefix: string) => all.filter((r) => (r.name ?? '').startsWith(prefix));

/**
 * The quoted literals of the Langium grammar: the words and operators the front end reserves.
 * Comments are stripped first, because prose holds apostrophes; the STRING terminal's regex
 * leaves one non-word fragment that the word filter drops.
 */
const langium = readFileSync(join(repo, 'src', 'moveby-lang.langium'), 'utf8').replace(/\/\/[^\n]*/g, '');
const literals = [...langium.matchAll(/'([^']+?)'/g)].map((m) => m[1]);
const wordLiterals = [...new Set(literals.filter((l) => /^[A-Za-z]+$/.test(l)))];

/** The names the compiler reserves. Sources: src/compile.ts:210-223, :243-257, :306-317. */
const BUILTINS = ['sin', 'cos', 'sqrt', 'abs', 'sign', 'exp', 'max', 'min', 'step', 'mix', 'clamp', 'select'];
const CONSTANTS = ['pi', 'tau'];
const CURVES = ['linear', 'gentle', 'wobbly', 'stiff', 'noWobble'];

describe('editor extension', () => {
    test('registers the moveby language and its grammar', () => {
        expect(manifest.main).toBe('./dist/extension.js');
        const lang = manifest.contributes.languages.find((l: any) => l.id === 'moveby');
        expect(lang, 'a contributes.languages entry with id moveby').toBeTruthy();
        expect(lang.extensions).toContain('.moveby');
        expect(lang.configuration).toBeTruthy();
        const gram = manifest.contributes.grammars.find((g: any) => g.language === 'moveby');
        expect(gram, 'a contributes.grammars entry for moveby').toBeTruthy();
        expect(gram.scopeName).toBe(grammar.scopeName);
        expect(readJson(gram.path), 'the manifest names the grammar on disk').toEqual(grammar);
    });

    test('is a well-formed TextMate grammar', () => {
        expect(grammar.scopeName).toBe('source.moveby');
        expect(grammar.fileTypes).toContain('moveby');
        for (const r of all) {
            expect(r.name ?? r.captures ?? r.beginCaptures, 'every rule carries a scope').toBeTruthy();
        }
    });

    test('highlights every word keyword the Langium grammar reserves', () => {
        const keywordRules = all.filter(
            (r) => (r.name ?? '').startsWith('keyword.') && !r.name.includes('operator'),
        );
        const haystack = keywordRules.map((r) => r.match ?? '').join(' ');
        expect(wordLiterals.length).toBeGreaterThanOrEqual(15);
        for (const w of wordLiterals) {
            expect(new RegExp(`\\b${w}\\b`).test(haystack), `keyword "${w}" is highlighted`).toBe(true);
        }
    });

    test('highlights the names the compiler reserves', () => {
        const builtinHay = byScope('support.function').map((r) => r.match ?? '').join(' ');
        for (const b of BUILTINS) {
            expect(new RegExp(`\\b${b}\\b`).test(builtinHay), `builtin "${b}" is highlighted`).toBe(true);
        }
        const constantHay = byScope('constant.language').map((r) => r.match ?? '').join(' ');
        for (const c of CONSTANTS) {
            expect(new RegExp(`\\b${c}\\b`).test(constantHay), `constant "${c}" is highlighted`).toBe(true);
        }
        const curveHay = byScope('support.constant.curve')[0];
        expect(curveHay, 'a rule scopes the curve of an interpolate').toBeTruthy();
        for (const c of CURVES) {
            expect(new RegExp(curveHay.match).test(`[${c}]`), `curve "${c}" is highlighted`).toBe(true);
        }
    });

    test('highlights the range, arrow and comparison operators', () => {
        const opRule = byScope('keyword.operator')[0];
        expect(opRule, 'a rule scopes operators').toBeTruthy();
        const opRe = new RegExp(opRule.match);
        for (const op of ['..', '->', '<=', '>=', '==', '%', '^']) {
            expect(opRe.test(op), `operator "${op}" is highlighted`).toBe(true);
        }
    });

    test('scopes numbers, both string quotes and both comment forms', () => {
        expect(byScope('constant.numeric').length).toBeGreaterThan(0);
        expect(byScope('string.quoted.double').length).toBeGreaterThan(0);
        expect(byScope('string.quoted.single').length).toBeGreaterThan(0);
        expect(byScope('comment.line').length).toBeGreaterThan(0);
        expect(byScope('comment.block').length).toBeGreaterThan(0);
    });

    test('configures comments, brackets and auto-closing', () => {
        expect(langConfig.comments.lineComment).toBe('//');
        expect(langConfig.comments.blockComment).toEqual(['/*', '*/']);
        expect(langConfig.brackets.map((b: string[]) => b.join(''))).toEqual(['{}', '[]', '()']);
        for (const p of langConfig.autoClosingPairs) {
            expect(p.open.length, 'auto-closing pairs are single characters').toBe(1);
        }
    });
});

describe('editor core', () => {
    test('the scanner reads the examples', () => {
        const scene = core.scanDeclarations(readFileSync(join(repo, 'examples', 'scene.moveby'), 'utf8'));
        expect(scene.dynamicFields.map((f) => f.name)).toEqual(['t']);
        expect(scene.functions.map((f) => f.name)).toEqual(['wave']);
        expect(scene.functions[0].detail).toBe('a b');
        expect(scene.objects.map((o) => o.name)).toEqual(['sun', 'bird']);
        expect(scene.objects[1].properties.map((p) => p.name)).toEqual(['x', 'y']);

        const interp = core.scanDeclarations(readFileSync(join(repo, 'examples', 'interpolate.moveby'), 'utf8'));
        expect(interp.outFields.map((f) => f.name)).toEqual(['lift', 'drop', 'hop']);
        expect(interp.functions.map((f) => f.name)).toEqual(['projectile']);
        expect(interp.functions[0].detail).toBe('e0 v0 t');
    });

    test('name spans are 0-based and point at the name', () => {
        const scan = core.scanDeclarations('dynamic { time, k }\n');
        expect(scan.dynamicFields).toEqual([
            { name: 'time', line: 0, col: 10, end: 14 },
            { name: 'k', line: 0, col: 16, end: 17 },
        ]);
    });

    test('the multi-line blocks scan too, and an indented let is not a declaration', () => {
        const scan = core.scanDeclarations('dynamic {\n    a,\n    b,\n}\n');
        expect(scan.dynamicFields.map((f) => f.name)).toEqual(['a', 'b']);
        expect(scan.dynamicFields[1].line).toBe(2);
        const indented = core.scanDeclarations('out field hop =\n    let t = 1\n    in t\n');
        expect(indented.functions).toEqual([]);
    });

    test('the hover tables match the compiler', () => {
        const compileSrc = readFileSync(join(repo, 'src', 'compile.ts'), 'utf8');
        const block = (name: string): string => {
            const m = new RegExp(`const ${name}[\\s\\S]*?= \\{([\\s\\S]*?)\\n};`).exec(compileSrc);
            expect(m, `a ${name} table in src/compile.ts`).toBeTruthy();
            return m![1];
        };

        const builtins = [...block('BUILTINS').matchAll(/(\w+): \{ arity: (\d+)/g)];
        expect(builtins.length, 'the compiler has twelve builtins').toBe(12);
        for (const [, name, arity] of builtins) {
            expect(core.BUILTINS[name]).toBe(Number(arity));
        }
        expect(Object.keys(core.BUILTINS).length).toBe(12);

        const constants = [...block('CONSTANTS').matchAll(/(\w+): Math\.fround\(([^)]+)\)/g)];
        expect(constants.map(([, name]) => name)).toEqual(['pi', 'tau']);
        const sources: Record<string, number> = { 'Math.PI': Math.PI, '2 * Math.PI': 2 * Math.PI };
        for (const [, name, expr] of constants) {
            expect(core.CONSTANTS[name]).toBe(Math.fround(sources[expr]));
        }

        const springs = [...block('SPRINGS').matchAll(/(\w+): \{ stiffness/g)];
        expect(springs.map(([, name]) => name).sort()).toEqual(['gentle', 'noWobble', 'stiff', 'wobbly']);
        for (const [, name] of springs) expect(core.CURVES).toHaveProperty(name);
        expect(core.CURVES).toHaveProperty('linear');
    });

    test('every grammar keyword carries a hover line and a completion item', () => {
        for (const w of wordLiterals) {
            expect(core.KEYWORDS).toHaveProperty(w);
        }
        const labels = core.reservedCompletions().map((i) => i.label);
        for (const w of wordLiterals) expect(labels).toContain(w);
        for (const b of Object.keys(core.BUILTINS)) expect(labels).toContain(b);
        for (const c of Object.keys(core.CONSTANTS)) expect(labels).toContain(c);
        for (const c of Object.keys(core.CURVES)) expect(labels).toContain(c);
    });

    test('completion covers the document names and dotted properties', () => {
        const scan = core.scanDeclarations(readFileSync(join(repo, 'examples', 'scene.moveby'), 'utf8'));
        const labels = core.docCompletions(scan).map((i) => i.label);
        expect(labels).toContain('sun');
        expect(labels).toContain('sun.x');
        expect(labels).toContain('wave');
        expect(core.propertiesOf(scan, 'sun').map((p) => p.name)).toEqual(['x', 'y']);
        expect(core.propertiesOf(scan, 'nope')).toEqual([]);
    });

    test('a group shows its members nested, and completes by path', () => {
        const scan = core.scanDeclarations(
            ['dynamic { position, camera { x, y } }', 'using { atlas { tree } }', 'out field y = 1'].join('\n'),
        );
        // The outline: the group is a member of `dynamic`, its leaves nested under it.
        const camera = scan.dynamicFields[1];
        expect(camera.name).toBe('camera');
        expect(camera.children?.map((c) => c.name)).toEqual(['x', 'y']);
        const dynamic = scan.symbols.find((s) => s.kind === 'dynamic');
        expect(dynamic?.children?.map((c) => c.kind)).toEqual(['dynamic-input', 'input-group']);
        expect(dynamic?.children?.[1].children?.map((c) => c.kind)).toEqual(['dynamic-input', 'dynamic-input']);
        const using = scan.symbols.find((s) => s.kind === 'using');
        expect(using?.children?.[0].kind).toBe('input-group');
        // A nested leaf completes by its path; the group's own name is not offered (a
        // bare group is a diagnostic).
        const labels = core.docCompletions(scan).map((i) => i.label);
        expect(labels).toEqual(['position', 'camera.x', 'camera.y', 'atlas.tree', 'y']);
        // The scan names every declared ID, group and leaf, so the navigation helpers
        // find a nested member's own characters.
        const y = camera.children?.[1];
        expect(y).toEqual({ name: 'y', line: 0, col: 32, end: 33 });
    });
});

describe('editor navigation', () => {
    /** The bundle and the build: what the manifest owes now that the entry is compiled. */
    test('the bundle is the entry, built from the source by esbuild', () => {
        const pkg = JSON.parse(readFileSync(join(ext, 'package.json'), 'utf8'));
        expect(pkg.main).toBe('./dist/extension.js');
        expect(pkg.scripts.build).toContain('esbuild extension.js');
        expect(pkg.scripts.build).toContain('--external:vscode');
        // The bundle needs the deep-stack worker beside it, and the extension host loads
        // the bundle, not the source.
        expect(pkg.scripts.build).toContain('parse-worker.mjs');
        expect(readFileSync(join(ext, 'extension.js'), 'utf8')).toContain("require('../../src/index.ts')");
        expect(pkg.devDependencies && pkg.devDependencies.esbuild).toBeTruthy();
    });

    /** Compile and return the links. */
    const linksOf = async (source: string): Promise<Link[]> => (await compileSource(source)).links;

    /** A 0-based span: line, first character, one past the last. */
    const at = (line: number, start: number, end: number) => ({
        start: { line, character: start },
        end: { line, character: end },
    });

    const src = [
        'dynamic { time, k }',
        'using { bias }',
        'let wave a = a + bias',
        'out field y = wave(1) + sin(time) + pi',
        'object bird = text("b") { x = 2, y = x + time }',
        'WHEN time > 1 { bird.y = bird.x + wave(k) }',
    ].join('\n');

    test('a read goes to its declaration, a constant and a builtin go nowhere', async () => {
        const links = await linksOf(src);
        // line 3: `out field y = wave(1) + sin(time) + pi`
        expect(core.definitionAt(links, 3, 15)?.target).toEqual(at(2, 4, 8));
        expect(core.definitionAt(links, 3, 25)?.target).toBeNull(); // the builtin
        expect(core.definitionAt(links, 3, 37)?.target).toBeNull(); // pi
        expect(core.definitionAt(links, 4, 44)?.target).toEqual(at(0, 10, 14)); // the sibling read
        expect(core.definitionAt(links, 0, 10)).toBeNull(); // a declaration is not a read
    });

    test('references read from the declaration or from any of its reads', async () => {
        const scan = core.scanDeclarations(src);
        const links = await linksOf(src);
        // From `dynamic { time }` and from either read: the declaration, then each read.
        const timeSpans = [at(0, 10, 14), at(3, 28, 32), at(4, 41, 45), at(5, 5, 9)];
        expect(core.referencesAt(scan, links, 0, 10)).toEqual(timeSpans);
        expect(core.referencesAt(scan, links, 3, 29)).toEqual(timeSpans);
        expect(core.referencesAt(scan, links, 5, 6)).toEqual(timeSpans);
        // From the object's name: the dotted reads of bird.x, beside the declaration.
        expect(core.referencesAt(scan, links, 4, 26)).toEqual([
            at(4, 26, 27),
            at(4, 37, 38),
            at(5, 30, 31),
        ]);
        // bias is declared and read once, by the `wave` body.
        expect(core.referencesAt(scan, links, 1, 9)).toEqual([at(1, 8, 12), at(2, 17, 21)]);
        // A name nobody reads still reports itself: the WHEN writes bird.y, but a write is
        // not a read, so only the declaration comes back.
        expect(core.referencesAt(scan, links, 4, 33)).toEqual([at(4, 33, 34)]);
    });

    test('a let-in binding is the compiler alone: its reads and its own name all report', async () => {
        const source = 'out field hop =\n    let t = 1\n    in t + t';
        const scan = core.scanDeclarations(source);
        const links = await linksOf(source);
        // The binding's name at line 1, char 8: not a scan entry, but the links know it.
        const spans = [at(1, 8, 9), at(2, 7, 8), at(2, 11, 12)];
        expect(core.referencesAt(scan, links, 1, 8)).toEqual(spans);
        expect(core.referencesAt(scan, links, 2, 8)).toEqual(spans);
    });

    test('a name the program never declares links nothing and reports nothing', async () => {
        const bad = 'dynamic { time }\nout field y = time + nope';
        const scan = core.scanDeclarations(bad);
        const links = await linksOf(bad);
        expect(links.length).toBe(1); // time resolved; nope did not
        expect(core.definitionAt(links, 1, 22)).toBeNull();
        expect(core.referencesAt(scan, links, 1, 22)).toEqual([]);
    });

    test('a dotted input read goes to its own segment, and references gather both', async () => {
        const source = ['dynamic { camera { x, y } }', 'out field a = camera.x + camera.y'].join('\n');
        const scan = core.scanDeclarations(source);
        const links = await linksOf(source);
        // The read of `x` in `camera.x` goes to the leaf's own ID, not to the group.
        expect(core.definitionAt(links, 1, 21)?.target).toEqual(at(0, 19, 20));
        // The read of the group name goes to the group's ID.
        expect(core.definitionAt(links, 1, 14)?.target).toEqual(at(0, 10, 16));
        // From the group: itself, then every read of it.
        expect(core.referencesAt(scan, links, 0, 10)).toEqual([
            at(0, 10, 16),
            at(1, 14, 20),
            at(1, 25, 31),
        ]);
        // From the leaf `x`: itself, then its read.
        expect(core.referencesAt(scan, links, 0, 19)).toEqual([at(0, 19, 20), at(1, 21, 22)]);
    });

    /** Every declaration span the scanner finds, in the links' shape. */
    const declaredSpans = (scan: ReturnType<typeof core.scanDeclarations>): any[] => {
        const flat = (list: any[]): any[] =>
            list.flatMap((n) => (n.children ? [n, ...flat(n.children)] : [n]));
        return [
            ...flat(scan.dynamicFields),
            ...flat(scan.usingInputs),
            ...scan.outFields,
            ...scan.functions,
            ...scan.objects.flatMap((o) => [o, ...o.properties]),
        ].map((n) => ({ start: { line: n.line, character: n.col }, end: { line: n.line, character: n.end } }));
    };

    test('every target of every link in every example is a declaration the scanner names', async () => {
        for (const file of readdirSync(join(repo, 'examples')).filter((f) => f.endsWith('.moveby'))) {
            const source = readFileSync(join(repo, 'examples', file), 'utf8');
            const scan = core.scanDeclarations(source);
            const spans = declaredSpans(scan);
            const links = await linksOf(source);
            for (const link of links) {
                const hit = spans.some(
                    (s) =>
                        s.start.line === link.target?.start.line &&
                        s.start.character === link.target?.start.character &&
                        s.end.line === link.target?.end.line &&
                        s.end.character === link.target?.end.character,
                );
                // A `let` binding has no scan entry: the compiler alone tracks locals.
                expect(
                    hit || link.target === null || link.kind === 'local',
                    `${file}: ${link.path} at ${link.ref.start.line}:${link.ref.start.character} targets a declaration the scanner missed`,
                ).toBe(true);
            }
            expect(links.length, `${file} links names`).toBeGreaterThan(0);
        }
    });
});

describe('editor navigation across files', () => {
    const at = (line: number, from: number, to: number) => ({
        start: { line, character: from },
        end: { line, character: to },
    });

    const LIB = 'file:///w/lib.moveby';
    const PART = 'file:///w/part.moveby';
    const SCENE = 'file:///w/scene.moveby';
    /** The workspace on disk. */
    const disk: Record<string, string> = {
        [LIB]: 'let ramp a = a\nlet twice a = ramp(a) * 2',
        [PART]: 'object board = text("B") { z = 25 }',
        [SCENE]: [
            'import { ramp as lane, twice } from "./lib.moveby"',
            'move "./part.moveby" as a',
            'out field y = lane(1) + twice(2) + a.board.z',
        ].join('\n'),
    };
    const readDisk = (uri: string): string => {
        if (!Object.hasOwn(disk, uri)) throw new Error(`no file ${uri}`);
        return disk[uri];
    };

    const linksIn = async (uri: string, open: [string, string][] = []) => {
        const resolve = core.resolverOver(open, readDisk);
        const text = new Map(open).get(uri) ?? disk[uri];
        return (await compileSource(text, uri, { resolve })).links;
    };

    test('go-to-definition on an imported name opens the other file at the let', async () => {
        const links = await linksIn(SCENE);
        // The call by its alias, the name in the import list, and the alias there.
        for (const [line, character] of [
            [2, 15],
            [0, 10],
            [0, 18],
        ]) {
            expect(core.definitionTarget(links, line, character, SCENE)).toEqual({
                uri: LIB,
                span: at(0, 4, 8),
            });
        }
        // A read of the file's own name stays in the file.
        const own = await linksIn(LIB);
        expect(core.definitionTarget(own, 1, 15, LIB)).toEqual({ uri: LIB, span: at(0, 4, 8) });
        // Whitespace names nothing.
        expect(core.definitionTarget(links, 2, 3, SCENE)).toBeNull();
    });

    test('references of a let include the calls in the files that import it', async () => {
        const files = await Promise.all(
            Object.keys(disk).map(async (uri) => ({ uri, links: await linksIn(uri) })),
        );
        const expected = [
            { uri: LIB, span: at(0, 4, 8) },
            { uri: LIB, span: at(1, 14, 18) },
            { uri: SCENE, span: at(0, 9, 13) },
            { uri: SCENE, span: at(0, 17, 21) },
            { uri: SCENE, span: at(2, 14, 18) },
        ];
        const scan = core.scanDeclarations(disk[LIB]);
        // From the declaration, in a file that has no output of its own.
        const own = files.find((f) => f.uri === LIB)!.links;
        const declared = core.namedAt(scan, own, 0, 5, LIB)!;
        expect(core.referencesAcross(declared, files)).toEqual(expected);
        // From a call in the importing file: the same answer.
        const sceneLinks = files.find((f) => f.uri === SCENE)!.links;
        const called = core.namedAt(core.scanDeclarations(disk[SCENE]), sceneLinks, 2, 15, SCENE)!;
        expect(core.referencesAcross(called, files)).toEqual(expected);
        // The single-file answer never matches a span of another file.
        expect(core.referencesAt(core.scanDeclarations(disk[SCENE]), sceneLinks, 2, 15)).toEqual([]);
    });

    test('go-to-definition on a child output path opens the moved file at the property', async () => {
        const links = await linksIn(SCENE);
        // line 2: `out field y = lane(1) + twice(2) + a.board.z`
        expect(core.definitionTarget(links, 2, 35, SCENE)).toEqual({ uri: SCENE, span: at(1, 24, 25) });
        expect(core.definitionTarget(links, 2, 38, SCENE)).toEqual({ uri: PART, span: at(0, 7, 12) });
        expect(core.definitionTarget(links, 2, 43, SCENE)).toEqual({ uri: PART, span: at(0, 27, 28) });
    });

    test('an unsaved open document wins over the file on disk', async () => {
        const unsaved = '// moved down a line\nlet ramp a = a\nlet twice a = a';
        const links = await linksIn(SCENE, [[LIB, unsaved]]);
        expect(core.definitionTarget(links, 2, 15, SCENE)).toEqual({ uri: LIB, span: at(1, 4, 8) });
        // A file that is not open comes from the disk, and a missing one is a diagnostic.
        const gone = await compileSource('import { f } from "./gone.moveby"', SCENE, {
            resolve: core.resolverOver([], readDisk),
        });
        expect(gone.ok ? '' : gone.errors[0].message).toContain('no file file:///w/gone.moveby');
        // The editor and the compiler may spell one uri two ways.
        const spaced = await core.resolverOver([['file:///w/a%20b%281%29.moveby', 'let f = 1']], readDisk)(
            './a b(1).moveby',
            SCENE,
        );
        expect(spaced).toBe('let f = 1');
    });
});
