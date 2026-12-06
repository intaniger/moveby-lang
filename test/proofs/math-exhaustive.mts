// The one run outside the gate (wasm-backend, phase 8): the `f32` inputs of `sin`, `cos`
// and `exp` — through the interpreter `evaluate` uses and through the module `toWasm`
// encodes from the same list — compared bit for bit. Any NaN equals any NaN; every other
// result compares by its bits. Expected: 0 differences. Since math-stackify the module
// encodes the list in stack form (`stackify` in `src/wasm.ts`), so this run holds the
// module's rewrite against the interpreter's unchanged list.
//
// Two modes:
//
// - full (the default): every one of the 2^32 bit patterns of each function. The
//   interpreter runs about 11 µs per `sin`, so the run takes about 30 core-hours — 8.5 h
//   on 6 workers.
// - sample (`npx tsx test/proofs/math-exhaustive.mts [workers] 64`, math-stackify OQ1 c):
//   every pattern with an exponent field of 0 or 255 — the zeros, the subnormals, the
//   infinities, the NaNs, all 2^25 of them — and every 64th pattern of the rest. The
//   branches of each list split the input space into ranges, so the sample reaches every
//   path the rewrite touches: 131,072 visits in every exponent bin of each sign, about
//   12 minutes on 6 workers. A check, not a proof: a fault on a pattern between the
//   samples can ship. The full mode stays available to close the gap.
//
// The run splits the bit patterns over worker threads and prints one line per finished
// slice. Run: npx tsx test/proofs/math-exhaustive.mts [workers] [stride]
// `SLICE` in the environment shortens each slice, for a trial.
//
// The workers inherit tsx's TypeScript resolution from the main thread, which the Node
// version decides: measured 2026-12-06, the workers resolve the imports on Node 22.23.5
// (the node of the 2026-12-01 full run) and on 24.11.1, and fail with "Cannot find module
// '…/src/math.js'" on 22.18.0. Run it on 22.23.5 or later.

import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { COSF, EXPF, runMath, SINF, type MathFunction } from '../../src/math.js';
import { mathModule } from '../../src/wasm.js';

// 256 slices of 2^24 patterns. `SLICE` in the environment shortens each slice, for a trial.
const SLICE = Number(process.env.SLICE ?? 1 << 24);
const FUNCTIONS: [string, MathFunction][] = [
    ['sin', SINF],
    ['cos', COSF],
    ['exp', EXPF],
];

if (isMainThread) {
    const workers = Number(process.argv[2] ?? 6);
    const stride = Math.max(1, Number(process.argv[3] ?? 1));
    const mode =
        stride === 1
            ? 'full: every 2^32 pattern of each function'
            : `sample, stride ${stride}: every pattern with exponent field 0 or 255 (the zeros, the subnormals, the infinities, the NaNs), and every ${stride}th pattern of the rest`;
    console.log(`mode: ${mode}`);
    console.log(`run: ${new Date().toISOString()}`);
    const jobs: [number, number][] = [];
    for (let f = 0; f < FUNCTIONS.length; f++) for (let s = 0; s < 256; s++) jobs.push([f, s]);
    const totals = FUNCTIONS.map(() => ({ inputs: 0, differences: 0 }));
    const started = Date.now();
    let running = 0;
    const next = (): void => {
        const job = jobs.shift();
        if (job === undefined) {
            if (running === 0) {
                FUNCTIONS.forEach(([name], f) =>
                    console.log(`${name}: ${totals[f].inputs} inputs, ${totals[f].differences} differences`),
                );
                console.log(`done in ${((Date.now() - started) / 3.6e6).toFixed(2)} h`);
            }
            return;
        }
        running++;
        const worker = new Worker(new URL(import.meta.url), { workerData: [job[0], job[1], stride] });
        worker.once('message', (r: { inputs: number; differences: number; first: string[] }) => {
            const [f, s] = job;
            totals[f].inputs += r.inputs;
            totals[f].differences += r.differences;
            console.log(
                `${FUNCTIONS[f][0]} slice ${s}: ${r.inputs} inputs, ${r.differences} differences` +
                    (r.first.length > 0 ? ` (${r.first.join(' ')})` : ''),
            );
            running--;
            next();
        });
        worker.once('error', (error) => {
            console.log(`ERROR in ${FUNCTIONS[job[0]][0]} slice ${job[1]}: ${error.message}`);
            running--;
            next();
        });
    };
    for (let i = 0; i < workers; i++) next();
} else {
    const [f, s, stride] = workerData as [number, number, number];
    const fn = FUNCTIONS[f][1];
    const module = mathModule(fn);
    const wasm = new WebAssembly.Instance(new WebAssembly.Module(module), {}).exports.f as (
        x: number,
    ) => number;
    const view = new DataView(new ArrayBuffer(4));
    let inputs = 0;
    let differences = 0;
    const first: string[] = [];
    for (let i = 0; i < SLICE; i++) {
        const bits = (s * SLICE + i) >>> 0;
        // A special pattern — the exponent field is 0 or 255 — always runs; the rest runs
        // every `stride`th pattern.
        const exponent = (bits >>> 23) & 0xff;
        if (exponent !== 0 && exponent !== 255 && bits % stride !== 0) continue;
        inputs++;
        view.setUint32(0, bits);
        const x = view.getFloat32(0);
        const a = runMath(fn, [x]);
        const b = wasm(x);
        if (!(Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b)))) {
            differences++;
            if (first.length < 3) first.push(`0x${bits.toString(16)}`);
        }
    }
    parentPort!.postMessage({ inputs, differences, first });
}
