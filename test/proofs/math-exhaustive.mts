// The one run outside the gate (wasm-backend, phase 8): every f32 input of `sin`, `cos`
// and `exp` — 2^32 bit patterns each — through the interpreter `evaluate` uses and through
// the module `toWasm` encodes from the same list. Any NaN equals any NaN; every other
// result compares by its bits. Expected: 0 differences.
//
// The interpreter runs about 11 µs per `sin`, so the run takes about 30 core-hours. It
// splits the bit patterns over worker threads and prints one line per finished slice.
// Run: npx tsx test/proofs/math-exhaustive.mts [workers]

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
        const worker = new Worker(new URL(import.meta.url), { workerData: job });
        worker.once('message', (r: { inputs: number; differences: number; first: string[] }) => {
            const [f, s] = job;
            totals[f].inputs += r.inputs;
            totals[f].differences += r.differences;
            console.log(
                `${FUNCTIONS[f][0]} slice ${s}: ${r.differences} differences` +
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
    const [f, s] = workerData as [number, number];
    const fn = FUNCTIONS[f][1];
    const module = mathModule(fn);
    const wasm = new WebAssembly.Instance(new WebAssembly.Module(module), {}).exports.f as (
        x: number,
    ) => number;
    const view = new DataView(new ArrayBuffer(4));
    let differences = 0;
    const first: string[] = [];
    for (let i = 0; i < SLICE; i++) {
        const bits = (s * SLICE + i) >>> 0;
        view.setUint32(0, bits);
        const x = view.getFloat32(0);
        const a = runMath(fn, [x]);
        const b = wasm(x);
        if (!(Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b)))) {
            differences++;
            if (first.length < 3) first.push(`0x${bits.toString(16)}`);
        }
    }
    parentPort!.postMessage({ inputs: SLICE, differences, first });
}
