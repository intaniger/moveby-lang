// The WebAssembly backend: one module per program.
//
// `toWasm` translates the compiler's bytecode into a self-contained WebAssembly module, and
// `loadWasm` gives that module the same `init` → `draw` surface the interpreter has. The
// module has no imports and one fixed memory:
//
//   byte 0            in[0 .. W)   the input record: dynamic inputs, using inputs, then the
//                                    snapshot slots the `delta` step writes
//   byte 4·W          out[0 .. L)  one f32 per leaf, in output-table order. It is also the
//                                    cache: a skipped leaf keeps its value
//   byte 4·(W + L)    module-private: last[] (the state slots of the frame before), on[]
//                                    (one i32 per delta block), given[] (one f32 per computed
//                                    kind argument, written by `$init`), the memo (one i32 flag and
//                                    one f32 value per zero-argument function), the math
//                                    tables (data segments), and — in a debug build only —
//                                    counts[0 .. 3L), the runs/skips/calls words, last so
//                                    every other address is the same in both builds
//
// The custom section `moveby.host` carries what a host needs and the code cannot hold: the
// wire names, the `out[]` offset, each leaf's path, each object's kind, each delta block's
// file index and snapshot slots, and the format version. `loadWasm` reads it and needs
// nothing but the bytes.
//
// `toWasm` runs the verifier first (`src/verify.ts`): a program it refuses gives a diagnostic
// of kind `verify`, with the verifier's code, and no module. Then `toWasm` refuses what only a
// module cannot hold: a jump outside the `emitBranch` shape the branch translation depends on,
// and the engine's limits. The engine's own validator checks the operand stack at each block
// boundary. A `.wasm` file from another source passes through none of this: `loadWasm` reads
// a module, not bytecode.
//
// Nothing here uses a wasm builder library: the encoder below owns LEB128 and the section
// layout by hand, so the backend adds no dependency.

import type { Bytecode, Diagnostic, ObjectKind, Op } from './compile.js';
import { verify, type VerifyCode } from './verify.js';
import {
    buildFrame,
    buildSnapshots,
    DrawError,
    InitError,
    inputPlanOf,
    readInputValues,
    type DrawResult,
    type DrawValues,
    type FrameOutput,
    type Instance,
    type SnapshotEntry,
    type UsingValues,
    type Stats,
} from './evaluate.js';
import {
    COSF,
    EXPF,
    MATH_REGIONS,
    POWF,
    SINF,
    type MathFunction,
    type MathOp,
    type MathOpName,
    type MathType,
} from './math.js';

const f32 = Math.fround;

/** A fault in the bytecode `toWasm` translates: a compiler bug, so it throws (§10). */
export class WasmError extends Error {}

/** The host table or the module bytes are not what `loadWasm` reads. */
export class LoadError extends Error {}

/**
 * `toWasm` refuses a program the verifier refuses (`verify`, with the verifier's `code`), and
 * a program that a module cannot hold. Each refusal is a diagnostic, not a throw. A program
 * refused for a module rule runs on `evaluate`; only the wasm path declines it.
 *
 * - `bad_branch_shape`: a jump outside the shape the compiler writes for an `if`: the
 *   condition, `JumpIfFalse` to the second arm, the first arm, `Jump` to the join, the
 *   second arm. A module has no jump, only blocks, so `toWasm` translates that shape alone.
 * - `depth`: the costliest call path costs more than the stack budget measured on Node
 *   (OQ12, OQ17). The message gives the path's cost in bytes, and the bound.
 * - `too_many_params`: a function of the module takes more than 1,000 parameters.
 * - `too_many_locals`: a function of the module has more than 50,000 locals, its
 *   parameters included.
 * - `body_too_long`: a function body is longer than 7,654,321 bytes.
 *
 * The three limits are the engine's [WebAssembly JavaScript Interface, §8,
 * "Implementation-defined Limits"]. Over them, `loadWasm` would throw a `CompileError`
 * with no stable code (defect D19).
 */
export type WasmDiagnostic = Diagnostic &
    (
        | {
              kind:
                  | 'depth'
                  | 'too_many_params'
                  | 'too_many_locals'
                  | 'body_too_long'
                  | 'bad_branch_shape';
          }
        | { kind: 'verify'; /** The verifier's stable code. */ code: VerifyCode }
    );

/** A jump outside the `emitBranch` shape. Internal: `toWasm` turns it into a diagnostic. */
class BranchShape {
    constructor(readonly message: string) {}
}

/** The parameters of one function, at most: an engine limit. */
export const MAX_PARAMS = 1_000;
/** The locals of one function, its parameters included, at most: an engine limit. */
export const MAX_LOCALS = 50_000;
/** The bytes of one function body, its local declarations included, at most: an engine limit. */
export const MAX_BODY_BYTES = 7_654_321;

export type ToWasmResult =
    | { ok: true; bytes: Uint8Array }
    | { ok: false; diagnostic: WasmDiagnostic };

/** The debug build: counters in memory and `stats()` on the instance. */
export interface WasmOptions {
    stats?: boolean;
}

// ── the binary encoder ───────────────────────────────────────────────────────────

const encoder = new TextEncoder();
const decoder = new TextDecoder();
/** One buffer shared by every `f32`/`f64` write: the encodings are little-endian, always. */
const bits = new DataView(new ArrayBuffer(8));

/** A byte writer with the module's own encodings. */
class Writer {
    private readonly out: number[] = [];

    get length(): number {
        return this.out.length;
    }

    byte(b: number): void {
        this.out.push(b);
    }

    raw(bytes: ArrayLike<number>): void {
        for (let i = 0; i < bytes.length; i++) this.out.push(bytes[i]);
    }

    /** Unsigned LEB128, for counts, indices and offsets. */
    u32(v: number): void {
        if (!Number.isInteger(v) || v < 0 || v > 0xffff_ffff) {
            throw new WasmError(`LEB128 value out of range: ${v}`);
        }
        do {
            let b = v & 0x7f;
            v >>>= 7;
            if (v !== 0) b |= 0x80;
            this.out.push(b);
        } while (v !== 0);
    }

    /** Signed LEB128, for `i32.const`. */
    s32(v: number): void {
        let more = true;
        while (more) {
            let b = v & 0x7f;
            v >>= 7;
            if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) more = false;
            else b |= 0x80;
            this.out.push(b);
        }
    }

    /** Signed LEB128 over 64 bits, for `i64.const`. */
    i64(v: bigint): void {
        let more = true;
        while (more) {
            let b = Number(v & 0x7fn);
            v >>= 7n;
            if ((v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0)) more = false;
            else b |= 0x80;
            this.out.push(b);
        }
    }

    /** Four bytes, little-endian. A `NaN` keeps the platform's canonical bits. */
    f32(v: number): void {
        bits.setFloat32(0, v, true);
        for (let i = 0; i < 4; i++) this.out.push(bits.getUint8(i));
    }

    f64(v: number): void {
        bits.setFloat64(0, v, true);
        for (let i = 0; i < 8; i++) this.out.push(bits.getUint8(i));
    }

    /** A `u` byte count, then the UTF-8 bytes. */
    utf8(text: string): void {
        const bytes = encoder.encode(text);
        this.u32(bytes.length);
        this.raw(bytes);
    }

    finish(): Uint8Array {
        return new Uint8Array(this.out);
    }
}

/** The value types, as bytes. */
const T_F32 = 0x7d;
const T_I32 = 0x7f;

/** The module's extra functions, after the program's: their indices are `funcs.length + …`. */
const F_INIT = 0;
const F_FILL = 1;
const F_RESET = 2;

/** The module's one global: `$fresh`, 1 until the first `$fill` after `$init`. */
const G_FRESH = 0;

/** One function body under construction: locals, instructions, operand depth. */
class Body {
    readonly w = new Writer();
    /** Non-parameter locals of each type; the parameters are declared by the type. */
    private f32Count = 0;
    private i32Count = 0;
    depth = 0;
    maxDepth = 0;

    constructor(readonly params: number) {}

    /** Declare `n` more `f32` locals. Returns the first index. */
    f32Locals(n: number): number {
        const base = this.params + this.f32Count;
        this.f32Count += n;
        return base;
    }

    /** Declare `n` more `i32` locals, after every `f32` local. Returns the first index. */
    i32Locals(n: number): number {
        const base = this.params + this.f32Count + this.i32Count;
        this.i32Count += n;
        return base;
    }

    /** The total local count, parameters included, for the depth bound's cost model. */
    get localCount(): number {
        return this.f32Count + this.i32Count;
    }

    /** The operand stack grew by `n`: track the frame's largest height. */
    push(n = 1): void {
        this.depth += n;
        if (this.depth > this.maxDepth) this.maxDepth = this.depth;
    }

    pop(n = 1): void {
        this.depth -= n;
    }

    /**
     * Declare the locals in their groups and close the body. `leaves` is the operand depth
     * the function must end with: one value for a program function or a math function,
     * zero for the module's own housekeeping functions.
     */
    finish(leaves: number): Uint8Array {
        if (this.depth !== leaves) {
            throw new WasmError(
                `a function body leaves ${this.depth} value(s) on the stack, not ${leaves}`,
            );
        }
        const groups: [number, number][] = [];
        if (this.f32Count > 0) groups.push([this.f32Count, T_F32]);
        if (this.i32Count > 0) groups.push([this.i32Count, T_I32]);
        const out = new Writer();
        out.u32(groups.length);
        for (const [count, type] of groups) {
            out.u32(count);
            out.byte(type);
        }
        out.raw(this.w.finish());
        out.byte(0x0b); // end
        return out.finish();
    }
}

// ── the host table ───────────────────────────────────────────────────────────────

/** The custom section's name. */
const HOST_SECTION = 'moveby.host';
/** The binary form's version. Version 2 keeps one kind form: every kind is a call. */
const HOST_VERSION = 2;

/**
 * An object's kind as the host table carries it: the same shape as the bytecode's
 * `ObjectKind`. One form — every kind is a call — and an argument is tagged beside each
 * literal: the value of `using` slot `i`.
 */
export type HostKind = Omit<ObjectKind, 'args'> & {
    /** A computed argument of the bytecode is a `using` argument here: a word of memory. */
    args: Exclude<ObjectKind['args'][number], { kind: 'computed' }>[];
};

/** One object of the host table: its leaves are `leaves[firstLeaf .. firstLeaf+leafCount)`. */
export interface HostObject {
    name: string;
    firstLeaf: number;
    leafCount: number;
    kind: HostKind;
}

/** One `delta` block of the host table, in the order `$fill` steps them. */
export interface HostBlock {
    /** The block's position in its source file: the number `snapshots()` reports. */
    when: number;
    fields: { name: string; snap: number }[];
}

/** The custom section, decoded: what a host needs and the code cannot hold. */
export interface HostTable {
    version: number;
    dynamic: string[];
    using: string[];
    /** The byte offset of `out[]` in `$memory`. */
    outOffset: number;
    /** Each leaf's path in `out[]` order: a field's name, or `object.property`. */
    leaves: string[];
    objects: HostObject[];
    blocks: HostBlock[];
    /** Bit 0: the debug build, with `counts[]` and `stats()`. */
    debug: boolean;
    /**
     * The debug build only: the byte offset of `counts[0 .. 3L)` — `runs`, then `skips`,
     * then `calls`, one i32 per leaf each. The loader cannot derive it: the memo and the
     * math tables before it are sized by the code.
     */
    countsOffset?: number;
}

/**
 * The functions that compute a kind argument, each once, in the order the output table first
 * names it: the order of the `given[]` words.
 */
function computedArguments(bytecode: Bytecode): number[] {
    const funcs = new Set<number>();
    for (const out of bytecode.outputs) {
        if (out.type !== 'object') continue;
        for (const a of out.kind.args) if (a.kind === 'computed') funcs.add(a.func);
    }
    return [...funcs];
}

/**
 * Build the host table of one program. The leaf paths and the object entries follow the
 * output table; the block entries follow the block table, which `$fill` also follows.
 */
export function hostTableOf(bytecode: Bytecode, countsOffset?: number): HostTable {
    const given = computedArguments(bytecode);
    // `given[]` starts after `in[]`, `out[]`, `last[]` and `on[]`.
    const givenBase =
        bytecode.recordWidth +
        countLeaves(bytecode) +
        bytecode.dynamicFields.length +
        bytecode.blocks.length;
    const leaves: string[] = [];
    const objects: HostObject[] = [];
    for (const out of bytecode.outputs) {
        if (out.type === 'field') {
            leaves.push(out.name);
        } else {
            objects.push({
                name: out.name,
                firstLeaf: leaves.length,
                leafCount: out.properties.length,
                kind: {
                    ...out.kind,
                    args: out.kind.args.map((a) =>
                        a.kind === 'computed'
                            ? { kind: 'using', slot: givenBase + given.indexOf(a.func), path: a.path }
                            : a,
                    ),
                },
            });
            for (const p of out.properties) leaves.push(`${out.name}.${p.name}`);
        }
    }
    return {
        version: HOST_VERSION,
        dynamic: [...bytecode.dynamicFields],
        using: [...bytecode.usingInputs],
        outOffset: 4 * bytecode.recordWidth,
        leaves,
        objects,
        blocks: bytecode.blocks.map((b) => ({
            when: b.when,
            fields: b.fields.map((f) => ({ name: f.name, snap: f.snap })),
        })),
        debug: countsOffset !== undefined,
        ...(countsOffset !== undefined ? { countsOffset } : {}),
    };
}

/**
 * Encode the host table in its binary form: `u` is an unsigned LEB128, `str` is `u` bytes of
 * UTF-8 after a `u` length, `f32` is four little-endian bytes.
 *
 *     table    = version:u  dynamic:vec(str)  using:vec(str)  outOffset:u  leaves:vec(str)
 *                objects:vec(object)  blocks:vec(block)  flags:u  [countsOffset:u]
 *     object   = name:str  firstLeaf:u  leafCount:u  kind
 *     kind     = 0x01 name:str  id:u  args:vec(arg)    every kind is a call
 *     arg      = 0x00 f32                        a number literal
 *              | 0x01 str                        a string literal
 *              | 0x02 slot:u                     the f32 in memory word `slot` (byte 4·slot):
 *                                               a using slot of `in[]`, or a word of `given[]`
 *                                               that `$init` computes from a `with` expression
 *     block    = when:u  fields:vec(field)
 *     field    = name:str  snap:u
 *     vec(x)   = count:u, then count × x
 *
 * `flags` bit 0 says the module is a debug build. Only then `countsOffset:u` follows: where
 * `counts[]` starts. `loadWasm` can derive neither.
 */
export function encodeHostTable(table: HostTable): Uint8Array {
    const w = new Writer();
    w.u32(table.version);
    w.u32(table.dynamic.length);
    table.dynamic.forEach((s) => w.utf8(s));
    w.u32(table.using.length);
    table.using.forEach((s) => w.utf8(s));
    w.u32(table.outOffset);
    w.u32(table.leaves.length);
    table.leaves.forEach((s) => w.utf8(s));
    w.u32(table.objects.length);
    for (const o of table.objects) {
        w.utf8(o.name);
        w.u32(o.firstLeaf);
        w.u32(o.leafCount);
        w.byte(0x01);
        w.utf8(o.kind.name);
        w.u32(o.kind.id);
        w.u32(o.kind.args.length);
        for (const a of o.kind.args) {
            if (a.kind === 'literal') {
                if (typeof a.value === 'number') {
                    w.byte(0x00);
                    w.f32(a.value);
                } else {
                    w.byte(0x01);
                    w.utf8(a.value);
                }
            } else {
                w.byte(0x02);
                w.u32(a.slot);
            }
        }
    }
    w.u32(table.blocks.length);
    for (const b of table.blocks) {
        w.u32(b.when);
        w.u32(b.fields.length);
        for (const f of b.fields) {
            w.utf8(f.name);
            w.u32(f.snap);
        }
    }
    w.u32(table.debug ? 1 : 0);
    if (table.debug) w.u32(table.countsOffset ?? 0);
    return w.finish();
}

/**
 * Read the host table. Throws `LoadError` on a malformed byte stream; the version check is
 * the contract a host from another maker relies on.
 */
export function decodeHostTable(bytes: Uint8Array): HostTable {
    let at = 0;
    const byte = (): number => {
        if (at >= bytes.length) throw new LoadError('the host table ends early');
        return bytes[at++];
    };
    const u32 = (): number => {
        let result = 0;
        let shift = 0;
        for (;;) {
            const b = byte();
            result |= (b & 0x7f) << shift;
            if ((b & 0x80) === 0) break;
            shift += 7;
            if (shift > 28) throw new LoadError('the host table holds an over-long integer');
        }
        return result >>> 0;
    };
    const str = (): string => {
        const len = u32();
        if (at + len > bytes.length) throw new LoadError('the host table ends early');
        const text = decoder.decode(bytes.subarray(at, at + len));
        at += len;
        return text;
    };
    const vec = <T>(read: () => T): T[] => {
        const n = u32();
        const items: T[] = [];
        for (let i = 0; i < n; i++) items.push(read());
        return items;
    };
    const f32v = (): number => {
        if (at + 4 > bytes.length) throw new LoadError('the host table ends early');
        bits.setUint8(0, bytes[at]);
        bits.setUint8(1, bytes[at + 1]);
        bits.setUint8(2, bytes[at + 2]);
        bits.setUint8(3, bytes[at + 3]);
        at += 4;
        return bits.getFloat32(0, true);
    };

    const version = u32();
    if (version !== HOST_VERSION) {
        throw new LoadError(
            `the host table has version ${version}, this reader has ${HOST_VERSION}`,
        );
    }
    const dynamic = vec(str);
    const using = vec(str);
    const outOffset = u32();
    const leaves = vec(str);
    const objects = vec((): HostObject => {
        const name = str();
        const firstLeaf = u32();
        const leafCount = u32();
        const tag = byte();
        if (tag !== 0x01) {
            throw new LoadError(`the host table holds an unknown kind tag 0x${tag.toString(16)}`);
        }
        const kindName = str();
        const id = u32();
        const args = vec((): HostKind['args'][number] => {
            const argTag = byte();
            if (argTag === 0x00) return { kind: 'literal', value: f32v() };
            if (argTag === 0x01) return { kind: 'literal', value: str() };
            if (argTag === 0x02) return { kind: 'using', slot: u32(), path: '' };
            throw new LoadError(
                `the host table holds an unknown argument tag 0x${argTag.toString(16)}`,
            );
        });
        return { name, firstLeaf, leafCount, kind: { type: 'call', name: kindName, id, args } };
    });
    const blocks = vec((): HostBlock => {
        const when = u32();
        const fields = vec((): { name: string; snap: number } => ({ name: str(), snap: u32() }));
        return { when, fields };
    });
    const flags = u32();
    const debug = (flags & 1) !== 0;
    const countsOffset = debug ? u32() : undefined;
    if (at !== bytes.length) throw new LoadError('the host table holds trailing bytes');
    return {
        version,
        dynamic,
        using,
        outOffset,
        leaves,
        objects,
        blocks,
        debug,
        ...(countsOffset !== undefined ? { countsOffset } : {}),
    };
}

// ── what `toWasm` refuses ────────────────────────────────────────────────────────

/**
 * The instruction set `toWasm` lowers: every instruction the compiler emits. An opcode off
 * this list is a fault in the compiler's output, not a legal program, so it throws. `Jump`
 * and `JumpIfFalse` are listed because the walk accepts them, in the `emitBranch` shape
 * only.
 */
const LOWERED = new Set<string>([
    'Push',
    'LoadInput',
    'LoadLocal',
    'StoreLocal',
    'Call',
    'Add',
    'Sub',
    'Mul',
    'Div',
    'Neg',
    'Abs',
    'Sqrt',
    'Max',
    'Min',
    'Clamp',
    'Sign',
    'Step',
    'Mix',
    'Select',
    'Sin',
    'Cos',
    'Exp',
    'Pow',
    'Mod',
    'Lt',
    'Gt',
    'Le',
    'Ge',
    'Eq',
    'Jump',
    'JumpIfFalse',
]);

// ── the stack bound ──────────────────────────────────────────────────────────────

/**
 * One wasm frame costs its locals and its operand height, plus a fixed overhead. Measured
 * on Node 24.11 (`test/proofs/stack-budget.mjs`): a chain of frames with `L` live `f32`
 * locals and an operand height of about 3 runs out of stack at a total of 497,176 bytes,
 * with 20.0 bytes of overhead per frame — the two frame widths agree on both numbers, so
 * the model `20 + 4·(locals + height)` bytes fits the whole range.
 *
 * The bound is half the budget (OQ12): the half above it is the JavaScript the host runs
 * beside the module. The budget is Node's alone (OQ17): a browser engine with a smaller
 * stack, often JavaScriptCore, can trap during a frame on a program this accepts. The
 * host contract in `README.md` names that risk.
 */
const FRAME_OVERHEAD_BYTES = 20;
const STACK_BUDGET_BYTES = 497_176;
const DEPTH_BOUND_BYTES = Math.floor(STACK_BUDGET_BYTES / 2);

/** One function's stack cost: its whole frame, locals and operand height included. */
function frameCostBytes(locals: number, maxDepth: number): number {
    return FRAME_OVERHEAD_BYTES + 4 * (locals + maxDepth);
}

/**
 * The costliest call path from `root`, in bytes, with the path itself. The graph is a DAG
 * (checked before this runs), so a reverse topological relaxation is exact. Iterative on
 * purpose: a chain long enough to matter would overflow the compiler's own stack.
 */
function costliestPath(
    nodeCount: number,
    root: number,
    costOf: (node: number) => number,
    edgesOf: (node: number) => number[],
): { cost: number; path: number[] } {
    const indegree = new Array<number>(nodeCount).fill(0);
    for (let u = 0; u < nodeCount; u++) {
        for (const v of edgesOf(u)) indegree[v]++;
    }
    const queue: number[] = [];
    for (let u = 0; u < nodeCount; u++) {
        if (indegree[u] === 0) queue.push(u);
    }
    const order: number[] = [];
    while (queue.length > 0) {
        const u = queue.shift()!;
        order.push(u);
        for (const v of edgesOf(u)) {
            if (--indegree[v] === 0) queue.push(v);
        }
    }
    const dist = new Array<number>(nodeCount).fill(-1);
    const next = new Array<number>(nodeCount).fill(-1);
    for (let i = order.length - 1; i >= 0; i--) {
        const v = order[i];
        let best = 0;
        let bestNext = -1;
        for (const w of edgesOf(v)) {
            if (dist[w] > best) {
                best = dist[w];
                bestNext = w;
            }
        }
        dist[v] = costOf(v) + best;
        next[v] = bestNext;
    }
    const path = [root];
    for (let v = next[root]; v !== -1; v = next[v]) path.push(v);
    return { cost: dist[root], path };
}

// ── the module's math ────────────────────────────────────────────────────────────

/**
 * The remainder `a % b` of two `f32` values, as JavaScript gives it: the sign of `a`, the
 * magnitude `|a| − q·|b|` with `q = trunc(|a| / |b|)`, `NaN` for an infinite `a`, a zero `b`
 * or a NaN, and `a` itself for an infinite `b`. Then the language's fix `r < 0 → r + |b|`.
 *
 * The magnitude is exact with no loop. `|a| < 2^128` and `|b| ≥ 2^-149`, so the quotient
 * has at most 277 bits. Ten steps remove it from the top, 28 bits each, with the divisor
 * scaled by `2^s` for `s = 252, 224, …, 28, 0`. In each step `r < S·2^28` holds, so the
 * step's quotient `q` has at most 28 bits and `q·S` at most 52: the product is exact in
 * `f64`. `r − q·S` lies in `(−S, S)` and has at most 25 significant bits, so the
 * subtraction is exact too. `trunc(r / S)` can only be one too large — when `r / S` sits
 * just under an integer and rounds up — and the `r < 0 → r + S` fix in the same step
 * undoes that, exactly. After the last step `r` is the remainder, and `f32.demote_f64` is
 * exact on it. The truncated remainder of two floats is exact, so this gives the bits of
 * JavaScript `%` for every input, the same bits `evaluate` gives (Architecture, "Why the
 * tests may use exact equality").
 *
 * The locals: 0 `a`, 1 `b` (`f32`); 2 `|a|`, 3 `|b|`, 4 `r`, 5 `S`, 6 `q` (`f64`);
 * 7 the truncated remainder (`f32`).
 */
export const MODF: MathFunction = (() => {
    const get = (index: number): MathOp => ({ op: 'local.get', index });
    const set = (index: number): MathOp => ({ op: 'local.set', index });
    const pure = (name: MathOpName): MathOp => ({ op: 'pure', name });
    const f64c = (value: number): MathOp => ({ op: 'const', type: 'f64', value });
    const ops: MathOp[] = [];
    // |a| and |b| in f64: `x < 0 ? −x : x`. A NaN keeps its value; the end overrides it.
    for (const [from, to] of [
        [0, 2],
        [1, 3],
    ]) {
        ops.push(get(from), pure('f64.promote_f32'), pure('f64.neg'));
        ops.push(get(from), pure('f64.promote_f32'));
        ops.push(get(from), { op: 'const', type: 'f32', value: 0 }, pure('f32.lt'));
        ops.push({ op: 'select', type: 'f64' }, set(to));
    }
    ops.push(get(2), set(4)); // r = |a|
    for (let s = 252; s >= 0; s -= 28) {
        // S = |b|·2^s, exact: 2^s is a power of two well inside the f64 range.
        ops.push(get(3), f64c(2 ** s), pure('f64.mul'), set(5));
        // q = trunc(r / S); r = r − q·S
        ops.push(get(4), get(5), pure('f64.div'), pure('f64.trunc'), set(6));
        ops.push(get(4), get(6), get(5), pure('f64.mul'), pure('f64.sub'), set(4));
        // r < 0 → r + S: the one-too-large quotient, undone.
        ops.push(get(4), get(5), pure('f64.add'), get(4));
        ops.push(get(4), f64c(0), pure('f64.lt'), { op: 'select', type: 'f64' }, set(4));
    }
    // The magnitude in f32 (exact), with the sign of `a`: its sign bit, so `-0 % b` is −0.
    ops.push(get(4), pure('f32.demote_f64'), pure('f32.neg'));
    ops.push(get(4), pure('f32.demote_f64'));
    ops.push(get(0), pure('i32.reinterpret_f32'), { op: 'const', type: 'i32', value: 0 });
    ops.push(pure('i32.lt_s'), { op: 'select', type: 'f32' }, set(7));
    // An infinite `b` with a finite `a` gives `a`.
    ops.push(get(0), get(7), get(3), f64c(Infinity), pure('f64.eq'));
    ops.push({ op: 'select', type: 'f32' }, set(7));
    // A NaN or infinite `a`, a zero `b` or a NaN `b` gives NaN.
    ops.push({ op: 'const', type: 'f32', value: NaN }, get(7));
    ops.push(get(2), f64c(Infinity), pure('f64.lt'), pure('i32.eqz'));
    ops.push(get(3), f64c(0), pure('f64.eq'), pure('i32.or'));
    ops.push(get(3), get(3), pure('f64.ne'), pure('i32.or'));
    ops.push({ op: 'select', type: 'f32' }, set(7));
    // The language's fix: r < 0 → r + |b|, one f32 addition.
    ops.push(get(7), get(3), pure('f32.demote_f64'), pure('f32.add'), get(7));
    ops.push(get(7), { op: 'const', type: 'f32', value: 0 }, pure('f32.lt'));
    ops.push({ op: 'select', type: 'f32' });
    return {
        params: ['f32', 'f32'],
        result: 'f32',
        locals: ['f32', 'f32', 'f64', 'f64', 'f64', 'f64', 'f64', 'f32'],
        ops,
    };
})();

/** The bytecode instructions the module's math functions serve, in index order. */
const MATH_OPS = ['Sin', 'Cos', 'Exp', 'Pow', 'Mod'] as const;
type MathInstr = (typeof MATH_OPS)[number];
const MATH_LISTS: Record<MathInstr, MathFunction> = {
    Sin: SINF,
    Cos: COSF,
    Exp: EXPF,
    Pow: POWF,
    Mod: MODF,
};

/** The value-type byte of each list type. */
const VALTYPE: Record<MathType, number> = { i32: 0x7f, i64: 0x7e, f32: 0x7d, f64: 0x7c };

/**
 * The opcode of each pure operation, and the operands it takes. The two `trunc_sat`
 * operations carry the `0xfc` prefix; their second byte is the sub-opcode.
 */
const PURE: Record<MathOpName, [number[], number]> = {
    'i32.eqz': [[0x45], 1], 'i32.eq': [[0x46], 2], 'i32.ne': [[0x47], 2],
    'i32.lt_s': [[0x48], 2], 'i32.lt_u': [[0x49], 2], 'i32.gt_s': [[0x4a], 2],
    'i32.gt_u': [[0x4b], 2], 'i32.le_s': [[0x4c], 2], 'i32.le_u': [[0x4d], 2],
    'i32.ge_s': [[0x4e], 2], 'i32.ge_u': [[0x4f], 2],
    'i64.eqz': [[0x50], 1], 'i64.eq': [[0x51], 2], 'i64.ne': [[0x52], 2],
    'i64.lt_s': [[0x53], 2], 'i64.lt_u': [[0x54], 2], 'i64.gt_s': [[0x55], 2],
    'i64.gt_u': [[0x56], 2], 'i64.le_s': [[0x57], 2], 'i64.le_u': [[0x58], 2],
    'i64.ge_s': [[0x59], 2], 'i64.ge_u': [[0x5a], 2],
    'f32.eq': [[0x5b], 2], 'f32.ne': [[0x5c], 2], 'f32.lt': [[0x5d], 2],
    'f32.gt': [[0x5e], 2], 'f32.le': [[0x5f], 2], 'f32.ge': [[0x60], 2],
    'f64.eq': [[0x61], 2], 'f64.ne': [[0x62], 2], 'f64.lt': [[0x63], 2],
    'f64.gt': [[0x64], 2], 'f64.le': [[0x65], 2], 'f64.ge': [[0x66], 2],
    'i32.add': [[0x6a], 2], 'i32.sub': [[0x6b], 2], 'i32.mul': [[0x6c], 2],
    'i32.and': [[0x71], 2], 'i32.or': [[0x72], 2], 'i32.xor': [[0x73], 2],
    'i32.shl': [[0x74], 2], 'i32.shr_s': [[0x75], 2], 'i32.shr_u': [[0x76], 2],
    'i64.add': [[0x7c], 2], 'i64.sub': [[0x7d], 2], 'i64.mul': [[0x7e], 2],
    'i64.and': [[0x83], 2], 'i64.or': [[0x84], 2], 'i64.xor': [[0x85], 2],
    'i64.shl': [[0x86], 2], 'i64.shr_s': [[0x87], 2], 'i64.shr_u': [[0x88], 2],
    'f32.neg': [[0x8c], 1], 'f32.add': [[0x92], 2], 'f32.sub': [[0x93], 2],
    'f32.mul': [[0x94], 2], 'f32.div': [[0x95], 2],
    'f64.neg': [[0x9a], 1], 'f64.floor': [[0x9c], 1], 'f64.trunc': [[0x9d], 1],
    'f64.add': [[0xa0], 2], 'f64.sub': [[0xa1], 2], 'f64.mul': [[0xa2], 2],
    'f64.div': [[0xa3], 2],
    'i32.wrap_i64': [[0xa7], 1], 'i64.extend_i32_s': [[0xac], 1],
    'i64.extend_i32_u': [[0xad], 1], 'f32.demote_f64': [[0xb6], 1],
    'f64.convert_i32_s': [[0xb7], 1], 'f64.convert_i32_u': [[0xb8], 1],
    'f64.convert_i64_u': [[0xba], 1], 'f64.promote_f32': [[0xbb], 1],
    'i32.reinterpret_f32': [[0xbc], 1], 'i64.reinterpret_f64': [[0xbd], 1],
    'f32.reinterpret_i32': [[0xbe], 1], 'f64.reinterpret_i64': [[0xbf], 1],
    'i32.trunc_sat_f64_s': [[0xfc, 0x02], 1], 'i64.trunc_sat_f64_u': [[0xfc, 0x07], 1],
};

/** The load opcode and its natural alignment (log2 of the width) for each table type. */
const LOAD: Record<'i32' | 'i64' | 'f64', [number, number]> = {
    i32: [0x28, 2],
    i64: [0x29, 3],
    f64: [0x2b, 3],
};

/**
 * Rewrite one math list into stack form, so the module stops paying for SSA local traffic.
 * The `Builder` writes every value to a fresh local, so the body is mostly `local.set` and
 * `local.get`: in `cosf`, 1,002 of the 1,205 locals are written once and read once. This
 * pass moves such a value's expression to its read, and the value stays on the operand
 * stack instead of passing through a local.
 *
 * The value of `t` moves when all six conditions hold:
 *
 * 1. `t` is not a parameter: a caller passes each parameter by position, so it stays
 *    declared.
 * 2. the list writes `t` exactly once, with `local.set`. A `local.tee` leaves its value on
 *    the stack, so a write by `tee` cannot move.
 * 3. the list reads `t` exactly once.
 * 4. the read comes after the write: later in the write's own list, or anywhere inside an
 *    arm of a later `if` of that list.
 * 5. the expression writes no local.
 * 6. each local the expression reads is a parameter the list never writes, or a local the
 *    list writes exactly once, before the expression, in the same list or a list that
 *    encloses it.
 *
 * The **expression** of a write is the shortest run of ops just before it, in the same list,
 * that leaves one value on the stack. Its operand counts come from `PURE`, the table the
 * encoder uses. The pass walks each list forward, so an expression can hold moved
 * expressions; after the walk, every local that no op names leaves the declarations.
 *
 * Why the bits do not change. Each op is a function of its operands, and a math list holds
 * no state but its locals and the read-only tables. Condition 6 gives a moved expression
 * the same operand values: nothing it reads changes between its old place and its new one.
 * Conditions 3 and 4 put it at the one read, at the same depth or deeper, so it runs once
 * where the read runs and not at all where the read does not: no load runs that did not
 * run before, so no new trap can occur, and an op that runs nowhere has no result to
 * change. Condition 5 keeps every other op's operands unchanged. The expression leaves one
 * value, and so does the `local.get t` it replaces, so the stack stays balanced. The pass
 * adds no branch and moves nothing backward.
 *
 * `src/math.ts` does not change: `evaluate` still runs the list as `define` built it, so
 * the tests compare the module's bits with the interpreter's on the unchanged list.
 */
export function stackify(fn: MathFunction): MathFunction {
    const p = fn.params.length;

    /** One op's place in the original list: its pre-order number, and its list chain. */
    interface Place {
        seq: number;
        list: readonly MathOp[];
        chain: readonly (readonly MathOp[])[];
    }

    // Conditions 1 to 4 are decided on the original list, before any move.
    const reads = new Map<number, number>();
    const writes = new Map<number, number>();
    const writeAt = new Map<number, Place>();
    const readAt = new Map<number, Place>();
    let seq = 0;
    const scan = (ops: readonly MathOp[], chain: readonly (readonly MathOp[])[]): void => {
        for (const op of ops) {
            const place: Place = { seq: seq++, list: ops, chain };
            if (op.op === 'local.get') {
                reads.set(op.index, (reads.get(op.index) ?? 0) + 1);
                readAt.set(op.index, place);
            } else if (op.op === 'local.set' || op.op === 'local.tee') {
                // A `tee` counts as a write that cannot move (condition 2).
                writes.set(op.index, (writes.get(op.index) ?? 0) + (op.op === 'local.tee' ? 99 : 1));
                if (op.op === 'local.set') writeAt.set(op.index, place);
            } else if (op.op === 'if') {
                scan(op.then, [...chain, op.then]);
                scan(op.else, [...chain, op.else]);
            }
        }
    };
    scan(fn.ops, [fn.ops]);

    /** Condition 4: the read sits in the write's list, after the write. */
    const readAfterWrite = (t: number): boolean => {
        const w = writeAt.get(t);
        const r = readAt.get(t);
        return w !== undefined && r !== undefined && r.chain.includes(w.list) && r.seq > w.seq;
    };
    const candidate = (t: number): boolean =>
        t >= p && writes.get(t) === 1 && reads.get(t) === 1 && readAfterWrite(t);

    /** [values an op pops, values it pushes], as the encoder sees them. */
    const eff = (op: MathOp): [number, number] => {
        switch (op.op) {
            case 'const':
            case 'local.get':
                return [0, 1];
            case 'local.set':
                return [1, 0];
            case 'local.tee':
                return [1, 1];
            case 'select':
                return [3, 1];
            case 'load':
                return [1, 1];
            case 'if':
                return [1, op.type === 'void' ? 0 : 1];
            case 'pure':
                return [PURE[op.name][1], 1];
        }
    };
    const visit = (ops: readonly MathOp[], f: (op: MathOp) => void): void => {
        for (const op of ops) {
            f(op);
            if (op.op === 'if') {
                visit(op.then, f);
                visit(op.else, f);
            }
        }
    };
    const writesIn = (ops: readonly MathOp[]): boolean => {
        let any = false;
        visit(ops, (o) => {
            if (o.op === 'local.set' || o.op === 'local.tee') any = true;
        });
        return any;
    };
    const readsIn = (ops: readonly MathOp[]): Set<number> => {
        const out = new Set<number>();
        visit(ops, (o) => {
            if (o.op === 'local.get') out.add(o.index);
        });
        return out;
    };

    // The forward walk. `pending` holds each moved value's expression, waiting for its one
    // read. `written` is the set of locals written so far, in this list and the lists that
    // enclose it; each arm gets its own copy, and an arm's writes do not reach out.
    const pending = new Map<number, MathOp[]>();
    const run = (ops: readonly MathOp[], outer: ReadonlySet<number>): MathOp[] => {
        const written = new Set(outer);
        const stable = (v: number): boolean =>
            (v < p && !writes.has(v)) || (writes.get(v) === 1 && written.has(v));
        const out: MathOp[] = [];
        for (const op of ops) {
            if (op.op === 'local.get' && pending.has(op.index)) {
                out.push(...pending.get(op.index)!);
                pending.delete(op.index);
                continue;
            }
            if (op.op === 'if') {
                out.push({ ...op, then: run(op.then, written), else: run(op.else, written) });
                continue;
            }
            if (op.op === 'local.set' && candidate(op.index)) {
                // The shortest suffix of `out` that leaves one value: the expression of `t`.
                let need = 1;
                let at = out.length;
                while (need > 0 && at > 0) {
                    at--;
                    const [pop, push] = eff(out[at]);
                    need = need - push + pop;
                }
                const expr = out.slice(at);
                if (need === 0 && !writesIn(expr) && [...readsIn(expr)].every(stable)) {
                    out.length = at;
                    pending.set(op.index, expr);
                    continue;
                }
            }
            if (op.op === 'local.set' || op.op === 'local.tee') written.add(op.index);
            out.push(op);
        }
        return out;
    };
    const moved = run(fn.ops, new Set<number>());

    // Delete every local that no op names, and number the rest again.
    const used = new Set<number>();
    visit(moved, (o) => {
        if (o.op === 'local.get' || o.op === 'local.set' || o.op === 'local.tee') used.add(o.index);
    });
    const renumber = new Map<number, number>();
    const locals = fn.locals.slice(0, p);
    for (let i = 0; i < p; i++) renumber.set(i, i);
    fn.locals.forEach((type, i) => {
        if (i >= p && used.has(i)) {
            renumber.set(i, locals.length);
            locals.push(type);
        }
    });
    const rename = (list: readonly MathOp[]): MathOp[] =>
        list.map((o) => {
            if (o.op === 'local.get' || o.op === 'local.set' || o.op === 'local.tee') {
                const index = renumber.get(o.index);
                if (index === undefined) throw new WasmError(`a math list names local ${o.index}`);
                return { ...o, index };
            }
            return o.op === 'if'
                ? { ...o, then: rename(o.then), else: rename(o.else) }
                : o;
        });
    return { ...fn, locals, ops: rename(moved) };
}

/**
 * Encode one list as a module function, first in stack form: `stackify` moves a value that
 * the list writes once and reads once to its read, so the module runs the same operations
 * on the same operand values, not the list's own `local.set`/`local.get` steps — some
 * later than the list runs them, and some not at all, where the read sits in an arm that
 * does not run. Each op is a function of its operands, so the bits are the list's bits
 * (the rule and its proof are on `stackify`). The locals are regrouped by type, which
 * keeps the declaration short; the remap renames them and changes no step.
 * `regionBase[i]` is the byte address of table `i`.
 *
 * The cost facts are in four-byte units, an `f64` or `i64` counting two, so the depth
 * bound stays conservative for the wide locals of these functions.
 */
function encodeMath(fn: MathFunction, regionBase: readonly number[]): Emitted {
    const list = stackify(fn);
    const params = list.params.length;
    const order = list.locals
        .map((type, index) => ({ type, index }))
        .slice(params)
        .sort((a, b) => VALTYPE[b.type] - VALTYPE[a.type] || a.index - b.index);
    const remap = new Map<number, number>();
    for (let i = 0; i < params; i++) remap.set(i, i);
    order.forEach(({ index }, i) => remap.set(index, params + i));
    const local = (index: number): number => {
        const mapped = remap.get(index);
        if (mapped === undefined) throw new WasmError(`a math list reads local ${index}`);
        return mapped;
    };

    const w = new Writer();
    let depth = 0;
    let maxDepth = 0;
    const push = (): void => {
        depth++;
        if (depth > maxDepth) maxDepth = depth;
    };
    const emit = (ops: readonly MathOp[]): void => {
        for (const op of ops) {
            switch (op.op) {
                case 'const':
                    if (op.type === 'i32') {
                        w.byte(0x41);
                        w.s32(op.value as number);
                    } else if (op.type === 'i64') {
                        // The list holds an i64 in unsigned form; LEB128 wants the signed one.
                        const v = op.value as bigint;
                        w.byte(0x42);
                        w.i64(v >= 1n << 63n ? v - (1n << 64n) : v);
                    } else if (op.type === 'f32') {
                        w.byte(0x43);
                        w.f32(op.value as number);
                    } else {
                        w.byte(0x44);
                        w.f64(op.value as number);
                    }
                    push();
                    break;
                case 'local.get':
                    w.byte(0x20);
                    w.u32(local(op.index));
                    push();
                    break;
                case 'local.set':
                    w.byte(0x21);
                    w.u32(local(op.index));
                    depth--;
                    break;
                case 'local.tee':
                    w.byte(0x22);
                    w.u32(local(op.index));
                    break;
                case 'pure': {
                    const [opcode, operands] = PURE[op.name];
                    w.raw(opcode);
                    depth -= operands;
                    push();
                    break;
                }
                case 'select':
                    w.byte(0x1b);
                    depth -= 3;
                    push();
                    break;
                case 'load': {
                    // base + scale·index + offset: the index is on the stack.
                    const [opcode, align] = LOAD[op.type];
                    w.byte(0x41); // i32.const
                    w.s32(op.scale);
                    push();
                    w.byte(0x6c); // i32.mul
                    depth -= 2;
                    push();
                    w.byte(opcode);
                    w.u32(align);
                    w.u32(regionBase[op.region] + op.offset);
                    depth--;
                    push();
                    break;
                }
                case 'if': {
                    depth--; // the condition
                    w.byte(0x04);
                    w.byte(op.type === 'void' ? 0x40 : VALTYPE[op.type]);
                    const before = depth;
                    emit(op.then);
                    depth = before;
                    // A typed `if` needs its `else`: without one it does not validate.
                    if (op.else.length > 0 || op.type !== 'void') {
                        w.byte(0x05);
                        emit(op.else);
                        depth = before;
                    }
                    w.byte(0x0b);
                    if (op.type !== 'void') push();
                    break;
                }
            }
        }
    };
    emit(list.ops);
    if (depth !== 1) throw new WasmError(`a math list leaves ${depth} values, not 1`);

    // The locals in runs of one type, in the regrouped order.
    const groups: [number, number][] = [];
    for (const { type } of order) {
        const last = groups[groups.length - 1];
        if (last !== undefined && last[1] === VALTYPE[type]) last[0]++;
        else groups.push([1, VALTYPE[type]]);
    }
    const out = new Writer();
    out.u32(groups.length);
    for (const [count, type] of groups) {
        out.u32(count);
        out.byte(type);
    }
    out.raw(w.finish());
    out.byte(0x0b); // end
    const units = (type: MathType): number => (type === 'f64' || type === 'i64' ? 2 : 1);
    return {
        body: out.finish(),
        params,
        returns: true,
        locals: list.locals.reduce((n, type) => n + units(type), 0) - params,
        maxDepth: 2 * maxDepth,
    };
}

/** The bytes of every math table, little-endian, in region order. */
function tableBytes(): Uint8Array[] {
    return MATH_REGIONS.map((region) => {
        const out = new Uint8Array(region.bytes);
        const view = new DataView(out.buffer);
        region.data.forEach((value: number | bigint, i: number) => {
            if (region.type === 'i32') view.setInt32(4 * i, value as number, true);
            else if (region.type === 'i64') view.setBigUint64(8 * i, value as bigint, true);
            else view.setFloat64(8 * i, value as number, true);
        });
        return out;
    });
}

/**
 * One list as a module of its own: the tables at byte 0 and the function exported as `f`,
 * with the list's own parameter and result types (an `i64` crosses as a `BigInt`). This
 * is the encoder `toWasm` uses, with nothing around it, so a test can hold the module's
 * bits against the interpreter's for one operation or for every input of a function.
 */
export function mathModule(fn: MathFunction): Uint8Array {
    const regionBase: number[] = [];
    let address = 0;
    for (const region of MATH_REGIONS) {
        regionBase.push(address);
        address += region.bytes;
    }
    const emitted = encodeMath(fn, regionBase);
    const out = new Writer();
    out.raw(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
    {
        const w = new Writer();
        w.u32(1);
        w.byte(0x60);
        w.u32(fn.params.length);
        fn.params.forEach((type) => w.byte(VALTYPE[type]));
        w.u32(1);
        w.byte(VALTYPE[fn.result]);
        writeSection(out, 1, w.finish());
    }
    {
        const w = new Writer();
        w.u32(1);
        w.u32(0);
        writeSection(out, 3, w.finish());
    }
    {
        const w = new Writer();
        w.u32(1);
        w.byte(0x01);
        w.u32(1);
        w.u32(1);
        writeSection(out, 5, w.finish());
    }
    {
        const w = new Writer();
        w.u32(1);
        w.utf8('f');
        w.byte(0x00);
        w.u32(0);
        writeSection(out, 7, w.finish());
    }
    {
        const w = new Writer();
        w.u32(1);
        w.u32(emitted.body.length);
        w.raw(emitted.body);
        writeSection(out, 10, w.finish());
    }
    {
        const w = new Writer();
        const tables = tableBytes();
        w.u32(tables.length);
        tables.forEach((bytes, i) => {
            w.byte(0x00);
            w.byte(0x41);
            w.s32(regionBase[i]);
            w.byte(0x0b);
            w.u32(bytes.length);
            w.raw(bytes);
        });
        writeSection(out, 11, w.finish());
    }
    return out.finish();
}

// ── the module layout ────────────────────────────────────────────────────────────

/** The regions of `$memory`, in address order. Unused regions have width zero. */
interface Layout {
    /** `in[]`: the input record, at byte 0. */
    inWidth: number;
    /** `out[]`: one f32 per leaf, at byte `4·inWidth`. */
    outOffset: number;
    outWidth: number;
    /** `last[]`: the private copy of the state slots. */
    lastOffset: number;
    lastWidth: number;
    /** `on[]`: one i32 per delta block. */
    onOffset: number;
    onWidth: number;
    /** `given[]`: one f32 per computed kind argument. */
    givenOffset: number;
    givenWidth: number;
    /** The memo: one i32 flag and one f32 value per zero-argument function. */
    memoOffset: number;
    memoWidth: number;
    /** The math tables: a data segment per table, `toWasm` writes them. */
    tablesOffset: number;
    tablesWidth: number;
    /** `counts[]`: the debug build's runs/skips/calls words, always last. */
    countsOffset: number;
    countsWidth: number;
    pages: number;
    bytes: number;
}

// ── the module under construction ────────────────────────────────────────────────

/** One translated function: its body bytes and the shape facts the depth bound needs. */
interface Emitted {
    body: Uint8Array;
    /** The function's parameters. */
    params: number;
    /** Whether the function leaves an `f32` result. */
    returns: boolean;
    /** Non-parameter locals. */
    locals: number;
    /** The largest operand height the function reaches. */
    maxDepth: number;
}

/**
 * The first parameter or local count of the module over an engine limit, or nothing. Each
 * program function takes its arity and holds its frame and four scratch locals; `$init` takes
 * the using inputs; `$fill` takes the dynamic inputs and holds one condition local and one
 * change bit per dynamic input, snapshot slot and leaf. The counts are those `toWasm` declares.
 */
function moduleLimits(bytecode: Bytecode): WasmDiagnostic | undefined {
    const n = bytecode.dynamicFields.length;
    const k = bytecode.usingInputs.length;
    const snapCount = bytecode.recordWidth - n - k;
    const leaves = countLeaves(bytecode);
    const shapes: { name: string; params: number; locals: number; per: string }[] = [
        ...bytecode.funcs.map((f) => ({
            name: `\`${f.name}\``,
            params: f.arity,
            locals: f.frame + 4,
            per: 'parameter',
        })),
        { name: '`$init`', params: k, locals: k, per: 'using input' },
        { name: '`$fill`', params: n, locals: n + 1 + n + snapCount + leaves, per: 'dynamic input' },
    ];
    for (const { name, params, per } of shapes) {
        if (params > MAX_PARAMS) {
            return {
                kind: 'too_many_params',
                message:
                    `${name} takes ${params} parameters, one per ${per}. A module holds no ` +
                    `function of more than ${MAX_PARAMS} parameters, so this program runs on ` +
                    `\`init\` only.`,
            };
        }
    }
    for (const { name, locals } of shapes) {
        if (locals > MAX_LOCALS) {
            return {
                kind: 'too_many_locals',
                message:
                    `${name} needs ${locals} locals. A module holds no function of more than ` +
                    `${MAX_LOCALS} locals, its parameters included, so this program runs on ` +
                    `\`init\` only.`,
            };
        }
    }
    return undefined;
}

/** The module's function index space, in order. */
/**
 * Translate one program into a module. The code below walks the linked bytecode; every
 * throw names a shape the compiler never emits, so a throw is a compiler bug (§10).
 */
export function toWasm(bytecode: Bytecode, options: WasmOptions = {}): ToWasmResult {
    const stats = options.stats ?? false;
    const funcs = bytecode.funcs;
    const code = bytecode.code;
    const n = bytecode.dynamicFields.length;
    const k = bytecode.usingInputs.length;

    // An instruction off the list is a fault in the compiler's output.
    for (const instr of code) {
        if (instr.op === 'Ret') continue;
        if (!LOWERED.has(instr.op)) {
            throw new WasmError(`\`${instr.op}\` is not an instruction toWasm knows`);
        }
    }

    // ── the verifier: nothing is translated until it passes ──────────────────
    {
        const verified = verify(bytecode);
        if (!verified.ok) {
            return {
                ok: false,
                diagnostic: { kind: 'verify', code: verified.code, message: verified.message },
            };
        }
    }

    // ── what a module can hold ───────────────────────────────────────────────
    // The counts first, before anything is encoded: an encoder cannot write a count past
    // its range, and the depth bound would read a frame no module can hold.
    {
        const limit = moduleLimits(bytecode);
        if (limit) return { ok: false, diagnostic: limit };
    }

    // ── the math functions: only those the program calls ─────────────────────
    // They follow `$reset`, in `MATH_OPS` order, so a program function keeps its index.
    const usedMath = MATH_OPS.filter((name) => code.some((instr) => instr.op === name));
    const mathIndexOf = new Map<MathInstr, number>();
    usedMath.forEach((name, i) => mathIndexOf.set(name, funcs.length + 3 + i));
    // The tables serve `sin`, `cos`, `exp` and `pow`; `$mod` reads none.
    const needsTables = usedMath.some((name) => name !== 'Mod');

    // ── the call graph, re-checked ───────────────────────────────────────────
    // The compiler rejects a cycle, and `verify` rejects one again; a module is built only
    // from compiler output, but a hand-built `Bytecode` object goes through here too.
    const { callees, funcIndexOf } = callGraph(bytecode);

    // ── the memo ─────────────────────────────────────────────────────────────
    // One slot per zero-argument function, leaves included: an i32 flag and an f32 value.
    // A frame clears the flags once (and once per delta condition, from phase 5 on), so a
    // zero-argument call costs one pass per frame, whatever the fan-out of its readers.
    const zeroArity = funcs.flatMap((f, i) => (f.arity === 0 ? [i] : []));
    const memoSlotOf = new Map<number, number>();
    zeroArity.forEach((func, slot) => memoSlotOf.set(func, slot));

    // ── the memory layout ────────────────────────────────────────────────────
    // `last[]` is part of the layout from here on — the loader derives `on[]`'s offset
    // from the final region order — but nothing writes it until phase 9.
    const leafCount = countLeaves(bytecode);
    const blockCount = bytecode.blocks.length;
    const layout: Layout = {
        inWidth: bytecode.recordWidth,
        outOffset: 4 * bytecode.recordWidth,
        outWidth: 4 * leafCount,
        lastOffset: 4 * (bytecode.recordWidth + leafCount),
        lastWidth: 4 * n,
        onOffset: 0,
        onWidth: 4 * blockCount,
        givenOffset: 0,
        givenWidth: 4 * computedArguments(bytecode).length,
        memoOffset: 0,
        memoWidth: 8 * zeroArity.length,
        tablesOffset: 0,
        tablesWidth: needsTables ? MATH_REGIONS.reduce((n, r) => n + r.bytes, 0) : 0,
        countsOffset: 0,
        countsWidth: stats ? 12 * leafCount : 0,
        pages: 0,
        bytes: 0,
    };
    sizeMemory(layout);

    // Clear every memo flag: one fresh memo per scope, as `draw` gives one.
    const emitMemoClear = (body: Body): void => {
        for (let slot = 0; slot < zeroArity.length; slot++) {
            body.w.byte(0x41); // i32.const
            body.w.s32(layout.memoOffset + 8 * slot);
            body.push();
            body.w.byte(0x41); // i32.const
            body.w.s32(0);
            body.push();
            body.w.byte(0x36); // i32.store
            body.w.u32(2); // align
            body.w.u32(0); // offset
            body.pop(2);
        }
    };

    // ── the program functions ────────────────────────────────────────────────
    const lowering: Lowering = {
        funcIndexOf,
        memoSlotOf,
        memoOffset: layout.memoOffset,
        mathIndexOf,
    };
    // The leaf index of each leaf function, for the counts and for the skip in `$fill`.
    const leafOfFunc = new Map<number, number>();
    forEachLeaf(bytecode, (leaf, func) => leafOfFunc.set(func, leaf));
    if (stats) lowering.counts = { offset: layout.countsOffset, leaves: leafCount, leafOfFunc };
    let emitted: Emitted[];
    try {
        emitted = funcs.map((_, index) => translateFunc(bytecode, index, lowering));
    } catch (error) {
        if (!(error instanceof BranchShape)) throw error;
        return { ok: false, diagnostic: { kind: 'bad_branch_shape', message: error.message } };
    }
    const regionBase: number[] = [];
    {
        let address = layout.tablesOffset;
        for (const region of MATH_REGIONS) {
            regionBase.push(address);
            address += region.bytes;
        }
    }
    const mathEmitted: Emitted[] = usedMath.map((name) =>
        encodeMath(MATH_LISTS[name], regionBase),
    );

    // ── $init: the using inputs, once ────────────────────────────────────────
    // The values arrive as parameters, in the table's order, and go into the slots after
    // the dynamic inputs. `$init` is their only writer. It also drops every `on[]` flag,
    // so the next frame whose condition holds is a rising edge, and sets `$fresh`, so the
    // next `$fill` runs every leaf: no static slot needs a compare.
    const initBody = new Body(k);
    for (let j = 0; j < k; j++) {
        initBody.w.byte(0x41); // i32.const
        initBody.w.s32(4 * (n + j));
        initBody.push();
        initBody.w.byte(0x20); // local.get
        initBody.w.u32(j);
        initBody.push();
        initBody.w.byte(0x38); // f32.store
        initBody.w.u32(2); // align
        initBody.w.u32(0); // offset
        initBody.pop(2);
    }
    for (let b = 0; b < blockCount; b++) {
        initBody.w.byte(0x41); // i32.const
        initBody.w.s32(layout.onOffset + 4 * b);
        initBody.push();
        initBody.w.byte(0x41); // i32.const
        initBody.w.s32(0);
        initBody.push();
        initBody.w.byte(0x36); // i32.store
        initBody.w.u32(2); // align
        initBody.w.u32(0); // offset
        initBody.pop(2);
    }
    initBody.w.byte(0x41); // i32.const
    initBody.w.s32(1);
    initBody.push();
    initBody.w.byte(0x24); // global.set $fresh
    initBody.w.u32(G_FRESH);
    initBody.pop();
    // Each computed kind argument, once: it reads only using slots, which are now written.
    // Its calls may set memo flags; `$fill` clears them before it reads any.
    const initCallees = computedArguments(bytecode);
    initCallees.forEach((func, i) => {
        initBody.w.byte(0x41); // i32.const
        initBody.w.s32(layout.givenOffset + 4 * i);
        initBody.push();
        initBody.w.byte(0x10); // call
        initBody.w.u32(func);
        initBody.push();
        initBody.w.byte(0x38); // f32.store
        initBody.w.u32(2); // align
        initBody.w.u32(0); // offset
        initBody.pop(2);
    });
    const init: Emitted = finishEmitted(initBody, 0);

    // ── $reset: drop every snapshot ──────────────────────────────────────────
    const resetBody = new Body(0);
    for (let b = 0; b < blockCount; b++) {
        resetBody.w.byte(0x41); // i32.const
        resetBody.w.s32(layout.onOffset + 4 * b);
        resetBody.push();
        resetBody.w.byte(0x41); // i32.const
        resetBody.w.s32(0);
        resetBody.push();
        resetBody.w.byte(0x36); // i32.store
        resetBody.w.u32(2); // align
        resetBody.w.u32(0); // offset
        resetBody.pop(2);
    }
    const reset: Emitted = finishEmitted(resetBody, 0);

    // ── $fill: the frame ─────────────────────────────────────────────────────
    // 1  each dynamic input: its change bit, then `in[i]` and the private copy `last[i]`;
    // 2  each delta block, in table order: the condition, the rising-edge copy with the
    //    change bit of each snapshot slot it writes, and `on[b]`;
    // 3  a fresh memo; each leaf whose reads did not change puts `out[k]` in its memo;
    // 4  each leaf whose reads changed runs, in output order, into `out[k]`;
    // 5  `$fresh = 0`.
    // These are the rules of `Instance.draw`: the change test on the record after the step,
    // a skipped leaf in the memo before any leaf runs, an own-turn run that stores no memo.
    const fillBody = new Body(n);
    const fw = fillBody.w;
    const snapBase = n + k;
    const snapCount = bytecode.recordWidth - snapBase;
    // The f32 locals first, then the i32 ones (`Body` declares them in that order).
    const condLocal = fillBody.f32Locals(1);
    const stateBit = fillBody.i32Locals(n);
    const snapBit = fillBody.i32Locals(snapCount);
    const leafBit = fillBody.i32Locals(leafCount);
    // Each leaf's read-set, in `out[]` order: the `in[]` slots its value depends on.
    const leafReads: (readonly number[])[] = [];
    for (const out of bytecode.outputs) {
        if (out.type === 'field') leafReads.push(out.reads);
        else for (const p of out.properties) leafReads.push(p.reads);
    }

    const i32c = (v: number): void => {
        fw.byte(0x41); // i32.const
        fw.s32(v);
        fillBody.push();
    };
    const localGet = (index: number): void => {
        fw.byte(0x20);
        fw.u32(index);
        fillBody.push();
    };
    const localSet = (index: number): void => {
        fw.byte(0x21);
        fw.u32(index);
        fillBody.pop();
    };
    const fresh = (): void => {
        fw.byte(0x23); // global.get $fresh
        fw.u32(G_FRESH);
        fillBody.push();
    };
    /** One instruction that pops `pops` values and pushes one. */
    const op = (code: number, pops: number): void => {
        fw.byte(code);
        fillBody.pop(pops);
        fillBody.push();
    };
    const load = (code: number): void => {
        fw.byte(code); // i32.load or f32.load
        fw.u32(2);
        fw.u32(0);
    };
    const store = (code: number): void => {
        fw.byte(code); // i32.store or f32.store
        fw.u32(2);
        fw.u32(0);
        fillBody.pop(2);
    };
    /** Push the change bit of one `in[]` slot: state, static (`$fresh`) or snapshot. */
    const changeBit = (slot: number): void => {
        if (slot < n) localGet(stateBit + slot);
        else if (slot < snapBase) fresh();
        else localGet(snapBit + slot - snapBase);
    };

    // 1  the dynamic inputs. The compare is on bits: `+0` and `-0` differ.
    for (let i = 0; i < n; i++) {
        fresh();
        localGet(i);
        op(0xbc, 1); // i32.reinterpret_f32
        i32c(layout.lastOffset + 4 * i);
        load(0x28);
        op(0x47, 2); // i32.ne
        op(0x72, 2); // i32.or
        localSet(stateBit + i);
        i32c(4 * i);
        localGet(i);
        store(0x38); // in[i] = s_i
        i32c(layout.lastOffset + 4 * i);
        localGet(i);
        op(0xbc, 1); // i32.reinterpret_f32
        store(0x36); // last[i] = bits(s_i)
    }
    // A snapshot slot's bit is `$fresh` unless a rising edge writes the slot this frame.
    for (let j = 0; j < snapCount; j++) {
        fresh();
        localSet(snapBit + j);
    }

    // 2  the delta step, in table order: each condition runs with its own cleared memo, a
    // rising edge copies each field into its snapshot slot, and `on[b]` follows the
    // condition. The step runs before any leaf, so every leaf reads this frame's slots.
    // The condition's value is an `f32`; `f32.ne 0` turns it into the `on[]` flag.
    const fillCallees: number[] = [];
    for (const [b, block] of bytecode.blocks.entries()) {
        fillCallees.push(block.cond);
        // A fresh memo for the condition, as `draw` gives one.
        emitMemoClear(fillBody);
        fw.byte(0x10); // call
        fw.u32(block.cond);
        fillBody.push();
        localSet(condLocal);
        // A frame where the block is on and was off is a rising edge. The `on[b]` store
        // comes after the check, so the check reads the flag of the frame before.
        localGet(condLocal);
        fw.byte(0x43); // f32.const
        fw.f32(0);
        fillBody.push();
        op(0x5c, 2); // f32.ne
        fw.byte(0x04); // if (void)
        fw.byte(0x40);
        fillBody.pop();
        {
            i32c(layout.onOffset + 4 * b);
            load(0x28); // on[b]
            op(0x45, 1); // i32.eqz
            fw.byte(0x04); // if (void)
            fw.byte(0x40);
            fillBody.pop();
            for (const f of block.fields) {
                // The slot's change bit: the field differs from the value the slot holds.
                fresh();
                i32c(4 * f.slot);
                load(0x28);
                i32c(4 * f.snap);
                load(0x28);
                op(0x47, 2); // i32.ne
                op(0x72, 2); // i32.or
                localSet(snapBit + f.snap - snapBase);
                // in[f.snap] = in[f.slot]: the slot keeps its old value until here, and
                // the next rising edge compares against it.
                i32c(4 * f.snap);
                i32c(4 * f.slot);
                load(0x2a); // f32.load
                store(0x38); // f32.store
            }
            fw.byte(0x0b); // end
        }
        fw.byte(0x0b); // end
        // on[b] = c != 0 — after the rising-edge check read the flag of the frame
        // before. `f32.ne 0` gives one rule, NaN included.
        i32c(layout.onOffset + 4 * b);
        localGet(condLocal);
        fw.byte(0x43); // f32.const
        fw.f32(0);
        fillBody.push();
        op(0x5c, 2); // f32.ne
        store(0x36); // i32.store
    }

    // 3  a fresh memo for the leaf pass, as `draw` gives one; a leaf whose reads did not
    // change goes into it from `out[k]`, so a changed reader's `Call` costs one read.
    emitMemoClear(fillBody);
    forEachLeaf(bytecode, (leaf, func) => {
        const reads = leafReads[leaf];
        if (reads.length === 0) fresh();
        reads.forEach((slot, r) => {
            changeBit(slot);
            if (r > 0) op(0x72, 2); // i32.or
        });
        localSet(leafBit + leaf);
        localGet(leafBit + leaf);
        op(0x45, 1); // i32.eqz
        fw.byte(0x04); // if (void)
        fw.byte(0x40);
        fillBody.pop();
        {
            const flag = layout.memoOffset + 8 * memoSlotOf.get(func)!;
            i32c(flag + 4);
            i32c(layout.outOffset + 4 * leaf);
            load(0x2a); // f32.load out[k]
            store(0x38); // the memo value
            i32c(flag);
            i32c(1);
            store(0x36); // the memo flag
            if (stats) emitIncrement(fillBody, layout.countsOffset + 4 * (leafCount + leaf));
        }
        fw.byte(0x0b); // end
    });

    // 4  each changed leaf runs on its own turn. That run stores no memo value: in `draw`
    // only a `Ret` back to a `Call` does.
    forEachLeaf(bytecode, (leaf, func) => {
        fillCallees.push(func);
        localGet(leafBit + leaf);
        fw.byte(0x04); // if (void)
        fw.byte(0x40);
        fillBody.pop();
        {
            i32c(layout.outOffset + 4 * leaf); // the address
            fw.byte(0x10); // call
            fw.u32(func);
            fillBody.push(); // the value the leaf leaves
            store(0x38); // out[k]
            if (stats) emitIncrement(fillBody, layout.countsOffset + 4 * leaf);
        }
        fw.byte(0x0b); // end
    });

    // 5  the next frame is not the first.
    i32c(0);
    fw.byte(0x24); // global.set $fresh
    fw.u32(G_FRESH);
    fillBody.pop();
    const fill: Emitted = finishEmitted(fillBody, 0);

    // ── the depth bound (OQ12, OQ17) ─────────────────────────────────────────
    // The nodes are the program functions, `$init`, `$fill`, `$reset` and the math
    // functions; a program function's edges include the math functions it calls. `$fill`
    // is a root, and so is `$init` when it computes a kind argument. A legal program can
    // exceed the bound, so the refusal is a diagnostic, not a throw.
    {
        const bodies = [...emitted, init, fill, reset, ...mathEmitted];
        const fillNode = funcs.length + F_FILL;
        const initNode = funcs.length + F_INIT;
        const mathCallees = funcs.map((f) => {
            const targets = new Set<number>();
            for (let pc = f.entry; pc < f.entry + f.len; pc++) {
                const target = mathIndexOf.get(code[pc].op as MathInstr);
                if (target !== undefined) targets.add(target);
            }
            return [...targets];
        });
        const costOf = (node: number): number =>
            frameCostBytes(
                bodies[node].params + bodies[node].locals,
                bodies[node].maxDepth,
            );
        const edgesOf = (node: number): number[] => {
            if (node === fillNode) return fillCallees;
            if (node === initNode) return initCallees;
            // `$reset` and the math functions call nothing.
            return node < funcs.length ? [...callees[node], ...mathCallees[node]] : [];
        };
        const roots = initCallees.length > 0 ? [fillNode, initNode] : [fillNode];
        const { cost, path } = roots
            .map((from) => costliestPath(bodies.length, from, costOf, edgesOf))
            .reduce((a, b) => (b.cost > a.cost ? b : a));
        if (cost > DEPTH_BOUND_BYTES) {
            const name = (node: number): string =>
                node === fillNode
                    ? '$fill'
                    : node === initNode
                      ? '$init'
                      : node < funcs.length
                      ? `\`${funcs[node].name}\``
                      : `$${usedMath[node - funcs.length - 3].toLowerCase()}`;
            const names = path.map(name);
            const described =
                names.length <= 6
                    ? names.join(' → ')
                    : `${names.slice(0, 3).join(' → ')} → … → ${names
                          .slice(-2)
                          .join(' → ')} (${names.length} functions)`;
            return {
                ok: false,
                diagnostic: {
                    kind: 'depth',
                    message:
                        `the costliest call path costs ${cost} bytes of stack, over the ` +
                        `bound of ${DEPTH_BOUND_BYTES} (half of the ${STACK_BUDGET_BYTES} ` +
                        `bytes Node measured): ${described}`,
                },
            };
        }
    }

    // ── sections ─────────────────────────────────────────────────────────────
    const bodies = [...emitted, init, fill, reset, ...mathEmitted];
    for (const [i, body] of bodies.entries()) {
        if (body.body.length > MAX_BODY_BYTES) {
            const name =
                i < funcs.length ? `\`${funcs[i].name}\`` : ['$init', '$fill', '$reset'][i - funcs.length] ?? 'a math function';
            return {
                ok: false,
                diagnostic: {
                    kind: 'body_too_long',
                    message:
                        `the body of ${name} is ${body.body.length} bytes. A module holds no ` +
                        `function body longer than ${MAX_BODY_BYTES} bytes, so this program ` +
                        `runs on \`init\` only.`,
                },
            };
        }
    }
    const typeIndex = new Map<string, number>();
    const typeOf = (params: number, result: boolean): number => {
        const key = `${params}:${result ? 'f' : 'v'}`;
        let index = typeIndex.get(key);
        if (index === undefined) {
            index = typeIndex.size;
            typeIndex.set(key, index);
        }
        return index;
    };
    const signatures = bodies.map((f) => typeOf(f.params, f.returns));

    const out = new Writer();
    out.raw(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));

    // type
    {
        const w = new Writer();
        w.u32(typeIndex.size);
        for (const [key] of [...typeIndex.entries()].sort((a, b) => a[1] - b[1])) {
            const [params, result] = key.split(':');
            w.byte(0x60);
            w.u32(Number(params));
            for (let i = 0; i < Number(params); i++) w.byte(T_F32);
            if (result === 'f') {
                w.u32(1);
                w.byte(T_F32);
            } else {
                w.u32(0);
            }
        }
        writeSection(out, 1, w.finish());
    }
    // function
    {
        const w = new Writer();
        w.u32(signatures.length);
        signatures.forEach((s) => w.u32(s));
        writeSection(out, 3, w.finish());
    }
    // memory: one, fixed, never grows
    {
        const w = new Writer();
        w.u32(1);
        w.byte(0x01); // min and max
        w.u32(layout.pages);
        w.u32(layout.pages);
        writeSection(out, 5, w.finish());
    }
    // global: $fresh, a mutable i32 that starts at 1
    {
        const w = new Writer();
        w.u32(1);
        w.byte(T_I32);
        w.byte(0x01); // mutable
        w.byte(0x41); // i32.const
        w.s32(1);
        w.byte(0x0b); // end
        writeSection(out, 6, w.finish());
    }
    // export
    {
        const w = new Writer();
        const entries: [string, number, number][] = [
            ['$memory', 0x02, 0],
            ['$init', 0x00, funcs.length + F_INIT],
            ['$fill', 0x00, funcs.length + F_FILL],
            ['$reset', 0x00, funcs.length + F_RESET],
        ];
        w.u32(entries.length);
        for (const [name, kind, index] of entries) {
            w.utf8(name);
            w.byte(kind);
            w.u32(index);
        }
        writeSection(out, 7, w.finish());
    }
    // code
    {
        const w = new Writer();
        w.u32(bodies.length);
        for (const f of bodies) {
            w.u32(f.body.length);
            w.raw(f.body);
        }
        writeSection(out, 10, w.finish());
    }
    // data: the math tables, one active segment per table, written at instantiation
    if (needsTables) {
        const w = new Writer();
        const tables = tableBytes();
        w.u32(tables.length);
        tables.forEach((bytes, i) => {
            w.byte(0x00); // active, memory 0
            w.byte(0x41); // i32.const
            w.s32(regionBase[i]);
            w.byte(0x0b); // end
            w.u32(bytes.length);
            w.raw(bytes);
        });
        writeSection(out, 11, w.finish());
    }
    // custom: the host table
    {
        const w = new Writer();
        w.utf8(HOST_SECTION);
        w.raw(encodeHostTable(hostTableOf(bytecode, stats ? layout.countsOffset : undefined)));
        writeSection(out, 0, w.finish());
    }

    return { ok: true, bytes: out.finish() };
}

/** Write one section: id, payload length, payload. */
function writeSection(out: Writer, id: number, payload: Uint8Array): void {
    out.byte(id);
    out.u32(payload.length);
    out.raw(payload);
}

/** The memory's regions, sized from what the translated code uses. */
function sizeMemory(layout: Layout): void {
    let cursor = layout.outOffset + layout.outWidth;
    layout.lastOffset = cursor;
    cursor += layout.lastWidth;
    layout.onOffset = cursor;
    cursor += layout.onWidth;
    layout.givenOffset = cursor;
    cursor += layout.givenWidth;
    layout.memoOffset = cursor;
    cursor += layout.memoWidth;
    // The tables hold `i64` and `f64` words: an eight-byte boundary keeps every load aligned.
    if (layout.tablesWidth > 0) cursor = 8 * Math.ceil(cursor / 8);
    layout.tablesOffset = cursor;
    cursor += layout.tablesWidth;
    layout.countsOffset = cursor;
    cursor += layout.countsWidth;
    layout.bytes = cursor;
    layout.pages = Math.max(1, Math.ceil(cursor / 65536));
}

/** One leaf per output value: fields are one leaf, objects one per property. */
function countLeaves(bytecode: Bytecode): number {
    let count = 0;
    for (const out of bytecode.outputs) {
        count += out.type === 'field' ? 1 : out.properties.length;
    }
    return count;
}

/** Walk every leaf in output order: `leaf` is its `out[]` index, `func` its function index. */
function forEachLeaf(
    bytecode: Bytecode,
    visit: (leaf: number, func: number) => void,
): void {
    let leaf = 0;
    for (const out of bytecode.outputs) {
        if (out.type === 'field') {
            visit(leaf++, out.func);
        } else {
            for (const p of out.properties) visit(leaf++, p.func);
        }
    }
}

/**
 * The call graph over the linked code, re-checked: a cycle would run for ever, and Proof
 * B's premise would be false for this module. The compiler rejects one; this is the second
 * check (`CLAUDE.md` §10, commitment 5). Returns each function's callees, by index, and
 * the function index of every entry point.
 */
function callGraph(bytecode: Bytecode): {
    callees: number[][];
    funcIndexOf: Map<number, number>;
} {
    const funcs = bytecode.funcs;
    const funcIndexOf = new Map<number, number>(funcs.map((f, i) => [f.entry, i] as const));
    const callees: number[][] = funcs.map(() => []);
    funcs.forEach((f, i) => {
        for (let pc = f.entry; pc < f.entry + f.len; pc++) {
            const instr = bytecode.code[pc];
            if (instr.op === 'Call') {
                const callee = funcIndexOf.get(instr.target);
                if (callee === undefined) {
                    throw new WasmError(
                        `a Call at ${pc} targets ${instr.target}, which is no function entry`,
                    );
                }
                callees[i].push(callee);
            }
        }
    });
    // Cycle check over the same edges: an iterative depth-first search, because a chain
    // long enough to matter would overflow the compiler's own stack.
    {
        const WHITE = 0;
        const GRAY = 1;
        const BLACK = 2;
        const colour = new Array<number>(funcs.length).fill(WHITE);
        const stack: { node: number; edge: number }[] = [];
        const push = (node: number): void => {
            if (colour[node] === BLACK) return;
            if (colour[node] === GRAY) {
                const cycle = [node];
                for (let i = stack.length - 1; stack[i].node !== node; i--) {
                    cycle.push(stack[i].node);
                }
                cycle.push(node);
                throw new WasmError(
                    `the call graph holds a cycle: ${cycle
                        .slice(0, -1)
                        .reverse()
                        .map((j) => `\`${funcs[j].name}\``)
                        .join(' → ')}`,
                );
            }
            colour[node] = GRAY;
            stack.push({ node, edge: 0 });
        };
        for (let root = 0; root < funcs.length; root++) {
            push(root);
            while (stack.length > 0) {
                const top = stack[stack.length - 1];
                if (top.edge < callees[top.node].length) {
                    const callee = callees[top.node][top.edge++];
                    push(callee);
                } else {
                    colour[top.node] = BLACK;
                    stack.pop();
                }
            }
        }
    }
    return { callees, funcIndexOf };
}

/** Close one body into an `Emitted`. `leaves` is the value count the body must end with. */
function finishEmitted(body: Body, leaves: number): Emitted {
    return {
        body: body.finish(leaves),
        params: body.params,
        returns: leaves > 0,
        locals: body.localCount,
        maxDepth: body.maxDepth,
    };
}

/** What the translator needs beyond the bytecode: the call graph and the memo layout. */
interface Lowering {
    /** The function index of every entry point. */
    funcIndexOf: Map<number, number>;
    /** The memo slot of every zero-arity function, by function index. */
    memoSlotOf: Map<number, number>;
    /** The memo region's byte offset. */
    memoOffset: number;
    /** The function index of each math function the program calls. */
    mathIndexOf: Map<MathInstr, number>;
    /**
     * The debug build's counts: where `counts[]` starts, the leaf count `L`, and the leaf
     * index of each leaf function. A `Call` that misses the memo and enters a leaf adds one
     * to its `calls` word. Absent in a release build.
     */
    counts?: { offset: number; leaves: number; leafOfFunc: Map<number, number> };
}

/** `counts[address] += 1`: the debug build's one increment shape, and nothing else. */
function emitIncrement(body: Body, address: number): void {
    body.w.byte(0x41); // i32.const
    body.w.s32(address);
    body.push();
    body.w.byte(0x41); // i32.const
    body.w.s32(address);
    body.push();
    body.w.byte(0x28); // i32.load
    body.w.u32(2);
    body.w.u32(0);
    body.w.byte(0x41); // i32.const
    body.w.s32(1);
    body.push();
    body.w.byte(0x6a); // i32.add
    body.pop();
    body.w.byte(0x36); // i32.store
    body.w.u32(2);
    body.w.u32(0);
    body.pop(2);
}

/**
 * Translate one program function. The `emitBranch` shape — condition, `JumpIfFalse → else`,
 * first arm, `Jump → join`, second arm — becomes `f32.ne 0` and `if/else`, so NaN takes the
 * first arm exactly as `JumpIfFalse` leaves it. Every jump must sit in that shape and point
 * forward; anything else is a compiler bug.
 */
function translateFunc(bytecode: Bytecode, index: number, lowering: Lowering): Emitted {
    const f = bytecode.funcs[index];
    const code = bytecode.code;
    const start = f.entry;
    const end = f.entry + f.len;
    const body = new Body(f.arity);
    body.f32Locals(f.frame - f.arity + 4); // frame slots, then four scratch locals
    const scratch = f.frame; // a shared f32 scratch local, past the frame slots

    if (code[end - 1]?.op !== 'Ret') {
        throw new WasmError(`\`${f.name}\` does not end with Ret`);
    }

    /**
     * Emit the instructions of `[from, to)` at the current depth. The range leaves exactly
     * one value: it is an arm, or the function body up to its `Ret`.
     */
    const walk = (from: number, to: number): void => {
        let pc = from;
        while (pc < to) {
            const instr: Op = code[pc];
            switch (instr.op) {
                case 'Push':
                    body.w.byte(0x43); // f32.const
                    body.w.f32(f32(instr.value));
                    body.push();
                    pc++;
                    break;

                case 'LoadInput':
                    // The record lives in memory at byte 0, so any function reads any slot.
                    body.w.byte(0x41); // i32.const
                    body.w.s32(0);
                    body.push();
                    body.w.byte(0x2a); // f32.load
                    body.w.u32(2); // align
                    body.w.u32(4 * instr.index);
                    body.pop();
                    body.push();
                    pc++;
                    break;

                case 'Add':
                case 'Sub':
                case 'Mul':
                case 'Div': {
                    const op = { Add: 0x92, Sub: 0x93, Mul: 0x94, Div: 0x95 }[instr.op];
                    body.w.byte(op);
                    body.pop();
                    pc++;
                    break;
                }
                case 'Neg':
                    body.w.byte(0x8c); // f32.neg
                    pc++;
                    break;

                case 'Lt':
                case 'Gt':
                case 'Le':
                case 'Ge':
                case 'Eq': {
                    const op = { Lt: 0x5d, Gt: 0x5e, Le: 0x5f, Ge: 0x60, Eq: 0x5b }[instr.op];
                    body.w.byte(op);
                    body.pop(); // two values become one i32
                    body.w.byte(0xb3); // f32.convert_i32_u
                    pc++;
                    break;
                }

                case 'LoadLocal':
                    body.w.byte(0x20); // local.get
                    body.w.u32(instr.index);
                    body.push();
                    pc++;
                    break;

                case 'StoreLocal':
                    if (instr.index >= f.frame) {
                        throw new WasmError(
                            `a StoreLocal at ${pc} in \`${f.name}\` writes slot ${instr.index}, ` +
                                `past the frame window of ${f.frame}`,
                        );
                    }
                    body.w.byte(0x21); // local.set
                    body.w.u32(instr.index);
                    body.pop();
                    pc++;
                    break;

                case 'Call': {
                    const callee = lowering.funcIndexOf.get(instr.target);
                    if (callee === undefined) {
                        throw new WasmError(
                            `a Call at ${pc} in \`${f.name}\` targets ${instr.target}, ` +
                                'which is no function entry',
                        );
                    }
                    if (bytecode.funcs[callee].arity !== instr.arity) {
                        throw new WasmError(
                            `a Call at ${pc} in \`${f.name}\` passes ${instr.arity} value(s) ` +
                                `to \`${bytecode.funcs[callee].name}\`, which takes ` +
                                `${bytecode.funcs[callee].arity}`,
                        );
                    }
                    if (instr.arity > 0) {
                        // Wasm passes arguments as parameters: no frame window, no fpDelta.
                        body.w.byte(0x10); // call
                        body.w.u32(callee);
                        body.pop(instr.arity);
                        body.push();
                        pc++;
                        break;
                    }
                    // A zero-argument call, once per frame: the memo. If the flag is set,
                    // the value is in memory; if not, the call runs, stores its value and
                    // sets its flag, and the value stays on the stack.
                    const slot = lowering.memoSlotOf.get(callee)!;
                    const flag = lowering.memoOffset + 8 * slot;
                    const value = flag + 4;
                    body.w.byte(0x41); // i32.const
                    body.w.s32(flag);
                    body.push();
                    body.w.byte(0x28); // i32.load
                    body.w.u32(2); // align
                    body.w.u32(0); // offset
                    body.pop();
                    body.push();
                    body.w.byte(0x04); // if
                    body.w.byte(T_F32); // (result f32)
                    body.pop();
                    // the hit: the value is already stored
                    body.w.byte(0x41); // i32.const
                    body.w.s32(value);
                    body.push();
                    body.w.byte(0x2a); // f32.load
                    body.w.u32(2); // align
                    body.w.u32(0); // offset
                    // the miss: run the call, remember its value, pass it on
                    body.w.byte(0x05); // else
                    body.depth = body.depth - 1; // the hit's value is gone at the boundary
                    // The debug build counts an entry into a leaf, as `draw` counts `calls`.
                    const calledLeaf = lowering.counts?.leafOfFunc.get(callee);
                    if (lowering.counts !== undefined && calledLeaf !== undefined) {
                        const { offset, leaves } = lowering.counts;
                        emitIncrement(body, offset + 4 * (2 * leaves + calledLeaf));
                    }
                    body.w.byte(0x10); // call
                    body.w.u32(callee);
                    body.push();
                    body.w.byte(0x21); // local.set
                    body.w.u32(scratch);
                    body.pop();
                    body.w.byte(0x41); // i32.const
                    body.w.s32(value);
                    body.push();
                    body.w.byte(0x20); // local.get
                    body.w.u32(scratch);
                    body.push();
                    body.w.byte(0x38); // f32.store
                    body.w.u32(2); // align
                    body.w.u32(0); // offset
                    body.pop(2);
                    body.w.byte(0x41); // i32.const
                    body.w.s32(flag);
                    body.push();
                    body.w.byte(0x41); // i32.const
                    body.w.s32(1);
                    body.push();
                    body.w.byte(0x36); // i32.store
                    body.w.u32(2); // align
                    body.w.u32(0); // offset
                    body.pop(2);
                    body.w.byte(0x20); // local.get
                    body.w.u32(scratch);
                    body.push();
                    body.w.byte(0x0b); // end
                    pc++;
                    break;
                }

                case 'Sin':
                case 'Cos':
                case 'Exp':
                case 'Pow':
                case 'Mod': {
                    // The module's own function, encoded from the list `evaluate` runs.
                    const target = lowering.mathIndexOf.get(instr.op);
                    if (target === undefined) {
                        throw new WasmError(`\`${instr.op}\` has no math function`);
                    }
                    body.w.byte(0x10); // call
                    body.w.u32(target);
                    body.pop(MATH_LISTS[instr.op].params.length);
                    body.push();
                    pc++;
                    break;
                }

                case 'Abs':
                    body.w.byte(0x8b); // f32.abs
                    pc++;
                    break;

                case 'Sqrt':
                    body.w.byte(0x91); // f32.sqrt
                    pc++;
                    break;

                case 'Max':
                    body.w.byte(0x97); // f32.max
                    body.pop();
                    pc++;
                    break;

                case 'Min':
                    body.w.byte(0x96); // f32.min
                    body.pop();
                    pc++;
                    break;

                case 'Clamp': {
                    // The stack holds [x, lo, hi]: x.max(lo).min(hi), as the interpreter
                    // computes it. The NaN of an input propagates through both, and `-0`
                    // and `+0` keep their order.
                    body.w.byte(0x21); // local.set — hi aside
                    body.w.u32(scratch);
                    body.pop();
                    body.w.byte(0x97); // f32.max — max(x, lo)
                    body.pop();
                    body.w.byte(0x20); // local.get
                    body.w.u32(scratch);
                    body.push();
                    body.w.byte(0x96); // f32.min — min(max(x, lo), hi)
                    body.pop();
                    pc++;
                    break;
                }

                case 'Sign': {
                    // NaN stays NaN; the sign of both zeros is zero; the rest is −1 or 1.
                    body.w.byte(0x21); // local.set
                    body.w.u32(scratch);
                    body.pop();
                    const d = body.depth;
                    body.w.byte(0x20); // local.get
                    body.w.u32(scratch);
                    body.push();
                    body.w.byte(0x20); // local.get
                    body.w.u32(scratch);
                    body.push();
                    body.w.byte(0x5c); // f32.ne
                    body.pop(2);
                    body.push();
                    body.w.byte(0x04); // if (result f32)
                    body.w.byte(T_F32);
                    body.pop();
                    body.w.byte(0x20); // local.get
                    body.w.u32(scratch);
                    body.push();
                    body.w.byte(0x05); // else
                    body.depth = d;
                    body.w.byte(0x20); // local.get
                    body.w.u32(scratch);
                    body.push();
                    body.w.byte(0x43); // f32.const
                    body.w.f32(0);
                    body.push();
                    body.w.byte(0x5b); // f32.eq
                    body.pop(2);
                    body.push();
                    body.w.byte(0x04); // if (result f32)
                    body.w.byte(T_F32);
                    body.pop();
                    body.w.byte(0x43); // f32.const
                    body.w.f32(0);
                    body.push();
                    body.w.byte(0x05); // else
                    body.depth = d;
                    body.w.byte(0x20); // local.get
                    body.w.u32(scratch);
                    body.push();
                    body.w.byte(0x43); // f32.const
                    body.w.f32(0);
                    body.push();
                    body.w.byte(0x5d); // f32.lt
                    body.pop(2);
                    body.push();
                    body.w.byte(0x04); // if (result f32)
                    body.w.byte(T_F32);
                    body.pop();
                    body.w.byte(0x43); // f32.const
                    body.w.f32(-1);
                    body.push();
                    body.w.byte(0x05); // else
                    body.depth = d;
                    body.w.byte(0x43); // f32.const
                    body.w.f32(1);
                    body.push();
                    body.w.byte(0x0b); // end
                    body.w.byte(0x0b); // end
                    body.w.byte(0x0b); // end
                    pc++;
                    break;
                }

                case 'Step': {
                    // The stack holds [edge, x]; `x < edge` gives 0, else 1.
                    const s0 = scratch;
                    const s1 = scratch + 1;
                    body.w.byte(0x21); // local.set
                    body.w.u32(s1); // x
                    body.pop();
                    body.w.byte(0x21); // local.set
                    body.w.u32(s0); // edge
                    body.pop();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s1);
                    body.push();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s0);
                    body.push();
                    body.w.byte(0x5d); // f32.lt
                    body.pop(2);
                    body.push();
                    body.w.byte(0x04); // if (result f32)
                    body.w.byte(T_F32);
                    body.pop();
                    body.w.byte(0x43); // f32.const
                    body.w.f32(0);
                    body.push();
                    body.w.byte(0x05); // else
                    body.pop();
                    body.w.byte(0x43); // f32.const
                    body.w.f32(1);
                    body.push();
                    body.w.byte(0x0b); // end
                    pc++;
                    break;
                }

                case 'Mix': {
                    // The stack holds [a, b, t]: (1 − t)·a + t·b, every step in f32.
                    const s0 = scratch;
                    const s1 = scratch + 1;
                    const s2 = scratch + 2;
                    body.w.byte(0x21); // local.set
                    body.w.u32(s2); // t
                    body.pop();
                    body.w.byte(0x21); // local.set
                    body.w.u32(s1); // b
                    body.pop();
                    body.w.byte(0x21); // local.set
                    body.w.u32(s0); // a
                    body.pop();
                    body.w.byte(0x43); // f32.const
                    body.w.f32(1);
                    body.push();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s2);
                    body.push();
                    body.w.byte(0x93); // f32.sub — 1 − t
                    body.pop();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s0);
                    body.push();
                    body.w.byte(0x94); // f32.mul — (1 − t)·a
                    body.pop();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s2);
                    body.push();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s1);
                    body.push();
                    body.w.byte(0x94); // f32.mul — t·b
                    body.pop();
                    body.w.byte(0x92); // f32.add
                    body.pop();
                    pc++;
                    break;
                }

                case 'Select': {
                    // The stack holds [edge, x, a, b]: `x < edge` picks a, else b.
                    const s0 = scratch;
                    const s1 = scratch + 1;
                    const s2 = scratch + 2;
                    const s3 = scratch + 3;
                    body.w.byte(0x21); // local.set
                    body.w.u32(s3); // b
                    body.pop();
                    body.w.byte(0x21); // local.set
                    body.w.u32(s2); // a
                    body.pop();
                    body.w.byte(0x21); // local.set
                    body.w.u32(s1); // x
                    body.pop();
                    body.w.byte(0x21); // local.set
                    body.w.u32(s0); // edge
                    body.pop();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s1);
                    body.push();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s0);
                    body.push();
                    body.w.byte(0x5d); // f32.lt
                    body.pop(2);
                    body.push();
                    body.w.byte(0x04); // if (result f32)
                    body.w.byte(T_F32);
                    body.pop();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s2);
                    body.push();
                    body.w.byte(0x05); // else
                    body.pop();
                    body.w.byte(0x20); // local.get
                    body.w.u32(s3);
                    body.push();
                    body.w.byte(0x0b); // end
                    pc++;
                    break;
                }

                case 'Jump':
                    throw new BranchShape(
                        `a Jump at ${pc} in \`${f.name}\` has no JumpIfFalse before it. ` +
                            'Jumps are legal only in the emitBranch shape: the condition, JumpIfFalse → else, ' +
                            'the first arm, Jump → join, the second arm.',
                    );

                case 'JumpIfFalse': {
                    // The emitBranch shape, re-checked: the else arm starts right after
                    // the Jump that ends the first arm, and the join follows the second arm.
                    const toElse = instr.target;
                    if (toElse <= pc) {
                        throw new BranchShape(
                            `a jump at ${pc} in \`${f.name}\` goes backward, to ${toElse}. ` +
                                'Jumps are forward only: a backward jump is an infinite loop in the module.',
                        );
                    }
                    if (toElse >= end) {
                        throw new BranchShape(
                            `a jump at ${pc} in \`${f.name}\` leaves its function, to ${toElse}`,
                        );
                    }
                    const jumpBefore = code[toElse - 1];
                    if (jumpBefore.op !== 'Jump') {
                        throw new BranchShape(
                            `a JumpIfFalse at ${pc} in \`${f.name}\` is not in the emitBranch shape: ` +
                                'the instruction before its target must be the Jump that ends the first arm',
                        );
                    }
                    if (jumpBefore.target <= toElse - 1) {
                        throw new BranchShape(
                            `a jump at ${toElse - 1} in \`${f.name}\` goes backward, to ${jumpBefore.target}. ` +
                                'Jumps are forward only: a backward jump is an infinite loop in the module.',
                        );
                    }
                    const join = jumpBefore.target;
                    if (join > end - 1) {
                        throw new BranchShape(
                            `a jump at ${pc} in \`${f.name}\` leaves its function, to ${join}`,
                        );
                    }
                    if (join > to) {
                        throw new BranchShape(
                            `a jump at ${pc} in \`${f.name}\` leaves its arm, to ${join}`,
                        );
                    }
                    // The condition is on the stack. `f32.ne 0` makes one rule for every
                    // condition: NaN takes the first arm, as it does for `JumpIfFalse`.
                    const d = body.depth - 1;
                    body.w.byte(0x43); // f32.const
                    body.w.f32(0);
                    body.push();
                    body.w.byte(0x5c); // f32.ne
                    body.pop(2);
                    body.push();
                    body.w.byte(0x04); // if
                    body.w.byte(T_F32); // (result f32)
                    body.pop();
                    walk(pc + 1, toElse - 1);
                    if (body.depth !== d + 1) {
                        throw new BranchShape(
                            `the first arm at ${pc + 1} in \`${f.name}\` leaves ` +
                                `${body.depth - d} value(s), not one`,
                        );
                    }
                    body.w.byte(0x05); // else
                    body.depth = d; // the arm's value is gone at the block boundary
                    walk(toElse, join);
                    if (body.depth !== d + 1) {
                        throw new BranchShape(
                            `the second arm at ${toElse} in \`${f.name}\` leaves ` +
                                `${body.depth - d} value(s), not one`,
                        );
                    }
                    body.w.byte(0x0b); // end: the block's result is the arm's value
                    pc = join;
                    break;
                }

                case 'Ret':
                    throw new BranchShape(
                        `\`${f.name}\` holds a Ret at ${pc}, before its last instruction`,
                    );

                default: {
                    // Every instruction has an arm: a new one is a type error here.
                    const unknown: never = instr;
                    throw new WasmError(`an instruction toWasm does not know: ${String(unknown)}`);
                }
            }
        }
    };

    walk(start, end - 1);
    if (body.depth !== 1) {
        throw new WasmError(
            `\`${f.name}\` leaves ${body.depth} value(s) at its Ret, not one`,
        );
    }
    return finishEmitted(body, 1);
}

// ── the loader ───────────────────────────────────────────────────────────────────

/** What `loadWasm` returns: the `init` call a host makes once. */
export interface WasmLoader {
    /**
     * Bind the module to its using values. Every declared using input must appear as an
     * own key; a missing one throws `InitError`, exactly as the interpreter's `init` does.
     * Each call makes its own instance, so two instances share no memory.
     */
    init(statics: UsingValues): WasmInstance;
}

/** The instance `loadWasm` gives: the interpreter's surface, with `stats()` on a debug build only. */
export interface WasmInstance extends Omit<Instance, 'stats'> {
    /** Only a debug build — `toWasm(bytecode, { stats: true })` — has counters. */
    stats?(): Stats;
}

/**
 * Read a module's host table and return its `init`. The bytes are all the input: the table
 * in the custom section carries the names, the layout and the format version, so no
 * `Bytecode` travels with the module.
 */
export function loadWasm(bytes: Uint8Array): WasmLoader {
    const module = new WebAssembly.Module(bytes);
    const table = readHostTable(module);
    return { init: (statics: UsingValues): WasmInstance => initInstance(module, table, statics) };
}

/** Find and decode the `moveby.host` section. */
function readHostTable(module: WebAssembly.Module): HostTable {
    const sections = WebAssembly.Module.customSections(module, HOST_SECTION);
    if (sections.length === 0) {
        throw new LoadError(
            `the module has no \`${HOST_SECTION}\` custom section, so it is not a moveby-lang program`,
        );
    }
    return decodeHostTable(new Uint8Array(sections[0]));
}

/** One instantiated module, bound to its using values. */
function initInstance(
    module: WebAssembly.Module,
    table: HostTable,
    statics: UsingValues,
): WasmInstance {
    // The same rule the interpreter's `init` applies, on the same nested object: a
    // declared leaf that is missing, or holds anything but a number, throws.
    const usingPlan = inputPlanOf(table.using);
    const dynamicPlan = inputPlanOf(table.dynamic);
    const usingValues = readInputValues(usingPlan, statics, (path) => new InitError(path));
    const instance = new WebAssembly.Instance(module, {});
    const memory = instance.exports.$memory as WebAssembly.Memory;
    const words = new Float32Array(memory.buffer);
    const ints = new Int32Array(memory.buffer);
    const exports = instance.exports as {
        $init: (...values: number[]) => void;
        $fill: (...values: number[]) => void;
        $reset: () => void;
    };
    exports.$init(...usingValues);

    const n = table.dynamic.length;
    const k = table.using.length;
    const snapshotCount = table.blocks.reduce((s, b) => s + b.fields.length, 0);
    const recordWidth = n + k + snapshotCount;

    // The frame's output structure, rebuilt once from the table: the leaf paths say which
    // leaves are fields, and each object entry owns a run of leaves.
    const outputs: FrameOutput[] = [];
    {
        let leaf = 0;
        let object = 0;
        while (leaf < table.leaves.length) {
            const next = table.objects[object];
            if (next !== undefined && next.firstLeaf === leaf) {
                outputs.push({
                    name: next.name,
                    type: 'object',
                    kind: next.kind,
                    properties: table.leaves
                        .slice(leaf, leaf + next.leafCount)
                        .map((path) => ({ name: path.slice(next.name.length + 1) })),
                });
                leaf += next.leafCount;
                object++;
            } else {
                outputs.push({ name: table.leaves[leaf], type: 'field' });
                leaf++;
            }
        }
    }
    const outBase = table.outOffset / 4;
    // The `on[]` flags sit after `in[]`, `out[]` and `last[]` — regions the table sizes on
    // its own — so the loader derives the offset. Everything after them is the module's
    // own business.
    const onBase = recordWidth + table.leaves.length + n;

    const instanceApi: WasmInstance = {
        draw(values: DrawValues): DrawResult {
            // The same plan the interpreter's `draw` follows: one read per declared leaf,
            // before `$fill` writes the record (commitment 8). A missing leaf throws.
            const dynamics = readInputValues(dynamicPlan, values, (path) => new DrawError(path));
            exports.$fill(...dynamics);
            return buildFrame(outputs, words, (leaf) => words[outBase + leaf]);
        },
        reset(): void {
            // Drop every snapshot: the next frame whose condition holds is a rising edge.
            exports.$reset();
        },
        snapshots(): SnapshotEntry[] {
            // The same helper, the same entries, the same key: the block's file index.
            return buildSnapshots(
                table.blocks,
                (i) => ints[onBase + i] !== 0,
                (slot) => words[slot],
            );
        },
    };
    if (table.debug) {
        // The debug build's counts, in the shape `Instance.stats()` gives: one entry per
        // leaf path, a fresh object on every call.
        const countsBase = (table.countsOffset ?? 0) / 4;
        const leafCount = table.leaves.length;
        (instanceApi as { stats?: () => Stats }).stats = (): Stats => {
            const stats: Stats = {};
            table.leaves.forEach((path, leaf) => {
                Object.defineProperty(stats, path, {
                    value: {
                        runs: ints[countsBase + leaf],
                        skips: ints[countsBase + leafCount + leaf],
                        calls: ints[countsBase + 2 * leafCount + leaf],
                    },
                    enumerable: true,
                    writable: true,
                    configurable: true,
                });
            });
            return stats;
        };
    }
    return instanceApi;
}
