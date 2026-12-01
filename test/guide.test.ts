// The user pages in `guide/` stay true because this file runs them.
//
// A page marks a fenced block with a comment on the line before it:
//
//     <!-- file: name -->     the block is guide/examples/name, byte for byte
//     <!-- output: name -->   the block is what guide/examples/name prints
//
// Every `moveby-lang` block must also compile, and every relative link must name a file and,
// with a `#…` part, a heading of it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { format } from 'node:util';
import { describe, expect, test, vi } from 'vitest';
import { compileSource } from '../src/index.js';

const guide = fileURLToPath(new URL('../guide/', import.meta.url));
const examples = join(guide, 'examples');
const pages = readdirSync(guide).filter((f) => f.endsWith('.md'));
const textOf = (page: string): string => readFileSync(join(guide, page), 'utf8');

/** Every marked block of every page. */
const marked = (kind: 'file' | 'output'): { page: string; name: string; body: string }[] =>
    pages.flatMap((page) =>
        [...textOf(page).matchAll(new RegExp(`<!-- ${kind}: (\\S+) -->\\n\`\`\`[a-z-]*\\n([\\s\\S]*?)\`\`\``, 'g'))].map(
            (m) => ({ page, name: m[1], body: m[2] }),
        ),
    );

/** What one example prints. Each example runs once, however many pages show it. */
const printed = new Map<string, Promise<string>>();
const run = (name: string): Promise<string> => {
    let result = printed.get(name);
    if (result === undefined) {
        result = (async () => {
            const lines: string[] = [];
            const spy = vi.spyOn(console, 'log').mockImplementation((...args) => {
                lines.push(format(...args));
            });
            try {
                await import(/* @vite-ignore */ pathToFileURL(join(examples, name)).href);
            } finally {
                spy.mockRestore();
            }
            return lines.map((l) => `${l}\n`).join('');
        })();
        printed.set(name, result);
    }
    return result;
};

/** The anchors GitHub gives the headings of one markdown file. Fenced code holds no heading. */
const anchorsOf = (file: string): string[] =>
    [...readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '').matchAll(/^#+ (.*)$/gm)].map(([, heading]) =>
        heading
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9 _-]/g, '')
            .replace(/ /g, '-'),
    );

describe('guide', () => {
    test('every file block is the example file', () => {
        const blocks = marked('file');
        expect(blocks.length).toBeGreaterThan(0);
        for (const b of blocks) {
            expect(b.body, `${b.page}: ${b.name}`).toBe(readFileSync(join(examples, b.name), 'utf8'));
        }
    });

    test('every output block is what the example prints', async () => {
        const blocks = marked('output');
        expect(blocks.length).toBeGreaterThan(0);
        // One at a time: the examples share `console.log`.
        for (const b of blocks) {
            expect(await run(b.name), `${b.page}: ${b.name}`).toBe(b.body);
        }
    });

    test('every example script has its output on a page', () => {
        const shown = new Set(marked('output').map((b) => b.name));
        const scripts = readdirSync(examples).filter((f) => f.endsWith('.mjs'));
        expect(scripts.filter((s) => !shown.has(s))).toEqual([]);
    });

    test('every moveby-lang block compiles', async () => {
        for (const page of pages) {
            for (const [, block] of textOf(page).matchAll(/```moveby-lang\n([\s\S]*?)```/g)) {
                const result = await compileSource(block, pathToFileURL(join(examples, 'page.moveby')).href, {
                    resolve: (path, importer) => {
                        const file = fileURLToPath(new URL(path, importer));
                        return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
                    },
                });
                const errors = result.ok ? [] : result.errors.map((e) => e.message);
                expect(errors, `${page}:\n${block}`).toEqual([]);
            }
        }
    });

    test('every relative link names a file and a heading in it', () => {
        for (const page of pages) {
            for (const [, target, anchor] of textOf(page).matchAll(/\]\((?!https?:)([^)#]*)(?:#([^)]*))?\)/g)) {
                // `api/` is the TypeDoc output: git-ignored, built by `npm run docs:api`.
                if (target.startsWith('api/')) continue;
                const file = target === '' ? join(guide, page) : resolve(dirname(join(guide, page)), target);
                expect(existsSync(file), `${page}: ${target}`).toBe(true);
                if (anchor !== undefined) {
                    expect(anchorsOf(file), `${page}: ${target}#${anchor}`).toContain(anchor);
                }
            }
        }
    });
});
