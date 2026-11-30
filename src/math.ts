// The language's `sin`, `cos`, `exp` and `pow`, in one form both sides run.
//
// `evaluate` interprets the lists below, and `toWasm` encodes them into the module, so
// the four functions give the same bits everywhere: the engine difference of `Math.sin`
// is gone, and the module needs no imports. The algorithm is musl libc's `f32` functions
// — `sinf.c`, `cosf.c`, `expf.c`, `powf.c`, `__sindf.c`, `__cosdf.c`, `__rem_pio2f.c`,
// `__rem_pio2_large.c` — written once as a list of `f64`, `f32`, `i32` and `i64`
// operations with table loads and forward branches.
//
// Every operation is one IEEE 754 defines exactly: `+ − × ÷` on `f64`, the `f32` rounding
// (`f32.demote_f64`, and every `f32` operation rounds once through `Math.fround` here),
// compares, `floor`, `trunc`, and the integer operations on the bits. Neither side has a
// fused multiply-add. The TypeScript side calls no `Math` function but `fround`, `floor`,
// `trunc` and `sqrt` — the last only to prove that rule in a test.
//
// `__rem_pio2_large`'s `goto recompute` is unrolled, on proof. Every finite `f32` from
// 2^28·(π/2) upward — all 834,072,613 of them, the whole domain that reaches the large
// path — was walked through a port of the C (`test/proofs/rem-pio2-recompute.mjs`):
// 167,772,586 of them recompute, each once, with one more term (167,772,558 inputs) or two
// (28 inputs); the second pass always leaves `z == 0`, so the chop returns `jz` to 3; the
// "break z into 24-bit" branch never runs. The list holds the first pass and one second
// pass per term count, all with constant indices, and `test/proofs/rem-pio2-list.mts`
// finds it equal to the port, bit for bit, on every one of those inputs.
//
// musl's licence, kept with the port:
//
//     Copyright (c) 2005-2026 Rich Felker, et al.
//     Copyright (c) 2017-2018 Arm Limited.
//     Copyright (C) 1993 by Sun Microsystems, Inc.
//
//     Permission is hereby granted, free of charge, to any person obtaining a copy of
//     this software and associated documentation files (the "Software"), to deal in the
//     Software without restriction, including without limitation the rights to use,
//     copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
//     Software, and to permit persons to whom the Software is furnished to do so,
//     subject to the following conditions:
//
//     The above copyright notice and this permission notice shall be included in all
//     copies or substantial portions of the Software.
//
//     THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//     IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//     FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//     AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//     LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//     OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//     SOFTWARE.

// ── the operation list ───────────────────────────────────────────────────────────

/** The value types of the list. */
export type MathType = 'f32' | 'f64' | 'i32' | 'i64';

/** Every pure operation: one the interpreter and the encoder agree on, bit for bit. */
export type MathOpName =
    | 'f64.add' | 'f64.sub' | 'f64.mul' | 'f64.div' | 'f64.neg' | 'f64.floor' | 'f64.trunc'
    | 'f32.add' | 'f32.sub' | 'f32.mul' | 'f32.div' | 'f32.neg'
    | 'f64.eq' | 'f64.ne' | 'f64.lt' | 'f64.gt' | 'f64.le' | 'f64.ge'
    | 'f32.eq' | 'f32.ne' | 'f32.lt' | 'f32.gt' | 'f32.le' | 'f32.ge'
    | 'i32.eq' | 'i32.ne' | 'i32.lt_s' | 'i32.lt_u' | 'i32.gt_s' | 'i32.gt_u' | 'i32.le_s' | 'i32.le_u' | 'i32.ge_s' | 'i32.ge_u' | 'i32.eqz'
    | 'i64.eq' | 'i64.ne' | 'i64.lt_s' | 'i64.lt_u' | 'i64.gt_s' | 'i64.gt_u' | 'i64.le_s' | 'i64.le_u' | 'i64.ge_s' | 'i64.ge_u' | 'i64.eqz'
    | 'i32.add' | 'i32.sub' | 'i32.mul' | 'i32.and' | 'i32.or' | 'i32.xor' | 'i32.shl' | 'i32.shr_s' | 'i32.shr_u'
    | 'i64.add' | 'i64.sub' | 'i64.mul' | 'i64.and' | 'i64.or' | 'i64.xor' | 'i64.shl' | 'i64.shr_s' | 'i64.shr_u'
    | 'f64.promote_f32' | 'f32.demote_f64'
    | 'i32.trunc_sat_f64_s' | 'i64.trunc_sat_f64_u'
    | 'f64.convert_i32_s' | 'f64.convert_i32_u' | 'f64.convert_i64_u'
    | 'i64.extend_i32_u' | 'i64.extend_i32_s' | 'i32.wrap_i64'
    | 'i32.reinterpret_f32' | 'f32.reinterpret_i32' | 'i64.reinterpret_f64' | 'f64.reinterpret_i64';

/** One operation of the list: the one form both sides run. */
export type MathOp =
    | { op: 'const'; type: MathType; value: number | bigint }
    | { op: 'local.get'; index: number }
    | { op: 'local.set'; index: number }
    | { op: 'local.tee'; index: number }
    | { op: 'pure'; name: MathOpName }
    | { op: 'select'; type: MathType }
    | { op: 'if'; type: MathType | 'void'; then: MathOp[]; else: MathOp[] }
    /** Read one region at `base + scale·index + offset`; the index is an i32 on the stack. */
    | { op: 'load'; type: 'i32' | 'i64' | 'f64'; region: number; scale: number; offset: number };

/** One named region: a read-only table. */
export interface MathRegion {
    name: string;
    type: 'i32' | 'i64' | 'f64';
    /** The elements, exactly as the module's data segment holds the bytes. */
    data: Int32Array | BigUint64Array | Float64Array;
    /** The region's byte width, for the module's data segment. */
    get bytes(): number;
}

/**
 * One math function: its parameters, its locals (the parameters first), and the
 * operations. The list runs on one stack; the value it leaves is the result.
 */
export interface MathFunction {
    params: MathType[];
    result: MathType;
    locals: MathType[];
    ops: MathOp[];
}

// ── the tables ───────────────────────────────────────────────────────────────────

const regionBytes = (elements: number, type: 'i32' | 'i64' | 'f64'): number =>
    elements * (type === 'i32' ? 4 : 8);

/**
 * musl's `ipio2`: 2/π in 24-bit chunks, the first 64 entries. The `f32` domain needs
 * `jv + 3` of them with `jv ≤ 4`, so 64 covers it many times over.
 */
const ipio2 = new Int32Array(
    (
        'A2F983 6E4E44 1529FC 2757D1 F534DD C0DB62 95993C 439041 FE5163 ABDEBB C561B7 246E3A ' +
        '424DD2 E00649 2EEA09 D1921C FE1DEB 1CB129 A73EE8 8235F5 2EBB44 84E99C 7026B4 5F7E41 ' +
        '3991D6 398353 39F49C 845F8B BDF928 3B1FF8 97FFDE 05980F EF2F11 8B5A0A 6D1F6D 367ECF ' +
        '27CB09 B74F46 3F669E 5FEA2D 7527BA C7EBE5 F17B3D 0739F7 8A5292 EA6BFB 5FB11F 8D5D08 ' +
        '560330 46FC7B 6BABF0 CFBC20 9AF436 1DA9E3 91615E E61B08 659985 5F14A0 68408D FFD880 ' +
        '4D7327 310606 1556CA 73A8C9'
    )
        .split(/\s+/)
        .map((hex) => Number.parseInt(hex, 16)),
);
if (ipio2.length !== 64 || ipio2[0] !== 0xa2f983) {
    throw new Error(`the ipio2 table is wrong: ${ipio2.length} entries`);
}

/** The number of `f32` table entries `exp2f` uses: 2^EXP2F_TABLE_BITS. */
const EXP2F_N = 32;

/**
 * musl's `__exp2f_data.tab`: `uint(2^(i/N)) - (i << 52-BITS)`, the bits of `2^(k/N)` for
 * an integer `k`, shorn of its top bits, so adding `k << 47` back gives the double.
 */
const exp2fTab = new BigUint64Array([
    0x3ff0000000000000n, 0x3fefd9b0d3158574n, 0x3fefb5586cf9890fn, 0x3fef9301d0125b51n,
    0x3fef72b83c7d517bn, 0x3fef54873168b9aan, 0x3fef387a6e756238n, 0x3fef1e9df51fdee1n,
    0x3fef06fe0a31b715n, 0x3feef1a7373aa9cbn, 0x3feedea64c123422n, 0x3feece086061892dn,
    0x3feebfdad5362a27n, 0x3feeb42b569d4f82n, 0x3feeab07dd485429n, 0x3feea47eb03a5585n,
    0x3feea09e667f3bcdn, 0x3fee9f75e8ec5f74n, 0x3feea11473eb0187n, 0x3feea589994cce13n,
    0x3feeace5422aa0dbn, 0x3feeb737b0cdc5e5n, 0x3feec49182a3f090n, 0x3feed503b23e255dn,
    0x3feee89f995ad3adn, 0x3feeff76f2fb5e47n, 0x3fef199bdd85529cn, 0x3fef3720dcef9069n,
    0x3fef5818dcfba487n, 0x3fef7c97337b9b5fn, 0x3fefa4afa2a490dan, 0x3fefd0765b6e4540n,
]);

const f64Words = new DataView(new ArrayBuffer(8));

/** An f64 from its two 32-bit words, high first — musl's comment form. */
function f64w(hi: number, lo: number): number {
    f64Words.setUint32(0, hi >>> 0);
    f64Words.setUint32(4, lo >>> 0);
    return f64Words.getFloat64(0); // big-endian: the high word first
}

/** An f64 from a C hex-float literal like `0x1.921fb6p-1`, exactly. */
function hexf64(text: string): number {
    const m = /^([+-]?)0x([0-9a-f]+)(?:\.([0-9a-f]*))?p([+-]?\d+)$/i.exec(text);
    if (m === null) throw new Error(`bad hex float: ${text}`);
    const int = BigInt('0x' + m[2]);
    const frac = m[3] ? BigInt('0x' + m[3]) : 0n;
    const digits = m[3]?.length ?? 0;
    const mantissa = (int << BigInt(4 * digits)) + frac;
    // C literals for f64 carry at most 52 fraction bits, so `Number` is exact here, and
    // a power of two scales exactly.
    const power = Number(m[4]) - 4 * digits;
    const scale =
        power >= 0 ? Number(1n << BigInt(power)) : 1 / Number(1n << BigInt(-power));
    return (m[1] === '-' ? -1 : 1) * Number(mantissa) * scale;
}

/** An f32 from a C hex-float literal with an `f` suffix, exactly. */
function hexf32(text: string): number {
    return Math.fround(hexf64(text.replace(/f$/, '')));
}

// musl's `__powf_log2_data.tab`: 16 interleaved (invc, logc) pairs, and its poly.
const powfLog2 = new Float64Array(32);
{
    const rows = [
        ['0x1.661ec79f8f3bep+0', '-0x1.efec65b963019p-2'],
        ['0x1.571ed4aaf883dp+0', '-0x1.b0b6832d4fca4p-2'],
        ['0x1.49539f0f010bp+0', '-0x1.7418b0a1fb77bp-2'],
        ['0x1.3c995b0b80385p+0', '-0x1.39de91a6dcf7bp-2'],
        ['0x1.30d190c8864a5p+0', '-0x1.01d9bf3f2b631p-2'],
        ['0x1.25e227b0b8eap+0', '-0x1.97c1d1b3b7afp-3'],
        ['0x1.1bb4a4a1a343fp+0', '-0x1.2f9e393af3c9fp-3'],
        ['0x1.12358f08ae5bap+0', '-0x1.960cbbf788d5cp-4'],
        ['0x1.0953f419900a7p+0', '-0x1.a6f9db6475fcep-5'],
        ['0x1p+0', '0x0p+0'],
        ['0x1.e608cfd9a47acp-1', '0x1.338ca9f24f53dp-4'],
        ['0x1.ca4b31f026aap-1', '0x1.476a9543891bap-3'],
        ['0x1.b2036576afce6p-1', '0x1.e840b4ac4e4d2p-3'],
        ['0x1.9c2d163a1aa2dp-1', '0x1.40645f0c6651cp-2'],
        ['0x1.886e6037841edp-1', '0x1.88e9c2c1b9ff8p-2'],
        ['0x1.767dcf5534862p-1', '0x1.ce0a44eb17bccp-2'],
    ];
    rows.forEach(([invc, logc], i) => {
        powfLog2[2 * i] = hexf64(invc);
        powfLog2[2 * i + 1] = hexf64(logc);
    });
}

/** Every region, in index order: the read-only tables the loads name. */
export const MATH_REGIONS: MathRegion[] = [
    {
        name: 'ipio2',
        type: 'i32',
        data: ipio2,
        get bytes() {
            return regionBytes(ipio2.length, 'i32');
        },
    },
    {
        name: 'exp2f.tab',
        type: 'i64',
        data: exp2fTab,
        get bytes() {
            return regionBytes(exp2fTab.length, 'i64');
        },
    },
    {
        name: 'powf.log2',
        type: 'f64',
        data: powfLog2,
        get bytes() {
            return regionBytes(powfLog2.length, 'f64');
        },
    },
];

/** The region indices, as the load ops carry them. */
const R_IPIO2 = 0;
const R_EXP2F = 1;
const R_POWF = 2;

/** musl's `__powf_log2_data.poly`, with POWF_SCALE = 1. */
const POWF_POLY = [
    hexf64('0x1.27616c9496e0bp-2'),
    hexf64('-0x1.71969a075c67ap-2'),
    hexf64('0x1.ec70a6ca7baddp-2'),
    hexf64('-0x1.7154748bef6c8p-1'),
    hexf64('0x1.71547652ab82bp+0'),
];

/** musl's `__exp2f_data`: the shared constants of `expf` and `powf`. */
const EXP2F_SHIFT = hexf64('0x1.8p+52');
const EXP2F_SHIFT_SCALED = hexf64('0x1.8p+52') / EXP2F_N;
const EXP2F_INVLN2_SCALED = hexf64('0x1.71547652b82fep+0') * EXP2F_N;
const EXP2F_POLY = [
    hexf64('0x1.c6af84b912394p-5'),
    hexf64('0x1.ebfce50fac4f3p-3'),
    hexf64('0x1.62e42ff0c52d6p-1'),
];
const EXP2F_POLY_SCALED = [
    hexf64('0x1.c6af84b912394p-5') / EXP2F_N / EXP2F_N / EXP2F_N,
    hexf64('0x1.ebfce50fac4f3p-3') / EXP2F_N / EXP2F_N,
    hexf64('0x1.62e42ff0c52d6p-1') / EXP2F_N,
];

// musl's sinf/cosf quadrant constants, and the `__rem_pio2f` medium path's.
const S1PIO2 = f64w(0x3ff921fb, 0x54442d18);
const S2PIO2 = f64w(0x400921fb, 0x54442d18);
const S3PIO2 = f64w(0x4012d97c, 0x7f3321d2);
const S4PIO2 = f64w(0x401921fb, 0x54442d18);
const INVSPIO2 = f64w(0x3fe45f30, 0x6dc9c883);
const TOINT = hexf64('0x1.8p+52'); // 1.5/DBL_EPSILON
const PIO2_1 = f64w(0x3ff921fb, 0x50000000);
const PIO2_1T = f64w(0x3e5110b4, 0x611a6263);
const PIO4 = hexf64('0x1.921fb6p-1');
const TWO24 = 16777216;
const TWO_M24 = 5.960464477539063e-8; // 2^-24

// musl's `PIo2`: π/2 in 24-bit chunks, the first four terms the sum needs.
const PIO2_0 = 1.57079625129699707031e00;
const PIO2_1V = 7.54978941586159635335e-08;
const PIO2_2V = 5.39030252995776476554e-15;
const PIO2_3V = 3.28200341580791294123e-22;

// ── the builder ──────────────────────────────────────────────────────────────────

/** The result type of one pure operation. */
function resultTypeOf(name: MathOpName): MathType {
    // A comparison gives an i32 flag, whatever its operands are.
    if (/\.(eqz?|ne|[lg][te](_[su])?)$/.test(name)) return 'i32';
    if (name.startsWith('f64.')) return 'f64';
    if (name.startsWith('f32.')) return 'f32';
    if (name.startsWith('i64.')) return 'i64';
    if (name.startsWith('i32.')) return 'i32';
    switch (name) {
        case 'f64.convert_i32_s':
        case 'f64.convert_i32_u':
        case 'f64.convert_i64_u':
        case 'f64.reinterpret_i64':
            return 'f64';
        case 'f32.reinterpret_i32':
            return 'f32';
        case 'i32.trunc_sat_f64_s':
        case 'i32.wrap_i64':
        case 'i32.reinterpret_f32':
            return 'i32';
        case 'i64.trunc_sat_f64_u':
        case 'i64.extend_i32_u':
        case 'i64.extend_i32_s':
        case 'i64.reinterpret_f64':
            return 'i64';
        default:
            throw new Error(`unknown op ${name}`);
    }
}

/**
 * Builds one function's list: every value lives in a local, every operation reads its
 * operands from locals and writes its result to a fresh one. Branches build their arms
 * as sub-lists that leave one value (or nothing, for `void`).
 */
class Builder {
    ops: MathOp[] = [];
    locals: MathType[];

    constructor(params: MathType[]) {
        this.locals = params.slice();
    }

    /** A fresh local of `type`, and its index. */
    fresh(type: MathType): number {
        this.locals.push(type);
        return this.locals.length - 1;
    }

    /** Copy one local's value into another. */
    set(target: number, value: number): void {
        this.ops.push({ op: 'local.get', index: value }, { op: 'local.set', index: target });
    }

    f64c(value: number): number {
        const out = this.fresh('f64');
        this.ops.push({ op: 'const', type: 'f64', value });
        this.ops.push({ op: 'local.set', index: out });
        return out;
    }

    f32c(value: number): number {
        const out = this.fresh('f32');
        this.ops.push({ op: 'const', type: 'f32', value: Math.fround(value) });
        this.ops.push({ op: 'local.set', index: out });
        return out;
    }

    i32c(value: number): number {
        const out = this.fresh('i32');
        this.ops.push({ op: 'const', type: 'i32', value: value | 0 });
        this.ops.push({ op: 'local.set', index: out });
        return out;
    }

    i64c(value: bigint): number {
        const out = this.fresh('i64');
        this.ops.push({ op: 'const', type: 'i64', value: value & ((1n << 64n) - 1n) });
        this.ops.push({ op: 'local.set', index: out });
        return out;
    }

    /** One pure operation over locals, its result in a fresh local. */
    pure(name: MathOpName, ...args: number[]): number {
        for (const arg of args) this.ops.push({ op: 'local.get', index: arg });
        this.ops.push({ op: 'pure', name });
        const out = this.fresh(resultTypeOf(name));
        this.ops.push({ op: 'local.set', index: out });
        return out;
    }

    /** One select: `cond` picks `a`, else `b`. */
    select(type: MathType, a: number, b: number, cond: number): number {
        this.ops.push({ op: 'local.get', index: a }, { op: 'local.get', index: b }, {
            op: 'local.get',
            index: cond,
        }, { op: 'select', type });
        const out = this.fresh(type);
        this.ops.push({ op: 'local.set', index: out });
        return out;
    }

    /** Read one region at `base + scale·index + offset`. */
    load(type: 'i32' | 'i64' | 'f64', region: number, scale: number, offset: number, index: number): number {
        this.ops.push({ op: 'local.get', index });
        this.ops.push({ op: 'load', type, region, scale, offset });
        const out = this.fresh(type === 'i32' ? 'i32' : type === 'i64' ? 'i64' : 'f64');
        this.ops.push({ op: 'local.set', index: out });
        return out;
    }

    /**
     * One branch. Each arm builds a sub-list that leaves one value of `type`; a `void`
     * branch's arms leave nothing. The branch's own value, when there is one, is a new
     * local the arms' value flows into.
     */
    branch(
        cond: number,
        type: 'void',
        thenArm?: (b: Builder) => void,
        elseArm?: (b: Builder) => void,
    ): void;
    branch(
        cond: number,
        type: MathType,
        thenArm?: (b: Builder) => number,
        elseArm?: (b: Builder) => number,
    ): number;
    branch(
        cond: number,
        type: MathType | 'void',
        thenArm?: (b: Builder) => number | void,
        elseArm?: (b: Builder) => number | void,
    ): number | undefined {
        const buildArm = (arm?: (b: Builder) => number | void): MathOp[] => {
            const saved = this.ops;
            this.ops = [];
            const value = arm?.(this);
            const list = this.ops;
            this.ops = saved;
            if (value !== undefined) list.push({ op: 'local.get', index: value });
            return list;
        };
        this.ops.push({ op: 'local.get', index: cond });
        const thenOps = buildArm(thenArm);
        const elseOps = buildArm(elseArm);
        this.ops.push({ op: 'if', type, then: thenOps, else: elseOps });
        if (type === 'void') return undefined;
        const out = this.fresh(type);
        this.ops.push({ op: 'local.set', index: out });
        return out;
    }
}

/** Build one function from its construction; the value `build` returns is the result. */
function define(
    params: MathType[],
    result: MathType,
    build: (b: Builder) => number,
): MathFunction {
    const b = new Builder(params);
    const value = build(b);
    b.ops.push({ op: 'local.get', index: value });
    return { params, result, locals: b.locals, ops: b.ops };
}

// ── the interpreter ──────────────────────────────────────────────────────────────

const I64_MASK = (1n << 64n) - 1n;
const I64_SIGN = 1n << 63n;
const fround = Math.fround;
const reinterpret = new DataView(new ArrayBuffer(8));

/** An i64 in unsigned form. */
const u64 = (v: bigint): bigint => v & I64_MASK;
/** An i64 in signed form. */
const s64 = (v: bigint): bigint => (v & I64_SIGN) !== 0n ? v - (1n << 64n) : v;

/** A float comparison: `false` for NaN, `true` only where IEEE says so. */
function compare(op: string, a: number, b: number): number {
    switch (op) {
        case 'eq': return a === b ? 1 : 0;
        case 'ne': return a !== b ? 1 : 0;
        case 'lt': return a < b ? 1 : 0;
        case 'gt': return a > b ? 1 : 0;
        case 'le': return a <= b ? 1 : 0;
        case 'ge': return a >= b ? 1 : 0;
        default: throw new Error(`unknown compare ${op}`);
    }
}

/** The f64 and f32 operation suffixes the families handle; the conversions fall through. */
const FLOAT_OPS = new Set(['add', 'sub', 'mul', 'div', 'neg', 'floor', 'trunc', 'eq', 'ne', 'lt', 'gt', 'le', 'ge']);
/** The i32 and i64 operation suffixes the families handle. */
const INTEGER_OPS = new Set([
    'add', 'sub', 'mul', 'and', 'or', 'xor', 'shl', 'shr_s', 'shr_u', 'eq', 'ne', 'eqz',
    'lt_s', 'lt_u', 'gt_s', 'gt_u', 'le_s', 'le_u', 'ge_s', 'ge_u',
]);

/** One pure operation over the stack's top values. */
function pureOp(name: MathOpName, stack: (number | bigint)[]): void {
    const dot = name.indexOf('.');
    const family = name.slice(0, dot);
    const op = name.slice(dot + 1);
    if (family === 'f64' && FLOAT_OPS.has(op)) {
        if (op === 'neg') {
            stack.push(-(stack.pop()! as number));
            return;
        }
        if (op === 'floor') {
            stack.push(Math.floor(stack.pop()! as number));
            return;
        }
        if (op === 'trunc') {
            stack.push(Math.trunc(stack.pop()! as number));
            return;
        }
        const b = stack.pop()! as number;
        const a = stack.pop()! as number;
        if (op === 'add') stack.push(a + b);
        else if (op === 'sub') stack.push(a - b);
        else if (op === 'mul') stack.push(a * b);
        else if (op === 'div') stack.push(a / b);
        else stack.push(compare(op, a, b));
        return;
    }
    if (family === 'f32' && FLOAT_OPS.has(op)) {
        if (op === 'neg') {
            stack.push(-(stack.pop()! as number));
            return;
        }
        // One f64 operation and one rounding give the f32 result (Figueroa 1995), so the
        // interpreter computes in f64 and rounds once through `fround`.
        const b = stack.pop()! as number;
        const a = stack.pop()! as number;
        if (op === 'add') stack.push(fround(a + b));
        else if (op === 'sub') stack.push(fround(a - b));
        else if (op === 'mul') stack.push(fround(a * b));
        else if (op === 'div') stack.push(fround(a / b));
        else stack.push(compare(op, a, b));
        return;
    }
    if (family === 'i64' && INTEGER_OPS.has(op)) {
        if (op === 'eqz') {
            stack.push((stack.pop()! as bigint) === 0n ? 1 : 0);
            return;
        }
        const b = stack.pop()! as bigint;
        const a = stack.pop()! as bigint;
        switch (op) {
            case 'add': stack.push(u64(a + b)); return;
            case 'sub': stack.push(u64(a - b)); return;
            case 'mul': stack.push(u64(a * b)); return;
            case 'and': stack.push(a & b); return;
            case 'or': stack.push(a | b); return;
            case 'xor': stack.push(a ^ b); return;
            case 'shl': stack.push(u64(a << (b & 63n))); return;
            case 'shr_u': stack.push(a >> (b & 63n)); return;
            case 'shr_s': stack.push(u64(s64(a) >> (b & 63n))); return;
            case 'eq': stack.push(a === b ? 1 : 0); return;
            case 'ne': stack.push(a !== b ? 1 : 0); return;
            case 'lt_s': stack.push(s64(a) < s64(b) ? 1 : 0); return;
            case 'lt_u': stack.push(a < b ? 1 : 0); return;
            case 'gt_s': stack.push(s64(a) > s64(b) ? 1 : 0); return;
            case 'gt_u': stack.push(a > b ? 1 : 0); return;
            case 'le_s': stack.push(s64(a) <= s64(b) ? 1 : 0); return;
            case 'le_u': stack.push(a <= b ? 1 : 0); return;
            case 'ge_s': stack.push(s64(a) >= s64(b) ? 1 : 0); return;
            case 'ge_u': stack.push(a >= b ? 1 : 0); return;
            default: throw new Error(`unknown i64 op ${op}`);
        }
    }
    if (family === 'i32' && INTEGER_OPS.has(op)) {
        if (op === 'eqz') {
            stack.push((stack.pop()! as number) === 0 ? 1 : 0);
            return;
        }
        const b = stack.pop()! as number;
        const a = stack.pop()! as number;
        switch (op) {
            case 'add': stack.push((a + b) | 0); return;
            case 'sub': stack.push((a - b) | 0); return;
            case 'mul':
                // A BigInt multiply, so no `Math` call: the product of two i32 values
                // can pass 2^53, where the f64 multiply would lose bits.
                stack.push(Number((BigInt(a) * BigInt(b)) & 0xffffffffn) | 0);
                return;
            case 'and': stack.push(a & b); return;
            case 'or': stack.push(a | b); return;
            case 'xor': stack.push(a ^ b); return;
            // The shift count is masked, as WebAssembly masks it.
            case 'shl': stack.push((a << (b & 31)) | 0); return;
            case 'shr_s': stack.push(a >> (b & 31)); return;
            case 'shr_u': stack.push((a >>> (b & 31)) | 0); return;
            case 'eq': stack.push(a === b ? 1 : 0); return;
            case 'ne': stack.push(a !== b ? 1 : 0); return;
            case 'lt_s': stack.push(a < b ? 1 : 0); return;
            case 'lt_u': stack.push((a >>> 0) < (b >>> 0) ? 1 : 0); return;
            case 'gt_s': stack.push(a > b ? 1 : 0); return;
            case 'gt_u': stack.push((a >>> 0) > (b >>> 0) ? 1 : 0); return;
            case 'le_s': stack.push(a <= b ? 1 : 0); return;
            case 'le_u': stack.push((a >>> 0) <= (b >>> 0) ? 1 : 0); return;
            case 'ge_s': stack.push(a >= b ? 1 : 0); return;
            case 'ge_u': stack.push((a >>> 0) >= (b >>> 0) ? 1 : 0); return;
            default: throw new Error(`unknown i32 op ${op}`);
        }
    }
    // The conversions and reinterpretations.
    const value = stack.pop()!;
    switch (name) {
        case 'f64.promote_f32':
            stack.push(value as number);
            return;
        case 'f32.demote_f64':
            stack.push(fround(value as number));
            return;
        case 'i32.trunc_sat_f64_s': {
            const v = value as number;
            if (Number.isNaN(v)) stack.push(0);
            else if (v >= 2147483647) stack.push(2147483647);
            else if (v <= -2147483648) stack.push(-2147483648);
            else stack.push(Math.trunc(v) | 0);
            return;
        }
        case 'i64.trunc_sat_f64_u': {
            const v = value as number;
            if (Number.isNaN(v) || v <= 0) stack.push(0n);
            else if (v >= 18446744073709551616) stack.push(I64_MASK);
            else stack.push(BigInt(Math.trunc(v)));
            return;
        }
        case 'f64.convert_i32_s':
            stack.push(value as number);
            return;
        case 'f64.convert_i32_u':
            stack.push((value as number) >>> 0);
            return;
        case 'f64.convert_i64_u':
            stack.push(Number(value as bigint));
            return;
        case 'i64.extend_i32_u':
            stack.push(BigInt((value as number) >>> 0));
            return;
        case 'i64.extend_i32_s':
            stack.push(u64(BigInt(value as number)));
            return;
        case 'i32.wrap_i64':
            stack.push(Number((value as bigint) & 0xffffffffn) | 0);
            return;
        case 'i32.reinterpret_f32':
            reinterpret.setFloat32(0, value as number, true);
            stack.push(reinterpret.getInt32(0, true));
            return;
        case 'f32.reinterpret_i32':
            reinterpret.setInt32(0, value as number, true);
            stack.push(reinterpret.getFloat32(0, true));
            return;
        case 'i64.reinterpret_f64':
            reinterpret.setFloat64(0, value as number, true);
            stack.push(reinterpret.getBigUint64(0, true));
            return;
        case 'f64.reinterpret_i64':
            reinterpret.setBigUint64(0, value as bigint, true);
            stack.push(reinterpret.getFloat64(0, true));
            return;
        default:
            throw new Error(`unknown op ${name}`);
    }
}

const REGION_DATA = MATH_REGIONS.map((region) => region.data);

/** Run one function's operations on one stack. */
function runOps(
    ops: readonly MathOp[],
    locals: (number | bigint)[],
    stack: (number | bigint)[],
): void {
    for (const instr of ops) {
        switch (instr.op) {
            case 'const':
                stack.push(instr.value);
                break;
            case 'local.get':
                stack.push(locals[instr.index]);
                break;
            case 'local.set':
                locals[instr.index] = stack.pop()!;
                break;
            case 'local.tee':
                locals[instr.index] = stack[stack.length - 1];
                break;
            case 'load': {
                const index = stack.pop()! as number;
                const data = REGION_DATA[instr.region] as ArrayLike<number | bigint> & {
                    [i: number]: number | bigint | undefined;
                };
                // The address: base + scale·index + offset, as one flat element index.
                const element =
                    index * (instr.scale / (instr.type === 'i32' ? 4 : 8)) +
                    (instr.offset / (instr.type === 'i32' ? 4 : 8));
                stack.push((data[element] as number | bigint | undefined) ?? 0);
                break;
            }
            case 'select': {
                const cond = stack.pop()! as number;
                const b = stack.pop()!;
                const a = stack.pop()!;
                stack.push(cond !== 0 ? a : b);
                break;
            }
            case 'if': {
                const cond = stack.pop()! as number;
                runOps(cond !== 0 ? instr.then : instr.else, locals, stack);
                break;
            }
            case 'pure':
                pureOp(instr.name, stack);
                break;
        }
    }
}

/** Run one function with its arguments, and return the value it leaves. */
export function runMath(fn: MathFunction, args: readonly (number | bigint)[]): number {
    const locals: (number | bigint)[] = fn.locals.map((type) => (type === 'i64' ? 0n : 0));
    for (let i = 0; i < args.length; i++) locals[i] = args[i];
    const stack: (number | bigint)[] = [];
    runOps(fn.ops, locals, stack);
    return stack[stack.length - 1] as number;
}

// ── the kernels, as builder helpers ──────────────────────────────────────────────

/** `__sindf(x)`, the polynomial on the reduced argument, in `f32` at the end. */
function sindfKernel(b: Builder, xd: number): number {
    // S1..S4: |sin(x)/x − s(x)| < 2^-37.5.
    const S1 = -0.166666666416265235595;
    const S2 = 0.0083333293858894631756;
    const S3 = -0.000198393348360966317347;
    const S4 = 0.0000027183114939898219064;
    const z = b.pure('f64.mul', xd, xd);
    const w = b.pure('f64.mul', z, z);
    const r = b.pure('f64.add', b.f64c(S3), b.pure('f64.mul', z, b.f64c(S4)));
    const s = b.pure('f64.mul', z, xd);
    const inner = b.pure('f64.add', b.f64c(S1), b.pure('f64.mul', z, b.f64c(S2)));
    const left = b.pure('f64.add', xd, b.pure('f64.mul', s, inner));
    const right = b.pure('f64.mul', b.pure('f64.mul', s, w), r);
    return b.pure('f32.demote_f64', b.pure('f64.add', left, right));
}

/** `__cosdf(x)`, the polynomial on the reduced argument, in `f32` at the end. */
function cosdfKernel(b: Builder, xd: number): number {
    // C0..C3: |cos(x) − c(x)| < 2^-34.1.
    const C0 = -0.499999997251031003120;
    const C1 = 0.0416666233237390631894;
    const C2 = -0.00138867637746099294692;
    const C3 = 0.0000243904487962774090654;
    const z = b.pure('f64.mul', xd, xd);
    const w = b.pure('f64.mul', z, z);
    const r = b.pure('f64.add', b.f64c(C2), b.pure('f64.mul', z, b.f64c(C3)));
    const one = b.pure('f64.add', b.f64c(1.0), b.pure('f64.mul', z, b.f64c(C0)));
    const two = b.pure('f64.mul', w, b.f64c(C1));
    const three = b.pure('f64.mul', b.pure('f64.mul', w, z), r);
    return b.pure('f32.demote_f64', b.pure('f64.add', b.pure('f64.add', one, two), three));
}

/** `2^e` as an exact f64, built from its bits: `e` is an i32 local well inside range. */
function pow2(b: Builder, e: number): number {
    const biased = b.pure('i32.add', e, b.i32c(1023));
    const wide = b.pure('i64.extend_i32_u', biased);
    const bits = b.pure('i64.shl', wide, b.i64c(52n));
    return b.pure('f64.reinterpret_i64', bits);
}

/** The most terms one recompute adds, over every large-path input (`test/proofs`). */
const MAX_K = 2;

/** One pass of `__rem_pio2_large` from its `recompute:` label, for one fixed `jz`. */
interface ReductionPass {
    /** The quadrant count so far, an i32. */
    n: number;
    /** musl's `ih`: 0, 1 or 2, an i32. */
    ih: number;
    /** The chunks `iq[0 .. jz)` after the 1−q fix: `iq[0]` is the lowest. */
    iq: number[];
    /** The fraction `z` after the 1−q fix, an f64. */
    z: number;
}

/**
 * Everything musl runs from `recompute:` to the recompute check, for the terms
 * `q[0 .. jz]`: the distill, the quadrant bits and the 1−q fix. Every index is a constant,
 * because `jz` is one.
 */
function reductionPass(b: Builder, q: readonly number[], jz: number, q0: number): ReductionPass {
    // The distill: jz iterations, z starts at q[jz].
    const iq: number[] = [];
    let z = q[jz];
    for (let i = 0, j = jz; j > 0; i++, j--) {
        const scaled = b.pure('f64.mul', b.f64c(TWO_M24), z);
        const fw = b.pure('f64.trunc', scaled);
        const product = b.pure('f64.mul', b.f64c(TWO24), fw);
        iq.push(b.pure('i32.trunc_sat_f64_s', b.pure('f64.sub', z, product)));
        z = b.pure('f64.add', q[j - 1], fw);
    }

    // z = scalbn(z, q0); z -= 8·floor(z·0.125); n = trunc(z); z -= n.
    const shifted = b.pure('f64.mul', z, pow2(b, q0));
    const eighths = b.pure('f64.mul', b.f64c(8.0), b.pure('f64.floor', b.pure('f64.mul', shifted, b.f64c(0.125))));
    const trimmed = b.pure('f64.sub', shifted, eighths);
    const n = b.pure('i32.trunc_sat_f64_s', trimmed);
    const zc = b.pure('f64.sub', trimmed, b.pure('f64.convert_i32_s', n));

    // The quadrant bits: ih, and the 1−q fix it asks for. The top chunk is iq[jz − 1].
    const top = iq[jz - 1];
    const q0pos = b.pure('i32.gt_s', q0, b.i32c(0));
    const q0zero = b.pure('i32.eq', q0, b.i32c(0));
    const zHalf = b.pure('f64.ge', zc, b.f64c(0.5));
    // ih = q0 > 0 ? top >> (23−q0) after the trim : q0 == 0 ? top >> 23 : z ≥ 0.5 ? 2 : 0
    const shiftA = b.pure('i32.sub', b.i32c(24), q0);
    const iA = b.pure('i32.shr_u', top, shiftA);
    const nA = b.pure('i32.add', n, iA);
    const topA = b.pure('i32.sub', top, b.pure('i32.shl', iA, shiftA));
    const ihA = b.pure('i32.shr_u', topA, b.pure('i32.sub', b.i32c(23), q0));
    const ih0 = b.pure('i32.shr_u', top, b.i32c(23));
    const ih = b.branch(q0pos, 'i32', () => ihA, () =>
        b.branch(q0zero, 'i32', () => ih0, () =>
            b.branch(zHalf, 'i32', () => b.i32c(2), () => b.i32c(0)))!,
    )!;
    // With q0 > 0, n and the top chunk take their trimmed values before ih decides.
    const n1 = b.branch(q0pos, 'i32', () => nA, () => n)!;
    const top1 = b.branch(q0pos, 'i32', () => topA, () => top)!;

    const ihPos = b.pure('i32.gt_s', ih, b.i32c(0));

    // if (ih > 0): n += 1; compute 1−q; ih == 2 also turns z into 1−z (− 2^q0 on carry).
    const n2 = b.branch(
        ihPos,
        'i32',
        () => b.pure('i32.add', n1, b.i32c(1)),
        () => n1,
    )!;
    // The carry: every iq[i] becomes 0x1000000 − iq[i] at the first non-zero, then
    // 0xffffff − iq[i]. The final z fix needs to know whether every chunk was zero.
    const iqFixed: number[] = [];
    let carryHappened = b.i32c(0);
    for (let i = 0; i < jz; i++) {
        const raw = i === jz - 1 ? top1 : iq[i];
        const notZero = b.pure('i32.ne', raw, b.i32c(0));
        const hadCarry = carryHappened;
        const thisCarry = b.branch(
            hadCarry,
            'i32',
            () => b.i32c(1),
            () => b.select('i32', b.i32c(1), b.i32c(0), notZero),
        )!;
        const fixed = b.branch(
            hadCarry,
            'i32',
            () => b.pure('i32.sub', b.i32c(0xffffff), raw),
            () => b.select('i32', b.pure('i32.sub', b.i32c(0x1000000), raw), raw, notZero),
        )!;
        // The rare q0 masks of the carried top chunk. q0 is 1 or 2 when it is positive.
        const masked = b.branch(
            q0pos,
            'i32',
            () => {
                const q0is1 = b.pure('i32.eq', q0, b.i32c(1));
                return b.branch(
                    q0is1,
                    'i32',
                    () => b.pure('i32.and', fixed, b.i32c(0x7fffff)),
                    () => b.pure('i32.and', fixed, b.i32c(0x3fffff)),
                )!;
            },
            () => fixed,
        )!;
        const applied = b.branch(ihPos, 'i32', () => (i === jz - 1 ? masked : fixed), () => raw)!;
        iqFixed.push(applied);
        carryHappened = thisCarry;
    }
    // ih == 2 turns z into 1 − z, minus 2^q0 when the carry ran to the top.
    const ihIs2 = b.pure('i32.eq', ih, b.i32c(2));
    const oneMinusZ = b.pure('f64.sub', b.f64c(1.0), zc);
    const zFixed = b.branch(
        ihPos,
        'f64',
        () =>
            b.branch(
                ihIs2,
                'f64',
                () =>
                    b.branch(
                        carryHappened,
                        'f64',
                        () => b.pure('f64.sub', oneMinusZ, pow2(b, q0)),
                        () => oneMinusZ,
                    )!,
                () => zc,
            )!,
        () => zc,
    )!;
    return { n: n2, ih, iq: iqFixed, z: zFixed };
}

/**
 * The end of `__rem_pio2_large` for `jz = 3`: the four chunks as floating values, the
 * `fq` sums with `PIo2`, and `y`, negated when `ih > 0`. Sets `nOut` to `n & 7`.
 */
function reductionTail(
    b: Builder,
    chunks: readonly number[],
    q0: number,
    ih: number,
    n: number,
    nOut: number,
    yOut: number,
): void {
    // q[i] = 2^(q0 − 24·(3−i)) · iq[i]: the chunks as floating values.
    const qf: number[] = [];
    for (let i = 0; i <= 3; i++) {
        const exponent = b.pure('i32.sub', q0, b.i32c(24 * (3 - i)));
        qf.push(b.pure('f64.mul', pow2(b, exponent), b.pure('f64.convert_i32_u', chunks[i])));
    }

    // fq[m] = Σ_{k ≤ min(3, 3−i)} PIo2[k]·q[i+k], for i = 3 down to 0, in k order.
    const fq: number[] = [];
    for (let i = 3; i >= 0; i--) {
        let sum = b.f64c(0.0);
        for (let k = 0; k <= 3 && k <= 3 - i; k++) {
            sum = b.pure('f64.add', sum, b.pure('f64.mul', b.f64c([PIO2_0, PIO2_1V, PIO2_2V, PIO2_3V][k]), qf[i + k]));
        }
        fq.push(sum);
    }

    // y = fq[3] + fq[2] + fq[1] + fq[0], in that order, negated when ih > 0 — the C's
    // `y[0] = ih==0 ? fw : -fw`, the sign side of the 1−q trick — and n & 7. The
    // addition order is the C loop's: the most significant chunk first, and every
    // addition rounds.
    let yPositive = b.f64c(0.0);
    for (let m = 3; m >= 0; m--) {
        yPositive = b.pure('f64.add', yPositive, fq[m]);
    }
    const ihPos = b.pure('i32.gt_s', ih, b.i32c(0));
    const y = b.branch(ihPos, 'f64', () => b.pure('f64.neg', yPositive), () => yPositive)!;
    b.set(nOut, b.pure('i32.and', n, b.i32c(7)));
    b.set(yOut, y);
}

/**
 * `__rem_pio2_large(tx, e0)` for `nx = 1, prec = 0`: the reduction of the scaled input,
 * with its `goto recompute` unrolled. `test/proofs/rem-pio2-recompute.mjs` walks every
 * input of the large path through a port of the C: the first pass leaves `z = 0` on
 * 167,772,586 of them, each of those recomputes once with `k ≤ MAX_K` more terms, and the
 * second pass always leaves `z = 0` again, so musl chops back to `jz = 3`. The 24-bit break
 * never runs. So the list holds the first pass, then one second pass per `k`, each with
 * constant indices. `test/proofs/rem-pio2-list.mts` holds this list against the port on
 * every one of those inputs. Sets `nOut` (i32) and `yOut` (f64).
 */
function remPio2Large(b: Builder, tx: number, e0: number, nOut: number, yOut: number): void {
    // jv = max(0, (e0-3)/24): a compare chain, because integer division can trap.
    const em3 = b.pure('i32.sub', e0, b.i32c(3));
    const ge96 = b.pure('i32.ge_s', em3, b.i32c(96));
    const jv = b.branch(ge96, 'i32', () => b.i32c(4), () => {
        const ge72 = b.pure('i32.ge_s', em3, b.i32c(72));
        return b.branch(ge72, 'i32', () => b.i32c(3), () => {
            const ge48 = b.pure('i32.ge_s', em3, b.i32c(48));
            return b.branch(ge48, 'i32', () => b.i32c(2), () => {
                const ge24 = b.pure('i32.ge_s', em3, b.i32c(24));
                return b.branch(ge24, 'i32', () => b.i32c(1), () => b.i32c(0));
            });
        })!;
    })!;
    const q0 = b.pure('i32.sub', e0, b.pure('i32.mul', b.i32c(24), b.pure('i32.add', jv, b.i32c(1))));

    // q[i] = tx·ipio2[jv + i]: the terms, four for the first pass.
    const termAt = (i: number): number => {
        const idx = b.pure('i32.add', jv, b.i32c(i));
        const fi = b.load('i32', R_IPIO2, 4, 0, idx);
        return b.pure('f64.mul', tx, b.pure('f64.convert_i32_u', fi));
    };
    const q: number[] = [];
    for (let i = 0; i <= 3; i++) q.push(termAt(i));

    const first = reductionPass(b, q, 3, q0);
    const zZero = b.pure('f64.eq', first.z, b.f64c(0.0));
    b.branch(
        zZero,
        'void',
        () => {
            // musl: k = 1; while (iq[jk − k] == 0) k++; add the terms q[4 .. 3+k]; jz += k;
            // goto recompute. Then z is 0 again, and the chop drops the k top positions:
            // jz returns to 3, and q0 drops by 24·k.
            const recompute = (k: number): void => {
                const extended = q.slice();
                for (let i = 4; i <= 3 + k; i++) extended.push(termAt(i));
                const second = reductionPass(b, extended, 3 + k, q0);
                const q0k = b.pure('i32.sub', q0, b.i32c(24 * k));
                reductionTail(b, second.iq.slice(0, 4), q0k, second.ih, second.n, nOut, yOut);
            };
            const chain = (k: number): void => {
                if (k === MAX_K) {
                    recompute(k);
                    return;
                }
                const found = b.pure('i32.ne', first.iq[3 - k], b.i32c(0));
                b.branch(found, 'void', () => recompute(k), () => chain(k + 1));
            };
            chain(1);
        },
        () => {
            // z ≠ 0: its chunk is iq[3]. z·2^−q0 stays below 2^24, so the 24-bit break
            // never runs.
            const zChunk = b.pure('i32.trunc_sat_f64_s', b.pure('f64.mul', first.z, pow2(b, b.pure('i32.sub', b.i32c(0), q0))));
            reductionTail(b, [...first.iq, zChunk], q0, first.ih, first.n, nOut, yOut);
        },
    );
}

/**
 * `__rem_pio2f(x)`: the remainder of `x` mod π/2, and the quadrant count. Sets `nOut`
 * (i32) and `yOut` (f64). The medium path covers `|x| < 2^28·(π/2)`; above that the
 * large path runs, and infinities and NaNs give NaN.
 */
function remPio2f(b: Builder, x: number, nOut: number, yOut: number): void {
    const ix = b.pure('i32.reinterpret_f32', x);
    const absix = b.pure('i32.and', ix, b.i32c(0x7fffffff));
    const medium = b.pure('i32.lt_u', absix, b.i32c(0x4dc90fdb));
    b.branch(
        medium,
        'void',
        () => {
            // fn = x·(2/π) rounded to an integer through the `toint` trick.
            const xd = b.pure('f64.promote_f32', x);
            const shifted = b.pure('f64.add', b.pure('f64.mul', xd, b.f64c(INVSPIO2)), b.f64c(TOINT));
            let fn = b.pure('f64.sub', shifted, b.f64c(TOINT));
            let n = b.pure('i32.trunc_sat_f64_s', fn);
            let y = b.pure(
                'f64.sub',
                b.pure('f64.sub', xd, b.pure('f64.mul', fn, b.f64c(PIO2_1))),
                b.pure('f64.mul', fn, b.f64c(PIO2_1T)),
            );
            // Directed rounding can leave |y| above π/4: one step of fn fixes it.
            const tooLow = b.pure('f64.lt', y, b.f64c(-PIO4));
            const tooHigh = b.pure('f64.gt', y, b.f64c(PIO4));
            const recomputeY = (f: number): number =>
                b.pure(
                    'f64.sub',
                    b.pure('f64.sub', xd, b.pure('f64.mul', f, b.f64c(PIO2_1))),
                    b.pure('f64.mul', f, b.f64c(PIO2_1T)),
                );
            b.branch(
                tooLow,
                'void',
                () => {
                    const fnDown = b.pure('f64.sub', fn, b.f64c(1.0));
                    b.set(nOut, b.pure('i32.sub', n, b.i32c(1)));
                    b.set(yOut, recomputeY(fnDown));
                    void tooHigh;
                },
                () => {
                    b.branch(
                        tooHigh,
                        'void',
                        () => {
                            const fnUp = b.pure('f64.add', fn, b.f64c(1.0));
                            b.set(nOut, b.pure('i32.add', n, b.i32c(1)));
                            b.set(yOut, recomputeY(fnUp));
                        },
                        () => {
                            b.set(nOut, n);
                            b.set(yOut, y);
                        },
                    );
                },
            );
        },
        () => {
            const infOrNan = b.pure('i32.ge_u', absix, b.i32c(0x7f800000));
            b.branch(
                infOrNan,
                'void',
                () => {
                    b.set(nOut, b.i32c(0));
                    b.set(yOut, b.pure('f64.sub', b.pure('f64.promote_f32', x), b.pure('f64.promote_f32', x)));
                },
                () => {
                    // Scale x into [2^23, 2^24), reduce, and restore the sign.
                    const sign = b.pure('i32.shr_u', ix, b.i32c(31));
                    const e0 = b.pure('i32.sub', b.pure('i32.shr_u', ix, b.i32c(23)), b.i32c(0x7f + 23));
                    const scaledBits = b.pure('i32.sub', ix, b.pure('i32.shl', e0, b.i32c(23)));
                    const scaled = b.pure('f32.reinterpret_i32', scaledBits);
                    const tx = b.pure('f64.promote_f32', scaled);
                    const n = b.fresh('i32');
                    const y = b.fresh('f64');
                    remPio2Large(b, tx, e0, n, y);
                    const negY = b.pure('f64.neg', y);
                    const negN = b.pure('i32.sub', b.i32c(0), n);
                    const negatedY = b.select('f64', negY, y, sign);
                    const negatedN = b.select('i32', negN, n, sign);
                    b.set(nOut, negatedN);
                    b.set(yOut, negatedY);
                },
            );
        },
    );
}

// ── the four functions ───────────────────────────────────────────────────────────

/** musl's `sinf`, as one list: `sin(x)`, the language's definition. */
export const SINF: MathFunction = define(['f32'], 'f32', (b) => {
    const x = 0; // the parameter
    const xd = b.pure('f64.promote_f32', x);
    const ix = b.pure('i32.reinterpret_f32', x);
    const absix = b.pure('i32.and', ix, b.i32c(0x7fffffff));
    const sign = b.pure('i32.shr_u', ix, b.i32c(31));

    const small = b.pure('i32.le_u', absix, b.i32c(0x3f490fda));
    return b.branch(small, 'f32', () => {
        const tiny = b.pure('i32.lt_u', absix, b.i32c(0x39800000));
        return b.branch(tiny, 'f32', () => x, () => sindfKernel(b, b.pure('f64.promote_f32', x)))!;
    }, () => {
        const five = b.pure('i32.le_u', absix, b.i32c(0x407b53d1));
        return b.branch(five, 'f32', () => {
            const three = b.pure('i32.le_u', absix, b.i32c(0x4016cbe3));
            return b.branch(
                three,
                'f32',
                () =>
                    b.branch(
                        sign,
                        'f32',
                        () => b.pure('f32.neg', cosdfKernel(b, b.pure('f64.add', xd, b.f64c(S1PIO2)))),
                        () => cosdfKernel(b, b.pure('f64.sub', xd, b.f64c(S1PIO2))),
                    )!,
                () =>
                    sindfKernel(
                        b,
                        b.pure(
                            'f64.neg',
                            b.select(
                                'f64',
                                b.pure('f64.add', xd, b.f64c(S2PIO2)),
                                b.pure('f64.sub', xd, b.f64c(S2PIO2)),
                                sign,
                            ),
                        ),
                    ),
            )!;
        }, () => {
            const nine = b.pure('i32.le_u', absix, b.i32c(0x40e231d5));
            return b.branch(nine, 'f32', () => {
                const seven = b.pure('i32.le_u', absix, b.i32c(0x40afeddf));
                return b.branch(
                    seven,
                    'f32',
                    () =>
                        b.branch(
                            sign,
                            'f32',
                            () => cosdfKernel(b, b.pure('f64.add', xd, b.f64c(S3PIO2))),
                            () => b.pure('f32.neg', cosdfKernel(b, b.pure('f64.sub', xd, b.f64c(S3PIO2)))),
                        )!,
                    () =>
                        sindfKernel(
                            b,
                            b.select(
                                'f64',
                                b.pure('f64.add', xd, b.f64c(S4PIO2)),
                                b.pure('f64.sub', xd, b.f64c(S4PIO2)),
                                sign,
                            ),
                        ),
                )!;
            }, () => {
                const inf = b.pure('i32.ge_u', absix, b.i32c(0x7f800000));
                return b.branch(
                    inf,
                    'f32',
                    () => b.pure('f32.sub', x, x),
                    () => {
                        const n = b.fresh('i32');
                        const y = b.fresh('f64');
                        remPio2f(b, x, n, y);
                        const nn = b.pure('i32.and', n, b.i32c(3));
                        const is0 = b.pure('i32.eq', nn, b.i32c(0));
                        return b.branch(is0, 'f32', () => sindfKernel(b, y), () => {
                            const is1 = b.pure('i32.eq', nn, b.i32c(1));
                            return b.branch(is1, 'f32', () => cosdfKernel(b, y), () => {
                                const is2 = b.pure('i32.eq', nn, b.i32c(2));
                                return b.branch(
                                    is2,
                                    'f32',
                                    () => sindfKernel(b, b.pure('f64.neg', y)),
                                    () => b.pure('f32.neg', cosdfKernel(b, y)),
                                )!;
                            })!;
                        })!;
                    },
                )!;
            })!;
        })!;
    })!;
});

/** musl's `cosf`, as one list: `cos(x)`, the language's definition. */
export const COSF: MathFunction = define(['f32'], 'f32', (b) => {
    const x = 0;
    const xd = b.pure('f64.promote_f32', x);
    const ix = b.pure('i32.reinterpret_f32', x);
    const absix = b.pure('i32.and', ix, b.i32c(0x7fffffff));
    const sign = b.pure('i32.shr_u', ix, b.i32c(31));

    const small = b.pure('i32.le_u', absix, b.i32c(0x3f490fda));
    return b.branch(small, 'f32', () => {
        const tiny = b.pure('i32.lt_u', absix, b.i32c(0x39800000));
        return b.branch(tiny, 'f32', () => b.f32c(1.0), () => cosdfKernel(b, b.pure('f64.promote_f32', x)))!;
    }, () => {
        const five = b.pure('i32.le_u', absix, b.i32c(0x407b53d1));
        return b.branch(five, 'f32', () => {
            // |x| ~> 3π/4: −cosdf(x ± 2π/2); else sindf of the shifted argument.
            const overThree = b.pure('i32.gt_u', absix, b.i32c(0x4016cbe3));
            return b.branch(
                overThree,
                'f32',
                () =>
                    b.pure(
                        'f32.neg',
                        cosdfKernel(
                            b,
                            b.select(
                                'f64',
                                b.pure('f64.add', xd, b.f64c(S2PIO2)),
                                b.pure('f64.sub', xd, b.f64c(S2PIO2)),
                                sign,
                            ),
                        ),
                    ),
                () =>
                    b.branch(
                        sign,
                        'f32',
                        () => sindfKernel(b, b.pure('f64.add', xd, b.f64c(S1PIO2))),
                        () => sindfKernel(b, b.pure('f64.sub', b.f64c(S1PIO2), xd)),
                    )!,
            )!;
        }, () => {
            const nine = b.pure('i32.le_u', absix, b.i32c(0x40e231d5));
            return b.branch(nine, 'f32', () => {
                const overSeven = b.pure('i32.gt_u', absix, b.i32c(0x40afeddf));
                return b.branch(
                    overSeven,
                    'f32',
                    () =>
                        cosdfKernel(
                            b,
                            b.select(
                                'f64',
                                b.pure('f64.add', xd, b.f64c(S4PIO2)),
                                b.pure('f64.sub', xd, b.f64c(S4PIO2)),
                                sign,
                            ),
                        ),
                    () =>
                        b.branch(
                            sign,
                            'f32',
                            () => sindfKernel(b, b.pure('f64.neg', b.pure('f64.add', xd, b.f64c(S3PIO2)))),
                            () => sindfKernel(b, b.pure('f64.sub', xd, b.f64c(S3PIO2))),
                        )!,
                )!;
            }, () => {
                const inf = b.pure('i32.ge_u', absix, b.i32c(0x7f800000));
                return b.branch(
                    inf,
                    'f32',
                    () => b.pure('f32.sub', x, x),
                    () => {
                        const n = b.fresh('i32');
                        const y = b.fresh('f64');
                        remPio2f(b, x, n, y);
                        const nn = b.pure('i32.and', n, b.i32c(3));
                        const is0 = b.pure('i32.eq', nn, b.i32c(0));
                        return b.branch(is0, 'f32', () => cosdfKernel(b, y), () => {
                            const is1 = b.pure('i32.eq', nn, b.i32c(1));
                            return b.branch(
                                is1,
                                'f32',
                                () => sindfKernel(b, b.pure('f64.neg', y)),
                                () => {
                                    const is2 = b.pure('i32.eq', nn, b.i32c(2));
                                    return b.branch(
                                        is2,
                                        'f32',
                                        () => b.pure('f32.neg', cosdfKernel(b, y)),
                                        () => sindfKernel(b, y),
                                    )!;
                                },
                            )!;
                        })!;
                    },
                )!;
            })!;
        })!;
    })!;
});

/** musl's `expf`, as one list: `e^x`, the language's definition. */
export const EXPF: MathFunction = define(['f32'], 'f32', (b) => {
    const x = 0;
    const xd = b.pure('f64.promote_f32', x);
    const ix = b.pure('i32.reinterpret_f32', x);
    const abstop = b.pure('i32.and', b.pure('i32.shr_u', ix, b.i32c(20)), b.i32c(0x7ff));
    const big = b.pure('i32.ge_u', abstop, b.i32c(0x42b)); // top12(88.0f)
    return b.branch(
        big,
        'f32',
        () => {
            const negInf = b.pure('i32.eq', ix, b.i32c(0xff800000));
            const nanOrInf = b.pure('i32.ge_u', abstop, b.i32c(0x7f8));
            const over = b.pure('f32.gt', x, b.f32c(hexf32('0x1.62e42ep6f')));
            const under = b.pure('f32.lt', x, b.f32c(hexf32('-0x1.9fe368p6f')));
            return b.branch(
                negInf,
                'f32',
                () => b.f32c(0),
                () =>
                    b.branch(
                        nanOrInf,
                        'f32',
                        () => b.pure('f32.add', x, x),
                        () =>
                            b.branch(
                                over,
                                'f32',
                                () => b.f32c(Infinity),
                                () =>
                                    b.branch(
                                        under,
                                        'f32',
                                        () => b.f32c(0),
                                        () => expfMain(b, x, xd),
                                    )!,
                            )!,
                    )!,
            )!;
        },
        () => expfMain(b, x, xd),
    )!;
});

/** The body of `expf` once the special cases are past. */
function expfMain(b: Builder, x: number, xd: number): number {
    void x;
    // z = x·N/ln2; kd = z + SHIFT − SHIFT (the integer part in the bits); r = z − kd.
    const z = b.pure('f64.mul', b.f64c(EXP2F_INVLN2_SCALED), xd);
    const zShifted = b.pure('f64.add', z, b.f64c(EXP2F_SHIFT));
    const kd = b.pure('f64.sub', zShifted, b.f64c(EXP2F_SHIFT));
    const r = b.pure('f64.sub', z, kd);
    const ki = b.pure('i64.reinterpret_f64', zShifted);
    // t = T[ki & 31] + (ki << 47); s = the double of those bits.
    const index = b.pure('i32.wrap_i64', b.pure('i64.and', ki, b.i64c(31n)));
    const t = b.load('i64', R_EXP2F, 8, 0, index);
    const top = b.pure('i64.shl', ki, b.i64c(47n));
    const asBits = b.pure('i64.add', t, top);
    const s = b.pure('f64.reinterpret_i64', asBits);
    // s·(C0·r³ + C1·r² + C2·r + 1), with the scaled polynomial.
    const [c0, c1, c2] = EXP2F_POLY_SCALED;
    const zPoly = b.pure('f64.add', b.pure('f64.mul', b.f64c(c0), r), b.f64c(c1));
    const r2 = b.pure('f64.mul', r, r);
    const y = b.pure('f64.add', b.pure('f64.mul', b.f64c(c2), r), b.f64c(1.0));
    const y2 = b.pure('f64.add', b.pure('f64.mul', zPoly, r2), y);
    const y3 = b.pure('f64.mul', y2, s);
    return b.pure('f32.demote_f64', y3);
}

/** musl's `powf`, as one list: `x^y`, the language's definition. */
export const POWF: MathFunction = define(['f32', 'f32'], 'f32', (b) => {
    const x = 0;
    const y = 1;
    const ix = b.pure('i32.reinterpret_f32', x);
    const iy = b.pure('i32.reinterpret_f32', y);

    // The owner's ruling on question 8 (D16), ahead of the algorithm: ±1 to a NaN or
    // infinite power gives 1. musl's own `powf` gives NaN at exactly those cells.
    const isOne = b.pure(
        'i32.eq',
        b.pure('i32.and', ix, b.i32c(0x7fffffff)),
        b.i32c(0x3f800000),
    );
    const yNotFinite = b.pure(
        'i32.ge_u',
        b.pure('i32.and', iy, b.i32c(0x7fffffff)),
        b.i32c(0x7f800000),
    );
    const ruled = b.pure('i32.and', isOne, yNotFinite);

    // The outer guard: x is negative, subnormal, zero, infinite or NaN, or y is zero,
    // infinite or NaN. A negative or subnormal x still computes on the main path, so
    // the arms fall through to the same tail.
    const xGuarded = b.pure(
        'i32.ge_u',
        b.pure('i32.sub', ix, b.i32c(0x00800000)),
        b.i32c(0x7f800000 - 0x00800000),
    );
    const yGuarded = b.pure(
        'i32.ge_u',
        b.pure('i32.sub', b.pure('i32.add', iy, iy), b.i32c(1)),
        b.i32c(0x7f800000 * 2 - 1),
    );
    const either = b.pure('i32.or', xGuarded, yGuarded);
    // y is zero, infinite or NaN.
    const ySpecial = yGuarded;
    // x is zero, infinite or NaN (subnormal and negative are not "special" here).
    const xSpecial = b.pure(
        'i32.ge_u',
        b.pure('i32.sub', b.pure('i32.add', ix, ix), b.i32c(1)),
        b.i32c(0x7f800000 * 2 - 1),
    );
    return b.branch(
        ruled,
        'f32',
        () => b.f32c(1),
        () =>
            b.branch(
                either,
                'f32',
                () =>
                    b.branch(
                        ySpecial,
                        'f32',
                        () => powfYSpecial(b, x, y, ix, iy),
                        () =>
                            b.branch(
                                xSpecial,
                                'f32',
                                () => powfXSpecial(b, x, y, ix, iy),
                                () => powfTail(b, x, y, ix, iy),
                            )!,
                    )!,
                () => powfTail(b, x, y, ix, iy),
            )!,
    )!;
});

/** A signaling NaN, as musl's `issignalingf_inline` reads it from the bits. */
function isSignaling(b: Builder, bits: number): number {
    const flipped = b.pure('i32.xor', bits, b.i32c(0x00400000));
    return b.pure('i32.gt_u', b.pure('i32.add', flipped, flipped), b.i32c(0x7fc00000 * 2));
}

/** musl's `powf` with y zero, infinite or NaN. */
function powfYSpecial(b: Builder, x: number, y: number, ix: number, iy: number): number {
    // y == ±0: 1, or x + y when x is a signaling NaN (which quiets it).
    const yIsZero = b.pure('i32.eq', b.pure('i32.add', iy, iy), b.i32c(0));
    const signalX = isSignaling(b, ix);
    return b.branch(
        yIsZero,
        'f32',
        () => b.select('f32', b.pure('f32.add', x, y), b.f32c(1), signalX),
        () => {
            // x == 1: 1, or x + y when y is a signaling NaN.
            const xIsOne = b.pure('i32.eq', ix, b.i32c(0x3f800000));
            const signalY = isSignaling(b, iy);
            return b.branch(
                xIsOne,
                'f32',
                () => b.select('f32', b.pure('f32.add', x, y), b.f32c(1), signalY),
                () => {
                    // x or y is NaN: x + y.
                    const xOrYNan = b.pure(
                        'i32.or',
                        b.pure('i32.gt_u', b.pure('i32.add', ix, ix), b.i32c(0x7f800000 * 2)),
                        b.pure('i32.gt_u', b.pure('i32.add', iy, iy), b.i32c(0x7f800000 * 2)),
                    );
                    return b.branch(
                        xOrYNan,
                        'f32',
                        () => b.pure('f32.add', x, y),
                        () => {
                            // |x| == 1: 1.
                            const xIsMinusOne = b.pure(
                                'i32.eq',
                                b.pure('i32.add', ix, ix),
                                b.i32c(0x3f800000 * 2),
                            );
                            return b.branch(
                                xIsMinusOne,
                                'f32',
                                () => b.f32c(1),
                                () => {
                                    // |x| < 1 with y == +inf, or |x| > 1 with y == −inf: 0.
                                    const xUnder = b.pure(
                                        'i32.lt_u',
                                        b.pure('i32.add', ix, ix),
                                        b.i32c(0x3f800000 * 2),
                                    );
                                    const yNegative = b.pure('i32.shr_u', iy, b.i32c(31));
                                    const yPositive = b.pure('i32.eqz', yNegative);
                                    const yInf = b.pure(
                                        'i32.ge_u',
                                        b.pure('i32.and', iy, b.i32c(0x7fffffff)),
                                        b.i32c(0x7f800000),
                                    );
                                    const both = b.pure(
                                        'i32.and',
                                        xUnder,
                                        b.pure('i32.and', yPositive, yInf),
                                    );
                                    const neither = b.pure(
                                        'i32.and',
                                        b.pure('i32.eqz', xUnder),
                                        b.pure('i32.and', yNegative, yInf),
                                    );
                                    const zero = b.pure('i32.or', both, neither);
                                    return b.branch(
                                        zero,
                                        'f32',
                                        () => b.f32c(0),
                                        () => b.pure('f32.mul', y, y),
                                    )!;
                                },
                            )!;
                        },
                    )!;
                },
            )!;
        },
    )!;
}

/** musl's `powf` with x zero, infinite or NaN, and y a non-zero finite float. */
function powfXSpecial(b: Builder, x: number, y: number, ix: number, iy: number): number {
    void y;
    // x², negated for a negative x with an odd integer y; y < 0 turns it into 1/x².
    const x2 = b.pure('f32.mul', x, x);
    const xNeg = b.pure('i32.shr_u', ix, b.i32c(31));
    const xNegative = b.pure('i32.ne', xNeg, b.i32c(0));
    const odd = b.pure('i32.eq', checkint(b, iy), b.i32c(1));
    const negate = b.pure('i32.and', xNegative, odd);
    const value = b.select('f32', b.pure('f32.neg', x2), x2, negate);
    const yNegative = b.pure('i32.shr_u', iy, b.i32c(31));
    const inverse = b.pure('f32.div', b.f32c(1), value);
    return b.select('f32', inverse, value, yNegative);
}

/**
 * musl's `powf` tail: both x and y non-zero finite (x may be negative or subnormal), or
 * x a normal positive float with an ordinary y. A negative x needs an integer y, an odd
 * one sets the sign bias, and a subnormal x is normalized.
 */
function powfTail(b: Builder, x: number, y: number, ixIn: number, iy: number): number {
    const xNeg = b.pure('i32.shr_u', ixIn, b.i32c(31));
    const xNegative = b.pure('i32.ne', xNeg, b.i32c(0));
    const yint = checkint(b, iy);
    const notInt = b.pure('i32.eq', yint, b.i32c(0));
    return b.branch(
        b.pure('i32.and', xNegative, notInt),
        'f32',
        // __math_invalidf: (x − x)/(x − x), which is 0/0 for a finite x: NaN.
        () => {
            const zero = b.pure('f32.sub', x, x);
            return b.pure('f32.div', zero, zero);
        },
        () => {
            // The bias carries a negative base with an odd exponent into the result's sign.
            const signBias = b.pure('i32.shl', b.i32c(1), b.i32c(16));
            const oddY = b.pure('i32.eq', yint, b.i32c(1));
            const needsBias = b.pure('i32.and', xNegative, oddY);
            const bias = b.select('i32', signBias, b.i32c(0), needsBias);
            const absX = b.pure('i32.and', ixIn, b.i32c(0x7fffffff));
            const subnormal = b.pure('i32.lt_u', absX, b.i32c(0x00800000));
            const normalized = b.pure(
                'i32.sub',
                b.pure(
                    'i32.and',
                    b.pure('i32.reinterpret_f32', b.pure('f32.mul', x, b.f32c(8388608))),
                    b.i32c(0x7fffffff),
                ),
                b.i32c(23 << 23),
            );
            const finalIx = b.select('i32', normalized, absX, subnormal);
            // log2(|x|), then y·log2, with the overflow check around it.
            const logx = log2Inline(b, finalIx);
            const yd = b.pure('f64.promote_f32', y);
            const ylogx = b.pure('f64.mul', yd, logx);
            const yBits = b.pure('i64.reinterpret_f64', ylogx);
            const yExp = b.pure(
                'i64.and',
                b.pure('i64.shr_u', yBits, b.i64c(47n)),
                b.i64c(0xffffn),
            );
            const bound = b.i64c(f64Bits(126.0) >> 47n);
            const over = b.pure('i64.ge_u', yExp, bound);
            return b.branch(
                over,
                'f32',
                () => {
                    const huge = b.pure('f64.gt', ylogx, b.f64c(hexf64('0x1.fffffffd1d571p+6')));
                    const deep = b.pure('f64.le', ylogx, b.f64c(-150.0));
                    const negBias = b.pure('i32.ne', bias, b.i32c(0));
                    return b.branch(
                        huge,
                        'f32',
                        () => b.select('f32', b.f32c(-Infinity), b.f32c(Infinity), negBias),
                        () =>
                            b.branch(
                                deep,
                                'f32',
                                () => b.select('f32', b.f32c(-0), b.f32c(0), negBias),
                                () => exp2Inline(b, ylogx, bias),
                            )!,
                    )!;
                },
                () => exp2Inline(b, ylogx, bias),
            )!;
        },
    )!;
}

/** `checkint(iy)`: 0 if y is not an integer, 1 if odd, 2 if even. */
function checkint(b: Builder, iy: number): number {
    const e = b.pure('i32.and', b.pure('i32.shr_u', iy, b.i32c(23)), b.i32c(0xff));
    const small = b.pure('i32.lt_u', e, b.i32c(0x7f));
    return b.branch(small, 'i32', () => b.i32c(0), () => {
        const large = b.pure('i32.gt_u', e, b.i32c(0x7f + 23));
        return b.branch(large, 'i32', () => b.i32c(2), () => {
            const shift = b.pure('i32.sub', b.i32c(0x7f + 23), e);
            const unit = b.pure('i32.shl', b.i32c(1), shift);
            const mask = b.pure('i32.sub', unit, b.i32c(1));
            const masked = b.pure('i32.and', iy, mask);
            const notZero = b.pure('i32.ne', masked, b.i32c(0));
            return b.branch(notZero, 'i32', () => b.i32c(0), () => {
                const oddBit = b.pure('i32.and', iy, unit);
                const odd = b.pure('i32.ne', oddBit, b.i32c(0));
                return b.branch(odd, 'i32', () => b.i32c(1), () => b.i32c(2))!;
            })!;
        })!;
    })!;
}

/** musl's `log2_inline(ix)`, as far as `powf` needs it. */
function log2Inline(b: Builder, ix: number): number {
    const tmp = b.pure('i32.sub', ix, b.i32c(0x3f330000));
    const index = b.pure('i32.and', b.pure('i32.shr_u', tmp, b.i32c(23 - 4)), b.i32c(15));
    const top = b.pure('i32.and', tmp, b.i32c(0xff800000));
    const iz = b.pure('i32.sub', ix, top);
    const k = b.pure('i32.shr_s', top, b.i32c(23));
    const invc = b.load('f64', R_POWF, 16, 0, index);
    const logc = b.load('f64', R_POWF, 16, 8, index);
    const z = b.pure('f64.promote_f32', b.pure('f32.reinterpret_i32', iz));
    const r = b.pure('f64.sub', b.pure('f64.mul', z, invc), b.f64c(1.0));
    const y0 = b.pure('f64.add', logc, b.pure('f64.convert_i32_s', k));
    const [a0, a1, a2, a3, a4] = POWF_POLY;
    const r2 = b.pure('f64.mul', r, r);
    const y = b.pure('f64.add', b.pure('f64.mul', b.f64c(a0), r), b.f64c(a1));
    const p = b.pure('f64.add', b.pure('f64.mul', b.f64c(a2), r), b.f64c(a3));
    const r4 = b.pure('f64.mul', r2, r2);
    const q = b.pure('f64.add', b.pure('f64.mul', b.f64c(a4), r), y0);
    const q2 = b.pure('f64.add', b.pure('f64.mul', p, r2), q);
    return b.pure('f64.add', b.pure('f64.mul', y, r4), q2);
}

/** musl's `exp2_inline(xd, sign_bias)`. */
function exp2Inline(b: Builder, xd: number, signBias: number): number {
    const xdShifted = b.pure('f64.add', xd, b.f64c(EXP2F_SHIFT_SCALED));
    const kd = b.pure('f64.sub', xdShifted, b.f64c(EXP2F_SHIFT_SCALED));
    const r = b.pure('f64.sub', xd, kd);
    const ki = b.pure('i64.reinterpret_f64', xdShifted);
    const index = b.pure('i32.wrap_i64', b.pure('i64.and', ki, b.i64c(31n)));
    const t = b.load('i64', R_EXP2F, 8, 0, index);
    const ski = b.pure('i64.add', ki, b.pure('i64.extend_i32_u', signBias));
    const asBits = b.pure('i64.add', t, b.pure('i64.shl', ski, b.i64c(47n)));
    const s = b.pure('f64.reinterpret_i64', asBits);
    const [c0, c1, c2] = EXP2F_POLY;
    const z = b.pure('f64.add', b.pure('f64.mul', b.f64c(c0), r), b.f64c(c1));
    const r2 = b.pure('f64.mul', r, r);
    const y = b.pure('f64.add', b.pure('f64.mul', b.f64c(c2), r), b.f64c(1.0));
    const y2 = b.pure('f64.add', b.pure('f64.mul', z, r2), y);
    const y3 = b.pure('f64.mul', y2, s);
    return b.pure('f32.demote_f64', y3);
}

/** The bits of an f64, as the u64 the i64 operations carry. */
function f64Bits(v: number): bigint {
    reinterpret.setFloat64(0, v, true);
    return reinterpret.getBigUint64(0, true);
}

/** The reduction's remainder on its own: `__rem_pio2f(x)` as one function, for tests. */
export const REM_PIO2F_Y: MathFunction = define(['f32'], 'f64', (b) => {
    const n = b.fresh('i32');
    const y = b.fresh('f64');
    remPio2f(b, 0, n, y);
    return y;
});

/** The reduction's quadrant count on its own: `__rem_pio2f(x)` as one function, for tests. */
export const REM_PIO2F_N: MathFunction = define(['f32'], 'i32', (b) => {
    const n = b.fresh('i32');
    const y = b.fresh('f64');
    remPio2f(b, 0, n, y);
    return n;
});

// ── the public functions ─────────────────────────────────────────────────────────

/**
 * `sin(x)` as one `f32` in and out: the language's definition. `evaluate` runs this
 * list, `toWasm` encodes it, and the two give the same bits for the same input.
 */
export function sinf(x: number): number {
    return runMath(SINF, [fround(x)]);
}

/** `cos(x)`, the language's definition. */
export function cosf(x: number): number {
    return runMath(COSF, [fround(x)]);
}

/** `e^x`, the language's definition. */
export function expf(x: number): number {
    return runMath(EXPF, [fround(x)]);
}

/**
 * `x^y`, the language's definition — with the owner's ruling on question 8 already in
 * the list: ±1 to a NaN or infinite power gives 1.
 */
export function powf(x: number, y: number): number {
    return runMath(POWF, [fround(x), fround(y)]);
}
