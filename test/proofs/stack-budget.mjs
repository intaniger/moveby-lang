// One-off measurement: Node's wasm stack budget, for the depth bound of `toWasm` (OQ12,
// OQ17). Not part of any gate. Run: node test/proofs/stack-budget.mjs
//
// Builds a chain of `n` functions, each `(f32) -> f32` with `locals` live f32 locals and a
// small operand height, each calling the next. Binary-searches the largest `n` that runs
// without a RangeError, for two frame widths, then solves
//
//     budget = n_i · (overhead + 4·(locals_i + height))
//
// for the per-frame overhead and the budget. The bound in `src/wasm.ts` is half the
// budget, and a function's cost is `overhead + 4·(locals + maxDepth)` in the same units.

function u32(v) {
    const out = [];
    do {
        let b = v & 0x7f;
        v >>>= 7;
        if (v !== 0) b |= 0x80;
        out.push(b);
    } while (v !== 0);
    return out;
}

function f32bytes(v) {
    const buf = new ArrayBuffer(4);
    new DataView(buf).setFloat32(0, v, true);
    return [...new Uint8Array(buf)];
}

/**
 * A chain of `n` functions. Function i stores its parameter into each of its `locals`
 * locals, calls function i+1 (or pushes 1 for the last), then adds every local to the
 * result. The locals are live, so every frame carries them.
 */
function buildChain(n, locals) {
    const bodies = [];
    for (let i = 0; i < n; i++) {
        const b = [];
        for (let j = 0; j < locals; j++) {
            b.push(0x20, ...u32(0), 0x21, ...u32(1 + j)); // local.get 0; local.set (1+j)
        }
        if (i === n - 1) {
            b.push(0x43, ...f32bytes(1)); // f32.const 1
        } else {
            b.push(0x20, ...u32(0)); // local.get 0 — the argument
            b.push(0x10, ...u32(i + 1)); // call f_{i+1}
        }
        for (let j = 0; j < locals; j++) {
            b.push(0x20, ...u32(1 + j), 0x92); // local.get (1+j); f32.add
        }
        b.push(0x0b); // end
        bodies.push(b);
    }

    const code = [];
    code.push(...u32(n));
    for (const b of bodies) {
        // One local group: `locals` extra f32 beyond the parameter.
        const body = [1, ...u32(locals), 0x7d, ...b];
        code.push(...u32(body.length), ...body);
    }

    return new Uint8Array([
        0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
        1, 6, 0x01, 0x60, 1, 0x7d, 1, 0x7d, // type: one (f32) -> f32
        3, ...u32(u32(n).length + n), ...u32(n), ...new Array(n).fill(0), // function
        7, 5, 1, 1, 0x66, 0x00, 0, // export "f"
        10, ...u32(code.length), ...code,
    ]);
}

/** Does a chain of `n` functions with `locals` run on this thread? */
function runs(n, locals) {
    const bytes = buildChain(n, locals);
    try {
        const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), {});
        instance.exports.f(1);
        return true;
    } catch (error) {
        if (error instanceof RangeError) return false;
        throw error;
    }
}

/** The largest `n` that runs: doubling, then binary search. */
function largest(locals) {
    let lo = 1;
    let hi = 2;
    while (runs(hi, locals)) {
        lo = hi;
        hi *= 2;
        if (hi > 4_000_000) throw new Error('no trap found');
    }
    while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (runs(mid, locals)) lo = mid;
        else hi = mid;
    }
    return lo;
}

const L1 = 2;
const L2 = 128;
const n1 = largest(L1);
const n2 = largest(L2);
const h = 3; // the operand height of a chain function, roughly
// n1·(ov + 4·(L1+h)) = n2·(ov + 4·(L2+h)) = budget
const c1 = 4 * (L1 + h);
const c2 = 4 * (L2 + h);
const ov = (n1 * c1 - n2 * c2) / (n2 - n1);
const budget = n1 * (ov + c1);
console.log(`node ${process.version}`);
console.log(`chain of ${L1} live locals: max depth ${n1}`);
console.log(`chain of ${L2} live locals: max depth ${n2}`);
console.log(`per-frame overhead: ${ov.toFixed(1)} bytes`);
console.log(`stack budget: ${budget.toFixed(0)} bytes (${(budget / 1024).toFixed(0)} KiB)`);
console.log(`bound (half): ${Math.floor(budget / 2)} bytes`);
console.log(`overhead in 4-byte slots: ${(ov / 4).toFixed(2)}`);
