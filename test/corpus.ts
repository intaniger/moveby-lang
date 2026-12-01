// Every program the repository holds, compiled: each example, and each `Given the program:`
// block of the behaviour suite, with each row of an outline. A test that a check accepts what
// the compiler writes runs it over this list.
//
// The feature files have one parser, Cucumber's own (`e2e/scripts/scenarios.mjs`): a dry run
// gives one pickle per scenario and per outline row, with the doc strings substituted.

import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { compileSource, type Bytecode } from '../src/index.js';

const run = promisify(execFile);
const ROOT = new URL('../', import.meta.url);
const EXAMPLES = new URL('../examples/', import.meta.url);
// The e2e step reads a scenario's program as this file, so its paths name `e2e/files/`.
const PROGRAM = new URL('../e2e/files/input.moveby', import.meta.url);

export interface CorpusEntry {
    /** `examples/<file>`, or the feature file and line of the first scenario with the text. */
    name: string;
    bytecode: Bytecode;
}

export interface Corpus {
    /** Each program that compiles. */
    compiled: CorpusEntry[];
    /** The distinct program texts read, compiled or not. */
    texts: number;
    /** How many of the compiled programs `move` or `import` another file. */
    multiFile: number;
}

const resolve = (path: string, importer: string): Promise<string> =>
    readFile(new URL(path, importer), 'utf8');

/** The distinct scenario programs, each with the first place it appears. */
async function scenarioPrograms(): Promise<Map<string, string>> {
    const { stdout } = await run(
        'node_modules/.bin/cucumber-js',
        [
            '--config', 'e2e/cucumber.mjs', '--profile', 'expected', '--dry-run',
            '--format', 'message', 'e2e/features/**/*.feature',
        ],
        { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 },
    );
    const programs = new Map<string, string>();
    for (const line of stdout.split('\n')) {
        if (!line.startsWith('{"pickle"')) continue;
        const { pickle } = JSON.parse(line);
        for (const step of pickle.steps) {
            const text = step.argument?.docString?.content;
            if (step.text === 'the program:' && typeof text === 'string' && !programs.has(text)) {
                programs.set(text, `${pickle.uri} ${pickle.name}`);
            }
        }
    }
    return programs;
}

let cached: Promise<Corpus> | undefined;

/** The corpus, built once per test file. */
export function corpus(): Promise<Corpus> {
    cached ??= (async () => {
        const compiled: CorpusEntry[] = [];
        let texts = 0;
        let multiFile = 0;
        const add = async (name: string, text: string, base: URL): Promise<void> => {
            texts++;
            const result = await compileSource(text, base.href, { resolve });
            if (!result.ok) return;
            compiled.push({ name, bytecode: result.bytecode });
            if (/^\s*(move|import)\b/m.test(text)) multiFile++;
        };
        for (const file of (await readdir(EXAMPLES)).filter((f) => f.endsWith('.moveby')).sort()) {
            const base = new URL(file, EXAMPLES);
            await add(`examples/${file}`, await readFile(base, 'utf8'), base);
        }
        for (const [text, name] of await scenarioPrograms()) await add(name, text, PROGRAM);
        return { compiled, texts, multiFile };
    })();
    return cached;
}
