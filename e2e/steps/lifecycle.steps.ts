// The Given and When sentences. A Given states an input. A When moves one lifecycle arrow:
// compile, initialise, or draw one frame.
//
// A bare form and its table form share one function: Gherkin cannot attach an empty table.

import { readFile } from 'node:fs/promises';
import { Given, When, type DataTable } from '@cucumber/cucumber';
import { compileSource, InitError } from '../../src/index.js';
import { backendOf, instantiate } from '../support/backend.js';
import { readInputs, toStateRecord, toUsingValues } from '../support/inputs.js';
import type { MovebyWorld } from '../support/world.js';

const EXAMPLES = new URL('../../examples/', import.meta.url);
// A program of a scenario is read as `input.moveby` in this directory, so the files it
// names are the ones here.
const PROGRAM = new URL('../files/input.moveby', import.meta.url);

/**
 * @does Takes the doc string as the program text. A path in it names a file of `e2e/files/`.
 * @reads -
 * @writes source
 */
Given('the program:', function (this: MovebyWorld, text: string) {
    this.setSource(text, PROGRAM);
});

/**
 * @does Takes `examples/<name>.moveby` as the program text.
 * @reads -
 * @writes source
 */
Given('the example {string}', async function (this: MovebyWorld, name: string) {
    const base = new URL(`${name}.moveby`, EXAMPLES);
    this.setSource(await readFile(base, 'utf8'), base);
});

/**
 * @does Compiles the program. A rejected program fills `failure`.
 * @reads source
 * @writes compiled or failure
 */
// No `catch`: the compiler returns diagnostics, so a throw is a compiler bug and fails here.
When('the program is compiled', async function (this: MovebyWorld) {
    const { text, base } = this.requireSource();
    // The host's resolver, over the disk. A file that is not there throws, and the compiler
    // turns that into a diagnostic.
    const result = await compileSource(text, base.href, {
        resolve: (path, importer) => readFile(new URL(path, importer), 'utf8'),
    });
    if (result.ok) {
        this.setCompiled({ bytecode: result.bytecode, manifest: result.manifest });
    } else {
        this.setFailure({ stage: 'compilation', diagnostics: result.errors, asserted: false });
    }
});

function initialise(world: MovebyWorld, table?: DataTable): void {
    const { bytecode, manifest } = world.requireCompiled();
    const statics = toUsingValues(readInputs(table, manifest.using, 'using input'), manifest.using);
    try {
        // The nested object `init` takes, built from the table's paths.
        const backend = backendOf(world.parameters);
        world.setInstance(instantiate(backend, bytecode, statics));
    } catch (error) {
        if (!(error instanceof InitError)) throw error;
        world.setFailure({ stage: 'initialisation', error, asserted: false });
    }
}

/**
 * @does Initialises the compiled program with no using input, on the run's backend.
 * @reads compiled
 * @writes instance or failure
 */
When('the program is initialised', function (this: MovebyWorld) {
    initialise(this);
});

/**
 * @does Initialises the compiled program with the using inputs of the table, on the run's backend.
 * @reads compiled
 * @writes instance or failure
 */
When('the program is initialised with using:', function (this: MovebyWorld, t: DataTable) {
    initialise(this, t);
});

function draw(world: MovebyWorld, frame: string, table?: DataTable): void {
    const instance = world.requireInstance();
    const { dynamic } = world.requireCompiled().manifest;
    const record = toStateRecord(readInputs(table, dynamic, 'dynamic input'), dynamic);
    world.setFrame(frame, instance.draw(record));
}

/**
 * @does Draws one frame of a program that declares no dynamic input, and names it.
 * @reads instance
 * @writes frames[name]
 */
When('frame {string} is drawn', function (this: MovebyWorld, frame: string) {
    draw(this, frame);
});

/**
 * @does Draws one frame with the dynamic inputs of the table, and names it.
 * @reads instance
 * @writes frames[name]
 */
When(
    'frame {string} is drawn with dynamic:',
    function (this: MovebyWorld, frame: string, table: DataTable) {
        draw(this, frame, table);
    },
);
