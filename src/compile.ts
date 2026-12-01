// The compiler: a `moveby-lang` source file becomes bytecode that `src/verify.ts` checks and
// `evaluate` and the WebAssembly module run.
//
// Seven stages. Each one names what it rejects, because every error in this language is a
// compile-time error. After compile, `src/verify.ts` refuses bytecode that no compile wrote, and
// a call refuses its own input: a short record, a missing using value, a missing dynamic value.
//
//   1. collect    join the files (`src/modules.ts`), expand every `move` into an instance, and
//                 gather the input record, the outputs, and the functions
//   2. resolve    give every name one target, per expression, with its scope
//   3. acyclic    reject recursion over the resolved edges, so every run ends
//   4. check      arity, and the first-order rule
//   5. emit       walk each function body to postfix, with jump placeholders
//   5b fold       compute the constants, and drop the code that cannot run
//   6. link       lay the functions out, then patch call targets and jump offsets
//
// Stages 2 and 4 run inside one pass over every unit; the order of the reports is stage 3
// first, then the rest. Stage 5b changes code only into code that gives the same bits for every
// input (commitment 7): it computes in `f32`, one instruction at a time, with the arithmetic of
// `src/evaluate.ts`, and it never reassociates. The shape the author wrote is no longer the
// shape that runs; `.claude/tasks/fold.md` states the rules, and `src/fold.ts` applies them.

import type {
    DynamicDecl,
    Expression,
    FieldDecl,
    FunDecl,
    ImportDecl,
    InputField,
    Interpolate,
    MoveDecl,
    ObjectDecl,
    Program as AstProgram,
    Ref,
    UsingDecl,
    WhenDecl,
} from './generated/ast.js';
import {
    isBinary,
    isCall,
    isDelta,
    isDynamicDecl,
    isFunDecl,
    isFieldDecl,
    isIfElse,
    isImplicitMul,
    isImportDecl,
    isInterpolate,
    isLetIn,
    isMoveDecl,
    isNegate,
    isNumberLiteral,
    isObjectDecl,
    isRef,
    isUsingDecl,
    isWhenDecl,
} from './generated/ast.js';
import { foldStage } from './fold.js';
import {
    exportsOf,
    fileGraph,
    instancesOf,
    itemsUnder,
    labelsOf,
    lineOf,
    type Directive,
    type Exported,
    type Instance,
    type SourceFile,
} from './modules.js';

// ── the instruction set; `src/verify.ts` gives each one its stack effect ────────────

export type Op =
    | { op: 'Push'; value: number }
    | { op: 'LoadInput'; index: number }
    | { op: 'LoadLocal'; index: number }
    | { op: 'StoreLocal'; index: number }
    | { op: 'Call'; target: number; arity: number; fpDelta: number }
    | { op: 'Jump'; target: number }
    | { op: 'JumpIfFalse'; target: number }
    | { op: Nullary };

/** Every operation that carries no immediate. */
export type Nullary =
    | 'Add' | 'Sub' | 'Mul' | 'Div' | 'Mod' | 'Pow' | 'Neg'
    | 'Sin' | 'Cos' | 'Sqrt' | 'Abs' | 'Sign' | 'Exp'
    | 'Max' | 'Min' | 'Step' | 'Mix' | 'Clamp' | 'Select'
    | 'Lt' | 'Gt' | 'Le' | 'Ge' | 'Eq'
    | 'Ret';

export interface Func {
    name: string;
    entry: number;
    len: number;
    arity: number;
    frame: number;
}

/** One field output: a named number, computed by its own leaf function. */
export interface FieldOutput {
    name: string;
    type: 'field';
    /** Index into `funcs` of this output's leaf. */
    func: number;
    /**
     * The read-set of this leaf: every slot of the input record its code can read, in
     * ascending order and each once. A leaf reads the record only through `LoadInput`, so the
     * set holds the slots of its own `LoadInput`s and of those in every function it calls,
     * through any depth, in either arm of every branch.
     *
     * `Instance.draw` runs a leaf again only when a slot in its read-set changed
     * (`src/evaluate.ts`). A set that missed a slot would return a stale value there, so the
     * set comes from the linked code, which is what runs.
     */
    reads: number[];
}

/** One leaf of an object output: one property, computed by its own function. */
export interface ObjectPropertyLeaf {
    name: string;
    /** Index into `funcs` of this property's leaf. */
    func: number;
    /** The read-set of this property's leaf, as `FieldOutput.reads` defines it. */
    reads: number[];
}

/** One argument of a call kind, as the bytecode carries it. */
export type KindValue =
    | { kind: 'literal'; /** The literal, as the author wrote it. */ value: number | string }
    | {
          kind: 'using';
          /** The using leaf's wire slot; its value is `$args[i]` in every frame. */
          slot: number;
          /** The root's path of that leaf. */
          path: string;
      }
    | {
          /** A using input of a moved file whose `with` sets it to an expression. */
          kind: 'computed';
          /** Index into `funcs` of the value: it reads only using slots and constants. */
          func: number;
          /** The leaf's path in the file that declares the object. */
          path: string;
      };

/** The kind of an object, as the output table carries it: every kind is a call. */
export type ObjectKind = {
    type: 'call';
    /** The call's name. The language knows no kind name. */
    name: string;
    /**
     * The name's number: its index in the manifest's sorted `kinds`. It is `$kind` in
     * every frame of the object.
     */
    id: number;
    /** The arguments: literals and using paths, as the author wrote them. */
    args: KindValue[];
};

/** One object output: a named record of properties, one leaf per property. */
export interface ObjectOutput {
    name: string;
    type: 'object';
    kind: ObjectKind;
    properties: ObjectPropertyLeaf[];
}

export type OutputEntry = FieldOutput | ObjectOutput;

export interface Bytecode {
    code: Op[];
    funcs: Func[];
    recordWidth: number;
    /**
     * Dynamic-input leaf paths in wire order, so a host knows what to write and in which
     * slot. A bare leaf's path is its name; a member of a group is `camera.x`.
     */
    dynamicFields: string[];
    /**
     * Using-input leaf paths in wire order. They sit in the slots directly after the
     * dynamic inputs; the host supplies their values once, at `init`.
     */
    usingInputs: string[];
    /**
     * The blocks that use `delta`, in the order the instance steps them. The snapshot slots
     * sit directly after the using inputs, so `recordWidth` is the width of the whole record:
     * dynamic inputs, using inputs, snapshot slots.
     */
    blocks: BlockEntry[];
    /** The output table: one entry per output value, in output order. */
    outputs: OutputEntry[];
}

/** One `(field, snapshot slot)` pair of a block that uses `delta`. */
export interface DeltaField {
    /** The dynamic input's path, as the author wrote it: a bare name, or `camera.x`. */
    name: string;
    /** The field's wire slot in the record. */
    slot: number;
    /** The snapshot slot that holds the field's value at the block's rising edge. */
    snap: number;
}

/** One `WHEN` block that uses `delta`: what the instance steps once per frame. */
export interface BlockEntry {
    /** Index into `funcs` of the block's condition function, named `$when_<n>`. */
    cond: number;
    /** `file:line` of the `WhenDecl`, from the CST. A block's line is its key. */
    at: string;
    /** The block's position in the file, so a host can list snapshots in file order. */
    when: number;
    /** One entry per distinct dynamic input the block names with `delta`, in first-use order. */
    fields: DeltaField[];
}

export interface Diagnostic {
    message: string;
    /** The source construct the message is about, when one is identifiable. */
    at?: string;
}

/** One field output as the manifest reports it. */
export interface FieldManifestOutput {
    name: string;
    type: 'field';
    /** `file:line` of the declaration, from the CST. */
    at: string;
}

/** One object output as the manifest reports it. */
export interface ObjectManifestOutput {
    name: string;
    type: 'object';
    kind: {
        /** The call's name. */
        name: string;
        /** The name's number: its index in `Manifest.kinds`. */
        id: number;
        /**
         * A literal as the author wrote it. A using argument names the root's leaf that
         * holds its value. `computed` names a leaf of a moved file whose `with` sets it to
         * an expression: the value is in `$args` only.
         */
        args: (number | string | { using: string } | { computed: string })[];
    };
    /** Property names in declaration order. */
    properties: string[];
    /** `file:line` of the declaration, from the CST. */
    at: string;
}

export type ManifestOutput = FieldManifestOutput | ObjectManifestOutput;

/**
 * What the program declares, for a host that validates the program against its own rules:
 * the kind names, the required properties, the assets. The language checks none of that.
 */
export interface Manifest {
    /**
     * Every kind name of the program, in name order. A name's index is its number, so a
     * host reads `$kind` against this list — a new name moves the numbers after it.
     */
    kinds: string[];
    dynamic: string[];
    using: string[];
    outputs: ManifestOutput[];
    /**
     * Each `delta` block as `{ index, at }`, in file order. `index` is the key a
     * `snapshots()` entry reports; `at` is the block's `file:line`. A program with no
     * block gives `[]`.
     */
    blocks: { index: number; at: string; instance?: string }[];
}

export type CompileResult =
    | { ok: true; bytecode: Bytecode; manifest: Manifest; warnings: Diagnostic[]; links: Link[] }
    | { ok: false; errors: Diagnostic[]; warnings: Diagnostic[]; links: Link[] };

// ── links ───────────────────────────────────────────────────────────────────────

/** A 0-based span of source text: line and character. Langium's own `Range` shape. */
export interface Range {
    start: { line: number; character: number };
    end: { line: number; character: number };
}

/** What one name resolved to: the resolve walk's kinds, plus the builtin and curve names. */
export type LinkKind =
    /** An output field read by name, a sibling, or a dotted read; `path` is the leaf's name. */
    | 'leaf'
    /** A using input, or a dynamic input; the target tells which. */
    | 'input'
    /** A parameter, or a `let … in` binding. */
    | 'local'
    /** A call of, or a bare read of, a `let` function. */
    | 'func'
    /** `pi` or `tau`. */
    | 'constant'
    /** The object half of a dotted read. */
    | 'object'
    /** The name of a `move … as`, at the head of a child output's path. */
    | 'instance'
    /** A call of one of the twelve builtins. */
    | 'builtin'
    /** The curve of an `interpolate`. */
    | 'curve';

/** One resolved name: where the program reads it, and the declaration it names. */
export interface Link {
    /** The read: the ID's own characters. */
    ref: Range;
    kind: LinkKind;
    /** What the name resolved to: a leaf is `object.property` or the bare field name; the rest is the bare name. */
    path: string;
    /** The declaration the name resolves to, or null when it has none. */
    target: Range | null;
    /** The uri of the file `target` sits in, when it is not the file being compiled. */
    targetFile?: string;
}

// ── builtins ────────────────────────────────────────────────────────────────────

/** The twelve builtins, with their arity. Argument order matches the runtime's stack order. */
const BUILTINS: Record<string, { arity: number; op: Nullary }> = {
    sin: { arity: 1, op: 'Sin' },
    cos: { arity: 1, op: 'Cos' },
    sqrt: { arity: 1, op: 'Sqrt' },
    abs: { arity: 1, op: 'Abs' },
    sign: { arity: 1, op: 'Sign' },
    exp: { arity: 1, op: 'Exp' },
    max: { arity: 2, op: 'Max' },
    min: { arity: 2, op: 'Min' },
    step: { arity: 2, op: 'Step' },
    mix: { arity: 3, op: 'Mix' },
    clamp: { arity: 3, op: 'Clamp' },
    select: { arity: 4, op: 'Select' },
};

const COMPARISONS: Record<string, Nullary> = {
    '<': 'Lt',
    '>': 'Gt',
    '<=': 'Le',
    '>=': 'Ge',
    '==': 'Eq',
};

/**
 * The builtin a call names, or `undefined`. An own-key check: a plain `BUILTINS[name]` would
 * find `constructor` and `toString` on `Object.prototype` and treat them as builtins.
 */
function builtinOf(name: string): { arity: number; op: Nullary } | undefined {
    return Object.hasOwn(BUILTINS, name) ? BUILTINS[name] : undefined;
}

// ── interpolate curves ──────────────────────────────────────────────────────────

/** The curve of an `interpolate` with no curve clause. `[linear]` names it too. */
const LINEAR = 'linear';

/**
 * The spring curves: beat-lang's four presets as `stiffness` and `damping`
 * (`wasm-engine/src/spring.rs`, `Preset::kc`), plus `stretch`. A spring approaches its target
 * for ever, so each curve runs `stretch` times faster than beat's: `stretch` is the point after
 * which at most 0.01% of the move remains, rounded up to three decimals.
 */
const SPRINGS: Record<string, { stiffness: number; damping: number; stretch: number }> = {
    gentle: { stiffness: 120, damping: 14, stretch: 2.273 },
    wobbly: { stiffness: 180, damping: 12, stretch: 2.154 },
    stiff: { stiffness: 210, damping: 20, stretch: 2.378 },
    noWobble: { stiffness: 170, damping: 26, stretch: 2.897 },
};

/** How fast every preset's envelope decays (`spring.rs`, `GAMMA_U`). */
const SPRING_DECAY = 4;

/** The name of a curve's helper function. `$` is outside `ID`, so no program can spell it. */
function springHelper(curve: string): string {
    return `$spring_${curve}`;
}

/**
 * The body of one spring's helper: from the progress `u` to the part of the move that remains,
 *
 *   exp(-decay·u) · (cos(swing·u) + ratio · sin(swing·u))
 *
 * The three constants are the compiler's own. They are computed here once, in `f32` and in the
 * order `spring.rs` uses, with `stretch` folded in.
 */
function springFunction(curve: string): { code: Op[]; frame: number; arity: number } {
    const f32 = Math.fround;
    const { stiffness, damping, stretch } = SPRINGS[curve];
    const zeta = f32(damping / f32(2 * f32(Math.sqrt(stiffness))));
    const omega = f32(f32(SPRING_DECAY / zeta) * f32(Math.sqrt(f32(1 - f32(zeta * zeta)))));
    const decay = f32(SPRING_DECAY * f32(stretch));
    const swing = f32(omega * f32(stretch));
    const ratio = f32(SPRING_DECAY / omega);

    const push = (value: number): Op => ({ op: 'Push', value });
    const u = (): Op => ({ op: 'LoadLocal', index: 0 });
    const code: Op[] = [
        push(-decay), u(), { op: 'Mul' }, { op: 'Exp' },
        push(swing), u(), { op: 'Mul' }, { op: 'Cos' },
        push(ratio), push(swing), u(), { op: 'Mul' }, { op: 'Sin' }, { op: 'Mul' },
        { op: 'Add' },
        { op: 'Mul' },
        { op: 'Ret' },
    ];
    return { code, frame: 1, arity: 1 };
}

const ARITHMETIC: Record<string, Nullary> = {
    '+': 'Add',
    '-': 'Sub',
    '*': 'Mul',
    '/': 'Div',
    '%': 'Mod',
    '^': 'Pow',
};

// ── constants ───────────────────────────────────────────────────────────────────

/**
 * The named constants: `pi`, the `f32` value nearest π — bits `0x40490FDB` — and `tau`, the
 * `f32` value nearest 2π — bits `0x40C90FDB`. A bare name resolves here before every other
 * name, and no declaration may take either name (OQ1 (a), owner, 2026-11-30), so nothing can
 * shadow a constant. There is no instruction and no call: emit is one `Push`.
 */
const CONSTANTS: Record<string, number> = {
    pi: Math.fround(Math.PI),
    tau: Math.fround(2 * Math.PI),
};

/** The value the constant a name names holds, or `undefined`. An own-key check, like `builtinOf`. */
function constantOf(name: string): number | undefined {
    return Object.hasOwn(CONSTANTS, name) ? CONSTANTS[name] : undefined;
}

/**
 * Reject a declaration that takes a constant's name. `site` names the declaration slot, so
 * the message says what is wrong and what the rule is (§10, Craft rules).
 */
function rejectConstantName(errors: Diagnostic[], name: string, site: string): void {
    if (!Object.hasOwn(CONSTANTS, name)) return;
    errors.push({
        message:
            `\`${name}\` is a constant, so it cannot name ${site}. ` +
            'moveby-lang keeps `pi` and `tau` for the f32 values nearest π and 2π; ' +
            'no declaration can shadow one.',
        at: name,
    });
}

// The word `delta` is a grammar keyword: the lexer emits it as one everywhere, so a name
// slot that takes an ID cannot spell it, and an expression that holds it always introduces
// the `delta` form. No compiler-side name check is needed — the grammar is the check.

// ── the blocks that use `delta` ─────────────────────────────────────────────────

/**
 * One `WHEN` block that uses `delta` in a target value, collected before the units resolve
 * so every `delta f` in it can find its snapshot slot. Slots are handed out in file order,
 * one per pair of block and field; two blocks never share a slot.
 */
interface DeltaBlock {
    /** The declaration's position among the top-level `WHEN`s, for the `$when_<n>` name. */
    index: number;
    /** `file:line` of the `WhenDecl`, from the CST. A block's line is its key. */
    at: string;
    /** The condition expression, shared with the leaves the block folds into. */
    condition: Expression;
    /** Snapshot slot per dynamic-input path, assigned in first-use order. */
    slots: Map<string, number>;
    /** The fields in first-use order, with their wire slots and snapshot slots. */
    fields: { name: string; slot: number; snap: number }[];
}

/** One `WHEN` of the combined program: the instance it belongs to, and its `file:line`. */
interface ProgramWhen {
    decl: WhenDecl;
    owner: Instance;
    view: View;
    at: string;
}

/**
 * Collect the blocks that use `delta`, in the order of the combined program, and hand out
 * their snapshot slots. A block's index is its position among all the program's `WHEN`s, a
 * moved file's in place of its `move` line (owner, OQ6). `base` is the first free slot of
 * the record — directly after the using inputs — so a program with no `delta` gains no slot
 * and its record keeps its old width.
 */
function collectDeltaBlocks(whens: readonly ProgramWhen[], base: number): DeltaBlock[] {
    const blocks: DeltaBlock[] = [];
    let nextSlot = 0;
    whens.forEach(({ decl: w, view, at }, index) => {
        let block: DeltaBlock | undefined;
        for (const t of w.targets) {
            if (!usesDelta(t.value)) continue;
            block ??= {
                index,
                at,
                condition: w.condition,
                slots: new Map(),
                fields: [],
            };
            nameDeltaFields(t.value, (name) => {
                if (block!.slots.has(name)) return;
                const slot = slotOf(view.inputs.get(name));
                if (slot === undefined) return; // the resolve stage reports the name
                const snap = base + nextSlot++;
                block!.slots.set(name, snap);
                block!.fields.push({ name, slot, snap });
            });
        }
        if (block) blocks.push(block);
    });
    return blocks;
}

/** Does this expression contain a `delta` anywhere inside it? */
function usesDelta(e: Expression): boolean {
    if (isDelta(e)) return true;
    if (isNegate(e)) return usesDelta(e.operand);
    if (isImplicitMul(e) || isBinary(e)) return usesDelta(e.left) || usesDelta(e.right);
    if (isLetIn(e)) return usesDelta(e.value) || usesDelta(e.body);
    if (isIfElse(e)) {
        return usesDelta(e.condition) || usesDelta(e.whenTrue) || usesDelta(e.whenFalse);
    }
    if (isInterpolate(e)) return interpolateOperands(e).some(usesDelta);
    if (isCall(e)) return e.args.some(usesDelta);
    return false;
}

/** Visit each distinct dynamic-input path that the `delta` forms of one expression name. */
function nameDeltaFields(e: Expression, visit: (name: string) => void): void {
    if (isDelta(e)) {
        if (isRef(e.operand)) visit(refPath(e.operand));
        return;
    }
    if (isNegate(e)) return nameDeltaFields(e.operand, visit);
    if (isImplicitMul(e) || isBinary(e)) {
        nameDeltaFields(e.left, visit);
        nameDeltaFields(e.right, visit);
        return;
    }
    if (isLetIn(e)) {
        nameDeltaFields(e.value, visit);
        nameDeltaFields(e.body, visit);
        return;
    }
    if (isIfElse(e)) {
        nameDeltaFields(e.condition, visit);
        nameDeltaFields(e.whenTrue, visit);
        nameDeltaFields(e.whenFalse, visit);
        return;
    }
    if (isInterpolate(e)) return interpolateOperands(e).forEach((o) => nameDeltaFields(o, visit));
    if (isCall(e)) return e.args.forEach((a) => nameDeltaFields(a, visit));
}

/**
 * The frame slots of one `interpolate`, as offsets from its first slot. The five operands come
 * first, in the order `interpolateOperands` gives them, then the progress `u`.
 */
const INTERPOLATE_SLOT = {
    input: 0,
    inputStart: 1,
    inputEnd: 2,
    outputStart: 3,
    outputEnd: 4,
    progress: 5,
} as const;

const INTERPOLATE_SLOTS = Object.keys(INTERPOLATE_SLOT).length;

/** The five operands of an `interpolate`, in source order. */
function interpolateOperands(e: Interpolate): Expression[] {
    return [e.input, e.inputStart, e.inputEnd, e.outputStart, e.outputEnd];
}

/** One unit to emit: an output leaf, or a named `let` function. */
interface EmitUnit {
    name: string;
    params: string[];
    body: Expression;
    /** The enclosing object, when this unit is a property leaf of it. */
    owner?: string;
    /** The property names of that object: what a bare name can read inside the block. */
    siblings?: Set<string>;
    /** The `let` declaration, when this unit is a function: it holds the params' own IDs. */
    decl?: FunDecl;
    /** What each name means where this unit's body sits. */
    view: View;
    /** The `with` binding whose value this unit computes, and where it is written. */
    given?: { name: string; at: string };
}

// ── resolved names ──────────────────────────────────────────────────────────────

/** What one name occurrence means. Resolution gives each name exactly one target. */
type Resolved =
    | { kind: 'local'; slot: number }
    | { kind: 'input'; slot: number }
    /** A read of an output value: a `Call` to that leaf. */
    | { kind: 'leaf'; name: string }
    /** A call of, or a bare read of, a zero-parameter `let` function. */
    | { kind: 'func'; name: string; arity: number }
    /** A bare `pi` or `tau`: one `Push` of the f32 constant. */
    | { kind: 'constant'; value: number }
    /** A `delta f`: read the field, then the slot that holds it at the block's rising edge. */
    | { kind: 'delta'; slot: number; snap: number }
    /** An `interpolate`: `base` is the first of its frame slots, `spring` its curve's helper. */
    | { kind: 'interpolation'; base: number; spring: string | undefined }
    /** A fault the resolve stage already reported; emit keeps the stack shape. */
    | { kind: 'zero' };

/** What one input leaf of a view reads. */
type Binding =
    /** A slot of the record; `path` is the root's leaf there. */
    | { kind: 'slot'; slot: number; path: string }
    /** A `with` that sets a literal. */
    | { kind: 'constant'; value: number }
    /** A `with` that sets an expression: the unit that computes it. */
    | { kind: 'computed'; unit: string };

/** The slot a binding reads, when it reads one. */
function slotOf(binding: Binding | undefined): number | undefined {
    return binding?.kind === 'slot' ? binding.slot : undefined;
}

/** One function a view can call, under the name that view writes. */
interface FuncEntry {
    decl: FunDecl;
    /** The unit it compiles to, unique across the program. */
    unit: string;
    /** The declaration's own ID, and its file, for links. */
    span: Range | undefined;
    file: number;
}

const ZERO: Resolved = { kind: 'zero' };

/** One output leaf a view can read: its unit, and where it is declared. */
interface LeafEntryOf {
    unit: string;
    span: Range | undefined;
    file: number;
}

/** One named move a path can pass through: the file it names, and where its `as` is. */
interface InstanceEntryOf {
    moved: string;
    span: Range | undefined;
    file: number;
}

/** One object a view can read through: its property names, and where it is declared. */
interface ObjectEntryOf {
    properties: Set<string>;
    span: Range | undefined;
    file: number;
}

/**
 * What each name means where an expression sits: one file's top-level namespace, with the
 * names its `import`s bring. A name inside a file never reads a name of another file; only
 * imported functions cross.
 */
interface View {
    /** The file the reads of this view sit in: an index into the program's files. */
    file: number;
    /**
     * The input leaves, keyed by dotted path. A bare leaf's key is its name; a member of a
     * group is keyed by the path a read writes: `camera.x`.
     */
    inputs: Map<string, Binding>;
    /** The paths that name a group: they hold members, and are not values. */
    groups: Set<string>;
    /** How many of the leading record slots are dynamic inputs. */
    stateWidth: number;
    funcs: Map<string, FuncEntry>;
    /**
     * Every output the file can read by name: its own, and those of the files it moves,
     * each under the key the file writes.
     */
    fields: Map<string, LeafEntryOf>;
    objects: Map<string, ObjectEntryOf>;
    /** Each property leaf, keyed `object.property`. */
    properties: Map<string, LeafEntryOf>;
    /** The names of the named moves under the file, each as the path that reaches it. */
    instances: Map<string, InstanceEntryOf>;
    spans: DeclSpans;
    /**
     * The view of a file that is only imported from. Its inputs and outputs do not exist in
     * the program, so a read of one is recorded and the import is refused (owner, OQ1).
     */
    imported: boolean;
}

interface WalkScope {
    /** The enclosing object, when the walk is inside its block. */
    owner: string | undefined;
    siblings: Set<string>;
    /** This expression's local bindings. Fresh per expression; a binding never crosses one. */
    slots: Map<string, number>;
    /** The declaration span of each local: the parameter's or the binding's own ID. */
    binds: Map<string, Range>;
    /** The unit's shared slot counter, so separate expressions of one leaf never collide. */
    frame: { n: number };
    /** The block that owns the expression, which makes `delta` legal in it. */
    deltaBlock?: DeltaBlock;
}

/**
 * The declaration site of every name a read can resolve to: each one's own ID. The resolve
 * walk reads this table beside every `targets.set`, so a link's target is the declaration.
 */
interface DeclSpans {
    /** A dynamic input's ID inside `dynamic { … }`, keyed by its dotted path. */
    state: Map<string, Range>;
    /** A using input's ID inside `using { … }`, keyed by its dotted path. */
    static: Map<string, Range>;
    /** A field output's ID in its `out field` line. */
    outputs: Map<string, Range>;
    /** An object's ID in its `object` declaration. */
    objects: Map<string, Range>;
    /** A property's ID inside its object block, keyed `object.property`. */
    properties: Map<string, Range>;
    /** A function's ID in its `let` line. */
    funcs: Map<string, Range>;
}

/** The links side-output: the links of the compiled file, as the walk finds them. */
interface LinkTable {
    /** The uri of each file of the program. */
    uris: string[];
    /** One entry per resolved name, in walk order. */
    links: Link[];
}

/**
 * Record one resolved name beside its `targets.set`: the read's span, and the declaration.
 * Only a read in the compiled file becomes a link: the reads of another file are that
 * file's own compile's to report.
 */
function record(
    view: View,
    table: LinkTable,
    ref: Range | undefined,
    kind: LinkKind,
    path: string,
    target: Range | undefined | null,
    targetFile: number = view.file,
): void {
    if (ref === undefined) return; // a synthetic node the parser did not build carries no span
    if (view.file !== 0) return;
    table.links.push({
        ref,
        kind,
        path,
        target: target ?? null,
        ...(targetFile !== 0 ? { targetFile: table.uris[targetFile] } : {}),
    });
}

interface ResolvedUnit {
    name: string;
    /** The body emit walks: the author's expression, or the WHEN-lowered join of it. */
    body: Expression;
    targets: Map<Expression, Resolved>;
    /** Every leaf or function this unit's body calls, directly. */
    callees: Set<string>;
    frame: number;
    /** The first of each kind of name this unit reads directly. */
    reads: DirectReads;
}

/** What the rules about a unit's reads need to know, each the first the body names. */
interface DirectReads {
    /** Any input of the unit's own file: an imported function reads none (OQ1). */
    input?: string;
    /** A dynamic input: a `with` value reads none. */
    dynamic?: string;
    /** An output, a value of the frame. */
    output?: string;
}

/** One `WHEN` override that targets one output, in file order. */
interface WhenPiece {
    condition: Expression;
    value: Expression;
    /** The block that owns the value, when that block uses `delta`. */
    block?: DeltaBlock;
}

/**
 * A synthetic `if` node for the WHEN lowering. The pieces were resolved before the join, so
 * the tree emit walks is already resolved; no Langium parser built it.
 */
function ifElse(condition: Expression, whenTrue: Expression, whenFalse: Expression): Expression {
    return { $type: 'IfElse', condition, whenTrue, whenFalse } as unknown as Expression;
}

// ── source spans ────────────────────────────────────────────────────────────────

/** One piece of the CST, structurally: composites have children, tokens have neither. */
interface CstPiece {
    range: Range;
    text: string;
    /** The grammar element that consumed this piece, with its `$container` chain. */
    grammarSource?: GrammarPiece;
    /** The AST node this piece belongs to: undefined on a wrapper, which climbs to the owner. */
    astNode?: unknown;
    content?: CstPiece[];
}

/** One element of the grammar, structurally: an Assignment names the property it fills. */
interface GrammarPiece {
    $type: string;
    feature?: string;
    $container?: GrammarPiece;
}

/**
 * The range of the ID a rule assigns to `property`, by Langium's own recipe: walk the
 * node's tree while the composite still belongs to this AST node, and take the first node
 * whose grammar source is the assignment of that property. The walk stops at the first
 * sub-expression, so it costs the rule's own tokens, never its subtree.
 */
function propertySpan(
    node: { $cstNode?: CstPiece } | undefined,
    property: string,
): Range | undefined {
    const find = (piece: CstPiece, owner: unknown): Range | undefined => {
        let source = piece.grammarSource;
        while (source !== undefined) {
            if (source.$type === 'Assignment' && source.feature === property) return piece.range;
            source = source.$container;
        }
        if (piece.content !== undefined && piece.astNode === owner) {
            for (const child of piece.content) {
                const hit = find(child, owner);
                if (hit !== undefined) return hit;
            }
        }
        return undefined;
    };
    const root = node?.$cstNode;
    if (root === undefined) return undefined;
    return find(root, root.astNode);
}

/** Put one declaration's span in its table, and keep nothing out of a missing CST. */
function putSpan(map: Map<string, Range>, name: string, span: Range | undefined): void {
    if (span !== undefined) map.set(name, span);
}

/** Put every member of one input declaration in its table, keyed by its dotted path. */
function putInputSpans(fields: readonly InputField[], prefix: string, map: Map<string, Range>): void {
    for (const f of fields) {
        const path = prefix === '' ? f.name : `${prefix}.${f.name}`;
        putSpan(map, path, propertySpan(f, 'name'));
        if (f.group !== undefined) putInputSpans(f.group.fields, path, map);
    }
}

/** The dotted path one `Ref` reads: its segments, joined by a dot. */
function refPath(e: Ref): string {
    return [e.name, ...(e.sub ?? [])].join('.');
}

/**
 * The ranges of the ID segments of one `Ref`, in order. The walk takes every leaf piece
 * whose text is an identifier: in a `Ref` the only other leaf is the `.` separator, so the
 * segments come back in the order the read writes them.
 */
function segmentSpans(node: { $cstNode?: CstPiece } | undefined): Range[] {
    const spans: Range[] = [];
    if (node?.$cstNode === undefined) return spans;
    const walk = (piece: CstPiece): void => {
        if (piece.content !== undefined) {
            for (const child of piece.content) walk(child);
        } else if (/^[_a-zA-Z]\w*$/.test(piece.text)) {
            spans.push(piece.range);
        }
    };
    walk(node.$cstNode);
    return spans;
}

// ── the compiler ────────────────────────────────────────────────────────────────

/**
 * One member of an input declaration, flattened: its dotted path, and whether it holds
 * members. The walk is depth first, so the leaves come back in wire order.
 */
interface InputMemberPath {
    /** The path a read writes: a bare leaf's path is its name; a group member's is `a.b`. */
    path: string;
    /** True for a group: it holds members and is not a value. */
    group: boolean;
}

/** Walk one declaration's members depth first, and collect every member's dotted path. */
function collectInputPaths(fields: readonly InputField[]): InputMemberPath[] {
    const members: InputMemberPath[] = [];
    const walk = (list: readonly InputField[], prefix: string): void => {
        for (const f of list) {
            const path = prefix === '' ? f.name : `${prefix}.${f.name}`;
            members.push({ path, group: f.group !== undefined });
            if (f.group !== undefined) walk(f.group.fields, path);
        }
    };
    walk(fields, '');
    return members;
}

/** What one file declares, as its own text says it. */
interface FileFacts {
    dynamicDecl: DynamicDecl | undefined;
    usingDecl: UsingDecl | undefined;
    /** Dynamic-input leaf paths, in the file's own wire order. */
    dynamicLeaves: string[];
    /** Using-input leaf paths, in the file's own wire order. */
    usingLeaves: string[];
    /** The paths that name a group. */
    groups: Set<string>;
    fields: FieldDecl[];
    objects: ObjectDecl[];
    funcs: FunDecl[];
    /** The `let`s by name; the first of two with one name wins. */
    byName: Map<string, FunDecl>;
    whens: WhenDecl[];
    imports: ImportDecl[];
    /** The top-level names the file declares itself. */
    names: string[];
}

/**
 * Collect one file's declarations and check what the file says about itself: duplicates,
 * the constant and builtin names, the one namespace, kind arguments, WHEN targets. Every
 * file of a program is checked the same way, whether it is the root or one it names.
 */
function collectFacts(
    ast: AstProgram,
    label: string,
    moved: ReadonlyMap<string, { label: string; move: boolean }>,
    errors: Diagnostic[],
): FileFacts {
    // The slots follow the declaration, depth first: a group contributes one slot per leaf,
    // in walk order, and two programs with the same declaration have the same slots.
    const dynamicDecls = ast.declarations.filter(isDynamicDecl) as DynamicDecl[];
    if (dynamicDecls.length > 1) {
        errors.push({ message: 'more than one `dynamic` declaration' });
    }
    const dynamicPaths = collectInputPaths(dynamicDecls[0]?.fields ?? []);
    const dynamicLeaves = dynamicPaths.filter((m) => !m.group).map((m) => m.path);
    const dynamicTopNames = dynamicPaths.filter((m) => !m.path.includes('.')).map((m) => m.path);

    const usingDecls = ast.declarations.filter(isUsingDecl) as UsingDecl[];
    if (usingDecls.length > 1) {
        errors.push({ message: 'more than one `using` declaration' });
    }
    const usingPaths = collectInputPaths(usingDecls[0]?.fields ?? []);
    const usingLeaves = usingPaths.filter((m) => !m.group).map((m) => m.path);
    const usingTopNames = usingPaths.filter((m) => !m.path.includes('.')).map((m) => m.path);

    // Two members of one declaration cannot give one path — the same name twice, or a
    // name that is both a leaf and a group.
    duplicates(dynamicPaths.map((m) => m.path)).forEach((p) =>
        errors.push({ message: `duplicate dynamic input \`${p}\``, at: p }),
    );
    duplicates(usingPaths.map((m) => m.path)).forEach((p) =>
        errors.push({ message: `duplicate using input \`${p}\``, at: p }),
    );
    dynamicPaths.forEach((m) => rejectConstantName(errors, m.path, 'a dynamic input'));
    usingPaths.forEach((m) => rejectConstantName(errors, m.path, 'a using input'));

    const fields = ast.declarations.filter(isFieldDecl) as FieldDecl[];
    duplicates(fields.map((f) => f.name)).forEach((n) =>
        errors.push({ message: `duplicate field output \`${n}\``, at: n }),
    );
    fields.forEach((f) => rejectConstantName(errors, f.name, 'a field output'));

    const objects = ast.declarations.filter(isObjectDecl) as ObjectDecl[];
    objects.forEach((o) => rejectConstantName(errors, o.name, 'an object'));
    for (const o of objects) {
        duplicates(o.properties.map((p) => p.name)).forEach((n) =>
            errors.push({ message: `duplicate property \`${n}\` in \`${o.name}\``, at: o.name }),
        );
        o.properties.forEach((p) =>
            rejectConstantName(errors, p.name, `a property of \`${o.name}\``),
        );
    }

    const funcs = ast.declarations.filter(isFunDecl) as FunDecl[];
    duplicates(funcs.map((f) => f.name)).forEach((n) =>
        errors.push({ message: `duplicate function \`${n}\``, at: n }),
    );
    // Owner ruling, 2026-10-04: a function may not take the name of a builtin. The twelve
    // builtins keep their names, and no declaration can shadow one.
    for (const f of funcs) {
        if (Object.hasOwn(BUILTINS, f.name)) {
            errors.push({
                message:
                    `\`${f.name}\` is a builtin, so it cannot name a function. ` +
                    'moveby-lang has no overloading: the twelve builtins keep their names.',
                at: f.name,
            });
        }
        rejectConstantName(errors, f.name, 'a function');
    }

    const whens = ast.declarations.filter(isWhenDecl) as WhenDecl[];

    // One top-level namespace. Group names sit in it with every other name, so `camera.x`
    // has one reading, and a group and an object cannot share a name. A nested member is
    // not in it: it is reached only by its path.
    const oneNamespace = [
        ...dynamicTopNames,
        ...usingTopNames,
        ...fields.map((f) => f.name),
        ...objects.map((o) => o.name),
        ...funcs.map((f) => f.name),
    ];
    duplicates(oneNamespace).forEach((n) =>
        errors.push({
            message:
                `\`${n}\` is declared more than once. ` +
                'moveby-lang has one top-level namespace: dynamic inputs, using inputs, outputs and `let` functions share it.',
            at: n,
        }),
    );

    // A path clash across the two declarations needs the same first name in both, so the
    // one-namespace check above already reports every one of them.

    // Every object kind is a call. The names form an enum, numbered in the manifest in
    // name order; the language knows no kind name (fork C), so it checks no name and no
    // argument count — moveby checks both from the manifest. An argument that names a
    // path must name a `using` leaf: its value is bound at init and fixed for the life
    // of an instance, and a dynamic input changes every frame.
    for (const o of objects) {
        for (const arg of o.kind.args) {
            const segments = arg.path;
            if (segments === undefined || segments.length === 0) continue; // a literal
            const path = segments.join('.');
            if (usingLeaves.includes(path)) continue;
            errors.push({
                message: dynamicLeaves.includes(path)
                    ? `\`${path}\` is a dynamic input. A kind argument names a using leaf: ` +
                      'its value is fixed for the life of an instance, and a dynamic input ' +
                      'changes every frame.'
                    : `\`${path}\` is not a declared using leaf. ` +
                      'A kind argument names a using input by its path: ' +
                      '`using { atlas { tree } }` declares `atlas.tree`.',
                at: `${label}:${lineOf(o)}`,
            });
        }
    }

    // A WHEN target must name an output that exists: `object.property`, or a bare field name.
    // A bare name never names a sibling here: a WHEN block sits outside every object block.
    for (const w of whens) {
        for (const t of w.targets) {
            const own = fields.some((f) => f.name === t.name) || objects.some((o) => o.name === t.name);
            const source = moved.get(t.name);
            if (!own && source !== undefined) {
                // A parent reads a child's output and cannot override it (owner, OQ3).
                const path = t.property === undefined ? t.name : `${t.name}.${t.property}`;
                const what = source.move
                    ? `\`${path}\` is under \`${t.name}\`, a move of \`${source.label}\`. `
                    : `\`${path}\` is an output of \`${source.label}\`, which this file moves. `;
                errors.push({
                    message: `${what}A WHEN names only outputs of its own file.`,
                    at: path,
                });
                continue;
            }
            if (t.property !== undefined) {
                const o = objects.find((d) => d.name === t.name);
                if (!o) {
                    errors.push({
                        message:
                            `\`${t.name}\` is not a declared object, so \`${t.name}.${t.property}\` names no output this WHEN could set.`,
                        at: `${t.name}.${t.property}`,
                    });
                    continue;
                }
                if (!o.properties.some((p) => p.name === t.property)) {
                    errors.push({
                        message:
                            `\`${t.name}\` has no property \`${t.property}\`, so \`${t.name}.${t.property}\` names no output this WHEN could set.`,
                        at: `${t.name}.${t.property}`,
                    });
                    continue;
                }
            } else if (!fields.some((f) => f.name === t.name)) {
                errors.push({
                    message:
                        `\`${t.name}\` names no output this WHEN could set. ` +
                        'A WHEN target names a field by its bare name, or an object\'s property as `object.property`.',
                    at: t.name,
                });
            }
        }
    }

    const byName = new Map<string, FunDecl>();
    for (const f of funcs) if (!byName.has(f.name)) byName.set(f.name, f);

    return {
        dynamicDecl: dynamicDecls[0],
        usingDecl: usingDecls[0],
        dynamicLeaves,
        usingLeaves,
        groups: new Set([...dynamicPaths, ...usingPaths].filter((m) => m.group).map((m) => m.path)),
        fields,
        objects,
        funcs,
        byName,
        whens,
        imports: ast.declarations.filter(isImportDecl) as ImportDecl[],
        names: oneNamespace,
    };
}

/** The declaration sites of one file's names, for the links. */
function declSpans(facts: FileFacts): DeclSpans {
    const spans: DeclSpans = {
        state: new Map(),
        static: new Map(),
        outputs: new Map(),
        objects: new Map(),
        properties: new Map(),
        funcs: new Map(),
    };
    putInputSpans(facts.dynamicDecl?.fields ?? [], '', spans.state);
    putInputSpans(facts.usingDecl?.fields ?? [], '', spans.static);
    facts.fields.forEach((f) => putSpan(spans.outputs, f.name, propertySpan(f, 'name')));
    for (const o of facts.objects) {
        putSpan(spans.objects, o.name, propertySpan(o, 'name'));
        o.properties.forEach((p) =>
            putSpan(spans.properties, `${o.name}.${p.name}`, propertySpan(p, 'name')),
        );
    }
    facts.funcs.forEach((f) => putSpan(spans.funcs, f.name, propertySpan(f, 'name')));
    return spans;
}

/** A diagnostic of a file the program names says which file, in the message and in `at`. */
function inFile(label: string | undefined, faults: readonly Diagnostic[]): Diagnostic[] {
    if (label === undefined) return [...faults];
    return faults.map((fault) => ({
        message: `${label}: ${fault.message}`,
        at:
            fault.at === undefined
                ? label
                : fault.at.startsWith(`${label}:`)
                  ? fault.at
                  : `${label}:${fault.at}`,
    }));
}

/** One function an `import` brings: the `let` it names, in the file that declares it. */
interface Imported {
    file: number;
    name: string;
    /** The import that brought it, for diagnostics and for the link on its name. */
    from: ImportDecl;
    node: ImportDecl['names'][number];
}

/**
 * The names each file's `import`s bring, and the faults of those imports. A name an import
 * brings joins the importing file's one namespace, so it clashes like any declaration.
 */
function importedNames(
    facts: readonly FileFacts[],
    labels: readonly string[],
    targets: ReadonlyMap<Directive, number>,
    errors: Diagnostic[],
): Map<string, Imported>[] {
    return facts.map((own, file) => {
        const brought = new Map<string, Imported>();
        const taken = new Set(own.names);
        const faults: Diagnostic[] = [];
        for (const from of own.imports) {
            const target = targets.get(from);
            if (target === undefined) continue; // the file graph reported it
            const at = `${labels[file]}:${lineOf(from)}`;
            for (const node of from.names) {
                const local = node.alias ?? node.name;
                if (!facts[target].byName.has(node.name)) {
                    faults.push({
                        message:
                            `\`${node.name}\` is not a \`let\` of \`${labels[target]}\`. ` +
                            'An import brings a function the named file declares, by its name there.',
                        at,
                    });
                } else if (Object.hasOwn(CONSTANTS, local) || Object.hasOwn(BUILTINS, local)) {
                    const what = Object.hasOwn(CONSTANTS, local) ? 'constant' : 'builtin';
                    faults.push({
                        message:
                            `\`${local}\` is a ${what}, so no import can take its name. ` +
                            'Rename the import with `as`.',
                        at,
                    });
                } else if (taken.has(local)) {
                    faults.push({
                        message:
                            `\`${local}\` is declared more than once: the import from \`${labels[target]}\` ` +
                            'takes a name this file already has. moveby-lang has one top-level ' +
                            'namespace: rename the import with `as`.',
                        at,
                    });
                } else {
                    taken.add(local);
                    brought.set(local, { file: target, name: node.name, from, node });
                }
            }
        }
        errors.push(...inFile(file === 0 ? undefined : labels[file], faults));
        return brought;
    });
}

/**
 * The faults of one file's namespace once its moves bring their names up: a moved output
 * keeps its name, so two equal names are an error that says where both come from.
 */
function movedClashes(
    file: number,
    facts: readonly FileFacts[],
    imports: readonly ReadonlyMap<string, Imported>[],
    labels: readonly string[],
    moves: readonly { move: MoveDecl; target: number }[],
    exports: (file: number) => ReadonlyMap<string, Exported>,
): Diagnostic[] {
    const faults: Diagnostic[] = [];
    const own = new Set([...facts[file].names, ...imports[file].keys()]);
    /** The names the moves have brought so far. */
    const brought = new Map<string, Exported>();
    /** What a name is, in the words of a diagnostic. */
    const what = ({ file: from, move }: Exported): string =>
        move ? `a move of \`${labels[from]}\`` : `an output of \`${labels[from]}\``;
    for (const { move, target } of moves) {
        const at = `${labels[file]}:${lineOf(move)}`;
        const names =
            move.name === undefined
                ? exports(target)
                : new Map([[move.name, { file: target, move: true }]]);
        if (move.name !== undefined) rejectConstantName(faults, move.name, 'a move');
        for (const [name, entry] of names) {
            const first = brought.get(name);
            if (first !== undefined) {
                faults.push({
                    message:
                        !first.move && !entry.move
                            ? `\`${name}\` is an output of both \`${labels[first.file]}\` and \`${labels[entry.file]}\`. ` +
                              'A moved output keeps its name, and two equal names are an error. ' +
                              'Name a move with `as`.'
                            : `\`${name}\` is both ${what(first)} and ${what(entry)}. ` +
                              'The names `as` gives and the names of outputs share one namespace.',
                    at,
                });
            } else if (own.has(name)) {
                faults.push({
                    message:
                        `\`${name}\` is declared more than once: \`${labels[file]}\` declares it, and ` +
                        `it is also ${what(entry)}, which \`${labels[file]}\` moves. ` +
                        'moveby-lang has one top-level namespace.',
                    at,
                });
            }
            brought.set(name, first ?? entry);
        }
    }
    return faults;
}

/** The unit of a `let` of one instance. The root's keep their names. */
function instanceUnitName(instance: Instance, name: string): string {
    return instance.id === 0 ? name : `$m${instance.id}$${name}`;
}

/** The unit of one `with` value: the moved instance, and the leaf it gives. */
function givenUnitName(instance: Instance, leaf: string): string {
    return `$with${instance.id}$${leaf}`;
}

/** The using leaves of a declaration under one path: the leaf itself, or a group's. */
function leavesUnder(leaves: readonly string[], path: string): string[] {
    return leaves.filter((leaf) => leaf === path || leaf.startsWith(`${path}.`));
}

/** The unit of a function of an imported file. `$` is outside `ID`, so no program names one. */
function libUnitName(file: number, name: string): string {
    return `$lib${file}$${name}`;
}

/**
 * Compile a parsed program that names no other file. A program with `import` goes through
 * `compileProgram`, with every file it names.
 *
 * `fold` turns stage 5b off. Only the tests pass it: they compare both paths over every
 * example, bit for bit, which is the gate commitment 7 names. A host gets no option, and
 * `compileSource` does not pass it.
 */
export function compile(ast: AstProgram, options: { fold?: boolean } = {}): CompileResult {
    const uri = ast.$document?.uri?.toString() ?? 'file:///input.moveby';
    return compileProgram([{ ast, uri }], options);
}

/** What `compileProgram` takes beside the files. */
export interface CompileProgramOptions {
    fold?: boolean;
    /** Why a uri could not be read, as the front end found it. */
    unread?: Readonly<Record<string, string>>;
}

/**
 * Compile a program of parsed files. `files[0]` is the root: its declarations are the
 * host's contract. The other files are the ones the program names. This function reads no
 * file: the front end loaded every one (`src/index.ts`).
 */
export function compileProgram(
    files: readonly SourceFile[],
    options: CompileProgramOptions = {},
): CompileResult {
    const errors: Diagnostic[] = [];
    const fold = options.fold ?? true;

    // ── 1. collect ──────────────────────────────────────────────────────────
    // The files first: a path that names nothing, or a cycle, leaves no program to check.
    const labels = labelsOf(files.map((f) => f.uri));
    const graph = fileGraph(files, labels, options.unread ?? {});
    if (graph.errors.length > 0) {
        return { ok: false, errors: graph.errors, warnings: [], links: [] };
    }

    const exports = exportsOf(files, graph.targets);
    /** The `move`s of one file, each with the file it names. */
    const movesOf = files.map((file) =>
        file.ast.declarations
            .filter(isMoveDecl)
            .map((move) => ({ move, target: graph.targets.get(move)! })),
    );
    const facts = files.map((file, i) => {
        const faults: Diagnostic[] = [];
        const moved = new Map(
            movesOf[i].flatMap(({ move, target }) =>
                (move.name === undefined
                    ? [...exports(target)]
                    : [[move.name, { file: target, move: true }] as const]
                ).map(([name, e]) => [name, { label: labels[e.file], move: e.move }] as const),
            ),
        );
        const collected = collectFacts(file.ast, labels[i], moved, faults);
        errors.push(...inFile(i === 0 ? undefined : labels[i], faults));
        return collected;
    });
    const imports = importedNames(facts, labels, graph.targets, errors);
    files.forEach((_, i) => {
        const faults = movedClashes(i, facts, imports, labels, movesOf[i], exports);
        errors.push(...inFile(i === 0 ? undefined : labels[i], faults));
    });

    // The program as instances: the root, and one for each `move` that reaches a file.
    const { root, all: instances } = instancesOf(files, graph.targets);
    const programItems = [...itemsUnder(root)];
    const outputItems = programItems.flatMap(({ owner, item }) =>
        item.kind === 'output' ? [{ owner, decl: item.decl, key: owner.prefix + item.decl.name }] : [],
    );

    const { dynamicLeaves: dynamicFields, usingLeaves: usingInputs } = facts[0];
    // The whole input record, in wire order: dynamic inputs first, then using inputs.
    const inputWidth = dynamicFields.length + usingInputs.length;

    // What each moved instance needs from its `move`. A dynamic input is the root's, read
    // by name: the root's declaration is the wire order.
    for (const instance of instances.slice(1)) {
        const parent = instance.parent!.file;
        const at = `${labels[parent]}:${lineOf(instance.move!)}`;
        const moved = labels[instance.file];
        const faults: Diagnostic[] = [];
        for (const leaf of facts[instance.file].dynamicLeaves) {
            if (dynamicFields.includes(leaf)) continue;
            faults.push({
                message:
                    `\`${moved}\` declares \`dynamic ${leaf}\`, and \`${labels[0]}\` declares no ` +
                    `\`dynamic ${leaf}\`. A moved file reads the root's dynamic inputs by name, ` +
                    'so the root declares each one.',
                at,
            });
        }
        errors.push(...inFile(parent === 0 ? undefined : labels[parent], faults));
    }

    const noOutput = outputItems.length === 0;
    if (noOutput) {
        errors.push({
            message:
                'a program declares no output. Write `out field name = expression` or `object name = kind { … }` to state a result.',
        });
    }
    // A file of functions has no output of its own, and an editor still navigates it: with
    // no other fault, the resolve walk runs for its links, and the fault stays the answer.
    const forLinksOnly = noOutput && errors.length === 1;
    if (errors.length > 0 && !forLinksOnly) {
        return { ok: false, errors: distinct(errors), warnings: [], links: [] };
    }

    // ── 2 + 4. resolve every unit, in its own view ──────────────────────────
    // The `with` of each move is read first: it says what each moved input is.
    const spans = facts.map(declSpans);
    const table: LinkTable = { uris: files.map((f) => f.uri), links: [] };

    /** The functions one file can call by name: its own `let`s, then what it imports. */
    const funcsOf = (file: number, unitOf: (name: string) => string): Map<string, FuncEntry> => {
        const map = new Map<string, FuncEntry>();
        for (const [name, decl] of facts[file].byName) {
            map.set(name, { decl, unit: unitOf(name), span: spans[file].funcs.get(name), file });
        }
        for (const [local, entry] of imports[file]) {
            map.set(local, {
                decl: facts[entry.file].byName.get(entry.name)!,
                unit: libUnitName(entry.file, entry.name),
                span: spans[entry.file].funcs.get(entry.name),
                file: entry.file,
            });
        }
        return map;
    };

    /** The outputs an instance can read: its own, and those of every instance under it. */
    const outputsOf = (
        instance: Instance,
    ): Pick<View, 'fields' | 'objects' | 'properties' | 'instances'> => {
        const named = new Map<string, InstanceEntryOf>();
        const visit = (under: Instance): void => {
            for (const item of under.items) {
                if (item.kind !== 'move') continue;
                const child = item.instance;
                const move = child.move!;
                if (move.name !== undefined) {
                    named.set(child.prefix.slice(instance.prefix.length, -1), {
                        moved: labels[child.file],
                        span: propertySpan(move, 'name'),
                        file: under.file,
                    });
                }
                visit(child);
            }
        };
        visit(instance);
        const fields = new Map<string, LeafEntryOf>();
        const objects = new Map<string, ObjectEntryOf>();
        const properties = new Map<string, LeafEntryOf>();
        for (const { owner, item } of itemsUnder(instance)) {
            if (item.kind !== 'output') continue;
            const { decl } = item;
            const file = owner.file;
            // The key as this instance writes it, and the unit as the program holds it.
            const key = owner.prefix.slice(instance.prefix.length) + decl.name;
            const unit = owner.prefix + decl.name;
            if (isFieldDecl(decl)) {
                fields.set(key, { unit, span: spans[file].outputs.get(decl.name), file });
                continue;
            }
            objects.set(key, {
                properties: new Set(decl.properties.map((p) => p.name)),
                span: spans[file].objects.get(decl.name),
                file,
            });
            for (const p of decl.properties) {
                properties.set(`${key}.${p.name}`, {
                    unit: `${unit}.${p.name}`,
                    span: spans[file].properties.get(`${decl.name}.${p.name}`),
                    file,
                });
            }
        }
        return { fields, objects, properties, instances: named };
    };

    // One view for each instance, each parent before its children. A moved file's names are
    // its own: only the dynamic inputs, which it reads by name from the root, and what the
    // `with` of its own `move` gives, cross.
    const rootSlots = new Map(
        [...dynamicFields, ...usingInputs].map(
            (path, slot) => [path, { kind: 'slot', slot, path } as Binding] as const,
        ),
    );
    const views: View[] = [];
    /** The units that compute `with` values. */
    const givenUnits: EmitUnit[] = [];

    /**
     * The `using` inputs of one moved instance, each from the `with` of its own `move` and
     * from nothing else (owner, OQ13). The faults sit in the parent's file.
     */
    const givenInputs = (instance: Instance): Map<string, Binding> => {
        const parent = instance.parent!;
        const parentView = views[parent.id];
        const above = facts[parent.file];
        const child = facts[instance.file];
        const move = instance.move!;
        const moved = labels[instance.file];
        const here = labels[parent.file];
        const given = new Map<string, Binding>();
        const faults: Diagnostic[] = [];

        /** One link for each segment of an input path, to the declaration it names. */
        const linkPath = (at: Range[], path: string, file: number): void => {
            const parts = path.split('.');
            parts.forEach((_, i) => {
                const prefix = parts.slice(0, i + 1).join('.');
                record(parentView, table, at[i], 'input', prefix, spans[file].static.get(prefix), file);
            });
        };

        for (const binding of move.bindings) {
            const target = binding.path.join('.');
            const at = `${here}:${lineOf(binding)}`;
            const fault = (message: string): void => {
                faults.push({ message, at });
            };
            const leaves = leavesUnder(child.usingLeaves, target);
            if (leaves.length === 0) {
                fault(
                    leavesUnder(child.dynamicLeaves, target).length > 0
                        ? `\`${target}\` is a dynamic input of \`${moved}\`. \`with\` cannot bind a dynamic: ` +
                              "every moved file reads the root's dynamic inputs by name."
                        : `\`${moved}\` declares no \`using ${target}\`. A \`with\` names only inputs ` +
                              'that the moved file declares.',
                );
                continue;
            }
            const twice = leaves.find((leaf) => given.has(leaf));
            if (twice !== undefined) {
                fault(`\`${twice}\` is given twice by this \`with\`. Each input has one value.`);
                continue;
            }
            const group = !(leaves.length === 1 && leaves[0] === target);
            const value = binding.value;
            const targetAt = segmentSpans(binding).slice(0, binding.path.length);

            // The path of this file's input that the binding passes: the same path for a
            // bare name, and the named one for a value that is a bare read of a using input.
            let source: string | undefined;
            if (value === undefined) {
                source = target;
            } else if (isRef(value) && constantOf(value.name) === undefined) {
                const path = refPath(value);
                if (group || above.usingLeaves.includes(path)) source = path;
            }
            if (value !== undefined) linkPath(targetAt, target, instance.file);

            if (group && source === undefined) {
                fault(
                    `\`${target}\` is a group, so its value is a group of using inputs: ` +
                        `write \`${target} = other\`, or \`${target}\` to pass this file's group.`,
                );
                continue;
            }

            if (source !== undefined) {
                // Pass by name: each leaf the moved file declares reads this file's leaf.
                if (value === undefined) linkPath(targetAt, source, parent.file);
                else if (isRef(value)) linkPath(segmentSpans(value), source, parent.file);
                const held = leavesUnder(above.usingLeaves, source);
                if (held.length === 0) {
                    const isDynamic = leavesUnder(above.dynamicLeaves, source).length > 0;
                    fault(
                        isDynamic
                            ? `\`${source}\` is a dynamic input of \`${here}\`. \`with\` passes \`using\` inputs only.`
                            : value === undefined
                              ? `\`${source}\` passes this file's value, and \`${here}\` declares no \`using ${source}\`.`
                              : `\`${here}\` declares no \`using ${source}\`, which \`${target}\` names.`,
                    );
                    continue;
                }
                for (const leaf of leaves) {
                    const from = source + leaf.slice(target.length);
                    // A parent that is itself moved holds its own bindings: they travel.
                    const held = above.usingLeaves.includes(from) ? parentView.inputs.get(from) : undefined;
                    if (held !== undefined) {
                        given.set(leaf, held);
                        continue;
                    }
                    const key = leaf === target ? '' : leaf.slice(target.length + 1);
                    fault(
                        key === ''
                            ? `\`${source}\` is a group of \`${here}\`, and \`${moved}\` declares ` +
                                  `\`using ${target}\` as one input.`
                            : `\`${source}\` holds no \`${key}\`, which \`${moved}\` declares as \`using ${leaf}\`.`,
                    );
                    // The leaf is named by this binding: it is not also left out.
                    given.set(leaf, { kind: 'constant', value: 0 });
                }
                continue;
            }

            // Set: a literal is a constant, and any other expression is a hidden function.
            if (isNumberLiteral(value!)) {
                given.set(target, { kind: 'constant', value: value.value });
                continue;
            }
            const unit = givenUnitName(instance, target);
            given.set(target, { kind: 'computed', unit });
            givenUnits.push({
                name: unit,
                params: [],
                body: value!,
                view: parentView,
                given: { name: target, at },
            });
        }

        // Every input of the moved file is named, or the move is refused. A top-level name
        // none of whose leaves is given is reported once, as the file declares it.
        const missing = new Set(
            child.usingLeaves
                .filter((leaf) => !given.has(leaf))
                .map((leaf) => {
                    const top = leaf.split('.')[0];
                    return leavesUnder(child.usingLeaves, top).some((l) => given.has(l)) ? leaf : top;
                }),
        );
        // A binding that is itself at fault says more than a second line about its input.
        const bound = move.bindings.map((b) => b.path.join('.'));
        for (const name of missing) {
            if (bound.some((path) => path === name)) continue;
            faults.push({
                message:
                    `\`${moved}\` declares \`using ${name}\`, and this move does not give it. ` +
                    `Write \`${name} = …\` to set it, or \`${name}\` to pass this file's value.`,
                at: `${here}:${lineOf(move)}`,
            });
        }
        errors.push(...inFile(parent.file === 0 ? undefined : here, faults));
        return given;
    };

    for (const instance of instances) {
        const own = facts[instance.file];
        let inputs = rootSlots;
        if (instance.id !== 0) {
            const given = givenInputs(instance);
            inputs = new Map([
                ...own.dynamicLeaves.map((path) => [path, rootSlots.get(path)!] as const),
                // A leaf with a fault holds a stand-in: the compile stops before any read.
                ...own.usingLeaves.map(
                    (path) => [path, given.get(path) ?? ({ kind: 'constant', value: 0 } as Binding)] as const,
                ),
            ]);
        }
        views.push({
            file: instance.file,
            inputs,
            groups: own.groups,
            stateWidth: dynamicFields.length,
            funcs: funcsOf(instance.file, (name) => instanceUnitName(instance, name)),
            ...outputsOf(instance),
            spans: spans[instance.file],
            imported: false,
        });
    }
    const rootView = views[0];

    /** The view of a file as an `import` sees it: its functions, and nothing to read. */
    const libViews = new Map<number, View>();
    const libView = (file: number): View => {
        let view = libViews.get(file);
        if (view === undefined) {
            const own = facts[file];
            view = {
                file,
                // No slot stands behind them: a read is recorded, and the import refused.
                inputs: new Map(
                    [...own.dynamicLeaves, ...own.usingLeaves].map(
                        (path) => [path, { kind: 'slot', slot: -1, path } as Binding] as const,
                    ),
                ),
                groups: own.groups,
                stateWidth: 0,
                funcs: funcsOf(file, (name) => libUnitName(file, name)),
                ...outputsOf(instancesOf(files, graph.targets, file).root),
                spans: spans[file],
                imported: true,
            };
            libViews.set(file, view);
        }
        return view;
    };

    // The names an import list writes link to the `let` they name, in its file.
    for (const [local, entry] of imports[0]) {
        const target = spans[entry.file].funcs.get(entry.name);
        const link = (property: 'name' | 'alias', path: string): void =>
            record(rootView, table, propertySpan(entry.node, property), 'func', path, target, entry.file);
        link('name', entry.name);
        if (entry.node.alias !== undefined) link('alias', local);
    }

    // The blocks that use `delta`, in file order before the sort below, with their snapshot
    // slots. Slot 0 of the snapshot region sits directly after the using inputs. The units
    // resolve against the table, so this runs first.
    const programWhens: ProgramWhen[] = programItems.flatMap(({ owner, item }) =>
        item.kind === 'when'
            ? [
                  {
                      decl: item.decl,
                      owner,
                      view: views[owner.id],
                      at: `${labels[owner.file]}:${lineOf(item.decl)}`,
                  },
              ]
            : [],
    );
    let deltaBlocks = collectDeltaBlocks(programWhens, inputWidth);
    const blockOf = new Map<ProgramWhen, DeltaBlock>();
    programWhens.forEach((w, i) => {
        const b = deltaBlocks.find((d) => d.index === i);
        if (b) blockOf.set(w, b);
    });

    const units: EmitUnit[] = [];
    for (const { owner, decl: d, key } of outputItems) {
        if (isFieldDecl(d)) {
            units.push({ name: key, params: [], body: d.value, view: views[owner.id] });
        } else {
            const siblings = new Set(d.properties.map((p) => p.name));
            for (const p of d.properties) {
                units.push({
                    name: `${key}.${p.name}`,
                    params: [],
                    body: p.value,
                    owner: d.name,
                    siblings,
                    view: views[owner.id],
                });
            }
        }
    }
    for (const instance of instances) {
        for (const f of facts[instance.file].funcs) {
            units.push({
                name: instanceUnitName(instance, f.name),
                params: f.params.map((p) => p.name),
                body: f.body,
                decl: f,
                view: views[instance.id],
            });
        }
    }

    units.push(...givenUnits);

    // The functions the `import`s bring, and the functions of their files that they call,
    // each once. A helper of an imported function travels with it and enters no other
    // file's namespace. An imported name inside such a file is on the list already.
    const libQueue = imports.flatMap((brought) =>
        [...brought.values()].map(({ file, name }) => ({ file, name })),
    );
    const libSeen = new Set<string>();
    for (let i = 0; i < libQueue.length; i++) {
        const { file, name } = libQueue[i];
        const unit = libUnitName(file, name);
        if (libSeen.has(unit)) continue;
        libSeen.add(unit);
        const decl = facts[file].byName.get(name)!;
        units.push({
            name: unit,
            params: decl.params.map((p) => p.name),
            body: decl.body,
            decl,
            view: libView(file),
        });
        for (const callee of calledNames(decl.body)) {
            if (facts[file].byName.has(callee)) libQueue.push({ file, name: callee });
        }
    }

    // One function for the condition of each block that uses `delta`. The instance runs it
    // once per frame, before the leaves run; the leaf still carries the condition inline.
    // `$` is outside `ID`, so no program can name one.
    const condUnits: EmitUnit[] = deltaBlocks.map((b) => ({
        name: `$when_${b.index}`,
        params: [],
        body: b.condition,
        view: programWhens[b.index].view,
    }));

    // Every WHEN that targets one leaf, in file order. The last block in the file is the
    // outermost, so it wins where two conditions both hold.
    const whenPieces = new Map<string, WhenPiece[]>();
    for (const w of programWhens) {
        for (const t of w.decl.targets) {
            // A target names an output of the block's own file.
            const leaf =
                w.owner.prefix + (t.property !== undefined ? `${t.name}.${t.property}` : t.name);
            const list = whenPieces.get(leaf) ?? [];
            list.push({ condition: w.decl.condition, value: t.value, block: blockOf.get(w) });
            whenPieces.set(leaf, list);
        }
    }

    const resolved = new Map<string, ResolvedUnit>();
    for (const unit of [...units, ...condUnits]) {
        const faults: Diagnostic[] = [];
        resolved.set(unit.name, resolveUnit(unit, whenPieces.get(unit.name) ?? [], faults, table));
        errors.push(...inFile(unit.view.file === 0 ? undefined : labels[unit.view.file], faults));
    }
    if (forLinksOnly) {
        return { ok: false, errors: [errors[0]], warnings: [], links: table.links };
    }

    /**
     * The reach walk behind the warning: which dynamic inputs does each block's condition
     * read?
     *
     * The read relation reaches: it starts at the condition of every block that uses
     * `delta`, follows each read to the unit it names, and takes that unit's body and the
     * pieces folded into it — their reads join the set, and so on. A `delta f` anywhere in
     * a visited expression is a read of `f`, because the value that holds it runs whenever
     * that unit runs. The per-unit memo and the in-progress guard keep the walk finite on
     * the graph of a failed compile, where recursion can have left a cycle, so a failed
     * compile still carries the warning.
     */
    const collectWarnings = (): Diagnostic[] => {
        const warnings: Diagnostic[] = [];
        if (deltaBlocks.length === 0) return warnings;
        const EMPTY: ReadonlySet<string> = new Set<string>();
        const memo = new Map<string, ReadonlySet<string>>();
        const climbing = new Set<string>();

        const readSetOf = (name: string): ReadonlySet<string> => {
            const hit = memo.get(name);
            if (hit) return hit;
            if (climbing.has(name)) return EMPTY; // the cycle the resolve stage reported
            climbing.add(name);
            const set = new Set<string>();
            const unit = resolved.get(name);
            if (unit) {
                climb(unit.body, unit, set);
                for (const piece of whenPieces.get(name) ?? []) {
                    climb(piece.condition, unit, set);
                    climb(piece.value, unit, set);
                }
            }
            climbing.delete(name);
            memo.set(name, set);
            return set;
        };

        const climb = (e: Expression, unit: ResolvedUnit, set: Set<string>): void => {
            if (isNumberLiteral(e)) return;
            if (isDelta(e)) {
                // A `delta f` reads `f`, from the snapshot slot.
                const operand = e.operand;
                if (isRef(operand)) set.add(refPath(operand));
                return;
            }
            if (isRef(e)) {
                const t = unit.targets.get(e);
                if (!t) return;
                if (t.kind === 'input' && t.slot < rootView.stateWidth) set.add(refPath(e));
                if (t.kind === 'leaf' || t.kind === 'func') {
                    for (const name of readSetOf(t.name)) set.add(name);
                }
                return;
            }
            if (isNegate(e)) return climb(e.operand, unit, set);
            if (isImplicitMul(e) || isBinary(e)) {
                climb(e.left, unit, set);
                climb(e.right, unit, set);
                return;
            }
            if (isLetIn(e)) {
                climb(e.value, unit, set);
                climb(e.body, unit, set);
                return;
            }
            if (isIfElse(e)) {
                climb(e.condition, unit, set);
                climb(e.whenTrue, unit, set);
                climb(e.whenFalse, unit, set);
                return;
            }
            if (isInterpolate(e)) {
                interpolateOperands(e).forEach((o) => climb(o, unit, set));
                return;
            }
            if (isCall(e)) {
                const t = unit.targets.get(e);
                if (t?.kind === 'func') {
                    for (const name of readSetOf(t.name)) set.add(name);
                }
                e.args.forEach((a) => climb(a, unit, set));
            }
        };

        for (const block of deltaBlocks) {
            const reads = readSetOf(`$when_${block.index}`);
            for (const f of block.fields) {
                if (!reads.has(f.name)) continue;
                warnings.push({
                    message:
                        `the condition of the block at ${block.at} reads \`${f.name}\`, ` +
                        `and the value measures it with \`delta ${f.name}\`. ` +
                        `The block turns on when \`${f.name}\` passes the condition, and the rising edge ` +
                        `restarts \`delta ${f.name}\` at 0 from that frame, so the value always starts ` +
                        'from the frame the condition chose. The program still compiles.',
                    at: block.at,
                });
            }
        }
        return distinct(warnings);
    };

    // ── 3. acyclic, over the resolved edges ─────────────────────────────────
    // Reported before every other fault: the compiler knows the names, so it can say which
    // cycle, and a name is more use than an opcode index.
    const allUnits = [...units, ...condUnits];
    const unitNames = new Set(allUnits.map((u) => u.name));
    const adjacency = new Map<string, Set<string>>();
    for (const unit of allUnits) {
        const r = resolved.get(unit.name)!;
        adjacency.set(
            unit.name,
            new Set([...r.callees].filter((n) => unitNames.has(n))),
        );
    }
    const unitOf = new Map(allUnits.map((u) => [u.name, u] as const));
    const outputUnits = new Set(
        outputItems.flatMap(({ decl: d, key }) =>
            isFieldDecl(d) ? [key] : d.properties.map((p) => `${key}.${p.name}`),
        ),
    );
    /** The label of the file a unit's source sits in; `undefined` for the root. */
    const labelOf = (unit: string): string | undefined => {
        const file = unitOf.get(unit)!.view.file;
        return file === 0 ? undefined : labels[file];
    };
    /** The name a unit has in its source, for a diagnostic. */
    const written = (unit: string): string =>
        unit.replace(/^\$with\d+\$/, 'with ').replace(/^\$(?:lib|m)\d+\$/, '');

    for (const unit of allUnits) {
        const cycle = findCycle(unit.name, adjacency);
        if (cycle) {
            const names = cycle.map(written);
            return {
                ok: false,
                errors: inFile(labelOf(cycle[0]), [
                    {
                        message:
                            `\`${names[0]}\` is recursive (${names.join(' → ')}). ` +
                            'moveby-lang forbids recursion: an acyclic call graph is what makes the ' +
                            'frame bound provable at compile time.',
                        at: names[0],
                    },
                ]),
                warnings: collectWarnings(),
                links: table.links,
            };
        }
    }

    // Two rules follow the calls of a unit: the resolve walk marked each direct read.
    /**
     * The first unit, from `start` through its calls, whose own reads `fault` rejects. A
     * `with` unit under `start` is checked on its own, and a leaf's reads are not the
     * caller's: the caller's read of the leaf is already marked.
     */
    const reach = <T,>(start: string, fault: (reads: DirectReads) => T | undefined) => {
        const seen = new Set<string>([start]);
        const queue = [start];
        for (let i = 0; i < queue.length; i++) {
            const found = fault(resolved.get(queue[i])!.reads);
            if (found !== undefined) return { unit: queue[i], found };
            for (const next of adjacency.get(queue[i]) ?? []) {
                if (!seen.has(next) && !outputUnits.has(next) && !next.startsWith('$with')) {
                    seen.add(next);
                    queue.push(next);
                }
            }
        }
        return undefined;
    };

    // OQ8: a `with` value is known at init, so it reads no value of the frame — no dynamic
    // input and no output, directly or through a call.
    for (const unit of givenUnits) {
        const hit = reach(unit.name, (reads) =>
            reads.dynamic !== undefined
                ? `the dynamic input \`${reads.dynamic}\``
                : reads.output !== undefined
                  ? `the output \`${reads.output}\``
                  : undefined,
        );
        if (!hit) continue;
        const { name, at } = unit.given!;
        const how =
            hit.unit === unit.name ? 'reads' : `calls \`${written(hit.unit)}\`, which reads`;
        const fault = {
            message:
                `the value of \`${name}\` ${how} ${hit.found}. A \`with\` value is fixed at init: ` +
                'it reads literals, `using` inputs and `let` functions that read no `dynamic`.',
            at,
        };
        errors.push(...inFile(labelOf(unit.name), [fault]));
    }

    // OQ1 (a): an imported function reads no input and no output, directly or through a call.
    imports.forEach((brought, file) => {
        for (const entry of brought.values()) {
            const found = reach(libUnitName(entry.file, entry.name), (reads) =>
                reads.input !== undefined
                    ? { what: 'input', path: reads.input }
                    : reads.output !== undefined
                      ? { what: 'output', path: reads.output }
                      : undefined,
            );
            if (!found) continue;
            const hit = { unit: found.unit, ...found.found };
            const source = labels[unitOf.get(hit.unit)!.view.file];
            const fault = {
                message:
                    `\`${entry.name}\` reads the ${hit.what} \`${hit.path}\` of \`${source}\`, ` +
                    'so it cannot be imported. An imported function reads no input and no output: ' +
                    'nothing at the call could supply it. Pass the value as a parameter.',
                at: `${labels[file]}:${lineOf(entry.from)}`,
            };
            errors.push(...inFile(file === 0 ? undefined : labels[file], [fault]));
        }
    });

    // Two instances of one file share their faults.
    if (errors.length > 0) {
        return { ok: false, errors: distinct(errors), warnings: collectWarnings(), links: table.links };
    }

    // ── 3b. the order of the blocks ─────────────────────────────────────────
    // Block k depends on block j when the condition of k reads, directly or through other
    // units, a target of j that uses `delta`. The compiler folds the condition of k into the
    // leaf of each target of k, so each dependency is also a call edge from every target of
    // k, and a loop of dependencies is a loop of calls. Stage 3 already rejected it, so this
    // sort always finishes. File order breaks ties.
    const deltaTargetsOf = new Map<DeltaBlock, Set<string>>();
    for (const [leaf, pieces] of whenPieces) {
        for (const p of pieces) {
            if (p.block && usesDelta(p.value)) {
                const set = deltaTargetsOf.get(p.block) ?? new Set<string>();
                set.add(leaf);
                deltaTargetsOf.set(p.block, set);
            }
        }
    }
    const depsOf = new Map<DeltaBlock, Set<DeltaBlock>>();
    for (const k of deltaBlocks) {
        const cond = `$when_${k.index}`;
        const seen = new Set<string>([cond]);
        const queue = [...adjacency.get(cond) ?? []];
        const deps = new Set<DeltaBlock>();
        while (queue.length > 0) {
            const name = queue.shift()!;
            if (!seen.has(name)) {
                seen.add(name);
                queue.push(...adjacency.get(name) ?? []);
            }
            for (const j of deltaBlocks) {
                if (j !== k && deltaTargetsOf.get(j)?.has(name)) deps.add(j);
            }
        }
        depsOf.set(k, deps);
    }
    const sorted: DeltaBlock[] = [];
    const done = new Set<DeltaBlock>();
    while (sorted.length < deltaBlocks.length) {
        const next = deltaBlocks.find(
            (b) => !done.has(b) && [...depsOf.get(b)!].every((d) => done.has(d)),
        );
        if (!next) break; // unreachable: stage 3 rejected the loop
        sorted.push(next);
        done.add(next);
    }
    deltaBlocks = sorted;

    // ── 5. emit ─────────────────────────────────────────────────────────────
    // One helper for each spring curve the program uses, laid out after the units. A helper is
    // not a unit: it has no source, it is not an output, and it calls nothing.
    const springs = Object.keys(SPRINGS).filter((curve) =>
        [...resolved.values()].some((r) => r.callees.has(springHelper(curve))),
    );
    let linkOrder = [...allUnits.map((u) => u.name), ...springs.map(springHelper)];
    const emitted = new Map<string, { code: Op[]; frame: number; arity: number }>();
    for (const unit of allUnits) {
        const r = resolved.get(unit.name)!;
        emitted.set(unit.name, emitFunction(unit, r, linkOrder, errors));
    }
    for (const curve of springs) emitted.set(springHelper(curve), springFunction(curve));

    // ── 5b. fold ────────────────────────────────────────────────────────────
    // Each function's code with its constants computed and its dead code gone (`src/fold.ts`).
    // Nothing here can fail: the result is bytecode of the same instruction set. The roots are
    // the functions a host runs by name, each output leaf and each block condition; a function
    // that no root reaches has no caller left, and leaves the layout.
    if (fold) {
        const roots = [
            ...outputItems.flatMap(({ decl: d, key }) =>
                isFieldDecl(d) ? [key] : d.properties.map((p) => `${key}.${p.name}`),
            ),
            ...deltaBlocks.map((b) => `$when_${b.index}`),
            // A computed kind argument is run by name too: nothing in the code calls it.
            ...outputItems.flatMap(({ owner, decl: d }) =>
                isFieldDecl(d)
                    ? []
                    : d.kind.args.flatMap((a) => {
                          const binding =
                              a.path !== undefined && a.path.length > 0
                                  ? views[owner.id].inputs.get(a.path.join('.'))
                                  : undefined;
                          return binding?.kind === 'computed' ? [binding.unit] : [];
                      }),
            ),
        ];
        const stage = foldStage(emitted, linkOrder, roots);
        for (const [name, e] of stage.folded) emitted.set(name, e);
        linkOrder = stage.linkOrder;
    }

    // ── 6. link ─────────────────────────────────────────────────────────────
    const layout: Func[] = [];
    let cursor = 0;
    for (const name of linkOrder) {
        const e = emitted.get(name)!;
        layout.push({ name, entry: cursor, len: e.code.length, arity: e.arity, frame: e.frame });
        cursor += e.code.length;
    }
    const entryOf = new Map(layout.map((f) => [f.name, f.entry]));

    const code: Op[] = [];
    for (const f of layout) {
        const e = emitted.get(f.name)!;
        for (const instr of e.code) {
            if (instr.op === 'Jump' || instr.op === 'JumpIfFalse') {
                // Jump targets are emitted relative to the function, then rebased.
                code.push({ ...instr, target: instr.target + f.entry });
            } else if (instr.op === 'Call') {
                // `target` holds a placeholder index into `linkOrder`; swap it for the entry.
                const calleeName = linkOrder[instr.target];
                code.push({
                    op: 'Call',
                    target: entryOf.get(calleeName)!,
                    arity: instr.arity,
                    fpDelta: instr.fpDelta,
                });
            } else {
                code.push(instr);
            }
        }
    }

    const funcIndex = new Map(layout.map((f, i) => [f.name, i]));
    const reads = readSets(code, layout);

    // The kind enum: the program's call names, in name order. A name's index is its
    // number, and `$kind` carries that number in every frame of its objects.
    const kindNames = [
        ...new Set(outputItems.flatMap(({ decl }) => (isFieldDecl(decl) ? [] : [decl.kind.name]))),
    ].sort();
    const kindId = new Map(kindNames.map((n, i) => [n, i] as const));
    /** The kind as the manifest reports it, and as the bytecode carries it. */
    const manifestKindOf = (d: ObjectDecl, view: View): ObjectManifestOutput['kind'] => ({
        name: d.kind.name,
        id: kindId.get(d.kind.name)!,
        args: d.kind.args.map((a) => {
            const segments = a.path;
            if (segments !== undefined && segments.length > 0) {
                const path = segments.join('.');
                const binding = view.inputs.get(path)!;
                if (binding.kind === 'slot') return { using: binding.path };
                return binding.kind === 'constant' ? binding.value : { computed: path };
            }
            // A STRING terminal's value arrives without its quotes. The grammar gives
            // every argument exactly one of the two shapes, so the value is here.
            return a.value as number | string;
        }),
    });
    const bytecodeKindOf = (d: ObjectDecl, view: View): ObjectKind => ({
        type: 'call',
        name: d.kind.name,
        id: kindId.get(d.kind.name)!,
        args: d.kind.args.map((a): KindValue => {
            const segments = a.path;
            if (segments !== undefined && segments.length > 0) {
                const path = segments.join('.');
                const binding = view.inputs.get(path)!;
                if (binding.kind === 'slot') {
                    return { kind: 'using', slot: binding.slot, path: binding.path };
                }
                if (binding.kind === 'constant') return { kind: 'literal', value: binding.value };
                return { kind: 'computed', func: funcIndex.get(binding.unit)!, path };
            }
            // The grammar gives every argument exactly one of the two shapes.
            return { kind: 'literal', value: a.value as number | string };
        }),
    });

    const manifest: Manifest = {
        kinds: kindNames,
        dynamic: dynamicFields,
        using: usingInputs,
        outputs: outputItems.map(({ owner, decl: d, key }) => {
            const at = `${labels[owner.file]}:${lineOf(d)}`;
            return isFieldDecl(d)
                ? { name: key, type: 'field' as const, at }
                : {
                      name: key,
                      type: 'object' as const,
                      kind: manifestKindOf(d, views[owner.id]),
                      properties: d.properties.map((p) => p.name),
                      at,
                  };
        }),
        // In file order, whatever the table order: the manifest is the build's side of
        // fork I, and it maps the index a `snapshots()` entry reports to the block's line.
        blocks: [...deltaBlocks]
            .sort((a, b) => a.index - b.index)
            .map((b) => {
                // A block of a named instance says which one; the root's prefix is empty.
                const instance = programWhens[b.index].owner.prefix.slice(0, -1);
                return { index: b.index, at: b.at, ...(instance === '' ? {} : { instance }) };
            }),
    };
    const snapshotCount = deltaBlocks.reduce((n, b) => n + b.fields.length, 0);
    const warnings = collectWarnings();
    return {
        ok: true,
        bytecode: {
            code,
            funcs: layout,
            // The width of the whole record: dynamic inputs, using inputs, snapshot slots.
            recordWidth: inputWidth + snapshotCount,
            dynamicFields,
            usingInputs,
            blocks: deltaBlocks.map((b) => ({
                cond: funcIndex.get(`$when_${b.index}`)!,
                at: b.at,
                when: b.index,
                fields: b.fields,
            })),
            outputs: outputItems.map(({ owner, decl: d, key }) =>
                isFieldDecl(d)
                    ? {
                          name: key,
                          type: 'field' as const,
                          func: funcIndex.get(key)!,
                          reads: reads[funcIndex.get(key)!],
                      }
                    : {
                          name: key,
                          type: 'object' as const,
                          kind: bytecodeKindOf(d, views[owner.id]),
                          properties: d.properties.map((p) => ({
                              name: p.name,
                              func: funcIndex.get(`${key}.${p.name}`)!,
                              reads: reads[funcIndex.get(`${key}.${p.name}`)!],
                          })),
                      },
            ),
        },
        manifest,
        warnings,
        links: table.links,
    };
}

/** The diagnostics without repeats: two instances of one file report one fault twice. */
function distinct(faults: readonly Diagnostic[]): Diagnostic[] {
    return [...new Map(faults.map((f) => [`${f.at}\n${f.message}`, f])).values()];
}

/** Every name an expression calls or reads bare: the candidates for a `let` it calls. */
function calledNames(e: Expression): string[] {
    const names: string[] = [];
    const visit = (node: Expression): void => {
        if (isRef(node)) names.push(refPath(node));
        else if (isCall(node)) {
            names.push(node.callee);
            node.args.forEach(visit);
        } else if (isNegate(node) || isDelta(node)) visit(node.operand);
        else if (isImplicitMul(node) || isBinary(node)) {
            visit(node.left);
            visit(node.right);
        } else if (isLetIn(node)) {
            visit(node.value);
            visit(node.body);
        } else if (isIfElse(node)) {
            visit(node.condition);
            visit(node.whenTrue);
            visit(node.whenFalse);
        } else if (isInterpolate(node)) interpolateOperands(node).forEach(visit);
    };
    visit(e);
    return names;
}

/**
 * Resolve every name in one unit's body, then fold its WHEN overrides in.
 *
 * The scope follows the position in the source: a property leaf of an object reads its
 * siblings by their bare names, and nothing else does — a WHEN condition or value sits
 * outside every object block, so it reads top-level names only. A `let … in` binding stays
 * inside its own expression; the slot counter is the unit's, so separate expressions of one
 * leaf never share a slot.
 *
 * The pieces were gathered in file order; the last one becomes the outermost `if`, so it
 * wins where two conditions both hold. Each expression is resolved before the join, so the
 * joined tree is already resolved when emit walks it.
 */
function resolveUnit(
    unit: EmitUnit,
    pieces: WhenPiece[],
    errors: Diagnostic[],
    table: LinkTable,
): ResolvedUnit {
    const view = unit.view;
    const reads: DirectReads = {};
    const targets = new Map<Expression, Resolved>();
    const callees = new Set<string>();

    duplicates(unit.params).forEach((n) =>
        errors.push({ message: `duplicate parameter \`${n}\` in \`${unit.name}\``, at: unit.name }),
    );
    unit.params.forEach((p) => rejectConstantName(errors, p, 'a parameter'));

    const scope: WalkScope = {
        owner: unit.owner,
        siblings: unit.siblings ?? new Set<string>(),
        slots: new Map<string, number>(),
        binds: new Map<string, Range>(),
        frame: { n: 0 },
    };
    unit.params.forEach((p, i) => scope.slots.set(p, i));
    // Each parameter's own ID, so a read of it links to its name in the `let` line.
    unit.decl?.params.forEach((p) => putSpan(scope.binds, p.name, propertySpan(p, 'name')));
    scope.frame.n = unit.params.length;

    const resolveExpr = (e: Expression, s: WalkScope): void => {
        if (isNumberLiteral(e)) return;

        if (isRef(e)) {
            // The read's own spans: one per ID segment, in order.
            const segments = segmentSpans(e);
            const nameAt = segments[0] ?? propertySpan(e, 'name');
            const path = refPath(e);
            const dotted = e.sub !== undefined && e.sub.length > 0;

            /**
             * A read of one input leaf: one link per segment of its path, and the target its
             * binding gives. A moved file's input may be its `move`'s value, and no slot.
             */
            const readInput = (binding: Binding, leafPath: string): void => {
                const isDynamic = binding.kind === 'slot' && binding.slot < view.stateWidth;
                const map = isDynamic ? view.spans.state : view.spans.static;
                const parts = leafPath.split('.');
                for (let i = 0; i < parts.length; i++) {
                    const segment = parts.slice(0, i + 1).join('.');
                    record(view, table, segments[i], 'input', segment, map.get(segment));
                }
                reads.input ??= leafPath;
                if (isDynamic) reads.dynamic ??= leafPath;
                if (binding.kind === 'slot') {
                    targets.set(e, { kind: 'input', slot: binding.slot });
                } else if (binding.kind === 'constant') {
                    targets.set(e, { kind: 'constant', value: binding.value });
                } else {
                    targets.set(e, { kind: 'func', name: binding.unit, arity: 0 });
                    callees.add(binding.unit);
                }
            };

            /**
             * One link for each named move at the head of a child output's path. Returns how
             * many segments those names take.
             */
            const recordMoves = (): number => {
                const parts = path.split('.');
                let taken = 0;
                for (let i = 0; i < parts.length; i++) {
                    const prefix = parts.slice(0, i + 1).join('.');
                    const move = view.instances.get(prefix);
                    if (move === undefined) continue;
                    record(view, table, segments[i], 'instance', prefix, move.span, move.file);
                    taken = i + 1;
                }
                return taken;
            };

            /** A read of one output leaf, wherever its name sits. */
            const readLeaf = (leaf: LeafEntryOf, key: string, at: Range | undefined): void => {
                record(view, table, at, 'leaf', key, leaf.span, leaf.file);
                reads.output ??= key;
                targets.set(e, { kind: 'leaf', name: leaf.unit });
                callees.add(leaf.unit);
            };

            if (dotted) {
                // A dotted read names an output by its path, or one leaf of an input group.
                // It is legal everywhere, also inside that object's own block. One
                // namespace, so the path has one reading. A named move puts its name before
                // each key of its file.
                const parts = [e.name, ...e.sub];
                const field = view.fields.get(path);
                if (field !== undefined) {
                    readLeaf(field, path, segments[recordMoves()]);
                    return;
                }
                // The object the path goes through: the longest head that names one.
                let split = parts.length - 1;
                while (split > 0 && !view.objects.has(parts.slice(0, split).join('.'))) split--;
                if (split > 0) {
                    const key = parts.slice(0, split).join('.');
                    const object = view.objects.get(key)!;
                    const at = recordMoves();
                    // The object name resolved even where its property did not.
                    record(view, table, segments[at], 'object', key, object.span, object.file);
                    if (parts.length > split + 1) {
                        errors.push({
                            message:
                                `\`${path}\` names too many levels. ` +
                                'An object read is `object.property`: a property is a number, and it holds no members.',
                            at: path,
                        });
                        targets.set(e, ZERO);
                        return;
                    }
                    const property = parts[split];
                    if (!object.properties.has(property)) {
                        errors.push({
                            message: `\`${key}\` has no property \`${property}\`.`,
                            at: path,
                        });
                        targets.set(e, ZERO);
                        return;
                    }
                    const leaf = view.properties.get(path)!;
                    readLeaf(leaf, path, segments[split]);
                    return;
                }
                if (view.instances.has(e.name)) {
                    recordMoves();
                    errors.push({
                        message: view.objects.has(path)
                            ? `\`${path}\` is an object, so it cannot be used as a value. ` +
                              `Read one property: write \`${path}.property\`.`
                            : view.instances.has(path)
                              ? `\`${path}\` is the name of a move, so it cannot be used as a value. ` +
                                `Read one of its outputs: write \`${path}.output\`.`
                              : `\`${path}\` names no output under \`${e.name}\`, a move of ` +
                                `\`${view.instances.get(e.name)!.moved}\`. Only outputs cross a file ` +
                                'boundary: a file reads no `let` and no input of a file it moves.',
                        at: path,
                    });
                    targets.set(e, ZERO);
                    return;
                }
                const binding = view.inputs.get(path);
                if (binding !== undefined) {
                    readInput(binding, path);
                    return;
                }
                if (view.groups.has(path)) {
                    errors.push({
                        message:
                            `\`${path}\` is a group of inputs, so it cannot be used as a value. ` +
                            'moveby-lang is first-order: a group is not a number. ' +
                            'Read one leaf by its path: `dynamic { camera { x, y } }` declares `camera.x`.',
                        at: path,
                    });
                    targets.set(e, ZERO);
                    return;
                }
                if (view.groups.has(e.name)) {
                    errors.push({
                        message:
                            `\`${path}\` names no leaf of the group \`${e.name}\`. ` +
                            'A path reads one leaf of a declared group, depth first: `dynamic { camera { x, y } }` declares `camera.x`.',
                        at: path,
                    });
                    targets.set(e, ZERO);
                    return;
                }
                if (view.inputs.has(e.name)) {
                    errors.push({
                        message:
                            `\`${e.name}\` is one input leaf, and a leaf holds no members, ` +
                            `so \`${path}\` names nothing.`,
                        at: path,
                    });
                    targets.set(e, ZERO);
                    return;
                }
                errors.push({
                    message:
                        `\`${e.name}\` is not a declared object, so it has no property \`${e.sub[0]}\`. ` +
                        'A dotted read names an object, then one of its properties, or a leaf of a declared input group.',
                    at: e.name,
                });
                targets.set(e, ZERO);
                return;
            }

            // A bare name, in priority order: constant, local, sibling, input, field, function.
            const constant = constantOf(e.name);
            if (constant !== undefined) {
                // A constant has no declaration in the file.
                record(view, table, nameAt, 'constant', e.name, null);
                targets.set(e, { kind: 'constant', value: constant });
                return;
            }
            const slot = s.slots.get(e.name);
            if (slot !== undefined) {
                record(view, table, nameAt, 'local', e.name, s.binds.get(e.name));
                targets.set(e, { kind: 'local', slot });
                return;
            }
            if (s.siblings.has(e.name) && s.owner !== undefined) {
                const leaf = `${s.owner}.${e.name}`;
                const sibling = view.properties.get(leaf)!;
                record(view, table, nameAt, 'leaf', leaf, sibling.span, sibling.file);
                reads.output ??= leaf;
                targets.set(e, { kind: 'leaf', name: sibling.unit });
                callees.add(sibling.unit);
                return;
            }
            const input = view.inputs.get(e.name);
            if (input !== undefined) {
                readInput(input, e.name);
                return;
            }
            if (view.groups.has(e.name)) {
                // A bare group is a compile error. The language is first-order, and a
                // group is not a number.
                errors.push({
                    message:
                        `\`${e.name}\` is a group of inputs, so it cannot be used as a value. ` +
                        'moveby-lang is first-order: read one leaf by its path, for example `camera.x`.',
                    at: e.name,
                });
                targets.set(e, ZERO);
                return;
            }
            const field = view.fields.get(e.name);
            if (field !== undefined) {
                reads.output ??= e.name;
                record(view, table, nameAt, 'leaf', e.name, field.span, field.file);
                targets.set(e, { kind: 'leaf', name: field.unit });
                callees.add(field.unit);
                return;
            }
            const fn = view.funcs.get(e.name);
            if (fn) {
                if (fn.decl.params.length > 0) {
                    // The first-order rule. A function has no value, so it cannot be
                    // mentioned except in a call.
                    errors.push({
                        message:
                            `\`${e.name}\` is a function, so it cannot be used as a value. ` +
                            'moveby-lang is first-order: write `' + e.name + '(…)` to call it.',
                        at: e.name,
                    });
                    targets.set(e, ZERO);
                } else {
                    // A zero-parameter `let` reads like a value, and costs one call.
                    record(view, table, nameAt, 'func', e.name, fn.span, fn.file);
                    targets.set(e, { kind: 'func', name: fn.unit, arity: 0 });
                    callees.add(fn.unit);
                }
                return;
            }
            if (view.objects.has(e.name)) {
                errors.push({
                    message:
                        `\`${e.name}\` is an object, so it cannot be used as a value. ` +
                        `Read one property: write \`${e.name}.property\`.`,
                    at: e.name,
                });
                targets.set(e, ZERO);
                return;
            }
            if (view.instances.has(e.name)) {
                recordMoves();
                errors.push({
                    message:
                        `\`${e.name}\` is the name of a move, so it cannot be used as a value. ` +
                        `Read one of its outputs: write \`${e.name}.output\`.`,
                    at: e.name,
                });
                targets.set(e, ZERO);
                return;
            }
            errors.push({ message: `unknown name \`${e.name}\``, at: e.name });
            targets.set(e, ZERO);
            return;
        }

        if (isNegate(e)) {
            resolveExpr(e.operand, s);
            return;
        }

        if (isImplicitMul(e)) {
            resolveExpr(e.left, s);
            resolveExpr(e.right, s);
            return;
        }

        if (isBinary(e)) {
            resolveExpr(e.left, s);
            resolveExpr(e.right, s);
            return;
        }

        if (isLetIn(e)) {
            // OQ1 (a): no declaration site may take a constant's name, a local binding
            // included. The bare reads inside the body still resolve to the constant.
            rejectConstantName(errors, e.name, 'a local binding');
            resolveExpr(e.value, s);
            // A fresh slot per binding. Reusing a shadowed name's slot would overwrite the
            // value the outer body still reads after the inner body ends.
            const slot = s.frame.n++;
            const outer = s.slots.get(e.name);
            const outerSpan = s.binds.get(e.name);
            s.slots.set(e.name, slot);
            const binding = propertySpan(e, 'name');
            if (binding !== undefined) s.binds.set(e.name, binding);
            else s.binds.delete(e.name);
            targets.set(e, { kind: 'local', slot });
            resolveExpr(e.body, s);
            // The binding ends where its body ends: restore what the body's scope shadowed.
            if (outer === undefined) s.slots.delete(e.name);
            else s.slots.set(e.name, outer);
            if (outerSpan === undefined) s.binds.delete(e.name);
            else s.binds.set(e.name, outerSpan);
            return;
        }

        if (isIfElse(e)) {
            resolveExpr(e.condition, s);
            resolveExpr(e.whenTrue, s);
            resolveExpr(e.whenFalse, s);
            return;
        }

        if (isInterpolate(e)) {
            interpolateOperands(e).forEach((operand) => resolveExpr(operand, s));
            // Fresh slots for each occurrence, and no name for any of them. So a nested
            // `interpolate` cannot overwrite the outer one, and no program can read them.
            const curve = e.curve ?? LINEAR;
            // An own key only, so `[constructor]` is not found on `Object.prototype`.
            const spring = Object.hasOwn(SPRINGS, curve) ? springHelper(curve) : undefined;
            if (spring !== undefined) {
                callees.add(spring);
            }
            if (spring !== undefined || curve === LINEAR) {
                // The curve resolved; a curve has no declaration in the file.
                record(view, table, propertySpan(e, 'curve'), 'curve', curve, null);
            } else {
                const known = [LINEAR, ...Object.keys(SPRINGS)].map((c) => `\`${c}\``).join(', ');
                errors.push({
                    message:
                        `unknown curve \`${curve}\`. A curve is one of ${known}. ` +
                        'With no curve the form is linear.',
                    at: curve,
                });
            }
            targets.set(e, { kind: 'interpolation', base: s.frame.n, spring });
            s.frame.n += INTERPOLATE_SLOTS;
            return;
        }

        if (isDelta(e)) {
            // `delta f` is legal only where a block owns the expression, and only on a state
            // field: the block's condition is off limits, and so is every other position.
            const block = s.deltaBlock;
            if (!block) {
                errors.push({
                    message:
                        '`delta` is only legal in the value of a WHEN block. ' +
                        'moveby-lang measures a change from the frame the block turned on, ' +
                        'so the form needs a block that owns it: write `WHEN <condition> { <target> = delta <field> }`.',
                    at: 'delta',
                });
                targets.set(e, ZERO);
                return;
            }
            const operand = e.operand;
            if (!isRef(operand)) {
                errors.push({
                    message:
                        '`delta` takes a dynamic input\'s path. ' +
                        'moveby-lang snapshots one input of the dynamic record; ' +
                        'an expression or a parenthesised value is not one.',
                    at: 'delta',
                });
                targets.set(e, ZERO);
                return;
            }
            const path = refPath(operand);
            const binding = view.inputs.get(path);
            const slot = slotOf(binding);
            if (slot === undefined || slot >= view.stateWidth) {
                const what = view.instances.has(operand.name)
                    ? `\`${path}\` names an output of a moved file`
                    : view.objects.has(operand.name)
                    ? `\`${path}\` names an object's property`
                    : binding !== undefined
                        ? `\`${path}\` is a using input`
                        : view.groups.has(path)
                          ? `\`${path}\` is a group of inputs`
                          : `\`${path}\` is not a declared dynamic input`;
                errors.push({
                    message:
                        `\`delta ${path}\` must name a dynamic input: ${what}. ` +
                        'moveby-lang snapshots one input of the dynamic record the host writes each frame.',
                    at: path,
                });
                targets.set(e, ZERO);
                return;
            }
            reads.dynamic ??= path;
            targets.set(e, { kind: 'delta', slot, snap: block.slots.get(path)! });
            // The field's path resolves too: each segment links the ID it names.
            const parts = path.split('.');
            const spans = segmentSpans(operand);
            for (let i = 0; i < parts.length; i++) {
                const segment = parts.slice(0, i + 1).join('.');
                record(view, table, spans[i], 'input', segment, view.spans.state.get(segment));
            }
            return;
        }

        if (isCall(e)) {
            // A call names a function, and a constant is not one. There is no overloading
            // and no shadowing: `pi(…)` is a fault at every call site.
            if (Object.hasOwn(CONSTANTS, e.callee)) {
                errors.push({
                    message:
                        `\`${e.callee}\` is a constant, so it cannot be called. ` +
                        'moveby-lang is first-order: only a function can be called; ' +
                        'a constant reads by its bare name.',
                    at: e.callee,
                });
                e.args.forEach((a) => resolveExpr(a, s));
                targets.set(e, ZERO);
                return;
            }

            const builtin = builtinOf(e.callee);
            if (builtin) {
                if (e.args.length !== builtin.arity) {
                    errors.push({
                        message: `\`${e.callee}\` takes ${builtin.arity} argument(s), got ${e.args.length}`,
                        at: e.callee,
                    });
                }
                // The builtin resolved; it has no declaration in the file.
                record(view, table, propertySpan(e, 'callee'), 'builtin', e.callee, null);
                e.args.forEach((a) => resolveExpr(a, s));
                return;
            }

            const fn = view.funcs.get(e.callee);
            if (fn) {
                const arity = fn.decl.params.length;
                if (e.args.length !== arity) {
                    errors.push({
                        message: `\`${e.callee}\` takes ${arity} argument(s), got ${e.args.length}`,
                        at: e.callee,
                    });
                }
                e.args.forEach((a) => resolveExpr(a, s));
                targets.set(e, { kind: 'func', name: fn.unit, arity });
                record(view, table, propertySpan(e, 'callee'), 'func', e.callee, fn.span, fn.file);
                callees.add(fn.unit);
                return;
            }

            // A call always names a function. These names are something else, or nothing.
            if (s.slots.has(e.callee) || view.inputs.has(e.callee)) {
                errors.push({
                    message:
                        `\`${e.callee}\` is a number, not a function. ` +
                        'moveby-lang is first-order, so only a declared function can be called.',
                    at: e.callee,
                });
            } else if (view.fields.has(e.callee)) {
                errors.push({
                    message:
                        `\`${e.callee}\` is an output, not a function. ` +
                        'A call names a function; read an output by its bare name.',
                    at: e.callee,
                });
            } else if (s.owner !== undefined && s.siblings.has(e.callee)) {
                errors.push({
                    message:
                        `\`${e.callee}\` is a property, not a function. ` +
                        `A call names a function; read the sibling by its bare name.`,
                    at: e.callee,
                });
            } else if (view.objects.has(e.callee)) {
                errors.push({
                    message:
                        `\`${e.callee}\` is an object, not a function. ` +
                        `A call names a function; read a property: write \`${e.callee}.property\`.`,
                    at: e.callee,
                });
            } else if (view.instances.has(e.callee)) {
                errors.push({
                    message:
                        `\`${e.callee}\` is the name of a move, not a function. ` +
                        `A call names a function; read an output of the move: write \`${e.callee}.output\`.`,
                    at: e.callee,
                });
            } else {
                errors.push({ message: `unknown function \`${e.callee}\``, at: e.callee });
            }
            e.args.forEach((a) => resolveExpr(a, s));
            targets.set(e, ZERO);
            return;
        }

        errors.push({ message: 'unsupported expression' });
    };

    resolveExpr(unit.body, scope);

    // Each WHEN expression resolves outside every object block, with its own bindings.
    const outside: WalkScope = {
        owner: undefined,
        siblings: new Set<string>(),
        slots: new Map<string, number>(),
        binds: new Map<string, Range>(),
        frame: scope.frame,
    };
    for (const piece of pieces) {
        resolveExpr(piece.condition, {
            ...outside,
            slots: new Map<string, number>(),
            binds: new Map<string, Range>(),
        });
        resolveExpr(piece.value, {
            ...outside,
            slots: new Map<string, number>(),
            binds: new Map<string, Range>(),
            deltaBlock: piece.block,
        });
    }

    // The join: each earlier piece nests into the else arm of the next, so the last piece in
    // the file is the outermost and wins where two conditions both hold.
    let body = unit.body;
    for (const piece of pieces) {
        body = ifElse(piece.condition, piece.value, body);
    }

    return { name: unit.name, body, targets, callees, frame: scope.frame.n, reads };
}

/**
 * Compile one unit body from its resolved targets. Jump targets are function-relative;
 * `link` rebases them.
 *
 * `linkOrder` is the layout the linker will use: a `Call` carries the callee's index in it as
 * a placeholder, which the linker swaps for the callee's entry.
 */
function emitFunction(
    unit: EmitUnit,
    resolved: ResolvedUnit,
    linkOrder: string[],
    errors: Diagnostic[],
): { code: Op[]; frame: number; arity: number } {
    const { targets, frame } = resolved;
    const code: Op[] = [];

    /** Placeholder index into `linkOrder`; resolved to an entry by `link`. */
    const callPlaceholder = (name: string): number => linkOrder.indexOf(name);

    const emitCall = (name: string, arity: number): void => {
        code.push({
            op: 'Call',
            target: callPlaceholder(name),
            arity,
            fpDelta: 0, // the caller's own frame size; filled in below, once it is final
        });
    };

    /**
     *   <condition>
     *   JumpIfFalse  →  else
     *   <whenTrue>
     *   Jump         →  join
     *   <whenFalse>
     *   join:
     *
     * Each of the three pieces leaves exactly one value.
     */
    const emitBranch = (condition: () => void, whenTrue: () => void, whenFalse: () => void): void => {
        condition();
        const toElse = code.length;
        code.push({ op: 'JumpIfFalse', target: -1 });
        whenTrue();
        const toJoin = code.length;
        code.push({ op: 'Jump', target: -1 });
        patch(code, toElse, code.length);
        whenFalse();
        patch(code, toJoin, code.length);
    };

    /**
     * `interpolate x: a..b -> c..d`, as the handbook states it:
     *
     *   a == b: a step — c before a, d from a onward
     *   x == a: exactly c
     *   otherwise u = (x - a) / (b - a), and u <= 0 gives c, u < 1 gives <between>, else d
     *
     * where `<between>` is `c + (d - c) * u` on the straight line, and
     * `d + (c - d) * spring(u)` on a spring. The two comparisons are the end rule; the
     * division is the lowering, which speaks where the rule is silent. A NaN bound or the
     * inside of an infinite range leaves `u` NaN, and NaN fails both progress tests, so the
     * result is `d`. The rule needs its own test at `a` because `x - a` is NaN there when
     * `a` is infinite, and it needs its own step test because `b - a` is `-0` from `+0` to
     * `-0`, which would give `u` the wrong sign.
     */
    const emitInterpolate = (e: Interpolate, base: number, spring: string | undefined): void => {
        const load = (slot: keyof typeof INTERPOLATE_SLOT): void => {
            code.push({ op: 'LoadLocal', index: base + INTERPOLATE_SLOT[slot] });
        };
        const compareProgress = (limit: number, op: 'Le' | 'Lt'): void => {
            load('progress');
            code.push({ op: 'Push', value: limit }, { op });
        };

        // Strict, and in reading order: each operand runs once, before any branch.
        interpolateOperands(e).forEach((operand, offset) => {
            walk(operand);
            code.push({ op: 'StoreLocal', index: base + offset });
        });

        const alongLine = (): void => {
            load('outputStart');
            load('outputEnd');
            load('outputStart');
            code.push({ op: 'Sub' });
            load('progress');
            code.push({ op: 'Mul' }, { op: 'Add' });
        };
        const alongSpring = (helper: string): void => {
            load('outputEnd');
            load('outputStart');
            load('outputEnd');
            code.push({ op: 'Sub' });
            load('progress');
            emitCall(helper, 1);
            code.push({ op: 'Mul' }, { op: 'Add' });
        };
        const between = spring === undefined ? alongLine : (): void => alongSpring(spring);

        // The end rule first. `a == b` is a step: `c` before `a`, `d` from `a` on.
        emitBranch(
            () => {
                load('inputStart');
                load('inputEnd');
                code.push({ op: 'Eq' });
            },
            () =>
                emitBranch(
                    () => {
                        load('input');
                        load('inputStart');
                        code.push({ op: 'Lt' });
                    },
                    () => load('outputStart'),
                    () => load('outputEnd'),
                ),
            // A non-empty range gives `c` exactly at `a`, even at an infinite `a`. The
            // rest is the lowering, where the rule is silent.
            () =>
                emitBranch(
                    () => {
                        load('input');
                        load('inputStart');
                        code.push({ op: 'Eq' });
                    },
                    () => load('outputStart'),
                    () => {
                        load('input');
                        load('inputStart');
                        code.push({ op: 'Sub' });
                        load('inputEnd');
                        load('inputStart');
                        code.push({ op: 'Sub' }, { op: 'Div' });
                        code.push({ op: 'StoreLocal', index: base + INTERPOLATE_SLOT.progress });
                        emitBranch(
                            () => compareProgress(0, 'Le'),
                            () => load('outputStart'),
                            () =>
                                emitBranch(
                                    () => compareProgress(1, 'Lt'),
                                    between,
                                    () => load('outputEnd'),
                                ),
                        );
                    },
                ),
        );
    };

    const walk = (e: Expression): void => {
        if (isNumberLiteral(e)) {
            code.push({ op: 'Push', value: e.value });
            return;
        }

        if (isRef(e)) {
            const t = targets.get(e)!;
            switch (t.kind) {
                case 'local':
                    code.push({ op: 'LoadLocal', index: t.slot });
                    return;
                case 'input':
                    code.push({ op: 'LoadInput', index: t.slot });
                    return;
                case 'leaf':
                    emitCall(t.name, 0);
                    return;
                case 'constant':
                    code.push({ op: 'Push', value: t.value });
                    return;
                case 'func':
                    emitCall(t.name, t.arity);
                    return;
                case 'zero':
                    code.push({ op: 'Push', value: 0 });
                    return;
            }
        }

        if (isNegate(e)) {
            walk(e.operand);
            code.push({ op: 'Neg' });
            return;
        }

        if (isImplicitMul(e)) {
            walk(e.left);
            walk(e.right);
            code.push({ op: 'Mul' });
            return;
        }

        if (isBinary(e)) {
            walk(e.left);
            walk(e.right);
            const op = ARITHMETIC[e.operator] ?? COMPARISONS[e.operator];
            if (!op) {
                errors.push({ message: `unknown operator \`${e.operator}\`` });
                code.push({ op: 'Push', value: 0 });
                return;
            }
            code.push({ op });
            return;
        }

        if (isLetIn(e)) {
            // The binding is evaluated once, here, and stored. Reads become `LoadLocal`.
            // The slot was allocated by resolve, so emit and resolve agree on the frame.
            const slot = (targets.get(e)! as { kind: 'local'; slot: number }).slot;
            walk(e.value);
            code.push({ op: 'StoreLocal', index: slot });
            walk(e.body);
            return;
        }

        if (isIfElse(e)) {
            emitBranch(
                () => walk(e.condition),
                () => walk(e.whenTrue),
                () => walk(e.whenFalse),
            );
            return;
        }

        if (isInterpolate(e)) {
            const t = targets.get(e)! as { kind: 'interpolation'; base: number; spring: string | undefined };
            emitInterpolate(e, t.base, t.spring);
            return;
        }

        if (isDelta(e)) {
            const t = targets.get(e)!;
            if (t.kind === 'delta') {
                // The field now, minus the field at the rising edge: both live in the record.
                code.push({ op: 'LoadInput', index: t.slot });
                code.push({ op: 'LoadInput', index: t.snap });
                code.push({ op: 'Sub' });
            } else {
                code.push({ op: 'Push', value: 0 }); // resolve already reported the fault
            }
            return;
        }

        if (isCall(e)) {
            const builtin = builtinOf(e.callee);
            if (builtin) {
                e.args.forEach(walk);
                code.push({ op: builtin.op });
                return;
            }
            const t = targets.get(e)!;
            if (t.kind === 'func') {
                e.args.forEach(walk);
                emitCall(t.name, t.arity);
                return;
            }
            code.push({ op: 'Push', value: 0 }); // resolve already reported the fault
            return;
        }

        // Resolve rejects any other shape before emit runs.
        code.push({ op: 'Push', value: 0 });
    };

    walk(resolved.body);
    code.push({ op: 'Ret' });

    // `fpDelta` is the caller's frame size, which is only final once the whole body is walked
    // (a `let` deep in a branch can still widen the window).
    for (const instr of code) {
        if (instr.op === 'Call') instr.fpDelta = frame;
    }

    return { code, frame, arity: unit.params.length };
}

function patch(code: Op[], at: number, target: number): void {
    const instr = code[at];
    if (instr.op === 'Jump' || instr.op === 'JumpIfFalse') instr.target = target;
}

function duplicates(names: string[]): string[] {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const n of names) {
        if (seen.has(n)) dupes.add(n);
        seen.add(n);
    }
    return [...dupes];
}

/**
 * The read-set of every function, by its index in `funcs`: the slots its own `LoadInput`
 * instructions name, and those of every function it calls, in either arm of every branch. A
 * leaf's read-set is its function's (`FieldOutput.reads`).
 *
 * The walk reads the linked code, because the code is what runs. It visits each function once,
 * and it recurses one level per call in a chain: no deeper than the cycle search of stage 3
 * already went over the same edges. Stage 3 rejected every cycle, so the walk ends.
 */
function readSets(code: Op[], funcs: Func[]): number[][] {
    const indexOfEntry = new Map(funcs.map((f, i) => [f.entry, i] as const));
    /** The slots a function names itself, and the functions it calls, by index. */
    const own: Set<number>[] = [];
    const callees: number[][] = [];
    funcs.forEach((f, i) => {
        own[i] = new Set<number>();
        callees[i] = [];
        for (let pc = f.entry; pc < f.entry + f.len; pc++) {
            const instr = code[pc];
            if (instr.op === 'LoadInput') own[i].add(instr.index);
            else if (instr.op === 'Call') callees[i].push(indexOfEntry.get(instr.target)!);
        }
    });

    const sets: (Set<number> | undefined)[] = new Array(funcs.length);
    const readOf = (i: number): Set<number> => {
        let set = sets[i];
        if (!set) {
            set = new Set(own[i]);
            for (const callee of callees[i]) {
                for (const slot of readOf(callee)) set.add(slot);
            }
            sets[i] = set;
        }
        return set;
    };
    return funcs.map((_, i) => [...readOf(i)].sort((a, b) => a - b));
}

/** Depth-first search for a cycle reachable from `start`, over resolved call edges. */
function findCycle(start: string, adjacency: Map<string, Set<string>>): string[] | undefined {
    const path: string[] = [];
    const onPath = new Set<string>();
    const done = new Set<string>();

    const visit = (name: string): string[] | undefined => {
        if (onPath.has(name)) return [...path.slice(path.indexOf(name)), name];
        if (done.has(name)) return undefined;

        onPath.add(name);
        path.push(name);
        for (const callee of adjacency.get(name) ?? []) {
            const found = visit(callee);
            if (found) return found;
        }
        path.pop();
        onPath.delete(name);
        done.add(name);
        return undefined;
    };
    return visit(start);
}
