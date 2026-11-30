// The editor extension's gate: the TextMate grammar stays in sync with the Langium grammar
// and with the names the compiler reserves. See `.claude/tasks/vscode-extension.md`.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../editors/vscode/core.cjs';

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
        expect(manifest.main).toBe('./extension.js');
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
        expect(wordLiterals.length).toBeGreaterThanOrEqual(16);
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
        expect(scene.stateFields.map((f) => f.name)).toEqual(['t']);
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
        const scan = core.scanDeclarations('state { time, k }\n');
        expect(scan.stateFields).toEqual([
            { name: 'time', line: 0, col: 8, end: 12 },
            { name: 'k', line: 0, col: 14, end: 15 },
        ]);
    });

    test('the multi-line blocks scan too, and an indented let is not a declaration', () => {
        const scan = core.scanDeclarations('state {\n    a,\n    b,\n}\n');
        expect(scan.stateFields.map((f) => f.name)).toEqual(['a', 'b']);
        expect(scan.stateFields[1].line).toBe(2);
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
});
