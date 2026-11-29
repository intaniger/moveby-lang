// The Given and When sentences. A Given states an input. A When moves one lifecycle arrow:
// compile, initialise, or draw one frame.

import { Given, When } from '@cucumber/cucumber';
import { compileSource, init } from '../../src/index.js';
import type { MovebyWorld } from '../support/world.js';

Given('the program:', function (this: MovebyWorld, text: string) {
    this.setSource(text);
});

// No `catch`: the compiler returns diagnostics, so a throw is a compiler bug and fails here.
When('the program is compiled', async function (this: MovebyWorld) {
    const result = await compileSource(this.requireSource());
    if (result.ok) {
        this.setCompiled({ bytecode: result.bytecode, manifest: result.manifest });
    } else {
        this.setFailure({ stage: 'compilation', diagnostics: result.errors, asserted: false });
    }
});

When('the program is initialised', function (this: MovebyWorld) {
    this.setInstance(init(this.requireCompiled().bytecode, {}));
});

When('frame {string} is drawn', function (this: MovebyWorld, frame: string) {
    this.setFrame(frame, this.requireInstance().draw([]));
});
