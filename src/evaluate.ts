// A reference evaluator, in TypeScript.
//
// This is the twin of `runtime/src/eval.rs`. It exists so the front end can be tested without
// a Rust toolchain, and so the two implementations can be compared against each other.
//
// Every arithmetic result passes through `Math.fround`, because the runtime works in `f32` and
// JavaScript numbers are `f64`. Without that rounding the two would drift and the comparison
// would be worthless.
//
// ONE CAVEAT, stated rather than hidden: the transcendentals are not guaranteed bit-identical.
// `Math.cos` computes in `f64` and is rounded to `f32` here, while Rust's `f32::cos` computes in
// `f32` throughout. The two can differ in the last bit. Treat this evaluator as exact for the
// arithmetic, comparison, branch and call instructions, and as approximate for
// `sin cos sqrt exp pow`.

import type { Bytecode, Op } from './compile.js';

const f32 = Math.fround;

export class EvaluateError extends Error {}

/**
 * One object's record in a frame result: its properties under their names, and its `$kind` —
 * with `$args` beside it for a call kind.
 */
export type ObjectRecord = Record<string, number | string | Array<number | string>>;

/** One frame's result: fields and objects at the top level, under their own names. */
export type DrawResult = Record<string, number | ObjectRecord>;

/** The static values a host passes to `init`, keyed by declared name. */
export type StaticValues = Record<string, number>;

/**
 * A static value is missing. `code` is stable (`static_input_missing`) so a host can branch on
 * the fault; `name` is the declared static input that had no value.
 *
 * This is a property of the init call — host input, not source — so it throws rather than
 * coming back as a compile diagnostic.
 */
export class InitError extends Error {
    readonly code = 'static_input_missing';
    constructor(readonly name: string) {
        super(`no value for the declared static input \`${name}\``);
    }
}

/**
 * One on-block's snapshot, as `instance.snapshots()` reports it: the `file:line` of the
 * block's `WHEN`, and the stored value of each field the block names with `delta`.
 */
export interface SnapshotEntry {
    /** `file:line` of the `WhenDecl`. Two blocks on one line share an `at`. */
    at: string;
    /** Field name to stored value. Own keys only, whatever the field is named. */
    values: Record<string, number>;
}

/** One compiled program, bound to its static values. */
export interface Instance {
    /** Evaluate every output against one STATE record. */
    draw(state: readonly number[]): DrawResult;
    /** Drop every snapshot. The next frame whose condition holds is a rising edge. */
    reset(): void;
    /**
     * One entry per block that is on, in file order: its `at` and the stored values. A
     * copy — writing into it changes nothing the instance holds.
     */
    snapshots(): SnapshotEntry[];
}

/**
 * Bind a compiled program to its static values. The program declares what it needs in
 * `static input { … }`; a value the program does not declare is ignored.
 *
 * `draw` takes exactly the declared state fields from each call and appends the bound values
 * after them, so a read costs the same `LoadState` either way. A program that uses `delta`
 * also carries its snapshot slots in the record; this instance holds them between frames.
 */
export function init(bytecode: Bytecode, statics: StaticValues): Instance {
    const tail: number[] = bytecode.staticInputs.map((name) => {
        // An own key only. `constructor` and `toString` sit on `Object.prototype`, and a
        // read through the chain would find them and hide the fault.
        if (!Object.hasOwn(statics, name)) throw new InitError(name);
        return f32(statics[name]);
    });
    const snapBase = bytecode.stateFields.length + bytecode.staticInputs.length;
    const snapCount = bytecode.stateArity - snapBase;
    // The stored value of each snapshot slot, and the "on" flag of each block. A slot of a
    // block that is off is never read, so its stale value surfaces nowhere.
    const snaps = new Array<number>(snapCount).fill(0);
    const on = new Array<boolean>(bytecode.blocks.length).fill(false);
    return {
        draw(state: readonly number[]): DrawResult {
            // Exactly the declared fields: one element too many used to move every static
            // slot behind the state fields (defect D8, repaired 2026-11-30).
            const record = state.slice(0, bytecode.stateFields.length);
            record.push(...tail);
            if (snapCount > 0) {
                record.push(...snaps);
                for (const [i, block] of bytecode.blocks.entries()) {
                    // Step 1: each block's condition runs on the record, in table order.
                    const c = runLeaf(
                        bytecode,
                        bytecode.funcs[block.cond].entry,
                        record,
                        new Map(),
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
            return evaluate(bytecode, record);
        },
        reset(): void {
            on.fill(false);
        },
        snapshots(): SnapshotEntry[] {
            // File order, not table order: the table is sorted by dependency, the report
            // follows the file. A block's line is its key, so two blocks on one line give
            // two entries with one `at`.
            const entries: SnapshotEntry[] = [];
            for (const block of [...bytecode.blocks].sort((a, b) => a.when - b.when)) {
                const i = bytecode.blocks.indexOf(block);
                if (!on[i]) continue;
                const values: Record<string, number> = {};
                for (const f of block.fields) {
                    // An own key per field, so `__proto__` is a value like any other.
                    Object.defineProperty(values, f.name, {
                        value: snaps[f.snap - snapBase],
                        enumerable: true,
                        writable: true,
                        configurable: true,
                    });
                }
                entries.push({ at: block.at, values });
            }
            return entries;
        },
    };
}

/**
 * Evaluate every output of a compiled program against one input record.
 *
 * `input` is indexed by the wire order: the `state { … }` declaration first, then the static
 * inputs. `Bytecode.stateArity` records the width the program needs.
 *
 * Each output runs from its own leaf function. A read of one output by another is a plain
 * call. Zero-argument calls — the leaves, and zero-parameter functions — are computed once
 * per frame and then remembered, so a legal fan-out of reads costs one pass, not one pass
 * per reader. The frame is pure for a program with no `delta` (`e2e/features/purity.feature`
 * pins that), so a remembered value cannot go stale. A program that uses `delta` gives
 * different frames for the same state by history; its snapshot slots are written before the
 * first output runs, so a remembered value still cannot go stale inside one frame. A call
 * with arguments never memoizes: its value depends on them.
 */
export function evaluate(bytecode: Bytecode, input: readonly number[]): DrawResult {
    if (input.length < bytecode.stateArity) {
        throw new EvaluateError(
            `state record has ${input.length} field(s), the program needs ${bytecode.stateArity}`,
        );
    }

    const memo = new Map<number, number>();
    const result: DrawResult = {};
    for (const out of bytecode.outputs) {
        if (out.type === 'field') {
            setKey(result, out.name, runLeaf(bytecode, bytecode.funcs[out.func].entry, input, memo));
        } else {
            const record: ObjectRecord = {};
            // The kind entry: a name kind reads the static value the input record already
            // carries; a call kind copies the call name and its literal arguments. No
            // function and no instruction produce these — the language cannot read them,
            // because no identifier can spell a `$`.
            if (out.kind.type === 'name') {
                record.$kind = f32(input[out.kind.slot]);
            } else {
                record.$kind = out.kind.name;
                record.$args = out.kind.args.map((a) =>
                    typeof a === 'number' ? f32(a) : a,
                );
            }
            for (const p of out.properties) {
                setKey(record, p.name, runLeaf(bytecode, bytecode.funcs[p.func].entry, input, memo));
            }
            setKey(result, out.name, record);
        }
    }
    return result;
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
 */
function runLeaf(
    bytecode: Bytecode,
    entry: number,
    state: readonly number[],
    memo: Map<number, number>,
): number {
    const code = bytecode.code;
    const stack: number[] = [];
    const frame: number[] = [];
    const calls: { pc: number; fp: number }[] = [];

    let fp = 0;
    let pc = entry;
    // No step ceiling. The compiler emits only forward jumps over an acyclic call graph — the
    // two facts `runtime/src/verify.rs` proves — so every run ends. A fixed ceiling cannot hold
    // anyway: a legal program's work grows with the path count of its call graph, and commitment
    // 8 permits no error at draw time. That ceiling fired on just such a program (D15).

    for (;;) {
        const instr: Op = code[pc];

        switch (instr.op) {
            case 'Push':
                stack.push(f32(instr.value));
                pc++;
                break;
            case 'LoadState':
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
                // IEEE 754 `pow` — what `f32::powf` computes, per the handbook — gives 1 for
                // ±1 to a NaN or infinite power, and the owner ruled the language follows it
                // (question 8, D16, closed 2026-11-30). `Math.pow` gives NaN at exactly those
                // five cells; on every other value the two agree.
                bin(stack, (a, b) =>
                    (a === 1 || a === -1) && !Number.isFinite(b) ? 1 : Math.pow(a, b),
                );
                pc++;
                break;
            case 'Neg': un(stack, (a) => -a); pc++; break;

            case 'Sin': un(stack, Math.sin); pc++; break;
            case 'Cos': un(stack, Math.cos); pc++; break;
            case 'Sqrt': un(stack, Math.sqrt); pc++; break;
            case 'Abs': un(stack, Math.abs); pc++; break;
            case 'Exp': un(stack, Math.exp); pc++; break;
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
                const never: never = instr;
                throw new EvaluateError(`unknown instruction ${JSON.stringify(never)}`);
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
