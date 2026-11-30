// The editor extension's gate: the TextMate grammar stays in sync with the Langium grammar
// and with the names the compiler reserves. See `.claude/tasks/vscode-extension.md`.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
