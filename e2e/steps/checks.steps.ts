// The Then sentences. Each one reads one value.

import assert from 'node:assert/strict';
import { Then } from '@cucumber/cucumber';
import { evaluate, EvaluateError, toWasm } from '../../src/index.js';
import { isAbout, isExactly, isSame, show } from '../support/compare.js';
import type { Literal, Written } from '../support/grammar.js';
import { read, splitPath } from '../support/path.js';
import type { MovebyWorld } from '../support/world.js';

/** The value at `path`. A path that the frame does not hold fails the step. */
function valueAt(world: MovebyWorld, frame: string, path: string): unknown {
    const found = read(world.requireFrame(frame), path);
    assert.ok(found.found, `frame "${frame}" has no ${path}`);
    return found.value;
}

/** An empty text is part of every message, so a check on it would pass on nothing. */
function requireText(text: string): void {
    assert.ok(text !== '', 'the expected text is empty, and an empty text matches everything');
}

/**
 * @does Checks that one diagnostic message contains the text.
 * @reads failure
 * @writes failure.asserted
 */
Then('compilation fails with {string}', function (this: MovebyWorld, text: string) {
    requireText(text);
    const messages = this.takeFailure('compilation').diagnostics.map((d) => d.message);
    assert.ok(
        messages.some((m) => m.includes(text)),
        `no diagnostic contains "${text}":\n  ${messages.join('\n  ')}`,
    );
});

/**
 * @does Builds the module of the compiled program with `toWasm` itself, and checks the code of its refusal. The same on both backends.
 * @reads compiled
 * @writes -
 */
Then('the module is refused with code {string}', function (this: MovebyWorld, code: string) {
    requireText(code);
    const result = toWasm(this.requireCompiled().bytecode);
    assert.ok(!result.ok, `toWasm built a module, expected the refusal ${code}`);
    // A refusal of the verifier carries the verifier's code; a module rule is its own code.
    const d = result.diagnostic;
    const got = d.kind === 'verify' ? d.code : d.kind;
    assert.equal(got, code, `toWasm refused with ${got}, expected ${code}: ${d.message}`);
});

/**
 * @does Calls `evaluate` on a flat record of the full width, which must give a frame, then on a record of that many zeros, and checks the code of the error.
 * @reads compiled
 * @writes -
 */
Then(
    'evaluate on a record of {int} number(s) fails with code {string}',
    function (this: MovebyWorld, length: number, code: string) {
        requireText(code);
        const { bytecode } = this.requireCompiled();
        // The control: the full width gives a frame, so a refusal below is the length's.
        evaluate(bytecode, new Array<number>(bytecode.recordWidth).fill(0));
        let thrown: unknown;
        try {
            evaluate(bytecode, new Array<number>(length).fill(0));
        } catch (error) {
            thrown = error;
        }
        assert.ok(thrown instanceof EvaluateError, `evaluate on ${length} number(s) gave no EvaluateError: ${show(thrown)}`);
        assert.equal(thrown.code, code);
    },
);

/**
 * @does Checks the stable code of the init error.
 * @reads failure
 * @writes failure.asserted
 */
Then('initialisation fails with code {string}', function (this: MovebyWorld, code: string) {
    requireText(code);
    assert.equal(this.takeFailure('initialisation').error.code, code);
});

/**
 * @does Checks one value exactly: numbers as `f32`, `NaN` equals `NaN`, `-0` differs from `0`.
 * @reads frames[name]
 * @writes -
 */
Then(
    'in frame {string}, {path} is {literal}',
    function (this: MovebyWorld, frame: string, path: string, expected: Literal) {
        const actual = valueAt(this, frame, path);
        assert.ok(
            isExactly(actual, expected),
            `${path} is ${show(actual)}, expected ${show(expected)}`,
        );
    },
);

/**
 * @does Checks one number within half a unit of the last written digit.
 * @reads frames[name]
 * @writes -
 */
Then(
    'in frame {string}, {path} is about {f32}',
    function (this: MovebyWorld, frame: string, path: string, expected: Written) {
        const actual = valueAt(this, frame, path);
        assert.ok(
            isAbout(actual, expected),
            `${path} is ${show(actual)}, expected about ${expected.text}`,
        );
    },
);

/**
 * @does Checks that the frame holds no such key. For `object.key`, the object must exist.
 * @reads frames[name]
 * @writes -
 */
Then(
    'in frame {string}, {path} is absent',
    function (this: MovebyWorld, frame: string, path: string) {
        const record = this.requireFrame(frame);
        const found = read(record, path);
        const { head, key } = splitPath(path);
        if (!found.found && key !== undefined) {
            assert.ok(read(record, head).found, `no object \`${head}\` in frame "${frame}"`);
        }
        assert.ok(!found.found, `${path} is present: ${found.found ? show(found.value) : ''}`);
    },
);

/**
 * @does Checks that two frames have the same keys and, by the exact rule, the same values.
 * @reads frames[a], frames[b]
 * @writes -
 */
Then('frames {string} and {string} are equal', function (this: MovebyWorld, a: string, b: string) {
    assert.notEqual(a, b, `frame "${a}" compared with itself proves nothing`);
    const left = this.requireFrame(a);
    const right = this.requireFrame(b);
    assert.ok(isSame(left, right), `"${a}" is ${show(left)}\n"${b}" is ${show(right)}`);
});

/**
 * @does Checks the three totals of one leaf since init: its runs, its skips and its calls.
 * @reads instance
 * @writes -
 */
Then(
    '{path} has {int} run(s), {int} skip(s) and {int} call(s)',
    function (this: MovebyWorld, path: string, runs: number, skips: number, calls: number) {
        const stats = this.requireInstance().stats();
        // An own key: a leaf may be named `constructor` or `__proto__`.
        assert.ok(
            Object.hasOwn(stats, path),
            `stats has no ${path}. Its leaves: ${Object.keys(stats).join(', ') || 'none'}`,
        );
        const got = stats[path];
        assert.ok(
            got.runs === runs && got.skips === skips && got.calls === calls,
            `${path} has ${got.runs} runs, ${got.skips} skips and ${got.calls} calls, ` +
                `expected ${runs}, ${skips} and ${calls}`,
        );
    },
);
