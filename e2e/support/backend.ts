// The backend a run draws its frames on. The default profile runs `evaluate`; the `wasm`
// profile runs the same scenarios on the module `toWasm` builds (`e2e/cucumber.mjs`).
//
//   compiled ─► init(bytecode)                              backend "evaluate"
//            └► toWasm ─► loadWasm ─► init ─┬─ release      backend "wasm": its frames
//                                           └─ debug        its stats(), and the same frames
//
// The wasm run never falls back to `evaluate`. A refusal from `toWasm` fails the step, so a
// green wasm run means every frame came from the module.

import assert from 'node:assert/strict';
import {
    init,
    loadWasm,
    toWasm,
    type Bytecode,
    type Instance,
    type StaticValues,
} from '../../src/index.js';
import { isSame, show } from './compare.js';

export type Backend = 'evaluate' | 'wasm';

/** The `backend` world parameter. An unknown value fails loud, never runs `evaluate`. */
export function backendOf(parameters: { backend?: unknown }): Backend {
    const backend = parameters.backend ?? 'evaluate';
    if (backend !== 'evaluate' && backend !== 'wasm') {
        throw new Error(`the world parameter \`backend\` is ${show(backend)}: use "evaluate" or "wasm"`);
    }
    return backend;
}

/** Bind the program on one backend. Throws `InitError` as `init` does. */
export function instantiate(backend: Backend, bytecode: Bytecode, statics: StaticValues): Instance {
    return backend === 'evaluate' ? init(bytecode, statics) : wasmInstance(bytecode, statics);
}

function moduleBytes(bytecode: Bytecode, stats: boolean): Uint8Array {
    const result = toWasm(bytecode, { stats });
    if (!result.ok) throw new Error(`toWasm refused the program: ${result.diagnostic.message}`);
    return result.bytes;
}

/**
 * The release build, the one a host ships, gives the frames and the snapshots. The debug
 * build answers `stats()`: only it counts. Both draw every frame, and their frames must be
 * the same — the debug build is the release build with counters added.
 */
function wasmInstance(bytecode: Bytecode, statics: StaticValues): Instance {
    const release = loadWasm(moduleBytes(bytecode, false)).init(statics);
    const debug = loadWasm(moduleBytes(bytecode, true)).init(statics);
    const { stats } = debug;
    assert.ok(stats, 'the debug build has no stats()');
    return {
        draw(state) {
            const frame = release.draw(state);
            const counted = debug.draw(state);
            assert.ok(
                isSame(frame, counted),
                `the release and debug builds disagree:\n  ${show(frame)}\n  ${show(counted)}`,
            );
            return frame;
        },
        reset() {
            release.reset();
            debug.reset();
        },
        snapshots: () => release.snapshots(),
        stats: () => stats(),
    };
}
