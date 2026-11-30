// Proof: musl's `__rem_pio2_large` over every finite f32 from 2^28·(π/2) upward (nx = 1,
// prec = 0), through the reference port. It reports the largest number of passes the
// `goto recompute` takes, how often the chop and the 24-bit break run, and the final jz.
// `src/math.ts` unrolls the list to what this reports.
// Run: node test/proofs/rem-pio2-recompute.mjs

import { remPio2Large } from './rem-pio2-port.mjs';

const bitsView = new DataView(new ArrayBuffer(4));
const kHistogram = {};
const LO = 0x4dc90fdb;
const HI = 0x7f800000;
let maxRecompute = 0;
let maxFinalJz = 0;
let minFinalJz = 99;
let recomputed = 0;
let chopped = 0;
let broke = 0;
const started = Date.now();
for (let ix = LO; ix < HI; ix++) {
    const e0 = (ix >>> 23) - (0x7f + 23);
    // musl: `u.i = ix - (e0 << 23); tx[0] = u.f` — the same bits read as a float, which
    // lands in [2^23, 2^24).
    bitsView.setUint32(0, (ix - (e0 << 23)) >>> 0);
    const tx = bitsView.getFloat32(0);
    const r = remPio2Large(tx, e0);
    if (r.recomputeCount > maxRecompute) maxRecompute = r.recomputeCount;
    if (r.recomputeCount > 1) recomputed++;
    if (r.chopped) chopped++;
    if (r.broke) broke++;
    for (const k of r.ks) kHistogram[k] = (kHistogram[k] ?? 0) + 1;
    if (r.jz > maxFinalJz) maxFinalJz = r.jz;
    if (r.jz < minFinalJz) minFinalJz = r.jz;
}
console.log(`walked ${(HI - LO).toLocaleString()} values in ${((Date.now() - started) / 1000).toFixed(0)} s`);
console.log(`max recompute passes: ${maxRecompute}; values that recomputed: ${recomputed}`);
console.log(`values that chopped: ${chopped}; values that broke z into 24-bit chunks: ${broke}`);
console.log(`final jz: min ${minFinalJz}, max ${maxFinalJz}`);
console.log(`terms added per recompute (k: count): ${JSON.stringify(kHistogram)}`);
