// Stage 5b: the fold. One pass over the emitted code of each function, between emit and link.
//
// The fold changes code only into code that gives the same bits for every input (CLAUDE.md §10,
// commitment 7). It computes in `f32`, one instruction at a time, with the arithmetic of
// `src/evaluate.ts`. It never reassociates, distributes or cancels.
//
// Two passes over the code of one function:
//
//   analysis   walks the instructions in order. A value on the stack or in a frame slot is a
//              known `f32` or unknown. Every jump goes forward, so one walk fills each join.
//              Nothing is emitted.
//   synthesis  walks the reachable instructions again and writes shorter code. The constants it
//              has not pushed yet sit in `pending`, on top of the stack.
//
// The rules of the synthesis are numbered in `.claude/tasks/fold.md`, Architecture. The rules
// that this file applies are in `rewrite`; each one names its number.

import type { Nullary, Op } from './compile.js';

/** One function as emit leaves it: its code, its frame size and its arity. */
export interface FunctionCode {
    code: Op[];
    frame: number;
    arity: number;
}

const f32 = Math.fround;

// ── the table ─────────────────────────────────────────────────────────────────

/**
 * The operations the fold computes. Each one is bit-exact between the two evaluators
 * (`CLAUDE.md` §10, Numbers). The five transcendentals are not here: `evaluate` rounds them
 * from `f64`, and the Rust runtime computes them in `f32`, so a constant of one host can differ
 * from the other in the last bit. They stay instructions.
 */
type FoldOp =
    | 'Add' | 'Sub' | 'Mul' | 'Div' | 'Mod' | 'Neg'
    | 'Abs' | 'Sign' | 'Max' | 'Min' | 'Step' | 'Mix' | 'Clamp' | 'Select'
    | 'Lt' | 'Gt' | 'Le' | 'Ge' | 'Eq';

export interface OpSpec {
    /** How many values the operation pops. */
    pops: number;
    /** The result, exactly as `src/evaluate.ts` computes it. `args` is in stack order, bottom first. */
    f: (args: number[]) => number;
}

/** `Record<FoldOp, …>` makes the table exhaustive: a name in `FoldOp` with no entry does not compile. */
const FOLDABLE: Record<FoldOp, OpSpec> = {
    Add: { pops: 2, f: ([a, b]) => f32(a + b) },
    Sub: { pops: 2, f: ([a, b]) => f32(a - b) },
    Mul: { pops: 2, f: ([a, b]) => f32(a * b) },
    Div: { pops: 2, f: ([a, b]) => f32(a / b) },
    // The Euclidean remainder, as `evaluate` computes it: the truncated remainder, then the fix
    // `r < 0 → r + |b|`.
    Mod: {
        pops: 2,
        f: ([a, b]) => {
            const r = f32(a % b);
            return r < 0 ? f32(r + Math.abs(b)) : r;
        },
    },
    Neg: { pops: 1, f: ([a]) => f32(-a) },
    Abs: { pops: 1, f: ([a]) => f32(Math.abs(a)) },
    // The sign of zero is zero, as in the runtime.
    Sign: { pops: 1, f: ([a]) => f32(a === 0 ? 0 : Math.sign(a)) },
    Max: { pops: 2, f: ([a, b]) => f32(Math.max(a, b)) },
    Min: { pops: 2, f: ([a, b]) => f32(Math.min(a, b)) },
    Step: { pops: 2, f: ([edge, x]) => (x < edge ? 0 : 1) },
    // Every step rounds, also `1 - t`.
    Mix: { pops: 3, f: ([a, b, t]) => f32(f32(f32(1 - t) * a) + f32(t * b)) },
    Clamp: { pops: 3, f: ([x, lo, hi]) => f32(Math.min(Math.max(x, lo), hi)) },
    Select: { pops: 4, f: ([edge, x, a, b]) => (x < edge ? a : b) },
    Lt: { pops: 2, f: ([a, b]) => (a < b ? 1 : 0) },
    Gt: { pops: 2, f: ([a, b]) => (a > b ? 1 : 0) },
    Le: { pops: 2, f: ([a, b]) => (a <= b ? 1 : 0) },
    Ge: { pops: 2, f: ([a, b]) => (a >= b ? 1 : 0) },
    Eq: { pops: 2, f: ([a, b]) => (a === b ? 1 : 0) },
};

/** The table entry of an operation, or `undefined` for a transcendental. */
export function foldSpec(op: Nullary): OpSpec | undefined {
    return (FOLDABLE as Partial<Record<Nullary, OpSpec>>)[op];
}

/** The names in the table, for the test that compares each one with the evaluator. */
export const FOLD_OPS = Object.keys(FOLDABLE) as FoldOp[];

/** How many values a nullary operation pops. */
function popsOf(op: Nullary): number {
    return foldSpec(op)?.pops ?? (op === 'Pow' ? 2 : 1);
}

// ── the analysis ──────────────────────────────────────────────────────────────

/** A value the analysis knows: a constant `f32`, or `null` for unknown. */
type Cell = number | null;

const UNKNOWN: Cell = null;

const isKnown = (c: Cell): c is number => c !== null;

/** The symbolic state on entry to one instruction. */
interface State {
    /** The operand stack, bottom first. */
    stack: Cell[];
    /** The frame slots: the parameters first, then the bindings. */
    locals: Cell[];
}

interface Analysis {
    /** The state on entry to each instruction, or `null` when no path reaches it. */
    entry: (State | null)[];
    /** How many paths reach each instruction. */
    preds: number[];
    /** The value at `Ret`: known when every path returns the same bits. */
    result: Cell;
}

/**
 * The meet of two paths: known only when both hold the same bits. `Object.is`, so two paths that
 * return `NaN` agree, and `+0` and `-0` do not.
 */
function meet(a: Cell, b: Cell): Cell {
    return isKnown(a) && isKnown(b) && Object.is(a, b) ? a : UNKNOWN;
}

/**
 * Fill the analysis of one function.
 *
 * `params` gives the parameters, known or unknown. `call` gives the value of a `Call` with the
 * given arguments: a callee run gives it in stage 5b, and `unknown` when the callee reads an
 * input or the arguments are not all known.
 */
function analyze(
    code: Op[],
    frame: number,
    params: Cell[],
    call: (callee: number, args: Cell[]) => Cell,
): Analysis {
    const n = code.length;
    const entry: (State | null)[] = new Array(n).fill(null);
    const preds: number[] = new Array(n).fill(0);
    const locals: Cell[] = new Array(frame).fill(UNKNOWN);
    params.forEach((p, i) => (locals[i] = p));
    entry[0] = { stack: [], locals };
    preds[0] = 1;

    // `undefined` until a Ret is reached: no path has returned yet.
    let result: Cell | undefined;

    /** One path reaches `at` in state `s`: adopt the state, or meet it with what is there. */
    const reach = (at: number, s: State): void => {
        const e = entry[at];
        if (e === null) {
            entry[at] = { stack: [...s.stack], locals: [...s.locals] };
        } else {
            e.stack = e.stack.map((c, i) => meet(c, s.stack[i]));
            e.locals = e.locals.map((c, i) => meet(c, s.locals[i]));
        }
        preds[at]++;
    };

    const pop = (s: State, count: number): Cell[] => s.stack.splice(s.stack.length - count, count);

    for (let pc = 0; pc < n; pc++) {
        const s = entry[pc];
        if (s === null) continue; // no path reaches this instruction
        const instr = code[pc];

        switch (instr.op) {
            case 'Push':
                s.stack.push(f32(instr.value));
                break;
            case 'LoadState':
                s.stack.push(UNKNOWN);
                break;
            case 'LoadLocal':
                s.stack.push(s.locals[instr.index]);
                break;
            case 'StoreLocal':
                s.locals[instr.index] = pop(s, 1)[0];
                break;

            case 'Jump':
                reach(instr.target, s);
                continue; // this path ends here
            case 'JumpIfFalse': {
                const c = pop(s, 1)[0];
                // Each path runs when the condition is unknown, or when its known value says so.
                // A known condition leaves the other arm unreachable, and the synthesis does not
                // emit that arm: Proof A rejects an instruction that nothing reaches.
                const jumps = !isKnown(c) || c === 0;
                const falls = !isKnown(c) || c !== 0;
                if (jumps) reach(instr.target, s);
                if (!falls) continue;
                break;
            }
            case 'Call': {
                const args = pop(s, instr.arity);
                s.stack.push(call(instr.target, args));
                break;
            }
            case 'Ret':
                result = result === undefined ? s.stack[s.stack.length - 1] : meet(result, s.stack[s.stack.length - 1]);
                continue;

            default: {
                // A nullary operation.
                const spec = foldSpec(instr.op);
                const args = pop(s, popsOf(instr.op));
                s.stack.push(spec && args.every(isKnown) ? spec.f(args) : UNKNOWN);
            }
        }

        if (pc + 1 < n) reach(pc + 1, s);
    }

    return { entry, preds, result: result ?? UNKNOWN };
}

// ── the synthesis ─────────────────────────────────────────────────────────────

/**
 * A jump to the next instruction does nothing, and neither does a jump that lands on itself:
 * nothing was emitted between it and its target. Drop each one, then number the targets again.
 */
function compact(ops: Op[]): Op[] {
    const out: Op[] = [];
    const index: number[] = new Array(ops.length + 1);
    ops.forEach((instr, i) => {
        index[i] = out.length;
        if (!(instr.op === 'Jump' && instr.target <= i + 1)) out.push(instr);
    });
    index[ops.length] = out.length;
    for (const instr of out) {
        if (instr.op === 'Jump' || instr.op === 'JumpIfFalse') instr.target = index[instr.target];
    }
    return out;
}

/**
 * Rewrite the code of one function from its analysis. The rules are those of `fold.md`. `call`
 * gives the value of a `Call` whose arguments are all known: known when the callee ran at
 * compile time, else unknown.
 */
function rewrite(code: Op[], a: Analysis, call: (callee: number, args: number[]) => Cell): Op[] {
    const out: Op[] = [];
    /** Old index → new index, for each instruction and for one past the last. */
    const index: number[] = new Array(code.length + 1);
    /** Rule 1: the known values on top of the stack that are not on the emitted stack yet. */
    let pending: number[] = [];

    /** Put each pending constant on the emitted stack, bottom first. */
    const flush = (): void => {
        for (const value of pending) out.push({ op: 'Push', value });
        pending = [];
    };

    /**
     * The identities of `fold.md`, each exact by IEEE 754. `x * 1`, `x / 1` and `x - 0` give `x`
     * when the constant is the right operand. `x + 0` and `0 - x` are not identities:
     * `-0 + 0` is `+0`, and `0 - 0` is `+0` where `-x` would be `-0`.
     */
    const identity = (op: Nullary, c: number): boolean =>
        ((op === 'Mul' || op === 'Div') && c === 1) || (op === 'Sub' && c === 0);

    /** Set when the pending 1 of `1 * x` was dropped: the Mul that consumed it is dropped next. */
    let dropNextMul = false;

    /** `1 * x`, with `x` the one unknown push at `pc`, and the Mul right after it. */
    const unitTimes = (pc: number): boolean =>
        pending.length === 1 && pending[0] === 1 && code[pc + 1]?.op === 'Mul';

    for (let pc = 0; pc < code.length; pc++) {
        const s = a.entry[pc];
        if (s === null) {
            index[pc] = out.length; // a jump over this instruction lands on the next one
            continue;
        }
        // Rule 7: each path that reaches a join pushes its pending constants first, so every
        // path arrives at the same height.
        if (a.preds[pc] > 1) flush();
        index[pc] = out.length;

        const instr = code[pc];
        switch (instr.op) {
            case 'Push':
                pending.push(f32(instr.value));
                break;
            // Rule 1: an unknown value goes onto the stack, and each pending constant goes first.
            case 'LoadState':
                // `1 * x`: the pending 1 is the left operand of the Mul after this push. It is
                // dropped here, and that Mul with it. A stack machine cannot drop it later.
                if (unitTimes(pc)) {
                    pending = [];
                    dropNextMul = true;
                } else flush();
                out.push(instr);
                break;
            case 'LoadLocal': {
                // Rule 5: a load of a known slot becomes pending. Any other load is copied.
                const c = s.locals[instr.index];
                if (isKnown(c)) {
                    pending.push(c);
                } else if (unitTimes(pc)) {
                    pending = [];
                    dropNextMul = true;
                    out.push(instr);
                } else {
                    flush();
                    out.push(instr);
                }
                break;
            }
            case 'StoreLocal':
                // Rule 4: a pending value needs no store. The analysis knows the slot from here.
                if (pending.length === 0) out.push(instr);
                else pending.pop();
                break;

            case 'Jump':
                if (a.preds[instr.target] > 1) flush(); // rule 7, on the jumping path
                out.push(instr);
                break;
            case 'JumpIfFalse':
                if (pending.length === 0) {
                    out.push(instr);
                    break;
                }
                // Rule 6: the condition is known. Only the arm that runs is in the analysis, so
                // only that arm is emitted. A false condition still jumps over the true arm.
                if (pending.pop() === 0) out.push({ op: 'Jump', target: instr.target });
                break;

            case 'Call': {
                if (pending.length >= instr.arity) {
                    // Rule 9: every argument is known, so the callee can run at compile time.
                    const args = pending.splice(pending.length - instr.arity, instr.arity);
                    const value = call(instr.target, args);
                    if (isKnown(value)) {
                        pending.push(value);
                        break;
                    }
                    pending.push(...args); // the call stays, and so do its arguments
                }
                flush();
                out.push(instr);
                break;
            }

            // Rule 8.
            case 'Ret':
                flush();
                out.push(instr);
                break;

            default: {
                if (dropNextMul) {
                    dropNextMul = false; // the Mul of `1 * x`
                    break;
                }
                const spec = foldSpec(instr.op);
                const pops = popsOf(instr.op);
                // `x * 1`, `x / 1` and `x - 0`: the constant is the right operand, so it is the
                // pending one, and the operand below it is the result.
                if (pops === 2 && pending.length === 1 && identity(instr.op, pending[0])) {
                    pending.pop();
                    break;
                }
                if (pending.length < pops) {
                    // `-(-x)`: the sign bit flips twice. The Neg under this one was the last
                    // instruction emitted, so the two cancel.
                    if (instr.op === 'Neg' && out[out.length - 1]?.op === 'Neg') {
                        out.pop();
                        break;
                    }
                    // Rule 3: an operand is unknown, so the operation runs.
                    flush();
                    out.push(instr);
                    break;
                }
                const args = pending.splice(pending.length - pops, pops);
                if (spec) {
                    pending.push(spec.f(args)); // rule 2
                } else {
                    // A transcendental keeps its operands.
                    pending.push(...args);
                    flush();
                    out.push(instr);
                }
            }
        }
    }
    index[code.length] = out.length;

    for (const instr of out) {
        if (instr.op === 'Jump' || instr.op === 'JumpIfFalse') instr.target = index[instr.target];
    }
    return compact(out);
}

// ── the stage ─────────────────────────────────────────────────────────────────

/**
 * Stage 5b: fold the code of every function. `linkOrder` is the layout link will use, and a
 * `Call` holds the index of its callee in it. `roots` are the functions a host runs by name:
 * each output leaf and each block condition. The input is not changed; the result holds a new
 * code array for each function, and a layout without the functions that have no caller left.
 *
 * A `Call` with only known arguments runs its callee through the analysis, with those arguments
 * in the callee's frame, on the code as emit wrote it. The callee can call another function the
 * same way. The call graph is acyclic (commitment 5), so the runs end. One result is kept per
 * callee and per argument values: a chain of functions that two readers call is a diamond, and
 * without the table each level would run twice.
 */
export function foldStage(
    emitted: ReadonlyMap<string, FunctionCode>,
    linkOrder: string[],
    roots: readonly string[],
): { folded: Map<string, FunctionCode>; linkOrder: string[] } {
    const runs: { callee: string; args: number[]; result: Cell }[] = [];

    /** The value of a call of `callee` with the known `args`, or unknown. */
    const callValue = (callee: number, args: number[]): Cell => {
        const name = linkOrder[callee];
        const e = emitted.get(name);
        if (!e || e.arity !== args.length) return UNKNOWN;
        const done = runs.find((r) => r.callee === name && r.args.every((v, i) => Object.is(v, args[i])));
        if (done) return done.result;
        const { result } = analyze(e.code, e.frame, args, callCell);
        runs.push({ callee: name, args, result });
        return result;
    };

    /** The analysis and the synthesis ask with cells: a call runs when each argument is known. */
    function callCell(callee: number, cells: Cell[]): Cell {
        return cells.every(isKnown) ? callValue(callee, cells) : UNKNOWN;
    }

    const folded = new Map<string, FunctionCode>();
    for (const name of linkOrder) {
        const e = emitted.get(name)!;
        const params: Cell[] = new Array(e.arity).fill(UNKNOWN);
        const a = analyze(e.code, e.frame, params, callCell);
        folded.set(name, { ...e, code: rewrite(e.code, a, callValue) });
    }

    // A function that no root reaches, directly or through a call that stayed, has no caller
    // left: a `let` whose every call ran at compile time, or a spring helper of a dead arm.
    const live = new Set<string>();
    const queue = [...roots];
    while (queue.length > 0) {
        const name = queue.pop()!;
        if (live.has(name) || !folded.has(name)) continue;
        live.add(name);
        for (const instr of folded.get(name)!.code) {
            if (instr.op === 'Call') queue.push(linkOrder[instr.target]);
        }
    }
    const kept = linkOrder.filter((name) => live.has(name));
    if (kept.length === linkOrder.length) return { folded, linkOrder };

    // Each Call holds an index into the layout, so those are numbered again.
    for (const name of kept) {
        const e = folded.get(name)!;
        folded.set(name, {
            ...e,
            code: e.code.map((instr) =>
                instr.op === 'Call' ? { ...instr, target: kept.indexOf(linkOrder[instr.target]) } : instr,
            ),
        });
    }
    return { folded, linkOrder: kept };
}
