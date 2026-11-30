import { describe, expect, test } from 'vitest';
import { readdir, readFile } from 'node:fs/promises';
import { inspect } from 'node:util';
import {
    compileSource,
    evaluate,
    init,
    InitError,
    type Bytecode,
} from '../src/index.js';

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
    test('a program with no state is a constant function', async () => {
        const b = await build('out field value = 2 + 3 * 4');
        expect(run(b).value).toBe(14);
        expect(b.stateArity).toBe(0);
    });

    test('state fields are read by name and written in declaration order', async () => {
        const b = await build(`
            state { a, b, c }
            out field value = c - a
        `);
        expect(b.stateFields).toEqual(['a', 'b', 'c']);
        expect(run(b, [10, 20, 35]).value).toBe(25);
        // Read by index, in the declared order.
        expect(b.code).toEqual([
            { op: 'LoadState', index: 2 },
            { op: 'LoadState', index: 0 },
            { op: 'Sub' },
            { op: 'Ret' },
        ]);
    });

    test('a state record that is too short is refused', async () => {
        const b = await build('state { x, y }\nout field value = x + y');
        expect(() => run(b, [1])).toThrow(/needs 2/);
    });

    test('the record length is checked before the first instruction, not at a read', async () => {
        // value never reads y, and the call is still refused: the length is a property of the call.
        const b = await build('state { x, y }\nout field value = 7');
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
        const b = await build('out field a = 1\nlet f x = x\nout field b = 2');
        expect(b.outputs).toEqual([
            { name: 'a', type: 'field', func: 0, reads: [] },
            { name: 'b', type: 'field', func: 1, reads: [] },
        ]);
        expect(b.funcs.map((f) => f.name)).toEqual(['a', 'b', 'f']);
        // A leaf takes no parameter: it produces its value from the input record alone.
        expect(b.funcs[0].arity).toBe(0);
        expect(b.funcs[1].arity).toBe(0);
    });

    test('a program with no output is rejected', async () => {
        const errors = await errorsOf('state { s }\nlet f x = x');
        expect(errors.join(' ')).toMatch(/declares no output/);
        expect(errors.join(' ')).toMatch(/out field/);
    });

    test('out and field are reserved words', async () => {
        // Both spellings are grammar keywords, so no declaration, field or read can use them.
        const asLet = await errorsOf('let out = 1\nout field value = out');
        expect(asLet.length).toBeGreaterThan(0);
        const asStateField = await errorsOf('state { field }\nout field value = 1');
        expect(asStateField.length).toBeGreaterThan(0);
        const asOutputName = await errorsOf('out field field = 1');
        expect(asOutputName.length).toBeGreaterThan(0);
    });

    test('an output and a let with one name are rejected', async () => {
        // One top-level namespace: state fields, outputs and `let` functions share it.
        const errors = await errorsOf('let value = 1\nout field value = 2');
        expect(errors.join(' ')).toMatch(/`value` is declared more than once/);
        const vsState = await errorsOf('state { x }\nout field x = 1');
        expect(vsState.join(' ')).toMatch(/`x` is declared more than once/);
    });
});

// ── objects ─────────────────────────────────────────────────────────────────────

describe('objects', () => {
    test('an object returns a record of its properties', async () => {
        const b = await build(`
            static input { tree }
            object tree_1 = tree { x = 1, y = 2, scale = 3 }
            out field base = 0
        `);
        // Every object carries $kind: the static input's value, in every frame.
        expect(run(b, [17])).toEqual({ base: 0, tree_1: { $kind: 17, x: 1, y: 2, scale: 3 } });
        // One leaf per property, named `object.property`, laid out in declaration order.
        expect(b.outputs).toEqual([
            {
                name: 'tree_1',
                type: 'object',
                kind: { type: 'name', slot: 0 },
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
            state { position }
            static input { tree, road_width }
            object tree_1 = tree { x = road_width / 2, y = position + 1 }
        `);
        expect(run(b, [10, 1, 8]).tree_1).toEqual({ $kind: 1, x: 4, y: 11 });
    });

    test('a bare kind must be a declared static input', async () => {
        const errors = await errorsOf('object t = tree { x = 1 }');
        expect(errors[0]).toMatch(/`tree` is not a declared static input/);
        expect(errors[0]).toMatch(/static input/);
    });

    test('a call kind takes literal arguments and is not checked', async () => {
        // `text` is declared nowhere: the language knows no call name. The arguments stay
        // literals, a NUMBER or a STRING.
        const b = await build('object hello = text("HELLO") { x = 0, y = 6 }');
        expect(run(b, []).hello).toEqual({ $kind: 'text', $args: ['HELLO'], x: 0, y: 6 });
        const numeric = await build('object marker = cell(17) { x = 1 }');
        expect(run(numeric, []).marker).toEqual({ $kind: 'cell', $args: [17], x: 1 });
    });

    test('a duplicate property is rejected', async () => {
        const errors = await errorsOf('static input { tree }\nobject t = tree { x = 1, x = 2 }');
        expect(errors).toContain('duplicate property `x` in `t`');
    });

    test('object is a reserved word', async () => {
        const asLet = await errorsOf('let object = 1\nout field value = 1');
        expect(asLet.length).toBeGreaterThan(0);
        const asProperty = await errorsOf('static input { tree }\nobject t = tree { object = 1 }');
        expect(asProperty.length).toBeGreaterThan(0);
    });

    test('an object and a let with one name are rejected', async () => {
        const errors = await errorsOf('let t = 1\nobject t = tree { x = 2 }');
        expect(errors.join(' ')).toMatch(/`t` is declared more than once/);
    });

    test('a let named tree_1_z does not collide with the leaf of tree_1.z', async () => {
        // The ID terminal cannot spell a dot, so no user name can ever collide with a leaf.
        const b = await build(`
            static input { tree }
            let tree_1_z = 5
            object tree_1 = tree { z = tree_1_z() }
        `);
        expect(b.funcs.map((f) => f.name)).toEqual(['tree_1.z', 'tree_1_z']);
        expect(run(b, [1]).tree_1).toEqual({ $kind: 1, z: 5 });
    });
});

// ── reads ───────────────────────────────────────────────────────────────────────

describe('reads', () => {
    test('one object reads another object\'s property', async () => {
        const b = await build(`
            static input { tree }
            object tree_1 = tree { z = 20 }
            object hello = text("HELLO") { z = tree_1.z + 30 }
        `);
        expect(run(b, [1]).tree_1).toEqual({ $kind: 1, z: 20 });
        expect(run(b, [1]).hello).toEqual({ $kind: 'text', $args: ['HELLO'], z: 50 });
        // The read is a plain call to the other leaf.
        const call = b.code.find((o) => o.op === 'Call');
        expect(call).toEqual({
            op: 'Call',
            target: b.funcs.find((f) => f.name === 'tree_1.z')!.entry,
            arity: 0,
            fpDelta: 0,
        });
    });

    test('a field is read by its name', async () => {
        const b = await build('out field base = 2\nout field doubled = base * 2');
        expect(run(b)).toEqual({ base: 2, doubled: 4 });
        // The bare read costs a call to the leaf, and the leaf re-runs per read.
        const call = b.code.find((o) => o.op === 'Call');
        expect(call && 'target' in call && call.target).toBe(
            b.funcs.find((f) => f.name === 'base')!.entry,
        );
    });

    test('a zero-parameter let is read by its name', async () => {
        const b = await build(`
            let spot_z = 20
            object hello = text("HELLO") { z = spot_z + 30 }
        `);
        expect(run(b, []).hello).toEqual({ $kind: 'text', $args: ['HELLO'], z: 50 });
    });

    test('a zero-parameter let can still be called', async () => {
        const b = await build(`
            let spot_z = 20
            object hello = text("HELLO") { z = spot_z() + 30 }
        `);
        expect(run(b, []).hello).toEqual({ $kind: 'text', $args: ['HELLO'], z: 50 });
    });

    test('a read of an unknown property names the object and the property', async () => {
        const unknownObject = await errorsOf(
            'static input { tree }\nobject t = tree { z = tree_9.q + 1 }',
        );
        expect(unknownObject.join(' ')).toMatch(/`tree_9` is not a declared object/);
        expect(unknownObject.join(' ')).toMatch(/`q`/);
        const unknownProperty = await errorsOf(
            'static input { tree }\nobject t = tree { z = t.q + 1 }',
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
        const errors = await errorsOf('static input { tree }\nobject t = tree { x = x + 1 }');
        expect(errors.join(' ')).toMatch(/`t\.x` is recursive \(t\.x → t\.x\)/);
    });

    test('a bare sibling name reads the sibling property', async () => {
        const b = await build(`
            state { x }
            static input { tree }
            object t = tree { x = 3, y = x + 1 }
        `);
        // `x` inside the block is the sibling, not the state field.
        expect(run(b, [99, 1]).t).toEqual({ $kind: 1, x: 3, y: 4 });
    });

    test('a sibling shadows a top-level let of the same name', async () => {
        const b = await build(`
            let height = 10
            static input { tree }
            object t = tree { height = 1, y = height, z = height() }
        `);
        // The bare read takes the sibling; the call still names the function.
        expect(run(b, [1]).t).toEqual({ $kind: 1, height: 1, y: 1, z: 10 });
    });

    test('a local let binding shadows a sibling', async () => {
        // The name is read only inside the `let … in` body, so no binding can leak past it.
        const b = await build(`
            static input { tree }
            object t = tree { x = 2, y = let x = 5 in x }
        `);
        expect(run(b, [1]).t).toEqual({ $kind: 1, x: 2, y: 5 });
    });
});

// ── static inputs ───────────────────────────────────────────────────────────────

describe('static input', () => {
    test('a static input is read like a state field', async () => {
        const b = await build(`
            state { position }
            static input { road_width }
            out field value = position + road_width
        `);
        expect(b.stateFields).toEqual(['position']);
        expect(b.staticInputs).toEqual(['road_width']);
        // The width of the whole input record: state fields first, then static inputs.
        expect(b.stateArity).toBe(2);
        expect(run(b, [3, 4]).value).toBe(7);
        // And through init, with the static bound once and the state supplied per call.
        const instance = init(b, { road_width: 4 });
        expect(instance.draw([3])).toEqual({ value: 7 });
        expect(instance.draw([10])).toEqual({ value: 14 });
    });

    test('a static input takes the slot after the last state field', async () => {
        const b = await build(`
            state { a, b }
            static input { c, d }
            out field value = a + b + c + d
        `);
        expect(b.code).toEqual([
            { op: 'LoadState', index: 0 },
            { op: 'LoadState', index: 1 },
            { op: 'Add' },
            { op: 'LoadState', index: 2 },
            { op: 'Add' },
            { op: 'LoadState', index: 3 },
            { op: 'Add' },
            { op: 'Ret' },
        ]);
        expect(b.stateArity).toBe(4);
    });

    test('init stops on a missing static input and names it', async () => {
        const b = await build(`
            static input { tree, road_width }
            out field value = road_width
        `);
        expect(() => init(b, { tree: 1 })).toThrow(InitError);
        expect(() => init(b, { tree: 1 })).toThrow(/`road_width`/);
        try {
            init(b, { tree: 1 });
        } catch (e) {
            const initError = e as InitError;
            expect(initError.code).toBe('static_input_missing');
            expect(initError.name).toBe('road_width');
        }
    });

    test('init ignores a value the program does not declare', async () => {
        const b = await build(`
            static input { road_width }
            out field value = road_width * 2
        `);
        const instance = init(b, { road_width: 5, nope: 99 });
        expect(instance.draw([]).value).toBe(10);
    });

    test('a static input is rounded to f32 at init', async () => {
        const f32 = Math.fround;
        const b = await build('static input { r }\nout field value = r');
        const instance = init(b, { r: 0.1 });
        expect(instance.draw([]).value).toBe(f32(0.1));
    });

    test('a static input and a state field with one name are rejected', async () => {
        const errors = await errorsOf('state { x }\nstatic input { x }\nout field value = 1');
        expect(errors.join(' ')).toMatch(/`x` is declared more than once/);
    });

    test('static and input are reserved words', async () => {
        const asLet = await errorsOf('let static = 1\nout field value = 1');
        expect(asLet.length).toBeGreaterThan(0);
        const asName = await errorsOf('let input = 1\nout field value = 1');
        expect(asName.length).toBeGreaterThan(0);
        const asOutput = await errorsOf('out field input = 1');
        expect(asOutput.length).toBeGreaterThan(0);
    });
});

// ── WHEN ────────────────────────────────────────────────────────────────────────

describe('when', () => {
    test('a WHEN sets a property while its condition holds', async () => {
        const b = await build(`
            state { position }
            object hello = text("HELLO") { alpha = 0 }
            WHEN position > 20 { hello.alpha = 1 }
        `);
        expect(run(b, [10]).hello.alpha).toBe(0);
        expect(run(b, [30]).hello.alpha).toBe(1);
    });

    test('the rest value applies when the condition is false', async () => {
        const b = await build(`
            state { position }
            object hello = text("HELLO") { alpha = 0 }
            WHEN position > 20 { hello.alpha = 1 }
        `);
        expect(run(b, [-5]).hello.alpha).toBe(0);
    });

    test('a NaN condition counts as true', async () => {
        // JumpIfFalse jumps on 0.0 only. NaN is not 0.0, so the override applies.
        const b = await build(`
            state { position }
            object hello = text("HELLO") { alpha = 0 }
            WHEN 0 / position { hello.alpha = 1 }
        `);
        expect(run(b, [0]).hello.alpha).toBe(1);
    });

    test('the later of two WHEN blocks wins where both hold', async () => {
        const b = await build(`
            state { position }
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
            state { position }
            out field camera_y = 2
            WHEN position > 50 { camera_y = 3 }
        `);
        expect(run(b, [60]).camera_y).toBe(3);
        expect(run(b, [40]).camera_y).toBe(2);
    });

    test('a WHEN on an unknown target is rejected', async () => {
        const unknownObject = await errorsOf(
            'state { p }\nWHEN p > 1 { tree_9.q = 1 }',
        );
        expect(unknownObject.join(' ')).toMatch(/`tree_9` is not a declared object/);
        const unknownProperty = await errorsOf(
            'state { p }\nobject t = text("T") { x = 1 }\nWHEN p > 1 { t.q = 1 }',
        );
        expect(unknownProperty.join(' ')).toMatch(/`t` has no property `q`/);
        const notAnOutput = await errorsOf('state { p }\nWHEN p > 1 { p = 1 }');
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
            static input { tree }
            object t = tree { height = 1, y = 0 }
            WHEN 1 { t.y = height }
        `);
        expect(run(b, [1]).t.y).toBe(10);
        // The sibling would be written dotted.
        const dotted = await build(`
            let height = 10
            static input { tree }
            object t = tree { height = 1, y = 0 }
            WHEN 1 { t.y = t.height }
        `);
        expect(run(dotted, [1]).t.y).toBe(1);
    });

    test('in the same leaf, the rest value still reads the sibling', async () => {
        const b = await build(`
            let height = 10
            static input { tree }
            object t = tree { height = 1, y = height }
            WHEN 0 { t.y = height }
        `);
        // The condition is false, so the rest value applies — and it reads the sibling.
        expect(run(b, [1]).t.y).toBe(1);
    });

    test('a WHEN value and the rest value with one bare name resolve to different targets, and neither is a cycle', async () => {
        // If the rest value's `height` resolved to the top-level let, or the WHEN value's to
        // the sibling, one leaf would read itself and the acyclic stage would reject the
        // program. It compiles, and each read takes its own target.
        const b = await build(`
            let height = 10
            static input { tree }
            object t = tree { height = 1, y = height }
            WHEN 0 { t.y = height }
        `);
        expect(run(b, [1]).t.y).toBe(1);
        const flipped = await build(`
            let height = 10
            static input { tree }
            object t = tree { height = 1, y = height }
            WHEN 1 { t.y = height }
        `);
        expect(run(flipped, [1]).t.y).toBe(10);
    });

    test('a let in a WHEN condition does not reach the rest value', async () => {
        // `u` is a binding of the condition's own scope. If it leaked into the leaf's other
        // expression, the rest value would read it — instead it is an unknown name.
        const errors = await errorsOf(`
            static input { tree }
            object t = tree { y = u }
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
            state { position, time }
            static input { tree, road_width }
            out field value = 1
        `);
        expect(m.state).toEqual(['position', 'time']);
        expect(m.static).toEqual(['tree', 'road_width']);
    });

    test('each output has its type, kind, properties and line', async () => {
        const m = await manifestOf(`
            state { position }
            static input { tree }
            out field camera_y = 2
            object tree_1 = tree { x = 0, y = 0 }
        `);
        expect(m.outputs).toEqual([
            { name: 'camera_y', type: 'field', at: 'scene.moveby:4' },
            {
                name: 'tree_1',
                type: 'object',
                kind: { name: 'tree' },
                properties: ['x', 'y'],
                at: 'scene.moveby:5',
            },
        ]);
    });

    test('a call kind\'s literal arguments appear in the manifest', async () => {
        const m = await manifestOf(`
            object hello = text("HELLO") { x = 0 }
        `);
        expect(m.outputs).toEqual([
            {
                name: 'hello',
                type: 'object',
                kind: { name: 'text', args: ['HELLO'] },
                properties: ['x'],
                at: 'scene.moveby:2',
            },
        ]);
        // The quotes are the STRING terminal's, not the argument's.
        const hello = m.outputs[0] as Extract<typeof m.outputs[0], { type: 'object' }>;
        expect(hello.kind.args?.[0]).toBe('HELLO');
    });
});

// ── the kind entry ──────────────────────────────────────────────────────────────

describe('kind entry', () => {
    test('a name kind\'s $kind is its static input\'s value in every frame', async () => {
        const b = await build(`
            state { position }
            static input { kind_id }
            object t = kind_id { x = 1 }
        `);
        expect(run(b, [0, 17]).t.$kind).toBe(17);
        expect(run(b, [50, 42]).t.$kind).toBe(42);
    });

    test('a call kind\'s $kind is the call name as a string', async () => {
        const b = await build('object hello = text("HELLO") { x = 0 }');
        const frame = run(b, []);
        expect(frame.hello.$kind).toBe('text');
        // And it is in every frame, not just the first.
        expect(run(b, []).hello.$kind).toBe('text');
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

    test('a name kind has no $args', async () => {
        const b = await build(`
            static input { tree }
            object t = tree { x = 1 }
        `);
        expect('$args' in run(b, [1]).t).toBe(false);
    });

    test('$kind as a property name is a parse error', async () => {
        const errors = await errorsOf('static input { tree }\nobject t = tree { $kind = 1 }');
        expect(errors.length).toBeGreaterThan(0);
    });

    test('$args as a property name is a parse error', async () => {
        const errors = await errorsOf('static input { tree }\nobject t = tree { $args = 1 }');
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

    test('the parser groups, and the compiler emits that shape unsimplified', async () => {
        // 2 + 3 * 4 reaches the compiler as 2 + (3 * 4). It is not folded to 14.
        const b = await build('out field value = 2 + 3 * 4');
        expect(b.code).toEqual([
            { op: 'Push', value: 2 },
            { op: 'Push', value: 3 },
            { op: 'Push', value: 4 },
            { op: 'Mul' },
            { op: 'Add' },
            { op: 'Ret' },
        ]);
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
        expect((await build('out field value = -(3 - 5)')).code).toEqual([
            { op: 'Push', value: 3 },
            { op: 'Push', value: 5 },
            { op: 'Sub' },
            { op: 'Neg' },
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
        run(await build('state { a, b }\nout field value = a % b'), [a, b]).value;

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
        expect(run(await build('state { x }\nout field value = 2x % 3'), [4]).value).toBe(2);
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
        // bits taken from the Rust run. The differential harness sweeps the whole example.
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
        const b = await build('state { a, b }\nout field value = a % 1');
        expect(b.code).toEqual([
            { op: 'LoadState', index: 0 },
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
        const b = await build('out field value = pi + tau');
        expect(b.code).toEqual([
            { op: 'Push', value: Math.fround(Math.PI) },
            { op: 'Push', value: Math.fround(2 * Math.PI) },
            { op: 'Add' },
            { op: 'Ret' },
        ]);
        // No leaf and no call: a constant is not a function.
        expect(b.funcs).toHaveLength(1);
        expect(b.code.some((o) => o.op === 'Call')).toBe(false);
    });

    test('pi or tau cannot name a state field, a static input, a field, an object, a property, a function, a parameter or a local', async () => {
        const rule = /is a constant, so it cannot name/;
        // Each site is its own program, so exactly one diagnostic comes back per site.
        expect((await errorsOf('state { pi }\nout field value = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('state { tau }\nout field value = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('static input { pi }\nout field value = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('out field pi = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('out field tau = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('object pi = text("P") { x = 0 }')).join(' ')).toMatch(rule);
        expect((await errorsOf('object t = text("T") { pi = 0 }')).join(' ')).toMatch(rule);
        expect((await errorsOf('object t = text("T") { tau = 0 }')).join(' ')).toMatch(rule);
        expect((await errorsOf('let pi = 1\nout field value = 1')).join(' ')).toMatch(rule);
        expect((await errorsOf('let f tau = tau\nout field value = f(1)')).join(' ')).toMatch(rule);
        expect((await errorsOf('out field value = let pi = 1 in pi')).join(' ')).toMatch(rule);
        // The message names the slot as well as the rule.
        expect((await errorsOf('state { pi }\nout field value = 1')).join(' ')).toMatch(/cannot name a state field/);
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
        const b = await build('out field value = 3(4)');
        expect(b.code).toEqual([
            { op: 'Push', value: 3 },
            { op: 'Push', value: 4 },
            { op: 'Mul' },
            { op: 'Ret' },
        ]);
    });

    test('a number next to a name reads the way it was written down', async () => {
        const juxtaposed = await build('state { x }\nout field value = 0.6133x - 220.788');
        const explicit = await build('state { x }\nout field value = 0.6133 * x - 220.788');
        expect(juxtaposed.code).toEqual(explicit.code);
        expect(run(juxtaposed, [400]).value).toBe(run(explicit, [400]).value);
    });

    test('a juxtaposed pair is one operand of a power', async () => {
        // (2x)^2 = 36 at x = 3, not 2(x^2) = 18
        expect(run(await build('state { x }\nout field value = 2x^2'), [3]).value).toBe(36);
    });

    test('unary minus applies to the whole product', async () => {
        // -(2x), so the Neg comes after the Mul. Both groupings give -6, so read the code.
        expect((await build('state { x }\nout field value = -2x')).code).toEqual([
            { op: 'Push', value: 2 },
            { op: 'LoadState', index: 0 },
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
        expect((await build('out field value = mix(1, 2, 3)')).code).toEqual([
            { op: 'Push', value: 1 },
            { op: 'Push', value: 2 },
            { op: 'Push', value: 3 },
            { op: 'Mix' },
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
            state { s }
            out field value = if s < 10 then 1 else 2
        `);
        expect(run(b, [3]).value).toBe(1);
        expect(run(b, [30]).value).toBe(2);
    });

    test('emits a forward JumpIfFalse over the first arm and a Jump over the second', async () => {
        const b = await build('state { s }\nout field value = if s < 10 then 1 else 2');
        expect(b.code).toEqual([
            { op: 'LoadState', index: 0 },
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
            state { s }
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
            state { s }
            out field value = let u = s / 2 in u * u
        `);
        expect(run(b, [6]).value).toBe(9);
        expect(b.code).toEqual([
            { op: 'LoadState', index: 0 },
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
            state { s }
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
            state { x }
            out field value = let x = 100 in x
        `);
        expect(run(b, [7]).value).toBe(100);
    });

    test('each let gets its own slot, in source order', async () => {
        const b = await build('out field value = let a = 1 in let b = 10 in a - b');
        expect(run(b).value).toBe(-9);
        expect(b.funcs[0].frame).toBe(2);
        const stores = b.code.filter((o) => o.op === 'StoreLocal');
        expect(stores).toEqual([
            { op: 'StoreLocal', index: 0 },
            { op: 'StoreLocal', index: 1 },
        ]);
    });
});

// ── functions ───────────────────────────────────────────────────────────────────

describe('functions', () => {
    test('a direct call passes arguments through the frame', async () => {
        const b = await build(`
            let double a = a * 2
            out field value = double(21)
        `);
        expect(run(b).value).toBe(42);
        const call = b.code.find((o) => o.op === 'Call');
        expect(call).toEqual({
            op: 'Call',
            target: b.funcs.find((f) => f.name === 'double')!.entry,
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
        const b = await build(`
            let twice a = a + a
            out field value = let k = 5 in twice(k)
        `);
        expect(run(b).value).toBe(10);
        const call = b.code.find((o) => o.op === 'Call');
        expect(call && 'fpDelta' in call && call.fpDelta).toBe(1);
    });

    test('a parameter shadows a state field', async () => {
        const b = await build(`
            state { s }
            let f s = s * 2
            out field value = f(10)
        `);
        expect(run(b, [999]).value).toBe(20);
    });

    test('fpDelta is patched after the whole body, so a later let still counts', async () => {
        // The call comes before the `let`, and the `let` sits deep in a branch arm.
        const b = await build(`
            let id a = a
            out field value = id(1) + (if 1 then let k = 2 in k else 0)
        `);
        expect(run(b).value).toBe(3);
        const call = b.code.find((o) => o.op === 'Call');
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
        const b = await build(`
            let f x = if x < 0 then 0 else x
            out field value = f(5) + f(-5)
        `);
        expect(run(b).value).toBe(5);
        const f = b.funcs.find((g) => g.name === 'f')!;
        expect(f.entry).toBeGreaterThan(0);
        for (let i = f.entry; i < f.entry + f.len; i++) {
            const instr = b.code[i];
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
            state { s }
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

describe('import: parsed, not yet followed', () => {
    test('an import declaration parses, and the compiler passes over it', async () => {
        const b = await build('import { f, g } from "lib.moveby"\nout field value = 1');
        expect(run(b).value).toBe(1);
    });

    test('the declaration lists only names, in braces', async () => {
        const errors = await errorsOf('import f from "lib.moveby"\nout field value = 1');
        expect(errors.join(' ')).toMatch(/Expecting token of type '\{'/);
    });

    test('calling an imported function still fails, because nothing loads the file', async () => {
        expect(await errorsOf('import { f } from "lib.moveby"\nout field value = f(1)')).toEqual([
            'unknown function `f`',
        ]);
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

    test('a duplicate state field', async () => {
        const errors = await errorsOf('state { x, x }\nout field value = x');
        expect(errors).toContain('duplicate state field `x`');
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
    build(`state { position } out field y = ${expression}`);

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
            state { position }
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
            state { position }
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
            state { position }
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
            'state { interpolate } out field y = 2',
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
            'state { position } out field y = interpolate position: 0..1 -> 0..1 [gentle] + 5',
        );
        expect(errors.join(' ')).toContain('+');
        const grouped = await overPosition('(interpolate position: 0..1 -> 0..1 [gentle]) + 5');
        expect(yAt(grouped, 1)).toBe(6);
    });

    test('an unknown curve is a diagnostic that lists the known curves', async () => {
        // The last two sit on `Object.prototype`: a plain lookup would find them.
        for (const curve of ['wobly', 'constructor', 'toString', '__proto__']) {
            const errors = await errorsOf(
                `state { position } out field y = interpolate position: 0..1 -> 0..1 [${curve}]`,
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
            state { position }
            out field y = interpolate position: 0..1 -> 0..1 [stiff]
            out field z = (interpolate position: 0..1 -> 0..2 [stiff])
                          + (interpolate position: 0..1 -> 0..3 [gentle])
        `);
        // In the order of the curve table, after every function the author wrote.
        expect(b.funcs.map((f) => f.name)).toEqual(['y', 'z', '$spring_gentle', '$spring_stiff']);
    });

    test('a curve helper is absent from the result and the manifest', async () => {
        const result = await compileSource(
            'state { position } out field y = interpolate position: 0..1 -> 0..1 [wobbly]',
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
            state { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        // The block table: one entry, its condition function, its slot pair.
        expect(b.blocks).toHaveLength(1);
        expect(b.funcs[b.blocks[0].cond].name).toBe('$when_0');
        expect(b.blocks[0].fields).toEqual([{ name: 'time', slot: 0, snap: 1 }]);
        expect(b.stateArity).toBe(2);
        expect(instance.draw([0]).y).toBe(0);
        expect(instance.draw([2]).y).toBe(0); // rising edge: the snapshot is time = 2
        expect(instance.draw([3]).y).toBe(1);
        expect(instance.draw([5]).y).toBe(3);
    });

    test('a falling edge drops the snapshot', async () => {
        const { instance } = await bound(`
            state { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        expect(instance.draw([2]).y).toBe(0); // rising, snapshot 2
        expect(instance.draw([3]).y).toBe(1);
        expect(instance.draw([1]).y).toBe(0); // falling
        // The next true frame is a rising edge again: a fresh snapshot, so delta is 0.
        expect(instance.draw([2]).y).toBe(0);
        expect(instance.draw([3]).y).toBe(1);
    });

    test('a NaN condition is on, and -0 is off', async () => {
        const { instance } = await bound(`
            state { c, t }
            out field y = 0
            WHEN c { y = delta t }
        `);
        expect(instance.draw([NaN, 5]).y).toBe(0); // NaN is true: rising
        expect(instance.draw([NaN, 9]).y).toBe(4);
        expect(instance.draw([-0, 9]).y).toBe(0); // -0 is false: falling
        expect(instance.draw([NaN, 2]).y).toBe(0); // rising again, snapshot 2
        expect(instance.draw([NaN, 4]).y).toBe(2);
    });

    test('delta inside a let … in of a block value is legal', async () => {
        const { instance } = await bound(`
            state { time }
            out field y = 0
            WHEN time > 1 { y = let d = delta time in d * 2 }
        `);
        expect(instance.draw([0]).y).toBe(0);
        expect(instance.draw([2]).y).toBe(0);
        expect(instance.draw([4]).y).toBe(4);
    });

    test('1.5 * delta time and 2delta time are products', async () => {
        const { instance } = await bound(`
            state { time }
            out field a = 0
            out field b = 0
            WHEN time > 1 { a = 1.5 * delta time, b = 2delta time }
        `);
        expect(instance.draw([0])).toEqual({ a: 0, b: 0 });
        expect(instance.draw([5])).toEqual({ a: 0, b: 0 }); // rising: delta is 0
        expect(instance.draw([6])).toEqual({ a: 1.5, b: 2 });
    });

    test('delta tree_1.z is a compiler diagnostic, not a parse error', async () => {
        const errors = await errorsOf(`
            object o = text("o") { v = 1 }
            WHEN 1 { o.v = delta o.v }
        `);
        // The rule text is the compiler's, so the form parsed and the check rejected it.
        expect(errors.join(' ')).toMatch(/`delta` takes a bare state-field name/);
        expect(errors.join(' ')).not.toMatch(/Expecting/);
    });

    test('two blocks keep separate snapshots', async () => {
        const { b, instance } = await bound(`
            state { time }
            out field a = 0
            out field b = 0
            WHEN time > 1 { a = delta time }
            WHEN time > 2 { b = delta time }
        `);
        expect(b.blocks).toHaveLength(2);
        // One slot per pair of block and field; two blocks never share a slot.
        expect(b.blocks[0].fields[0].snap).not.toBe(b.blocks[1].fields[0].snap);
        expect(b.stateArity).toBe(3);
        expect(instance.draw([0])).toEqual({ a: 0, b: 0 });
        expect(instance.draw([2])).toEqual({ a: 0, b: 0 }); // block a rises
        expect(instance.draw([3])).toEqual({ a: 1, b: 0 }); // block b rises
        expect(instance.draw([5])).toEqual({ a: 3, b: 2 });
    });

    test('delta outside a WHEN value is a diagnostic', async () => {
        const placement = /`delta` is only legal in the value of a WHEN block/;
        const asField = await errorsOf('state { t }\nout field y = delta t');
        expect(asField.join(' ')).toMatch(placement);
        const asCondition = await errorsOf('state { t }\nout field y = 0\nWHEN delta t > 1 { y = 2 }');
        expect(asCondition.join(' ')).toMatch(placement);
        const asProperty = await errorsOf(
            'state { t }\nobject o = text("o") { v = delta t }',
        );
        expect(asProperty.join(' ')).toMatch(placement);
        const asFunctionBody = await errorsOf('state { t }\nlet f = delta t\nout field y = f');
        expect(asFunctionBody.join(' ')).toMatch(placement);
    });

    test('delta of a static input, an output or a local is a diagnostic', async () => {
        const rule = /must name a state field/;
        const asStatic = await errorsOf(
            'state { t }\nstatic input { k }\nout field y = 0\nWHEN 1 { y = delta k }',
        );
        expect(asStatic.join(' ')).toMatch(rule);
        expect(asStatic.join(' ')).toMatch(/is a static input/);
        const asOutput = await errorsOf('out field y = 0\nWHEN 1 { y = delta y }');
        expect(asOutput.join(' ')).toMatch(rule);
        const asLocal = await errorsOf(
            'state { t }\nout field y = 0\nWHEN 1 { y = let u = 5 in delta u }',
        );
        expect(asLocal.join(' ')).toMatch(rule);
    });

    test('a let takes delta as an argument', async () => {
        const { instance } = await bound(`
            state { time }
            let walk d = d * 2
            out field y = 0
            WHEN time > 1 { y = walk(delta time) }
        `);
        expect(instance.draw([0]).y).toBe(0);
        expect(instance.draw([2]).y).toBe(0);
        expect(instance.draw([4]).y).toBe(4);
    });

    test('delta is a reserved word', async () => {
        // `delta` is a grammar keyword, like `WHEN` or `interpolate`: the lexer emits it as
        // one everywhere, so a name slot gives a parse diagnostic and a bare read fails to
        // parse for want of the form's operand. DIAG-08 holds the class.
        // Each slot reports the token it expected instead of the keyword.
        for (const [source, message] of [
            ['let delta = 1\nout field y = 2', /Expecting token of type 'ID' but found `delta`/],
            ['state { delta }\nout field y = 1', /Expecting token of type 'ID' but found `delta`/],
            ['static input { delta }\nout field y = 1', /Expecting token of type 'ID' but found `delta`/],
            ['out field delta = 1', /Expecting token of type 'ID' but found `delta`/],
            ['object delta = text("o") { v = 1 }', /Expecting token of type 'ID' but found `delta`/],
            ['object o = text("o") { delta = 1 }', /Expecting token of type 'ID' but found `delta`/],
            ['let f delta = 1\nout field y = f(2)', /Expecting token of type '=' but found `delta`/],
            ['state { t }\nout field y = let delta = 1 in 2', /Expecting token of type 'ID' but found `delta`/],
        ] as const) {
            const errors = await errorsOf(source);
            expect(errors.join(' ')).toMatch(message);
        }
        const asRead = await errorsOf('out field y = delta');
        expect(asRead.join(' ')).toMatch(/Expecting/);
    });

    test('a state array longer than declared does not move a static input', async () => {
        // Defect D8: the record used to append the static values after the whole state
        // array, so one element too many moved every static slot.
        const { instance } = await bound(
            `
            state { s }
            static input { k }
            out field y = k
            out field d = 0
            WHEN s > 0 { d = delta s }
        `,
            { k: 10 },
        );
        expect(instance.draw([1])).toEqual({ y: 10, d: 0 });
        expect(instance.draw([1, 99])).toEqual({ y: 10, d: 0 });
        expect(instance.draw([1, 99, 5])).toEqual({ y: 10, d: 0 });
    });

    test('a program with no delta keeps its bytecode and its record width', async () => {
        const b = await build(`
            state { s }
            static input { k }
            out field y = if s > k then 1 else 2
            WHEN s > 2 { y = 3 }
        `);
        expect(b.blocks).toEqual([]);
        expect(b.stateArity).toBe(2);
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
            state { time }
            out field clock = 0
            out field walk = 0
            WHEN clock > 1 { walk = delta time }
            WHEN time > 1 { clock = delta time }
        `);
        expect(b.blocks.map((e) => b.funcs[e.cond].name)).toEqual(['$when_1', '$when_0']);
        expect(instance.draw([0])).toEqual({ clock: 0, walk: 0 });
        expect(instance.draw([2])).toEqual({ clock: 0, walk: 0 }); // clock rises
        expect(instance.draw([3])).toEqual({ clock: 1, walk: 0 }); // 1 > 1 is false
        expect(instance.draw([4])).toEqual({ clock: 2, walk: 0 }); // walk rises this frame
        expect(instance.draw([5])).toEqual({ clock: 3, walk: 1 });
    });

    test('a chain of three blocks turns on in one frame', async () => {
        // Each condition reads the block before it, and each value carries the +5 offset,
        // so the whole chain passes its threshold in the frame the first block rises: the
        // offset covers the 0 that every `delta` gives on its own rising edge. The table
        // must step c, then b, then a — the reverse of the file order.
        const { b, instance } = await bound(`
            state { time }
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
        expect(instance.draw([0])).toEqual({ a: 0, b: 0, c: 0 });
        expect(instance.draw([2])).toEqual({ a: 5, b: 5, c: 5 }); // all three rise here
        expect(instance.draw([3])).toEqual({ a: 6, b: 6, c: 6 });
        expect(instance.draw([9])).toEqual({ a: 12, b: 12, c: 12 });
    });

    test('a loop between blocks is a recursion diagnostic', async () => {
        // Each block's condition reads the other's target. The dependencies then form a
        // cycle, and because each dependency is also a call edge, stage 3 names it.
        const errors = await errorsOf(`
            state { time }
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
            state { position }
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
        expect(instance.draw([0]).y).toBe(0);
        expect(instance.draw([60]).y).toBe(0);
        expect(instance.draw([70]).y).toBe(10);
    });

    test('a read through a let and through an output gives the warning', async () => {
        const throughLet = await full(`
            state { position }
            out field y = 0
            WHEN let p = position in p > 50 { y = delta position }
        `);
        expect(throughLet.warnings).toHaveLength(1);
        expect(throughLet.warnings[0].message).toMatch(/reads `position`/);

        // The condition reads `z`; `z` reads `position`; the read reaches.
        const throughOutput = await full(`
            state { position }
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
            state { time, other }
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
            state { position }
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
            state { position }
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
            state { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        const instance = init(b, {});
        expect(instance.draw([2]).y).toBe(0); // rising at 2
        expect(instance.draw([5]).y).toBe(3);
        instance.reset();
        expect(instance.draw([5]).y).toBe(0); // rising again, snapshot 5
        expect(instance.draw([6]).y).toBe(1);
    });

    test('snapshots lists only blocks that are on, in file order', async () => {
        // The first block in the file depends on the second, so the table runs the second
        // first. The report follows the file, not the table.
        const b = await build(`
            state { time }
            out field clock = 0
            out field walk = 0
            WHEN clock > 1 { walk = delta time }
            WHEN time > 1 { clock = delta time }
        `);
        expect(b.blocks.map((e) => e.when)).toEqual([1, 0]);
        const instance = init(b, {});
        expect(instance.draw([0])).toEqual({ clock: 0, walk: 0 });
        expect(instance.snapshots()).toEqual([]); // both off
        expect(instance.draw([2])).toEqual({ clock: 0, walk: 0 }); // clock's block rises
        expect(instance.snapshots()).toHaveLength(1);
        expect(instance.snapshots()[0].values).toEqual({ time: 2 });
        expect(instance.draw([4])).toEqual({ clock: 2, walk: 0 }); // walk's block rises
        const both = instance.snapshots();
        expect(both).toHaveLength(2);
        // File order: the walk's block (line 5) before the clock's (line 6).
        expect(both[0].at.endsWith(':5')).toBe(true);
        expect(both[1].at.endsWith(':6')).toBe(true);
        expect(both[0].values).toEqual({ time: 4 });
        expect(both[1].values).toEqual({ time: 2 });
    });

    test('snapshots is empty before the first draw and after reset', async () => {
        const b = await build(`
            state { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        const instance = init(b, {});
        expect(instance.snapshots()).toEqual([]);
        instance.draw([2]);
        expect(instance.snapshots()).toHaveLength(1);
        instance.reset();
        expect(instance.snapshots()).toEqual([]);
    });

    test('a write to the returned copy does not change a snapshot', async () => {
        const b = await build(`
            state { time }
            out field y = 0
            WHEN time > 1 { y = delta time }
        `);
        const instance = init(b, {});
        instance.draw([2]);
        const copy = instance.snapshots();
        copy[0].values.time = 999;
        copy[0].at = 'mutated';
        copy.push({ at: 'x', values: {} });
        expect(instance.snapshots()[0].values).toEqual({ time: 2 });
        expect(instance.snapshots()).toHaveLength(1);
        // And the frame still reads the real snapshot.
        expect(instance.draw([3]).y).toBe(1);
    });

    test('two blocks on one line give two entries', async () => {
        const b = await build(
            'state { time }\nout field a = 0\nout field b = 0\nWHEN time > 1 { a = delta time } WHEN time > 2 { b = delta time }',
        );
        expect(b.blocks[0].at).toBe(b.blocks[1].at);
        const instance = init(b, {});
        instance.draw([0]);
        instance.draw([3]); // both rise here
        const entries = instance.snapshots();
        expect(entries).toHaveLength(2);
        expect(entries[0].at).toBe(entries[1].at);
        expect(entries[0].values).toEqual({ time: 3 });
        expect(entries[1].values).toEqual({ time: 3 });
    });

    test('a field named __proto__ is an own key in values', async () => {
        const b = await build(`
            state { __proto__, other }
            out field y = 0
            WHEN other > 0 { y = delta __proto__ }
        `);
        const instance = init(b, {});
        instance.draw([7, 1]); // rising: the snapshot takes 7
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
            state { a, b }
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
            state { a, b }
            out field y = a
            WHEN b > 0 { y = a + 100 }
        `);
        // Both values name `a` only. The slot of `b` comes from the condition.
        expect(readsOf(b)).toEqual([[0, 1]]);
    });

    test('a slot read only in an untaken arm is in the set', async () => {
        const b = await build(`
            state { a, b }
            out field y = if a > 0 then 1 else b
        `);
        // At this state the run reads no `b`. The set is a fact of the code, not of the run.
        expect(run(b, [1, 2]).y).toBe(1);
        expect(readsOf(b)).toEqual([[0, 1]]);
    });

    test('a leaf that reads no input has an empty set', async () => {
        const b = await build('state { s }\nout field y = 2 + 3 * 4');
        expect(readsOf(b)).toEqual([[]]);
    });

    test('a static input is a slot like a state field', async () => {
        const b = await build('state { s }\nstatic input { k, m }\nout field y = m + s');
        // The static inputs sit in the slots after the state fields, in declaration order.
        expect(readsOf(b)).toEqual([[0, 2]]);
    });

    test('a spring helper adds no slot', async () => {
        const b = await build('state { x }\nout field y = interpolate x: 0..1 -> 0..100 [wobbly]');
        // The helper reads its own parameter, and the record not at all.
        expect(readsOf(b)).toEqual([[0]]);
    });

    test('the slots are in ascending order, each once', async () => {
        const b = await build('state { a, b, c }\nout field y = c + a + c');
        expect(readsOf(b)).toEqual([[0, 2]]);
    });
});

// ── the leaf cache of an instance ──────────────────────────────────────────────

describe('draw skips unchanged leaves', () => {
    test('the first frame runs every leaf', async () => {
        const b = await build('state { a, b }\nout field x = a\nout field y = b');
        const instance = init(b, {});
        instance.draw([1, 2]);
        expect(instance.stats()).toEqual({
            x: { runs: 1, skips: 0, calls: 0 },
            y: { runs: 1, skips: 0, calls: 0 },
        });
    });

    test('a frame with the same input runs no leaf and gives the same record', async () => {
        const b = await build(`
            state { a, b }
            static input { k }
            out field x = a + k
            object o = text("o") { v = b }
        `);
        const instance = init(b, { k: 10 });
        const first = instance.draw([1, 2]);
        const again = instance.draw([1, 2]);
        expect(again).toEqual(first);
        expect(instance.stats()).toEqual({
            x: { runs: 1, skips: 1, calls: 0 },
            'o.v': { runs: 1, skips: 1, calls: 0 },
        });
    });

    test('a change in one slot runs only the leaves that read it', async () => {
        // The leaves read no other leaf, so the test is about the slots alone.
        const b = await build(`
            state { a, b }
            out field x = a * 10
            out field y = b * 10
            out field z = a + b
        `);
        const instance = init(b, {});
        instance.draw([1, 2]);
        expect(instance.draw([1, 5])).toEqual({ x: 10, y: 50, z: 6 });
        expect(instance.stats()).toEqual({
            x: { runs: 1, skips: 1, calls: 0 },
            y: { runs: 2, skips: 0, calls: 0 },
            z: { runs: 2, skips: 0, calls: 0 },
        });
    });

    test('a host that mutates one state array in place between draws gets the new value', async () => {
        const b = await build('state { a }\nout field x = a');
        const instance = init(b, {});
        const state = [1];
        instance.draw(state);
        state[0] = 3;
        expect(instance.draw(state).x).toBe(3);
        expect(instance.stats().x).toEqual({ runs: 2, skips: 0, calls: 0 });
    });

    test('+0 to -0 is a change; NaN to NaN is not', async () => {
        const b = await build('state { s }\nout field inv = 1 / s');
        const instance = init(b, {});
        expect(instance.draw([0]).inv).toBe(Infinity);
        expect(instance.draw([-0]).inv).toBe(-Infinity);
        expect(instance.draw([NaN]).inv).toBeNaN();
        expect(instance.draw([NaN]).inv).toBeNaN();
        expect(instance.stats().inv).toEqual({ runs: 3, skips: 1, calls: 0 });
    });

    test('a short state still throws, also after a cached frame, and changes no count', async () => {
        const b = await build('state { a, b }\nout field y = a + b');
        const instance = init(b, {});
        expect(() => instance.draw([1])).toThrow(/needs 2/);
        expect(instance.stats().y).toEqual({ runs: 0, skips: 0, calls: 0 });
        instance.draw([1, 2]);
        expect(() => instance.draw([1])).toThrow(/needs 2/);
        expect(instance.stats().y).toEqual({ runs: 1, skips: 0, calls: 0 });
        // The refused frame is not "the frame before": the next full frame compares with the
        // last full one.
        instance.draw([1, 2]);
        expect(instance.stats().y).toEqual({ runs: 1, skips: 1, calls: 0 });
    });

    test('stats gives a fresh copy that a later draw does not change', async () => {
        const b = await build('state { a }\nout field x = a');
        const instance = init(b, {});
        instance.draw([1]);
        const before = instance.stats();
        instance.draw([2]);
        expect(before).toEqual({ x: { runs: 1, skips: 0, calls: 0 } });
        expect(instance.stats()).toEqual({ x: { runs: 2, skips: 0, calls: 0 } });
        expect(instance.stats()).not.toBe(instance.stats());
    });

    test('a call from another leaf adds to calls, not to runs', async () => {
        const b = await build('state { s }\nout field a = s\nout field b = a + 1');
        const instance = init(b, {});
        expect(instance.draw([1])).toEqual({ a: 1, b: 2 });
        // `draw` ran `a` once. `b` then read it through a `Call` that found nothing in the
        // memo, because a run started by `draw` leaves nothing there.
        expect(instance.stats()).toEqual({
            a: { runs: 1, skips: 0, calls: 1 },
            b: { runs: 1, skips: 0, calls: 0 },
        });
    });

    test('each frame is a fresh record; mutating one changes no later frame', async () => {
        const b = await build('state { s }\nobject o = text("o") { v = s }');
        const instance = init(b, {});
        const first: any = instance.draw([1]);
        first.o.v = 99;
        first.o.$args.push('x');
        const again = instance.draw([1]);
        expect(again).toEqual({ o: { $kind: 'text', $args: ['o'], v: 1 } });
        expect(again.o).not.toBe(first.o);
    });

    test('a host value that differs only below f32 precision runs the leaf again', async () => {
        // The change test reads the record as the host wrote it. Two values with one `f32`
        // look changed, so the leaf runs again and gives the same value. Safe, never stale.
        const b = await build('state { s }\nout field y = s');
        const instance = init(b, {});
        const first = Math.fround(0.1);
        instance.draw([first]);
        expect(instance.draw([first + 1e-12]).y).toBe(first);
        expect(instance.stats().y).toEqual({ runs: 2, skips: 0, calls: 0 });
    });

    test('an extra state value that changes runs nothing', async () => {
        // `draw` takes exactly the declared fields (D8), so a value beyond them is not compared.
        const b = await build('state { a }\nout field x = a');
        const instance = init(b, {});
        instance.draw([1, 9]);
        expect(instance.draw([1, 7]).x).toBe(1);
        expect(instance.stats().x).toEqual({ runs: 1, skips: 1, calls: 0 });
    });

    test('a short state in a delta program is refused and leaves the instance as it was', async () => {
        // Defect D18. The step's write used to grow a short record to full width, so the frame
        // was not refused, and it stored a wrong snapshot. The length is now checked first.
        const b = await build(`
            state { time, a }
            out field y = 0
            WHEN time > 1 { y = delta a }
        `);
        const instance = init(b, {});
        expect(instance.draw([5, 7]).y).toBe(0); // the rising edge, at a = 7
        expect(() => instance.draw([5])).toThrow(/needs 3/);
        expect(instance.snapshots().map((entry) => entry.values)).toEqual([{ a: 7 }]);
        expect(instance.stats().y).toEqual({ runs: 1, skips: 0, calls: 0 });
        expect(instance.draw([5, 9]).y).toBe(2); // 9 - 7: the snapshot taken before
    });

    test('after reset, each frame equals the frame of a fresh instance', async () => {
        // The cache stays across `reset()`. It is keyed on the record, so it stays right: the
        // step rewrites the snapshot slots, and a leaf that reads one runs again.
        const b = await build('state { time }\nout field y = 0\nWHEN time > 1 { y = delta time }');
        const instance = init(b, {});
        instance.draw([2]);
        instance.draw([5]);
        instance.reset();
        const fresh = init(b, {});
        for (const time of [5, 6, 0, 3]) {
            expect(instance.draw([time])).toEqual(fresh.draw([time]));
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
            const base = b.stateFields.length + b.staticInputs.length;
            record.push(...memory.snaps);
            b.blocks.forEach((block, i) => {
                const condition: Bytecode = {
                    ...b,
                    outputs: [{ name: 'c', type: 'field', func: block.cond, reads: [] }],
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
            const statics = Object.fromEntries(b.staticInputs.map((name) => [name, pooled(rand)]));
            const tail = b.staticInputs.map((name) => Math.fround(statics[name]));
            const instance = init(b, statics);
            const memory = {
                snaps: new Array<number>(b.stateArity - b.stateFields.length - tail.length).fill(0),
                on: new Array<boolean>(b.blocks.length).fill(false),
            };

            let state = Array.from({ length: b.stateFields.length }, () => pooled(rand));
            let skips = 0;
            for (let frame = 0; frame < 200; frame++) {
                // Each frame changes a random subset of the slots, and some change none.
                state = state.map((v) => (rand() < 0.5 ? pooled(rand) : v));
                const got = instance.draw(state);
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
        const b = await build('state { s, t }\nout field a = s\nout field b = a + t');
        const instance = init(b, {});
        instance.draw([1, 1]);
        expect(instance.draw([1, 5])).toEqual({ a: 1, b: 6 });
        // The first frame's read entered `a` once, because a run started by `draw` leaves
        // nothing in the memo. The second frame read the stored value.
        expect(instance.stats()).toEqual({
            a: { runs: 1, skips: 1, calls: 1 },
            b: { runs: 2, skips: 0, calls: 0 },
        });
    });

    test('a changed property that reads an unchanged sibling does not run it', async () => {
        const b = await build('state { s, t }\nobject o = text("o") { a = s, b = a + t }');
        const instance = init(b, {});
        instance.draw([1, 1]);
        expect(instance.draw([1, 5])).toEqual({ o: { $kind: 'text', $args: ['o'], a: 1, b: 6 } });
        expect(instance.stats()).toEqual({
            'o.a': { runs: 1, skips: 1, calls: 1 },
            'o.b': { runs: 2, skips: 0, calls: 0 },
        });
    });

    test('the seeded value equals what a fresh run gives', async () => {
        // A diamond of reads: `d` reads `b` and `c`, and both read `a`, which reads `s`. The
        // sweep over every example (above) runs the same `draw`, with the seed in place.
        const b = await build(`
            state { s, t }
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
            const got = instance.draw(state);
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
        const result = await compileSource(block);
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
        state { s }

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
