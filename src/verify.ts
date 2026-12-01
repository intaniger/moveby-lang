// The verifier: the checks a program passes before anything translates or runs it.
//
// `toWasm`, `init` and `evaluate` trust the bytecode they get. A `Bytecode` object can come
// from this compiler or from somewhere else, and nothing in the object says which. So each of
// the three runs `verify` first, and a refusal carries one stable code.
//
// **Proof A — the operand stack, per function.**
//
// A single accumulating pass over the instruction array is sound only for straight-line code.
// It assumes the next instruction always runs after this one, and a jump breaks that: the
// running total then describes no real execution.
//
// The fix is a height table checked at the target instead of accumulated. Each jump writes the
// height it leaves behind into `expected[target]`. On arrival at an index that holds a recorded
// height, the height carried must equal it. Two jumps to one target must agree. This is the
// rule a WebAssembly validator applies at a block boundary, and it is sound here only because
// jumps are forward-only.
//
// **Proof B — the call graph.**
//
// Proof A bounds one function. The language forbids recursion, so the call graph must have no
// cycle, and here that stops being a convention and becomes a checked fact. With no cycle and
// forward-only jumps, every run ends.
//
// **The tables.** The output table and the block table of `delta` name functions and slots.
// They are checked after the code, so a program with two faults reports the fault in the code.
//
// **The fields.** A wrong value with no error needs one fact that the bytecode states twice,
// in two copies that disagree: a leaf's code and its `reads`, a slot and the part of the
// record it must be in, a slot and the path beside it, the input counts and the record width,
// a kind's `id` and the kind names. The checks of these fields come last, so a program with
// two faults reports the fault of the code or the tables.
//
// Every walk here uses an explicit stack, never recursion: the verifier has no size limit, so
// a long call chain must not overflow the JavaScript stack.

import type { Bytecode, Func, Op } from './compile.js';

/** Every stable code the verifier gives, in the order of the checks. Each names one rule. */
export const VERIFY_CODES = [
    // what a typed bytecode would give for free
    'unknown_op',
    'bad_operand',
    // Proof B, the empty program
    'no_functions',
    // Proof A, per function
    'func_out_of_range',
    'missing_ret',
    'bad_state_index',
    'bad_local_index',
    'bad_jump_target',
    'backward_jump',
    'height_mismatch',
    'unreachable',
    'stack_underflow',
    'not_one_result',
    'bad_call_target',
    'arity_mismatch',
    'frame_delta_mismatch',
    // Proof B, the call graph
    'call_graph_cycle',
    // the output table and the block table
    'output_out_of_range',
    'output_arity',
    'block_out_of_range',
    'block_arity',
    'block_slot',
    'block_order',
    // the fields
    'read_set_mismatch',
    'bad_slot',
    'bad_kind_id',
    'bad_input_path',
] as const;

/** One stable code of the verifier. */
export type VerifyCode = (typeof VERIFY_CODES)[number];

/** What `verify` gives: success, or the one rule the program breaks. */
export type VerifyResult = { ok: true } | { ok: false; code: VerifyCode; message: string };

/**
 * `init` and `evaluate` refuse a program that `verify` refuses. `code` is stable, so a host
 * can branch on the rule; the message says which part of the program breaks it.
 *
 * This is a property of the program, not of the input values of the call, so it is not an
 * `InitError` or an `EvaluateError`.
 */
export class VerifyError extends Error {
    constructor(
        readonly code: VerifyCode,
        message: string,
    ) {
        super(message);
    }
}

/** Run `verify`, and throw `VerifyError` on a refusal. */
export function requireVerified(bytecode: Bytecode): void {
    const result = verify(bytecode);
    if (!result.ok) throw new VerifyError(result.code, result.message);
}

/** One broken rule. Internal: `verify` turns it into a result. */
class Refusal {
    constructor(
        readonly code: VerifyCode,
        readonly message: string,
    ) {}
}

function refuse(code: VerifyCode, message: string): never {
    throw new Refusal(code, message);
}

/**
 * Check one program. The checks run in a fixed order, and the first rule that fails gives
 * the result: the operands, the empty program, Proof A for each function, Proof B, the output
 * table, then the block table.
 */
export function verify(bytecode: Bytecode): VerifyResult {
    try {
        checkOperands(bytecode);
        if (bytecode.funcs.length === 0) {
            refuse('no_functions', 'the program has no function. Each output is a function.');
        }
        const entryOf = entries(bytecode.funcs);
        bytecode.funcs.forEach((_, fi) => proofA(bytecode, fi, entryOf));
        const callees = proofB(bytecode, entryOf);
        checkOutputs(bytecode);
        checkBlocks(bytecode, callees);
        checkFields(bytecode, callees);
        return { ok: true };
    } catch (error) {
        if (error instanceof Refusal) return { ok: false, code: error.code, message: error.message };
        throw error;
    }
}

// ── the operands ────────────────────────────────────────────────────────────────

/**
 * Each instruction name, and nothing else. A `Record` over every `op` of the type: a new
 * instruction in `src/compile.ts` is a type error here until it is listed.
 */
const KNOWN: Record<Op['op'], true> = {
    Push: true, LoadInput: true, LoadLocal: true, StoreLocal: true, Call: true,
    Jump: true, JumpIfFalse: true,
    Add: true, Sub: true, Mul: true, Div: true, Mod: true, Pow: true, Neg: true,
    Sin: true, Cos: true, Sqrt: true, Abs: true, Sign: true, Exp: true,
    Max: true, Min: true, Step: true, Mix: true, Clamp: true, Select: true,
    Lt: true, Gt: true, Le: true, Ge: true, Eq: true,
    Ret: true,
};

/** An index or a count: a non-negative integer. */
function isIndex(value: unknown): boolean {
    return Number.isInteger(value) && (value as number) >= 0;
}

function needIndex(value: unknown, what: string): void {
    if (!isIndex(value)) {
        refuse('bad_operand', `${what} is ${String(value)}. An index or a count is a non-negative integer.`);
    }
}

/**
 * Each instruction is one the evaluators know, and each index and count is a non-negative
 * integer. A typed bytecode would give both for free; a JavaScript object gives neither.
 */
function checkOperands(bytecode: Bytecode): void {
    bytecode.code.forEach((instr: unknown, pc) => {
        const op = (instr as { op?: unknown } | null)?.op;
        if (typeof op !== 'string' || !Object.hasOwn(KNOWN, op)) {
            refuse('unknown_op', `instruction ${pc} is not an instruction of moveby-lang.`);
        }
        const i = instr as Op;
        switch (i.op) {
            case 'Push':
                if (typeof i.value !== 'number') {
                    refuse('bad_operand', `the value of \`Push\` at ${pc} is not a number.`);
                }
                break;
            case 'LoadInput':
            case 'LoadLocal':
            case 'StoreLocal':
                needIndex(i.index, `the index of \`${i.op}\` at ${pc}`);
                break;
            case 'Call':
                needIndex(i.target, `the target of \`Call\` at ${pc}`);
                needIndex(i.arity, `the arity of \`Call\` at ${pc}`);
                needIndex(i.fpDelta, `the frame delta of \`Call\` at ${pc}`);
                break;
            case 'Jump':
            case 'JumpIfFalse':
                needIndex(i.target, `the target of \`${i.op}\` at ${pc}`);
                break;
            case 'Add': case 'Sub': case 'Mul': case 'Div': case 'Mod': case 'Pow': case 'Neg':
            case 'Sin': case 'Cos': case 'Sqrt': case 'Abs': case 'Sign': case 'Exp':
            case 'Max': case 'Min': case 'Step': case 'Mix': case 'Clamp': case 'Select':
            case 'Lt': case 'Gt': case 'Le': case 'Ge': case 'Eq':
            case 'Ret':
                break; // no operand
            default: {
                const never: never = i;
                return never;
            }
        }
    });
    bytecode.funcs.forEach((f, fi) => {
        needIndex(f.entry, `the entry of function ${fi}`);
        needIndex(f.len, `the length of function ${fi}`);
        needIndex(f.arity, `the arity of function ${fi}`);
        needIndex(f.frame, `the frame of function ${fi}`);
    });
    needIndex(bytecode.recordWidth, 'the record width');
    forEachLeaf(bytecode, (func, path) => needIndex(func, `the function of \`${path}\``));
    for (const out of bytecode.outputs) {
        if (out.type !== 'object') continue;
        needIndex(out.kind.id, `the kind id of \`${out.name}\``);
        out.kind.args.forEach((a, ai) => {
            if (a.kind === 'using') needIndex(a.slot, `the slot of argument ${ai} of \`${out.name}\``);
            if (a.kind === 'computed') needIndex(a.func, `the function of argument ${ai} of \`${out.name}\``);
        });
    }
    bytecode.blocks.forEach((block, bi) => {
        needIndex(block.cond, `the condition of block ${bi}`);
        for (const f of block.fields) {
            needIndex(f.slot, `the slot of \`${f.name}\` in block ${bi}`);
            needIndex(f.snap, `the snapshot slot of \`${f.name}\` in block ${bi}`);
        }
    });
}

/** Each leaf of the output table, in output order: its function and its path. */
function forEachLeaf(bytecode: Bytecode, visit: (func: number, path: string) => void): void {
    for (const out of bytecode.outputs) {
        if (out.type === 'field') visit(out.func, out.name);
        else for (const p of out.properties) visit(p.func, `${out.name}.${p.name}`);
    }
}

/** The function at each entry. Two functions with one entry: the first one is the target. */
function entries(funcs: readonly Func[]): Map<number, number> {
    const entryOf = new Map<number, number>();
    funcs.forEach((f, fi) => {
        if (!entryOf.has(f.entry)) entryOf.set(f.entry, fi);
    });
    return entryOf;
}

// ── Proof A ─────────────────────────────────────────────────────────────────────

/**
 * Record the height a jump leaves behind, at its target. A target outside the function, a
 * target that is not strictly ahead, and a second height that disagrees with the first are
 * refused.
 */
function record(
    expected: (number | undefined)[],
    lo: number,
    hi: number,
    pc: number,
    target: number,
    height: number,
): void {
    if (target < lo || target >= hi) {
        refuse('bad_jump_target', `the jump at ${pc} goes to ${target}, outside its function [${lo}, ${hi}).`);
    }
    if (target <= pc) {
        refuse('backward_jump', `the jump at ${pc} goes back to ${target}. A jump goes forward only, so every run ends.`);
    }
    const seen = expected[target - lo];
    if (seen === undefined) expected[target - lo] = height;
    else if (seen !== height) {
        refuse('height_mismatch', `two paths reach ${target} with stacks of ${seen} and ${height}. Every path to one point leaves one height.`);
    }
}

/** Proof A for one function. */
function proofA(bytecode: Bytecode, fi: number, entryOf: Map<number, number>): void {
    const { code, funcs, recordWidth } = bytecode;
    const f = funcs[fi];
    const lo = f.entry;
    const hi = f.entry + f.len;
    if (lo >= hi || hi > code.length) {
        refuse('func_out_of_range', `function ${fi} spans [${lo}, ${hi}), outside the ${code.length} instructions.`);
    }
    if (code[hi - 1].op !== 'Ret') {
        refuse('missing_ret', `function ${fi} does not end in \`Ret\`.`);
    }
    if (f.arity > f.frame) {
        // The parameters fill the first `arity` frame slots, so the window cannot be narrower.
        refuse('bad_local_index', `function ${fi} takes ${f.arity} parameter(s) in a frame of ${f.frame}.`);
    }

    const expected: (number | undefined)[] = new Array(hi - lo);
    // A function starts with an empty operand stack. Its arguments are already in the frame.
    expected[0] = 0;
    // `undefined`: nothing reaches here yet, or the instruction before ended its path.
    let height: number | undefined;

    for (let pc = lo; pc < hi; pc++) {
        const seen = expected[pc - lo];
        if (seen !== undefined) {
            if (height === undefined) height = seen;
            else if (height !== seen) {
                refuse('height_mismatch', `two paths reach ${pc} with stacks of ${seen} and ${height}. Every path to one point leaves one height.`);
            }
        }
        if (height === undefined) {
            refuse('unreachable', `no path reaches instruction ${pc}. The compiler writes no dead code.`);
        }
        let cur: number = height;
        const need = (n: number): void => {
            if (cur < n) {
                refuse('stack_underflow', `instruction ${pc} takes ${n} value(s) from a stack of ${cur}.`);
            }
        };

        const instr = code[pc];
        switch (instr.op) {
            case 'Push':
                cur += 1;
                break;
            case 'LoadInput':
                if (instr.index >= recordWidth) {
                    refuse('bad_state_index', `instruction ${pc} reads slot ${instr.index} of a record of ${recordWidth}.`);
                }
                cur += 1;
                break;
            case 'LoadLocal':
                if (instr.index >= f.frame) {
                    refuse('bad_local_index', `instruction ${pc} reads local ${instr.index} of a frame of ${f.frame}.`);
                }
                cur += 1;
                break;
            case 'StoreLocal':
                if (instr.index >= f.frame) {
                    refuse('bad_local_index', `instruction ${pc} writes local ${instr.index} of a frame of ${f.frame}.`);
                }
                need(1);
                cur -= 1;
                break;

            // Binary: pop two, push one.
            case 'Add': case 'Sub': case 'Mul': case 'Div': case 'Mod': case 'Pow':
            case 'Max': case 'Min': case 'Step':
            case 'Lt': case 'Gt': case 'Le': case 'Ge': case 'Eq':
                need(2);
                cur -= 1;
                break;

            // Unary: rewrite in place.
            case 'Neg': case 'Sin': case 'Cos': case 'Sqrt': case 'Abs': case 'Sign': case 'Exp':
                need(1);
                break;

            // Ternary: pop three, push one.
            case 'Mix': case 'Clamp':
                need(3);
                cur -= 2;
                break;

            // Quaternary: pop four, push one.
            case 'Select':
                need(4);
                cur -= 3;
                break;

            case 'Jump':
                record(expected, lo, hi, pc, instr.target, cur);
                height = undefined; // this path ends here
                continue;
            case 'JumpIfFalse':
                need(1);
                cur -= 1; // the test is taken on both paths
                record(expected, lo, hi, pc, instr.target, cur);
                height = cur; // the fall-through path goes on
                continue;

            case 'Call': {
                const callee = entryOf.get(instr.target);
                if (callee === undefined) {
                    refuse('bad_call_target', `the call at ${pc} goes to ${instr.target}, which is no function's entry.`);
                }
                if (funcs[callee].arity !== instr.arity) {
                    refuse('arity_mismatch', `the call at ${pc} passes ${instr.arity} argument(s) to a function of ${funcs[callee].arity}.`);
                }
                // The callee's window sits just above the caller's, so the delta is the
                // caller's own frame. Proof B counts the callee's window.
                if (instr.fpDelta !== f.frame) {
                    refuse('frame_delta_mismatch', `the call at ${pc} moves the frame by ${instr.fpDelta}, and its function's frame is ${f.frame}.`);
                }
                need(instr.arity);
                cur -= instr.arity;
                cur += 1; // the callee's `Ret` leaves one value
                break;
            }

            case 'Ret':
                // A function returns one value, so its `Ret` must find one. This is also
                // what makes the "+1" of `Call` true.
                if (cur !== 1) {
                    refuse('not_one_result', `the \`Ret\` at ${pc} finds ${cur} value(s). A function returns exactly one.`);
                }
                height = undefined;
                continue;

            default: {
                const never: never = instr;
                return never;
            }
        }
        height = cur;
    }
}

// ── Proof B ─────────────────────────────────────────────────────────────────────

/**
 * Build the call graph and refuse a cycle. Returns each function's callees, each once. The
 * block-order check walks the same edges. Proof A has already checked every call target.
 */
function proofB(bytecode: Bytecode, entryOf: Map<number, number>): number[][] {
    const { code, funcs } = bytecode;
    const callees: number[][] = funcs.map((f) => {
        const out = new Set<number>();
        for (let pc = f.entry; pc < f.entry + f.len; pc++) {
            const instr = code[pc];
            if (instr.op === 'Call') out.add(entryOf.get(instr.target)!);
        }
        return [...out];
    });

    // A depth-first walk with an explicit stack. 0 = not seen, 1 = on the current path,
    // 2 = finished. Meeting a function on the current path is a cycle: the program recurses.
    const colour = new Uint8Array(funcs.length);
    for (let root = 0; root < funcs.length; root++) {
        if (colour[root] !== 0) continue;
        const stack: { fi: number; next: number }[] = [{ fi: root, next: 0 }];
        colour[root] = 1;
        while (stack.length > 0) {
            const top = stack[stack.length - 1];
            if (top.next < callees[top.fi].length) {
                const callee = callees[top.fi][top.next++];
                if (colour[callee] === 1) {
                    refuse('call_graph_cycle', `function ${top.fi} reaches itself through function ${callee}. moveby-lang forbids recursion, so every run ends.`);
                }
                if (colour[callee] === 0) {
                    colour[callee] = 1;
                    stack.push({ fi: callee, next: 0 });
                }
            } else {
                colour[top.fi] = 2;
                stack.pop();
            }
        }
    }
    return callees;
}

// ── the tables ──────────────────────────────────────────────────────────────────

/**
 * Each leaf of the output table names a real function, and that function takes no parameter:
 * a leaf gives its value on its own.
 */
function checkOutputs(bytecode: Bytecode): void {
    forEachLeaf(bytecode, (func, path) => {
        if (func >= bytecode.funcs.length) {
            refuse('output_out_of_range', `\`${path}\` names function ${func} of ${bytecode.funcs.length}.`);
        }
        if (bytecode.funcs[func].arity !== 0) {
            refuse('output_arity', `\`${path}\` names a function of ${bytecode.funcs[func].arity} parameter(s). A leaf takes none.`);
        }
    });
}

/**
 * The block table of `delta`: the bounds, the slots, then the order. The instance writes
 * the snapshot slots through this table, on memory it keeps between frames.
 */
function checkBlocks(bytecode: Bytecode, callees: readonly number[][]): void {
    const { blocks, funcs, code, recordWidth } = bytecode;
    // The block that owns each snapshot slot. One owner per slot, and no field slot is owned.
    const owner = new Map<number, number>();
    blocks.forEach((block, bi) => {
        if (block.cond >= funcs.length) {
            refuse('block_out_of_range', `block ${bi} names condition ${block.cond} of ${funcs.length} functions.`);
        }
        if (funcs[block.cond].arity !== 0) {
            refuse('block_arity', `the condition of block ${bi} takes ${funcs[block.cond].arity} parameter(s). A condition takes none.`);
        }
        for (const f of block.fields) {
            if (f.slot >= recordWidth || f.snap >= recordWidth) {
                refuse('block_slot', `\`${f.name}\` in block ${bi} names slots ${f.slot} and ${f.snap} of a record of ${recordWidth}.`);
            }
            if (owner.has(f.snap) || owner.has(f.slot)) {
                refuse('block_slot', `\`${f.name}\` in block ${bi} names a slot that a snapshot already holds. Each snapshot slot has one block, and no field is a snapshot.`);
            }
            owner.set(f.snap, bi);
        }
    });

    // The order. A block's condition, and each function it calls at any depth, read only the
    // snapshot slots of earlier blocks. Every instruction counts, so both arms of each `if`
    // count. This is the relation that gives the compiler its order.
    blocks.forEach((block, bi) => {
        const seen = new Uint8Array(funcs.length);
        seen[block.cond] = 1;
        const queue = [block.cond];
        while (queue.length > 0) {
            const fi = queue.pop()!;
            const f = funcs[fi];
            for (let pc = f.entry; pc < f.entry + f.len; pc++) {
                const instr = code[pc];
                if (instr.op !== 'LoadInput') continue;
                const bj = owner.get(instr.index);
                if (bj !== undefined && bj >= bi) {
                    refuse('block_order', `the condition of block ${bi} reads the snapshot slot ${instr.index} of block ${bj}. A condition reads only the snapshots of earlier blocks.`);
                }
            }
            for (const callee of callees[fi]) {
                if (!seen[callee]) {
                    seen[callee] = 1;
                    queue.push(callee);
                }
            }
        }
    });
}

// ── the fields ──────────────────────────────────────────────────────────────────

/**
 * The slots each function reads, through every call at any depth, in either arm of every
 * branch: ascending, each once. This walk is the verifier's own. It does not reuse the
 * compiler's `readSets`, because a walk compared with itself always agrees. Proof B has
 * refused every cycle, so a function under the walk is never met again on its own path.
 */
function readSetsOf(bytecode: Bytecode, callees: readonly number[][]): number[][] {
    const { code, funcs } = bytecode;
    const sets: (number[] | undefined)[] = new Array(funcs.length);
    for (let root = 0; root < funcs.length; root++) {
        if (sets[root] !== undefined) continue;
        const stack: { fi: number; next: number }[] = [{ fi: root, next: 0 }];
        while (stack.length > 0) {
            const top = stack[stack.length - 1];
            if (top.next < callees[top.fi].length) {
                const callee = callees[top.fi][top.next++];
                if (sets[callee] === undefined) stack.push({ fi: callee, next: 0 });
                continue;
            }
            const slots = new Set<number>();
            const f = funcs[top.fi];
            for (let pc = f.entry; pc < f.entry + f.len; pc++) {
                const instr = code[pc];
                if (instr.op === 'LoadInput') slots.add(instr.index);
            }
            for (const callee of callees[top.fi]) for (const slot of sets[callee]!) slots.add(slot);
            sets[top.fi] = [...slots].sort((a, b) => a - b);
            stack.pop();
        }
    }
    return sets as number[][];
}

function sameList(a: readonly number[], b: readonly number[]): boolean {
    return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** The rules of the fields: each fact that the bytecode states twice agrees with itself. */
function checkFields(bytecode: Bytecode, callees: readonly number[][]): void {
    const { funcs, dynamicFields, usingInputs, recordWidth } = bytecode;
    const n = dynamicFields.length;
    const k = usingInputs.length;

    // A computed kind argument names a function as an output does.
    for (const out of bytecode.outputs) {
        if (out.type !== 'object') continue;
        for (const a of out.kind.args) {
            if (a.kind !== 'computed') continue;
            if (a.func >= funcs.length) {
                refuse('output_out_of_range', `the argument \`${a.path}\` of \`${out.name}\` names function ${a.func} of ${funcs.length}.`);
            }
            if (funcs[a.func].arity !== 0) {
                refuse('output_arity', `the argument \`${a.path}\` of \`${out.name}\` names a function of ${funcs[a.func].arity} parameter(s). It takes none.`);
            }
        }
    }

    // read_set_mismatch: a leaf's `reads` is what its code reads. The instance runs a leaf
    // again only when a slot of `reads` changed, so a missing slot gives a stale value.
    const sets = readSetsOf(bytecode, callees);
    const leafReads = (func: number, reads: readonly number[], path: string): void => {
        if (!sameList(reads, sets[func])) {
            refuse('read_set_mismatch', `\`${path}\` states the read-set [${reads.join(', ')}], and its code reads [${sets[func].join(', ')}]. A read-set lists each slot the code reads, ascending, each once.`);
        }
    };
    for (const out of bytecode.outputs) {
        if (out.type === 'field') leafReads(out.func, out.reads, out.name);
        else for (const p of out.properties) leafReads(p.func, p.reads, `${out.name}.${p.name}`);
    }

    // bad_slot: each slot is in the part of the record its role puts it in, and agrees with
    // the path beside it. The record is the dynamic inputs, the using inputs, then one
    // snapshot slot for each field of each block.
    const snapshots = bytecode.blocks.reduce((sum, block) => sum + block.fields.length, 0);
    if (recordWidth !== n + k + snapshots) {
        refuse('bad_slot', `the record width is ${recordWidth}, and the program has ${n} dynamic input(s), ${k} using input(s) and ${snapshots} snapshot slot(s).`);
    }
    bytecode.blocks.forEach((block, bi) => {
        for (const f of block.fields) {
            if (f.slot >= n || dynamicFields[f.slot] !== f.name) {
                refuse('bad_slot', `\`${f.name}\` in block ${bi} names slot ${f.slot}, which is not the dynamic input \`${f.name}\`.`);
            }
            if (f.snap < n + k) {
                refuse('bad_slot', `\`${f.name}\` in block ${bi} keeps its snapshot in slot ${f.snap}, which is an input. Snapshot slots follow the inputs.`);
            }
        }
    });
    for (const out of bytecode.outputs) {
        if (out.type !== 'object') continue;
        for (const a of out.kind.args) {
            if (a.kind === 'using') {
                const at = usingInputs.indexOf(a.path);
                if (at < 0 || a.slot !== n + at) {
                    refuse('bad_slot', `the argument \`${a.path}\` of \`${out.name}\` names slot ${a.slot}, which is not the using input \`${a.path}\`.`);
                }
            }
            if (a.kind === 'computed') {
                const outside = sets[a.func].find((slot) => slot < n || slot >= n + k);
                if (outside !== undefined) {
                    refuse('bad_slot', `the argument \`${a.path}\` of \`${out.name}\` reads slot ${outside}. A computed argument reads only using inputs: \`$init\` computes it once.`);
                }
            }
        }
    }

    // bad_kind_id: a kind's id is the index of its name in the sorted kind names.
    const objects = bytecode.outputs.flatMap((out) => (out.type === 'object' ? [out] : []));
    const names = [...new Set(objects.map((out) => out.kind.name))].sort();
    for (const out of objects) {
        if (out.kind.id !== names.indexOf(out.kind.name)) {
            refuse('bad_kind_id', `\`${out.name}\` gives the kind \`${out.kind.name}\` the id ${out.kind.id}, and its index in the sorted kind names is ${names.indexOf(out.kind.name)}.`);
        }
    }

    // bad_input_path: dynamic and using inputs share one namespace. A path appears once, and
    // no path is a group of another: `a` and `a.x` cannot both be leaves.
    const paths = new Set<string>();
    for (const path of [...dynamicFields, ...usingInputs]) {
        if (paths.has(path)) refuse('bad_input_path', `the input path \`${path}\` appears twice. Each input has one slot.`);
        paths.add(path);
    }
    for (const path of paths) {
        const segments = path.split('.');
        for (let i = 1; i < segments.length; i++) {
            const group = segments.slice(0, i).join('.');
            if (paths.has(group)) {
                refuse('bad_input_path', `the input \`${group}\` is a leaf and also the group of \`${path}\`. A path is a leaf or a group, not both.`);
            }
        }
    }
}
