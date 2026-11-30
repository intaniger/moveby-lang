// Proof: the large-path reduction in `src/math.ts` is musl's, bit for bit, on every input.
//
// For every finite positive f32 from 2^28·(π/2) upward — the whole domain of the large path
// — it runs `__rem_pio2f`'s list through `mathModule` (the encoder `toWasm` uses) and the
// reference port of `__rem_pio2_large` (`rem-pio2-port.mjs`), and compares the quadrant
// `n` and the remainder `y` by their bits. A negative input runs the same reduction and
// negates both, so the positive half covers the reduction. Not part of any gate: it walks
// 834,072,613 inputs.
// Run: npx tsx test/proofs/rem-pio2-list.mts

import { REM_PIO2F_N, REM_PIO2F_Y } from '../../src/math.js';
import { mathModule } from '../../src/wasm.js';
import { remPio2Large } from './rem-pio2-port.mjs';

const instance = (bytes: Uint8Array) =>
    new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports.f as (x: number) => number;
const listN = instance(mathModule(REM_PIO2F_N));
const listY = instance(mathModule(REM_PIO2F_Y));

const view = new DataView(new ArrayBuffer(8));
const LO = 0x4dc90fdb;
const HI = 0x7f800000;
let differences = 0;
const started = Date.now();
for (let ix = LO; ix < HI; ix++) {
    view.setUint32(0, ix);
    const x = view.getFloat32(0);
    const e0 = (ix >>> 23) - (0x7f + 23);
    view.setUint32(0, (ix - (e0 << 23)) >>> 0);
    const tx = view.getFloat32(0);
    const want = remPio2Large(tx, e0);
    const n = listN(x);
    const y = listY(x);
    if (n !== want.n || !Object.is(y, want.y)) {
        differences++;
        if (differences <= 10) {
            console.log(
                `0x${ix.toString(16)}: list n ${n} y ${y}, port n ${want.n} y ${want.y}` +
                    ` (passes ${want.recomputeCount}, k ${want.ks.join(',')})`,
            );
        }
    }
}
console.log(
    `compared ${(HI - LO).toLocaleString()} inputs in ${((Date.now() - started) / 1000).toFixed(0)} s: ` +
        `${differences} differences`,
);
