// The Then sentences. Each one reads one value.

import assert from 'node:assert/strict';
import { Then } from '@cucumber/cucumber';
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
