// The Then sentences. Each one reads one value.

import assert from 'node:assert/strict';
import { Then } from '@cucumber/cucumber';
import { isExactly, show } from '../support/compare.js';
import type { Literal } from '../support/grammar.js';
import { read } from '../support/path.js';
import type { MovebyWorld } from '../support/world.js';

Then(
    'in frame {string}, {path} is {literal}',
    function (this: MovebyWorld, frame: string, path: string, expected: Literal) {
        const found = read(this.requireFrame(frame), path);
        assert.ok(found.found, `frame "${frame}" has no ${path}`);
        assert.ok(
            isExactly(found.value, expected),
            `${path} is ${show(found.value)}, expected ${show(expected)}`,
        );
    },
);
