import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { inspect } from 'node:util';
import {
    compile,
    compileSource,
    evaluate,
    EvaluateError,
    init,
    InitError,
    DrawError,
    loadWasm,
    parse,
    toWasm,
    type Bytecode,
    type DrawValues,
    type Link,
    type Nullary,
    type Op,
    type UsingValues,
} from '../src/index.js';
import {
    cosf,
    expf,
    powf,
    runMath,
    sinf,
    type MathFunction,
    type MathOpName,
    type MathType,
} from '../src/math.js';
import { FOLD_OPS, foldSpec } from '../src/fold.js';

/** Compile and fail the test on any diagnostic. */
async function build(source: string): Promise<Bytecode> {
    const result = await compileSource(source);
    if (!result.ok) {
        throw new Error('expected a clean compile, got:\n  ' + result.errors.map((e) => e.message).join('\n  '));
    }
    return result.bytecode;
}

/** Compile and return the diagnostics, failing if it unexpectedly succeeded. */
async function errorsOf(source: string): Promise<string[]> {
    const result = await compileSource(source);
    if (result.ok) throw new Error('expected a rejection, but the program compiled');
    return result.errors.map((e) => e.message);
}

/**
 * Evaluate and return the result record. The return type is loose on purpose: tests read
 * `.value`, `.ramp` and later `object.property` paths directly, and the compiler's `DrawResult`
 * union would demand a narrowing check on every read.
 */
const run = (b: Bytecode, state: number[] = []): any => evaluate(b, state);

/** The nested values object a `draw` call takes, from one flat sweep row. */
const asValues = (names: readonly string[], state: readonly number[]): any => {
    const out: any = {};
    names.forEach((name, i) => {
        const segments = name.split('.');
        let level = out;
        for (const segment of segments.slice(0, -1)) {
            if (level[segment] === undefined) level[segment] = {};
            level = level[segment];
        }
        level[segments.at(-1)!] = state[i];
    });
    return out;
};

/** Equal under `Object.is` per number, with the same own keys at every level. */
function same(a: unknown, b: unknown): boolean {
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
        return Object.is(a, b);
    }
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    const keys = Object.keys(x);
    return (
        Array.isArray(x) === Array.isArray(y) &&
        keys.length === Object.keys(y).length &&
        keys.every((k) => Object.hasOwn(y, k) && same(x[k], y[k]))
    );
}

/** A seeded generator in [0, 1), so a failure repeats on the same frames. */
function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** One value of a sweep's pool: a special value, or a finite number. */
function pooled(rand: () => number): number {
    const special = [0, -0, NaN, Infinity, -Infinity];
    const pick = Math.floor(rand() * 8);
    return pick < special.length ? special[pick] : Math.fround(rand() * 200 - 100);
}

// ── the shape of the language ───────────────────────────────────────────────────

describe('numbers in, named values out', () => {
    test('a program with no dynamic input is a constant function', async () => {
        const b = await build('out field value = 2 + 3 * 4');
        expect(run(b).value).toBe(14);
        expect(b.recordWidth).toBe(0);
    });

    test('dynamic inputs are read by name and written in declaration order', async () => {
        const b = await build(`
            dynamic { a, b, c }
            out field value = c - a
        `);
        expect(b.dynamicFields).toEqual(['a', 'b', 'c']);
        expect(run(b, [10, 20, 35]).value).toBe(25);
        // Read by index, in the declared order.
        expect(b.code).toEqual([
            { op: 'LoadInput', index: 2 },
            { op: 'LoadInput', index: 0 },
            { op: 'Sub' },
            { op: 'Ret' },
        ]);
    });

    test('a record that is too short is refused', async () => {
        const b = await build('dynamic { x, y }\nout field value = x + y');
        expect(() => run(b, [1])).toThrow(/needs 2/);
    });

    test('the record length is checked before the first instruction, not at a read', async () => {
        // value never reads y, and the call is still refused: the length is a property of the call.
        const b = await build('dynamic { x, y }\nout field value = 7');
        expect(() => run(b, [1])).toThrow(/needs 2/);
    });

    test('every result is rounded to f32', async () => {
        // In f64, 0.1 + 0.2 is 0.30000000000000004. In f32 it is 0.30000001192092896.
        const f32 = Math.fround;
        const got = run(await build('out field value = 0.1 + 0.2')).value;
        expect(got).toBe(f32(f32(0.1) + f32(0.2)));
        expect(got).not.toBe(0.1 + 0.2);
    });
});

// ── outputs ─────────────────────────────────────────────────────────────────────

describe('outputs: fields', () => {
    test('a field output returns its value under its name', async () => {
        const b = await build('out field camera_y = 2');
        expect(run(b)).toEqual({ camera_y: 2 });
    });

    test('two fields return in declaration order', async () => {
        const b = await build('out field a = 1\nout field b = 2');
        expect(run(b).a).toBe(1);
        expect(run(b).b).toBe(2);
        // The result record carries them in the order the program declared them.
        expect(Object.keys(run(b))).toEqual(['a', 'b']);
        expect(b.outputs.map((o) => o.name)).toEqual(['a', 'b']);
    });

    test('each output compiles to its own leaf function', async () => {
        // One leaf per output, laid out first, in output order; the `let` functions follow.
        const source = 'out field a = 1\nlet f x = x\nout field b = 2';
        const b = await build(source);
        expect(b.outputs).toEqual([
            { name: 'a', type: 'field', func: 0, reads: [] },
            { name: 'b', type: 'field', func: 1, reads: [] },
        ]);
        // Nothing calls `f`, so stage 5b takes it out of the layout. Without the fold it follows.
        expect(b.funcs.map((f) => f.name)).toEqual(['a', 'b']);
        expect((await unfolded(source)).funcs.map((f) => f.name)).toEqual(['a', 'b', 'f']);
        // A leaf takes no parameter: it produces its value from the input record alone.
        expect(b.funcs[0].arity).toBe(0);
        expect(b.funcs[1].arity).toBe(0);
    });

    test('a program with no output is rejected', async () => {
        const errors = await errorsOf('dynamic { s }\nlet f x = x');
        expect(errors.join(' ')).toMatch(/declares no output/);
        expect(errors.join(' ')).toMatch(/out field/);
    });

    test('out and field are reserved words', async () => {
        // Both spellings are grammar keywords, so no declaration, field or read can use them.
        const asLet = await errorsOf('let out = 1\nout field value = out');
        expect(asLet.length).toBeGreaterThan(0);
        const asStateField = await errorsOf('dynamic { field }\nout field value = 1');
        expect(asStateField.length).toBeGreaterThan(0);
        const asOutputName = await errorsOf('out field field = 1');
        expect(asOutputName.length).toBeGreaterThan(0);
    });

    test('an output and a let with one name are rejected', async () => {
        // One top-level namespace: state fields, outputs and `let` functions share it.
        const errors = await errorsOf('let value = 1\nout field value = 2');
        expect(errors.join(' ')).toMatch(/`value` is declared more than once/);
        const vsState = await errorsOf('dynamic { x }\nout field x = 1');
        expect(vsState.join(' ')).toMatch(/`x` is declared more than once/);
    });
});

// ── objects ─────────────────────────────────────────────────────────────────────

describe('objects', () => {
    test('an object returns a record of its properties', async () => {
        const b = await build(`
            using { asset { tree } }
            object tree_1 = image(asset.tree) { x = 1, y = 2, scale = 3 }
            out field base = 0
        `);
        // Every object carries $kind, the number of its call name, and $args holds the
        // using leaf's bound value, in every frame.
        expect(run(b, [17])).toEqual({
            base: 0,
            tree_1: { $kind: 0, $args: [17], x: 1, y: 2, scale: 3 },
        });
        // One leaf per property, named `object.property`, laid out in declaration order.
        expect(b.outputs).toEqual([
            {
                name: 'tree_1',
                type: 'object',
                kind: {
                    type: 'call',
                    name: 'image',
                    id: 0,
                    args: [{ kind: 'using', slot: 0, path: 'asset.tree' }],
                },
                properties: [
                    { name: 'x', func: 0, reads: [] },
                    { name: 'y', func: 1, reads: [] },
                    { name: 'scale', func: 2, reads: [] },
                ],
            },
            {
                name: 'base',
                type: 'field',
                func: 3,
                reads: [],
            },
        ]);
        expect(b.funcs.map((f) => f.name)).toEqual([
            'tree_1.x',
            'tree_1.y',
            'tree_1.scale',
            'base',
        ]);
        // A leaf takes no parameter.
        expect(b.funcs[0].arity).toBe(0);
    });

    test('an object expression reads the input record like any expression', async () => {
        const b = await build(`
            dynamic { position }
            using { road_width }
            object tree_1 = text("t") { x = road_width / 2, y = position + 1 }
        `);
        expect(run(b, [10, 8]).tree_1).toEqual({ $kind: 0, $args: ['t'], x: 4, y: 11 });
    });

    test('a call kind takes literal arguments and is not checked', async () => {
        // `text` is declared nowhere: the language knows no call name. The arguments stay
        // literals, a NUMBER or a STRING.
        const b = await build('object hello = text("HELLO") { x = 0, y = 6 }');
        expect(run(b, []).hello).toEqual({ $kind: 0, $args: ['HELLO'], x: 0, y: 6 });
        const numeric = await build('object marker = cell(17) { x = 1 }');
        expect(run(numeric, []).marker).toEqual({ $kind: 0, $args: [17], x: 1 });
    });

    test('a duplicate property is rejected', async () => {
        const errors = await errorsOf('object t = text("t") { x = 1, x = 2 }');
        expect(errors).toContain('duplicate property `x` in `t`');
    });

    test('object is a reserved word', async () => {
        const asLet = await errorsOf('let object = 1\nout field value = 1');
        expect(asLet.length).toBeGreaterThan(0);
        const asProperty = await errorsOf('object t = text("t") { object = 1 }');
        expect(asProperty.length).toBeGreaterThan(0);
    });

    test('an object and a let with one name are rejected', async () => {
        const errors = await errorsOf('let t = 1\nobject t = text("t") { x = 2 }');
        expect(errors.join(' ')).toMatch(/`t` is declared more than once/);
    });

    test('a let named tree_1_z does not collide with the leaf of tree_1.z', async () => {
        // The ID terminal cannot spell a dot, so no user name can ever collide with a leaf.
        const source = `
            let tree_1_z = 5
            object tree_1 = text("t") { z = tree_1_z() }
        `;
        const b = await build(source);
        // The call folds and the `let` has no caller left, so the two names share the layout
        // only without the fold.
        expect((await unfolded(source)).funcs.map((f) => f.name)).toEqual(['tree_1.z', 'tree_1_z']);
        expect(b.funcs.map((f) => f.name)).toEqual(['tree_1.z']);
        expect(run(b, []).tree_1).toEqual({ $kind: 0, $args: ['t'], z: 5 });
    });
});

// ── reads ───────────────────────────────────────────────────────────────────────

describe('reads', () => {
    test('one object reads another object\'s property', async () => {
        const source = `
            object tree_1 = text("t") { z = 20 }
            object hello = text("HELLO") { z = tree_1.z + 30 }
        `;
        const b = await build(source);
        expect(run(b, []).tree_1).toEqual({ $kind: 0, $args: ['t'], z: 20 });
        expect(run(b, []).hello).toEqual({ $kind: 0, $args: ['HELLO'], z: 50 });
        // The read is a plain call to the other leaf. `tree_1.z` is a constant, so stage 5b
        // runs it at compile time and the reader holds one Push instead of the call.
        const plain = await unfolded(source);
        const call = plain.code.find((o) => o.op === 'Call');
        expect(call).toEqual({
            op: 'Call',
            target: plain.funcs.find((f) => f.name === 'tree_1.z')!.entry,
            arity: 0,
            fpDelta: 0,
        });
        expect(b.code.some((o) => o.op === 'Call')).toBe(false);
    });

    test('a field is read by its name', async () => {
        const source = 'out field base = 2\nout field doubled = base * 2';
        const b = await build(source);
        expect(run(b)).toEqual({ base: 2, doubled: 4 });
        // The bare read costs a call to the leaf, and the leaf re-runs per read. A constant leaf
        // is folded into its reader, so the call is on the unfolded build.
        const plain = await unfolded(source);
        const call = plain.code.find((o) => o.op === 'Call');
        expect(call && 'target' in call && call.target).toBe(
            plain.funcs.find((f) => f.name === 'base')!.entry,
        );
    });

    test('a zero-parameter let is read by its name', async () => {
        const b = await build(`
            let spot_z = 20
            object hello = text("HELLO") { z = spot_z + 30 }
        `);
        expect(run(b, []).hello).toEqual({ $kind: 0, $args: ['HELLO'], z: 50 });
    });

    test('a zero-parameter let can still be called', async () => {
        const b = await build(`
            let spot_z = 20
            object hello = text("HELLO") { z = spot_z() + 30 }
        `);
        expect(run(b, []).hello).toEqual({ $kind: 0, $args: ['HELLO'], z: 50 });
    });

    test('a read of an unknown property names the object and the property', async () => {
        const unknownObject = await errorsOf(
            'object t = text("t") { z = tree_9.q + 1 }',
        );
        expect(unknownObject.join(' ')).toMatch(/`tree_9` is not a declared object/);
        expect(unknownObject.join(' ')).toMatch(/`q`/);
        const unknownProperty = await errorsOf(
            'object t = text("t") { z = t.q + 1 }',
        );
        expect(unknownProperty.join(' ')).toMatch(/`t` has no property `q`/);
    });

    test('a cycle between two properties is rejected and named', async () => {
        const errors = await errorsOf(`
            object a = text("A") { x = b.y + 1 }
            object b = text("B") { y = a.x + 1 }
        `);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatch(/`a\.x` is recursive \(a\.x → b\.y → a\.x\)/);
        expect(errors[0]).toMatch(/frame bound provable/);
    });

    test('a property that reads its own bare name is a cycle', async () => {
        // `x = x + 1` does not read a top-level `x`: inside the block, `x` is the sibling.
        const errors = await errorsOf('object t = text("t") { x = x + 1 }');
        expect(errors.join(' ')).toMatch(/`t\.x` is recursive \(t\.x → t\.x\)/);
    });

    test('a bare sibling name reads the sibling property', async () => {
        const b = await build(`
            dynamic { x }
            object t = text("t") { x = 3, y = x + 1 }
        `);
        // `x` inside the block is the sibling, not the state field.
        expect(run(b, [99]).t).toEqual({ $kind: 0, $args: ['t'], x: 3, y: 4 });
    });

    test('a sibling shadows a top-level let of the same name', async () => {
        const b = await build(`
            let height = 10
            object t = text("t") { height = 1, y = height, z = height() }
        `);
        // The bare read takes the sibling; the call still names the function.
        expect(run(b, []).t).toEqual({ $kind: 0, $args: ['t'], height: 1, y: 1, z: 10 });
    });

    test('a local let binding shadows a sibling', async () => {
        // The name is read only inside the `let … in` body, so no binding can leak past it.
        const b = await build(`
            object t = text("t") { x = 2, y = let x = 5 in x }
        `);
        expect(run(b, []).t).toEqual({ $kind: 0, $args: ['t'], x: 2, y: 5 });
    });
});

// ── static inputs ───────────────────────────────────────────────────────────────

describe('using inputs', () => {
    test('a using input is read like a dynamic input', async () => {
        const b = await build(`
            dynamic { position }
            using { road_width }
            out field value = position + road_width
        `);
        expect(b.dynamicFields).toEqual(['position']);
        expect(b.usingInputs).toEqual(['road_width']);
        // The width of the whole input record: state fields first, then static inputs.
        expect(b.recordWidth).toBe(2);
        expect(run(b, [3, 4]).value).toBe(7);
        // And through init, with the static bound once and the state supplied per call.
        const instance = init(b, { road_width: 4 });
        expect(instance.draw({ position: 3 })).toEqual({ value: 7 });
        expect(instance.draw({ position: 10 })).toEqual({ value: 14 });
    });

    test('a using input takes the slot after the last dynamic input', async () => {
        const b = await build(`
            dynamic { a, b }
            using { c, d }
            out field value = a + b + c + d
        `);
        expect(b.code).toEqual([
            { op: 'LoadInput', index: 0 },
            { op: 'LoadInput', index: 1 },
            { op: 'Add' },
            { op: 'LoadInput', index: 2 },
            { op: 'Add' },
            { op: 'LoadInput', index: 3 },
            { op: 'Add' },
            { op: 'Ret' },
        ]);
        expect(b.recordWidth).toBe(4);
    });

    test('init stops on a missing using input and names it', async () => {
        const b = await build(`
            using { tree, road_width }
            out field value = road_width
        `);
        expect(() => init(b, { tree: 1 })).toThrow(InitError);
        expect(() => init(b, { tree: 1 })).toThrow(/`road_width`/);
        try {
            init(b, { tree: 1 });
        } catch (e) {
            const initError = e as InitError;
            expect(initError.code).toBe('using_missing');
            expect(initError.path).toBe('road_width');
        }
    });

    test('init: a missing using value gives an InitError with path', async () => {
        // D22, fixed before the first publish (decision 95): the declared path lands in
        // `path`, beside `DrawError`'s shape, and `name` keeps the error class's name.
        const b = await build('using { atlas { tree } }\nout field value = atlas.tree');
        try {
            init(b, {});
            expect.unreachable('init must throw');
        } catch (e) {
            expect(e).toBeInstanceOf(InitError);
            const initError = e as InitError;
            expect(initError.code).toBe('using_missing');
            expect(initError.path).toBe('atlas.tree');
            expect(initError.name).toBe('Error');
            expect(initError.message).toBe('no value for the declared using input `atlas.tree`');
        }
    });

    test('init ignores a value the program does not declare', async () => {
        const b = await build(`
            using { road_width }
            out field value = road_width * 2
        `);
        const instance = init(b, { road_width: 5, nope: 99 });
        expect(instance.draw({}).value).toBe(10);
    });

    test('a using value is rounded to f32 at init', async () => {
        const f32 = Math.fround;
        const b = await build('using { r }\nout field value = r');
        const instance = init(b, { r: 0.1 });
        expect(instance.draw({}).value).toBe(f32(0.1));
    });

    test('a using input and a dynamic input with one name are rejected', async () => {
        const errors = await errorsOf('dynamic { x }\nusing { x }\nout field value = 1');
        expect(errors.join(' ')).toMatch(/`x` is declared more than once/);
    });
});

// ── the rename of the input kinds (inputs-rename.md) ────────────────────────────

describe('rename: keywords', () => {
    test('dynamic and using declare the two input kinds', async () => {
        const b = await build(`
            dynamic { position }
            using { road_width }
            out field value = position + road_width
        `);
        expect(run(b, [3, 4]).value).toBe(7);
        const instance = init(b, { road_width: 4 });
        expect(instance.draw({ position: 3 })).toEqual({ value: 7 });
    });

    test('state { x } is a parse diagnostic', async () => {
        const errors = await errorsOf('state { x }\nout field y = x');
        expect(errors.join(' ')).toMatch(/Expecting token of type 'EOF'/);
        // The good twin: the new spelling declares the same record.
        const b = await build('dynamic { x }\nout field y = x');
        expect(run(b, [2]).y).toBe(2);
    });

    test('static input { x } is a parse diagnostic', async () => {
        const errors = await errorsOf('static input { x }\nout field y = x');
        expect(errors.join(' ')).toMatch(/Expecting token of type 'EOF'/);
        const b = await build('using { x }\nout field y = x');
        expect(init(b, { x: 4 }).draw({}).y).toBe(4);
    });

    test('state, static and input are ordinary names', async () => {
        const b = await build(`
            dynamic { state }
            using { input }
            let static a = a * 2
            out field y = static(state) + input
        `);
        expect(run(b, [3, 4])).toEqual({ y: 10 });
    });

    test('every example gives the same module bytes as at the kinds-as-calls boundary', async () => {
        // The digests were recorded at 6fc695d for the rename, and re-recorded at the
        // nested-inputs phase-2 boundary: the kind entry became a call with a number, and
        // the host table's format version moved to 2 (the plan's breaking change). From
        // here the bytes are a regression pin, not the rename's identity claim.
        // Re-recorded for math-stackify: the module's math functions are now encoded in
        // stack form (`stackify`), so the five modules that hold math changed.
        const digests = JSON.parse(
            await readFile(new URL('./fixtures/example-module-digests.json', import.meta.url), 'utf8'),
        ) as Record<string, string>;
        for (const file of await exampleFiles()) {
            const source = await readFile(new URL(`../examples/${file}`, import.meta.url), 'utf8');
            const result = await compileSource(source);
            if (!result.ok) throw new Error(`${file}: ${result.errors.map((e) => e.message).join('; ')}`);
            const bytes = toWasm(result.bytecode);
            if (!bytes.ok) throw new Error(`${file}: ${bytes.diagnostic.message}`);
            const digest = createHash('sha256').update(bytes.bytes).digest('hex');
            expect(digest, `${file}: the module bytes changed`).toBe(digests[file]);
        }
    });
});

// ── the API names of the rename (inputs-rename.md, phase 2) ─────────────────────

describe('rename: api', () => {
    test('a missing using input throws the new stable code', async () => {
        const b = await build('using { tree }\nout field value = tree');
        try {
            init(b, {});
            expect.unreachable('init must throw');
        } catch (e) {
            const initError = e as InitError;
            expect(initError.code).toBe('using_missing');
            expect(initError.path).toBe('tree');
        }
    });

    test('a short record gives the new message', async () => {
        const b = await build('dynamic { x, y }\nout field value = x + y');
        expect(() => run(b, [1])).toThrow(
            'input record has 1 value(s), the program needs 2',
        );
        // And the low-level evaluate, which takes the whole record, says the same.
        expect(() => evaluate(b, [])).toThrow(/input record has 0 value\(s\)/);
    });

    test('evaluate on a short record throws input_too_short', async () => {
        // The record of `evaluate` is the dynamic inputs, the using inputs, then the snapshot
        // slots: here 1 + 1 + 1. The full width gives a frame; each shorter one is refused.
        const b = await build('dynamic { t }\nusing { k }\nout field y = t + k\nWHEN t > 1 { y = delta t }');
        expect(b.recordWidth).toBe(3);
        expect(evaluate(b, [0, 2, 0])).toEqual({ y: 2 });
        for (const length of [0, 1, 2]) {
            let thrown: unknown;
            try {
                evaluate(b, new Array<number>(length).fill(0));
            } catch (error) {
                thrown = error;
            }
            expect(thrown).toBeInstanceOf(EvaluateError);
            expect((thrown as EvaluateError).code).toBe('input_too_short');
            expect((thrown as EvaluateError).message).toBe(
                `input record has ${length} value(s), the program needs 3`,
            );
        }
    });

    test('the package exports EvaluateError (input_too_short)', async () => {
        const pkg = await import('../src/index.js');
        expect(pkg.EvaluateError).toBe(EvaluateError);
        expect(new pkg.EvaluateError(0, 1).code).toBe('input_too_short');
    });

    test('the manifest and the bytecode carry the new names', async () => {
        const result = await compileSource(`
            dynamic { position, time }
            using { tree }
            out field value = position + tree
        `);
        if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
        const { bytecode, manifest } = result;
        expect(manifest.dynamic).toEqual(['position', 'time']);
        expect(manifest.using).toEqual(['tree']);
        expect(bytecode.dynamicFields).toEqual(['position', 'time']);
        expect(bytecode.usingInputs).toEqual(['tree']);
        // The width of the whole record: the two dynamic inputs, the using input, no blocks.
        expect(bytecode.recordWidth).toBe(3);
        // A read of `position` is a `LoadInput` of slot 0.
        expect(bytecode.code[0]).toEqual({ op: 'LoadInput', index: 0 });
    });

    test('every example gives the same module bytes as at the kinds-as-calls boundary', async () => {
        // The digests were re-recorded at the nested-inputs phase-2 boundary (the host
        // table's format moved to 2). They pin the bytes from here on. Re-recorded for
        // math-stackify: the module's math is encoded in stack form.
        const digests = JSON.parse(
            await readFile(new URL('./fixtures/example-module-digests.json', import.meta.url), 'utf8'),
        ) as Record<string, string>;
        for (const file of await exampleFiles()) {
            const source = await readFile(new URL(`../examples/${file}`, import.meta.url), 'utf8');
            const result = await compileSource(source);
            if (!result.ok) throw new Error(`${file}: ${result.errors.map((e) => e.message).join('; ')}`);
            const bytes = toWasm(result.bytecode);
            if (!bytes.ok) throw new Error(`${file}: ${bytes.diagnostic.message}`);
            const digest = createHash('sha256').update(bytes.bytes).digest('hex');
            expect(digest, `${file}: the module bytes changed`).toBe(digests[file]);
        }
    });
});

// ── nested inputs: groups of keys ───────────────────────────────────────────────

describe('nested: source', () => {
    async function bound(source: string, statics: Record<string, number> = {}) {
        const b = await build(source);
        return { b, instance: init(b, statics) };
    }

    test('a group gives one slot per leaf, depth first', async () => {
        const b = await build(`
            dynamic { position, camera { x, y } }
            using { anchor, atlas { tree, oak } }
            out field y = camera.y + atlas.oak
        `);
        // The dotted name is the leaf's key in the bytecode, the manifest and the host table.
        expect(b.dynamicFields).toEqual(['position', 'camera.x', 'camera.y']);
        expect(b.usingInputs).toEqual(['anchor', 'atlas.tree', 'atlas.oak']);
        expect(b.recordWidth).toBe(6);
        // The frame is the flat record in wire order, as before: the slots follow the
        // declaration, depth first.
        expect(run(b, [405, 0, 2, 1, 2, 17]).y).toBe(19);
    });

    test('camera.x reads its own slot', async () => {
        // A nested leaf and a top-level leaf can share a name: each path reads its own slot.
        const b = await build(`
            dynamic { x, camera { x } }
            out field y = x * 100 + camera.x
        `);
        expect(b.dynamicFields).toEqual(['x', 'camera.x']);
        expect(b.code).toEqual([
            { op: 'LoadInput', index: 0 },
            { op: 'Push', value: 100 },
            { op: 'Mul' },
            { op: 'LoadInput', index: 1 },
            { op: 'Add' },
            { op: 'Ret' },
        ]);
        expect(run(b, [3, 7]).y).toBe(307);
    });

    test('a path of three levels reads its slot', async () => {
        const b = await build(`
            dynamic { a { b { c, d } } }
            out field y = a.b.c - a.b.d
        `);
        expect(b.dynamicFields).toEqual(['a.b.c', 'a.b.d']);
        expect(run(b, [10, 4]).y).toBe(6);
    });

    test('delta camera.x is legal', async () => {
        const { b, instance } = await bound(`
            dynamic { t, camera { x } }
            out field y = 0
            WHEN t > 0 { y = delta camera.x }
        `);
        expect(b.blocks[0].fields).toEqual([{ name: 'camera.x', slot: 1, snap: 2 }]);
        expect(instance.draw({ t: 1, camera: { x: 5 } })).toEqual({ y: 0 }); // rising edge: the snapshot is camera.x = 5
        expect(instance.draw({ t: 1, camera: { x: 8 } })).toEqual({ y: 3 });
        expect(instance.snapshots()).toEqual([{ index: 0, values: { 'camera.x': 5 } }]);
        // The warning walk follows the path too: a condition that reads the delta'd leaf.
        const warned = await compileSource(`
            dynamic { t, camera { x } }
            out field y = 0
            WHEN camera.x > 1 { y = delta camera.x }
        `);
        if (!warned.ok) throw new Error(warned.errors.map((e) => e.message).join('; '));
        expect(warned.warnings[0]?.message).toMatch(/reads `camera\.x`/);
    });

    test('a bare group is a diagnostic that states the first-order rule', async () => {
        const errors = await errorsOf('dynamic { camera { x, y } }\nout field y = camera');
        expect(errors.join(' ')).toMatch(/`camera` is a group of inputs, so it cannot be used as a value/);
        expect(errors.join(' ')).toMatch(/first-order/);
        // The positive control beside it: the leaf by its path.
        const b = await build('dynamic { camera { x, y } }\nout field y = camera.x');
        expect(run(b, [1, 2])).toEqual({ y: 1 });
    });

    test('a group and an object with one name are a diagnostic', async () => {
        const errors = await errorsOf(`
            dynamic { camera { x } }
            object camera = text("S") { v = 1 }
        `);
        expect(errors.join(' ')).toMatch(/`camera` is declared more than once/);
        expect(errors.join(' ')).toMatch(/one top-level namespace/);
        // Within one declaration, a name is a leaf or a group, never both.
        const twice = await errorsOf('dynamic { a, a { x } }\nout field y = 1');
        expect(twice.join(' ')).toMatch(/duplicate dynamic input `a`/);
        // Across the two declarations, one name is one member too.
        const cross = await errorsOf('dynamic { a { x } }\nusing { a { y } }\nout field y = 1');
        expect(cross.join(' ')).toMatch(/`a` is declared more than once/);
    });

    test('a path that names no leaf is a diagnostic', async () => {
        const noLeaf = await errorsOf('dynamic { camera { x, y } }\nout field y = camera.z');
        expect(noLeaf.join(' ')).toMatch(/`camera\.z` names no leaf of the group `camera`/);
        const pastLeaf = await errorsOf('dynamic { t }\nout field y = t.x');
        expect(pastLeaf.join(' ')).toMatch(/`t` is one input leaf, and a leaf holds no members/);
        const pastProperty = await errorsOf('object o = text("o") { v = 1 }\nout field y = o.v.w');
        expect(pastProperty.join(' ')).toMatch(/names too many levels/);
    });

    test('an empty group fails to parse', async () => {
        const errors = await errorsOf('dynamic { camera { } }\nout field y = 1');
        expect(errors.join(' ')).toMatch(/Expecting/);
        // A group holds at least one member; the good twin beside the refusal.
        const b = await build('dynamic { camera { x } }\nout field y = 1');
        expect(run(b, [1])).toEqual({ y: 1 });
    });

    test('a program without a group gives the same bytecode as before', async () => {
        const b = await build(`
            dynamic { a, b }
            using { u, v }
            out field value = a + b + u + v
        `);
        expect(b.dynamicFields).toEqual(['a', 'b']);
        expect(b.usingInputs).toEqual(['u', 'v']);
        expect(b.recordWidth).toBe(4);
        expect(run(b, [1, 2, 10, 20]).value).toBe(33);
        expect(b.code).toEqual([
            { op: 'LoadInput', index: 0 },
            { op: 'LoadInput', index: 1 },
            { op: 'Add' },
            { op: 'LoadInput', index: 2 },
            { op: 'Add' },
            { op: 'LoadInput', index: 3 },
            { op: 'Add' },
            { op: 'Ret' },
        ]);
    });
});

// ── nested inputs: the host's objects ───────────────────────────────────────────

describe('nested: host', () => {
    async function bound(source: string, statics: UsingValues = {}) {
        const b = await build(source);
        return { b, instance: init(b, statics) };
    }

    test('draw takes a nested object and gives the frame of the array record', async () => {
        const b = await build(`
            dynamic { position, camera { x, y } }
            using { k }
            out field y = 100position + 10camera.x + camera.y + k
        `);
        const instance = init(b, { k: 5 });
        // The same frame `evaluate` gives for the flat record, bit for bit.
        expect(instance.draw({ position: 4, camera: { x: 5, y: 6 } })).toEqual({ y: 461 });
        expect(evaluate(b, [4, 5, 6, 5])).toEqual({ y: 461 });
    });

    test('a missing leaf throws the new code with its path', async () => {
        const { instance } = await bound('dynamic { position, camera { x, y } }\nout field y = 1');
        try {
            instance.draw({ position: 4, camera: { x: 5 } });
            expect.unreachable('draw must throw');
        } catch (e) {
            const drawError = e as DrawError;
            expect(drawError.code).toBe('dynamic_missing');
            expect(drawError.path).toBe('camera.y');
            expect(drawError.message).toMatch(/`camera\.y`/);
        }
    });

    test('a group that holds a number is a missing leaf', async () => {
        const { instance } = await bound('dynamic { camera { x, y } }\nout field y = camera.x');
        expect(() => instance.draw({ camera: 5 })).toThrow(DrawError);
        try {
            instance.draw({ camera: 5 });
            expect.unreachable('draw must throw');
        } catch (e) {
            expect((e as DrawError).path).toBe('camera.x');
        }
    });

    test('a string or an object at a leaf is a missing leaf', async () => {
        const { instance } = await bound('dynamic { camera { x, y } }\nout field y = camera.x');
        // A leaf of the wrong type is off the type, on purpose: the host sent it.
        const wrong = { camera: { x: 'a', y: 2 } } as unknown as DrawValues;
        expect(() => instance.draw(wrong)).toThrow(/`camera\.x`/);
        const grouped = { camera: { x: {}, y: 2 } } as unknown as DrawValues;
        expect(() => instance.draw(grouped)).toThrow(/`camera\.x`/);
    });

    test('NaN and Infinity at a leaf are values', async () => {
        const b = await build('dynamic { camera { x } }\nout field y = camera.x + 1');
        const instance = init(b, {});
        expect(instance.draw({ camera: { x: NaN } }).y).toBeNaN();
        expect(instance.draw({ camera: { x: Infinity } }).y).toBe(Infinity);
    });

    test('init refuses a using leaf that is not a number', async () => {
        const b = await build('using { atlas { tree } }\nout field y = atlas.tree');
        for (const bad of [{ 'atlas.tree': 'x' }, { atlas: { tree: {} } }, {}] as UsingValues[]) {
            try {
                init(b, bad);
                expect.unreachable('init must throw');
            } catch (e) {
                const initError = e as InitError;
                expect(initError.code).toBe('using_missing');
                expect(initError.path).toBe('atlas.tree');
            }
        }
    });

    test('a key that the program does not declare is ignored', async () => {
        const { instance } = await bound('dynamic { s }\nusing { k }\nout field y = s + k', { k: 5 });
        // Extra keys, inherited names: the plan reads its own paths and nothing else.
        expect(instance.draw({ s: 1, extra: 9, constructor: 8 } as DrawValues).y).toBe(6);
    });

    test('init takes a nested object for using inputs', async () => {
        const b = await build('using { atlas { tree } }\nout field y = atlas.tree');
        expect(init(b, { atlas: { tree: 17 } }).draw({}).y).toBe(17);
    });

    test('the wasm path and evaluate give the same frames for one nested object', async () => {
        const b = await build(`
            dynamic { position, camera { x, y } }
            using { atlas { tree } }
            object o = image(atlas.tree) { v = camera.y }
            out field y = camera.x
        `);
        const bytes = toWasm(b);
        if (!bytes.ok) throw new Error(bytes.diagnostic.message);
        const values = { position: 4, camera: { x: 5, y: 6 } };
        const statics = { atlas: { tree: 17 } };
        const instance = init(b, statics);
        const wasm = loadWasm(bytes.bytes).init(statics);
        expect(wasm.draw(values)).toEqual(instance.draw(values));
        expect(wasm.draw(values)).toEqual({ o: { $kind: 0, $args: [17], v: 6 }, y: 5 });
    });

    test('a frame does not read a key that the plan does not hold', async () => {
        const { instance } = await bound('dynamic { s }\nout field y = s');
        const seen: string[] = [];
        const values = {
            s: 1,
            get extra() {
                seen.push('extra');
                return 9;
            },
        };
        instance.draw(values);
        expect(seen).toEqual([]);
        expect(instance.draw(values).y).toBe(1);
    });
});

// ── WHEN ────────────────────────────────────────────────────────────────────────

describe('when', () => {
    test('a WHEN sets a property while its condition holds', async () => {
        const b = await build(`
            dynamic { position }
            object hello = text("HELLO") { alpha = 0 }
            WHEN position > 20 { hello.alpha = 1 }
        `);
        expect(run(b, [10]).hello.alpha).toBe(0);
        expect(run(b, [30]).hello.alpha).toBe(1);
    });

    test('the rest value applies when the condition is false', async () => {
        const b = await build(`
            dynamic { position }
            object hello = text("HELLO") { alpha = 0 }
            WHEN position > 20 { hello.alpha = 1 }
        `);
        expect(run(b, [-5]).hello.alpha).toBe(0);
    });

    test('a NaN condition counts as true', async () => {
        // JumpIfFalse jumps on 0.0 only. NaN is not 0.0, so the override applies.
        const b = await build(`
            dynamic { position }
            object hello = text("HELLO") { alpha = 0 }
            WHEN 0 / position { hello.alpha = 1 }
        `);
        expect(run(b, [0]).hello.alpha).toBe(1);
    });

    test('the later of two WHEN blocks wins where both hold', async () => {
        const b = await build(`
            dynamic { position }
            out field camera_y = 2
            WHEN position > 20 { camera_y = 3 }
            WHEN position > 30 { camera_y = 4 }
        `);
        // Neither holds.
        expect(run(b, [10]).camera_y).toBe(2);
        // Only the first holds, so the second nests inside its else arm.
        expect(run(b, [25]).camera_y).toBe(3);
        // Both hold, and the later block is the outermost.
        expect(run(b, [35]).camera_y).toBe(4);
    });

    test('a WHEN sets a field', async () => {
        const b = await build(`
            dynamic { position }
            out field camera_y = 2
            WHEN position > 50 { camera_y = 3 }
        `);
        expect(run(b, [60]).camera_y).toBe(3);
        expect(run(b, [40]).camera_y).toBe(2);
    });

    test('a WHEN on an unknown target is rejected', async () => {
        const unknownObject = await errorsOf(
            'dynamic { p }\nWHEN p > 1 { tree_9.q = 1 }',
        );
        expect(unknownObject.join(' ')).toMatch(/`tree_9` is not a declared object/);
        const unknownProperty = await errorsOf(
            'dynamic { p }\nobject t = text("T") { x = 1 }\nWHEN p > 1 { t.q = 1 }',
        );
        expect(unknownProperty.join(' ')).toMatch(/`t` has no property `q`/);
        const notAnOutput = await errorsOf('dynamic { p }\nWHEN p > 1 { p = 1 }');
        expect(notAnOutput.join(' ')).toMatch(/names no output this WHEN could set/);
    });

    test('a WHEN value that reads its own target is a cycle', async () => {
        const errors = await errorsOf(`
            out field camera_y = 2
            WHEN 1 { camera_y = camera_y + 1 }
        `);
        expect(errors.join(' ')).toMatch(/`camera_y` is recursive \(camera_y → camera_y\)/);
    });

    test('WHEN is a reserved word', async () => {
        const asLet = await errorsOf('let WHEN = 1\nout field value = 1');
        expect(asLet.length).toBeGreaterThan(0);
        const asName = await errorsOf('out field WHEN = 1');
        expect(asName.length).toBeGreaterThan(0);
    });

    test('a bare name in a WHEN value reads the top-level name, not the target\'s sibling', async () => {
        // The block sits outside every object block: `height` is the top-level `height`.
        const b = await build(`
            let height = 10
            object t = text("t") { height = 1, y = 0 }
            WHEN 1 { t.y = height }
        `);
        expect(run(b, []).t.y).toBe(10);
        // The sibling would be written dotted.
        const dotted = await build(`
            let height = 10
            object t = text("t") { height = 1, y = 0 }
            WHEN 1 { t.y = t.height }
        `);
        expect(run(dotted, []).t.y).toBe(1);
    });

    test('in the same leaf, the rest value still reads the sibling', async () => {
        const b = await build(`
            let height = 10
            object t = text("t") { height = 1, y = height }
            WHEN 0 { t.y = height }
        `);
        // The condition is false, so the rest value applies — and it reads the sibling.
        expect(run(b, []).t.y).toBe(1);
    });

    test('a WHEN value and the rest value with one bare name resolve to different targets, and neither is a cycle', async () => {
        // If the rest value's `height` resolved to the top-level let, or the WHEN value's to
        // the sibling, one leaf would read itself and the acyclic stage would reject the
        // program. It compiles, and each read takes its own target.
        const b = await build(`
            let height = 10
            object t = text("t") { height = 1, y = height }
            WHEN 0 { t.y = height }
        `);
        expect(run(b, []).t.y).toBe(1);
        const flipped = await build(`
            let height = 10
            object t = text("t") { height = 1, y = height }
            WHEN 1 { t.y = height }
        `);
        expect(run(flipped, []).t.y).toBe(10);
    });

    test('a let in a WHEN condition does not reach the rest value', async () => {
        // `u` is a binding of the condition's own scope. If it leaked into the leaf's other
        // expression, the rest value would read it — instead it is an unknown name.
        const errors = await errorsOf(`
            object t = text("t") { y = u }
            WHEN let u = 1 in u { t.y = 2 }
        `);
        expect(errors).toEqual(['unknown name `u`']);
    });
});

// ── the manifest ────────────────────────────────────────────────────────────────

describe('manifest', () => {
    /** Compile and return the manifest, failing on any diagnostic. */
    async function manifestOf(source: string) {
        const result = await compileSource(source, 'file:///scene.moveby');
        if (!result.ok) {
            throw new Error(
                'expected a clean compile, got:\n  ' +
                    result.errors.map((e) => e.message).join('\n  '),
            );
        }
        return result.manifest;
    }

    test('the manifest lists both inputs in declaration order', async () => {
        const m = await manifestOf(`
            dynamic { position, time }
            using { tree, road_width }
            out field value = 1
        `);
        expect(m.dynamic).toEqual(['position', 'time']);
        expect(m.using).toEqual(['tree', 'road_width']);
    });

    test('each output has its type, kind, properties and line', async () => {
        const m = await manifestOf(`
            dynamic { position }
            out field camera_y = 2
            object tree_1 = text("t") { x = 0, y = 0 }
        `);
        expect(m.outputs).toEqual([
            { name: 'camera_y', type: 'field', at: 'scene.moveby:3' },
            {
                name: 'tree_1',
                type: 'object',
                kind: { name: 'text', id: 0, args: ['t'] },
                properties: ['x', 'y'],
                at: 'scene.moveby:4',
            },
        ]);
    });

    test('a call kind\'s arguments appear in the manifest, literals and using paths', async () => {
        const m = await manifestOf(`
            using { atlas { tree } }
            object hello = text("HELLO") { x = 0 }
            object art = image(atlas.tree) { x = 0 }
        `);
        expect(m.kinds).toEqual(['image', 'text']);
        expect(m.outputs).toEqual([
            {
                name: 'hello',
                type: 'object',
                kind: { name: 'text', id: 1, args: ['HELLO'] },
                properties: ['x'],
                at: 'scene.moveby:3',
            },
            {
                name: 'art',
                type: 'object',
                kind: { name: 'image', id: 0, args: [{ using: 'atlas.tree' }] },
                properties: ['x'],
                at: 'scene.moveby:4',
            },
        ]);
        // The quotes are the STRING terminal's, not the argument's.
        const hello = m.outputs[0] as Extract<typeof m.outputs[0], { type: 'object' }>;
        expect(hello.kind.args[0]).toBe('HELLO');
    });

    test('the manifest maps each block\'s index to its file:line, in file order', async () => {
        // `examples/delta.moveby`: the table runs the second file block first, and the
        // manifest follows the file whatever the table order.
        const text = await readFile(new URL('../examples/delta.moveby', import.meta.url), 'utf8');
        const result = await compileSource(text, 'file:///delta.moveby');
        if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('\n  '));
        expect(result.manifest.blocks).toEqual([
            { index: 0, at: 'delta.moveby:17' },
            { index: 1, at: 'delta.moveby:18' },
        ]);
        // A program with no block gives the empty list.
        const none = await manifestOf('out field y = 1');
        expect(none.blocks).toEqual([]);
    });
});

// ── kinds: every kind is a call ─────────────────────────────────────────────────

describe('kinds: calls', () => {
    test('a bare kind is a diagnostic that shows the call form', async () => {
        const errors = await errorsOf('object t = tree { x = 1 }');
        // The name parsed, and the call's own paren is what the diagnostic asks for:
        // every kind is a call.
        expect(errors[0]).toMatch(/Expecting token of type '\('/);
        expect(errors[0]).toMatch(/`\{`/);
    });

    test('the manifest lists the kind names in name order, and the index is the number', async () => {
        const result = await compileSource(`
            using { a }
            object sun = text("SUN") { x = 0 }
            object art = image(a) { x = 0 }
            object pin = marker() { x = 0 }
        `);
        if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
        // `image` < `marker` < `text` in name order; a name's index is its number.
        expect(result.manifest.kinds).toEqual(['image', 'marker', 'text']);
        const kinds = result.manifest.outputs.map((o) => (o.type === 'object' ? o.kind : null));
        expect(kinds.map((k) => k!.name)).toEqual(['text', 'image', 'marker']);
        expect(kinds.map((k) => k!.id)).toEqual([2, 0, 1]);
    });

    test('$kind is the number of the object\'s call name in every frame', async () => {
        const b = await build(`
            object sun = text("SUN") { x = 0 }
            object pin = marker() { x = 0 }
        `);
        // `marker` sorts before `text`, so `pin` is 0 and `sun` is 1 — in every frame.
        expect(run(b, []).pin).toEqual({ $kind: 0, $args: [], x: 0 });
        expect(run(b, []).sun).toEqual({ $kind: 1, $args: ['SUN'], x: 0 });
    });

    test('a using path argument gives the value bound at init in $args', async () => {
        const b = await build(`
            using { atlas { tree } }
            object art = image(atlas.tree) { x = 0 }
        `);
        // The stateless oracle reads the bound value from the record's slot.
        expect(run(b, [17]).art).toEqual({ $kind: 0, $args: [17], x: 0 });
        // And init binds the leaf once; $args holds the bound value in every frame.
        const instance = init(b, { atlas: { tree: 17 } });
        expect(instance.draw({}).art).toEqual({ $kind: 0, $args: [17], x: 0 });
        // A using value is rounded to f32, as the input record is.
        const rounded = await build('using { v }\nobject art = image(v) { x = 0 }');
        const frame = init(rounded, { v: 0.1 }).draw({}) as { art: { $args: number[] } };
        expect(frame.art.$args).toEqual([Math.fround(0.1)]);
    });

    test('an argument that names no using leaf is a diagnostic with file:line', async () => {
        const errors = await errorsOf('object art = image(nope) { x = 0 }');
        expect(errors.join(' ')).toMatch(/`nope` is not a declared using leaf/);
        expect(errors.join(' ')).toMatch(/names a using input by its path/);
    });

    test('a dynamic input as an argument is a diagnostic', async () => {
        const errors = await errorsOf('dynamic { t }\nobject art = image(t) { x = 0 }');
        expect(errors.join(' ')).toMatch(/`t` is a dynamic input/);
        expect(errors.join(' ')).toMatch(/fixed for the life of an instance/);
        // A group name is not a leaf either.
        const group = await errorsOf('using { camera { x } }\nobject art = image(camera) { x = 0 }');
        expect(group.join(' ')).toMatch(/`camera` is not a declared using leaf/);
    });

    test('a kind with no argument parses', async () => {
        const b = await build('object pin = marker() { x = 1 }');
        expect(run(b, []).pin).toEqual({ $kind: 0, $args: [], x: 1 });
    });

    test('the wasm path and evaluate give the same $kind and $args', async () => {
        const b = await build(`
            using { atlas { tree } }
            object art = image(atlas.tree) { v = 1 }
            object s = text("S") { v = 2 }
        `);
        const bytes = toWasm(b);
        if (!bytes.ok) throw new Error(bytes.diagnostic.message);
        const instance = init(b, { atlas: { tree: 17 } });
        const wasm = loadWasm(bytes.bytes).init({ atlas: { tree: 17 } });
        expect(wasm.draw({})).toEqual(instance.draw({}));
        expect(wasm.draw({})).toEqual({
            art: { $kind: 0, $args: [17], v: 1 },
            s: { $kind: 1, $args: ['S'], v: 2 },
        });
    });

    test('a call kind\'s $args holds its literal arguments in every frame', async () => {
        const b = await build(`
            object hello = text("HELLO") { x = 0 }
            object marker = cell(0.1, 17) { x = 0 }
        `);
        expect(run(b, []).hello.$args).toEqual(['HELLO']);
        // A number there is rounded to f32.
        expect(run(b, []).marker.$args).toEqual([Math.fround(0.1), 17]);
        expect(run(b, []).marker.$args).not.toEqual([0.1, 17]);
    });

    test('$kind as a property name is a parse error', async () => {
        const errors = await errorsOf('object t = text("t") { $kind = 1 }');
        expect(errors.length).toBeGreaterThan(0);
    });

    test('$args as a property name is a parse error', async () => {
        const errors = await errorsOf('object t = text("t") { $args = 1 }');
        expect(errors.length).toBeGreaterThan(0);
    });
});

// ── operators ───────────────────────────────────────────────────────────────────

describe('operators', () => {
    test('power is right-associative', async () => {
        // 2^(3^2) = 512, not (2^3)^2 = 64
        expect(run(await build('out field value = 2^3^2')).value).toBe(512);
    });

    test('multiplication binds tighter than addition', async () => {
        expect(run(await build('out field value = 1 + 2 * 3')).value).toBe(7);
    });

    test('comparison yields one or zero', async () => {
        expect(run(await build('out field value = 1 < 2')).value).toBe(1);
        expect(run(await build('out field value = 2 < 2')).value).toBe(0);
        expect(run(await build('out field value = 2 >= 2')).value).toBe(1);
    });

    test('unary minus', async () => {
        expect(run(await build('out field value = -(3 - 5)')).value).toBe(2);
    });

    test('operators on one level associate left', async () => {
        // (10 - 4) - 3 = 3, not 10 - (4 - 3) = 9
        expect(run(await build('out field value = 10 - 4 - 3')).value).toBe(3);
        // (16 / 4) / 2 = 2, not 16 / (4 / 2) = 8
        expect(run(await build('out field value = 16 / 4 / 2')).value).toBe(2);
    });

    test('the parser groups as 2 + (3 * 4), and the fold makes it one Push', async () => {
        // 2 + 3 * 4 reaches the compiler as 2 + (3 * 4): emit pushes 2, then 3 × 4. Stage 5b
        // then computes the whole expression, in that order.
        expect((await unfolded('out field value = 2 + 3 * 4')).code).toEqual([
            { op: 'Push', value: 2 },
            { op: 'Push', value: 3 },
            { op: 'Push', value: 4 },
            { op: 'Mul' },
            { op: 'Add' },
            { op: 'Ret' },
        ]);
        const b = await build('out field value = 2 + 3 * 4');
        expect(b.code).toEqual([{ op: 'Push', value: 14 }, { op: 'Ret' }]);
        expect(run(b).value).toBe(14);
    });

    test('power binds tighter than multiplication', async () => {
        // 2 * (3^2) = 18, not (2 * 3)^2 = 36
        expect(run(await build('out field value = 2 * 3^2')).value).toBe(18);
    });

    test('unary minus binds tighter than power', async () => {
        // (-2)^2 = 4, not -(2^2) = -4
        expect(run(await build('out field value = -2^2')).value).toBe(4);
    });

    test('unary minus is one Neg, not a subtraction from zero', async () => {
        expect((await unfolded('out field value = -(3 - 5)')).code).toEqual([
            { op: 'Push', value: 3 },
            { op: 'Push', value: 5 },
            { op: 'Sub' },
            { op: 'Neg' },
            { op: 'Ret' },
        ]);
        // The fold computes the Neg too: `-0` is a value the result can carry (see `fold:`).
        expect((await build('out field value = -(3 - 5)')).code).toEqual([
            { op: 'Push', value: 2 },
            { op: 'Ret' },
        ]);
    });

    test('the other three comparisons yield one or zero', async () => {
        expect(run(await build('out field value = 2 > 1')).value).toBe(1);
        expect(run(await build('out field value = 2 > 2')).value).toBe(0);
        expect(run(await build('out field value = 2 <= 2')).value).toBe(1);
        expect(run(await build('out field value = 3 <= 2')).value).toBe(0);
        expect(run(await build('out field value = 2 == 2')).value).toBe(1);
        expect(run(await build('out field value = 2 == 3')).value).toBe(0);
    });
});

describe('operators: remainder', () => {
    /** The exact f32 bit pattern, so `-0`, `NaN` and the rounding of a pin cannot hide. */
    const bits = (v: number): string => {
        const buf = new DataView(new ArrayBuffer(4));
        buf.setFloat32(0, Math.fround(v));
        return '0x' + buf.getUint32(0).toString(16).padStart(8, '0');
    };
    const rem = async (a: number, b: number): Promise<number> =>
        run(await build('dynamic { a, b }\nout field value = a % b'), [a, b]).value;

    test('% is the Euclidean remainder for each sign of a and b', async () => {
        // The result is always in [0, |b|): a truncated `%` would give -1 below zero.
        expect(await rem(-1, 3)).toBe(2);
        expect(await rem(1, -3)).toBe(1);
        expect(await rem(-1, -3)).toBe(2);
        expect(await rem(7, 4)).toBe(3);
        expect(await rem(-7, 4)).toBe(1);
        expect(await rem(7, -4)).toBe(3);
        expect(await rem(-7, -4)).toBe(1);
    });

    test('% binds like * and /, from left to right', async () => {
        // Same level as * and /, so the group folds left: (7 % 4) * 2 = 6, not 7 % (4 * 2).
        expect(run(await build('out field value = 7 % 4 * 2')).value).toBe(6);
        // Addition is looser: 1 + (7 % 4) = 4.
        expect(run(await build('out field value = 1 + 7 % 4')).value).toBe(4);
        // Left to right within the level: (17 % 10) % 4 = 3, not 17 % (10 % 4) = 1.
        expect(run(await build('out field value = 17 % 10 % 4')).value).toBe(3);
        // Juxtaposition binds tighter, as for *: (2x) % 3 = 2 at x = 4.
        expect(run(await build('dynamic { x }\nout field value = 2x % 3'), [4]).value).toBe(2);
        // Power binds tighter still: (2^3) % 5 = 3.
        expect(run(await build('out field value = 2^3 % 5')).value).toBe(3);
    });

    test('% gives NaN for a zero divisor, -0 for -0, and |b| for -1e-10 % 1', async () => {
        expect(await rem(5, 0)).toBeNaN();
        expect(await rem(Infinity, 3)).toBeNaN();
        // r = -0 is not < 0, so the fix does not run and the sign survives.
        expect(bits(await rem(-0, 3))).toBe('0x80000000');
        // 5 % Infinity is 5; -5 % Infinity is Infinity: the fix adds |b| to -5.
        expect(await rem(5, Infinity)).toBe(5);
        expect(await rem(-5, Infinity)).toBe(Infinity);
        // The fix rounds up to |b|. Rust documents this for rem_euclid; every oscillator
        // wave gives the same value at u = 1 as at u = 0, so the wrap stays seamless.
        expect(await rem(-1e-10, 1)).toBe(1);
    });

    test('% matches the pinned Rust rem_euclid bits', async () => {
        // The plan's measurement, re-derived 2026-11-30: 198,393 random finite f32 pairs,
        // `f32::rem_euclid` against this arm, 0 mismatches. A sample is pinned here, the
        // bits taken from the Rust run.
        const pinned: [number, number, string][] = [
            [7.25, 2.5, '0x40100000'], // 2.25
            [-7.25, 2.5, '0x3e800000'], // 0.25 — the fix branch ran
            [7.25, -2.5, '0x40100000'],
            [-7.25, -2.5, '0x3e800000'],
            [0.1, 1, '0x3dcccccd'], // 0.1 through f32
            [-0.1, 1, '0x3f666666'], // 0.9
            [-1e-10, 1, '0x3f800000'], // rounds up to 1
            [1e10, 3, '0x3f800000'], // 1 — a huge quotient, still exact
            [-1e10, 3, '0x40000000'], // 2
            [123.456, 0.001, '0x3a8278af'],
            [-3, 1e-20, '0x1e2bba38'],
        ];
        for (const [a, b, want] of pinned) {
            expect(bits(await rem(a, b))).toBe(want);
        }
    });

    test('% emits Mod', async () => {
        // Unsimplified, as written (commitment 7): x % 1 is not folded away either.
        const b = await build('dynamic { a, b }\nout field value = a % 1');
        expect(b.code).toEqual([
            { op: 'LoadInput', index: 0 },
            { op: 'Push', value: 1 },
            { op: 'Mod' },
            { op: 'Ret' },
        ]);
    });
});

describe('constants', () => {
    /** The exact f32 bit pattern of a value. */
    const bits = (v: number): string => {
        const buf = new DataView(new ArrayBuffer(4));
        buf.setFloat32(0, Math.fround(v));
        return '0x' + buf.getUint32(0).toString(16).padStart(8, '0');
    };

    test('pi is 0x40490FDB and tau is 0x40C90FDB', async () => {
        // The f32 values nearest π and 2π (Rust std::f32::consts::PI and TAU).
        expect(bits(run(await build('out field value = pi')).value)).toBe('0x40490fdb');
        expect(bits(run(await build('out field value = tau')).value)).toBe('0x40c90fdb');
    });

    test('2 * pi and tau are the same bits', async () => {
        // A product by 2 is exact, so the two spellings of one turn agree bit for bit.
        const b = await build('out field twice = 2 * pi\nout field turn = tau');
        expect(bits(run(b).twice)).toBe(bits(run(b).turn));
    });

    test('2pi is 2 * pi', async () => {
        // Juxtaposition binds tighter than %, so 2pi is the product, then the read below.
        const juxta = await build('out field value = 2pi');
        const explicit = await build('out field value = 2 * pi');
        expect(juxta.code).toEqual(explicit.code);
        expect(run(juxta).value).toBe(run(explicit).value);
    });

    test('pi and tau emit one Push each, with no call', async () => {
        expect((await unfolded('out field value = pi + tau')).code).toEqual([
            { op: 'Push', value: Math.fround(Math.PI) },
            { op: 'Push', value: Math.fround(2 * Math.PI) },
            { op: 'Add' },
            { op: 'Ret' },
        ]);
        const b = await build('out field value = pi + tau');
        // The fold adds the two constants, in `f32`.
        expect(b.code).toEqual([
            { op: 'Push', value: Math.fround(Math.fround(Math.PI) + Math.fround(2 * Math.PI)) },
            { op: 'Ret' },
        ]);
        // No leaf and no call: a constant is not a function.
        expect(b.funcs).toHaveLength(1);
        expect(b.code.some((o) => o.op === 'Call')).toBe(false);
    });

    test('pi or tau cannot name a state field, a static input, a field, an object, a property, a function, a parameter or a local', async () => {
        const rule = /is a constant, so it cannot name/;
        // Each site is its own program, so exactly one diagnostic comes back per site.
        expect((await errorsOf('dynamic { pi }\nout field value = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('dynamic { tau }\nout field value = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('using { pi }\nout field value = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('out field pi = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('out field tau = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('object pi = text("P") { x = 0 }')).join(' ')).toMatch(rule);
        expect((await errorsOf('object t = text("T") { pi = 0 }')).join(' ')).toMatch(rule);
        expect((await errorsOf('object t = text("T") { tau = 0 }')).join(' ')).toMatch(rule);
        expect((await errorsOf('let pi = 1\nout field value = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('let f tau = tau\nout field value = f(1)')).join(' ')).toMatch(rule);
        expect((await errorsOf('out field value = let pi = 1 in pi')).join(' ')).toMatch(rule);
        // The message names the slot as well as the rule.
        expect((await errorsOf('dynamic { pi }\nout field value = 1')).join(' ')).toMatch(/cannot name a dynamic input/);
        expect((await errorsOf('let f tau = tau\nout field value = f(1)')).join(' ')).toMatch(/cannot name a parameter/);
        expect((await errorsOf('out field value = let pi = 1 in pi')).join(' ')).toMatch(/cannot name a local binding/);
    });

    test('pi(1) is a diagnostic', async () => {
        expect(await errorsOf('out field value = pi(1)')).toEqual([
            '`pi` is a constant, so it cannot be called. ' +
                'moveby-lang is first-order: only a function can be called; a constant reads by its bare name.',
        ]);
        expect(await errorsOf('out field value = tau()')).toEqual([
            '`tau` is a constant, so it cannot be called. ' +
                'moveby-lang is first-order: only a function can be called; a constant reads by its bare name.',
        ]);
    });
});

describe('implicit multiplication', () => {
    // Legal only because the language is first-order: application is always parenthesised,
    // so a number next to a term can only mean multiplication.
    test('a number next to a parenthesised term', async () => {
        expect(run(await build('out field value = 4(2 + 3)')).value).toBe(20);
    });

    test('a number next to a builtin call', async () => {
        // 2*exp(0) = 2
        expect(run(await build('out field value = 2exp(0)')).value).toBe(2);
    });

    test('compiles to an ordinary multiply', async () => {
        expect((await unfolded('out field value = 3(4)')).code).toEqual([
            { op: 'Push', value: 3 },
            { op: 'Push', value: 4 },
            { op: 'Mul' },
            { op: 'Ret' },
        ]);
    });

    test('a number next to a name reads the way it was written down', async () => {
        const juxtaposed = await build('dynamic { x }\nout field value = 0.6133x - 220.788');
        const explicit = await build('dynamic { x }\nout field value = 0.6133 * x - 220.788');
        expect(juxtaposed.code).toEqual(explicit.code);
        expect(run(juxtaposed, [400]).value).toBe(run(explicit, [400]).value);
    });

    test('a juxtaposed pair is one operand of a power', async () => {
        // (2x)^2 = 36 at x = 3, not 2(x^2) = 18
        expect(run(await build('dynamic { x }\nout field value = 2x^2'), [3]).value).toBe(36);
    });

    test('unary minus applies to the whole product', async () => {
        // -(2x), so the Neg comes after the Mul. Both groupings give -6, so read the code.
        expect((await build('dynamic { x }\nout field value = -2x')).code).toEqual([
            { op: 'Push', value: 2 },
            { op: 'LoadInput', index: 0 },
            { op: 'Mul' },
            { op: 'Neg' },
            { op: 'Ret' },
        ]);
    });
});

describe('builtins', () => {
    test('all twelve are callable with their declared arity', async () => {
        expect(run(await build('out field value = abs(-2)')).value).toBe(2);
        expect(run(await build('out field value = sign(0)')).value).toBe(0);
        expect(run(await build('out field value = sqrt(9)')).value).toBe(3);
        expect(run(await build('out field value = max(2, 7)')).value).toBe(7);
        expect(run(await build('out field value = min(2, 7)')).value).toBe(2);
        expect(run(await build('out field value = step(10, 9)')).value).toBe(0);
        expect(run(await build('out field value = step(10, 10)')).value).toBe(1);
        expect(run(await build('out field value = mix(4, 8, 0.5)')).value).toBe(6);
        expect(run(await build('out field value = clamp(12, 0, 10)')).value).toBe(10);
        expect(run(await build('out field value = select(10, 5, 1, 2)')).value).toBe(1);
        expect(run(await build('out field value = cos(0)')).value).toBe(1);
        expect(run(await build('out field value = sin(0)')).value).toBe(0);
    });

    test('a wrong argument count is refused', async () => {
        expect(await errorsOf('out field value = mix(1, 2)')).toEqual([
            '`mix` takes 3 argument(s), got 2',
        ]);
    });

    test('each builtin is one instruction, and the last argument is on top', async () => {
        // Arguments are walked left to right, so mix(a, b, t) pushes a, b, t and then mixes.
        expect((await unfolded('out field value = mix(1, 2, 3)')).code).toEqual([
            { op: 'Push', value: 1 },
            { op: 'Push', value: 2 },
            { op: 'Push', value: 3 },
            { op: 'Mix' },
            { op: 'Ret' },
        ]);
        // The fold computes the builtin on constants, with a round at each step:
        // (1 - 3) * 1 = -2, 3 * 2 = 6, and -2 + 6.
        expect((await build('out field value = mix(1, 2, 3)')).code).toEqual([
            { op: 'Push', value: 4 },
            { op: 'Ret' },
        ]);
    });

    test('the transcendentals are computed in f64 and rounded to f32', async () => {
        expect(run(await build('out field value = sin(1)')).value).toBe(Math.fround(Math.sin(1)));
        expect(run(await build('out field value = exp(1)')).value).toBe(Math.fround(Math.exp(1)));
    });
});

// ── branches ────────────────────────────────────────────────────────────────────

describe('if / then / else', () => {
    test('takes exactly one arm', async () => {
        const b = await build(`
            dynamic { s }
            out field value = if s < 10 then 1 else 2
        `);
        expect(run(b, [3]).value).toBe(1);
        expect(run(b, [30]).value).toBe(2);
    });

    test('emits a forward JumpIfFalse over the first arm and a Jump over the second', async () => {
        const b = await build('dynamic { s }\nout field value = if s < 10 then 1 else 2');
        expect(b.code).toEqual([
            { op: 'LoadInput', index: 0 },
            { op: 'Push', value: 10 },
            { op: 'Lt' },
            { op: 'JumpIfFalse', target: 6 },
            { op: 'Push', value: 1 },
            { op: 'Jump', target: 7 },
            { op: 'Push', value: 2 },
            { op: 'Ret' },
        ]);
        // Every jump goes forward. The runtime verifier rejects a backward one.
        for (const [i, instr] of b.code.entries()) {
            if (instr.op === 'Jump' || instr.op === 'JumpIfFalse') {
                expect(instr.target).toBeGreaterThan(i);
            }
        }
    });

    test('a chain of branches selects by interval', async () => {
        const b = await build(`
            dynamic { s }
            out field value =
                if s < 10 then 1
                else if s < 20 then 2
                else if s < 30 then 3
                else 4
        `);
        expect([5, 15, 25, 35].map((s) => run(b, [s]).value)).toEqual([1, 2, 3, 4]);
    });

    test('an if with no else is a syntax error', async () => {
        const errors = await errorsOf('out field value = if 1 then 2');
        expect(errors.join(' ')).toMatch(/else/i);
    });

    test('comparison does not chain', async () => {
        // Grouped left, `1 < 3 < 2` would be `(1 < 3) < 2`, which is `1 < 2`: quietly 1.
        const errors = await errorsOf('out field value = 1 < 3 < 2');
        expect(errors.join(' ')).toMatch(/found `<`/);
    });

    test('any non-zero condition takes the first arm', async () => {
        // JumpIfFalse jumps on 0 only, so a truth value is just a number.
        expect(run(await build('out field value = if 0.5 then 1 else 2')).value).toBe(1);
        expect(run(await build('out field value = if 0 then 1 else 2')).value).toBe(2);
    });

});

// ── local bindings ──────────────────────────────────────────────────────────────

describe('let … in', () => {
    test('computes the value once and reads it from a frame slot', async () => {
        const b = await build(`
            dynamic { s }
            out field value = let u = s / 2 in u * u
        `);
        expect(run(b, [6]).value).toBe(9);
        expect(b.code).toEqual([
            { op: 'LoadInput', index: 0 },
            { op: 'Push', value: 2 },
            { op: 'Div' },
            { op: 'StoreLocal', index: 0 },
            { op: 'LoadLocal', index: 0 },
            { op: 'LoadLocal', index: 0 },
            { op: 'Mul' },
            { op: 'Ret' },
        ]);
        // One slot for one binding.
        expect(b.funcs[0].frame).toBe(1);
    });

    test('a binding inside a branch arm widens the frame but is only evaluated on that path', async () => {
        const b = await build(`
            dynamic { s }
            out field value =
                if s < 0 then 0
                else let u = (s - 570) / 3 in 2 + 25.7u - 4.9(u^2)
        `);
        expect(b.funcs[0].frame).toBe(1);
        // On the first arm the StoreLocal is never reached.
        expect(run(b, [-1]).value).toBe(0);
        // On the second it is: at s = 570, u = 0, so the result is 2.
        expect(run(b, [570]).value).toBe(2);
    });

    test('a local shadows a state field of the same name', async () => {
        const b = await build(`
            dynamic { x }
            out field value = let x = 100 in x
        `);
        expect(run(b, [7]).value).toBe(100);
    });

    test('each let gets its own slot, in source order', async () => {
        const source = 'out field value = let a = 1 in let b = 10 in a - b';
        // The slots are resolve's: two bindings, two slots, and the fold leaves the frame as is.
        const b = await build(source);
        expect(run(b).value).toBe(-9);
        expect(b.funcs[0].frame).toBe(2);
        // Both bindings are constant, so their stores leave the code (stage 5b). Without the
        // fold they are there, one per binding, in source order.
        expect(b.code.filter((o) => o.op === 'StoreLocal')).toEqual([]);
        expect((await unfolded(source)).code.filter((o) => o.op === 'StoreLocal')).toEqual([
            { op: 'StoreLocal', index: 0 },
            { op: 'StoreLocal', index: 1 },
        ]);
    });
});

// ── functions ───────────────────────────────────────────────────────────────────

describe('functions', () => {
    test('a direct call passes arguments through the frame', async () => {
        const source = `
            let double a = a * 2
            out field value = double(21)
        `;
        const b = await build(source);
        expect(run(b).value).toBe(42);
        // The call, as emit and link make it. With constant arguments stage 5b runs the callee
        // at compile time, so the call is on the unfolded build.
        const plain = await unfolded(source);
        const call = plain.code.find((o) => o.op === 'Call');
        expect(call).toEqual({
            op: 'Call',
            target: plain.funcs.find((f) => f.name === 'double')!.entry,
            arity: 1,
            fpDelta: 0, // the leaf has no frame of its own
        });
    });

    test('functions compose, and nesting is two deep', async () => {
        const b = await build(`
            let inner x = x + 1
            let outer x = inner(x) * 10
            out field value = outer(4)
        `);
        expect(run(b).value).toBe(50);
    });

    test('fpDelta is the caller frame size, so a caller with locals offsets the callee', async () => {
        const source = `
            let twice a = a + a
            out field value = let k = 5 in twice(k)
        `;
        const b = await build(source);
        expect(run(b).value).toBe(10);
        const plain = await unfolded(source);
        const call = plain.code.find((o) => o.op === 'Call');
        expect(call && 'fpDelta' in call && call.fpDelta).toBe(1);
    });

    test('a parameter shadows a state field', async () => {
        const b = await build(`
            dynamic { s }
            let f s = s * 2
            out field value = f(10)
        `);
        expect(run(b, [999]).value).toBe(20);
    });

    test('fpDelta is patched after the whole body, so a later let still counts', async () => {
        // The call comes before the `let`, and the `let` sits deep in a branch arm.
        const source = `
            let id a = a
            out field value = id(1) + (if 1 then let k = 2 in k else 0)
        `;
        const b = await build(source);
        expect(run(b).value).toBe(3);
        const plain = await unfolded(source);
        const call = plain.code.find((o) => o.op === 'Call');
        expect(call && 'fpDelta' in call && call.fpDelta).toBe(1);
    });

    test('a caller reads its own locals after a call returns', async () => {
        // The return restores fp as well as pc. Without it, `k` would read the callee's
        // parameter, and the result would be 10 + 1 = 11.
        const b = await build(`
            let g a = let t = a * 10 in t
            out field value = let k = 5 in g(1) + k
        `);
        expect(run(b).value).toBe(15);
    });

    test('jump targets are rebased into the function that holds them', async () => {
        const source = `
            let f x = if x < 0 then 0 else x
            out field value = f(5) + f(-5)
        `;
        const b = await build(source);
        expect(run(b).value).toBe(5);
        // Both calls have constant arguments, so `f` runs at compile time and leaves the
        // layout. Its jumps, as link rebases them, are on the unfolded build.
        const plain = await unfolded(source);
        const f = plain.funcs.find((g) => g.name === 'f')!;
        expect(f.entry).toBeGreaterThan(0);
        for (let i = f.entry; i < f.entry + f.len; i++) {
            const instr = plain.code[i];
            if (instr.op === 'Jump' || instr.op === 'JumpIfFalse') {
                expect(instr.target).toBeGreaterThan(i);
                expect(instr.target).toBeLessThan(f.entry + f.len);
            }
        }
    });
});

// ── the rules that make the runtime's proofs possible ───────────────────────────

describe('first-order: a function is never a value', () => {
    test('mentioning a function without calling it is refused', async () => {
        const errors = await errorsOf(`
            let g x = x
            out field value = g + 1
        `);
        expect(errors[0]).toMatch(/`g` is a function, so it cannot be used as a value/);
        expect(errors[0]).toMatch(/first-order/);
    });

    test('calling a parameter is refused', async () => {
        const errors = await errorsOf(`
            let apply f = f(1)
            out field value = apply(2)
        `);
        expect(errors[0]).toMatch(/`f` is a number, not a function/);
    });

    test('calling a state field is refused', async () => {
        const errors = await errorsOf(`
            dynamic { s }
            out field value = s(1)
        `);
        expect(errors[0]).toMatch(/`s` is a number, not a function/);
    });

    test('a call site always uses parentheses', async () => {
        // `double 21` is not a call. Bare parameters belong to the declaration only.
        const errors = await errorsOf(`
            let double a = a * 2
            out field value = double 21
        `);
        expect(errors[0]).toMatch(/`double` is a function, so it cannot be used as a value/);
    });
});

describe('no recursion: the call graph stays acyclic', () => {
    test('direct recursion is refused, and the cycle is named', async () => {
        const errors = await errorsOf('let f x = f(x)\nout field value = f(1)');
        expect(errors[0]).toMatch(/`f` is recursive \(f → f\)/);
        expect(errors[0]).toMatch(/frame bound provable/);
    });

    test('mutual recursion is refused', async () => {
        const errors = await errorsOf(`
            let a x = b(x)
            let b x = a(x)
            out field value = a(1)
        `);
        expect(errors[0]).toMatch(/is recursive/);
        expect(errors[0]).toMatch(/→/);
    });

    test('the whole cycle is named, in one report', async () => {
        const errors = await errorsOf(`
            let a x = b(x)
            let b x = a(x)
            out field value = a(1)
        `);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatch(/\(a → b → a\)/);
    });

    test('recursion is reported before emission, so later faults add no noise', async () => {
        // `nope` would be an unknown name, but the check that finds it never runs.
        const errors = await errorsOf('let f x = f(x) + nope\nout field value = f(1)');
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatch(/`f` is recursive/);
    });

    test('a diamond is not a cycle and compiles', async () => {
        const b = await build(`
            let leaf x = x + 1
            let left x = leaf(x) * 2
            let right x = leaf(x) * 3
            out field value = left(1) + right(1)
        `);
        expect(run(b).value).toBe(4 + 6);
    });
});

// ── imports ─────────────────────────────────────────────────────────────────────
// The behaviour of `import` — files, renaming, the read-set rule — lives in
// `test/modules.test.ts`, `modules: import`. One shape check stays here: the braces.

describe('imports', () => {
    test('the declaration lists only names, in braces', async () => {
        const errors = await errorsOf('import f from "lib.moveby"\nout field value = 1');
        expect(errors.join(' ')).toMatch(/Expecting token of type '\{'/);
    });
});

describe('diagnostics', () => {
    test('an unknown name', async () => {
        expect(await errorsOf('out field value = nope')).toEqual(['unknown name `nope`']);
    });

    test('an unknown function', async () => {
        expect(await errorsOf('out field value = nope(1)')).toEqual(['unknown function `nope`']);
    });

    test('a wrong argument count on a user function', async () => {
        expect(await errorsOf('let f a b = a + b\nout field value = f(1)')).toEqual([
            '`f` takes 2 argument(s), got 1',
        ]);
    });

    test('an unknown name inside an expression is one message, not a cascade', async () => {
        // The operators around the rejected name add no message of their own.
        expect(await errorsOf('out field value = (nope + 1) * 2')).toEqual(['unknown name `nope`']);
    });

    test('a duplicate dynamic input', async () => {
        const errors = await errorsOf('dynamic { x, x }\nout field value = x');
        expect(errors).toContain('duplicate dynamic input `x`');
    });

    test('a duplicate function', async () => {
        const errors = await errorsOf('let f a = a\nlet f a = a\nout field value = f(1)');
        expect(errors).toContain('duplicate function `f`');
    });

    test('a syntax error comes back as a diagnostic, not a throw', async () => {
        const errors = await errorsOf('out field value = 2 +');
        expect(errors.length).toBeGreaterThan(0);
    });

    test('a duplicate parameter', async () => {
        const errors = await errorsOf('let f a a = a\nout field value = f(1, 2)');
        expect(errors).toContain('duplicate parameter `a` in `f`');
    });
});

// ── interpolate ─────────────────────────────────────────────────────────────────

/** The field `y` of a one-state-field program, drawn at one input. */
const yAt = (b: Bytecode, input: number): number => run(b, [input]).y;

/** A program whose one output is `y = <expression>`, over one state field. */
const overPosition = (expression: string): Promise<Bytecode> =>
    build(`dynamic { position } out field y = ${expression}`);

describe('interpolate: linear', () => {
    // Every number below is exact in `f32`: the ranges are chosen so no step rounds.
    test('the value is c before a, d after b, and on the line between', async () => {
        const b = await overPosition('interpolate position: 20..30 -> 100..200');
        expect([0, 20, 22.5, 25, 30, 99].map((p) => yAt(b, p))).toEqual([100, 100, 125, 150, 200, 200]);
    });

    test('a reversed input range runs backward', async () => {
        const b = await overPosition('interpolate position: 30..20 -> 100..200');
        expect([40, 30, 27.5, 20, 0].map((p) => yAt(b, p))).toEqual([100, 100, 125, 200, 200]);
    });

    test('a reversed output range runs down', async () => {
        const b = await overPosition('interpolate position: 20..30 -> 200..100');
        expect([0, 22.5, 99].map((p) => yAt(b, p))).toEqual([200, 175, 100]);
    });

    test('when a equals b, the value is c before a and d from a onward', async () => {
        const b = await overPosition('interpolate position: 20..20 -> 100..200');
        expect([19, 20, 21].map((p) => yAt(b, p))).toEqual([100, 200, 200]);
    });

    test("a bound reads a sibling property and another object's property", async () => {
        const b = await build(`
            dynamic { position }
            object tree_1 = tree(1) { z = 20 }
            object sign = text("S") {
                near = 30,
                alpha = interpolate position: tree_1.z .. near -> 0..1
            }
        `);
        expect(run(b, [25]).sign.alpha).toBe(0.5);
    });

    test('the output range reaches to the right: -> 0..1 + 5 ends at 6', async () => {
        const greedy = await overPosition('interpolate position: 0..1 -> 0..1 + 5');
        expect([0.5, 1].map((p) => yAt(greedy, p))).toEqual([3, 6]);
        const grouped = await overPosition('(interpolate position: 0..1 -> 0..1) + 5');
        expect([0.5, 1].map((p) => yAt(grouped, p))).toEqual([5.5, 6]);
    });

    test('0..10 and tree_1.z .. tree_1.z + 5 parse as ranges', async () => {
        const tight = await overPosition('interpolate position:0..10->0..20');
        expect(yAt(tight, 5)).toBe(10);
        const dotted = await build(`
            dynamic { position }
            object tree_1 = tree(1) { z = 10 }
            out field y = interpolate position: tree_1.z .. tree_1.z + 5 -> 0..10
        `);
        expect(yAt(dotted, 12.5)).toBe(5);
    });

    test('a nested interpolate in the input or in a bound keeps the outer values', async () => {
        const inInput = await overPosition(
            'interpolate (interpolate position: 0..10 -> 0..100): 0..100 -> 1000..2000',
        );
        expect(yAt(inInput, 5)).toBe(1500);

        // Each inner form has its own input and bounds, so a value it left in an outer slot
        // would show. The inner one gives 9, the outer input end, so u is (5 - 1) / 8.
        const inInputEnd = await overPosition(
            'interpolate position: 1 .. (interpolate 100: 0..1 -> 0..9) -> 100..200',
        );
        expect(yAt(inInputEnd, 5)).toBe(150);

        // The inner one gives 8, the outer output start: 8 + (100 - 8) * 0.5.
        const inOutputStart = await overPosition(
            'interpolate position: 1..9 -> (interpolate 100: 0..1 -> 0..8) .. 100',
        );
        expect(yAt(inOutputStart, 5)).toBe(54);
        // Six slots for each occurrence, none shared.
        expect(inOutputStart.funcs[0].frame).toBe(12);
    });

    test('interpolate is legal in a field, a property, a let body and a WHEN value', async () => {
        const b = await build(`
            dynamic { position }
            let half t = interpolate t: 0..10 -> 0..5
            let local = let k = interpolate position: 0..10 -> 0..1 in k
            out field f = interpolate position: 0..10 -> 0..1
            out field g = half(position) + local
            object o = text("O") { p = interpolate position: 0..10 -> 0..2, q = 0 }
            WHEN interpolate position: 0..10 -> 0..1 { o.q = interpolate position: 0..10 -> 0..4 }
        `);
        const mid = run(b, [5]);
        expect([mid.f, mid.g, mid.o.p, mid.o.q]).toEqual([0.5, 3, 1, 2]);
        // The condition is 0 here, so the override does not apply.
        expect(run(b, [0]).o.q).toBe(0);
    });

    test('interpolate is a reserved word', async () => {
        for (const source of [
            'let interpolate = 1 out field y = 2',
            'dynamic { interpolate } out field y = 2',
        ]) {
            expect((await errorsOf(source)).join(' ')).toContain('interpolate');
        }
    });
});

const SPRING_CURVES = ['gentle', 'wobbly', 'stiff', 'noWobble'];

/** The move 0 -> 100 over the input range 0..1, so the input is the progress `u`. */
const spring = (curve: string): Promise<Bytecode> =>
    overPosition(`interpolate position: 0..1 -> 0..100 [${curve}]`);

/** The spring helpers a program carries. */
const helpersOf = (b: Bytecode): string[] =>
    b.funcs.map((f) => f.name).filter((name) => name.startsWith('$'));

describe('interpolate: curves', () => {
    // The transcendentals are not bit-identical between evaluators, and each expected value
    // here comes from the closed form worked in `f64` outside the compiler. Two decimals
    // (±0.005 on a move of 100) is far above `f32` noise and far below any wrong constant.
    test('with no curve, the form is linear', async () => {
        const b = await overPosition('interpolate position: 0..1 -> 0..100');
        expect(yAt(b, 0.25)).toBe(25);
        expect(helpersOf(b)).toEqual([]);
    });

    test('gentle matches the stretched closed form at u = 0.25, 0.5 and 0.75', async () => {
        const b = await spring('gentle');
        // 100 - 100·y(2.273·u), y(v) = e^-4v (cos Ωv + (4/Ω) sin Ωv), Ω = 4.8149.
        expect(yAt(b, 0.25)).toBeCloseTo(106.08944, 2);
        expect(yAt(b, 0.5)).toBeCloseTo(99.90823, 2);
        expect(yAt(b, 0.75)).toBeCloseTo(99.95277, 2);
    });

    test('every preset matches its own closed form at u = 0.25', async () => {
        const at025: Record<string, number> = {
            gentle: 106.08944,
            wobbly: 109.89793,
            stiff: 102.06279,
            noWobble: 78.7615,
        };
        for (const curve of SPRING_CURVES) {
            expect(yAt(await spring(curve), 0.25), curve).toBeCloseTo(at025[curve], 2);
        }
    });

    test('wobbly peaks 20.79% past d at u = π/(8 × 2.154)', async () => {
        const b = await spring('wobbly');
        const peak = Math.PI / (8 * 2.154);
        expect(yAt(b, peak)).toBeCloseTo(120.78796, 2);
        // Lower on both sides: 119.07 before, 119.42 after.
        expect(yAt(b, peak - 0.02)).toBeCloseTo(119.07293, 2);
        expect(yAt(b, peak + 0.02)).toBeCloseTo(119.42435, 2);
    });

    test('each curve leaves at most 0.01% of the move just before b', async () => {
        // 0.99995 is past every curve's exact settle point; `stiff` is the latest, 0.999922.
        for (const curve of SPRING_CURVES) {
            const left = Math.abs(yAt(await spring(curve), 0.99995) - 100);
            expect(left, curve).toBeLessThanOrEqual(0.01);
            // Not yet forced to `d`: the spring is still what runs here.
            expect(left, curve).toBeGreaterThan(0.009);
        }
    });

    test('every curve gives exactly c at and before a, and exactly d at and after b', async () => {
        for (const curve of ['linear', ...SPRING_CURVES]) {
            const b = await overPosition(`interpolate position: 20..30 -> -13..-14.5 [${curve}]`);
            expect([-1000, 19, 20, 30, 31, 1000].map((p) => yAt(b, p)), curve).toEqual([
                -13, -13, -13, -14.5, -14.5, -14.5,
            ]);
        }
    });

    test('[linear] is the same as no curve', async () => {
        const named = await overPosition('interpolate position: 0..1 -> 0..100 [linear]');
        const bare = await overPosition('interpolate position: 0..1 -> 0..100');
        expect(named.code).toEqual(bare.code);
        expect(named.funcs).toEqual(bare.funcs);
    });

    test('a curve clause closes the form: [gentle] + 5 is a parse error', async () => {
        const errors = await errorsOf(
            'dynamic { position } out field y = interpolate position: 0..1 -> 0..1 [gentle] + 5',
        );
        expect(errors.join(' ')).toContain('+');
        const grouped = await overPosition('(interpolate position: 0..1 -> 0..1 [gentle]) + 5');
        expect(yAt(grouped, 1)).toBe(6);
    });

    test('an unknown curve is a diagnostic that lists the known curves', async () => {
        // The last two sit on `Object.prototype`: a plain lookup would find them.
        for (const curve of ['wobly', 'constructor', 'toString', '__proto__']) {
            const errors = await errorsOf(
                `dynamic { position } out field y = interpolate position: 0..1 -> 0..1 [${curve}]`,
            );
            expect(errors, curve).toHaveLength(1);
            expect(errors[0]).toContain(`unknown curve \`${curve}\``);
            for (const known of ['linear', ...SPRING_CURVES]) expect(errors[0]).toContain(known);
        }
    });

    test('a curve name is not a reserved word: let stiff = 1 is legal', async () => {
        const b = await build(`
            let stiff = 1
            let gentle = 2
            out field y = stiff + gentle
        `);
        expect(run(b).y).toBe(3);
    });

    test('two uses of one curve emit one helper', async () => {
        const b = await build(`
            dynamic { position }
            out field y = interpolate position: 0..1 -> 0..1 [stiff]
            out field z = (interpolate position: 0..1 -> 0..2 [stiff])
                          + (interpolate position: 0..1 -> 0..3 [gentle])
        `);
        // In the order of the curve table, after every function the author wrote.
        expect(b.funcs.map((f) => f.name)).toEqual(['y', 'z', '$spring_gentle', '$spring_stiff']);
    });

    test('a curve helper is absent from the result and the manifest', async () => {
        const result = await compileSource(
            'dynamic { position } out field y = interpolate position: 0..1 -> 0..1 [wobbly]',
        );
        if (!result.ok) throw new Error('expected a clean compile');
        expect(helpersOf(result.bytecode)).toEqual(['$spring_wobbly']);
        expect(Object.keys(run(result.bytecode, [0.5]))).toEqual(['y']);
        expect(result.manifest.outputs.map((o) => o.name)).toEqual(['y']);
    });
});

// ── delta ───────────────────────────────────────────────────────────────────────

describe('delta: one block', () => {
    /**
     * Build and bind. `delta` makes a frame depend on the frames drawn before it, so every
     * behaviour test drives a sequence through one instance.
     */
    async function bound(source: string, statics: Record<string, number> = {}) {
        const b = await build(source);
        return { b, instance: init(b, statics) };
    }

    test('delta is 0 on the rising edge and the difference after it', async () => {
        const { b, instance } = await bound(`
            dynamic { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        // The block table: one entry, its condition function, its slot pair.
        expect(b.blocks).toHaveLength(1);
        expect(b.funcs[b.blocks[0].cond].name).toBe('$when_0');
        expect(b.blocks[0].fields).toEqual([{ name: 'time', slot: 0, snap: 1 }]);
        expect(b.recordWidth).toBe(2);
        expect(instance.draw({ time: 0 }).y).toBe(0);
        expect(instance.draw({ time: 2 }).y).toBe(0); // rising edge: the snapshot is time = 2
        expect(instance.draw({ time: 3 }).y).toBe(1);
        expect(instance.draw({ time: 5 }).y).toBe(3);
    });

    test('a falling edge drops the snapshot', async () => {
        const { instance } = await bound(`
            dynamic { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        expect(instance.draw({ time: 2 }).y).toBe(0); // rising, snapshot 2
        expect(instance.draw({ time: 3 }).y).toBe(1);
        expect(instance.draw({ time: 1 }).y).toBe(0); // falling
        // The next true frame is a rising edge again: a fresh snapshot, so delta is 0.
        expect(instance.draw({ time: 2 }).y).toBe(0);
        expect(instance.draw({ time: 3 }).y).toBe(1);
    });

    test('a NaN condition is on, and -0 is off', async () => {
        const { instance } = await bound(`
            dynamic { c, t }
            out field y = 0
            WHEN c { y = delta t }
        `);
        expect(instance.draw({ c: NaN, t: 5 }).y).toBe(0); // NaN is true: rising
        expect(instance.draw({ c: NaN, t: 9 }).y).toBe(4);
        expect(instance.draw({ c: -0, t: 9 }).y).toBe(0); // -0 is false: falling
        expect(instance.draw({ c: NaN, t: 2 }).y).toBe(0); // rising again, snapshot 2
        expect(instance.draw({ c: NaN, t: 4 }).y).toBe(2);
    });

    test('delta inside a let … in of a block value is legal', async () => {
        const { instance } = await bound(`
            dynamic { time }
            out field y = 0
            WHEN time > 1 { y = let d = delta time in d * 2 }
        `);
        expect(instance.draw({ time: 0 }).y).toBe(0);
        expect(instance.draw({ time: 2 }).y).toBe(0);
        expect(instance.draw({ time: 4 }).y).toBe(4);
    });

    test('1.5 * delta time and 2delta time are products', async () => {
        const { instance } = await bound(`
            dynamic { time }
            out field a = 0
            out field b = 0
            WHEN time > 1 { a = 1.5 * delta time, b = 2delta time }
        `);
        expect(instance.draw({ time: 0 })).toEqual({ a: 0, b: 0 });
        expect(instance.draw({ time: 5 })).toEqual({ a: 0, b: 0 }); // rising: delta is 0
        expect(instance.draw({ time: 6 })).toEqual({ a: 1.5, b: 2 });
    });

    test('delta o.v is a compiler diagnostic, not a parse error', async () => {
        const errors = await errorsOf(`
            object o = text("o") { v = 1 }
            WHEN 1 { o.v = delta o.v }
        `);
        // The rule text is the compiler's, so the form parsed and the check rejected it:
        // a path is legal since the nested-inputs plan, but it must name a dynamic leaf.
        expect(errors.join(' ')).toMatch(/must name a dynamic input/);
        expect(errors.join(' ')).toMatch(/names an object's property/);
        expect(errors.join(' ')).not.toMatch(/Expecting/);
    });

    test('two blocks keep separate snapshots', async () => {
        const { b, instance } = await bound(`
            dynamic { time }
            out field a = 0
            out field b = 0
            WHEN time > 1 { a = delta time }
            WHEN time > 2 { b = delta time }
        `);
        expect(b.blocks).toHaveLength(2);
        // One slot per pair of block and field; two blocks never share a slot.
        expect(b.blocks[0].fields[0].snap).not.toBe(b.blocks[1].fields[0].snap);
        expect(b.recordWidth).toBe(3);
        expect(instance.draw({ time: 0 })).toEqual({ a: 0, b: 0 });
        expect(instance.draw({ time: 2 })).toEqual({ a: 0, b: 0 }); // block a rises
        expect(instance.draw({ time: 3 })).toEqual({ a: 1, b: 0 }); // block b rises
        expect(instance.draw({ time: 5 })).toEqual({ a: 3, b: 2 });
    });

    test('delta outside a WHEN value is a diagnostic', async () => {
        const placement = /`delta` is only legal in the value of a WHEN block/;
        const asField = await errorsOf('dynamic { t }\nout field y = delta t');
        expect(asField.join(' ')).toMatch(placement);
        const asCondition = await errorsOf('dynamic { t }\nout field y = 0\nWHEN delta t > 1 { y = 2 }');
        expect(asCondition.join(' ')).toMatch(placement);
        const asProperty = await errorsOf(
            'dynamic { t }\nobject o = text("o") { v = delta t }',
        );
        expect(asProperty.join(' ')).toMatch(placement);
        const asFunctionBody = await errorsOf('dynamic { t }\nlet f = delta t\nout field y = f');
        expect(asFunctionBody.join(' ')).toMatch(placement);
    });

    test('delta of a using input, an output or a local is a diagnostic', async () => {
        const rule = /must name a dynamic input/;
        const asStatic = await errorsOf(
            'dynamic { t }\nusing { k }\nout field y = 0\nWHEN 1 { y = delta k }',
        );
        expect(asStatic.join(' ')).toMatch(rule);
        expect(asStatic.join(' ')).toMatch(/is a using input/);
        const asOutput = await errorsOf('out field y = 0\nWHEN 1 { y = delta y }');
        expect(asOutput.join(' ')).toMatch(rule);
        const asLocal = await errorsOf(
            'dynamic { t }\nout field y = 0\nWHEN 1 { y = let u = 5 in delta u }',
        );
        expect(asLocal.join(' ')).toMatch(rule);
    });

    test('a let takes delta as an argument', async () => {
        const { instance } = await bound(`
            dynamic { time }
            let walk d = d * 2
            out field y = 0
            WHEN time > 1 { y = walk(delta time) }
        `);
        expect(instance.draw({ time: 0 }).y).toBe(0);
        expect(instance.draw({ time: 2 }).y).toBe(0);
        expect(instance.draw({ time: 4 }).y).toBe(4);
    });

    test('delta is a reserved word', async () => {
        // `delta` is a grammar keyword, like `WHEN` or `interpolate`: the lexer emits it as
        // one everywhere, so a name slot gives a parse diagnostic and a bare read fails to
        // parse for want of the form's operand. DIAG-08 holds the class.
        // Each slot reports the token it expected instead of the keyword.
        for (const [source, message] of [
            ['let delta = 1\nout field y = 2', /Expecting token of type 'ID' but found `delta`/],
            ['dynamic { delta }\nout field y = 1', /Expecting token of type 'ID' but found `delta`/],
            ['using { delta }\nout field y = 1', /Expecting token of type 'ID' but found `delta`/],
            ['out field delta = 1', /Expecting token of type 'ID' but found `delta`/],
            ['object delta = text("o") { v = 1 }', /Expecting token of type 'ID' but found `delta`/],
            ['object o = text("o") { delta = 1 }', /Expecting token of type 'ID' but found `delta`/],
            ['let f delta = 1\nout field y = f(2)', /Expecting token of type '=' but found `delta`/],
            ['dynamic { t }\nout field y = let delta = 1 in 2', /Expecting token of type 'ID' but found `delta`/],
        ] as const) {
            const errors = await errorsOf(source);
            expect(errors.join(' ')).toMatch(message);
        }
        const asRead = await errorsOf('out field y = delta');
        expect(asRead.join(' ')).toMatch(/Expecting/);
    });

    test('a key the program does not declare changes no slot', async () => {
        // Defect D8's shape, on the object: an extra key must not move a static slot. The
        // plan reads only the declared paths, so an extra key is never read.
        const { instance } = await bound(
            `
            dynamic { s }
            using { k }
            out field y = k
            out field d = 0
            WHEN s > 0 { d = delta s }
        `,
            { k: 10 },
        );
        expect(instance.draw({ s: 1 })).toEqual({ y: 10, d: 0 });
        expect(instance.draw({ s: 1, extra: 99 })).toEqual({ y: 10, d: 0 });
        expect(instance.draw({ s: 1, extra: 99, more: 5 })).toEqual({ y: 10, d: 0 });
    });

    test('a program with no delta keeps its bytecode and its record width', async () => {
        const b = await build(`
            dynamic { s }
            using { k }
            out field y = if s > k then 1 else 2
            WHEN s > 2 { y = 3 }
        `);
        expect(b.blocks).toEqual([]);
        expect(b.recordWidth).toBe(2);
        expect(b.funcs.every((f) => !f.name.startsWith('$when_'))).toBe(true);
        expect(run(b, [3, 1])).toEqual({ y: 3 });
    });
});
// ── delta: order ────────────────────────────────────────────────────────────────

describe('delta: order', () => {
    async function bound(source: string) {
        const b = await build(source);
        return { b, instance: init(b, {}) };
    }

    test('a condition reads an output of a later block in the file, in the same frame', async () => {
        // The first block in the file reads `clock`, an output the second block sets. The
        // dependency runs from the first block to the second, so the second steps first,
        // and the read sees this frame's clock, not last frame's.
        const { b, instance } = await bound(`
            dynamic { time }
            out field clock = 0
            out field walk = 0
            WHEN clock > 1 { walk = delta time }
            WHEN time > 1 { clock = delta time }
        `);
        expect(b.blocks.map((e) => b.funcs[e.cond].name)).toEqual(['$when_1', '$when_0']);
        expect(instance.draw({ time: 0 })).toEqual({ clock: 0, walk: 0 });
        expect(instance.draw({ time: 2 })).toEqual({ clock: 0, walk: 0 }); // clock rises
        expect(instance.draw({ time: 3 })).toEqual({ clock: 1, walk: 0 }); // 1 > 1 is false
        expect(instance.draw({ time: 4 })).toEqual({ clock: 2, walk: 0 }); // walk rises this frame
        expect(instance.draw({ time: 5 })).toEqual({ clock: 3, walk: 1 });
    });

    test('a chain of three blocks turns on in one frame', async () => {
        // Each condition reads the block before it, and each value carries the +5 offset,
        // so the whole chain passes its threshold in the frame the first block rises: the
        // offset covers the 0 that every `delta` gives on its own rising edge. The table
        // must step c, then b, then a — the reverse of the file order.
        const { b, instance } = await bound(`
            dynamic { time }
            out field a = 0
            out field b = 0
            out field c = 0
            WHEN b > 4 { a = delta time + 5 }
            WHEN c > 4 { b = delta time + 5 }
            WHEN time > 1 { c = delta time + 5 }
        `);
        expect(b.blocks.map((e) => b.funcs[e.cond].name)).toEqual([
            '$when_2',
            '$when_1',
            '$when_0',
        ]);
        expect(instance.draw({ time: 0 })).toEqual({ a: 0, b: 0, c: 0 });
        expect(instance.draw({ time: 2 })).toEqual({ a: 5, b: 5, c: 5 }); // all three rise here
        expect(instance.draw({ time: 3 })).toEqual({ a: 6, b: 6, c: 6 });
        expect(instance.draw({ time: 9 })).toEqual({ a: 12, b: 12, c: 12 });
    });

    test('a loop between blocks is a recursion diagnostic', async () => {
        // Each block's condition reads the other's target. The dependencies then form a
        // cycle, and because each dependency is also a call edge, stage 3 names it.
        const errors = await errorsOf(`
            dynamic { time }
            out field clock = 0
            out field walk = 0
            WHEN clock > 1 { walk = delta time }
            WHEN walk > 1 { clock = delta time }
        `);
        expect(errors.join(' ')).toMatch(/`clock` is recursive \(clock → walk → clock\)/);
    });
});

// ── delta: warning ──────────────────────────────────────────────────────────────

describe('delta: warning', () => {
    /** Compile and return both halves of the result. */
    async function full(source: string) {
        const result = await compileSource(source);
        if (!result.ok) return { ok: false as const, errors: result.errors, warnings: result.warnings };
        return { ok: true as const, bytecode: result.bytecode, warnings: result.warnings };
    }

    test('delta of a field the condition reads gives a warning and compiles', async () => {
        const r = await full(`
            dynamic { position }
            out field y = 0
            WHEN position > 50 { y = delta position }
        `);
        expect(r.ok).toBe(true);
        expect(r.warnings).toHaveLength(1);
        expect(r.warnings[0].message).toMatch(/reads `position`/);
        expect(r.warnings[0].message).toMatch(/measures it with `delta position`/);
        expect(r.warnings[0].message).toMatch(/The program still compiles/);
        // The behaviour is unchanged: the rise still restarts the measurement at 0.
        if (!r.ok) throw new Error('expected a clean compile, got:\n  ' + r.errors.map((e) => e.message).join('\n  '));
        const instance = init(r.bytecode, {});
        expect(instance.draw({ position: 0 }).y).toBe(0);
        expect(instance.draw({ position: 60 }).y).toBe(0);
        expect(instance.draw({ position: 70 }).y).toBe(10);
    });

    test('a read through a let and through an output gives the warning', async () => {
        const throughLet = await full(`
            dynamic { position }
            out field y = 0
            WHEN let p = position in p > 50 { y = delta position }
        `);
        expect(throughLet.warnings).toHaveLength(1);
        expect(throughLet.warnings[0].message).toMatch(/reads `position`/);

        // The condition reads `z`; `z` reads `position`; the read reaches.
        const throughOutput = await full(`
            dynamic { position }
            out field y = 0
            out field z = position + 1
            WHEN z > 51 { y = delta position }
        `);
        expect(throughOutput.ok).toBe(true);
        expect(throughOutput.warnings).toHaveLength(1);
        expect(throughOutput.warnings[0].message).toMatch(/reads `position`/);
    });

    test('delta of another field gives no warning', async () => {
        const r = await full(`
            dynamic { time, other }
            out field y = 0
            WHEN time > 50 { y = delta other }
        `);
        expect(r.ok).toBe(true);
        expect(r.warnings).toEqual([]);
        // A program with no delta carries the empty list too: `warnings` is required.
        const plain = await full('out field y = 1');
        expect(plain.ok).toBe(true);
        expect(plain.warnings).toEqual([]);
    });

    test('a failed compile also carries the warning', async () => {
        // The name fault is reported, and the warning the walk already found rides with it.
        const r = await full(`
            dynamic { position }
            out field y = 0
            WHEN position > 50 { y = delta position }
            out field bad = q
        `);
        if (r.ok) throw new Error('expected a rejection, but the program compiled');
        expect(r.errors.map((e) => e.message).join(' ')).toMatch(/unknown name `q`/);
        expect(r.warnings).toHaveLength(1);
    });

    test('a recursive program reports the recursion and the walk stops', async () => {
        // The condition reads its own target, so the graph the walk climbs is cyclic. The
        // in-progress guard stops it, the recursion is reported, and the warning rides too.
        const r = await full(`
            dynamic { position }
            out field y = 0
            WHEN y > 5 { y = delta position }
        `);
        if (r.ok) throw new Error('expected a rejection, but the program compiled');
        expect(r.errors.map((e) => e.message).join(' ')).toMatch(/`y` is recursive/);
        expect(r.warnings).toHaveLength(1);
        expect(r.warnings[0].message).toMatch(/reads `position`/);
    });

    test('a compile that stops before names are resolved carries an empty list', async () => {
        const parseError = await full('out field y = ) (');
        expect(parseError.ok).toBe(false);
        expect(parseError.warnings).toEqual([]);
    });
});

// ── delta: host ─────────────────────────────────────────────────────────────────

describe('delta: host', () => {
    test('after reset, the next true frame is a rising edge', async () => {
        const b = await build(`
            dynamic { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        const instance = init(b, {});
        expect(instance.draw({ time: 2 }).y).toBe(0); // rising at 2
        expect(instance.draw({ time: 5 }).y).toBe(3);
        instance.reset();
        expect(instance.draw({ time: 5 }).y).toBe(0); // rising again, snapshot 5
        expect(instance.draw({ time: 6 }).y).toBe(1);
    });

    test('snapshots lists only blocks that are on, in file order', async () => {
        // The first block in the file depends on the second, so the table runs the second
        // first. The report follows the file, not the table.
        const b = await build(`
            dynamic { time }
            out field clock = 0
            out field walk = 0
            WHEN clock > 1 { walk = delta time }
            WHEN time > 1 { clock = delta time }
        `);
        expect(b.blocks.map((e) => e.when)).toEqual([1, 0]);
        const instance = init(b, {});
        expect(instance.draw({ time: 0 })).toEqual({ clock: 0, walk: 0 });
        expect(instance.snapshots()).toEqual([]); // both off
        expect(instance.draw({ time: 2 })).toEqual({ clock: 0, walk: 0 }); // clock's block rises
        expect(instance.snapshots()).toHaveLength(1);
        expect(instance.snapshots()[0].values).toEqual({ time: 2 });
        expect(instance.draw({ time: 4 })).toEqual({ clock: 2, walk: 0 }); // walk's block rises
        const both = instance.snapshots();
        expect(both).toHaveLength(2);
        // File order: the walk's block (index 0, line 5) before the clock's (index 1, line 6).
        expect(both[0].index).toBe(0);
        expect(both[1].index).toBe(1);
        expect(both[0].values).toEqual({ time: 4 });
        expect(both[1].values).toEqual({ time: 2 });
    });

    test('snapshots is empty before the first draw and after reset', async () => {
        const b = await build(`
            dynamic { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        const instance = init(b, {});
        expect(instance.snapshots()).toEqual([]);
        instance.draw({ time: 2 });
        expect(instance.snapshots()).toHaveLength(1);
        instance.reset();
        expect(instance.snapshots()).toEqual([]);
    });

    test('a write to the returned copy does not change a snapshot', async () => {
        const b = await build(`
            dynamic { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        const instance = init(b, {});
        instance.draw({ time: 2 });
        const copy = instance.snapshots();
        copy[0].values.time = 999;
        copy[0].index = 99;
        copy.push({ index: 42, values: {} });
        expect(instance.snapshots()[0].values).toEqual({ time: 2 });
        expect(instance.snapshots()).toHaveLength(1);
        expect(instance.snapshots()[0].index).toBe(0);
        // And the frame still reads the real snapshot.
        expect(instance.draw({ time: 3 }).y).toBe(1);
    });

    test('two blocks on one line give two entries', async () => {
        const b = await build(
            'dynamic { time }\nout field a = 0\nout field b = 0\nWHEN time > 1 { a = delta time } WHEN time > 2 { b = delta time }',
        );
        expect(b.blocks[0].at).toBe(b.blocks[1].at);
        const instance = init(b, {});
        instance.draw({ time: 0 });
        instance.draw({ time: 3 }); // both rise here
        const entries = instance.snapshots();
        expect(entries).toHaveLength(2);
        // One line, two blocks: the file index tells them apart.
        expect(entries[0].index).toBe(0);
        expect(entries[1].index).toBe(1);
        expect(entries[0].values).toEqual({ time: 3 });
        expect(entries[1].values).toEqual({ time: 3 });
    });

    test('a field named __proto__ is an own key in values', async () => {
        const b = await build(`
            dynamic { __proto__, other }
            out field y = 0
            WHEN other > 0 { y = delta __proto__ }
        `);
        const instance = init(b, {});
        // The host builds the key as an own property: a literal's `__proto__` key would
        // set the prototype, and the plan's own-key read would find nothing.
        const values: DrawValues = {};
        Object.defineProperty(values, '__proto__', {
            value: 7,
            enumerable: true,
            writable: true,
            configurable: true,
        });
        values.other = 1;
        instance.draw(values); // rising: the snapshot takes 7
        const entries = instance.snapshots();
        expect(entries).toHaveLength(1);
        expect(Object.hasOwn(entries[0].values, '__proto__')).toBe(true);
        expect(entries[0].values.__proto__).toBe(7);
        expect(Object.keys(entries[0].values)).toEqual(['__proto__']);
    });
});

// ── the read-set of a leaf ─────────────────────────────────────────────────────

describe('leaf reads', () => {
    /** The read-set of every leaf, in output order: each field, then each property of each object. */
    const readsOf = (b: Bytecode): number[][] => {
        const sets: number[][] = [];
        for (const out of b.outputs) {
            if (out.type === 'field') sets.push(out.reads);
            else out.properties.forEach((p) => sets.push(p.reads));
        }
        return sets;
    };

    test('a field reads the slots of every function it calls', async () => {
        const b = await build(`
            dynamic { a, b }
            let g = a * 2
            let f x = x + a
            out field p = g()
            out field q = f(b)
        `);
        // Neither field names an input itself. `p` reads what `g` reads. `q` names `b` as its
        // argument, and `f` names `a`.
        expect(readsOf(b)).toEqual([[0], [0, 1]]);
    });

    test('a WHEN condition adds its slots to the target leaf', async () => {
        const b = await build(`
            dynamic { a, b }
            out field y = a
            WHEN b > 0 { y = a + 100 }
        `);
        // Both values name `a` only. The slot of `b` comes from the condition.
        expect(readsOf(b)).toEqual([[0, 1]]);
    });

    test('a slot read only in an untaken arm is in the set', async () => {
        const b = await build(`
            dynamic { a, b }
            out field y = if a > 0 then 1 else b
        `);
        // At this state the run reads no `b`. The set is a fact of the code, not of the run.
        expect(run(b, [1, 2]).y).toBe(1);
        expect(readsOf(b)).toEqual([[0, 1]]);
    });

    test('a leaf that reads no input has an empty set', async () => {
        const b = await build('dynamic { s }\nout field y = 2 + 3 * 4');
        expect(readsOf(b)).toEqual([[]]);
    });

    test('a static input is a slot like a state field', async () => {
        const b = await build('dynamic { s }\nusing { k, m }\nout field y = m + s');
        // The static inputs sit in the slots after the state fields, in declaration order.
        expect(readsOf(b)).toEqual([[0, 2]]);
    });

    test('a spring helper adds no slot', async () => {
        const b = await build('dynamic { x }\nout field y = interpolate x: 0..1 -> 0..100 [wobbly]');
        // The helper reads its own parameter, and the record not at all.
        expect(readsOf(b)).toEqual([[0]]);
    });

    test('the slots are in ascending order, each once', async () => {
        const b = await build('dynamic { a, b, c }\nout field y = c + a + c');
        expect(readsOf(b)).toEqual([[0, 2]]);
    });
});

// ── the leaf cache of an instance ──────────────────────────────────────────────

describe('draw skips unchanged leaves', () => {
    test('the first frame runs every leaf', async () => {
        const b = await build('dynamic { a, b }\nout field x = a\nout field y = b');
        const instance = init(b, {});
        instance.draw({ a: 1, b: 2 });
        expect(instance.stats()).toEqual({
            x: { runs: 1, skips: 0, calls: 0 },
            y: { runs: 1, skips: 0, calls: 0 },
        });
    });

    test('a frame with the same input runs no leaf and gives the same record', async () => {
        const b = await build(`
            dynamic { a, b }
            using { k }
            out field x = a + k
            object o = text("o") { v = b }
        `);
        const instance = init(b, { k: 10 });
        const first = instance.draw({ a: 1, b: 2 });
        const again = instance.draw({ a: 1, b: 2 });
        expect(again).toEqual(first);
        expect(instance.stats()).toEqual({
            x: { runs: 1, skips: 1, calls: 0 },
            'o.v': { runs: 1, skips: 1, calls: 0 },
        });
    });

    test('a change in one slot runs only the leaves that read it', async () => {
        // The leaves read no other leaf, so the test is about the slots alone.
        const b = await build(`
            dynamic { a, b }
            out field x = a * 10
            out field y = b * 10
            out field z = a + b
        `);
        const instance = init(b, {});
        instance.draw({ a: 1, b: 2 });
        expect(instance.draw({ a: 1, b: 5 })).toEqual({ x: 10, y: 50, z: 6 });
        expect(instance.stats()).toEqual({
            x: { runs: 1, skips: 1, calls: 0 },
            y: { runs: 2, skips: 0, calls: 0 },
            z: { runs: 2, skips: 0, calls: 0 },
        });
    });

    test('a host that mutates one state array in place between draws gets the new value', async () => {
        const b = await build('dynamic { a }\nout field x = a');
        const instance = init(b, {});
        const state = { a: 1 };
        instance.draw(state);
        state.a = 3;
        expect(instance.draw(state).x).toBe(3);
        expect(instance.stats().x).toEqual({ runs: 2, skips: 0, calls: 0 });
    });

    test('+0 to -0 is a change; NaN to NaN is not', async () => {
        const b = await build('dynamic { s }\nout field inv = 1 / s');
        const instance = init(b, {});
        expect(instance.draw({ s: 0 }).inv).toBe(Infinity);
        expect(instance.draw({ s: -0 }).inv).toBe(-Infinity);
        expect(instance.draw({ s: NaN }).inv).toBeNaN();
        expect(instance.draw({ s: NaN }).inv).toBeNaN();
        expect(instance.stats().inv).toEqual({ runs: 3, skips: 1, calls: 0 });
    });

    test('a missing leaf still throws, also after a cached frame, and changes no count', async () => {
        const b = await build('dynamic { a, b }\nout field y = a + b');
        const instance = init(b, {});
        expect(() => instance.draw({ a: 1 })).toThrow(/`b`/);
        expect(instance.stats().y).toEqual({ runs: 0, skips: 0, calls: 0 });
        instance.draw({ a: 1, b: 2 });
        expect(() => instance.draw({ a: 1 })).toThrow(/`b`/);
        expect(instance.stats().y).toEqual({ runs: 1, skips: 0, calls: 0 });
        // The refused frame is not "the frame before": the next full frame compares with the
        // last full one.
        instance.draw({ a: 1, b: 2 });
        expect(instance.stats().y).toEqual({ runs: 1, skips: 1, calls: 0 });
    });

    test('stats gives a fresh copy that a later draw does not change', async () => {
        const b = await build('dynamic { a }\nout field x = a');
        const instance = init(b, {});
        instance.draw({ a: 1 });
        const before = instance.stats();
        instance.draw({ a: 2 });
        expect(before).toEqual({ x: { runs: 1, skips: 0, calls: 0 } });
        expect(instance.stats()).toEqual({ x: { runs: 2, skips: 0, calls: 0 } });
        expect(instance.stats()).not.toBe(instance.stats());
    });

    test('a call from another leaf adds to calls, not to runs', async () => {
        const b = await build('dynamic { s }\nout field a = s\nout field b = a + 1');
        const instance = init(b, {});
        expect(instance.draw({ s: 1 })).toEqual({ a: 1, b: 2 });
        // `draw` ran `a` once. `b` then read it through a `Call` that found nothing in the
        // memo, because a run started by `draw` leaves nothing there.
        expect(instance.stats()).toEqual({
            a: { runs: 1, skips: 0, calls: 1 },
            b: { runs: 1, skips: 0, calls: 0 },
        });
    });

    test('each frame is a fresh record; mutating one changes no later frame', async () => {
        const b = await build('dynamic { s }\nobject o = text("o") { v = s }');
        const instance = init(b, {});
        const first: any = instance.draw({ s: 1 });
        first.o.v = 99;
        first.o.$args.push('x');
        const again = instance.draw({ s: 1 });
        expect(again).toEqual({ o: { $kind: 0, $args: ['o'], v: 1 } });
        expect(again.o).not.toBe(first.o);
    });

    test('a host value that differs only below f32 precision is the same slot', async () => {
        // The plan writes f32 to each slot. Two values with one `f32` write the same slot,
        // so the leaf skips, and the frame is the same value it stored.
        const b = await build('dynamic { s }\nout field y = s');
        const instance = init(b, {});
        const first = Math.fround(0.1);
        instance.draw({ s: first });
        expect(instance.draw({ s: first + 1e-12 }).y).toBe(first);
        expect(instance.stats().y).toEqual({ runs: 1, skips: 1, calls: 0 });
    });

    test('an extra key that changes runs nothing', async () => {
        // `draw` reads only the declared paths (D8's rule, on the object), so a value under
        // an undeclared key is not compared.
        const b = await build('dynamic { a }\nout field x = a');
        const instance = init(b, {});
        instance.draw({ a: 1, extra: 9 });
        expect(instance.draw({ a: 1, extra: 7 }).x).toBe(1);
        expect(instance.stats().x).toEqual({ runs: 1, skips: 1, calls: 0 });
    });

    test('a short state in a delta program is refused and leaves the instance as it was', async () => {
        // Defect D18. The step's write used to grow a short record to full width, so the frame
        // was not refused, and it stored a wrong snapshot. The length is now checked first.
        const b = await build(`
            dynamic { time, a }
            out field y = 0
            WHEN time > 1 { y = delta a }
        `);
        const instance = init(b, {});
        expect(instance.draw({ time: 5, a: 7 }).y).toBe(0); // the rising edge, at a = 7
        expect(() => instance.draw({ time: 5 })).toThrow(/`a`/);
        expect(instance.snapshots().map((entry) => entry.values)).toEqual([{ a: 7 }]);
        expect(instance.stats().y).toEqual({ runs: 1, skips: 0, calls: 0 });
        expect(instance.draw({ time: 5, a: 9 }).y).toBe(2); // 9 - 7: the snapshot taken before
    });

    test('after reset, each frame equals the frame of a fresh instance', async () => {
        // The cache stays across `reset()`. It is keyed on the record, so it stays right: the
        // step rewrites the snapshot slots, and a leaf that reads one runs again.
        const b = await build('dynamic { time }\nout field y = 0\nWHEN time > 1 { y = delta time }');
        const instance = init(b, {});
        instance.draw({ time: 2 });
        instance.draw({ time: 5 });
        instance.reset();
        const fresh = init(b, {});
        for (const time of [5, 6, 0, 3]) {
            expect(instance.draw({ time: time })).toEqual(fresh.draw({ time: time }));
        }
    });

    test('over every example, 200 seeded frames equal a fresh evaluate, bit for bit', async () => {
        const files = (await readdir(new URL('../examples/', import.meta.url)))
            .filter((f) => f.endsWith('.moveby'))
            .sort();
        expect(files.length).toBeGreaterThan(5);

        /**
         * The record one frame of a `delta` program runs on, built outside `draw` from the
         * rule in `docs/06-runtime.md` §09: the blocks in table order, a condition run on the
         * record, a rising edge copying its fields, an on-block writing its stored values into
         * the record. A condition is a function, and `evaluate` runs one when it is the only
         * output. `memory` is the caller's, one per instance.
         */
        const step = (b: Bytecode, memory: { snaps: number[]; on: boolean[] }, record: number[]) => {
            const base = b.dynamicFields.length + b.usingInputs.length;
            record.push(...memory.snaps);
            b.blocks.forEach((block, i) => {
                // The verifier checks a leaf's read-set against its code, so the condition,
                // run as a leaf, states the slots it reads: its own and those of its callees.
                const reads = new Set<number>();
                const todo = [block.cond];
                const seen = new Set(todo);
                while (todo.length > 0) {
                    const f = b.funcs[todo.pop()!];
                    for (const op of b.code.slice(f.entry, f.entry + f.len)) {
                        if (op.op === 'LoadInput') reads.add(op.index);
                        if (op.op !== 'Call') continue;
                        const callee = b.funcs.findIndex((g) => g.entry === op.target);
                        if (!seen.has(callee)) {
                            seen.add(callee);
                            todo.push(callee);
                        }
                    }
                }
                const condition: Bytecode = {
                    ...b,
                    outputs: [
                        { name: 'c', type: 'field', func: block.cond, reads: [...reads].sort((x, y) => x - y) },
                    ],
                };
                const isOn = evaluate(condition, record).c !== 0;
                if (isOn) {
                    if (!memory.on[i]) {
                        for (const f of block.fields) memory.snaps[f.snap - base] = record[f.slot];
                    }
                    for (const f of block.fields) record[f.snap] = memory.snaps[f.snap - base];
                }
                memory.on[i] = isOn;
            });
        };

        for (const file of files) {
            const b = await build(await readFile(new URL(`../examples/${file}`, import.meta.url), 'utf8'));
            const rand = seeded(20261130);
            const statics = Object.fromEntries(b.usingInputs.map((name) => [name, pooled(rand)]));
            const tail = b.usingInputs.map((name) => Math.fround(statics[name]));
            const instance = init(b, statics);
            const memory = {
                snaps: new Array<number>(b.recordWidth - b.dynamicFields.length - tail.length).fill(0),
                on: new Array<boolean>(b.blocks.length).fill(false),
            };

            let state = Array.from({ length: b.dynamicFields.length }, () => pooled(rand));
            let skips = 0;
            for (let frame = 0; frame < 200; frame++) {
                // Each frame changes a random subset of the slots, and some change none.
                state = state.map((v) => (rand() < 0.5 ? pooled(rand) : v));
                const got = instance.draw(asValues(b.dynamicFields, state));
                // The record `draw` ran on: the state and the statics, stepped for `delta`.
                const record = [...state, ...tail];
                if (b.blocks.length > 0) step(b, memory, record);
                const expected = evaluate(b, record);
                expect(
                    same(got, expected),
                    `${file}, frame ${frame}, state ${inspect(state)}: draw ${inspect(got)}, ` +
                        `evaluate ${inspect(expected)}`,
                ).toBe(true);
                skips += Object.values(instance.stats()).reduce((n, s) => n + s.skips, 0);
            }
            // The sweep must reach the skip path, or it compares nothing but first frames.
            expect(skips, file).toBeGreaterThan(0);
        }
    });
});

// ── a changed leaf reads an unchanged one ──────────────────────────────────────

describe('draw reads stored leaves', () => {
    test('a changed field that reads an unchanged field does not run it', async () => {
        const b = await build('dynamic { s, t }\nout field a = s\nout field b = a + t');
        const instance = init(b, {});
        instance.draw({ s: 1, t: 1 });
        expect(instance.draw({ s: 1, t: 5 })).toEqual({ a: 1, b: 6 });
        // The first frame's read entered `a` once, because a run started by `draw` leaves
        // nothing in the memo. The second frame read the stored value.
        expect(instance.stats()).toEqual({
            a: { runs: 1, skips: 1, calls: 1 },
            b: { runs: 2, skips: 0, calls: 0 },
        });
    });

    test('a changed property that reads an unchanged sibling does not run it', async () => {
        const b = await build('dynamic { s, t }\nobject o = text("o") { a = s, b = a + t }');
        const instance = init(b, {});
        instance.draw({ s: 1, t: 1 });
        expect(instance.draw({ s: 1, t: 5 })).toEqual({ o: { $kind: 0, $args: ['o'], a: 1, b: 6 } });
        expect(instance.stats()).toEqual({
            'o.a': { runs: 1, skips: 1, calls: 1 },
            'o.b': { runs: 2, skips: 0, calls: 0 },
        });
    });

    test('the seeded value equals what a fresh run gives', async () => {
        // A diamond of reads: `d` reads `b` and `c`, and both read `a`, which reads `s`. The
        // sweep over every example (above) runs the same `draw`, with the seed in place.
        const b = await build(`
            dynamic { s, t }
            out field a = s * 2
            out field b = a + t
            out field c = a - t
            out field d = b * c
        `);
        const instance = init(b, {});
        const rand = seeded(20261201);
        let state = [pooled(rand), pooled(rand)];
        // The frames in which `a` was skipped and `d` still ran: the seed carried `a`'s value.
        let carried = 0;
        for (let frame = 0; frame < 200; frame++) {
            state = state.map((v) => (rand() < 0.5 ? pooled(rand) : v));
            const before = instance.stats();
            const got = instance.draw(asValues(b.dynamicFields, state));
            const expected = evaluate(b, state);
            expect(
                same(got, expected),
                `frame ${frame}, state ${inspect(state)}: draw ${inspect(got)}, ` +
                    `evaluate ${inspect(expected)}`,
            ).toBe(true);
            const after = instance.stats();
            if (after.a.skips === before.a.skips + 1 && after.d.runs === before.d.runs + 1) {
                carried++;
            }
        }
        // The sweep must reach the seed path, or it compares nothing but full runs.
        expect(carried).toBeGreaterThan(0);
    });
});

// ── the documentation ───────────────────────────────────────────────────────────

describe('docs', () => {
    /** The handbook's tagged blocks. Each one is a complete program, so a reader can paste it. */
    const handbookBlocks = async (): Promise<string[]> => {
        const text = await readFile(new URL('../docs/02-language.md', import.meta.url), 'utf8');
        return [...text.matchAll(/```moveby-lang\n([\s\S]*?)```/g)].map((m) => m[1]);
    };

    const expectToCompile = async (block: string): Promise<void> => {
        // The handbook's multi-file examples name these files; the test supplies their texts,
        // as a host would. The part is the handbook's own block.
        const part = (await handbookBlocks()).find((b) => b.includes('object board = image(atlas.tree)'));
        const files: Record<string, string> = {
            'fn.moveby': 'let spring x = x * x\nlet lerp a b = a',
            'lib.moveby': 'let ramp a b x = clamp((x - a) / (b - a), 0, 1)',
            'part.moveby': part!,
        };
        const result = await compileSource(block, 'file:///input.moveby', {
            resolve: (path) => files[path.split('/').pop()!],
        });
        if (!result.ok) {
            throw new Error(
                'a docs block did not compile:\n' +
                    block +
                    '\n  ' +
                    result.errors.map((e) => e.message).join('\n  '),
            );
        }
    };

    test('every moveby block in docs/02-language.md compiles', async () => {
        const blocks = await handbookBlocks();
        expect(blocks.length).toBeGreaterThan(5);
        for (const block of blocks) await expectToCompile(block);
    });

    test('every interpolate example in docs/02-language.md compiles', async () => {
        const blocks = (await handbookBlocks()).filter((b) => b.includes('interpolate'));
        // One block that shows both forms, and one for each port from beat-lang.
        expect(blocks).toHaveLength(3);
        for (const block of blocks) await expectToCompile(block);
    });

    test('every % and constant example in docs/02-language.md and docs/08-recipes.md compiles', async () => {
        const recipes = await readFile(new URL('../docs/08-recipes.md', import.meta.url), 'utf8');
        const blocks = [
            ...(await handbookBlocks()),
            ...[...recipes.matchAll(/```moveby-lang\n([\s\S]*?)```/g)].map((m) => m[1]),
        ].filter((b) => /%|\bpi\b|\btau\b/.test(b));
        // Three blocks in the handbook — the remainder, the fold's oscillator, the constants —
        // and the recipe's program in Part 8.
        expect(blocks).toHaveLength(4);
        for (const block of blocks) await expectToCompile(block);
    });

    test('every delta example in docs/02-language.md compiles', async () => {
        const blocks = (await handbookBlocks()).filter((b) => b.includes('delta'));
        // One block: the form's own, in §02.
        expect(blocks).toHaveLength(1);
        for (const block of blocks) await expectToCompile(block);
    });
});

// ── a worked program ────────────────────────────────────────────────────────────

describe('a four-arm piecewise function', () => {
    // The shape this language exists to express: a piecewise function of one state field,
    // with three ascending breakpoints and a transcendental in only one arm.
    const source = `
        dynamic { s }

        // Shared by more than one arm, so it is a named function rather than a repeated term.
        let phase x = 0.6133x - 220.788

        out field ramp =
            if s < 345 then 350.1
            else if s < 360 then 0.9267s + 30.3885
            else if s < 570 then s + 5 - cos(phase(s))
            else 1.2933s - 161.181
    `;

    test('each arm is selected on its own interval', async () => {
        const b = await build(source);
        expect(run(b, [344.99]).ramp).toBeCloseTo(350.1, 4);
        expect(run(b, [350]).ramp).toBeCloseTo(354.7335, 3);
        // Arm 3, the one with the cosine. Measured 404.17508 in f32; real arithmetic gives
        // 404.175083. A tolerance of 5e-4 covers that, and no other arm comes near it:
        // at s = 400 arm 2 gives 401.07 and arm 4 gives 356.14.
        expect(run(b, [400]).ramp).toBeCloseTo(404.1751, 3);
        expect(run(b, [700]).ramp).toBeCloseTo(744.129, 2);
    });

    test('the arms very nearly meet at each breakpoint', async () => {
        // The author tunes the constants so the function is continuous. They meet in real
        // arithmetic, not in f32, so each boundary carries a step of about 1e-4.
        const b = await build(source);
        for (const edge of [345, 360, 570]) {
            const below = run(b, [edge - 0.001]).ramp;
            const above = run(b, [edge + 0.001]).ramp;
            expect(Math.abs(above - below)).toBeLessThan(1e-2);
        }
    });

    test('the transcendental is only reached on its own arm', async () => {
        // Below 345 the program takes four instructions and a Ret, so the cosine in the third
        // arm is never evaluated. That is the whole difference from a branchless blend.
        const b = await build(source);
        const cosAt = b.code.findIndex((o) => o.op === 'Cos');
        expect(cosAt).toBeGreaterThan(0);
        const firstJump = b.code.find((o) => o.op === 'JumpIfFalse');
        expect(firstJump && 'target' in firstJump && firstJump.target).toBeLessThan(cosAt);
    });
});

// ── the fold, stage 5b ──────────────────────────────────────────────────────────
//
// The fold changes code only into code that gives the same bits for every input
// (`.claude/tasks/fold.md`, Decision). So each test here pins a code shape, and the two sweeps
// compare the folded program with the unfolded one value by value.

/** Compile with the fold off: the path a test compares the folded program with. */
async function unfolded(source: string): Promise<Bytecode> {
    const parsed = await parse(source);
    if (!parsed.ok) throw new Error('expected a parse, got:\n  ' + parsed.errors.map((e) => e.message).join('\n  '));
    const result = compile(parsed.ast, { fold: false });
    if (!result.ok) {
        throw new Error('expected a clean compile, got:\n  ' + result.errors.map((e) => e.message).join('\n  '));
    }
    return result.bytecode;
}

const push = (value: number): Op => ({ op: 'Push', value });
const load = (index: number): Op => ({ op: 'LoadInput', index });
const RET: Op = { op: 'Ret' };

/** Every example in `examples/`, by name, sorted. */
async function exampleFiles(): Promise<string[]> {
    return (await readdir(new URL('../examples/', import.meta.url)))
        .filter((f) => f.endsWith('.moveby'))
        .sort();
}

describe('fold: constants', () => {
    test('4 + 3 is one Push', async () => {
        const b = await build('out field value = 4 + 3');
        expect(b.code).toEqual([push(7), RET]);
        expect(run(b).value).toBe(7);
    });

    test('a constant on the left of an input is pushed first: (2 + 3) + x', async () => {
        // Rule 1. A stack machine has no swap, so the 5 must go onto the stack before `x`.
        const b = await build('dynamic { x } out field value = (2 + 3) + x');
        expect(b.code).toEqual([push(5), load(0), { op: 'Add' }, RET]);
        expect(run(b, [1]).value).toBe(6);
    });

    test('a constant above an input folds: x + 2 * 3', async () => {
        // Rule 3. The operation runs, with its one pending operand pushed.
        const b = await build('dynamic { x } out field value = x + 2 * 3');
        expect(b.code).toEqual([load(0), push(6), { op: 'Add' }, RET]);
        expect(run(b, [1]).value).toBe(7);
    });

    test('-(3 - 5) is Push 2', async () => {
        const b = await build('out field value = -(3 - 5)');
        expect(b.code).toEqual([push(2), RET]);
    });

    test('the fold keeps the instruction order: 16777216 + 1 + 1 is 16777216', async () => {
        // `f32` rounds 2^24 + 1 to 2^24 at the first Add. A fold that added from the right
        // would give 16777218.
        const b = await build('out field value = 16777216 + 1 + 1');
        expect(b.code).toEqual([push(16777216), RET]);
    });

    test('-0, NaN and the infinities travel as Push values: 1 / -0, 0 / 0, 1 / 0', async () => {
        // `NUMBER` has no sign, so these values cannot be written as a literal. The fold is
        // the first way they enter a `Push`.
        const negZero = await build('out field value = -0');
        // `toEqual` compares primitives with `Object.is`, so `-0` is not `0` here.
        expect(negZero.code).toEqual([push(-0), RET]);
        expect(Object.is(run(negZero).value, -0)).toBe(true);
        const inv = await build('out field value = 1 / -0');
        expect(inv.code).toEqual([push(-Infinity), RET]);
        const nan = await build('out field value = 0 / 0');
        expect(nan.code).toEqual([push(NaN), RET]);
        expect(Number.isNaN(run(nan).value)).toBe(true);
        const inf = await build('out field value = 1 / 0');
        expect(inf.code).toEqual([push(Infinity), RET]);
        // And the value survives the evaluator: the sign of the zero is the sign of the infinity.
        expect(run(await build('out field value = 1 / -0 + 5')).value).toBe(-Infinity);
    });

    test('a transcendental stays an instruction: sin(0) is Push 0, Sin', async () => {
        // OQ2 (b), owner 2026-11-30: `sin cos sqrt exp ^` are not in the fold's table.
        const sin = await build('out field value = sin(0)');
        expect(sin.code).toEqual([push(0), { op: 'Sin' }, RET]);
        const pow = await build('out field value = 2 ^ 10');
        expect(pow.code).toEqual([push(2), push(10), { op: 'Pow' }, RET]);
        expect(run(pow).value).toBe(1024);
        // A transcendental keeps its operands, and the arithmetic around it still folds. The
        // three constants are flushed in stack order: a stack machine cannot reorder them.
        const both = await build('out field value = 1 + 2 * sin(0)');
        expect(both.code).toEqual([push(1), push(2), push(0), { op: 'Sin' }, { op: 'Mul' }, { op: 'Add' }, RET]);
        expect(run(both).value).toBe(1);
    });

    test('the table of the fold equals the evaluator, bit for bit', () => {
        const buf = new ArrayBuffer(4);
        const bits = new Uint32Array(buf);
        const view = new Float32Array(buf);
        let seed = 20261130;
        const next = (): number => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            bits[0] = seed;
            return view[0];
        };
        const specials = [
            0, -0, NaN, Infinity, -Infinity, 1, -1, 2, -2, 0.5, 1e-45, -1e-45,
            1.1754943508222875e-38, 3.4028234663852886e38, -3.4028234663852886e38, 16777216,
        ].map(Math.fround);
        const random = Array.from({ length: 2000 }, next);
        const finite = specials.filter((v) => Number.isFinite(v));
        const grid = [...specials, ...random];
        // A uniform pick from the grid, for the random tuples.
        let useed = 20261201;
        const pick = (): number => {
            useed = (useed * 1664525 + 1013904223) >>> 0;
            return grid[Math.floor((useed / 4294967296) * grid.length)];
        };

        /** The value `evaluate` gives for one operation on `args`, in stack order. */
        const throughEvaluator = (op: Nullary, args: number[]): number => {
            const code: Op[] = [...args.map((value) => push(value)), { op }, RET];
            const b: Bytecode = {
                code,
                funcs: [{ name: 'v', entry: 0, len: code.length, arity: 0, frame: 0 }],
                recordWidth: 0,
                dynamicFields: [],
                usingInputs: [],
                blocks: [],
                outputs: [{ name: 'v', type: 'field', func: 0, reads: [] }],
            };
            return run(b).v;
        };

        expect(FOLD_OPS).toHaveLength(19);
        for (const op of FOLD_OPS) {
            const spec = foldSpec(op)!;
            // Every combination of the finite specials up to three wide, then random tuples
            // from the whole grid: 20,000 per width. A unary operation also gets the grid itself.
            const tuples: number[][] = [];
            if (spec.pops === 1) for (const a of grid) tuples.push([a]);
            const combos = (width: number, prefix: number[] = []): void => {
                if (width === 0) {
                    tuples.push(prefix);
                    return;
                }
                for (const v of finite) combos(width - 1, [...prefix, v]);
            };
            if (spec.pops === 2) combos(2);
            if (spec.pops === 3) combos(3);
            for (let i = 0; i < 20000; i++) tuples.push(Array.from({ length: spec.pops }, pick));
            for (const args of tuples) {
                const got = spec.f(args);
                const want = throughEvaluator(op, args);
                if (!(Number.isNaN(got) && Number.isNaN(want)) && !Object.is(got, want)) {
                    throw new Error(`${op}(${args.join(', ')}) gives ${got} in the fold, ${want} in the evaluator`);
                }
            }
        }
    });

    test('a jump keeps a forward target: if x > 0 then 1 else 2', async () => {
        const b = await build('dynamic { x } out field value = if x > 0 then 1 else 2');
        expect(b.code).toEqual([
            load(0),
            push(0),
            { op: 'Gt' },
            { op: 'JumpIfFalse', target: 6 },
            push(1),
            { op: 'Jump', target: 7 },
            push(2),
            RET,
        ]);
        b.code.forEach((instr, i) => {
            if (instr.op === 'Jump' || instr.op === 'JumpIfFalse') {
                expect(instr.target).toBeGreaterThan(i);
                expect(instr.target).toBeLessThan(b.code.length);
            }
        });
    });

    test('two arms reach one join at the same height: (2 + 3) * (if x > 0 then 1 else 2)', async () => {
        // Rule 7. Each arm pushes its own constant, so Proof A sees one height on each path.
        const b = await build('dynamic { x } out field y = (2 + 3) * (if x > 0 then 1 else 2)');
        expect(b.code).toEqual([
            push(5),
            load(0),
            push(0),
            { op: 'Gt' },
            { op: 'JumpIfFalse', target: 7 },
            push(1),
            { op: 'Jump', target: 8 },
            push(2),
            { op: 'Mul' },
            RET,
        ]);
        expect(run(b, [1]).y).toBe(5);
        expect(run(b, [-1]).y).toBe(10);
    });

    test('every example gives the same values without the fold, bit for bit', async () => {
        // The gate of commitment 7: both paths over every example. Each frame changes a
        // random subset of the slots, from a pool with both zeros, NaN and the infinities.
        for (const file of await exampleFiles()) {
            const source = await readFile(new URL(`../examples/${file}`, import.meta.url), 'utf8');
            const folded = await build(source);
            const plain = await unfolded(source);
            const rand = seeded(20261130);
            const statics = Object.fromEntries(folded.usingInputs.map((name) => [name, pooled(rand)]));
            const a = init(folded, statics);
            const b = init(plain, statics);
            let state = Array.from({ length: folded.dynamicFields.length }, () => pooled(rand));
            for (let frame = 0; frame < 200; frame++) {
                state = state.map((v) => (rand() < 0.5 ? pooled(rand) : v));
                expect(same(a.draw(asValues(folded.dynamicFields, state)), b.draw(asValues(folded.dynamicFields, state)))).toBe(true);
            }
        }
    });

    test('no example is longer with the fold, and some are shorter', async () => {
        // `delta.moveby` has no constant subexpression: `clock > 1`, `delta time`, `0`. No
        // exact fold can shorten it. The others shrink where they hold a constant.
        const shrunk: string[] = [];
        for (const file of await exampleFiles()) {
            const source = await readFile(new URL(`../examples/${file}`, import.meta.url), 'utf8');
            const folded = (await build(source)).code.length;
            const plain = (await unfolded(source)).code.length;
            expect([file, folded]).toEqual([file, Math.min(folded, plain)]);
            if (folded < plain) shrunk.push(file);
        }
        expect(shrunk.length).toBeGreaterThan(0);
    });
});

/** Every jump of every function is forward, and lands inside its own function. Proof A's rule. */
function expectForwardJumps(b: Bytecode): void {
    for (const f of b.funcs) {
        // The last instruction of a function is its Ret.
        expect(b.code[f.entry + f.len - 1]).toEqual(RET);
        b.code.slice(f.entry, f.entry + f.len).forEach((instr, i) => {
            if (instr.op !== 'Jump' && instr.op !== 'JumpIfFalse') return;
            const target = instr.target - f.entry;
            if (target <= i || target >= f.len) {
                throw new Error(`${f.name}: instruction ${i} jumps to ${target}, outside ${i + 1}..${f.len - 1}`);
            }
        });
    }
}

describe('fold: bindings', () => {
    test('a let of a constant folds into its body: let k = 4 + 3 in k * 2', async () => {
        // Rules 4 and 5. The store and the load leave the code. The slot keeps its place in the
        // frame: `frame` is what Proof B bounds, and it does not change.
        const b = await build('out field y = let k = 4 + 3 in k * 2');
        expect(b.code).toEqual([push(14), RET]);
        expect(b.funcs[0].frame).toBe(1);
        expect(run(b).y).toBe(14);
    });

    test('a let of an input stays: let k = position * 2 in k + 1', async () => {
        const b = await build('dynamic { position } out field y = let k = position * 2 in k + 1');
        expect(b.code).toEqual([
            load(0),
            push(2),
            { op: 'Mul' },
            { op: 'StoreLocal', index: 0 },
            { op: 'LoadLocal', index: 0 },
            push(1),
            { op: 'Add' },
            RET,
        ]);
        expect(run(b, [3]).y).toBe(7);
    });

    test('a constant condition keeps one arm: if 1 > 0 then position else 0', async () => {
        // Rule 6. The comparison folds, the JumpIfFalse and the arm with 0 leave the code.
        const b = await build('dynamic { position } out field y = if 1 > 0 then position else 0');
        expect(b.code).toEqual([load(0), RET]);
        expect(run(b, [7]).y).toBe(7);
    });

    test('a dead arm is not in the code: if 0 > 1 then 1 / 0 else position', async () => {
        // Proof A rejects an instruction that nothing reaches, so the arm leaves. It held a
        // division by zero, which is a value here and not an error, so nothing else changes.
        const b = await build('dynamic { position } out field y = if 0 > 1 then 1 / 0 else position');
        expect(b.code).toEqual([load(0), RET]);
        expect(run(b, [7]).y).toBe(7);
    });

    test('a constant condition folds through nesting and arithmetic', async () => {
        // The join of the inner if has one path, so its constant stays pending across it.
        const b = await build('dynamic { x } out field y = (2 + 3) * (if 1 > 0 then 1 else x)');
        expect(b.code).toEqual([push(5), RET]);
        const nested = await build('dynamic { x } out field y = if 1 > 0 then (if 0 > 1 then 1 else x) else 9');
        expect(nested.code).toEqual([load(0), RET]);
        expect(run(nested, [4]).y).toBe(4);
    });

    test('a WHEN that always holds: WHEN 1 > 0 { y = 5 }', async () => {
        const on = await build('dynamic { x } WHEN 1 > 0 { y = 5 } out field y = x');
        expect(on.code).toEqual([push(5), RET]);
        expect(run(on, [7]).y).toBe(5);
        // A WHEN that never holds leaves the value of its target as it was.
        const off = await build('dynamic { x } WHEN 0 > 1 { y = 5 } out field y = x');
        expect(off.code).toEqual([load(0), RET]);
        expect(run(off, [7]).y).toBe(7);
    });

    test('a constant interpolate is one Push: interpolate 5: 0..10 -> 0..100', async () => {
        // 56 instructions without the fold. Each of the three end-rule tests and the two
        // progress tests folds, each dead arm leaves, and the arithmetic between them folds.
        const b = await build('out field y = interpolate 5: 0..10 -> 0..100');
        expect(b.code).toEqual([push(50), RET]);
        expect((await unfolded('out field y = interpolate 5: 0..10 -> 0..100')).code).toHaveLength(56);
    });

    test('an interpolate with one input keeps its branches', async () => {
        // The bounds are constant, so the `a == b` test of the end rule folds and its arms
        // leave. The `x == a` test stays: it compares the input with a constant. The two progress
        // tests read `u`, which reads `x`: they stay too. 56 instructions without the fold. The
        // `x - a` of the progress is `x - 0`, an identity, so it is one load.
        const b = await build('dynamic { x } out field y = interpolate x: 0..10 -> 0..100');
        expect(b.code).toHaveLength(30);
        expect(b.code.filter((o) => o.op === 'Eq')).toHaveLength(1);
        expect(b.code.filter((o) => o.op === 'JumpIfFalse')).toHaveLength(3);
        expect(b.code.filter((o) => o.op === 'Jump')).toHaveLength(3);
        expect(run(b, [-1]).y).toBe(0);
        expect(run(b, [0]).y).toBe(0);
        expect(run(b, [5]).y).toBe(50);
        expect(run(b, [15]).y).toBe(100);
        expectForwardJumps(b);
    });

    test('a dead arm that uses delta changes no snapshot', async () => {
        // The arm with `delta s` never ran, before the fold or after. The block still turns on
        // at its rising edge, and still reports its snapshot.
        const b = await build('dynamic { s } out field y = 0 WHEN s > 5 { y = if 0 > 1 then delta s else s }');
        const leaf = b.funcs.find((f) => f.name === 'y')!;
        expect(b.code.slice(leaf.entry, leaf.entry + leaf.len)).toEqual([
            load(0),
            push(5),
            { op: 'Gt' },
            { op: 'JumpIfFalse', target: 6 },
            load(0),
            { op: 'Jump', target: 7 },
            push(0),
            RET,
        ]);
        expect(b.blocks).toHaveLength(1);
        const instance = init(b, {});
        expect(instance.draw({ s: 3 }).y).toBe(0);
        expect(instance.snapshots()).toEqual([]);
        expect(instance.draw({ s: 10 }).y).toBe(10);
        expect(instance.snapshots()).toEqual([{ index: 0, values: { s: 10 } }]);
    });

    test('a WHEN condition that always holds is one Push, and the block still steps', async () => {
        const b = await build('dynamic { s } out field y = 0 WHEN 1 > 0 { y = delta s }');
        const cond = b.funcs[b.blocks[0].cond];
        expect(b.code.slice(cond.entry, cond.entry + cond.len)).toEqual([push(1), RET]);
        const instance = init(b, {});
        expect(instance.draw({ s: 3 }).y).toBe(0);
        expect(instance.draw({ s: 8 }).y).toBe(5);
        expectForwardJumps(b);
    });

    test('every jump stays forward and inside its function', async () => {
        for (const file of await exampleFiles()) {
            expectForwardJumps(await build(await readFile(new URL(`../examples/${file}`, import.meta.url), 'utf8')));
        }
    });
});

/** The code of one function of a program. */
function codeOf(b: Bytecode, name: string): Op[] {
    const f = b.funcs.find((x) => x.name === name)!;
    return b.code.slice(f.entry, f.entry + f.len);
}

/** The one call in a function's code. Its callee and its arity are checked, and the callee exists. */
function theCall(b: Bytecode, caller: string, callee: string, arity: number): Op {
    const calls = codeOf(b, caller).filter((o) => o.op === 'Call');
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call.op === 'Call' && call.target).toBe(b.funcs.find((f) => f.name === callee)!.entry);
    expect(call.op === 'Call' && call.arity).toBe(arity);
    return call;
}

describe('fold: calls', () => {
    test('a call with constant arguments folds: let f x = x * 2, then f(3)', async () => {
        // Rule 9. The callee runs through the analysis with 3 in its frame.
        const b = await build('let f x = x * 2\nout field value = f(3)');
        expect(codeOf(b, 'value')).toEqual([push(6), RET]);
        expect(run(b).value).toBe(6);
        // Nothing else calls `f`, so it has no caller left and leaves the layout.
        expect(b.funcs.map((f) => f.name)).toEqual(['value']);
    });

    test('a call of a call: let g x = x + 1, let f x = g(x) * 2, then f(3)', async () => {
        const b = await build('let g x = x + 1\nlet f x = g(x) * 2\nout field value = f(3)');
        expect(codeOf(b, 'value')).toEqual([push(8), RET]);
        expect(run(b).value).toBe(8);
    });

    test('a call with an input argument stays: f(position)', async () => {
        const b = await build('dynamic { position }\nlet f x = x * 2\nout field value = f(position)');
        expect(codeOf(b, 'value')).toEqual([load(0), theCall(b, 'value', 'f', 1), RET]);
        expect(run(b, [5]).value).toBe(10);
    });

    test('a function that reads an input never folds: let f x = x + position, then f(3)', async () => {
        // The callee's run meets a LoadState, so its result is unknown and the call stays.
        const b = await build('dynamic { position }\nlet f x = x + position\nout field value = f(3)');
        expect(codeOf(b, 'value')).toEqual([push(3), theCall(b, 'value', 'f', 1), RET]);
        expect(run(b, [10]).value).toBe(13);
    });

    test('a call with one unknown argument stays: f(3, x)', async () => {
        const b = await build('dynamic { x }\nlet f a b = a * b\nout field value = f(3, x)');
        expect(codeOf(b, 'value')).toEqual([push(3), load(0), theCall(b, 'value', 'f', 2), RET]);
        expect(run(b, [2]).value).toBe(6);
    });

    test('the same function folds at one site and stays at another: f(3) + f(x)', async () => {
        const b = await build('dynamic { x }\nlet f x = x * 2\nout field value = f(3) + f(x)');
        expect(codeOf(b, 'value')).toEqual([push(6), load(0), theCall(b, 'value', 'f', 1), { op: 'Add' }, RET]);
        expect(run(b, [1]).value).toBe(8);
    });

    test('a constant spring keeps its call: interpolate 5: 0..10 -> 0..100 [gentle]', async () => {
        // The bounds fold and `u` is one Push. The helper runs `exp`, `cos` and `sin`, which
        // are not in the fold's table (OQ2 b), so the call stays and gives the same value.
        const source = 'out field y = interpolate 5: 0..10 -> 0..100 [gentle]';
        const b = await build(source);
        expect(codeOf(b, 'y')).toEqual([
            push(100),
            push(-100),
            push(0.5),
            theCall(b, 'y', '$spring_gentle', 1),
            { op: 'Mul' },
            { op: 'Add' },
            RET,
        ]);
        expect(same(run(b).y, run(await unfolded(source)).y)).toBe(true);
        // Past `b` the arm with the spring is dead, and the value is exactly `d` (handbook).
        // The helper then has no caller left, and leaves the layout (phase 5: `fold: dead functions`).
        const past = await build('out field y = interpolate 15: 0..10 -> 0..100 [gentle]');
        expect(codeOf(past, 'y')).toEqual([push(100), RET]);
        expect(past.funcs.map((f) => f.name)).toEqual(['y']);
    });

    test('a constant output folds into its reader', async () => {
        // A leaf with no parameter is a call with no argument. Its run ends in a constant.
        const b = await build('out field k = 4 + 3\nout field y = k * 2');
        expect(codeOf(b, 'k')).toEqual([push(7), RET]);
        expect(codeOf(b, 'y')).toEqual([push(14), RET]);
        expect(run(b)).toEqual({ k: 7, y: 14 });
    });

    test('an output that reads an input is not folded into a reader', async () => {
        const b = await build('dynamic { x }\nout field k = x + 1\nout field y = k * 2');
        expect(codeOf(b, 'y')).toEqual([theCall(b, 'y', 'k', 0), push(2), { op: 'Mul' }, RET]);
        expect(run(b, [3])).toEqual({ k: 4, y: 8 });
    });

    test('a WHEN on an output stops the fold into a reader', async () => {
        // The two arms of the WHEN give different constants, so the join is unknown.
        const b = await build('dynamic { x }\nout field k = 4\nWHEN x > 0 { k = 5 }\nout field y = k + 1');
        expect(codeOf(b, 'y')).toEqual([theCall(b, 'y', 'k', 0), push(1), { op: 'Add' }, RET]);
        expect(run(b, [1])).toEqual({ k: 5, y: 6 });
        expect(run(b, [-1])).toEqual({ k: 4, y: 5 });
    });

    test('a sibling that is constant folds into its reader', async () => {
        const b = await build('object o = thing(1) { a = 4 + 3, b = a * 2 }');
        expect(codeOf(b, 'o.a')).toEqual([push(7), RET]);
        expect(codeOf(b, 'o.b')).toEqual([push(14), RET]);
        expect(run(b).o).toEqual({ $kind: 0, $args: [1], a: 7, b: 14 });
    });

    test('a diamond of constant calls runs each function once', async () => {
        // Each level calls the one below twice. Without a result per callee and arguments, the
        // runs would double per level: 2^24 at the top. The compile stays short.
        const lines = ['let f0 x = x + 1'];
        for (let i = 1; i < 24; i++) lines.push(`let f${i} x = f${i - 1}(x) + f${i - 1}(x)`);
        lines.push('out field value = f23(0)');
        const b = await build(lines.join('\n'));
        expect(codeOf(b, 'value')).toEqual([push(2 ** 23), RET]);
        expect(run(b).value).toBe(8388608);
    });

    test('a long chain of constant calls folds, and only the leaf stays', async () => {
        // §3.5 depth. Each callee run recurses one level into the next, so the depth of the
        // compile is the depth of the call graph. 300 is far past what a program writes.
        const lines = ['let f0 x = x + 1'];
        for (let i = 1; i < 300; i++) lines.push(`let f${i} x = f${i - 1}(x) + 1`);
        lines.push('out field value = f299(0)');
        const b = await build(lines.join('\n'));
        expect(codeOf(b, 'value')).toEqual([push(300), RET]);
        expect(b.funcs.map((f) => f.name)).toEqual(['value']);
        expect(run(b).value).toBe(300);
    });
});

describe('fold: identities', () => {
    // Each identity is exact by IEEE 754. Measured 2026-11-30 on 1,000,020 values: 0
    // mismatches for the five, and `x + 0` differs at one value, `-0`.
    const state = 'dynamic { x } out field v = ';
    const at = (b: Bytecode, x: number): number => run(b, [x]).v;
    // Exact `f32` values: the evaluator rounds a state value through `f32`, so a value that is
    // not one already would differ from itself before any identity applies.
    const exact = [-0, 0, NaN, Infinity, -Infinity, 3.5, 1e-45, 16777216, 1.1754943508222875e-38].map(Math.fround);

    test('x * 1, 1 * x, x / 1 and x - 0 are x, bit for bit', async () => {
        for (const expression of ['x * 1', '1 * x', '1x', 'x / 1', 'x - 0', 'x - -0']) {
            const b = await build(state + expression);
            expect([expression, ...codeOf(b, 'v')]).toEqual([expression, load(0), RET]);
            for (const x of exact) {
                expect([expression, x, Object.is(at(b, x), x)]).toEqual([expression, x, true]);
            }
        }
    });

    test('-(-x) is x, and a third Neg stays', async () => {
        const twice = await build(state + '-(-x)');
        expect(codeOf(twice, 'v')).toEqual([load(0), RET]);
        for (const x of exact) expect([x, Object.is(at(twice, x), x)]).toEqual([x, true]);
        expect(at(twice, -3)).toBe(-3); // the identity: two negations give x back
        const thrice = await build(state + '- - -x');
        expect(codeOf(thrice, 'v')).toEqual([load(0), { op: 'Neg' }, RET]);
        expect(at(thrice, 3)).toBe(-3);
    });

    test('an identity applies to a constant that propagation brought, and folds with constants', async () => {
        const b = await build(state + 'let k = 1 in x * k');
        expect(codeOf(b, 'v')).toEqual([load(0), RET]);
        expect(at(b, 3)).toBe(3);
        // `1 * k` with k unknown: the 1 is dropped before the load, the Mul after it.
        const c = await build(state + 'let k = x * 2 in 1 * k');
        expect(codeOf(c, 'v')).toEqual([load(0), push(2), { op: 'Mul' }, { op: 'StoreLocal', index: 0 }, { op: 'LoadLocal', index: 0 }, RET]);
        expect(at(c, 3)).toBe(6);
        // Constants fold as arithmetic: no identity is needed.
        expect(codeOf(await build(state + '5 * 1'), 'v')).toEqual([push(5), RET]);
        expect(codeOf(await build(state + '0 - 0'), 'v')).toEqual([push(0), RET]);
    });

    test('identities chain: (1 * x) * 1, and x / 1 / 1', async () => {
        expect(codeOf(await build(state + '(1 * x) * 1'), 'v')).toEqual([load(0), RET]);
        expect(codeOf(await build(state + 'x / 1 / 1'), 'v')).toEqual([load(0), RET]);
        expect(codeOf(await build(state + 'x * 1 * 2'), 'v')).toEqual([load(0), push(2), { op: 'Mul' }, RET]);
    });

    test('x + 0, 0 + x, 0 - x, x * 0, x ^ 1 and 1 / x stay as written', async () => {
        // `-0 + 0` is `+0`. `0 - 0` is `+0`, where `Neg 0` is `-0`. `Infinity * 0` is `NaN`.
        // `^` is not in the fold's table at all. `1 / x` stays: the look-ahead of `1 * x` is
        // for the product alone (negative control NC10, 2026-11-30).
        const stays: [string, Op[], number, number][] = [
            ['x + 0', [load(0), push(0), { op: 'Add' }, RET], -0, 0],
            ['0 + x', [push(0), load(0), { op: 'Add' }, RET], -0, 0],
            ['0 - x', [push(0), load(0), { op: 'Sub' }, RET], 0, 0],
            ['x * 0', [load(0), push(0), { op: 'Mul' }, RET], Infinity, NaN],
            ['x ^ 1', [load(0), push(1), { op: 'Pow' }, RET], 3, 3],
            ['1 / x', [push(1), load(0), { op: 'Div' }, RET], 4, 0.25],
        ];
        for (const [expression, code, x, value] of stays) {
            const b = await build(state + expression);
            expect([expression, ...codeOf(b, 'v')]).toEqual([expression, ...code]);
            const got = at(b, x);
            const equal = Number.isNaN(value) ? Number.isNaN(got) : Object.is(got, value);
            expect([expression, equal]).toEqual([expression, true]);
        }
    });

    test('1 * x with a compound x stays: the 1 cannot be dropped under several instructions', async () => {
        // The look-ahead of `1 * x` reaches one push. A sum is more, so the Mul runs.
        const b = await build('dynamic { x, y } out field v = 1 * (x + y)');
        expect(codeOf(b, 'v')).toEqual([push(1), load(0), load(1), { op: 'Add' }, { op: 'Mul' }, RET]);
        expect(run(b, [1, 2]).v).toBe(3);
        const neg = await build(state + '1 * -x');
        expect(codeOf(neg, 'v')).toEqual([push(1), load(0), { op: 'Neg' }, { op: 'Mul' }, RET]);
        expect(at(neg, 3)).toBe(-3);
    });
});

describe('fold: dead functions', () => {
    /** Each Call lands on the entry of a function, and each output and each block names one. */
    function expectClosed(b: Bytecode): void {
        const entries = new Set(b.funcs.map((f) => f.entry));
        for (const instr of b.code) {
            if (instr.op === 'Call') expect(entries.has(instr.target)).toBe(true);
        }
        const named = [
            ...b.outputs.flatMap((o) => (o.type === 'field' ? [o.func] : o.properties.map((p) => p.func))),
            ...b.blocks.map((x) => x.cond),
        ];
        for (const i of named) expect(i >= 0 && i < b.funcs.length).toBe(true);
    }

    test('a let with no caller left leaves the program: let f x = x * 2, then f(3)', async () => {
        const b = await build('let f x = x * 2\nout field value = f(3)');
        expect(b.funcs.map((f) => f.name)).toEqual(['value']);
        expect(run(b).value).toBe(6);
        expectClosed(b);
    });

    test('the spring helper of a constant spring interpolate stays: its call survives', async () => {
        const b = await build('out field y = interpolate 5: 0..10 -> 0..100 [gentle]');
        expect(b.funcs.map((f) => f.name)).toEqual(['y', '$spring_gentle']);
        expectClosed(b);
    });

    test('the spring helper of a dead arm leaves the program', async () => {
        const b = await build('out field y = interpolate 15: 0..10 -> 0..100 [gentle]');
        expect(b.funcs.map((f) => f.name)).toEqual(['y']);
        expect(run(b).y).toBe(100);
    });

    test('a let that one reader still calls stays, and so does the let it calls', async () => {
        // `f` is called with an input by `b`, and `f` calls `g`. The call to `f` from `a` folded.
        const b = await build(
            'dynamic { x }\nlet g x = x + 1\nlet f x = g(x) * 2\nout field a = f(3)\nout field b = f(x)',
        );
        expect(b.funcs.map((f) => f.name)).toEqual(['a', 'b', 'g', 'f']);
        expect(codeOf(b, 'a')).toEqual([push(8), RET]);
        expect(codeOf(b, 'f')).toEqual([
            { op: 'LoadLocal', index: 0 },
            theCall(b, 'f', 'g', 1),
            push(2),
            { op: 'Mul' },
            RET,
        ]);
        expect(run(b, [1])).toEqual({ a: 8, b: 4 });
        expectClosed(b);
    });

    test('a block condition stays, even when it folds to a constant', async () => {
        // The instance runs each block condition once per frame, by its index in the table.
        const b = await build('dynamic { s } out field y = 0 WHEN 1 > 0 { y = delta s }');
        expect(b.funcs.map((f) => f.name)).toEqual(['y', '$when_0']);
        expect(b.blocks.map((x) => x.cond)).toEqual([1]);
        expect(codeOf(b, '$when_0')).toEqual([push(1), RET]);
        expect(init(b, {}).draw({ s: 3 }).y).toBe(0);
        expectClosed(b);
    });

    test('two spring helpers, one in a dead arm: one stays, and the other call still resolves', async () => {
        const b = await build(
            'dynamic { x }\nout field a = interpolate 15: 0..10 -> 0..100 [gentle]\nout field b = interpolate x: 0..10 -> 0..100 [stiff]',
        );
        expect(b.funcs.map((f) => f.name)).toEqual(['a', 'b', '$spring_stiff']);
        expect(codeOf(b, 'b').filter((o) => o.op === 'Call')).toEqual([theCall(b, 'b', '$spring_stiff', 1)]);
        expectForwardJumps(b);
        expectClosed(b);
    });

    test('every example is closed: each Call resolves, and nothing is longer than without the fold', async () => {
        for (const file of await exampleFiles()) {
            const source = await readFile(new URL(`../examples/${file}`, import.meta.url), 'utf8');
            const b = await build(source);
            const plain = await unfolded(source);
            expectClosed(b);
            expectForwardJumps(b);
            expect(b.funcs.length).toBeLessThanOrEqual(plain.funcs.length);
            expect(b.code.length).toBeLessThanOrEqual(plain.code.length);
        }
    });
});

describe('links', () => {
    /** Compile and return the links, from either side of the result. */
    const linksOf = async (source: string): Promise<Link[]> => (await compileSource(source)).links;

    /** A 0-based span: line, first character, one past the last. */
    const at = (line: number, start: number, end: number) => ({
        start: { line, character: start },
        end: { line, character: end },
    });

    test('every resolved name in one program links its read to its declaration', async () => {
        const src = [
            'dynamic { time, k }',
            'using { bias }',
            'let wave a = a + bias',
            'out field y = wave(1) + sin(time) + pi',
            'object bird = text("b") { x = 2, y = x + time }',
            'WHEN time > 1 { bird.y = bird.x + wave(k) }',
        ].join('\n');
        // The units resolve in declaration order — outputs first, then `let` functions —
        // and each unit's WHEN pieces after its body. A call resolves its arguments before
        // its own callee. The WHEN target's two names are a write, not a read, so neither
        // links — the total below pins that.
        expect(await linksOf(src)).toEqual([
            { ref: at(3, 14, 18), kind: 'func', path: 'wave', target: at(2, 4, 8) },
            { ref: at(3, 24, 27), kind: 'builtin', path: 'sin', target: null },
            { ref: at(3, 28, 32), kind: 'input', path: 'time', target: at(0, 10, 14) },
            { ref: at(3, 36, 38), kind: 'constant', path: 'pi', target: null },
            { ref: at(4, 37, 38), kind: 'leaf', path: 'bird.x', target: at(4, 26, 27) },
            { ref: at(4, 41, 45), kind: 'input', path: 'time', target: at(0, 10, 14) },
            { ref: at(5, 5, 9), kind: 'input', path: 'time', target: at(0, 10, 14) },
            { ref: at(5, 25, 29), kind: 'object', path: 'bird', target: at(4, 7, 11) },
            { ref: at(5, 30, 31), kind: 'leaf', path: 'bird.x', target: at(4, 26, 27) },
            { ref: at(5, 39, 40), kind: 'input', path: 'k', target: at(0, 16, 17) },
            { ref: at(5, 34, 38), kind: 'func', path: 'wave', target: at(2, 4, 8) },
            { ref: at(2, 13, 14), kind: 'local', path: 'a', target: at(2, 9, 10) },
            { ref: at(2, 17, 21), kind: 'input', path: 'bias', target: at(1, 8, 12) },
        ]);
    });

    test('one unknown name fails the program, and the names that resolved still link', async () => {
        const result = await compileSource('dynamic { time }\nout field y = time + nope');
        expect(result.ok).toBe(false);
        expect(result.links).toEqual([
            { ref: at(1, 14, 18), kind: 'input', path: 'time', target: at(0, 10, 14) },
        ]);
    });

    test('a fault before the resolve stage links nothing', async () => {
        expect(await linksOf('dynamic { time }')).toEqual([]);
        expect(await linksOf('dynamic { t } dynamic { t }')).toEqual([]);
    });

    test('a parse error links nothing', async () => {
        const result = await compileSource('out field y = )(');
        expect(result.ok).toBe(false);
        expect(result.links).toEqual([]);
    });

    test('a name a JavaScript object inherits links its own declaration in every table', async () => {
        const src = [
            'object constructor = text("c") { valueOf = 1, w = valueOf + 1 }',
            'out field toString = 2',
            'out field y = constructor.valueOf + toString',
        ].join('\n');
        expect(await linksOf(src)).toEqual([
            { ref: at(0, 50, 57), kind: 'leaf', path: 'constructor.valueOf', target: at(0, 33, 40) },
            { ref: at(2, 14, 25), kind: 'object', path: 'constructor', target: at(0, 7, 18) },
            { ref: at(2, 26, 33), kind: 'leaf', path: 'constructor.valueOf', target: at(0, 33, 40) },
            { ref: at(2, 36, 44), kind: 'leaf', path: 'toString', target: at(1, 10, 18) },
        ]);
    });

    test('a cycle fails the program after the resolve stage, and its names still link', async () => {
        const result = await compileSource('let a = b\nlet b = a\nout field y = a');
        expect(result.ok).toBe(false);
        expect(result.links).toEqual([
            { ref: at(2, 14, 15), kind: 'func', path: 'a', target: at(0, 4, 5) },
            { ref: at(0, 8, 9), kind: 'func', path: 'b', target: at(1, 4, 5) },
            { ref: at(1, 8, 9), kind: 'func', path: 'a', target: at(0, 4, 5) },
        ]);
    });

    test('a delta operand links its dynamic input, a spring links its curve, an unknown curve links nothing', async () => {
        const src = [
            'dynamic { s }',
            'out field d = 0',
            'WHEN s > 0 { d = delta s }',
            'out field u = interpolate s: 0..1 -> 0..10 [wobbly]',
            'out field v = interpolate s: 0..1 -> 0..10 [nope]',
        ].join('\n');
        const result = await compileSource(src);
        expect(result.ok).toBe(false);
        // The condition resolves twice: as the piece of `d`, and as the block's own
        // `$when_0`, which the instance runs once per frame.
        expect(result.links).toEqual([
            { ref: at(2, 5, 6), kind: 'input', path: 's', target: at(0, 10, 11) },
            { ref: at(2, 23, 24), kind: 'input', path: 's', target: at(0, 10, 11) },
            { ref: at(3, 26, 27), kind: 'input', path: 's', target: at(0, 10, 11) },
            { ref: at(3, 44, 50), kind: 'curve', path: 'wobbly', target: null },
            { ref: at(4, 26, 27), kind: 'input', path: 's', target: at(0, 10, 11) },
            { ref: at(2, 5, 6), kind: 'input', path: 's', target: at(0, 10, 11) },
        ]);
    });
    test('a sibling beats a dynamic input of the same spelling, and each links its own declaration', async () => {
        const src = 'dynamic { v }\nobject o = text("o") { v = 5, w = v + 1 }\nout field y = v';
        expect(await linksOf(src)).toEqual([
            { ref: at(1, 34, 35), kind: 'leaf', path: 'o.v', target: at(1, 23, 24) },
            { ref: at(2, 14, 15), kind: 'input', path: 'v', target: at(0, 10, 11) },
        ]);
    });

    test('a local beats a dynamic input of the same spelling, and links its binding', async () => {
        const src = 'dynamic { t }\nout field y = let t = 2 in t + t';
        expect(await linksOf(src)).toEqual([
            { ref: at(1, 27, 28), kind: 'local', path: 't', target: at(1, 18, 19) },
            { ref: at(1, 31, 32), kind: 'local', path: 't', target: at(1, 18, 19) },
        ]);
    });

    test('a function used as a value links nothing, and the rest of the program still links', async () => {
        // The fault is in `y`; the resolve stage still walked `g`, whose body links its
        // parameter. Only the faulty read itself has no link.
        expect(await linksOf('let g a = a\nout field y = g')).toEqual([
            { ref: at(0, 10, 11), kind: 'local', path: 'a', target: at(0, 6, 7) },
        ]);
    });

    test('a builtin read bare is an unknown name, and links nothing', async () => {
        expect(await linksOf('out field y = sin')).toEqual([]);
    });

    test('a call with a wrong arity still links the callee', async () => {
        const result = await compileSource('let g a = a\nout field y = g(1, 2)');
        expect(result.ok).toBe(false);
        expect(result.links).toEqual([
            { ref: at(1, 14, 15), kind: 'func', path: 'g', target: at(0, 4, 5) },
            { ref: at(0, 10, 11), kind: 'local', path: 'a', target: at(0, 6, 7) },
        ]);
    });

    test('a dotted read of a missing property still links the object; an undeclared object links nothing', async () => {
        const src = 'object o = text("o") { v = 1 }\nout field y = o.nope';
        const result = await compileSource(src);
        expect(result.ok).toBe(false);
        expect(result.links).toEqual([
            { ref: at(1, 14, 15), kind: 'object', path: 'o', target: at(0, 7, 8) },
        ]);
        expect(await linksOf('out field y = q.nope')).toEqual([]);
    });

    test('a zero-parameter let reads as a value and calls as one, and both spellings link', async () => {
        const src = 'let g = 4\nout field y = g + g()';
        expect(await linksOf(src)).toEqual([
            { ref: at(1, 14, 15), kind: 'func', path: 'g', target: at(0, 4, 5) },
            { ref: at(1, 18, 19), kind: 'func', path: 'g', target: at(0, 4, 5) },
        ]);
    });
});

// ── phase 7 of wasm-backend: the language's math ────────────────────────────────

describe('math: the definition', () => {
    // The four functions are musl's f32 algorithms as one list of operations
    // (`src/math.ts`), the same list the wasm backend encodes. The reference for the
    // values is IEEE 754 arithmetic itself: `Math.*` in f64 over the exact f32 input,
    // rounded once, which the exactness of the algorithm keeps within one ulp.
    const f32 = Math.fround;

    /** The distance between one f32 and its neighbour, as a JS number. */
    function ulp(v: number): number {
        if (Number.isNaN(v)) return NaN;
        if (v === 0) return 2 ** -149; // the smallest f32 subnormal
        const view = new DataView(new ArrayBuffer(4));
        view.setFloat32(0, v);
        const bits = view.getUint32(0);
        const step = bits < 0x800000 ? 1 : -1;
        view.setUint32(0, bits + step);
        return Math.abs(view.getFloat32(0) - v);
    }

    test('sin, cos and exp give a NaN for a NaN and the IEEE value at ±0 and ±Infinity', async () => {
        expect(sinf(NaN)).toBeNaN();
        expect(sinf(Infinity)).toBeNaN();
        expect(sinf(-Infinity)).toBeNaN();
        expect(sinf(0)).toBe(0);
        expect(Object.is(sinf(-0), -0)).toBe(true);
        expect(sinf(Infinity)).toBeNaN();
        expect(cosf(NaN)).toBeNaN();
        expect(cosf(Infinity)).toBeNaN();
        expect(cosf(-Infinity)).toBeNaN();
        expect(cosf(0)).toBe(1);
        expect(Object.is(cosf(-0), 1)).toBe(true);
        expect(expf(NaN)).toBeNaN();
        expect(expf(Infinity)).toBe(Infinity);
        expect(expf(-Infinity)).toBe(0);
        expect(expf(0)).toBe(1);
        expect(Object.is(expf(-0), 1)).toBe(true);
    });

    test('pow of ±1 to NaN or ±Infinity is 1, and every other IEEE special case holds', async () => {
        // The owner's ruling on question 8 (D16).
        for (const base of [1, -1]) {
            for (const power of [NaN, Infinity, -Infinity]) {
                expect(powf(base, power)).toBe(1);
            }
        }
        // The IEEE cases around it.
        expect(powf(NaN, 0)).toBe(1); // NaN^0 is 1
        expect(powf(1, 1)).toBe(1);
        expect(powf(2, Infinity)).toBe(Infinity);
        expect(powf(0.5, Infinity)).toBe(0);
        expect(powf(2, -Infinity)).toBe(0);
        expect(powf(0.5, -Infinity)).toBe(Infinity);
        expect(powf(Infinity, 1)).toBe(Infinity);
        expect(powf(-Infinity, 1)).toBe(-Infinity);
        expect(powf(-Infinity, 2)).toBe(Infinity);
        expect(powf(0, 1)).toBe(0);
        expect(powf(0, -1)).toBe(Infinity);
        expect(powf(-0, -1)).toBe(-Infinity);
        expect(powf(-0, 3)).toBe(-0);
        expect(powf(2, 0)).toBe(1);
        expect(powf(-2, 0)).toBe(1);
        expect(powf(-8, 0.5)).toBeNaN(); // a negative base needs an integer power
        expect(powf(-8, 3)).toBe(-512);
        expect(powf(4, 0.5)).toBe(2);
        // ±1 to a finite power stays exact.
        expect(powf(1, 7.5)).toBe(1);
        expect(powf(-1, 7)).toBe(-1);
        expect(powf(-1, 8)).toBe(1);
    });

    test('each function stays under one unit in the last place, over seeded samples', async () => {
        // Measured on the seed below, 2026-12-01, over 100,000 samples in every binade:
        // sin 0.5009, cos 0.5008, exp 0.5007, pow 0.5019 ulps.
        // The bound here is the one unit the plan states.
        let seed = 0x1234_5678;
        const next = (): number => {
            seed = (seed + 0x6d2b79f5) | 0;
            let t = seed;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        let worst = 0;
        for (let i = 0; i < 100_000; i++) {
            const exponent = Math.floor(next() * 200) - 100;
            const x = f32(f32(Math.pow(2, exponent)) * (1 + 2 * next()));
            for (const [got, want] of [
                [sinf(x), Math.sin(x)],
                [cosf(x), Math.cos(x)],
                [expf(x), Math.exp(x)],
            ] as const) {
                // An exact match, an infinity included, has no error; `Inf - Inf` would be NaN.
                if (got === f32(want) || (Number.isNaN(got) && Number.isNaN(want))) continue;
                const error = Math.abs(got - want) / ulp(f32(want));
                worst = Math.max(worst, error);
            }
            const base = f32(0.5 + next() * 8);
            const power = f32(-8 + next() * 16);
            const got = powf(base, power);
            const want = Math.pow(base, power);
            if (got === f32(want) || (Number.isNaN(got) && Number.isNaN(want))) continue;
            worst = Math.max(worst, Math.abs(got - want) / ulp(f32(want)));
        }
        expect(worst).toBeLessThanOrEqual(1);
        expect(worst).toBeGreaterThan(0.4); // the measurement is real, not vacuous
    }, 30_000); // 4.2 s alone (2026-12-01), near the 5 s default; the gate runs it beside heavier files

    test('each operation of the list gives the bits that IEEE 754 defines, over a grid per operation', async () => {
        // One tiny function per operation, run over a grid, against a reference that
        // writes the same semantics directly: the f64 and f32 arithmetic of ECMA-262,
        // the masked integers, and the bit reinterpretations through a DataView.
        const F64 = new DataView(new ArrayBuffer(8));
        const mask64 = (1n << 64n) - 1n;
        const signed = (v: bigint): bigint => (v >= 1n << 63n ? v - (1n << 64n) : v);
        const inputs: Record<string, (number | bigint)[]> = {
            f64: [0, -0, 1, -1, 0.5, 3.75, -7.5, NaN, Infinity, -Infinity, 1e-300, 1e300],
            f32: [0, -0, 1, -1, 0.5, NaN, Infinity, -Infinity, f32(0.1), 1e-40],
            i32: [0, 1, -1, 0x7fffffff, -0x80000000, 0x12345678, -0x12345678, 31, -31],
            i64: [0n, 1n, -1n & mask64, 0x7fffffffffffffffn, -0x8000000000000000n & mask64, 52n, -52n & mask64, 0xdeadbeefcafebaben],
        };
        const grid = (type: string): (number | bigint)[][] => {
            const values = inputs[type];
            return values.flatMap((a) => values.map((b) => [a, b]));
        };
        const reference = (name: string, a: number | bigint, b?: number | bigint): number | bigint => {
            if (name === 'f64.add') return (a as number) + (b as number);
            if (name === 'f64.sub') return (a as number) - (b as number);
            if (name === 'f64.mul') return (a as number) * (b as number);
            if (name === 'f64.div') return (a as number) / (b as number);
            if (name === 'f64.neg') return -(a as number);
            if (name === 'f64.floor') return Math.floor(a as number);
            if (name === 'f64.trunc') return Math.trunc(a as number);
            if (name === 'f32.add') return f32((a as number) + (b as number));
            if (name === 'f32.sub') return f32((a as number) - (b as number));
            if (name === 'f32.mul') return f32((a as number) * (b as number));
            if (name === 'f32.div') return f32((a as number) / (b as number));
            if (name === 'f32.neg') return -(a as number);
            if (name === 'i32.add') return ((a as number) + (b as number)) | 0;
            if (name === 'i32.sub') return ((a as number) - (b as number)) | 0;
            if (name === 'i32.mul') return Number((BigInt(a as number) * BigInt(b as number)) & 0xffffffffn) | 0;
            if (name === 'i32.and') return (a as number) & (b as number);
            if (name === 'i32.or') return (a as number) | (b as number);
            if (name === 'i32.xor') return (a as number) ^ (b as number);
            if (name === 'i32.shl') return ((a as number) << ((b as number) & 31)) | 0;
            if (name === 'i32.shr_s') return (a as number) >> ((b as number) & 31);
            if (name === 'i32.shr_u') return ((a as number) >>> ((b as number) & 31)) | 0;
            if (name === 'i64.add') return ((a as bigint) + (b as bigint)) & mask64;
            if (name === 'i64.sub') return ((a as bigint) - (b as bigint)) & mask64;
            if (name === 'i64.mul') return ((a as bigint) * (b as bigint)) & mask64;
            if (name === 'i64.and') return (a as bigint) & (b as bigint);
            if (name === 'i64.or') return (a as bigint) | (b as bigint);
            if (name === 'i64.xor') return (a as bigint) ^ (b as bigint);
            if (name === 'i64.shl') return ((a as bigint) << ((b as bigint) & 63n)) & mask64;
            if (name === 'i64.shr_u') return (a as bigint) >> ((b as bigint) & 63n);
            if (name === 'i64.shr_s') return (signed(a as bigint) >> ((b as bigint) & 63n)) & mask64;
            throw new Error(`no reference for ${name}`);
        };
        const names = [
            'f64.add', 'f64.sub', 'f64.mul', 'f64.div', 'f64.neg', 'f64.floor', 'f64.trunc',
            'f32.add', 'f32.sub', 'f32.mul', 'f32.div', 'f32.neg',
            'i32.add', 'i32.sub', 'i32.mul', 'i32.and', 'i32.or', 'i32.xor', 'i32.shl', 'i32.shr_s', 'i32.shr_u',
            'i64.add', 'i64.sub', 'i64.mul', 'i64.and', 'i64.or', 'i64.xor', 'i64.shl', 'i64.shr_s', 'i64.shr_u',
        ] as const;
        for (const name of names) {
            const [family, op] = name.split('.');
            const unary = op === 'neg' || op === 'floor' || op === 'trunc';
            const type = family as MathType;
            const params: MathType[] = unary ? [type] : [type, type];
            // The function is hand-built: the parameters, then the one operation.
            const fn: MathFunction = {
                params,
                result: type,
                locals: params,
                ops: [
                    ...params.map((_, index) => ({ op: 'local.get' as const, index })),
                    { op: 'pure' as const, name: name as MathOpName },
                ],
            };
            const cases = unary
                ? inputs[family].map((a) => [a])
                : grid(family);
            for (const args of cases) {
                const got = runMath(fn, args);
                const want = reference(name, args[0], args[1]);
                expect([name, String(args), String(got)]).toEqual([
                    name,
                    String(args),
                    String(want),
                ]);
            }
        }
        // The conversions and reinterpretations, over the same grids.
        const conversions: [MathOpName, string, string][] = [
            ['f64.promote_f32', 'f32', 'f64'],
            ['f32.demote_f64', 'f64', 'f32'],
            ['i32.trunc_sat_f64_s', 'f64', 'i32'],
            ['i64.trunc_sat_f64_u', 'f64', 'i64'],
            ['f64.convert_i32_s', 'i32', 'f64'],
            ['f64.convert_i32_u', 'i32', 'f64'],
            ['f64.convert_i64_u', 'i64', 'f64'],
            ['i64.extend_i32_u', 'i32', 'i64'],
            ['i64.extend_i32_s', 'i32', 'i64'],
            ['i32.wrap_i64', 'i64', 'i32'],
            ['i32.reinterpret_f32', 'f32', 'i32'],
            ['f32.reinterpret_i32', 'i32', 'f32'],
            ['i64.reinterpret_f64', 'f64', 'i64'],
            ['f64.reinterpret_i64', 'i64', 'f64'],
        ];
        for (const [name, from, to] of conversions) {
            const fn: MathFunction = {
                params: [from as MathType],
                result: to as MathType,
                locals: [from as MathType],
                ops: [{ op: 'local.get', index: 0 }, { op: 'pure', name }],
            };
            for (const value of inputs[from]) {
                const got = runMath(fn, [value]);
                const want = convert(name, value as number | bigint);
                expect([name, String(value), String(got)]).toEqual([
                    name,
                    String(value),
                    String(want),
                ]);
            }
        }
        function convert(name: string, value: number | bigint): number | bigint {
            switch (name) {
                case 'f64.promote_f32': return value;
                case 'f32.demote_f64': return f32(value as number);
                case 'i32.trunc_sat_f64_s': {
                    const v = value as number;
                    if (Number.isNaN(v)) return 0;
                    if (v >= 2147483647) return 2147483647;
                    if (v <= -2147483648) return -2147483648;
                    return Math.trunc(v) | 0;
                }
                case 'i64.trunc_sat_f64_u': {
                    const v = value as number;
                    if (Number.isNaN(v) || v <= 0) return 0n;
                    if (v >= 18446744073709551616) return mask64;
                    return BigInt(Math.trunc(v));
                }
                case 'f64.convert_i32_s': return value;
                case 'f64.convert_i32_u': return (value as number) >>> 0;
                case 'f64.convert_i64_u': return Number(value as bigint);
                case 'i64.extend_i32_u': return BigInt((value as number) >>> 0);
                case 'i64.extend_i32_s': return BigInt(value as number) & mask64;
                case 'i32.wrap_i64': return Number((value as bigint) & 0xffffffffn) | 0;
                case 'i32.reinterpret_f32':
                    F64.setFloat32(0, value as number, true);
                    return F64.getInt32(0, true);
                case 'f32.reinterpret_i32':
                    F64.setInt32(0, value as number, true);
                    return F64.getFloat32(0, true);
                case 'i64.reinterpret_f64':
                    F64.setFloat64(0, value as number, true);
                    return F64.getBigUint64(0, true);
                case 'f64.reinterpret_i64':
                    F64.setBigUint64(0, value as bigint, true);
                    return F64.getFloat64(0, true);
                default: throw new Error(`no reference for ${name}`);
            }
        }
    });

    test('the algorithm calls no Math function but fround, floor, trunc and sqrt', async () => {
        const source = await readFile(new URL('../src/math.ts', import.meta.url), 'utf8');
        const calls = [...source.matchAll(/Math\.(\w+)\(/g)].map((m) => m[1]);
        expect(calls.every((name) => ['fround', 'floor', 'trunc', 'sqrt'].includes(name))).toBe(true);
    });

    test('sin of a huge argument is reduced exactly', async () => {
        // A wrong reduction gives a completely different value; an exact one stays
        // within an ulp of the true sine of the f32 input, computed here in f64.
        const bits = new DataView(new ArrayBuffer(4));
        const fromBits = (b: number): number => {
            bits.setUint32(0, b);
            return bits.getFloat32(0);
        };
        // `test/proofs/rem-pio2-recompute.mjs`: 0x4dc90fdb is the first input of the large
        // path; 0x4fec32ac recomputes once with one more term; 0x57903500 is one of the 28
        // inputs that recompute with two more terms, the largest count.
        const huge = [
            1e30,
            3.4e38,
            f32(Math.pow(2, 28) * Math.PI * 0.5 * 1.0000001), // just past the large path's door
            fromBits(0x4dc90fdb),
            fromBits(0x4fec32ac),
            fromBits(0x57903500),
            4e9,
            1e15,
            f32(Math.PI * 1e8),
        ];
        for (const x of huge) {
            for (const [got, want] of [
                [sinf(f32(x)), Math.sin(f32(x))],
                [cosf(f32(x)), Math.cos(f32(x))],
            ]) {
                expect(Math.abs(got - want) / ulp(f32(want))).toBeLessThanOrEqual(1);
            }
        }
    });
});
