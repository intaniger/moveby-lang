// The wasm backend: one module per program, tested against the interpreter.
//
// The oracle for a program with no `delta` is `evaluate`, which skips nothing. A program
// with `delta` runs against a fresh `init(…).draw` that gets the same state sequence. Every
// state in a test has exactly the declared width, and every frame compares with the same
// keys, the same bits, or both NaN (vitest's `toEqual` uses `Object.is`, so `+0` and `-0`
// differ and NaN equals NaN — exactly the rule the plan states).
//
// The three reasons exact equality holds here:
//   1. one `f64` operation and one rounding give the correctly rounded `f32` for
//      `+ − × ÷ √` on `f32` inputs (Figueroa 1995), and WebAssembly computes the same
//      operations in `f32` directly;
//   2. `sin`, `cos`, `exp` and `pow` run one list of steps from `src/math.ts` on both
//      sides, with only exact operations;
//   3. a NaN payload is not deterministic in WebAssembly, so any NaN equals any NaN.

import { describe, expect, test } from 'vitest';
import { readFile } from 'node:fs/promises';
import {
    compile,
    compileSource,
    decodeHostTable,
    DrawError,
    encodeHostTable,
    evaluate,
    hostTableOf,
    init,
    InitError,
    loadWasm,
    parse,
    toWasm,
    type Bytecode,
    type ObjectRecord,
    type Op,
    type UsingValues,
} from '../src/index.js';
import { mathModule, MODF, stackify } from '../src/wasm.js';
import {
    COSF,
    EXPF,
    MATH_REGIONS,
    POWF,
    runMath,
    SINF,
    type MathFunction,
    type MathOpName,
    type MathType,
} from '../src/math.js';

/** Compile a source string, with the fold on or off, and demand success. */
async function compileOf(text: string, fold = true): Promise<Bytecode> {
    const parsed = await parse(text);
    if (!parsed.ok) throw new Error(parsed.errors.map((e) => e.message).join('; '));
    const result = compile(parsed.ast, { fold });
    if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
    return result.bytecode;
}

/** The module bytes of one program; a refusal here is a fault in the translation. */
function bytesOf(bytecode: Bytecode): Uint8Array {
    const result = toWasm(bytecode);
    if (!result.ok) throw new Error(result.diagnostic.message);
    return result.bytes;
}

/** The instance of one compiled program, through the module. */
function instanceOf(bytecode: Bytecode, statics: UsingValues = {}) {
    return loadWasm(bytesOf(bytecode)).init(statics);
}

/** The nested values object a `draw` call takes, from one flat sweep row. */
function asValuesKeys(names: readonly string[], state: readonly number[]): any {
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
}

/** The number one dotted path names in the host's nested object, by own keys. */
function readAt(values: UsingValues, path: string): number {
    let at: unknown = values;
    for (const segment of path.split('.')) {
        if (at === null || typeof at !== 'object') throw new Error(`no value at \`${path}\``);
        const level = at as Record<string, unknown>;
        if (!Object.hasOwn(level, segment)) throw new Error(`no value at \`${path}\``);
        at = level[segment];
    }
    return at as number;
}

/**
 * Draw every state through the module and through the oracle, and compare each frame.
 * With `delta`, the oracle is a fresh `init` instance that sees the same sequence.
 * `states` are flat rows: one value per declared dynamic leaf, in wire order.
 */
async function agree(
    source: string,
    statics: UsingValues,
    states: number[][],
    fold = true,
): Promise<void> {
    const bytecode = await compileOf(source, fold);
    const instance = instanceOf(bytecode, statics);
    const values = (state: readonly number[]) => asValuesKeys(bytecode.dynamicFields, state);
    if (bytecode.blocks.length > 0) {
        const oracle = init(bytecode, statics);
        for (const state of states) {
            expect(instance.draw(values(state))).toEqual(oracle.draw(values(state)));
        }
    } else {
        const tail = bytecode.usingInputs.map((name) => readAt(statics, name));
        for (const state of states) {
            expect(instance.draw(values(state))).toEqual(
                evaluate(bytecode, [...state, ...tail]),
            );
        }
    }
}

const EXAMPLES = [
    'delta',
    'interpolate',
    'oscillate',
    'projectile',
    'ramp',
    'scene',
] as const;

/** Parse a table cell as the value the steps send: NaN, the infinities, or a number. */
function cellOf(cell: string): number {
    const text = cell.trim();
    if (text === 'NaN') return NaN;
    if (text === 'Infinity') return Infinity;
    if (text === '-Infinity') return -Infinity;
    return Number(text);
}

/**
 * Every scenario program of a feature file, with its frame sequence, the outlines
 * substituted. The vocabulary's frame steps have one shape, so the walk is a small regex
 * scan over the file's own text.
 */
async function featureCases(file: string): Promise<{ program: string; states: number[][] }[]> {
    const text = await readFile(new URL(`../e2e/features/${file}`, import.meta.url), 'utf8');
    const lines = text.split('\n');

    /** The first docstring after `from`, or `undefined`. */
    const docstring = (from: number): string | undefined => {
        const open = lines.findIndex((line, i) => i >= from && line.includes('"""'));
        if (open === -1) return undefined;
        const close = lines.findIndex((line, i) => i > open && line.includes('"""'));
        return lines.slice(open + 1, close).join('\n');
    };

    const backgroundAt = lines.findIndex((line) => line.startsWith('  Background:'));
    const background = backgroundAt === -1 ? undefined : docstring(backgroundAt);

    const cases: { program: string; states: number[][] }[] = [];
    /** One scenario's program and frames, read from its own text. */
    const read = (body: string): { program: string; states: number[][] } => {
        const bodyLines = body.split('\n');
        const open = bodyLines.findIndex((line) => line.includes('"""'));
        const close = open === -1 ? -1 : bodyLines.findIndex((line, i) => i > open && line.includes('"""'));
        const program = open === -1 ? background : bodyLines.slice(open + 1, close).join('\n');
        const states: number[][] = [];
        for (let i = 0; i < bodyLines.length; i++) {
            const frame = bodyLines[i].match(
                /^\s*(?:When|And) frame "(?:[^"]+)" is drawn( with dynamic:)?$/,
            );
            if (!frame) continue;
            if (frame[1] === undefined) {
                states.push([]);
                continue;
            }
            // The table under the step: a header row, then one row per frame.
            let row = i + 1;
            const first = row < bodyLines.length && bodyLines[row].startsWith('      |');
            if (!first) continue;
            row++; // the header
            while (row < bodyLines.length && bodyLines[row].startsWith('      |')) {
                const cells = bodyLines[row].split('|').slice(1, -1);
                states.push(cells.map(cellOf));
                row++;
            }
            i = row - 1;
        }
        return { program: program ?? '', states };
    };

    const starts = lines
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => line.startsWith('  Scenario:') || line.startsWith('  Scenario Outline:'));
    for (const { i: start, line } of starts) {
        const next = starts.find(({ i }) => i > start);
        const end = next ? next.i : lines.length;
        const body = lines.slice(start, end).join('\n');
        if (line.includes('Scenario Outline:')) {
            // Substitute each Examples row into the whole body, then read it.
            const examplesAt = lines.findIndex((l, j) => j >= start && j < end && l.startsWith('    Examples:'));
            const rows: string[][] = [];
            let row = examplesAt + 1;
            while (row < end && lines[row].startsWith('      |')) {
                rows.push(lines[row].split('|').slice(1, -1).map((c) => c.trim()));
                row++;
            }
            const header = rows.shift() ?? [];
            for (const values of rows) {
                let substituted = body;
                header.forEach((name, column) => {
                    substituted = substituted.replaceAll(`<${name}>`, values[column]);
                });
                cases.push(read(substituted));
            }
        } else {
            cases.push(read(body));
        }
    }
    return cases;
}

/** Deterministic `f32`-exact states, so both sides see the same bits. */
function seededStates(count: number, width: number, min: number, max: number): number[][] {
    let seed = 0x12345678;
    const next = (): number => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const f32r = Math.fround;
    return Array.from({ length: count }, () =>
        Array.from({ length: width }, () => f32r(min + (max - min) * next())),
    );
}

/** A minimal module with a custom section the reader will meet. */
function moduleWithSection(name: string, payload: number[]): Uint8Array {
    const nameBytes = new TextEncoder().encode(name);
    const bytes = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
    // The custom section: the name is length-prefixed, then the payload follows.
    const body = [nameBytes.length, ...nameBytes, ...payload];
    bytes.push(0x00, body.length, ...body);
    return new Uint8Array(bytes);
}

// ── phase 1: a field program draws through wasm ─────────────────────────────────

describe('wasm: fields and arithmetic', () => {
    test('a constant field draws its record', async () => {
        await agree('out field y = 2 + 3 * 4', {}, []);
        const instance = instanceOf(await compileOf('out field y = 2 + 3 * 4'));
        expect(instance.draw({})).toEqual({ y: 14 });
    });

    test('arithmetic agrees bit for bit with evaluate', async () => {
        // The fold is off, so each instruction runs: every operator below emits its own
        // opcode rather than one folded constant.
        await agree(
            'out field a = 1 / 3\n' +
                'out field b = 0.1 + 0.2\n' +
                'out field c = 1 / 0\n' +
                'out field d = 0 / 0\n' +
                'out field e = 2 3\n' +
                'out field f = 0.5 - 4\n' +
                'out field g = -(2.5 4)',
            {},
            [],
            false,
        );
    });

    test('a folded Push of -0, NaN and ±Infinity keeps its value', async () => {
        await agree(
            'out field a = -0\nout field b = 0 / 0\nout field c = 1 / 0\nout field d = -1 / 0',
            {},
            [],
        );
        const instance = instanceOf(
            await compileOf(
                'out field a = -0\nout field b = 0 / 0\nout field c = 1 / 0\nout field d = -1 / 0',
            ),
        );
        const frame = instance.draw({});
        expect(frame.a).toBe(-0);
        expect(frame.c).toBe(Infinity);
        expect(frame.d).toBe(-Infinity);
        // Object.is tells the two zeros apart; `d` and `c` are the infinities.
        expect(Object.is(frame.a, -0)).toBe(true);
        expect(Number.isNaN(frame.b as number)).toBe(true);
    });

    test('the module validates and has one memory that never grows', async () => {
        const bytes = bytesOf(await compileOf('out field y = 2'));
        expect(WebAssembly.validate(bytes)).toBe(true);
        const module = new WebAssembly.Module(bytes);
        expect(WebAssembly.Module.imports(module)).toEqual([]);
        const memories = WebAssembly.Module.exports(module).filter((e) => e.kind === 'memory');
        expect(memories).toHaveLength(1);
        const memory = new WebAssembly.Instance(module, {}).exports.$memory as WebAssembly.Memory;
        // The limits say min == max, so growth is refused: the memory never grows.
        expect(() => memory.grow(1)).toThrow();
        // Whole pages, and the whole size is addressable.
        expect(memory.buffer.byteLength % 65536).toBe(0);
        expect(memory.buffer.byteLength).toBeGreaterThan(0);
    });

    test('outputs named fill, init, reset and memory validate and draw', async () => {
        await agree(
            'out field fill = 1\nout field init = 2\nout field reset = 3\nout field memory = 4',
            {},
            [],
        );
    });

    test('the module exports no output name', async () => {
        const module = new WebAssembly.Module(
            bytesOf(await compileOf('out field y = 2\nout field fill = 1')),
        );
        const names = WebAssembly.Module.exports(module).map((e) => e.name);
        // The reserved names carry a `$`, so an output named `fill` cannot collide.
        expect(names.every((name) => name.startsWith('$'))).toBe(true);
        expect(names).toEqual(['$memory', '$init', '$fill', '$reset']);
    });

    test('loadWasm refuses a module with no host table, or with an unknown version', async () => {
        // A valid module with no custom section at all.
        const empty = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
        expect(() => loadWasm(empty)).toThrow(/moveby\.host/);
        // A `moveby.host` section whose version is not 2.
        expect(() => loadWasm(moduleWithSection('moveby.host', [1]))).toThrow(/version 1/);
        // The good twin: version 2 with an empty table decodes. The fields after the
        // version: state, static, outOffset, leaves, objects, blocks, flags — all empty.
        expect(() => loadWasm(moduleWithSection('moveby.host', [2, 0, 0, 0, 0, 0, 0, 0]))).not
            .toThrow();
    });

    test('the host table decodes to what was encoded, for every example', async () => {
        for (const file of EXAMPLES) {
            const text = await readFile(new URL(`../examples/${file}.moveby`, import.meta.url), 'utf8');
            const bytecode = await compileOf(text);
            const bytes = encodeHostTable(hostTableOf(bytecode));
            const table = decodeHostTable(bytes);
            // A second encode of the decoded table gives the same bytes, byte for byte.
            expect(encodeHostTable(table)).toEqual(bytes);
            // And the table carries the program's wire names.
            expect(table.dynamic).toEqual(bytecode.dynamicFields);
            expect(table.using).toEqual(bytecode.usingInputs);
        }
    });
});

// ── phase 2: state, comparisons and branches ────────────────────────────────────

describe('wasm: dynamic inputs and branches', () => {
    test('$fill takes the dynamic inputs as parameters, in the table\'s order', async () => {
        const bytecode = await compileOf('dynamic { a, b }\nout field y = a + b');
        const bytes = bytesOf(bytecode);
        // An exported function's `length` is its parameter count [JS-API].
        const raw = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports.$fill as (
            ...values: number[]
        ) => void;
        expect(raw.length).toBe(2);
        expect(loadWasm(bytes).init({}).draw({ a: 1, b: 2 })).toEqual({ y: 3 });
    });

    test('a missing leaf is refused with the stable code', async () => {
        const instance = instanceOf(await compileOf('dynamic { s }\nout field y = s + 1'));
        try {
            instance.draw({});
            expect.unreachable('draw must throw');
        } catch (e) {
            const drawError = e as DrawError;
            expect(drawError.code).toBe('dynamic_missing');
            expect(drawError.path).toBe('s');
        }
    });

    test('comparisons yield one or zero', async () => {
        await agree(
            'dynamic { s }\n' +
                'out field a = s < 3\n' +
                'out field b = s > 3\n' +
                'out field c = s <= 1\n' +
                'out field d = s >= 5\n' +
                'out field e = s == 2',
            {},
            [[1], [3], [5], [NaN], [-0], [Infinity], [-Infinity]],
        );
    });

    test('any non-zero condition takes the first arm, NaN included', async () => {
        await agree('dynamic { s }\nout field y = if s then 1 else 2', {}, [
            [5],
            [0],
            [-0],
            [NaN],
            [-3],
            [Infinity],
        ]);
    });

    test('a four-arm piecewise chain agrees with evaluate on every interval', async () => {
        await agree(
            'dynamic { s }\n' +
                'out field value =\n' +
                '    if s < 10 then 1\n' +
                '    else if s < 20 then 2\n' +
                '    else if s < 30 then 3\n' +
                '    else 4',
            {},
            [[5], [10], [15], [20], [25], [30], [35], [NaN], [-Infinity], [Infinity]],
        );
    });

    test('a WHEN override agrees with evaluate on both sides of its condition', async () => {
        await agree('dynamic { s }\nout field y = 3\nWHEN s > 10 { y = s }', {}, [
            [5],
            [10],
            [15],
            [NaN],
        ]);
    });

    test('a right-nested if chain two hundred deep agrees with evaluate', async () => {
        // As @LIM-07: the same shape, `else if` without parentheses, two hundred deep.
        let body = '200';
        for (let i = 199; i >= 1; i--) body = `if s then 1 else ${body}`;
        const source = `dynamic { s }\nout field y = ${body}`;
        // Through `compileSource`: at this depth the parser can exhaust the test worker's
        // stack, and only `compileSource` re-runs the front end on a deep stack (board, D9).
        const result = await compileSource(source);
        if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
        const bytecode = result.bytecode;
        const instance = instanceOf(bytecode);
        for (const s of [0, 1, 0.5, 137, 199.5, 250, NaN]) {
            expect(instance.draw({ s: s })).toEqual(evaluate(bytecode, [s]));
        }
    });

    test('a jump outside the if/else shape is refused', async () => {
        const leaf = { name: 'y', type: 'field' as const, func: 0, reads: [] };
        const base = {
            recordWidth: 0,
            dynamicFields: [],
            usingInputs: [],
            blocks: [],
            outputs: [leaf],
        };
        // A backward Jump: the branch shape holds, but the Jump goes back.
        const backward: Bytecode = {
            ...base,
            code: [
                { op: 'Push', value: 1 },
                { op: 'JumpIfFalse', target: 4 },
                { op: 'Push', value: 2 },
                { op: 'Jump', target: 0 },
                { op: 'Push', value: 3 },
                { op: 'Ret' },
            ],
            funcs: [{ name: 'f', entry: 0, len: 6, arity: 0, frame: 0 }],
        };
        // The verifier refuses it first: a diagnostic with the verifier's code, no throw.
        expect(toWasm(backward)).toMatchObject({ ok: false, diagnostic: { kind: 'verify', code: 'backward_jump' } });
        // A Jump with no JumpIfFalse before it.
        const bare: Bytecode = {
            ...base,
            code: [
                { op: 'Push', value: 1 },
                { op: 'Jump', target: 3 },
                { op: 'Push', value: 2 },
                { op: 'Ret' },
            ],
            funcs: [{ name: 'f', entry: 0, len: 4, arity: 0, frame: 0 }],
        };
        // Nothing reaches `Push 2`, so the verifier refuses the program before its shape.
        expect(toWasm(bare)).toMatchObject({ ok: false, diagnostic: { kind: 'verify', code: 'unreachable' } });
        // The positive control: the same shape with the branch in order.
        const good: Bytecode = {
            ...base,
            code: [
                { op: 'Push', value: 1 },
                { op: 'JumpIfFalse', target: 4 },
                { op: 'Push', value: 2 },
                { op: 'Jump', target: 5 },
                { op: 'Push', value: 3 },
                { op: 'Ret' },
            ],
            funcs: [{ name: 'f', entry: 0, len: 6, arity: 0, frame: 0 }],
        };
        const result = toWasm(good);
        expect(result.ok).toBe(true);
        if (result.ok) expect(WebAssembly.validate(result.bytes)).toBe(true);
    });
});

// ── phase 3: static inputs and objects ──────────────────────────────────────────

describe('wasm: using inputs and objects', () => {
    test('$init takes the static inputs as parameters, in the table\'s order', async () => {
        const bytecode = await compileOf(
            'using { a, b }\ndynamic { s }\nout field y = a s + b',
        );
        const bytes = bytesOf(bytecode);
        const raw = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports.$init as (
            ...values: number[]
        ) => void;
        expect(raw.length).toBe(2);
        expect(loadWasm(bytes).init({ a: 2, b: 5 }).draw({ s: 10 })).toEqual({ y: 25 });
    });

    test('a missing using value throws InitError with code using_missing', async () => {
        const bytecode = await compileOf('using { a }\nout field y = a');
        const loader = loadWasm(bytesOf(bytecode));
        expect(() => loader.init({})).toThrow(InitError);
        try {
            loader.init({});
            expect.unreachable();
        } catch (error) {
            expect((error as InitError).code).toBe('using_missing');
            expect((error as InitError).name).toBe('a');
        }
    });

    test('a field that reads a static input agrees with evaluate', async () => {
        await agree(
            'using { a, b }\ndynamic { s }\nout field y = a s + b\nout field z = b / a',
            { a: 3, b: 7 },
            [[0], [1], [-2], [0.5], [NaN], [Infinity]],
        );
    });

    test('a using argument gives the bound value in $args, every frame', async () => {
        await agree(
            'using { atlas { tree } }\ndynamic { s }\nobject o = image(atlas.tree) { x = s + 1, y = 2 }',
            { atlas: { tree: 4 } },
            [[0], [5], [NaN]],
        );
        const instance = instanceOf(
            await compileOf(
                'using { atlas { tree } }\ndynamic { s }\nobject o = image(atlas.tree) { x = s }',
            ),
            { atlas: { tree: -0 } },
        );
        // The bound value is rounded to `f32` and keeps its sign.
        expect((instance.draw({ s: 1 }).o as ObjectRecord).$args).toEqual([-0]);
    });

    test('a call kind gives its number and a fresh $args array every frame', async () => {
        await agree(
            'dynamic { s }\nobject o = text("HELLO", 2) { x = s, y = 4 }',
            {},
            [[0], [1]],
        );
        const instance = instanceOf(
            await compileOf('dynamic { s }\nobject o = text("HELLO", 2) { x = s, y = 4 }'),
        );
        const first = instance.draw({ s: 1 });
        const second = instance.draw({ s: 2 });
        expect((first.o as ObjectRecord).$kind).toBe(0);
        expect((first.o as ObjectRecord).$args).toEqual(['HELLO', 2]);
        // A fresh array every frame: the host may keep one and change it.
        expect((first.o as ObjectRecord).$args).not.toBe((second.o as ObjectRecord).$args);
        expect((first.o as ObjectRecord).$args).toEqual((second.o as ObjectRecord).$args);
    });

    test('two instances of one module share no memory', async () => {
        const bytecode = await compileOf('using { a }\ndynamic { s }\nout field y = a + s');
        const loader = loadWasm(bytesOf(bytecode));
        const one = loader.init({ a: 1 });
        const two = loader.init({ a: 100 });
        expect(one.draw({ s: 0 })).toEqual({ y: 1 });
        expect(two.draw({ s: 0 })).toEqual({ y: 100 });
        // And neither sees the other's frames.
        expect(one.draw({ s: 1 })).toEqual({ y: 2 });
        expect(two.draw({ s: 1 })).toEqual({ y: 101 });
    });

    test('the host table has no file:line', async () => {
        for (const file of EXAMPLES) {
            const text = await readFile(new URL(`../examples/${file}.moveby`, import.meta.url), 'utf8');
            const bytecode = await compileOf(text);
            const table = decodeHostTable(encodeHostTable(hostTableOf(bytecode)));
            // No entry of the table carries an `at`, and a block reports its file index.
            expect(JSON.stringify(table)).not.toMatch(/"at"/);
            for (const block of table.blocks) {
                expect(typeof block.when).toBe('number');
            }
        }
    });
});

// ── phase 4: functions, reads, the memo, and the depth bound ────────────────────

describe('wasm: functions and reads', () => {
    test('a let is computed once and read from a local', async () => {
        await agree(
            'dynamic { s }\nout field y = let a = s 2 in a + a + a',
            {},
            [[1], [5], [NaN]],
        );
    });

    test('a direct call passes arguments as parameters', async () => {
        await agree(
            'dynamic { s }\nlet f a b = a s + b\nout field y = f(2, 3)',
            {},
            [[1], [4], [-2], [NaN]],
        );
    });

    test('a caller reads its own locals after a call returns', async () => {
        await agree(
            'dynamic { s }\nlet f a = a + 1\nout field y = let x = s 5 in f(x 2) + x',
            {},
            [[1], [7]],
        );
    });

    test('a property reads a sibling and another object\'s property', async () => {
        await agree(
            'dynamic { t }\n' +
                'object sun = text("SUN") { x = 40 t, y = 1 }\n' +
                'object bird = text("BIRD") { x = sun.x + 10, y = sun.y 2 }',
            {},
            [[0], [0.5], [NaN]],
        );
    });

    test('a diamond call graph agrees with evaluate', async () => {
        await agree(
            'dynamic { s }\n' +
                'let base = s + 1\n' +
                'let left = base 2\n' +
                'let right = base 3\n' +
                'out field y = left + right + base',
            {},
            [[1], [10], [NaN]],
        );
    });

    test('a read fan-out twenty levels deep runs each level once per frame', async () => {
        // As @LIM-03, but over a state field, so the fold keeps every call. Without the
        // memo this is 2^20 runs; with it, twenty. The counts are pinned by phase 9's
        // `stats()` comparison; here the frames agree with the oracle.
        let source = 'dynamic { s }\nlet f0 = s\n';
        for (let i = 1; i <= 20; i++) source += `let f${i} = f${i - 1} + f${i - 1}\n`;
        source += 'out field y = f20';
        await agree(source, {}, [[1], [0.5], [-3], [NaN]]);
    });

    test('a call fan-out through a function with an argument agrees with evaluate', async () => {
        // As @LIM-06: an argument call never memoizes, so all 4^10 paths run.
        let source = 'dynamic { s }\nlet f0 a = a\n';
        for (let i = 1; i <= 9; i++) {
            source += `let f${i} a = f${i - 1}(a) + f${i - 1}(a) + f${i - 1}(a) + f${i - 1}(a)\n`;
        }
        source += 'out field y = f9(s)';
        await agree(source, {}, [[1], [0.25]]);
    });

    test('a call path one unit of cost above the bound is refused with a diagnostic that names it', () => {
        // Hand-built chains: $fill calls one leaf, which calls the next, and so on. The leaf
        // takes no parameter and reads its input; every later function is
        // `local.get 0; call next; ret`. The model in `src/wasm.ts` prices a frame at
        // 20 + 4·(locals + height) bytes, so the boundary sits where the total passes half of
        // Node's measured budget.
        const chain = (count: number, frame: number): Bytecode => {
            const code: Bytecode['code'] = [];
            const funcs: Bytecode['funcs'] = [];
            for (let i = 0; i < count; i++) {
                const entry = code.length;
                const len = i + 1 < count ? 3 : 2;
                funcs.push({ name: `f${i}`, entry, len, arity: i === 0 ? 0 : 1, frame });
                code.push(i === 0 ? { op: 'LoadInput', index: 0 } : { op: 'LoadLocal', index: 0 });
                if (i + 1 < count) {
                    // The next function's entry: this one is LoadLocal, Call, Ret.
                    code.push({ op: 'Call', target: entry + 3, arity: 1, fpDelta: frame });
                }
                code.push({ op: 'Ret' });
            }
            const leaf = { name: 'y', type: 'field' as const, func: 0, reads: [0] };
            return {
                code,
                funcs,
                recordWidth: 1,
                dynamicFields: ['s'],
                usingInputs: [],
                blocks: [],
                outputs: [leaf],
            };
        };
        // A long path of narrow frames: bisect the largest chain the bound accepts.
        const accepted = (count: number, frame: number): boolean => toWasm(chain(count, frame)).ok;
        let lo = 1;
        let hi = 20_000;
        while (hi - lo > 1) {
            const mid = Math.floor((lo + hi) / 2);
            if (accepted(mid, 1)) lo = mid;
            else hi = mid;
        }
        expect(accepted(lo, 1)).toBe(true);
        expect(accepted(hi, 1)).toBe(false);
        const refused = toWasm(chain(hi, 1));
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.diagnostic.message).toMatch(/costliest call path/);
            // The diagnostic names the path: $fill, the root leaf, and the deepest frame.
            expect(refused.diagnostic.message).toMatch(/\$fill/);
            expect(refused.diagnostic.message).toMatch(new RegExp(`\`f${hi - 1}\``));
        }
        // A short path of wide frames: fewer functions, each with a wide window.
        let wlo = 1;
        let whi = 20_000;
        while (whi - wlo > 1) {
            const mid = Math.floor((wlo + whi) / 2);
            if (accepted(mid, 64)) wlo = mid;
            else whi = mid;
        }
        expect(accepted(wlo, 64)).toBe(true);
        expect(accepted(whi, 64)).toBe(false);
        // The wide chain is refused with far fewer functions than the narrow one.
        expect(whi).toBeLessThan(lo / 4);
    });

    test('a call cycle in hand-built bytecode is refused', () => {
        const code: Bytecode['code'] = [
            { op: 'Call', target: 2, arity: 0, fpDelta: 0 },
            { op: 'Ret' },
            { op: 'Call', target: 0, arity: 0, fpDelta: 0 },
            { op: 'Ret' },
        ];
        const bytecode: Bytecode = {
            code,
            funcs: [
                { name: 'f', entry: 0, len: 2, arity: 0, frame: 0 },
                { name: 'g', entry: 2, len: 2, arity: 0, frame: 0 },
            ],
            recordWidth: 0,
            dynamicFields: [],
            usingInputs: [],
            blocks: [],
            outputs: [{ name: 'y', type: 'field', func: 0, reads: [] }],
        };
        expect(toWasm(bytecode)).toMatchObject({
            ok: false,
            diagnostic: { kind: 'verify', code: 'call_graph_cycle' },
        });
    });
});

// ── phase 6: the builtins that wasm can express ─────────────────────────────────

describe('wasm: builtins', () => {
    /** The grid every numeric edge walks: zeros apart, NaN, the infinities, the rest. */
    const GRID = [0, -0, NaN, Infinity, -Infinity, 1, -1, 0.5, -0.5, 16777216, 1e-40, 0.1];

    test('each builtin agrees with evaluate on a grid of NaN, signed zeros, infinities and ordinary values', async () => {
        // One state field per operand, so the fold keeps every call.
        const unary = ['abs', 'sign', 'sqrt'];
        for (const name of unary) {
            const source = `dynamic { a }\nout field y = ${name}(a)`;
            await agree(source, {}, GRID.map((a) => [a]));
        }
        const pairs: [string, string][] = [
            ['max', 'max(a, b)'],
            ['min', 'min(a, b)'],
            ['step', 'step(a, b)'], // edge first, then x
        ];
        for (const [name, expr] of pairs) {
            const source = `dynamic { a, b }\nout field y = ${expr}`;
            const states: number[][] = [];
            for (const a of GRID) {
                for (const b of GRID.slice(0, 6)) {
                    states.push([a, b]);
                }
            }
            void name;
            await agree(source, {}, states);
        }
        const triples: [string, string][] = [
            ['mix', 'mix(a, b, c)'], // a, b, t
            ['clamp', 'clamp(a, b, c)'], // x, lo, hi
        ];
        for (const [, expr] of triples) {
            const source = `dynamic { a, b, c }\nout field y = ${expr}`;
            const states: number[][] = [];
            for (const a of GRID.slice(0, 8)) {
                for (const b of [0, -0, NaN, 1]) {
                    for (const c of [0, NaN, 2, Infinity]) {
                        states.push([a, b, c]);
                    }
                }
            }
            await agree(source, {}, states);
        }
        // select(edge, x, a, b): a when x < edge, else b.
        const source = 'dynamic { a, b, c, d }\nout field y = select(a, b, c, d)';
        const states: number[][] = [];
        for (const a of GRID.slice(0, 6)) {
            for (const b of GRID.slice(0, 5)) {
                for (const c of [0, NaN, -1]) {
                    for (const d of [1, -0, Infinity]) {
                        states.push([a, b, c, d]);
                    }
                }
            }
        }
        await agree(source, {}, states);
    });

    test('mix rounds 1 - t to f32 at every step', async () => {
        // Measured 2026-10-25: with these bits, the double-precision `1 - t` and the
        // `f32` one differ, and both backends give the value below. The literals are in
        // decimal form because the language's NUMBER terminal takes no exponent.
        const source =
            'dynamic { t }\n' +
            'out field m = mix(0.000000849608113639988, -0.00000013595015957434953, t)';
        const bytecode = await compileOf(source);
        const instance = instanceOf(bytecode);
        const frame = instance.draw({ t: 0.06497559696435928 });
        expect(frame.m).toBe(7.855708190618316e-7);
        // And the interpreter agrees, bit for bit.
        expect(instance.draw({ t: 0.06497559696435928 })).toEqual(
            evaluate(bytecode, [0.06497559696435928]),
        );
    });

    test('max, min and clamp give NaN for a NaN input', async () => {
        // `sqrt(-1)` is NaN, and it stays NaN through both backends: this also settles
        // D1 on the wasm path, the way the owner ruled it for the interpreter.
        await agree(
            'out field a = max(sqrt(-1), 1)\n' +
                'out field b = min(sqrt(-1), 1)\n' +
                'out field c = clamp(sqrt(-1), 0, 1)',
            {},
            [],
        );
        const instance = instanceOf(await compileOf('out field a = max(sqrt(-1), 1)'));
        expect(Number.isNaN(instance.draw({}).a as number)).toBe(true);
    });
});

// ── phase 5: delta blocks in $fill, reset and snapshots ─────────────────────────

describe('wasm: delta', () => {
    test('every scenario program of e2e/features/delta.feature agrees with a fresh init().draw on its frames', async () => {
        const cases = await featureCases('delta.feature');
        expect(cases.length).toBeGreaterThan(10);
        let replayed = 0;
        for (const { program, states } of cases) {
            // A scenario whose program does not compile has no frames; nothing to agree on.
            const parsed = await parse(program);
            if (!parsed.ok) continue;
            const result = compile(parsed.ast);
            if (!result.ok) continue;
            const bytecode = result.bytecode;
            if (states.length === 0) continue;
            const instance = instanceOf(bytecode);
            const oracle = init(bytecode, {});
            for (const state of states) {
                const values = asValuesKeys(bytecode.dynamicFields, state);
                expect(instance.draw(values)).toEqual(oracle.draw(values));
            }
            replayed++;
        }
        // The file's compiling, drawing scenarios all replayed: the diagnostics and the
        // frames-less ones aside, nothing was skipped silently.
        expect(replayed).toBeGreaterThan(8);
    });

    test('examples/delta.moveby agrees with a fresh init().draw over 400 seeded frames', async () => {
        const text = await readFile(new URL('../examples/delta.moveby', import.meta.url), 'utf8');
        const bytecode = await compileOf(text);
        const instance = instanceOf(bytecode);
        const oracle = init(bytecode, {});
        for (const state of seededStates(400, 1, 0, 6)) {
            const values = asValuesKeys(bytecode.dynamicFields, state);
            expect(instance.draw(values)).toEqual(oracle.draw(values));
        }
    });

    test('two blocks on one field keep separate snapshots', async () => {
        const source =
            'dynamic { time }\nout field a = 0\nout field b = 0\n' +
            'WHEN time > 1 { a = delta time }\nWHEN time > 2 { b = delta time }';
        await agree(source, {}, [[0], [3], [5], [1], [4]]);
        const bytecode = await compileOf(source);
        const instance = instanceOf(bytecode);
        instance.draw({ time: 0 });
        instance.draw({ time: 3 }); // both rise
        instance.draw({ time: 5 }); // both hold: a is 2, b is 2
        const entries = instance.snapshots();
        expect(entries).toHaveLength(2);
        expect(entries[0].values).toEqual({ time: 3 });
        expect(entries[1].values).toEqual({ time: 3 });
    });

    test('reset makes the next true frame a rising edge', async () => {
        const bytecode = await compileOf(
            'dynamic { time }\nout field y = 0\nWHEN time > 1 { y = delta time }',
        );
        const instance = instanceOf(bytecode);
        const oracle = init(bytecode, {});
        const states = [[0], [2], [5], [1], [5], [2]];
        for (const state of states) {
            const values = asValuesKeys(bytecode.dynamicFields, state);
            expect(instance.draw(values)).toEqual(oracle.draw(values));
        }
        // The reset, on both paths, in the same place.
        instance.reset();
        oracle.reset();
        expect(instance.draw({ time: 5 })).toEqual(oracle.draw({ time: 5 })); // rising again: y is 0
        expect(instance.draw({ time: 7 })).toEqual(oracle.draw({ time: 7 })); // and 2 after it
        expect(instance.snapshots()).toEqual(oracle.snapshots());
    });

    test('snapshots reports each block that is on, in file order, with an own key per field', async () => {
        const source =
            'dynamic { time, other }\nout field y = 0\nWHEN time > 1 { y = delta other }';
        const bytecode = await compileOf(source);
        const instance = instanceOf(bytecode);
        const oracle = init(bytecode, {});
        for (const state of [[0, 9], [3, 7]]) {
            const values = asValuesKeys(bytecode.dynamicFields, state);
            instance.draw(values);
            oracle.draw(values);
        }
        // The second frame rises: the snapshot takes 7.
        const entries = instance.snapshots();
        expect(entries).toEqual([{ index: 0, values: { other: 7 } }]);
        expect(entries).toEqual(oracle.snapshots());
    });

    test('a block\'s index is its file position on every frame', async () => {
        // In examples/delta.moveby the table runs the second file block first. The
        // `walk` block reports 0 and the `clock` block reports 1, alone and together.
        const text = await readFile(new URL('../examples/delta.moveby', import.meta.url), 'utf8');
        const bytecode = await compileOf(text);
        const instance = instanceOf(bytecode);
        instance.draw({ time: 0.5 }); // everything off
        instance.draw({ time: 1.5 }); // clock's block rises, walk's does not
        expect(instance.snapshots().map((e) => e.index)).toEqual([1]);
        instance.draw({ time: 3 }); // both on
        expect(instance.snapshots().map((e) => e.index)).toEqual([0, 1]);
    });

    test('evaluate and wasm report the same entries', async () => {
        const text = await readFile(new URL('../examples/delta.moveby', import.meta.url), 'utf8');
        const bytecode = await compileOf(text);
        const instance = instanceOf(bytecode);
        const oracle = init(bytecode, {});
        for (const state of seededStates(400, 1, 0, 6)) {
            const values = asValuesKeys(bytecode.dynamicFields, state);
            instance.draw(values);
            oracle.draw(values);
            expect(instance.snapshots()).toEqual(oracle.snapshots());
        }
    });

    test('two blocks on one line give two entries with two indices', async () => {
        const source =
            'dynamic { time }\nout field a = 0\nout field b = 0\n' +
            'WHEN time > 1 { a = delta time } WHEN time > 2 { b = delta time }';
        const bytecode = await compileOf(source);
        const instance = instanceOf(bytecode);
        const oracle = init(bytecode, {});
        instance.draw({ time: 0 });
        oracle.draw({ time: 0 });
        instance.draw({ time: 3 }); // both rise
        oracle.draw({ time: 3 });
        const entries = instance.snapshots();
        expect(entries).toHaveLength(2);
        expect(entries[0].index).toBe(0);
        expect(entries[1].index).toBe(1);
        expect(entries).toEqual(oracle.snapshots());
    });

    test('no report holds a file:line', async () => {
        const text = await readFile(new URL('../examples/delta.moveby', import.meta.url), 'utf8');
        const bytecode = await compileOf(text);
        const instance = instanceOf(bytecode);
        const oracle = init(bytecode, {});
        instance.draw({ time: 3 });
        oracle.draw({ time: 3 });
        for (const entries of [instance.snapshots(), oracle.snapshots()]) {
            for (const entry of entries) {
                // An entry has `index` and `values`, nothing else.
                expect(Object.keys(entry).sort()).toEqual(['index', 'values']);
                expect(typeof entry.index).toBe('number');
            }
        }
    });

    test('the manifest maps each block\'s index to its file:line', async () => {
        // The compile-side half of the map, checked where the manifest lives.
        const text = await readFile(new URL('../examples/delta.moveby', import.meta.url), 'utf8');
        const result = await compileSource(text, 'file:///delta.moveby');
        if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
        expect(result.manifest.blocks).toEqual([
            { index: 0, at: 'delta.moveby:17' },
            { index: 1, at: 'delta.moveby:18' },
        ]);
        // And a program with no block gives [].
        const none = await compileSource('out field y = 1', 'file:///x.moveby');
        if (!none.ok) throw new Error(none.errors.map((e) => e.message).join('; '));
        expect(none.manifest.blocks).toEqual([]);
    });
});

// ── phase 8: the math in the module, `Mod`, the examples ────────────────────────

describe('wasm: transcendentals and examples', () => {
    // Exact equality holds here for the three reasons at the top of this file: one list of
    // exact steps on both sides for `sin`, `cos`, `exp` and `pow`; the correctly rounded
    // `+ − × ÷ √`; and any NaN equal to any NaN.
    const f32 = Math.fround;
    const view = new DataView(new ArrayBuffer(4));
    const fromBits = (bits: number): number => {
        view.setUint32(0, bits >>> 0);
        return view.getFloat32(0);
    };
    let seed = 0x2468_ace0;
    const next = (): number => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    /** Seeded f32 values in every binade, both signs, subnormals included. */
    const binades = (count: number): number[] =>
        Array.from({ length: count }, (_, i) => {
            const exponent = i % 254; // a biased exponent, 0 (subnormal) to 253
            const mantissa = Math.floor(next() * 0x800000);
            const sign = next() < 0.5 ? 0x80000000 : 0;
            return fromBits(sign | (exponent << 23) | mantissa);
        });
    const SPECIALS = [0, -0, 1, -1, Infinity, -Infinity, NaN, 2 ** -149, -(2 ** -149), 3.4028234663852886e38, 88.72283935546875, -103.97208, 1e30, -1e30];

    test('sin, cos, exp and pow agree with evaluate bit for bit', async () => {
        const source =
            'dynamic { a, b }\n' +
            'out field s = sin(a)\nout field c = cos(a)\nout field e = exp(a)\nout field p = a ^ b';
        const values = [...SPECIALS, ...binades(4000)];
        const powers = [...SPECIALS, 0.5, 2, 3, -2, 1.5, ...binades(200).map((v) => f32(v % 16))];
        const states: number[][] = values.map((a, i) => [a, powers[i % powers.length]]);
        // Every base against every special power, so each IEEE cell of pow is reached.
        for (const a of SPECIALS) for (const b of SPECIALS) states.push([a, b]);
        await agree(source, {}, states, false);
    });

    test('each operation of the list gives the same bits in wasm as in the interpreter', async () => {
        const mask64 = (1n << 64n) - 1n;
        const inputs: Record<MathType, (number | bigint)[]> = {
            f64: [0, -0, 1, -1, 0.5, 3.75, -7.5, NaN, Infinity, -Infinity, 1e-300, 1e300, 2 ** 53 + 2, -(2 ** 31) - 0.5, 2 ** 64],
            f32: [0, -0, 1, -1, 0.5, NaN, Infinity, -Infinity, f32(0.1), f32(1e-40), 3.4028234663852886e38],
            i32: [0, 1, -1, 0x7fffffff, -0x80000000, 0x12345678, -0x12345678, 31, -31, 32, 63],
            i64: [0n, 1n, mask64, 0x7fffffffffffffffn, 0x8000000000000000n, 52n, 63n, 64n, 0xdeadbeefcafebaben],
        };
        const operandType = (name: MathOpName): MathType => {
            const conversions: Partial<Record<MathOpName, MathType>> = {
                'f64.promote_f32': 'f32', 'f32.demote_f64': 'f64',
                'i32.trunc_sat_f64_s': 'f64', 'i64.trunc_sat_f64_u': 'f64',
                'f64.convert_i32_s': 'i32', 'f64.convert_i32_u': 'i32', 'f64.convert_i64_u': 'i64',
                'i64.extend_i32_u': 'i32', 'i64.extend_i32_s': 'i32', 'i32.wrap_i64': 'i64',
                'i32.reinterpret_f32': 'f32', 'f32.reinterpret_i32': 'i32',
                'i64.reinterpret_f64': 'f64', 'f64.reinterpret_i64': 'i64',
            };
            return conversions[name] ?? (name.slice(0, 3) as MathType);
        };
        // A comparison gives an i32 flag; every other operation, its own family's type.
        const resultType = (name: MathOpName): MathType =>
            /\.(eqz?|ne|[lg][te](_[su])?)$/.test(name) ? 'i32' : (name.slice(0, 3) as MathType);
        const unary = (name: MathOpName): boolean =>
            /\.(neg|floor|trunc|eqz)$/.test(name) || operandType(name) !== name.slice(0, 3);
        // The interpreter's value, and the module's, in one form: an i64 unsigned, any NaN NaN.
        const norm = (type: MathType, v: number | bigint): string =>
            type === 'i64'
                ? BigInt.asUintN(64, v as bigint).toString()
                : Number.isNaN(v as number)
                  ? 'NaN'
                  : Object.is(v, -0)
                    ? '-0'
                    : String(v);
        const names = Object.keys(PURE_NAMES) as MathOpName[];
        let checked = 0;
        for (const name of names) {
            const operand = operandType(name);
            const params: MathType[] = unary(name) ? [operand] : [operand, operand];
            const result = resultType(name);
            const fn: MathFunction = {
                params,
                result,
                locals: params,
                ops: [
                    ...params.map((_, index) => ({ op: 'local.get' as const, index })),
                    { op: 'pure' as const, name },
                ],
            };
            const run = new WebAssembly.Instance(new WebAssembly.Module(mathModule(fn)), {}).exports
                .f as (...args: (number | bigint)[]) => number | bigint;
            const values = inputs[operand];
            const cases = params.length === 1 ? values.map((a) => [a]) : values.flatMap((a) => values.map((b) => [a, b]));
            for (const args of cases) {
                const want = norm(result, runMath(fn, args) as number | bigint);
                const got = norm(result, run(...args));
                expect([name, String(args), got]).toEqual([name, String(args), want]);
                checked++;
            }
        }
        // select, and a load from every table at every index.
        for (const type of ['f64', 'f32', 'i32', 'i64'] as const) {
            const fn: MathFunction = {
                params: [type, type, 'i32'],
                result: type,
                locals: [type, type, 'i32'],
                ops: [
                    { op: 'local.get', index: 0 },
                    { op: 'local.get', index: 1 },
                    { op: 'local.get', index: 2 },
                    { op: 'select', type },
                ],
            };
            const run = new WebAssembly.Instance(new WebAssembly.Module(mathModule(fn)), {}).exports
                .f as (...args: (number | bigint)[]) => number | bigint;
            for (const cond of [0, 1, -1]) {
                const [a, b] = inputs[type];
                expect(norm(type, run(a, b, cond))).toBe(norm(type, runMath(fn, [a, b, cond])));
                checked++;
            }
        }
        MATH_REGIONS.forEach((region, r) => {
            const width = region.type === 'i32' ? 4 : 8;
            const fn: MathFunction = {
                params: ['i32'],
                result: region.type,
                locals: ['i32'],
                ops: [
                    { op: 'local.get', index: 0 },
                    { op: 'load', type: region.type, region: r, scale: width, offset: 0 },
                ],
            };
            const run = new WebAssembly.Instance(new WebAssembly.Module(mathModule(fn)), {}).exports
                .f as (i: number) => number | bigint;
            for (let i = 0; i < region.data.length; i++) {
                expect(norm(region.type, run(i))).toBe(norm(region.type, runMath(fn, [i])));
                checked++;
            }
        });
        expect(checked).toBeGreaterThan(3000);
    });

    test('% agrees with evaluate bit for bit', async () => {
        // The pair classes of `mod-pi-tau` (CASES OP-10): each sign of each operand, NaN and
        // both infinities through either operand, a zero divisor, `-0 % 3`, `±5 % Infinity`,
        // `-1e-10 % 1`, `16777216 % 3`, `10000000000 % 3`. Then seeded pairs across every
        // binade, so the ten steps of `$mod` each take a quotient.
        const edges = [7, -7, 3, -3, 0, -0, NaN, Infinity, -Infinity, 5, -5, 1, -1e-10, 16777216, 10000000000, 0.1, 2 ** -149, 3.4028234663852886e38];
        const states: number[][] = [];
        for (const a of edges) for (const b of edges) states.push([a, b]);
        const as = binades(3000);
        const bs = binades(3000).reverse();
        as.forEach((a, i) => states.push([a, bs[i]]));
        await agree('dynamic { a, b }\nout field m = a % b', {}, states, false);
    });

    test('$mod gives the bits of JavaScript % in the interpreter too', async () => {
        // The list the module encodes, run by the interpreter, against the language's own
        // reference: `f32(a % b)`, then `r < 0 → f32(r + |b|)`.
        const ref = (a: number, b: number): number => {
            const r = f32(a % b);
            return r < 0 ? f32(r + Math.abs(b)) : r;
        };
        const as = binades(5000);
        const bs = binades(5000).reverse();
        for (let i = 0; i < as.length; i++) {
            expect(runMath(MODF, [as[i], bs[i]])).toEqual(ref(as[i], bs[i]));
        }
    });

    test('the module of every example has no import section', async () => {
        for (const name of EXAMPLES) {
            const text = await readFile(new URL(`../examples/${name}.moveby`, import.meta.url), 'utf8');
            const bytes = bytesOf(await compileOf(text));
            const module = new WebAssembly.Module(bytes);
            expect([name, WebAssembly.Module.imports(module)]).toEqual([name, []]);
            // No section with id 2 at all: walk the section headers.
            let at = 8;
            const ids: number[] = [];
            while (at < bytes.length) {
                ids.push(bytes[at]);
                let size = 0;
                let shift = 0;
                let byte: number;
                at++;
                do {
                    byte = bytes[at++];
                    size |= (byte & 0x7f) << shift;
                    shift += 7;
                } while (byte & 0x80);
                at += size;
            }
            expect(ids).not.toContain(2);
            new WebAssembly.Instance(module, {});
        }
    });

    test('no module holds a loop or a memory.grow, and every address is a constant below the memory', async () => {
        // A walk over every instruction of every body, debug and release builds, with the
        // immediates of the opcodes the encoder writes. Any other opcode fails the walk.
        const NONE = new Set([
            0x05, 0x0b, 0x1b, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x4b, 0x4c, 0x4d, 0x4e, 0x4f,
            0x50, 0x51, 0x52, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x5b, 0x5c, 0x5d,
            0x5e, 0x5f, 0x60, 0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x6a, 0x6b, 0x6c, 0x71, 0x72,
            0x73, 0x74, 0x75, 0x76, 0x7c, 0x7d, 0x7e, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x8b,
            0x8c, 0x91, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x9a, 0x9c, 0x9d, 0xa0, 0xa1, 0xa2,
            0xa3, 0xa7, 0xac, 0xad, 0xb2, 0xb3, 0xb6, 0xb7, 0xb8, 0xba, 0xbb, 0xbc, 0xbd, 0xbe,
            0xbf,
        ]);
        const MEMARG = new Set([0x28, 0x29, 0x2a, 0x2b, 0x36, 0x38]);
        for (const name of EXAMPLES) {
            const text = await readFile(new URL(`../examples/${name}.moveby`, import.meta.url), 'utf8');
            const bytecode = await compileOf(text);
            for (const stats of [false, true]) {
                const result = toWasm(bytecode, { stats });
                if (!result.ok) throw new Error(result.diagnostic.message);
                const bytes = result.bytes;
                const memory = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports
                    .$memory as WebAssembly.Memory;
                const size = memory.buffer.byteLength;
                let at = 0;
                const u = (): number => {
                    let r = 0;
                    let shift = 0;
                    let b: number;
                    do {
                        b = bytes[at++];
                        r += (b & 0x7f) * 2 ** shift;
                        shift += 7;
                    } while (b & 0x80);
                    return r;
                };
                const s = (): number => {
                    let r = 0;
                    let shift = 0;
                    let b: number;
                    do {
                        b = bytes[at++];
                        r |= (b & 0x7f) << shift;
                        shift += 7;
                    } while (b & 0x80);
                    return shift < 32 && b & 0x40 ? r | (-1 << shift) : r;
                };
                // Find the code section.
                at = 8;
                let end = 0;
                while (at < bytes.length) {
                    const id = bytes[at++];
                    const length = u();
                    if (id === 10) {
                        end = at + length;
                        break;
                    }
                    at += length;
                }
                const count = u();
                let loads = 0;
                for (let f = 0; f < count; f++) {
                    const bodyEnd = u() + at;
                    const groups = u();
                    for (let g = 0; g < groups; g++) {
                        u();
                        at++;
                    }
                    let lastConst: number | undefined;
                    while (at < bodyEnd) {
                        const opcode = bytes[at++];
                        let constant: number | undefined;
                        if (opcode === 0x04) at++; // if: the block type
                        else if (opcode === 0x10 || (opcode >= 0x20 && opcode <= 0x24)) u();
                        else if (opcode === 0x41) constant = s();
                        else if (opcode === 0x42) {
                            while (bytes[at++] & 0x80);
                        } else if (opcode === 0x43) at += 4;
                        else if (opcode === 0x44) at += 8;
                        else if (opcode === 0xfc) u();
                        else if (MEMARG.has(opcode)) {
                            u(); // align
                            const offset = u();
                            // Every address is `i32.const a` then the access, or a table
                            // load at a constant offset whose index stays inside its table.
                            if (lastConst !== undefined) {
                                expect(lastConst + offset).toBeLessThan(size);
                            }
                            expect(offset).toBeLessThan(size);
                            loads++;
                        } else if (!NONE.has(opcode)) {
                            throw new Error(`${name}: opcode 0x${opcode.toString(16)} at ${at - 1}`);
                        }
                        lastConst = constant;
                    }
                }
                expect(at).toBe(end);
                expect(loads).toBeGreaterThan(0);
            }
        }
    });

    test('pow of ±1 to NaN or ±Infinity is 1', async () => {
        const bytecode = await compileOf('dynamic { a, b }\nout field p = a ^ b', false);
        const instance = instanceOf(bytecode);
        for (const a of [1, -1]) {
            for (const b of [NaN, Infinity, -Infinity]) {
                expect(instance.draw({ a: a, b: b })).toEqual({ p: 1 });
            }
        }
    });

    test('interpolate with every curve agrees with evaluate', async () => {
        const curves = ['', ' [linear]', ' [gentle]', ' [wobbly]', ' [stiff]', ' [noWobble]'];
        const source =
            'dynamic { x }\n' +
            curves.map((curve, i) => `out field y${i} = interpolate x: 2..7 -> -3..5${curve}`).join('\n');
        const states = Array.from({ length: 401 }, (_, i) => [f32(-1 + (10 * i) / 400)]);
        states.push([NaN], [Infinity], [-Infinity], [2], [7], [-0]);
        await agree(source, {}, states);
    });

    test('every example agrees with its oracle on 400 samples', async () => {
        // Ranges that cross every breakpoint of each example.
        const ranges: Record<(typeof EXAMPLES)[number], [number, number]> = {
            delta: [0, 6],
            interpolate: [0, 60],
            oscillate: [-10, 10],
            projectile: [0, 6],
            ramp: [0, 800],
            scene: [0, 10],
        };
        for (const name of EXAMPLES) {
            const text = await readFile(new URL(`../examples/${name}.moveby`, import.meta.url), 'utf8');
            const [lo, hi] = ranges[name];
            const states = Array.from({ length: 401 }, (_, i) => [f32(lo + ((hi - lo) * i) / 400)]);
            await agree(text, {}, states);
        }
    });
});

/** Every pure operation name, as a set the per-operation test walks. */
const PURE_NAMES: Record<MathOpName, true> = {
    'f64.add': true, 'f64.sub': true, 'f64.mul': true, 'f64.div': true, 'f64.neg': true,
    'f64.floor': true, 'f64.trunc': true,
    'f32.add': true, 'f32.sub': true, 'f32.mul': true, 'f32.div': true, 'f32.neg': true,
    'f64.eq': true, 'f64.ne': true, 'f64.lt': true, 'f64.gt': true, 'f64.le': true, 'f64.ge': true,
    'f32.eq': true, 'f32.ne': true, 'f32.lt': true, 'f32.gt': true, 'f32.le': true, 'f32.ge': true,
    'i32.eq': true, 'i32.ne': true, 'i32.lt_s': true, 'i32.lt_u': true, 'i32.gt_s': true,
    'i32.gt_u': true, 'i32.le_s': true, 'i32.le_u': true, 'i32.ge_s': true, 'i32.ge_u': true,
    'i32.eqz': true,
    'i64.eq': true, 'i64.ne': true, 'i64.lt_s': true, 'i64.lt_u': true, 'i64.gt_s': true,
    'i64.gt_u': true, 'i64.le_s': true, 'i64.le_u': true, 'i64.ge_s': true, 'i64.ge_u': true,
    'i64.eqz': true,
    'i32.add': true, 'i32.sub': true, 'i32.mul': true, 'i32.and': true, 'i32.or': true,
    'i32.xor': true, 'i32.shl': true, 'i32.shr_s': true, 'i32.shr_u': true,
    'i64.add': true, 'i64.sub': true, 'i64.mul': true, 'i64.and': true, 'i64.or': true,
    'i64.xor': true, 'i64.shl': true, 'i64.shr_s': true, 'i64.shr_u': true,
    'f64.promote_f32': true, 'f32.demote_f64': true,
    'i32.trunc_sat_f64_s': true, 'i64.trunc_sat_f64_u': true,
    'f64.convert_i32_s': true, 'f64.convert_i32_u': true, 'f64.convert_i64_u': true,
    'i64.extend_i32_u': true, 'i64.extend_i32_s': true, 'i32.wrap_i64': true,
    'i32.reinterpret_f32': true, 'f32.reinterpret_i32': true,
    'i64.reinterpret_f64': true, 'f64.reinterpret_i64': true,
};

// ── stackify: the module's math runs the list in stack form (math-stackify.md) ──────

describe('wasm: stackify', () => {
    /** The module's `f` export of one list, as a callable. */
    const callable = (fn: MathFunction): ((...args: (number | bigint)[]) => number | bigint) =>
        new WebAssembly.Instance(new WebAssembly.Module(mathModule(fn)), {}).exports.f as (
            ...args: (number | bigint)[]
        ) => number | bigint;

    /** Two results are the interpreter's bits: the same value, or both NaN. */
    const same = (a: number | bigint, b: number | bigint): boolean => {
        const x = a as number;
        const y = b as number;
        return Object.is(x, y) || (Number.isNaN(x) && Number.isNaN(y));
    };

    /** The values each hand-built list runs on: both signs, a subnormal-scale value, the
     *  f32 top, and the non-numbers. */
    const inputs = [0, -0, 1, -2.5, 0.1, 1e30, -1e30, NaN, Infinity, -Infinity];

    /** One hand-built list against `runMath` on the unchanged list, bit for bit. */
    const agrees = (fn: MathFunction, args: number[][]): void => {
        const run = callable(fn);
        for (const row of args) {
            expect(same(run(...row), runMath(fn, row)), `${fn.params} ${row}`).toBe(true);
        }
    };

    test('a value written once and read once moves to its read', () => {
        // The plan's own example: c and z each move, so the module declares only the
        // parameter, and the product is the interpreter's.
        const fn: MathFunction = {
            params: ['f64'],
            result: 'f64',
            locals: ['f64', 'f64', 'f64'], // x, c, z
            ops: [
                { op: 'const', type: 'f64', value: 0.5 },
                { op: 'local.set', index: 1 },
                { op: 'local.get', index: 0 },
                { op: 'local.get', index: 0 },
                { op: 'pure', name: 'f64.mul' },
                { op: 'local.set', index: 2 },
                { op: 'local.get', index: 2 },
                { op: 'local.get', index: 1 },
                { op: 'pure', name: 'f64.mul' },
            ],
        };
        agrees(fn, inputs.map((x) => [x]));
        // The move leaves no local behind: the encoded function declares the parameter only.
        expect(stackify(fn).locals).toEqual(['f64']);
        expect(fn.locals).toEqual(['f64', 'f64', 'f64']);
    });

    test('a value read twice stays a local', () => {
        // Condition 3: the second read must find the written value. A value that moved
        // would leave the second read the default 0: (x+1)·0 instead of (x+1)².
        const fn: MathFunction = {
            params: ['f64'],
            result: 'f64',
            locals: ['f64', 'f64'], // x, t
            ops: [
                { op: 'local.get', index: 0 },
                { op: 'const', type: 'f64', value: 1 },
                { op: 'pure', name: 'f64.add' },
                { op: 'local.set', index: 1 },
                { op: 'local.get', index: 1 },
                { op: 'local.get', index: 1 },
                { op: 'pure', name: 'f64.mul' },
            ],
        };
        agrees(fn, inputs.map((x) => [x]));
        expect((callable(fn)(2) as number)).toBe(9);
        expect(stackify(fn).locals).toEqual(['f64', 'f64']);
    });

    test('a value written by local.tee stays', () => {
        // Condition 2: a `tee` leaves its value on the stack, so deleting it would take
        // the value with it and the body would not balance.
        const fn: MathFunction = {
            params: ['f64'],
            result: 'f64',
            locals: ['f64', 'f64'], // x, t
            ops: [
                { op: 'local.get', index: 0 },
                { op: 'local.get', index: 0 },
                { op: 'pure', name: 'f64.mul' },
                { op: 'local.tee', index: 1 },
                { op: 'local.get', index: 1 },
                { op: 'pure', name: 'f64.add' },
            ],
        };
        agrees(fn, inputs.map((x) => [x]));
        expect((callable(fn)(3) as number)).toBe(18);
        expect(stackify(fn).locals).toEqual(['f64', 'f64']);
    });

    test('a value written in an arm and read after the if stays', () => {
        // Condition 4, on the path where the arm does not run: the read after the `if`
        // finds the default 0, so the result is 1. A moved expression would give -x+1.
        const fn: MathFunction = {
            params: ['f64'],
            result: 'f64',
            locals: ['f64', 'f64'], // x, t
            ops: [
                { op: 'local.get', index: 0 },
                { op: 'const', type: 'f64', value: 0 },
                { op: 'pure', name: 'f64.lt' },
                {
                    op: 'if',
                    type: 'void',
                    then: [
                        { op: 'local.get', index: 0 },
                        { op: 'pure', name: 'f64.neg' },
                        { op: 'local.set', index: 1 },
                    ],
                    else: [],
                },
                { op: 'local.get', index: 1 },
                { op: 'const', type: 'f64', value: 1 },
                { op: 'pure', name: 'f64.add' },
            ],
        };
        agrees(fn, inputs.map((x) => [x]));
        expect((callable(fn)(5) as number)).toBe(1);
        expect((callable(fn)(-5) as number)).toBe(6);
        expect(stackify(fn).locals).toEqual(['f64', 'f64']);
    });

    test('an expression that writes a local stays', () => {
        // Condition 5: t's expression holds an `if` whose arm writes w, and w is read
        // between the expression and t's read — but the expression never reads w, so
        // condition 6 does not refuse the move. Only condition 5 does. Moving the
        // expression would move w's write past w's read: w would read 0, and the result
        // would be t alone.
        const fn: MathFunction = {
            params: ['f64'],
            result: 'f64',
            locals: ['f64', 'f64', 'f64'], // x, t, w
            ops: [
                { op: 'local.get', index: 0 },
                { op: 'const', type: 'f64', value: 0 },
                { op: 'pure', name: 'f64.lt' },
                {
                    op: 'if',
                    type: 'f64',
                    then: [
                        { op: 'local.get', index: 0 },
                        { op: 'const', type: 'f64', value: 1 },
                        { op: 'pure', name: 'f64.add' },
                        { op: 'local.set', index: 2 }, // w = x + 1, only on this path
                        { op: 'local.get', index: 0 },
                        { op: 'pure', name: 'f64.neg' }, // the arm leaves -x
                    ],
                    else: [{ op: 'local.get', index: 0 }],
                },
                { op: 'local.set', index: 1 }, // t = x < 0 ? -x : x
                { op: 'local.get', index: 2 },
                { op: 'const', type: 'f64', value: 10 },
                { op: 'pure', name: 'f64.mul' },
                { op: 'local.get', index: 1 },
                { op: 'pure', name: 'f64.add' },
            ],
        };
        agrees(fn, inputs.map((x) => [x]));
        // x < 0: t = -x and w = x+1, so the result is -x + 10(x+1); x ≥ 0: w keeps its
        // default 0, so the result is x.
        expect((callable(fn)(-3) as number)).toBe(-17);
        expect((callable(fn)(4) as number)).toBe(4);
        expect(stackify(fn).locals).toEqual(['f64', 'f64', 'f64']);
    });

    test('an operand written twice keeps the expression in place', () => {
        // Condition 6: t's expression reads v, and the list writes v a second time before
        // t's read. A moved expression would read the later v: (x+1)² + (x+1), not
        // x² + (x+1).
        const fn: MathFunction = {
            params: ['f64'],
            result: 'f64',
            locals: ['f64', 'f64', 'f64'], // x, v, t
            ops: [
                { op: 'local.get', index: 0 },
                { op: 'local.set', index: 1 },
                { op: 'local.get', index: 1 },
                { op: 'local.get', index: 1 },
                { op: 'pure', name: 'f64.mul' },
                { op: 'local.set', index: 2 },
                { op: 'local.get', index: 0 },
                { op: 'const', type: 'f64', value: 1 },
                { op: 'pure', name: 'f64.add' },
                { op: 'local.set', index: 1 },
                { op: 'local.get', index: 2 },
                { op: 'local.get', index: 1 },
                { op: 'pure', name: 'f64.add' },
            ],
        };
        agrees(fn, inputs.map((x) => [x]));
        expect((callable(fn)(2) as number)).toBe(7);
        expect(stackify(fn).locals).toEqual(['f64', 'f64', 'f64']);
    });

    test('a parameter the list writes keeps the expression in place', () => {
        // Condition 6, the parameter arm: t's expression reads x, and the list writes x.
        // A moved expression would read x after its write: (x+1)² + (x+1), not x² + (x+1).
        const fn: MathFunction = {
            params: ['f64'],
            result: 'f64',
            locals: ['f64', 'f64'], // x (written), t
            ops: [
                { op: 'local.get', index: 0 },
                { op: 'local.get', index: 0 },
                { op: 'pure', name: 'f64.mul' },
                { op: 'local.set', index: 1 },
                { op: 'local.get', index: 0 },
                { op: 'const', type: 'f64', value: 1 },
                { op: 'pure', name: 'f64.add' },
                { op: 'local.set', index: 0 },
                { op: 'local.get', index: 1 },
                { op: 'local.get', index: 0 },
                { op: 'pure', name: 'f64.add' },
            ],
        };
        agrees(fn, inputs.map((x) => [x]));
        expect((callable(fn)(2) as number)).toBe(7);
        expect(stackify(fn).locals).toEqual(['f64', 'f64']);
    });

    test('an operand written after the expression keeps it in place', () => {
        // Condition 6: v is written after t's expression reads it, so the expression read
        // the default 0. A moved expression would read the written v: 2x instead of x.
        const fn: MathFunction = {
            params: ['f64'],
            result: 'f64',
            locals: ['f64', 'f64', 'f64'], // x, v, t
            ops: [
                { op: 'local.get', index: 1 },
                { op: 'local.set', index: 2 },
                { op: 'local.get', index: 0 },
                { op: 'local.set', index: 1 },
                { op: 'local.get', index: 2 },
                { op: 'local.get', index: 1 },
                { op: 'pure', name: 'f64.add' },
            ],
        };
        agrees(fn, inputs.map((x) => [x]));
        expect((callable(fn)(5) as number)).toBe(5);
        expect(stackify(fn).locals).toEqual(['f64', 'f64', 'f64']);
    });

    test("sin, cos, exp, pow and % give the interpreter's bits after the rewrite", () => {
        // 20,000 seeded 32-bit patterns per argument, through the stack-form module,
        // against `runMath` on the unchanged list. The exhaustive sample run (MATH-08)
        // adds every special pattern and every 64th pattern of the rest, outside the gate.
        const view = new DataView(new ArrayBuffer(4));
        let seed = 0x5eed_cafe;
        const pattern = (): number => {
            seed = (seed + 0x6d2b79f5) | 0;
            let t = seed;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const at = (): number => {
            view.setUint32(0, Math.floor(pattern() * 4294967296));
            return view.getFloat32(0);
        };
        const singles: [string, MathFunction][] = [
            ['sin', SINF],
            ['cos', COSF],
            ['exp', EXPF],
        ];
        for (const [name, fn] of singles) {
            const run = callable(fn);
            for (let i = 0; i < 20_000; i++) {
                const x = at();
                expect(same(run(x), runMath(fn, [x])), `${name} of ${x}`).toBe(true);
            }
        }
        for (const [name, fn] of [
            ['^', POWF],
            ['%', MODF],
        ] as [string, MathFunction][]) {
            const run = callable(fn);
            for (let i = 0; i < 20_000; i++) {
                const a = at();
                const b = at();
                expect(same(run(a, b), runMath(fn, [a, b])), `${name} of ${a} ${b}`).toBe(true);
            }
        }
    });

    test('the rewrite shrinks sin, cos and pow, and grows no math function', () => {
        // Before the rewrite (measured 2026-12-06, Node 22.18): sinf 12,190, cosf 12,190,
        // powf 5,114, expf 1,472, modf 1,512. The prototype measured sinf/cosf 6,135 and
        // powf 2,668 after; the margins (14% and 20%) allow for differences between the
        // prototype and this code. expf and modf may not grow.
        expect(mathModule(SINF).length).toBeLessThanOrEqual(7_000);
        expect(mathModule(COSF).length).toBeLessThanOrEqual(7_000);
        expect(mathModule(POWF).length).toBeLessThanOrEqual(3_200);
        expect(mathModule(EXPF).length).toBeLessThanOrEqual(1_472);
        expect(mathModule(MODF).length).toBeLessThanOrEqual(1_512);
    });
});

// ── phase 9: `$fill` skips a leaf whose reads did not change, and the debug build ──

describe('wasm: skip unchanged leaves', () => {
    /** The module of one program, and a raw instance of it with its memory and table. */
    function raw(bytecode: Bytecode, stats = false) {
        const result = toWasm(bytecode, { stats });
        if (!result.ok) throw new Error(result.diagnostic.message);
        const module = new WebAssembly.Module(result.bytes);
        const [section] = WebAssembly.Module.customSections(module, 'moveby.host');
        const table = decodeHostTable(new Uint8Array(section));
        const exports = new WebAssembly.Instance(module, {}).exports;
        const memory = exports.$memory as WebAssembly.Memory;
        return {
            bytes: result.bytes,
            table,
            words: new Float32Array(memory.buffer),
            init: exports.$init as (...statics: number[]) => void,
            fill: exports.$fill as (...state: number[]) => void,
            reset: exports.$reset as () => void,
        };
    }

    /** Seeded frames over `width` slots: each frame changes a random subset of them. */
    function changingFrames(count: number, width: number): number[][] {
        let seed = 0x0bad_cafe;
        const next = (): number => {
            seed = (seed + 0x6d2b79f5) | 0;
            let t = seed;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const specials = [0, -0, NaN, Infinity, -Infinity];
        const value = (): number =>
            next() < 0.4 ? specials[Math.floor(next() * specials.length)] : Math.fround(-50 + 100 * next());
        let state = Array.from({ length: width }, value);
        const frames: number[][] = [];
        for (let i = 0; i < count; i++) {
            state = state.map((v) => (next() < 0.4 ? value() : v));
            frames.push([...state]);
        }
        return frames;
    }

    const MULTI =
        'dynamic { a, b, c }\nusing { k }\n' +
        'let g = a * k\n' +
        'out field x = g + 1\nout field y = b - x\nout field z = 7\n' +
        'object o = text("o") { u = c, v = y + c }\n' +
        'WHEN c > 0 { o.u = -c }';

    test('over every example, 200 seeded frames agree with the oracle', async () => {
        for (const name of EXAMPLES) {
            const text = await readFile(new URL(`../examples/${name}.moveby`, import.meta.url), 'utf8');
            const bytecode = await compileOf(text);
            const frames = changingFrames(200, bytecode.dynamicFields.length);
            // The oracle of a skipping instance is a fresh `init().draw` over the same frames:
            // its frames are `evaluate`'s for a program with no delta (`test/compile.test.ts`).
            const oracle = init(bytecode, {});
            const instance = instanceOf(bytecode);
            for (const state of frames) {
                const values = asValuesKeys(bytecode.dynamicFields, state);
                expect(instance.draw(values)).toEqual(oracle.draw(values));
            }
        }
        await agree(MULTI, { k: 3 }, changingFrames(200, 3));
    });

    test('a leaf whose reads did not change is not run', async () => {
        const bytecode = await compileOf('dynamic { a, b }\nout field x = a + 1\nout field y = b + 1');
        const m = raw(bytecode);
        const out = m.table.outOffset / 4;
        m.init();
        m.fill(1, 2);
        expect([m.words[out], m.words[out + 1]]).toEqual([2, 3]);
        // A sentinel in both leaves. Only `y`'s read changes, so only `y` runs. This is also
        // the contract's warning: a host write into `out[]` survives a skipped leaf.
        m.words[out] = 999;
        m.words[out + 1] = 999;
        m.fill(1, 5);
        expect([m.words[out], m.words[out + 1]]).toEqual([999, 6]);
        // Through the loader: the same state again gives the stored record.
        const instance = instanceOf(bytecode);
        expect(instance.draw({ a: 1, b: 2 })).toEqual({ x: 2, y: 3 });
        expect(instance.draw({ a: 1, b: 2 })).toEqual({ x: 2, y: 3 });
    });

    test('+0 to -0 runs the leaves that read the slot', async () => {
        const bytecode = await compileOf('dynamic { a, b }\nout field x = a\nout field y = b');
        const instance = loadWasm(bytesOf(bytecode)).init({});
        expect(instance.draw({ a: 0, b: 1 })).toEqual({ x: 0, y: 1 });
        expect(instance.draw({ a: -0, b: 1 })).toEqual({ x: -0, y: 1 });
        const debug = toWasm(bytecode, { stats: true });
        if (!debug.ok) throw new Error(debug.diagnostic.message);
        const counted = loadWasm(debug.bytes).init({}) as ReturnType<typeof init>;
        counted.draw({ a: 0, b: 1 });
        counted.draw({ a: -0, b: 1 });
        expect(counted.stats()).toEqual({
            x: { runs: 2, skips: 0, calls: 0 },
            y: { runs: 1, skips: 1, calls: 0 },
        });
    });

    test('the first $fill after $init runs every leaf', async () => {
        const bytecode = await compileOf('dynamic { a }\nusing { k }\nout field x = a + k\nout field z = 7');
        const m = raw(bytecode);
        const out = m.table.outOffset / 4;
        m.init(10);
        m.fill(1);
        expect([m.words[out], m.words[out + 1]]).toEqual([11, 7]);
        // A second `$init` with the same values, then the same state: both leaves run again,
        // the constant one included.
        m.words[out] = 999;
        m.words[out + 1] = 999;
        m.init(10);
        m.fill(1);
        expect([m.words[out], m.words[out + 1]]).toEqual([11, 7]);
        // And without `$init`, the same state runs nothing.
        m.words[out + 1] = 999;
        m.fill(1);
        expect(m.words[out + 1]).toBe(999);
    });

    test('a host write into a state slot of in[] does not reach the next change test', async () => {
        const bytecode = await compileOf('dynamic { a }\nout field x = a + 1');
        const m = raw(bytecode);
        const out = m.table.outOffset / 4;
        m.init();
        m.fill(4);
        m.words[0] = 123; // in[0]: the host writes the state slot itself
        m.words[out] = 999;
        m.fill(4); // the same value as the frame before: `last[]`, not `in[]`, decides
        expect(m.words[out]).toBe(999);
        expect(m.words[0]).toBe(4); // and `$fill` wrote the slot again
    });

    test('a rising edge that stores the old snapshot value again runs no leaf that reads only that slot', async () => {
        // `reset` turns the block off with no change of state, so the next frame is a rising
        // edge that writes the same value into the snapshot slot: nothing the leaf reads
        // changed, and it does not run.
        const source = 'dynamic { t }\nout field y = 0\nWHEN t > 1 { y = delta t }';
        const bytecode = await compileOf(source);
        const debug = toWasm(bytecode, { stats: true });
        if (!debug.ok) throw new Error(debug.diagnostic.message);
        const counted = loadWasm(debug.bytes).init({}) as ReturnType<typeof init>;
        const oracle = init(bytecode, {});
        for (const instance of [counted, oracle]) {
            instance.draw({ t: 5 });
            instance.reset();
            expect(instance.draw({ t: 5 })).toEqual({ y: 0 });
        }
        expect(counted.stats()).toEqual({ y: { runs: 1, skips: 1, calls: 0 } });
        expect(counted.stats()).toEqual(oracle.stats());
    });

    test('the memory holds no copy of a static slot or a snapshot slot', async () => {
        // in[W] · out[L] · last[n] · on[B] · memo · counts: `last[]` holds the n state slots
        // only. Here W = 2 state + 1 static + 1 snapshot, L = 2, n = 2, B = 1, and 2 leaves
        // plus no other zero-argument function in the memo, 8 bytes each.
        const source =
            'dynamic { t, u }\nusing { k }\nout field y = 0\nout field w = u * k\n' +
            'WHEN t > 1 { y = delta t }';
        const bytecode = await compileOf(source);
        expect(bytecode.recordWidth).toBe(4);
        const memoWords = 2 * bytecode.funcs.filter((f) => f.arity === 0).length;
        const m = raw(bytecode, true);
        expect(m.table.countsOffset).toBe(4 * (4 + 2 + 2 + 1 + memoWords));
    });

    test('the debug build\'s stats equal Instance.stats over every example and 200 seeded frames', async () => {
        const check = async (bytecode: Bytecode, statics: UsingValues, frames: number[][]) => {
            const debug = toWasm(bytecode, { stats: true });
            if (!debug.ok) throw new Error(debug.diagnostic.message);
            const counted = loadWasm(debug.bytes).init(statics) as ReturnType<typeof init>;
            const oracle = init(bytecode, statics);
            for (const state of frames) {
                const values = asValuesKeys(bytecode.dynamicFields, state);
                expect(counted.draw(values)).toEqual(oracle.draw(values));
            }
            expect(counted.stats()).toEqual(oracle.stats());
        };
        for (const name of EXAMPLES) {
            const text = await readFile(new URL(`../examples/${name}.moveby`, import.meta.url), 'utf8');
            const bytecode = await compileOf(text);
            await check(bytecode, {}, changingFrames(200, bytecode.dynamicFields.length));
        }
        await check(await compileOf(MULTI), { k: 3 }, changingFrames(200, 3));
        // Every scenario program of the memo feature, over its own frames.
        const cases = await featureCases('memo.feature');
        expect(cases.length).toBeGreaterThan(10);
        for (const { program, states } of cases) {
            await check(await compileOf(program), {}, states);
        }
    });

    test('the release build has no counter, no counts region and no stats()', async () => {
        /** The payload of one section, by id. */
        const section = (bytes: Uint8Array, id: number): Uint8Array => {
            let at = 8;
            while (at < bytes.length) {
                const sid = bytes[at++];
                let size = 0;
                let shift = 0;
                let byte: number;
                do {
                    byte = bytes[at++];
                    size |= (byte & 0x7f) << shift;
                    shift += 7;
                } while (byte & 0x80);
                if (sid === id) return bytes.subarray(at, at + size);
                at += size;
            }
            throw new Error(`no section ${id}`);
        };
        /** The LEB128 of an i32.const operand. */
        const sleb = (v: number): number[] => {
            const out: number[] = [];
            for (;;) {
                const b = v & 0x7f;
                v >>= 7;
                if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) {
                    out.push(b);
                    return out;
                }
                out.push(b | 0x80);
            }
        };
        for (const name of EXAMPLES) {
            const text = await readFile(new URL(`../examples/${name}.moveby`, import.meta.url), 'utf8');
            const bytecode = await compileOf(text);
            const release = raw(bytecode, false);
            const debug = raw(bytecode, true);
            expect(release.table.debug).toBe(false);
            expect(release.table.countsOffset).toBeUndefined();
            expect('stats' in loadWasm(release.bytes).init({})).toBe(false);
            // Remove every increment of a counts word from the debug code, and fix each
            // body's length: what is left is the release code, byte for byte.
            const counts = debug.table.countsOffset!;
            const leaves = debug.table.leaves.length;
            const code = section(debug.bytes, 10);
            const patterns: number[][] = [];
            for (let word = 0; word < 3 * leaves; word++) {
                const a = sleb(counts + 4 * word);
                patterns.push([0x41, ...a, 0x41, ...a, 0x28, 2, 0, 0x41, 1, 0x6a, 0x36, 2, 0]);
            }
            let removed = 0;
            // Each body's length moves with the strip, so the compare is body by body.
            const bodies = (bytes: ArrayLike<number>): number[][] => {
                let at = 0;
                const u = (): number => {
                    let r = 0;
                    let s = 0;
                    let b: number;
                    do {
                        b = bytes[at++];
                        r |= (b & 0x7f) << s;
                        s += 7;
                    } while (b & 0x80);
                    return r >>> 0;
                };
                const count = u();
                const out: number[][] = [];
                for (let f = 0; f < count; f++) {
                    const size = u();
                    out.push(Array.from({ length: size }, (_, j) => bytes[at + j]));
                    at += size;
                }
                return out;
            };
            const strip = (body: number[]): number[] => {
                const kept: number[] = [];
                for (let i = 0; i < body.length; ) {
                    const hit = patterns.find((p) => p.every((b, j) => body[i + j] === b));
                    if (hit) {
                        i += hit.length;
                        removed++;
                    } else {
                        kept.push(body[i++]);
                    }
                }
                return kept;
            };
            expect([name, bodies(code).map(strip)]).toEqual([name, bodies(section(release.bytes, 10))]);
            expect(removed).toBeGreaterThanOrEqual(2 * leaves); // a run and a skip per leaf
        }
    });
});

describe('toWasm limits', () => {
    const names = (prefix: string, count: number): string[] =>
        Array.from({ length: count }, (_, i) => `${prefix}${i}`);
    const refusal = (b: Bytecode): string => {
        const result = toWasm(b);
        return result.ok ? 'ok' : result.diagnostic.kind;
    };
    /** `count` leaves of `Push 1`, hand-built: the compiler is not what this measures. */
    const leaves = (count: number, frame = 0): Bytecode => ({
        code: Array.from({ length: count }, () => [{ op: 'Push', value: 1 } as const, { op: 'Ret' } as const]).flat(),
        funcs: Array.from({ length: count }, (_, i) => ({ name: `y${i}`, entry: 2 * i, len: 2, arity: 0, frame })),
        recordWidth: 0,
        dynamicFields: [],
        usingInputs: [],
        blocks: [],
        outputs: Array.from({ length: count }, (_, i) => ({ name: `y${i}`, type: 'field' as const, func: i, reads: [] })),
    });

    test('1,001 dynamic inputs give too_many_params', async () => {
        const b = await compileOf(`dynamic { ${names('a', 1001).join(', ')} }\nout field y = a0\n`);
        expect(refusal(b)).toBe('too_many_params');
        const result = toWasm(b);
        expect(result.ok ? '' : result.diagnostic.message).toMatch(/`\$fill` takes 1001 parameters, one per dynamic input.*1000/);
    });

    test('1,001 using inputs give too_many_params', async () => {
        const b = await compileOf(`using { ${names('u', 1001).join(', ')} }\nout field y = u0\n`);
        expect(refusal(b)).toBe('too_many_params');
    });

    test('a let with 1,001 parameters gives too_many_params', async () => {
        const params = names('p', 1001);
        const b = await compileOf(
            `let f ${params.join(' ')} = p0 + p1000\nout field y = f(${params.map((_, i) => i).join(', ')})\n`,
            false,
        );
        expect(refusal(b)).toBe('too_many_params');
        // The program still runs on `init`: 0 + 1000.
        expect(init(b, {}).draw({})).toEqual({ y: 1000 });
    });

    test('1,000 parameters give a module that loads', async () => {
        const dynamic = await compileOf(`dynamic { ${names('a', 1000).join(', ')} }\nout field y = a999\n`);
        const values = Object.fromEntries(names('a', 1000).map((n, i) => [n, i]));
        expect(instanceOf(dynamic).draw(values)).toEqual({ y: 999 });
        const using = await compileOf(`using { ${names('u', 1000).join(', ')} }\nout field y = u999\n`);
        expect(instanceOf(using, Object.fromEntries(names('u', 1000).map((n, i) => [n, i]))).draw({})).toEqual({ y: 999 });
        const params = names('p', 1000);
        const call = await compileOf(
            `let f ${params.join(' ')} = p0 + p999\nout field y = f(${params.map((_, i) => i).join(', ')})\n`,
            false,
        );
        expect(instanceOf(call).draw({})).toEqual({ y: 999 });
    });

    test('50,000 leaves give too_many_locals', () => {
        // `$fill` holds one condition local and one change bit per leaf: 50,000 leaves make
        // 50,001 locals. The refusal comes before anything is encoded. A module of 49,999
        // leaves is not built here: `toWasm` takes about three minutes on it (measured
        // 2026-12-01), and the frame boundary below checks the same count.
        expect(refusal(leaves(50_000))).toBe('too_many_locals');
    });

    test('a frame of 50,000 gives too_many_locals, not depth', () => {
        expect(refusal(leaves(1, 50_000))).toBe('too_many_locals');
        // A program function holds its frame and four scratch locals: a frame of 49,996 is
        // 50,000 locals, the most a function may hold. Its module loads and draws. One more
        // is over the limit.
        const most = leaves(1, 49_996);
        expect(refusal(most)).toBe('ok');
        expect(loadWasm(bytesOf(most)).init({}).draw({})).toEqual({ y0: 1 });
        expect(refusal(leaves(1, 49_997))).toBe('too_many_locals');
    });

    test('a frame of 2^32 gives too_many_locals', () => {
        expect(refusal(leaves(1, 2 ** 32))).toBe('too_many_locals');
    });

    test('a body over 7,654,321 bytes gives body_too_long', () => {
        // `1 + 1 + … + 1`: `f32.const` is five bytes and `f32.add` one, so `pairs` additions
        // make a body of 6 · pairs + 9 bytes (measured). 1,275,718 pairs are 7,654,317 bytes,
        // the longest body under the limit; one more pair is 7,654,323.
        const sum = (pairs: number): Bytecode => {
            const code: Op[] = [{ op: 'Push', value: 1 }];
            for (let i = 0; i < pairs; i++) code.push({ op: 'Push', value: 1 }, { op: 'Add' });
            code.push({ op: 'Ret' });
            return {
                code,
                funcs: [{ name: 'y', entry: 0, len: code.length, arity: 0, frame: 0 }],
                recordWidth: 0,
                dynamicFields: [],
                usingInputs: [],
                blocks: [],
                outputs: [{ name: 'y', type: 'field', func: 0, reads: [] }],
            };
        };
        const over = toWasm(sum(1_275_719));
        expect(over.ok ? 'ok' : over.diagnostic.kind).toBe('body_too_long');
        expect(over.ok ? '' : over.diagnostic.message).toContain('7654323 bytes');
        expect(loadWasm(bytesOf(sum(1_275_718))).init({}).draw({})).toEqual({ y: 1_275_719 });
    }, 60_000);
});
