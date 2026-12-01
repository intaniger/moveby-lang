// The compiler: a `moveby-lang` source file becomes bytecode the Rust runtime can verify and run.
//
// Seven stages. Each one names what it rejects, because every error in this language is a
// compile-time error — the runtime's only run-time faults are an input record that is too short
// and a using value missing at init.
//
//   1. collect    gather the input record, the outputs, and the functions
//   2. resolve    give every name one target, per expression, with its scope
//   3. acyclic    reject recursion over the resolved edges, so the frame bound is provable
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
    InputField,
    Interpolate,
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
    isInterpolate,
    isLetIn,
    isNegate,
    isNumberLiteral,
    isObjectDecl,
    isRef,
    isUsingDecl,
    isWhenDecl,
} from './generated/ast.js';
import { foldStage } from './fold.js';

// ── the instruction set, mirroring runtime/src/op.rs ────────────────────────────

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
          /** The path, as the author wrote it. */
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
        /** A literal as the author wrote it; a using argument names its leaf's path. */
        args: (number | string | { using: string })[];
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
    blocks: { index: number; at: string }[];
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
    /** The declaration the name resolves to, or null when it has none in this file. */
    target: Range | null;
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

/**
 * Collect the blocks that use `delta`, in file order, and hand out their snapshot slots.
 * `base` is the first free slot of the record — directly after the using inputs — so a
 * program with no `delta` gains no slot and its record keeps its old width.
 */
function collectDeltaBlocks(
    whens: WhenDecl[],
    base: number,
    file: string,
    symbols: Pick<Symbols, 'inputs'>,
): DeltaBlock[] {
    const blocks: DeltaBlock[] = [];
    let nextSlot = 0;
    whens.forEach((w, index) => {
        let block: DeltaBlock | undefined;
        for (const t of w.targets) {
            if (!usesDelta(t.value)) continue;
            block ??= {
                index,
                at: `${file}:${(w.$cstNode?.range.start.line ?? 0) + 1}`,
                condition: w.condition,
                slots: new Map(),
                fields: [],
            };
            nameDeltaFields(t.value, (name) => {
                if (block!.slots.has(name)) return;
                const slot = symbols.inputs.get(name);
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

const ZERO: Resolved = { kind: 'zero' };

/** Every top-level name, in one namespace, with its wire slot or declaration. */
interface Symbols {
    /**
     * The input record's leaves, keyed by dotted path, valued by wire slot. A bare leaf's
     * key is its name; a member of a group is keyed by the path a read writes: `camera.x`.
     */
    inputs: Map<string, number>;
    /** The paths that name a group: they hold members, and are not values. */
    groups: Set<string>;
    /** How many of the leading wire slots are dynamic inputs; the rest are using inputs. */
    stateWidth: number;
    funcs: Map<string, FunDecl>;
    /** Field-output names; each is also the name of its leaf. */
    fields: Set<string>;
    /** Object names, keyed to their property names. */
    objects: Map<string, Set<string>>;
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

/** The links side-output: every declaration's ID, and the links as the walk finds them. */
interface LinkTable {
    spans: DeclSpans;
    /** One entry per resolved name, in walk order. */
    links: Link[];
}

/** Record one resolved name beside its `targets.set`: the read's span, and the declaration. */
function record(
    table: LinkTable,
    ref: Range | undefined,
    kind: LinkKind,
    path: string,
    target: Range | undefined | null,
): void {
    if (ref === undefined) return; // a synthetic node the parser did not build carries no span
    table.links.push({ ref, kind, path, target: target ?? null });
}

interface ResolvedUnit {
    name: string;
    /** The body emit walks: the author's expression, or the WHEN-lowered join of it. */
    body: Expression;
    targets: Map<Expression, Resolved>;
    /** Every leaf or function this unit's body calls, directly. */
    callees: Set<string>;
    frame: number;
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

/**
 * Compile a parsed program.
 *
 * `fold` turns stage 5b off. Only the tests pass it: they compare both paths over every
 * example, bit for bit, which is the gate commitment 7 names. A host gets no option, and
 * `compileSource` does not pass it.
 */
export function compile(ast: AstProgram, options: { fold?: boolean } = {}): CompileResult {
    const errors: Diagnostic[] = [];
    const fold = options.fold ?? true;

    // ── 1. collect ──────────────────────────────────────────────────────────
    // The slots follow the declaration, depth first: a group contributes one slot per leaf,
    // in walk order, and two programs with the same declaration have the same slots.
    const dynamicDecls = ast.declarations.filter(isDynamicDecl) as DynamicDecl[];
    if (dynamicDecls.length > 1) {
        errors.push({ message: 'more than one `dynamic` declaration' });
    }
    const dynamicPaths = collectInputPaths(dynamicDecls[0]?.fields ?? []);
    const dynamicFields = dynamicPaths.filter((m) => !m.group).map((m) => m.path);
    const dynamicTopNames = dynamicPaths.filter((m) => !m.path.includes('.')).map((m) => m.path);

    const usingDecls = ast.declarations.filter(isUsingDecl) as UsingDecl[];
    if (usingDecls.length > 1) {
        errors.push({ message: 'more than one `using` declaration' });
    }
    const usingPaths = collectInputPaths(usingDecls[0]?.fields ?? []);
    const usingInputs = usingPaths.filter((m) => !m.group).map((m) => m.path);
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
    // The whole input record, in wire order: dynamic inputs first, then using inputs.
    const inputWidth = dynamicFields.length + usingInputs.length;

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
            if (usingInputs.includes(path)) continue;
            errors.push({
                message: dynamicFields.includes(path)
                    ? `\`${path}\` is a dynamic input. A kind argument names a using leaf: ` +
                      'its value is fixed for the life of an instance, and a dynamic input ' +
                      'changes every frame.'
                    : `\`${path}\` is not a declared using leaf. ` +
                      'A kind argument names a using input by its path: ' +
                      '`using { atlas { tree } }` declares `atlas.tree`.',
                at: `${fileOf(ast)}:${(o.$cstNode?.range.start.line ?? 0) + 1}`,
            });
        }
    }

    if (fields.length === 0 && objects.length === 0) {
        errors.push({
            message:
                'a program declares no output. Write `out field name = expression` or `object name = kind { … }` to state a result.',
        });
    }

    // A WHEN target must name an output that exists: `object.property`, or a bare field name.
    // A bare name never names a sibling here: a WHEN block sits outside every object block.
    for (const w of whens) {
        for (const t of w.targets) {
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

    if (errors.length > 0) return { ok: false, errors, warnings: [], links: [] };

    // ── 2 + 4. resolve every unit, with its own scope ────────────────────────
    const symbols: Symbols = {
        inputs: new Map(),
        groups: new Set([...dynamicPaths, ...usingPaths].filter((m) => m.group).map((m) => m.path)),
        stateWidth: dynamicFields.length,
        funcs: byName,
        fields: new Set(fields.map((f) => f.name)),
        objects: new Map(objects.map((o) => [o.name, new Set(o.properties.map((p) => p.name))])),
    };
    dynamicFields.forEach((n, i) => symbols.inputs.set(n, i));
    usingInputs.forEach((n, j) => symbols.inputs.set(n, dynamicFields.length + j));

    // The links side-output: where every name is declared. The resolve walk reads it beside
    // every `targets.set`, and one link per resolved name lands in `table.links`.
    const table: LinkTable = {
        spans: {
            state: new Map(),
            static: new Map(),
            outputs: new Map(),
            objects: new Map(),
            properties: new Map(),
            funcs: new Map(),
        },
        links: [],
    };
    putInputSpans(dynamicDecls[0]?.fields ?? [], '', table.spans.state);
    putInputSpans(usingDecls[0]?.fields ?? [], '', table.spans.static);
    fields.forEach((f) => putSpan(table.spans.outputs, f.name, propertySpan(f, 'name')));
    for (const o of objects) {
        putSpan(table.spans.objects, o.name, propertySpan(o, 'name'));
        o.properties.forEach((p) =>
            putSpan(table.spans.properties, `${o.name}.${p.name}`, propertySpan(p, 'name')),
        );
    }
    funcs.forEach((f) => putSpan(table.spans.funcs, f.name, propertySpan(f, 'name')));

    // The blocks that use `delta`, in file order before the sort below, with their snapshot
    // slots. Slot 0 of the snapshot region sits directly after the using inputs. The units
    // resolve against the table, so this runs first.
    let deltaBlocks = collectDeltaBlocks(
        whens,
        inputWidth,
        fileOf(ast),
        symbols,
    );
    const blockOfDecl = new Map<WhenDecl, DeltaBlock>();
    whens.forEach((w, i) => {
        const b = deltaBlocks.find((d) => d.index === i);
        if (b) blockOfDecl.set(w, b);
    });

    const outputDecls = ast.declarations.filter(
        (d) => isFieldDecl(d) || isObjectDecl(d),
    ) as (FieldDecl | ObjectDecl)[];
    const units: EmitUnit[] = [];
    for (const d of outputDecls) {
        if (isFieldDecl(d)) {
            units.push({ name: d.name, params: [], body: d.value });
        } else {
            const siblings = new Set(d.properties.map((p) => p.name));
            for (const p of d.properties) {
                units.push({
                    name: `${d.name}.${p.name}`,
                    params: [],
                    body: p.value,
                    owner: d.name,
                    siblings,
                });
            }
        }
    }
    for (const f of funcs) {
        units.push({
            name: f.name,
            params: f.params.map((p) => p.name),
            body: f.body,
            decl: f,
        });
    }

    // One function for the condition of each block that uses `delta`. The instance runs it
    // once per frame, before the leaves run; the leaf still carries the condition inline.
    // `$` is outside `ID`, so no program can name one.
    const condUnits: EmitUnit[] = deltaBlocks.map((b) => ({
        name: `$when_${b.index}`,
        params: [],
        body: b.condition,
    }));

    // Every WHEN that targets one leaf, in file order. The last block in the file is the
    // outermost, so it wins where two conditions both hold.
    const whenPieces = new Map<string, WhenPiece[]>();
    for (const w of whens) {
        for (const t of w.targets) {
            const leaf = t.property !== undefined ? `${t.name}.${t.property}` : t.name;
            const list = whenPieces.get(leaf) ?? [];
            list.push({ condition: w.condition, value: t.value, block: blockOfDecl.get(w) });
            whenPieces.set(leaf, list);
        }
    }

    const resolved = new Map<string, ResolvedUnit>();
    for (const unit of [...units, ...condUnits]) {
        resolved.set(
            unit.name,
            resolveUnit(unit, whenPieces.get(unit.name) ?? [], symbols, errors, table),
        );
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
                if (t.kind === 'input' && t.slot < symbols.stateWidth) set.add(refPath(e));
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
        return warnings;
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
    for (const unit of allUnits) {
        const cycle = findCycle(unit.name, adjacency);
        if (cycle) {
            return {
                ok: false,
                errors: [
                    {
                        message:
                            `\`${cycle[0]}\` is recursive (${cycle.join(' → ')}). ` +
                            'moveby-lang forbids recursion: an acyclic call graph is what makes the ' +
                            'frame bound provable at compile time.',
                        at: cycle[0],
                    },
                ],
                warnings: collectWarnings(),
                links: table.links,
            };
        }
    }

    if (errors.length > 0) {
        return { ok: false, errors, warnings: collectWarnings(), links: table.links };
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
            ...outputDecls.flatMap((d) =>
                isFieldDecl(d) ? [d.name] : d.properties.map((p) => `${d.name}.${p.name}`),
            ),
            ...deltaBlocks.map((b) => `$when_${b.index}`),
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
    const kindNames = [...new Set(objects.map((o) => o.kind.name))].sort();
    const kindId = new Map(kindNames.map((n, i) => [n, i] as const));
    /** The kind as the manifest reports it, and as the bytecode carries it. */
    const manifestKindOf = (d: ObjectDecl): ObjectManifestOutput['kind'] => ({
        name: d.kind.name,
        id: kindId.get(d.kind.name)!,
        args: d.kind.args.map((a) => {
            const segments = a.path;
            if (segments !== undefined && segments.length > 0) return { using: segments.join('.') };
            // A STRING terminal's value arrives without its quotes. The grammar gives
            // every argument exactly one of the two shapes, so the value is here.
            return a.value as number | string;
        }),
    });
    const bytecodeKindOf = (d: ObjectDecl): ObjectKind => ({
        type: 'call',
        name: d.kind.name,
        id: kindId.get(d.kind.name)!,
        args: d.kind.args.map((a): KindValue => {
            const segments = a.path;
            if (segments !== undefined && segments.length > 0) {
                const path = segments.join('.');
                return { kind: 'using', slot: symbols.inputs.get(path)!, path };
            }
            // The grammar gives every argument exactly one of the two shapes.
            return { kind: 'literal', value: a.value as number | string };
        }),
    });

    const manifest: Manifest = {
        kinds: kindNames,
        dynamic: dynamicFields,
        using: usingInputs,
        outputs: outputDecls.map((d) => {
            const at = `${fileOf(ast)}:${(d.$cstNode?.range.start.line ?? 0) + 1}`;
            return isFieldDecl(d)
                ? { name: d.name, type: 'field' as const, at }
                : {
                      name: d.name,
                      type: 'object' as const,
                      kind: manifestKindOf(d),
                      properties: d.properties.map((p) => p.name),
                      at,
                  };
        }),
        // In file order, whatever the table order: the manifest is the build's side of
        // fork I, and it maps the index a `snapshots()` entry reports to the block's line.
        blocks: [...deltaBlocks]
            .sort((a, b) => a.index - b.index)
            .map((b) => ({ index: b.index, at: b.at })),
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
            outputs: outputDecls.map((d) =>
                isFieldDecl(d)
                    ? {
                          name: d.name,
                          type: 'field' as const,
                          func: funcIndex.get(d.name)!,
                          reads: reads[funcIndex.get(d.name)!],
                      }
                    : {
                          name: d.name,
                          type: 'object' as const,
                          kind: bytecodeKindOf(d),
                          properties: d.properties.map((p) => ({
                              name: p.name,
                              func: funcIndex.get(`${d.name}.${p.name}`)!,
                              reads: reads[funcIndex.get(`${d.name}.${p.name}`)!],
                          })),
                      },
            ),
        },
        manifest,
        warnings,
        links: table.links,
    };
}

/** The file name a parsed program came from, for the manifest's `at` entries. */
function fileOf(ast: AstProgram): string {
    const path = ast.$document?.uri.path;
    if (!path) return '?';
    return path.split('/').pop() ?? '?';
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
    symbols: Symbols,
    errors: Diagnostic[],
    table: LinkTable,
): ResolvedUnit {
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

            /** One link per segment of an input path: each ID to the declaration it names. */
            const recordInputPath = (leafPath: string, slot: number): void => {
                const parts = leafPath.split('.');
                const map = slot < symbols.stateWidth ? table.spans.state : table.spans.static;
                for (let i = 0; i < parts.length; i++) {
                    const segment = parts.slice(0, i + 1).join('.');
                    record(table, segments[i], 'input', segment, map.get(segment));
                }
            };

            if (dotted) {
                // A dotted read names an object and one of its properties, or one leaf of
                // an input group. It is legal everywhere, also inside that object's own
                // block. One namespace, so the first name has one reading.
                const props = symbols.objects.get(e.name);
                if (props) {
                    if (e.sub.length > 1) {
                        errors.push({
                            message:
                                `\`${path}\` names too many levels. ` +
                                'An object read is `object.property`: a property is a number, and it holds no members.',
                            at: path,
                        });
                        record(table, nameAt, 'object', e.name, table.spans.objects.get(e.name));
                        targets.set(e, ZERO);
                        return;
                    }
                    // The object name resolved even where its property did not.
                    record(table, nameAt, 'object', e.name, table.spans.objects.get(e.name));
                    if (!props.has(e.sub[0])) {
                        errors.push({
                            message: `\`${e.name}\` has no property \`${e.sub[0]}\`.`,
                            at: path,
                        });
                        targets.set(e, ZERO);
                        return;
                    }
                    record(table, segments[1], 'leaf', path, table.spans.properties.get(path));
                    targets.set(e, { kind: 'leaf', name: path });
                    callees.add(path);
                    return;
                }
                const slot = symbols.inputs.get(path);
                if (slot !== undefined) {
                    // One leaf of the record: the slots follow the declaration, depth first.
                    recordInputPath(path, slot);
                    targets.set(e, { kind: 'input', slot });
                    return;
                }
                if (symbols.groups.has(path)) {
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
                if (symbols.groups.has(e.name)) {
                    errors.push({
                        message:
                            `\`${path}\` names no leaf of the group \`${e.name}\`. ` +
                            'A path reads one leaf of a declared group, depth first: `dynamic { camera { x, y } }` declares `camera.x`.',
                        at: path,
                    });
                    targets.set(e, ZERO);
                    return;
                }
                if (symbols.inputs.has(e.name)) {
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
                record(table, nameAt, 'constant', e.name, null);
                targets.set(e, { kind: 'constant', value: constant });
                return;
            }
            const slot = s.slots.get(e.name);
            if (slot !== undefined) {
                record(table, nameAt, 'local', e.name, s.binds.get(e.name));
                targets.set(e, { kind: 'local', slot });
                return;
            }
            if (s.siblings.has(e.name) && s.owner !== undefined) {
                const leaf = `${s.owner}.${e.name}`;
                record(table, nameAt, 'leaf', leaf, table.spans.properties.get(leaf));
                targets.set(e, { kind: 'leaf', name: leaf });
                callees.add(leaf);
                return;
            }
            const input = symbols.inputs.get(e.name);
            if (input !== undefined) {
                // The wire inputs are the dynamic inputs first, then the using inputs; each
                // read links the declaration it names.
                record(
                    table,
                    nameAt,
                    'input',
                    e.name,
                    input < symbols.stateWidth
                        ? table.spans.state.get(e.name)
                        : table.spans.static.get(e.name),
                );
                targets.set(e, { kind: 'input', slot: input });
                return;
            }
            if (symbols.groups.has(e.name)) {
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
            if (symbols.fields.has(e.name)) {
                record(table, nameAt, 'leaf', e.name, table.spans.outputs.get(e.name));
                targets.set(e, { kind: 'leaf', name: e.name });
                callees.add(e.name);
                return;
            }
            const fn = symbols.funcs.get(e.name);
            if (fn) {
                if (fn.params.length > 0) {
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
                    record(table, nameAt, 'func', e.name, table.spans.funcs.get(e.name));
                    targets.set(e, { kind: 'func', name: e.name, arity: 0 });
                    callees.add(e.name);
                }
                return;
            }
            if (symbols.objects.has(e.name)) {
                errors.push({
                    message:
                        `\`${e.name}\` is an object, so it cannot be used as a value. ` +
                        `Read one property: write \`${e.name}.property\`.`,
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
                record(table, propertySpan(e, 'curve'), 'curve', curve, null);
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
            const slot = symbols.inputs.get(path);
            if (slot === undefined || slot >= symbols.stateWidth) {
                const what = symbols.objects.has(operand.name)
                    ? `\`${path}\` names an object's property`
                    : slot !== undefined
                        ? `\`${path}\` is a using input`
                        : symbols.groups.has(path)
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
            targets.set(e, { kind: 'delta', slot, snap: block.slots.get(path)! });
            // The field's path resolves too: each segment links the ID it names.
            const parts = path.split('.');
            const spans = segmentSpans(operand);
            for (let i = 0; i < parts.length; i++) {
                const segment = parts.slice(0, i + 1).join('.');
                record(table, spans[i], 'input', segment, table.spans.state.get(segment));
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
                record(table, propertySpan(e, 'callee'), 'builtin', e.callee, null);
                e.args.forEach((a) => resolveExpr(a, s));
                return;
            }

            const callee = symbols.funcs.get(e.callee);
            if (callee) {
                if (e.args.length !== callee.params.length) {
                    errors.push({
                        message: `\`${e.callee}\` takes ${callee.params.length} argument(s), got ${e.args.length}`,
                        at: e.callee,
                    });
                }
                e.args.forEach((a) => resolveExpr(a, s));
                targets.set(e, { kind: 'func', name: e.callee, arity: callee.params.length });
                record(table, propertySpan(e, 'callee'), 'func', e.callee, table.spans.funcs.get(e.callee));
                callees.add(e.callee);
                return;
            }

            // A call always names a function. These names are something else, or nothing.
            if (s.slots.has(e.callee) || symbols.inputs.has(e.callee)) {
                errors.push({
                    message:
                        `\`${e.callee}\` is a number, not a function. ` +
                        'moveby-lang is first-order, so only a declared function can be called.',
                    at: e.callee,
                });
            } else if (symbols.fields.has(e.callee)) {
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
            } else if (symbols.objects.has(e.callee)) {
                errors.push({
                    message:
                        `\`${e.callee}\` is an object, not a function. ` +
                        `A call names a function; read a property: write \`${e.callee}.property\`.`,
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

    return { name: unit.name, body, targets, callees, frame: scope.frame.n };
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
