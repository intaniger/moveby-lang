// The published package: what `npm pack` ships, and that it works for a user.
//
// The `beforeAll` builds, packs the tarball, and unpacks it into a scratch folder as
// `node_modules/@i7r.tech/moveby-lang`, with `langium` symlinked from this repository — no
// network. Every test then reads the package as a user's install would. See
// `.claude/tasks/publish-package.md`.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const tsc = join(repo, 'node_modules', 'typescript', 'bin', 'tsc');
const NAME = '@i7r.tech/moveby-lang';
const DESCRIPTION =
    'A small pure functional language over numbers: dynamic inputs in, named outputs out, one record per frame';
const ALLOWED: (path: string) => boolean = (path) =>
    path === 'README.md' ||
    path === 'LICENSE' ||
    path === 'package.json' ||
    path.startsWith('src/') ||
    path.startsWith('out/src/') ||
    path.startsWith('guide/');

let scratch = '';
let pkg = '';
let packed: string[] = [];

const run = (cmd: string, args: string[], cwd: string): string =>
    execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** One small program run on `node` from the scratch folder, as a user runs the package. */
const nodeProgram = (body: string): string => {
    const file = join(scratch, `probe-${Math.random().toString(36).slice(2)}.mjs`);
    writeFileSync(file, body);
    return run('node', [file], scratch);
};

beforeAll(() => {
    run('npm', ['run', 'build'], repo);
    scratch = mkdtempSync(join(repo, 'out', 'package-test-'));
    run('npm', ['pack', '--pack-destination', scratch], repo);
    const tgz = execFileSync('ls', [scratch]).toString().split('\n').find((f) => f.endsWith('.tgz'));
    expect(tgz, 'npm pack wrote one tarball').toBeTruthy();
    packed = run('tar', ['-tzf', join(scratch, tgz!)], scratch).split('\n').filter((l) => l !== '');
    pkg = join(scratch, 'node_modules', '@i7r.tech', 'moveby-lang');
    mkdirSync(pkg, { recursive: true });
    run('tar', ['-xzf', join(scratch, tgz!), '-C', pkg, '--strip-components=1'], scratch);
    mkdirSync(join(scratch, 'node_modules'), { recursive: true });
    symlinkSync(join(repo, 'node_modules', 'langium'), join(scratch, 'node_modules', 'langium'), 'dir');
}, 300_000);

afterAll(() => {
    if (scratch !== '') rmSync(scratch, { recursive: true, force: true });
});

describe('package', () => {
    test('the file list is the allowed set', () => {
        expect(packed.length).toBeGreaterThan(0);
        const paths = packed.map((p) => p.replace(/^package\//, ''));
        for (const fixed of ['README.md', 'LICENSE', 'package.json']) {
            expect(paths, `${fixed} ships`).toContain(fixed);
        }
        const stray = paths.filter((p) => !ALLOWED(p));
        expect(stray, 'every packed path is in the allowed set').toEqual([]);
    });

    test('package.json names a license, the engines and a current description', () => {
        const manifest = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')) as Record<string, unknown>;
        expect(manifest.name).toBe(NAME);
        expect(manifest.license).toBe('Apache-2.0');
        expect(manifest.engines).toEqual({ node: '>=22.0.0' });
        expect(manifest.description).toBe(DESCRIPTION);
        expect(readFileSync(join(pkg, 'LICENSE'), 'utf8')).toContain('Apache License');
        expect(readFileSync(join(pkg, 'LICENSE'), 'utf8')).toContain('Version 2.0, January 2004');
    });

    test('the built package loads by name on node', () => {
        const out = nodeProgram(
            [
                `import { compileSource, init } from '${NAME}';`,
                "const r = await compileSource('out field y = 1 + 1');",
                'if (!r.ok) throw new Error(JSON.stringify(r.errors));',
                'console.log(JSON.stringify(init(r.bytecode, {}).draw({})));',
            ].join('\n'),
        );
        expect(out.trim()).toBe('{"y":2}');
    });

    test('a program nested 60 deep compiles from the package', () => {
        const depth = 60;
        const out = nodeProgram(
            [
                `import { compileSource, init } from '${NAME}';`,
                `const r = await compileSource('out field y = ${'('.repeat(depth)}1${')'.repeat(depth)}');`,
                'if (!r.ok) throw new Error(JSON.stringify(r.errors));',
                'console.log(JSON.stringify(init(r.bytecode, {}).draw({})));',
            ].join('\n'),
        );
        expect(out.trim()).toBe('{"y":1}');
    });

    test('every relative link in the packed README resolves inside the package', () => {
        const readme = readFileSync(join(pkg, 'README.md'), 'utf8');
        const targets = [...readme.matchAll(/\]\((?!https?:|#)([^)\s]+)/g)].map((m) => m[1]);
        expect(targets.length).toBeGreaterThan(0);
        for (const target of targets) {
            const file = resolve(pkg, decodeURIComponent(target.split('#')[0]));
            expect(file.startsWith(pkg + '/'), `${target} stays inside the package`).toBe(true);
            expect(readFileSync(file, 'utf8').length, `${target} resolves`).toBeGreaterThan(0);
        }
    });

    test('no packed file cites a .claude path', () => {
        expect(packed.length).toBeGreaterThan(0);
        for (const entry of packed) {
            const file = join(pkg, entry.replace(/^package\//, ''));
            const text = readFileSync(file, 'utf8');
            expect(text.includes('.claude'), `${entry} cites no private path`).toBe(false);
        }
    });

    test('the publish script rebuilds before it checks', () => {
        const manifest = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')) as {
            scripts: Record<string, string>;
        };
        const steps = (manifest.scripts.prepublishOnly ?? '').split('&&').map((s) => s.trim());
        // The pack must never see a stale `out/` or a stale `guide/api/`: the build runs
        // first (its `clean` empties `out/`), the reference regenerates second, the gate last.
        expect(steps).toEqual(['npm run build', 'npm run docs:api', 'npm run check']);
    });

    test('the export names are the pinned list', async () => {
        // The pin reads the built package itself, not the repository's `src/`: the shipped
        // `out/src/index.js` is the public surface a user holds. A name removed or added
        // here is a breaking change after the first publish (`.claude/tasks/publish-package.md`,
        // phase 3).
        const built = await import(
            new URL(`file://${pkg}/out/src/index.js`).href
        );
        const keys = Object.keys(built).sort();
        const pinned = [
            'DrawError', 'EvaluateError', 'InitError', 'LoadError', 'VERIFY_CODES', 'VerifyError',
            'WasmError', 'buildFrame', 'compile', 'compileLoaded', 'compileProgram', 'compileSource',
            'createMovebyLangServices', 'decodeHostTable', 'encodeHostTable', 'evaluate', 'hostTableOf',
            'init', 'inputPlanOf', 'loadWasm', 'parse', 'readInputValues', 'toWasm', 'verify',
        ].sort();
        expect(keys.filter((k) => !pinned.includes(k)), 'no export outside the pin').toEqual([]);
        expect(pinned.filter((k) => !keys.includes(k)), 'no pinned name missing').toEqual([]);
        expect(keys).toEqual(pinned);
    });

    test('the types resolve for a nodenext consumer with skipLibCheck off', () => {
        const consumer = join(scratch, 'types');
        mkdirSync(consumer, { recursive: true });
        writeFileSync(
            join(consumer, 'consumer.ts'),
            [
                `import { compileSource, init, type CompileResult } from '${NAME}';`,
                '',
                '/** A consumer that reads the public surface: compile, init, draw, and one type. */',
                'export async function smoke(): Promise<CompileResult> {',
                "    const r = await compileSource('out field y = 1 + 1');",
                '    if (r.ok) {',
                '        const frame = init(r.bytecode, {}).draw({});',
                "        if (typeof frame.y !== 'number') throw new TypeError('y is not a number');",
                '    }',
                '    return r;',
                '}',
                '',
            ].join('\n'),
        );
        const config = (module: string, resolution: string): string =>
            JSON.stringify(
                {
                    compilerOptions: {
                        target: 'ES2022',
                        module,
                        moduleResolution: resolution,
                        lib: ['ES2022'],
                        strict: true,
                        skipLibCheck: false,
                        noEmit: true,
                    },
                    include: ['consumer.ts'],
                },
                null,
                4,
            );
        // `bundler` needs a bundler-style module target; `nodenext` is the named mode.
        writeFileSync(join(consumer, 'tsconfig.json'), config('nodenext', 'nodenext'));
        expect(() => run('node', [tsc, '-p', consumer], scratch), 'nodenext').not.toThrow();
        writeFileSync(join(consumer, 'tsconfig.json'), config('preserve', 'bundler'));
        expect(() => run('node', [tsc, '-p', consumer], scratch), 'bundler').not.toThrow();
    });
});
