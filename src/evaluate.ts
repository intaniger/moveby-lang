// A reference evaluator, in TypeScript.
//
// This is the oracle of the WebAssembly module that `toWasm` writes (`src/wasm.ts`): both run
// the same bytecode, and the tests compare their frames bit for bit.
//
// Every arithmetic result passes through `Math.fround`, because the language works in `f32`
// and JavaScript numbers are `f64`. Without that rounding the two paths would drift and the
// comparison would be worthless.
//
// The transcendentals come from `src/math.ts`: musl's `f32` algorithms as one list of
// operations, which the wasm backend encodes too. They are bit-identical between the two
// paths by construction.

import type { Bytecode, ObjectKind, Op } from './compile.js';
import { cosf, expf, powf, sinf } from './math.js';
import { requireVerified } from './verify.js';

const f32 = Math.fround;

/**
 * The record passed to `evaluate` is shorter than the program's record. `code` is stable
 * (`input_too_short`), beside `using_missing` and `dynamic_missing`: a property of the call,
 * not of the program.
 */
export class EvaluateError extends Error {
    readonly code = 'input_too_short';
    constructor(
        readonly length: number,
        readonly width: number,
    ) {
        super(`input record has ${length} value(s), the program needs ${width}`);
    }
}

/**
 * One object's record in a frame result: its properties under their names, and its `$kind` —
 * with `$args` beside it for a call kind.
 */
export type ObjectRecord = Record<string, number | string | Array<number | string>>;

/** One frame's result: fields and objects at the top level, under their own names. */
export type DrawResult = Record<string, number | ObjectRecord>;

/**
 * A using value is missing. `code` is stable (`using_missing`) so a host can branch on
 * the fault; `path` is the declared using input that had no number — the same shape
 * `DrawError` has. `name` stays the default `Error`.
 *
 * This is a property of the init call — host input, not source — so it throws rather than
 * coming back as a compile diagnostic.
 */
export class InitError extends Error {
    readonly code = 'using_missing';
    constructor(readonly path: string) {
        super(`no value for the declared using input \`${path}\``);
    }
}

/**
 * A dynamic input is missing. `code` is stable (`dynamic_missing`), beside
 * `using_missing`; `path` is the declared dynamic input that had no number.
 *
 * This is a property of the draw call — host input, not source — so it throws rather than
 * coming back as a compile diagnostic.
 */
export class DrawError extends Error {
    readonly code = 'dynamic_missing';
    constructor(readonly path: string) {
        super(`no number for the declared dynamic input \`${path}\``);
    }
}

/**
 * The dynamic values a host passes to `draw`, nested as the declaration is: a number per
 * leaf, a group of them per group. A key the program does not declare is ignored.
 */
export interface DrawValues {
    [key: string]: number | DrawValues;
}

/**
 * The using values a host passes to `init`, nested the same way.
 */
export interface UsingValues {
    [key: string]: number | UsingValues;
}

/** One leaf of the host's input object: the path it names, and the slot it fills. */
export interface InputSlot {
    /** The dotted path, as the declaration wrote it: a bare name, or `camera.x`. */
    path: string;
    /** The slot of the record the value lands in. */
    slot: number;
}

/**
 * The plan of one nested input object: one entry per declared leaf, in wire order. Built
 * once per instance; a frame follows it and never walks the keys of the host's object.
 */
export function inputPlanOf(names: readonly string[]): InputSlot[] {
    return names.map((path, slot) => ({ path, slot }));
}

/**
 * The value one dotted path names in the host's nested object, by own keys only. A level
 * that is not an object, or a key it does not hold, ends the walk: the leaf is missing.
 */
function valueAtPath(values: unknown, path: string): unknown {
    let at: unknown = values;
    for (const segment of path.split('.')) {
        if (at === null || typeof at !== 'object') return undefined;
        const level = at as Record<string, unknown>;
        if (!Object.hasOwn(level, segment)) return undefined;
        at = level[segment];
    }
    return at;
}

/**
 * Read the host's nested object along the plan, and return one value per slot, in wire
 * order. A leaf that is missing, or holds anything but a number — a string, an object,
 * `undefined` — is a missing leaf, and throws the stable code with its path. `NaN` and the
 * infinities are numbers. A key the plan does not hold is never read.
 */
export function readInputValues(
    plan: readonly InputSlot[],
    values: unknown,
    missing: (path: string) => Error,
): number[] {
    const out: number[] = [];
    for (const { path, slot } of plan) {
        const value = valueAtPath(values, path);
        if (typeof value !== 'number') throw missing(path);
        out[slot] = f32(value);
    }
    return out;
}

/**
 * One on-block's snapshot, as `instance.snapshots()` reports it: the block's file index,
 * and the stored value of each field the block names with `delta`. Both paths report the
 * same shape — the interpreter and the wasm module — and neither holds a `file:line`:
 * the manifest beside the bytecode maps the index to the line.
 */
export interface SnapshotEntry {
    /** The block's position in its source file. Two blocks on one line report two indices. */
    index: number;
    /** Field name to stored value. Own keys only, whatever the field is named. */
    values: Record<string, number>;
}

/** What `draw` counted for one leaf since `init`. No call resets the three totals. */
export interface LeafStats {
    /** The frames in which `draw` ran the leaf. */
    runs: number;
    /** The frames in which `draw` took the value an earlier frame stored. */
    skips: number;
    /**
     * The entries into the leaf through a `Call` that found nothing in the frame's memo, so
     * the leaf ran again for one reader. The memo holds only what a `Call` computed, so the
     * first reader of a leaf that `draw` just ran enters it once more.
     */
    calls: number;
}

/** The totals of every leaf, each under its path: the output name, or `object.property`. */
export type Stats = Record<string, LeafStats>;

/**
 * Build the snapshot report: one entry per block that is on, in file order, keyed by the
 * block's file index. `isOn(i)` reads the `on[]` flag of the block at table position `i`;
 * `snapValue(slot)` reads the stored value of one snapshot slot. Both paths come through
 * here, so the two reports cannot drift.
 */
export function buildSnapshots(
    blocks: readonly { when: number; fields: readonly { name: string; snap: number }[] }[],
    isOn: (index: number) => boolean,
    snapValue: (slot: number) => number,
): SnapshotEntry[] {
    // File order, not table order: the table is sorted by dependency, the report follows
    // the file. A block's file index is its key, so two blocks on one line give two
    // entries with two indices.
    const order = blocks.map((block, i) => ({ block, i }));
    order.sort((a, b) => a.block.when - b.block.when);
    const entries: SnapshotEntry[] = [];
    for (const { block, i } of order) {
        if (!isOn(i)) continue;
        const values: Record<string, number> = {};
        for (const f of block.fields) {
            // An own key per field, so `__proto__` is a value like any other.
            Object.defineProperty(values, f.name, {
                value: snapValue(f.snap),
                enumerable: true,
                writable: true,
                configurable: true,
            });
        }
        entries.push({ index: block.when, values });
    }
    return entries;
}

/** One compiled program, bound to its static values. */
export interface Instance {
    /**
     * Evaluate every output against one nested input object. A leaf runs again only when
     * a slot of its read-set changed since the frame before, under `Object.is`: `+0` and
     * `-0` differ, and `NaN` equals `NaN`. Otherwise the frame takes the value that frame
     * stored. The frame is the one `evaluate` gives for the same record.
     */
    draw(values: DrawValues): DrawResult;
    /** Drop every snapshot. The next frame whose condition holds is a rising edge. */
    reset(): void;
    /**
     * One entry per block that is on, in file order: its file index and the stored
     * values. A copy — writing into it changes nothing the instance holds.
     */
    snapshots(): SnapshotEntry[];
    /**
     * The totals of every leaf, under its path. A copy: a later `draw` does not change it.
     * `runs + skips` is the number of frames that `draw` completed.
     */
    stats(): Stats;
}

/**
 * Bind a compiled program to its using values. The program declares what it needs in
 * `using { … }`, nested as the declaration is; a key the program does not declare is
 * ignored. A declared leaf that is missing, or holds anything but a number, throws
 * `InitError` with the stable code `using_missing` and the leaf's path.
 *
 * `draw` takes the dynamic inputs as one nested object, and the instance reads it along
 * the plan of its declared leaves: the values land in a record the program reads by slot,
 * exactly as `evaluate`'s flat record reads. A program that uses `delta` also carries its
 * snapshot slots in the record; this instance holds them between frames.
 *
 * The instance also holds the leaf cache: the record of the frame before, and the value of
 * each leaf. A leaf is a function of the record alone, so a leaf whose read-set did not
 * change gives the value it gave before. A changed leaf that reads an unchanged leaf takes
 * that stored value too. `evaluate` keeps no state; it is the oracle that the cached `draw`
 * must match, bit for bit.
 */
export function init(bytecode: Bytecode, statics: UsingValues): Instance {
    // Nothing runs on a program the verifier refuses: `VerifyError`, with the rule's code.
    requireVerified(bytecode);
    const usingPlan = inputPlanOf(bytecode.usingInputs);
    const dynamicPlan = inputPlanOf(bytecode.dynamicFields);
    const tail: number[] = readInputValues(usingPlan, statics, (path) => new InitError(path));
    const snapBase = bytecode.dynamicFields.length + bytecode.usingInputs.length;
    const snapCount = bytecode.recordWidth - snapBase;
    // The stored value of each snapshot slot, and the "on" flag of each block. A slot of a
    // block that is off is never read, so its stale value surfaces nowhere.
    const snaps = new Array<number>(snapCount).fill(0);
    const on = new Array<boolean>(bytecode.blocks.length).fill(false);
    // The leaf cache and the counts, in output order.
    const leaves = leafEntries(bytecode);
    const stored = new Array<number>(leaves.length);
    const counts: LeafCounts = {
        runs: new Array<number>(leaves.length).fill(0),
        skips: new Array<number>(leaves.length).fill(0),
        calls: new Array<number>(leaves.length).fill(0),
        leafAtEntry: new Map(leaves.map((leaf, i) => [leaf.entry, i])),
    };
    // The record of the frame before: this instance's own array, built by `draw`. Never the
    // host's, which the host may write into between two frames.
    let last: number[] | undefined;
    return {
        draw(values: DrawValues): DrawResult {
            // The plan says which paths to read and which slot each fills. The reads run
            // before anything is stepped, counted or stored: a missing leaf
            // throws, and a refused frame leaves the instance as it was.
            const record = readInputValues(dynamicPlan, values, (path) => new DrawError(path));
            record.push(...tail);
            if (snapCount > 0) record.push(...snaps);
            if (snapCount > 0) {
                for (const [i, block] of bytecode.blocks.entries()) {
                    // Step 1: each block's condition runs on the record, in table order.
                    const c = runLeaf(
                        bytecode,
                        bytecode.funcs[block.cond].entry,
                        record,
                        new Map(),
                        counts,
                    );
                    const isOn = c !== 0;
                    if (isOn) {
                        if (!on[i]) {
                            // Rising edge: copy each field into its snapshot slot.
                            for (const f of block.fields) snaps[f.snap - snapBase] = record[f.slot];
                        }
                        for (const f of block.fields) record[f.snap] = snaps[f.snap - snapBase];
                    }
                    // A falling edge only drops the "on" flag; the slots keep their stale
                    // values until the next rising edge overwrites them.
                    on[i] = isOn;
                }
            }
            // The step has written the snapshot slots, so the change test sees them. Slot i
            // changed when it is not the value it had in the frame before, under `Object.is`:
            // `+0` and `-0` differ, and `NaN` equals `NaN`. The first frame has no frame
            // before, and runs every leaf.
            const before = last;
            const changed =
                before === undefined
                    ? undefined
                    : record.map((value, i) => !Object.is(value, before[i]));
            const memo = new Map<number, number>();
            // A leaf that will be skipped does not run, so a reader's `Call` would enter it
            // and run it. Its stored value in the memo makes that call cost one read.
            if (changed) {
                leaves.forEach((leaf, i) => {
                    if (!leaf.reads.some((slot) => changed[slot])) {
                        memo.set(leaf.entry, stored[i]);
                    }
                });
            }
            const result = runFrame(bytecode, record, memo, counts, (leaf, run) => {
                if (changed === undefined || leaves[leaf].reads.some((slot) => changed[slot])) {
                    counts.runs[leaf]++;
                    stored[leaf] = run();
                } else {
                    counts.skips[leaf]++;
                }
                return stored[leaf];
            });
            last = record;
            return result;
        },
        reset(): void {
            on.fill(false);
        },
        snapshots(): SnapshotEntry[] {
            // One shared report helper: the same entries the wasm path gives, with the
            // block's file index for a key, in file order, as a copy.
            return buildSnapshots(bytecode.blocks, (i) => on[i], (slot) => snaps[slot - snapBase]);
        },
        stats(): Stats {
            const stats: Stats = {};
            leaves.forEach((leaf, i) => {
                setKey(stats, leaf.path, {
                    runs: counts.runs[i],
                    skips: counts.skips[i],
                    calls: counts.calls[i],
                });
            });
            return stats;
        },
    };
}

/**
 * Evaluate every output of a compiled program against one input record.
 *
 * `input` is indexed by the wire order: the `dynamic { … }` declaration first, then the using
 * inputs. `Bytecode.recordWidth` records the width the program needs.
 *
 * Each output runs from its own leaf function. A read of one output by another is a plain
 * call. Zero-argument calls — the leaves, and zero-parameter functions — are computed once
 * per frame and then remembered, so a legal fan-out of reads costs one pass, not one pass
 * per reader. The frame is pure for a program with no `delta` (`e2e/features/purity.feature`
 * pins that), so a remembered value cannot go stale. A program that uses `delta` gives
 * different frames for the same state by history; its snapshot slots are written before the
 * first output runs, so a remembered value still cannot go stale inside one frame. A call
 * with arguments never memoizes: its value depends on them.
 *
 * Stateless: every leaf runs on every call, and nothing is counted. `Instance.draw` runs the
 * same frame with the leaf cache.
 */
export function evaluate(bytecode: Bytecode, input: readonly number[]): DrawResult {
    // Each call verifies: a host can change the object between two calls (no cache).
    requireVerified(bytecode);
    if (input.length < bytecode.recordWidth) {
        throw new EvaluateError(input.length, bytecode.recordWidth);
    }
    return runFrame(bytecode, input, new Map(), undefined, (_leaf, run) => run());
}

/** One leaf of the output table, with the path `stats()` reports it under. */
interface LeafEntry {
    path: string;
    entry: number;
    reads: readonly number[];
}

/** Every leaf in output order: each field, then each property of each object. */
function leafEntries(bytecode: Bytecode): LeafEntry[] {
    const entries: LeafEntry[] = [];
    for (const out of bytecode.outputs) {
        if (out.type === 'field') {
            entries.push({
                path: out.name,
                entry: bytecode.funcs[out.func].entry,
                reads: out.reads,
            });
        } else {
            for (const p of out.properties) {
                entries.push({
                    path: `${out.name}.${p.name}`,
                    entry: bytecode.funcs[p.func].entry,
                    reads: p.reads,
                });
            }
        }
    }
    return entries;
}

/**
 * What one instance counts per leaf, in output order. Only `draw` passes it to a frame, so
 * `evaluate` stays stateless.
 */
interface LeafCounts {
    runs: number[];
    skips: number[];
    calls: number[];
    /** The leaf at each function entry, so a `Call` finds the leaf it enters. */
    leafAtEntry: Map<number, number>;
}

/**
 * What one output contributes to a frame: its name, and — for an object — its kind and its
 * property names. The `Bytecode` output table satisfies this shape as it is, and `loadWasm`
 * builds the same shape from the module's host table, so both paths share one builder.
 */
export type FrameOutput =
    | { name: string; type: 'field' }
    | {
          name: string;
          type: 'object';
          kind: ObjectKind;
          properties: readonly { name: string }[];
      };

/**
 * Build one frame's record: each field at the top level, each object as a record of its
 * properties with `$kind` (and `$args` for a call kind). `leaf(i)` gives the value of the
 * `i`-th leaf in output order. `evaluate` and `loadWasm` both come through here, so the two
 * paths cannot disagree on the record's shape.
 */
export function buildFrame(
    outputs: readonly FrameOutput[],
    input: ArrayLike<number>,
    leaf: (index: number) => number,
    computed?: (func: number) => number,
): DrawResult {
    const result: DrawResult = {};
    let i = 0;
    for (const out of outputs) {
        if (out.type === 'field') {
            setKey(result, out.name, leaf(i++));
        } else {
            const record: ObjectRecord = {};
            // The kind entry: `$kind` is the number of the call name (its index in the
            // manifest's sorted `kinds`), and `$args` holds each argument's value — a
            // literal as written, a using leaf's bound value. No function and no
            // instruction produce these — the language cannot read them, because no
            // identifier can spell a `$`.
            record.$kind = out.kind.id;
            record.$args = out.kind.args.map((a) => {
                if (a.kind === 'literal') return typeof a.value === 'number' ? f32(a.value) : a.value;
                if (a.kind === 'using') return f32(input[a.slot]);
                // A `with` expression a kind names. `loadWasm` never passes one: its module
                // holds the value in memory, as a `using` argument.
                return computed!(a.func);
            });
            for (const p of out.properties) {
                setKey(record, p.name, leaf(i++));
            }
            setKey(result, out.name, record);
        }
    }
    return result;
}

/**
 * Run every output of one frame on `input`, and build the frame. `take` says where the value
 * of leaf `i` comes from: `evaluate` runs it, and `draw` runs it or takes the value it stored.
 */
function runFrame(
    bytecode: Bytecode,
    input: readonly number[],
    memo: Map<number, number>,
    counts: LeafCounts | undefined,
    take: (leaf: number, run: () => number) => number,
): DrawResult {
    // The leaf's function at each leaf position, in output order.
    const funcOf: number[] = [];
    for (const out of bytecode.outputs) {
        if (out.type === 'field') funcOf.push(out.func);
        else for (const p of out.properties) funcOf.push(p.func);
    }
    let leaf = 0;
    return buildFrame(
        bytecode.outputs,
        input,
        () => {
            const func = funcOf[leaf];
            const i = leaf++;
            return take(i, () => runLeaf(bytecode, bytecode.funcs[func].entry, input, memo, counts));
        },
        // A computed kind argument reads only using slots and constants, so it shares no
        // memo with the frame and counts nothing.
        (func) => runLeaf(bytecode, bytecode.funcs[func].entry, input, new Map(), undefined),
    );
}

/**
 * Write one own data property. A plain assignment runs an inherited setter for one name a
 * program may choose: `frame.__proto__ = 1` would set the prototype, and the value would
 * never appear. `defineProperty` makes the key an own property under any name.
 */
function setKey(target: object, key: string, value: unknown): void {
    Object.defineProperty(target, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
    });
}

/**
 * Run one function to its `Ret` and return the single value it leaves.
 *
 * The loop is driven by an explicit `pc` rather than by iterating the instruction slice,
 * because an iterator cannot jump. That single change is what the branch instructions need.
 *
 * `counts` is given by `draw` alone. A `Call` that enters a leaf and finds nothing in `memo`
 * counts as one `calls` entry of that leaf.
 */
function runLeaf(
    bytecode: Bytecode,
    entry: number,
    state: readonly number[],
    memo: Map<number, number>,
    counts: LeafCounts | undefined,
): number {
    const code = bytecode.code;
    const stack: number[] = [];
    const frame: number[] = [];
    const calls: { pc: number; fp: number }[] = [];

    let fp = 0;
    let pc = entry;
    // No step ceiling. The verifier admits only forward jumps over an acyclic call graph
    // (`src/verify.ts`, Proof A and Proof B), so every run ends. A fixed ceiling cannot hold
    // anyway: a legal program's work grows with the path count of its call graph, and a draw
    // may throw no error. A ceiling once stood here, and a legal fan-out fired it.

    for (;;) {
        const instr: Op = code[pc];

        switch (instr.op) {
            case 'Push':
                stack.push(f32(instr.value));
                pc++;
                break;
            case 'LoadInput':
                stack.push(f32(state[instr.index]));
                pc++;
                break;
            case 'LoadLocal':
                stack.push(frame[fp + instr.index]);
                pc++;
                break;
            case 'StoreLocal':
                frame[fp + instr.index] = stack.pop()!;
                pc++;
                break;

            case 'Add': bin(stack, (a, b) => a + b); pc++; break;
            case 'Sub': bin(stack, (a, b) => a - b); pc++; break;
            case 'Mul': bin(stack, (a, b) => a * b); pc++; break;
            case 'Div': bin(stack, (a, b) => a / b); pc++; break;
            case 'Mod':
                // The Euclidean remainder, as `f32::rem_euclid` computes it: the truncated
                // remainder, plus the fix `r < 0 → r + |b|`. Two facts make the two arms
                // bit-identical: the truncated remainder of two finite floats is exact, so
                // the rounding of `a % b` changes nothing; and the fix is one addition,
                // whose double rounding (f64, then f32) is the f32 sum, because
                // 53 ≥ 2·24 + 2 (Figueroa 1995). A zero divisor gives NaN, not a trap.
                bin(stack, (a, b) => {
                    const r = f32(a % b);
                    return r < 0 ? f32(r + Math.abs(b)) : r;
                });
                pc++;
                break;
            case 'Pow':
                // The language's definition, ahead of the algorithm: ±1 to a NaN or
                // infinite power gives 1. The algorithm in `src/math.ts`
                // tests that first, so every host gets that value.
                bin(stack, powf);
                pc++;
                break;
            case 'Neg': un(stack, (a) => -a); pc++; break;

            case 'Sin': un(stack, sinf); pc++; break;
            case 'Cos': un(stack, cosf); pc++; break;
            case 'Sqrt': un(stack, Math.sqrt); pc++; break;
            case 'Abs': un(stack, Math.abs); pc++; break;
            case 'Exp': un(stack, expf); pc++; break;
            case 'Sign':
                // Matches the runtime: the sign of zero is zero, not one.
                un(stack, (a) => (a === 0 ? 0 : Math.sign(a)));
                pc++;
                break;

            case 'Max': bin(stack, (a, b) => Math.max(a, b)); pc++; break;
            case 'Min': bin(stack, (a, b) => Math.min(a, b)); pc++; break;
            case 'Step': {
                const x = stack.pop()!;
                const edge = stack.pop()!;
                stack.push(x < edge ? 0 : 1);
                pc++;
                break;
            }
            case 'Mix': {
                const t = stack.pop()!;
                const b = stack.pop()!;
                const a = stack.pop()!;
                // Every step rounds, also `1 - t`: this mirrors the runtime, which computes
                // `(1.0 - t) * a + t * b` in `f32` throughout.
                stack.push(f32(f32(f32(1 - t) * a) + f32(t * b)));
                pc++;
                break;
            }
            case 'Clamp': {
                const hi = stack.pop()!;
                const lo = stack.pop()!;
                const x = stack.pop()!;
                stack.push(f32(Math.min(Math.max(x, lo), hi)));
                pc++;
                break;
            }
            case 'Select': {
                const b = stack.pop()!;
                const a = stack.pop()!;
                const x = stack.pop()!;
                const edge = stack.pop()!;
                stack.push(x < edge ? a : b);
                pc++;
                break;
            }

            case 'Lt': cmp(stack, (a, b) => a < b); pc++; break;
            case 'Gt': cmp(stack, (a, b) => a > b); pc++; break;
            case 'Le': cmp(stack, (a, b) => a <= b); pc++; break;
            case 'Ge': cmp(stack, (a, b) => a >= b); pc++; break;
            case 'Eq': cmp(stack, (a, b) => a === b); pc++; break;

            case 'Jump':
                pc = instr.target;
                break;
            case 'JumpIfFalse':
                pc = stack.pop() === 0 ? instr.target : pc + 1;
                break;

            case 'Call': {
                // A zero-argument call that this frame already computed costs one read.
                if (instr.arity === 0) {
                    const hit = memo.get(instr.target);
                    if (hit !== undefined) {
                        stack.push(hit);
                        pc++;
                        break;
                    }
                }
                if (counts) {
                    const leaf = counts.leafAtEntry.get(instr.target);
                    if (leaf !== undefined) counts.calls[leaf]++;
                }
                const args = stack.splice(stack.length - instr.arity, instr.arity);
                calls.push({ pc: pc + 1, fp });
                fp += instr.fpDelta;
                args.forEach((v, i) => (frame[fp + i] = v));
                pc = instr.target;
                break;
            }
            case 'Ret': {
                const back = calls.pop();
                if (!back) return stack[0];
                pc = back.pc;
                fp = back.fp;
                // The call that resumes here may be a zero-argument one. Remember the value
                // it produced, so a second reader of the same function does not re-run it.
                const site = code[back.pc - 1];
                if (site.op === 'Call' && site.arity === 0) {
                    memo.set(site.target, stack[stack.length - 1]);
                }
                break;
            }

            default: {
                // The verifier refuses an unknown instruction before anything runs.
                const never: never = instr;
                throw new Error(`unknown instruction ${JSON.stringify(never)}`);
            }
        }
    }
}


function bin(stack: number[], f: (a: number, b: number) => number): void {
    const b = stack.pop()!;
    const a = stack.pop()!;
    stack.push(f32(f(a, b)));
}

function un(stack: number[], f: (a: number) => number): void {
    stack.push(f32(f(stack.pop()!)));
}

function cmp(stack: number[], f: (a: number, b: number) => boolean): void {
    const b = stack.pop()!;
    const a = stack.pop()!;
    stack.push(f(a, b) ? 1 : 0);
}
