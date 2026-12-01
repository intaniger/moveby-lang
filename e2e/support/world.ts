// The five slots of one scenario. Steps share state through these slots and nowhere else.
//
//   source ─► compiled ─► instance ─► frames
//                │            │
//                └── failure ─┘
//
// Every accessor fails loud: a step that needs an empty slot names the step that fills it.

import { After, setWorldConstructor, World } from '@cucumber/cucumber';
import type {
    Bytecode,
    Diagnostic,
    DrawResult,
    InitError,
    Instance,
    Manifest,
} from '../../src/index.js';

export interface Compiled {
    bytecode: Bytecode;
    manifest: Manifest;
}

/** A program text, and the file it is read as: its paths are relative to `base`. */
export interface Source {
    text: string;
    base: URL;
}

export type Failure =
    | { stage: 'compilation'; diagnostics: Diagnostic[]; asserted: boolean }
    | { stage: 'initialisation'; error: InitError; asserted: boolean };

export class MovebyWorld extends World {
    private source: Source | undefined;
    private compiled: Compiled | undefined;
    private instance: Instance | undefined;
    private failure: Failure | undefined;
    private readonly frames = new Map<string, DrawResult>();

    /** A new program text. Whatever came from the old text is gone. */
    setSource(text: string, base: URL): void {
        this.source = { text, base };
        this.compiled = undefined;
        this.instance = undefined;
    }

    setCompiled(compiled: Compiled): void {
        this.clearFailure();
        this.compiled = compiled;
        this.instance = undefined;
    }

    setInstance(instance: Instance): void {
        this.clearFailure();
        this.instance = instance;
    }

    setFailure(failure: Failure): void {
        this.clearFailure();
        this.failure = failure;
        this.instance = undefined;
        if (failure.stage === 'compilation') this.compiled = undefined;
    }

    setFrame(name: string, frame: DrawResult): void {
        if (this.frames.has(name)) {
            throw new Error(`frame "${name}" is already drawn. Give each frame its own name.`);
        }
        this.frames.set(name, frame);
    }

    requireSource(): Source {
        if (this.source === undefined) {
            throw new Error('no program: add `Given the program:` or `Given the example "<name>"`');
        }
        return this.source;
    }

    requireCompiled(): Compiled {
        if (!this.compiled) {
            throw this.missing('no compiled program: add `When the program is compiled`');
        }
        return this.compiled;
    }

    requireInstance(): Instance {
        if (!this.instance) {
            throw this.missing('no instance: add `When the program is initialised`');
        }
        return this.instance;
    }

    requireFrame(name: string): DrawResult {
        const frame = this.frames.get(name);
        if (!frame) {
            const drawn = [...this.frames.keys()].map((n) => `"${n}"`).join(', ') || 'none';
            throw new Error(`no frame "${name}" was drawn. Drawn: ${drawn}`);
        }
        return frame;
    }

    /** The failure of one stage, marked as seen. Fails when that stage did not fail. */
    takeFailure<S extends Failure['stage']>(stage: S): Extract<Failure, { stage: S }> {
        if (this.failure?.stage !== stage) {
            const instead = this.failure ? ` ${describe(this.failure)}` : '';
            throw new Error(`${stage} did not fail.${instead}`);
        }
        this.failure.asserted = true;
        return this.failure as Extract<Failure, { stage: S }>;
    }

    /** A failure that no `Then` checked fails the scenario. */
    expectNoUnseenFailure(): void {
        if (this.failure && !this.failure.asserted) {
            throw new Error(`a failure was never checked: ${describe(this.failure)}`);
        }
    }

    private clearFailure(): void {
        this.expectNoUnseenFailure();
        this.failure = undefined;
    }

    private missing(hint: string): Error {
        return new Error(this.failure ? describe(this.failure) : hint);
    }
}

function describe(failure: Failure): string {
    return failure.stage === 'compilation'
        ? `compilation failed:\n  ${failure.diagnostics.map((d) => d.message).join('\n  ')}`
        : `initialisation failed: ${failure.error.code}: ${failure.error.message}`;
}

setWorldConstructor(MovebyWorld);

After(function (this: MovebyWorld) {
    this.expectNoUnseenFailure();
});
