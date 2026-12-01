// The verifier, `src/verify.ts`: each rule refuses with its own stable code, and the verifier
// accepts every program that the compiler writes.
//
// Each hand-built case starts from a program that passes, and changes one thing. The
// baseline passes first, so a refusal cannot come from another fault.

import { describe, expect, test } from 'vitest';
import { readdir, readFile } from 'node:fs/promises';
import {
    compileSource,
    DrawError,
    evaluate,
    EvaluateError,
    init,
    InitError,
    loadWasm,
    toWasm,
    VerifyError,
    type Bytecode,
    type Func,
    type Op,
} from '../src/index.js';
import { VERIFY_CODES, verify, type VerifyCode } from '../src/verify.js';
import { corpus } from './corpus.js';

const push = (value: number): Op => ({ op: 'Push', value });
const load = (index: number): Op => ({ op: 'LoadInput', index });
const local = (index: number): Op => ({ op: 'LoadLocal', index });
const RET: Op = { op: 'Ret' };
const ADD: Op = { op: 'Add' };

/** A program of one function per code list, each an output leaf when it takes no parameter. */
function program(
    bodies: { code: Op[]; arity?: number; frame?: number }[],
    recordWidth = 0,
): Bytecode {
    const code: Op[] = [];
    const funcs: Func[] = [];
    for (const [i, body] of bodies.entries()) {
        funcs.push({
            name: `f${i}`,
            entry: code.length,
            len: body.code.length,
            arity: body.arity ?? 0,
            frame: body.frame ?? body.arity ?? 0,
        });
        code.push(...body.code);
    }
    return {
        code,
        funcs,
        recordWidth,
        dynamicFields: Array.from({ length: recordWidth }, (_, i) => `s${i}`),
        usingInputs: [],
        blocks: [],
        outputs: [],
    };
}

/** `if s0 then 1 else 2`, the branch shape the compiler writes: 0..6 */
function branch(): Op[] {
    return [
        load(0),
        { op: 'JumpIfFalse', target: 4 },
        push(1),
        { op: 'Jump', target: 5 },
        push(2),
        RET,
    ];
}

function expectCode(b: Bytecode, code: VerifyCode): void {
    const result = verify(b);
    expect(result.ok ? 'ok' : result.code, result.ok ? '' : result.message).toBe(code);
}

function expectOk(b: Bytecode): void {
    const result = verify(b);
    expect(result.ok ? 'ok' : `${result.code}: ${result.message}`).toBe('ok');
}

describe('verify: proof A', () => {
    test('the baselines pass', () => {
        expectOk(program([{ code: branch() }], 1));
        expectOk(program([{ code: [push(1), RET] }]));
        expectOk(
            program([
                { code: [local(0), local(1), ADD, RET], arity: 2 },
                { code: [push(1), push(2), { op: 'Call', target: 0, arity: 2, fpDelta: 0 }, RET] },
            ]),
        );
    });

    test('a backward jump gives backward_jump', () => {
        const code = branch();
        code[3] = { op: 'Jump', target: 0 };
        expectCode(program([{ code }], 1), 'backward_jump');
        // A jump to itself is not forward either.
        code[3] = { op: 'Jump', target: 3 };
        expectCode(program([{ code }], 1), 'backward_jump');
    });

    test('a jump out of its function gives bad_jump_target', () => {
        const code = branch();
        code[3] = { op: 'Jump', target: 6 };
        expectCode(program([{ code }, { code: [push(1), RET] }], 1), 'bad_jump_target');
    });

    test('two jumps that disagree at one target give height_mismatch', () => {
        // The then-arm pushes two values, the else-arm one: the join at 5 sees 2 and 1.
        const code: Op[] = [
            load(0),
            { op: 'JumpIfFalse', target: 5 },
            push(1),
            push(1),
            { op: 'Jump', target: 6 },
            push(2),
            RET,
        ];
        expectCode(program([{ code }], 1), 'height_mismatch');
        // Two jumps write one target: `JumpIfFalse` leaves 0 values, `Jump` leaves 2. The
        // table refuses the second write, before any path arrives.
        const twoWrites: Op[] = [
            load(0),
            { op: 'JumpIfFalse', target: 5 },
            push(1),
            push(1),
            { op: 'Jump', target: 5 },
            push(1),
            RET,
        ];
        expectCode(program([{ code: twoWrites }], 1), 'height_mismatch');
    });

    test('unreachable code gives unreachable', () => {
        // An unconditional jump over one instruction that no jump targets.
        const code: Op[] = [{ op: 'Jump', target: 2 }, push(9), push(1), RET];
        expectCode(program([{ code }]), 'unreachable');
    });

    test('a stack underflow gives stack_underflow', () => {
        expectCode(program([{ code: [push(1), ADD, RET] }]), 'stack_underflow');
    });

    test('each operation takes its operands, Mod among them; one fewer gives stack_underflow', () => {
        const takes: [Op['op'], number][] = [
            ['Add', 2], ['Sub', 2], ['Mul', 2], ['Div', 2], ['Mod', 2], ['Pow', 2],
            ['Max', 2], ['Min', 2], ['Step', 2], ['Lt', 2], ['Gt', 2], ['Le', 2], ['Ge', 2], ['Eq', 2],
            ['Neg', 1], ['Sin', 1], ['Cos', 1], ['Sqrt', 1], ['Abs', 1], ['Sign', 1], ['Exp', 1],
            ['Mix', 3], ['Clamp', 3], ['Select', 4],
        ];
        for (const [op, n] of takes) {
            const operands = (count: number): Op[] => Array.from({ length: count }, () => push(1));
            // Each leaves one value: `n` operands make one result, the `Ret` finds it.
            expectOk(program([{ code: [...operands(n), { op } as Op, RET] }]));
            expectCode(program([{ code: [...operands(n - 1), { op } as Op, RET] }]), 'stack_underflow');
        }
    });

    test('a function that leaves two values gives not_one_result', () => {
        expectCode(program([{ code: [push(1), push(2), RET] }]), 'not_one_result');
    });

    test('a missing Ret gives missing_ret', () => {
        expectCode(program([{ code: [push(1), push(2), ADD] }]), 'missing_ret');
    });

    test('a function outside the code gives func_out_of_range', () => {
        const b = program([{ code: [push(1), RET] }]);
        b.funcs[0].len = 3;
        expectCode(b, 'func_out_of_range');
        b.funcs[0].len = 0;
        expectCode(b, 'func_out_of_range');
    });

    test('a read past the record gives bad_state_index', () => {
        expectOk(program([{ code: [load(1), RET] }], 2));
        expectCode(program([{ code: [load(2), RET] }], 2), 'bad_state_index');
    });

    test('a read past the frame window gives bad_local_index', () => {
        expectOk(program([{ code: [local(1), RET], arity: 1, frame: 2 }]));
        expectCode(program([{ code: [local(2), RET], arity: 1, frame: 2 }]), 'bad_local_index');
        expectCode(
            program([{ code: [push(1), { op: 'StoreLocal', index: 2 }, local(0), RET], arity: 1, frame: 2 }]),
            'bad_local_index',
        );
        // A frame narrower than the parameters.
        expectCode(program([{ code: [local(0), RET], arity: 2, frame: 1 }]), 'bad_local_index');
    });

    test('a bad call gives bad_call_target, arity_mismatch or frame_delta_mismatch', () => {
        const callee = { code: [local(0), local(1), ADD, RET], arity: 2 };
        const caller = (call: Op) => ({ code: [push(1), push(2), call, RET] });
        expectCode(
            program([callee, caller({ op: 'Call', target: 1, arity: 2, fpDelta: 0 })]),
            'bad_call_target',
        );
        expectCode(
            program([callee, caller({ op: 'Call', target: 0, arity: 1, fpDelta: 0 })]),
            'arity_mismatch',
        );
        expectCode(
            program([callee, caller({ op: 'Call', target: 0, arity: 2, fpDelta: 1 })]),
            'frame_delta_mismatch',
        );
    });

    test('an unknown instruction gives unknown_op', () => {
        const b = program([{ code: [push(1), RET] }]);
        b.code[0] = { op: 'Floor' } as unknown as Op;
        expectCode(b, 'unknown_op');
        b.code[0] = { op: 'toString' } as unknown as Op;
        expectCode(b, 'unknown_op');
        b.code[0] = null as unknown as Op;
        expectCode(b, 'unknown_op');
    });

    test('an index that is not a non-negative integer gives bad_operand', () => {
        for (const index of [-1, 0.5, NaN, Infinity, '0']) {
            expectCode(program([{ code: [load(index as number), RET] }], 1), 'bad_operand');
        }
        const b = program([{ code: [push(1), RET] }]);
        b.funcs[0].frame = -1;
        expectCode(b, 'bad_operand');
        const c = program([{ code: [push(1), RET] }]);
        c.recordWidth = 1.5;
        expectCode(c, 'bad_operand');
        expectCode(program([{ code: [push('1' as unknown as number), RET] }]), 'bad_operand');
        expectCode(
            program([{ code: [{ op: 'Jump', target: -1 }, push(1), RET] }]),
            'bad_operand',
        );
    });

    test('a negative Push value passes', () => {
        for (const value of [-1, -0, NaN, -Infinity, 3e38]) {
            expectOk(program([{ code: [push(value), RET] }]));
        }
    });

    test('it accepts every program of the examples and the behaviour suite that compiles', async () => {
        const { compiled, texts, multiFile } = await corpus();
        // Measured 2026-12-01: 1,600 distinct texts (the examples and the scenario programs),
        // 710 of them compile, and 77 of those `move` or `import` a file. Most scenarios that
        // do not compile state a refusal. A drop of the many-file count means the resolver
        // failed and those programs fell out unseen.
        expect(texts).toBeGreaterThanOrEqual(1600);
        expect(compiled.length).toBeGreaterThanOrEqual(700);
        expect(multiFile).toBeGreaterThanOrEqual(70);
        const refused = compiled.flatMap(({ name, bytecode }) => {
            const result = verify(bytecode);
            return result.ok ? [] : [`${name}: ${result.code}: ${result.message}`];
        });
        expect(refused).toEqual([]);
    }, 120_000);
});

/**
 * Two `delta` blocks over `dynamic { a }`: slot 0 is `a`, slot 1 the snapshot of block 0,
 * slot 2 the snapshot of block 1. Function 0 is the leaf `y`, 1 and 2 the conditions, 3 a
 * helper that a condition can call.
 */
function twoBlocks(cond0: Op[] = [load(0), RET], cond1: Op[] = [load(1), RET]): Bytecode {
    const b = program(
        [{ code: [load(0), load(1), ADD, RET] }, { code: cond0 }, { code: cond1 }, { code: [load(2), RET] }],
        3,
    );
    b.dynamicFields = ['a'];
    b.outputs = [{ name: 'y', type: 'field', func: 0, reads: [0, 1] }];
    b.blocks = [
        { cond: 1, at: 'f:1', when: 0, fields: [{ name: 'a', slot: 0, snap: 1 }] },
        { cond: 2, at: 'f:2', when: 1, fields: [{ name: 'a', slot: 0, snap: 2 }] },
    ];
    return b;
}

describe('verify: tables', () => {
    test('the baselines pass', () => {
        expectOk(twoBlocks());
    });

    test('a call cycle and a self call give call_graph_cycle', () => {
        const self = program([{ code: [{ op: 'Call', target: 0, arity: 0, fpDelta: 0 }, RET] }]);
        expectCode(self, 'call_graph_cycle');
        const pair = program([
            { code: [{ op: 'Call', target: 2, arity: 0, fpDelta: 0 }, RET] },
            { code: [{ op: 'Call', target: 0, arity: 0, fpDelta: 0 }, RET] },
        ]);
        expectCode(pair, 'call_graph_cycle');
        // A diamond is not a cycle.
        const diamond = program([
            { code: [push(1), RET] },
            { code: [{ op: 'Call', target: 0, arity: 0, fpDelta: 0 }, RET] },
            {
                code: [
                    { op: 'Call', target: 0, arity: 0, fpDelta: 0 },
                    { op: 'Call', target: 2, arity: 0, fpDelta: 0 },
                    ADD,
                    RET,
                ],
            },
        ]);
        expectOk(diamond);
    });

    test('a program with no function gives no_functions', () => {
        expectCode(program([]), 'no_functions');
    });

    test('a bad output gives output_out_of_range or output_arity', () => {
        const b = program([{ code: [push(1), RET] }, { code: [local(0), RET], arity: 1 }]);
        b.outputs = [{ name: 'y', type: 'field', func: 0, reads: [] }];
        expectOk(b);
        b.outputs = [{ name: 'y', type: 'field', func: 2, reads: [] }];
        expectCode(b, 'output_out_of_range');
        b.outputs = [{ name: 'y', type: 'field', func: 1, reads: [] }];
        expectCode(b, 'output_arity');
        // A property leaf obeys the same rule.
        b.outputs = [
            {
                name: 'o',
                type: 'object',
                kind: { type: 'call', name: 'k', id: 0, args: [] },
                properties: [{ name: 'x', func: 1, reads: [] }],
            },
        ];
        expectCode(b, 'output_arity');
        b.outputs = [{ name: 'y', type: 'field', func: 0.5, reads: [] }];
        expectCode(b, 'bad_operand');
    });

    test('a bad block table gives block_out_of_range, block_arity or block_slot', () => {
        const out = twoBlocks();
        out.blocks[1].cond = 4;
        expectCode(out, 'block_out_of_range');

        const arity = twoBlocks();
        arity.funcs[2].arity = 1;
        arity.funcs[2].frame = 1;
        expectCode(arity, 'block_arity');

        const past = twoBlocks();
        past.blocks[1].fields[0].snap = 3;
        expectCode(past, 'block_slot');

        const fieldPast = twoBlocks();
        fieldPast.blocks[1].fields[0].slot = 3;
        expectCode(fieldPast, 'block_slot');

        const shared = twoBlocks();
        shared.blocks[1].fields[0].snap = 1;
        expectCode(shared, 'block_slot');

        // A field slot that an earlier block holds as a snapshot.
        const field = twoBlocks();
        field.blocks[1].fields[0].slot = 1;
        expectCode(field, 'block_slot');
    });

    test('a read of its own or a later snapshot gives block_order, also through a call', () => {
        expectCode(twoBlocks([load(1), RET]), 'block_order');
        expectCode(twoBlocks([load(2), RET]), 'block_order');
        // Block 0 calls the helper, which reads the snapshot of block 1.
        expectCode(
            twoBlocks([{ op: 'Call', target: 8, arity: 0, fpDelta: 0 }, RET]),
            'block_order',
        );
        // In the arm that no frame may take, the read still counts.
        expectCode(
            twoBlocks([
                push(0),
                { op: 'JumpIfFalse', target: 4 },
                load(2),
                { op: 'Jump', target: 5 },
                push(1),
                RET,
            ].map((op) => ('target' in op && op.op !== 'Call' ? { ...op, target: op.target + 4 } : op)) as Op[]),
            'block_order',
        );
    });

    test('a chain of 100,000 functions does not overflow the stack', () => {
        const count = 100_000;
        const bodies = Array.from({ length: count }, (_, i) =>
            i === count - 1
                ? { code: [push(1), RET] }
                : { code: [{ op: 'Call', target: 2 * (i + 1), arity: 0, fpDelta: 0 } as Op, RET] },
        );
        const b = program(bodies);
        b.outputs = [{ name: 'y', type: 'field', func: 0, reads: [] }];
        expectOk(b);
        // The same chain, closed into a cycle at its end.
        b.code[2 * (count - 1)] = { op: 'Call', target: 0, arity: 0, fpDelta: 0 };
        b.code[2 * (count - 1) + 1] = RET;
        expectCode(b, 'call_graph_cycle');
    });

    test('each code is distinct', () => {
        expect(new Set(VERIFY_CODES).size).toBe(VERIFY_CODES.length);
        // The codes of the calls' own errors are not codes of the verifier: a host tells a
        // fault of the program from a fault of the input values by the code alone.
        const calls = [
            new InitError('k').code,
            new DrawError('s').code,
            new EvaluateError(0, 1).code,
        ];
        expect(new Set(calls).size).toBe(3);
        for (const code of calls) expect(VERIFY_CODES as readonly string[]).not.toContain(code);
    });
});

/** Compile a root program over in-memory files, and demand success. */
async function compiled(root: string, files: Record<string, string> = {}): Promise<Bytecode> {
    const result = await compileSource(root, 'mem:/root.moveby', {
        resolve: async (path, importer) => {
            const url = new URL(path, importer).href;
            if (!(url in files)) throw new Error(`no file ${url}`);
            return files[url];
        },
    });
    if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
    return result.bytecode;
}

/** A fresh copy, so each case changes one field of an untouched baseline. */
const copy = (b: Bytecode): Bytecode => structuredClone(b);

describe('verify: fields', () => {
    const DELTA = 'dynamic { time, a, b }\nout field y = a + b\nWHEN time > 1 { y = delta a }\n';
    const OBJECTS =
        'dynamic { s }\nusing { u, v }\n' +
        'object p = zeta(u, "x") { x = s }\nobject q = alpha(v) { x = 1 }\n';
    const MOVED = {
        root: 'dynamic { s }\nusing { u }\nmove "./p.moveby" with { k = u + 1 }\nout field y = s\n',
        files: { 'mem:/p.moveby': 'using { k }\nobject o = text(k) { x = 1 }\n' },
    };

    test('the baselines pass', async () => {
        expectOk(await compiled(DELTA));
        expectOk(await compiled(OBJECTS));
        expectOk(await compiled(MOVED.root, MOVED.files));
    });

    test('a read-set that differs from the code gives read_set_mismatch', async () => {
        const base = await compiled(DELTA);
        const y = () => base.outputs[0] as { reads: number[] };
        const reads = [...y().reads];
        expect(reads.length).toBeGreaterThan(1);
        for (const wrong of [reads.slice(1), [...reads, 9], [...reads].reverse(), [...reads, reads[0]]]) {
            const b = copy(base);
            (b.outputs[0] as { reads: number[] }).reads = wrong;
            expectCode(b, 'read_set_mismatch');
        }
    });

    test("the verifier's read-set follows calls and both arms; a constant leaf reads nothing", () => {
        // `a` is `if s0 > 0 then s1 else b()`, and `b` is `s2 * 2`.
        const code: Op[] = [
            load(0), push(0), { op: 'Gt' },
            { op: 'JumpIfFalse', target: 6 },
            load(1), { op: 'Jump', target: 7 },
            { op: 'Call', target: 8, arity: 0, fpDelta: 0 },
            RET,
            load(2), push(2), { op: 'Mul' }, RET,
            push(5), RET,
        ];
        const b: Bytecode = {
            ...program([], 3),
            code,
            funcs: [
                { name: 'a', entry: 0, len: 8, arity: 0, frame: 0 },
                { name: 'b', entry: 8, len: 4, arity: 0, frame: 0 },
                { name: 'k', entry: 12, len: 2, arity: 0, frame: 0 },
            ],
            outputs: [
                { name: 'a', type: 'field', func: 0, reads: [0, 1, 2] },
                { name: 'b', type: 'field', func: 1, reads: [2] },
                { name: 'k', type: 'field', func: 2, reads: [] },
            ],
        };
        expectOk(b);
        expect(evaluate(b, [1, 5, 3])).toEqual({ a: 5, b: 6, k: 5 });
        expect(evaluate(b, [-1, 5, 3])).toEqual({ a: 6, b: 6, k: 5 });
        const reads = (out: number, list: number[]): Bytecode => {
            const c = structuredClone(b);
            (c.outputs[out] as { reads: number[] }).reads = list;
            return c;
        };
        expectCode(reads(0, [0, 1]), 'read_set_mismatch'); // the slot of the call
        expectCode(reads(0, [0, 2]), 'read_set_mismatch'); // the slot of the arm not taken
        expectCode(reads(2, [0]), 'read_set_mismatch'); // a constant reads nothing
    });

    test('a block slot in the wrong part, or with another name, gives bad_slot', async () => {
        const base = await compiled(DELTA);
        const field = base.blocks[0].fields[0];
        expect(field).toMatchObject({ name: 'a', slot: 1 });

        const other = copy(base);
        other.blocks[0].fields[0].slot = 2; // `b`, a dynamic slot with another name
        expectCode(other, 'bad_slot');

        const renamed = copy(base);
        renamed.blocks[0].fields[0].name = 'b';
        expectCode(renamed, 'bad_slot');

        const snapIsInput = copy(base);
        snapIsInput.blocks[0].fields[0].snap = 2;
        expectCode(snapIsInput, 'bad_slot');
    });

    test('a using argument whose slot disagrees with its path gives bad_slot', async () => {
        const base = await compiled(OBJECTS);
        const arg = (b: Bytecode) =>
            (b.outputs[0] as { kind: { args: { slot: number; path: string }[] } }).kind.args[0];
        expect(arg(base)).toMatchObject({ kind: 'using', slot: 1, path: 'u' });

        const slot = copy(base);
        arg(slot).slot = 2; // the slot of `v`
        expectCode(slot, 'bad_slot');

        const path = copy(base);
        arg(path).path = 'w';
        expectCode(path, 'bad_slot');
    });

    test('a record width that is not the inputs plus the snapshot slots gives bad_slot', async () => {
        const base = await compiled(DELTA);
        expect(base.recordWidth).toBe(4);
        const wide = copy(base);
        wide.recordWidth = 5;
        expectCode(wide, 'bad_slot');
    });

    test('a kind id that disagrees with the names gives bad_kind_id', async () => {
        const base = await compiled(OBJECTS);
        const kinds = (b: Bytecode) => b.outputs.map((o) => (o as { kind: { id: number } }).kind);
        expect(kinds(base).map((k) => k.id)).toEqual([1, 0]);
        const swapped = copy(base);
        kinds(swapped)[0].id = 0;
        kinds(swapped)[1].id = 1;
        expectCode(swapped, 'bad_kind_id');
    });

    test('a repeated input path, or a prefix of another, gives bad_input_path', async () => {
        const base = await compiled('dynamic { a, b }\nusing { c }\nout field y = a + b + c\n');
        const twice = copy(base);
        twice.dynamicFields = ['a', 'a'];
        expectCode(twice, 'bad_input_path');

        const across = copy(base);
        across.usingInputs = ['a'];
        expectCode(across, 'bad_input_path');

        const prefix = copy(base);
        prefix.dynamicFields = ['a', 'a.x'];
        expectCode(prefix, 'bad_input_path');

        // A name that only starts like another is not a group of it.
        const like = copy(base);
        like.dynamicFields = ['a', 'ab'];
        expectOk(like);
    });

    test('a computed argument out of range, with parameters, or that reads a dynamic slot is refused', async () => {
        const base = await compiled(MOVED.root, MOVED.files);
        const object = base.outputs.find((o) => o.type === 'object')!;
        const arg = (b: Bytecode) =>
            (b.outputs.find((o) => o.type === 'object') as typeof object & { type: 'object' }).kind
                .args[0] as { kind: 'computed'; func: number; path: string };
        expect(arg(base).kind).toBe('computed');

        const range = copy(base);
        arg(range).func = base.funcs.length;
        expectCode(range, 'output_out_of_range');

        // The computed function takes a parameter. Nothing calls it, so only its arity changes.
        const arity = copy(base);
        arity.funcs[arg(arity).func].arity = 1;
        arity.funcs[arg(arity).func].frame = Math.max(1, arity.funcs[arg(arity).func].frame);
        expectCode(arity, 'output_arity');

        // The computed function reads the dynamic slot of `s` in place of `u`.
        const dynamic = copy(base);
        const f = dynamic.funcs[arg(dynamic).func];
        const at = dynamic.code.findIndex(
            (op, pc) => pc >= f.entry && pc < f.entry + f.len && op.op === 'LoadInput',
        );
        expect(dynamic.code[at]).toEqual({ op: 'LoadInput', index: 1 });
        dynamic.code[at] = { op: 'LoadInput', index: 0 };
        expectCode(dynamic, 'bad_slot');
    });

    test('it accepts every program of the examples and the behaviour suite that compiles', async () => {
        const { compiled } = await corpus();
        const computed = compiled.filter(({ bytecode }) =>
            bytecode.outputs.some(
                (o) => o.type === 'object' && o.kind.args.some((a) => a.kind === 'computed'),
            ),
        );
        const blocks = compiled.filter(({ bytecode }) => bytecode.blocks.length > 0);
        // Measured 2026-12-01: the corpus holds both shapes, so the field rules meet them.
        expect(computed.length).toBeGreaterThan(0);
        expect(blocks.length).toBeGreaterThan(0);
        const refused = compiled.flatMap(({ name, bytecode }) => {
            const result = verify(bytecode);
            return result.ok ? [] : [`${name}: ${result.code}: ${result.message}`];
        });
        expect(refused).toEqual([]);
    }, 120_000);
});

describe('verify: guards', () => {
    /** The six hand-built cases of the RFC's Context, each from a passing baseline. */
    const handBuilt = (): { name: string; b: Bytecode; code: VerifyCode }[] => {
        const leaf = (code: Op[], recordWidth = 1, frame = 0): Bytecode => {
            const b = program([{ code, frame }], recordWidth);
            const reads = code.flatMap((op) => (op.op === 'LoadInput' ? [op.index] : []));
            b.outputs = [{ name: 'y', type: 'field', func: 0, reads }];
            return b;
        };
        const jumpBack = leaf(branch());
        jumpBack.code[3] = { op: 'Jump', target: 0 };
        const readsPast = leaf([load(0), RET]);
        (readsPast.outputs[0] as { reads: number[] }).reads = [0, 5];
        const funcPast = leaf([load(0), RET]);
        (funcPast.outputs[0] as { func: number }).func = 1;
        return [
            { name: 'a LoadInput past the record', b: leaf([load(1), RET]), code: 'bad_state_index' },
            { name: 'a LoadLocal past the frame window', b: leaf([local(0), RET]), code: 'bad_local_index' },
            { name: 'a stack underflow', b: leaf([load(0), ADD, RET]), code: 'stack_underflow' },
            { name: 'a reads slot past the record', b: readsPast, code: 'read_set_mismatch' },
            { name: 'an output func past the function table', b: funcPast, code: 'output_out_of_range' },
            { name: 'a Jump back to instruction 0', b: jumpBack, code: 'backward_jump' },
        ];
    };

    test('the baselines pass and run on the three entry points', () => {
        const b = program([{ code: branch() }], 1);
        b.outputs = [{ name: 'y', type: 'field', func: 0, reads: [0] }];
        expect(evaluate(b, [0])).toEqual({ y: 2 });
        expect(init(b, {}).draw({ s0: 1 })).toEqual({ y: 1 });
        const built = toWasm(b);
        expect(built.ok).toBe(true);
        if (built.ok) expect(loadWasm(built.bytes).init({}).draw({ s0: 0 })).toEqual({ y: 2 });
    });

    test('toWasm gives a diagnostic with the code and does not throw', () => {
        for (const { name, b, code } of handBuilt()) {
            let result: ReturnType<typeof toWasm> | undefined;
            expect(() => (result = toWasm(b)), name).not.toThrow();
            expect(result, name).toMatchObject({ ok: false, diagnostic: { kind: 'verify', code } });
        }
    });

    test('init and evaluate throw VerifyError with the code', () => {
        for (const { name, b, code } of handBuilt()) {
            for (const run of [() => init(b, {}), () => evaluate(b, [0, 0])]) {
                let thrown: unknown;
                try {
                    run();
                } catch (error) {
                    thrown = error;
                }
                expect(thrown, name).toBeInstanceOf(VerifyError);
                expect((thrown as VerifyError).code, name).toBe(code);
            }
        }
    });

    test('a forward jump outside the branch shape gives bad_branch_shape', () => {
        // `if s0 then return 1 else 2`: the first arm ends in a `Ret`, not in the `Jump` to the
        // join. Each path is sound, so the verifier passes it and `evaluate` runs it. A
        // module has blocks and no jump, so `toWasm` refuses it.
        const code: Op[] = [load(0), { op: 'JumpIfFalse', target: 4 }, push(1), RET, push(2), RET];
        const b = program([{ code }], 1);
        b.outputs = [{ name: 'y', type: 'field', func: 0, reads: [0] }];
        expectOk(b);
        expect(evaluate(b, [1])).toEqual({ y: 1 });
        expect(evaluate(b, [0])).toEqual({ y: 2 });
        expect(toWasm(b)).toMatchObject({ ok: false, diagnostic: { kind: 'bad_branch_shape' } });
        // A `Jump` with no `JumpIfFalse` before it: a jump to the next instruction.
        const bare = program([{ code: [push(1), { op: 'Jump', target: 2 }, RET] }]);
        bare.outputs = [{ name: 'y', type: 'field', func: 0, reads: [] }];
        expectOk(bare);
        expect(toWasm(bare)).toMatchObject({ ok: false, diagnostic: { kind: 'bad_branch_shape' } });
    });

    test('the order of the refusals: the verifier, then the limits, then the branch shape', () => {
        // A function of 1,001 parameters breaks a module limit. Each case adds one other fault.
        const wide = (code: Op[]): Bytecode => {
            const b = program([{ code: [push(1), RET] }, { code, arity: 1001 }], 1);
            b.outputs = [{ name: 'y', type: 'field', func: 0, reads: [] }];
            return b;
        };
        const kind = (b: Bytecode): string => {
            const r = toWasm(b);
            return r.ok ? 'ok' : r.diagnostic.kind === 'verify' ? r.diagnostic.code : r.diagnostic.kind;
        };
        expect(kind(wide([local(0), RET]))).toBe('too_many_params');
        // A verifier fault as well: the verifier answers.
        expect(kind(wide([local(0), { op: 'Jump', target: 2 }, RET]))).toBe('backward_jump');
        // A jump outside the branch shape as well: the limit answers, before any translation.
        // The second function starts at 2, so its second arm is at 2 + 4 = 6. The first arm ends in
        // `Ret`, not in the `Jump` to the join: each path is sound, the shape is not.
        const shape: Op[] = [local(0), { op: 'JumpIfFalse', target: 6 }, push(1), RET, push(0), RET];
        expect(kind(wide(shape))).toBe('too_many_params');
        const narrow = wide(shape);
        narrow.funcs[1].arity = 1;
        narrow.funcs[1].frame = 1;
        expect(kind(narrow)).toBe('bad_branch_shape');
    });

    test('each hand-built case is refused before it runs', () => {
        for (const { name, b } of handBuilt()) {
            expect(() => init(b, {}), name).toThrow(VerifyError);
            expect(() => evaluate(b, [0, 0]), name).toThrow(VerifyError);
            expect(toWasm(b).ok, name).toBe(false);
        }
    });

    test('an example with one changed instruction or field is refused, or it runs to the end', async () => {
        const STABLE = new Set<string>([...VERIFY_CODES, 'using_missing', 'dynamic_missing', 'input_too_short']);
        const files = (await readdir(new URL('../examples/', import.meta.url))).filter((f) => f.endsWith('.moveby'));
        let rand = 20261201;
        const next = (n: number): number => {
            rand = (rand * 1664525 + 1013904223) >>> 0;
            return Math.floor((rand / 4294967296) * n);
        };
        const faults: string[] = [];
        const tally = { refused: 0, ran: 0 };

        for (const file of files.sort()) {
            const text = await readFile(new URL(`../examples/${file}`, import.meta.url), 'utf8');
            const result = await compileSource(text, new URL(`../examples/${file}`, import.meta.url).href);
            if (!result.ok) throw new Error(`${file} does not compile`);
            const base = result.bytecode;
            const statics = nested(base.usingInputs, base.usingInputs.map((_, i) => i + 0.5));
            const values = nested(base.dynamicFields, base.dynamicFields.map((_, i) => i - 1.5));
            const sites = sitesOf(base);
            for (let m = 0; m < 150; m++) {
                const b = structuredClone(base);
                const site = sites[next(sites.length)];
                const was = site.get(b);
                site.set(b, changed(was, next, base));
                const label = `${file}: ${site.name} ${JSON.stringify(was)} → ${JSON.stringify(site.get(b))}`;
                const refused = !verify(b).ok;
                refused ? tally.refused++ : tally.ran++;
                const attempt = (path: string, run: () => void): void => {
                    try {
                        run();
                    } catch (error) {
                        const code = (error as { code?: unknown }).code;
                        if (typeof code !== 'string' || !STABLE.has(code)) {
                            faults.push(`${label}: ${path}: ${String(error)}`);
                        }
                    }
                };
                attempt('init', () => {
                    const instance = init(b, statics);
                    instance.draw(values);
                    instance.draw(values);
                });
                attempt('evaluate', () => {
                    evaluate(b, Array.from({ length: b.recordWidth }, (_, i) => i - 1.5));
                });
                attempt('module', () => {
                    const built = toWasm(b);
                    if (!built.ok) return;
                    const instance = loadWasm(built.bytes).init(statics);
                    instance.draw(values);
                    instance.draw(values);
                });
            }
        }
        // Measured 2026-12-01: both outcomes occur, so the sweep tests both branches.
        expect(tally.refused).toBeGreaterThan(0);
        expect(tally.ran).toBeGreaterThan(0);
        expect(faults).toEqual([]);
    }, 120_000);
});

/** A nested values object from leaf paths and one number per path. */
function nested(paths: readonly string[], numbers: readonly number[]): any {
    const out: any = {};
    paths.forEach((path, i) => {
        const segments = path.split('.');
        let level = out;
        for (const s of segments.slice(0, -1)) level = level[s] ??= {};
        level[segments.at(-1)!] = numbers[i];
    });
    return out;
}

/** One value of the bytecode that a mutant can change. */
interface Site {
    name: string;
    get(b: Bytecode): unknown;
    set(b: Bytecode, value: unknown): void;
}

/** Every number, op name and input path of a program, as a site. */
function sitesOf(base: Bytecode): Site[] {
    const sites: Site[] = [];
    const at = (name: string, path: (string | number)[]): void => {
        sites.push({
            name,
            get: (b) => path.reduce<any>((o, k) => o[k], b),
            set: (b, v) => {
                const parent = path.slice(0, -1).reduce<any>((o, k) => o[k], b);
                parent[path.at(-1)!] = v;
            },
        });
    };
    base.code.forEach((op, pc) => {
        at(`code[${pc}].op`, ['code', pc, 'op']);
        for (const key of Object.keys(op)) if (key !== 'op') at(`code[${pc}].${key}`, ['code', pc, key]);
    });
    base.funcs.forEach((_, fi) => {
        for (const key of ['entry', 'len', 'arity', 'frame']) at(`funcs[${fi}].${key}`, ['funcs', fi, key]);
    });
    at('recordWidth', ['recordWidth']);
    base.dynamicFields.forEach((_, i) => at(`dynamicFields[${i}]`, ['dynamicFields', i]));
    base.usingInputs.forEach((_, i) => at(`usingInputs[${i}]`, ['usingInputs', i]));
    base.outputs.forEach((out, oi) => {
        if (out.type === 'field') {
            at(`outputs[${oi}].func`, ['outputs', oi, 'func']);
            out.reads.forEach((_, r) => at(`outputs[${oi}].reads[${r}]`, ['outputs', oi, 'reads', r]));
        } else {
            at(`outputs[${oi}].kind.id`, ['outputs', oi, 'kind', 'id']);
            out.kind.args.forEach((a, ai) => {
                if (a.kind === 'using') at(`outputs[${oi}].args[${ai}].slot`, ['outputs', oi, 'kind', 'args', ai, 'slot']);
                if (a.kind === 'computed') at(`outputs[${oi}].args[${ai}].func`, ['outputs', oi, 'kind', 'args', ai, 'func']);
            });
            out.properties.forEach((p, pi) => {
                at(`outputs[${oi}].properties[${pi}].func`, ['outputs', oi, 'properties', pi, 'func']);
                p.reads.forEach((_, r) =>
                    at(`outputs[${oi}].properties[${pi}].reads[${r}]`, ['outputs', oi, 'properties', pi, 'reads', r]),
                );
            });
        }
    });
    base.blocks.forEach((block, bi) => {
        at(`blocks[${bi}].cond`, ['blocks', bi, 'cond']);
        block.fields.forEach((_, fi) => {
            at(`blocks[${bi}].fields[${fi}].slot`, ['blocks', bi, 'fields', fi, 'slot']);
            at(`blocks[${bi}].fields[${fi}].snap`, ['blocks', bi, 'fields', fi, 'snap']);
            at(`blocks[${bi}].fields[${fi}].name`, ['blocks', bi, 'fields', fi, 'name']);
        });
    });
    return sites;
}

const OP_NAMES: Op['op'][] = [
    'Push', 'LoadInput', 'LoadLocal', 'StoreLocal', 'Call', 'Jump', 'JumpIfFalse',
    'Add', 'Sub', 'Mul', 'Div', 'Mod', 'Pow', 'Neg', 'Sin', 'Cos', 'Sqrt', 'Abs', 'Sign', 'Exp',
    'Max', 'Min', 'Step', 'Mix', 'Clamp', 'Select', 'Lt', 'Gt', 'Le', 'Ge', 'Eq', 'Ret',
];

/** Another value of the same type: a near number, another op name, another input path. */
function changed(was: unknown, next: (n: number) => number, base: Bytecode): unknown {
    if (typeof was === 'number') {
        const choices = [was + 1, was - 1, 0, was + 2, was * 2 + 1];
        return choices[next(choices.length)];
    }
    if (typeof was === 'string' && (OP_NAMES as string[]).includes(was)) {
        return OP_NAMES[next(OP_NAMES.length)];
    }
    const paths = [...base.dynamicFields, ...base.usingInputs, 'zz'];
    return paths[next(paths.length)];
}
