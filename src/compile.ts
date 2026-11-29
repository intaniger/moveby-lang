// The compiler: a `moveby-lang` source file becomes bytecode the Rust runtime can verify and run.
//
// Five stages. Each one names what it rejects, because every error in this language is a
// compile-time error — the runtime's only run-time fault is an input record that is too short.
//
//   1. collect    gather the state record, the outputs, and the functions
//   2. check      names, arity, and the first-order rule
//   3. acyclic    reject recursion, so the runtime's frame bound is provable
//   4. emit       walk each function body to postfix, with jump placeholders
//   5. link       lay the functions out, then patch call targets and jump offsets
//
// Stage 4 does NOT simplify the arithmetic. The shape the author wrote is the shape that runs.
// That is deliberate: an algebraic simplifier reassociates, `f32` addition is not associative,
// and a reader comparing source to behaviour would have to account for the difference.

import type {
    Expression,
    FieldDecl,
    FunDecl,
    ObjectDecl,
    Program as AstProgram,
    StateDecl,
    StaticDecl,
} from './generated/ast.js';
import {
    isBinary,
    isCall,
    isFunDecl,
    isFieldDecl,
    isIfElse,
    isImplicitMul,
    isLetIn,
    isNameKind,
    isNegate,
    isNumberLiteral,
    isObjectDecl,
    isRef,
    isStateDecl,
    isStaticDecl,
} from './generated/ast.js';

// ── the instruction set, mirroring runtime/src/op.rs ────────────────────────────

export type Op =
    | { op: 'Push'; value: number }
    | { op: 'LoadState'; index: number }
    | { op: 'LoadLocal'; index: number }
    | { op: 'StoreLocal'; index: number }
    | { op: 'Call'; target: number; arity: number; fpDelta: number }
    | { op: 'Jump'; target: number }
    | { op: 'JumpIfFalse'; target: number }
    | { op: Nullary };

/** Every operation that carries no immediate. */
type Nullary =
    | 'Add' | 'Sub' | 'Mul' | 'Div' | 'Pow' | 'Neg'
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
}

/** One leaf of an object output: one property, computed by its own function. */
export interface ObjectPropertyLeaf {
    name: string;
    /** Index into `funcs` of this property's leaf. */
    func: number;
}

/** One object output: a named record of properties, one leaf per property. */
export interface ObjectOutput {
    name: string;
    type: 'object';
    properties: ObjectPropertyLeaf[];
}

export type OutputEntry = FieldOutput | ObjectOutput;

export interface Bytecode {
    code: Op[];
    funcs: Func[];
    stateArity: number;
    /** State-field names in wire order, so a host knows what to write and in which slot. */
    stateFields: string[];
    /**
     * Static-input names in wire order. They sit in the slots directly after the state
     * fields; the host supplies their values once, at `init`.
     */
    staticInputs: string[];
    /** The output table: one entry per output value, in output order. */
    outputs: OutputEntry[];
}

export interface Diagnostic {
    message: string;
    /** The source construct the message is about, when one is identifiable. */
    at?: string;
}

export type CompileResult =
    | { ok: true; bytecode: Bytecode }
    | { ok: false; errors: Diagnostic[] };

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

const ARITHMETIC: Record<string, Nullary> = {
    '+': 'Add',
    '-': 'Sub',
    '*': 'Mul',
    '/': 'Div',
    '^': 'Pow',
};

/** One unit to emit: an output leaf, or a named `let` function. */
interface EmitUnit {
    name: string;
    params: string[];
    body: Expression;
}

// ── the compiler ────────────────────────────────────────────────────────────────

export function compile(ast: AstProgram): CompileResult {
    const errors: Diagnostic[] = [];

    // ── 1. collect ──────────────────────────────────────────────────────────
    const stateDecls = ast.declarations.filter(isStateDecl) as StateDecl[];
    if (stateDecls.length > 1) {
        errors.push({ message: 'more than one `state` declaration' });
    }
    const stateFields = stateDecls[0]?.fields.map((f) => f.name) ?? [];
    duplicates(stateFields).forEach((n) =>
        errors.push({ message: `duplicate state field \`${n}\``, at: n }),
    );

    const staticDecls = ast.declarations.filter(isStaticDecl) as StaticDecl[];
    if (staticDecls.length > 1) {
        errors.push({ message: 'more than one `static input` declaration' });
    }
    const staticInputs = staticDecls[0]?.fields.map((f) => f.name) ?? [];
    duplicates(staticInputs).forEach((n) =>
        errors.push({ message: `duplicate static input \`${n}\``, at: n }),
    );
    // The whole input record, in wire order: state fields first, then static inputs.
    const inputWidth = stateFields.length + staticInputs.length;

    const fields = ast.declarations.filter(isFieldDecl) as FieldDecl[];
    duplicates(fields.map((f) => f.name)).forEach((n) =>
        errors.push({ message: `duplicate field output \`${n}\``, at: n }),
    );

    const objects = ast.declarations.filter(isObjectDecl) as ObjectDecl[];
    for (const o of objects) {
        duplicates(o.properties.map((p) => p.name)).forEach((n) =>
            errors.push({ message: `duplicate property \`${n}\` in \`${o.name}\``, at: o.name }),
        );
    }

    const funcs = ast.declarations.filter(isFunDecl) as FunDecl[];
    duplicates(funcs.map((f) => f.name)).forEach((n) =>
        errors.push({ message: `duplicate function \`${n}\``, at: n }),
    );

    // One top-level namespace. Inputs, outputs and functions cannot share a name.
    duplicates([
        ...stateFields,
        ...staticInputs,
        ...fields.map((f) => f.name),
        ...objects.map((o) => o.name),
        ...funcs.map((f) => f.name),
    ]).forEach((n) =>
        errors.push({
            message:
                `\`${n}\` is declared more than once. ` +
                'moveby-lang has one top-level namespace: state fields, static inputs, outputs and `let` functions share it.',
            at: n,
        }),
    );

    // The kind of an object: a bare name must be a declared static input; a call names its
    // kind and the language does not check it.
    for (const o of objects) {
        if (isNameKind(o.kind) && !staticInputs.includes(o.kind.name)) {
            errors.push({
                message:
                    `\`${o.kind.name}\` is not a declared static input. ` +
                    'A bare kind names a static input: declare it with `static input { ' +
                    o.kind.name + ' }`.',
                at: o.name,
            });
        }
    }

    if (fields.length === 0 && objects.length === 0) {
        errors.push({
            message:
                'a program declares no output. Write `out field name = expression` or `object name = kind { … }` to state a result.',
        });
    }

    const byName = new Map<string, FunDecl>();
    for (const f of funcs) if (!byName.has(f.name)) byName.set(f.name, f);

    // ── 3. acyclic (needs only names, so it runs before emission) ───────────
    // Reported here rather than left to the runtime verifier: the compiler knows the names,
    // so it can say which cycle, and a name is more use than an opcode index.
    for (const f of funcs) {
        const cycle = findCycle(f.name, byName);
        if (cycle) {
            errors.push({
                message:
                    `\`${f.name}\` is recursive (${cycle.join(' → ')}). ` +
                    'moveby-lang forbids recursion: an acyclic call graph is what makes the ' +
                    'frame bound provable at compile time.',
                at: f.name,
            });
            break; // one report is enough; the whole cycle is named
        }
    }

    if (errors.length > 0) return { ok: false, errors };

    // ── 2 + 4. check and emit, one walk per unit ────────────────────────────
    // Output leaves first, in output order: one leaf per field, one per object property, in
    // the order the source declares them. The `let` functions follow in declaration order.
    const outputDecls = ast.declarations.filter(
        (d) => isFieldDecl(d) || isObjectDecl(d),
    ) as (FieldDecl | ObjectDecl)[];
    const units: EmitUnit[] = [];
    for (const d of outputDecls) {
        if (isFieldDecl(d)) {
            units.push({ name: d.name, params: [], body: d.value });
        } else {
            for (const p of d.properties) {
                units.push({ name: `${d.name}.${p.name}`, params: [], body: p.value });
            }
        }
    }
    for (const f of funcs) {
        units.push({
            name: f.name,
            params: f.params.map((p) => p.name),
            body: f.body,
        });
    }
    const emitted = new Map<string, { code: Op[]; frame: number; arity: number }>();
    for (const unit of units) {
        emitted.set(
            unit.name,
            emitFunction(unit, stateFields, staticInputs, byName, order(units), errors),
        );
    }
    if (errors.length > 0) return { ok: false, errors };

    // ── 5. link ─────────────────────────────────────────────────────────────
    const orderNames = order(units);
    const layout: Func[] = [];
    let cursor = 0;
    for (const name of orderNames) {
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
                // `target` holds a placeholder index into `orderNames`; swap it for the entry.
                const calleeName = orderNames[instr.target];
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
    return {
        ok: true,
        bytecode: {
            code,
            funcs: layout,
            stateArity: inputWidth,
            stateFields,
            staticInputs,
            outputs: outputDecls.map((d) =>
                isFieldDecl(d)
                    ? {
                          name: d.name,
                          type: 'field' as const,
                          func: funcIndex.get(d.name)!,
                      }
                    : {
                          name: d.name,
                          type: 'object' as const,
                          properties: d.properties.map((p) => ({
                              name: p.name,
                              func: funcIndex.get(`${d.name}.${p.name}`)!,
                          })),
                      },
            ),
        },
    };
}

/** The link order of a set of emit units: the order they were collected in. */
function order(units: EmitUnit[]): string[] {
    return units.map((u) => u.name);
}

/**
 * Compile one unit body. Jump targets are function-relative; `link` rebases them.
 *
 * `linkOrder` is the layout the linker will use: a `Call` carries the callee's index in it as a
 * placeholder, which the linker swaps for the callee's entry.
 */
function emitFunction(
    unit: EmitUnit,
    stateFields: string[],
    staticInputs: string[],
    byName: Map<string, FunDecl>,
    linkOrder: string[],
    errors: Diagnostic[],
): { code: Op[]; frame: number; arity: number } {
    const code: Op[] = [];

    // Frame layout: parameters first, then one slot per `let` in source order.
    const slots = new Map<string, number>();
    unit.params.forEach((p, i) => slots.set(p, i));
    let frame = unit.params.length;

    duplicates(unit.params).forEach((n) =>
        errors.push({ message: `duplicate parameter \`${n}\` in \`${unit.name}\``, at: unit.name }),
    );

    /** Placeholder index into `linkOrder`; resolved to an entry by `link`. */
    const callPlaceholder = (name: string): number => linkOrder.indexOf(name);

    const walk = (e: Expression): void => {
        if (isNumberLiteral(e)) {
            code.push({ op: 'Push', value: e.value });
            return;
        }

        if (isRef(e)) {
            // Lexical scope: a local shadows a state field or a static input.
            const slot = slots.get(e.name);
            if (slot !== undefined) {
                code.push({ op: 'LoadLocal', index: slot });
                return;
            }
            const field = stateFields.indexOf(e.name);
            if (field >= 0) {
                code.push({ op: 'LoadState', index: field });
                return;
            }
            // A static input sits in the slot after the last state field.
            const stat = staticInputs.indexOf(e.name);
            if (stat >= 0) {
                code.push({ op: 'LoadState', index: stateFields.length + stat });
                return;
            }
            if (byName.has(e.name)) {
                // The first-order rule. A function has no value, so it cannot be mentioned
                // except in a call.
                errors.push({
                    message:
                        `\`${e.name}\` is a function, so it cannot be used as a value. ` +
                        'moveby-lang is first-order: write `' + e.name + '(…)` to call it.',
                    at: e.name,
                });
                code.push({ op: 'Push', value: 0 }); // keep the stack shape for later checks
                return;
            }
            errors.push({ message: `unknown name \`${e.name}\``, at: e.name });
            code.push({ op: 'Push', value: 0 });
            return;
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
                return;
            }
            code.push({ op });
            return;
        }

        if (isLetIn(e)) {
            // The binding is evaluated once, here, and stored. Reads become `LoadLocal`.
            walk(e.value);
            let slot = slots.get(e.name);
            if (slot === undefined) {
                slot = frame++;
            }
            slots.set(e.name, slot);
            code.push({ op: 'StoreLocal', index: slot });
            walk(e.body);
            return;
        }

        if (isIfElse(e)) {
            //   <condition>
            //   JumpIfFalse  →  else
            //   <whenTrue>
            //   Jump         →  join
            //   <whenFalse>
            //   join:
            walk(e.condition);
            const toElse = code.length;
            code.push({ op: 'JumpIfFalse', target: -1 });
            walk(e.whenTrue);
            const toJoin = code.length;
            code.push({ op: 'Jump', target: -1 });
            patch(code, toElse, code.length);
            walk(e.whenFalse);
            patch(code, toJoin, code.length);
            return;
        }

        if (isCall(e)) {
            const builtin = BUILTINS[e.callee];
            if (builtin) {
                if (e.args.length !== builtin.arity) {
                    errors.push({
                        message: `\`${e.callee}\` takes ${builtin.arity} argument(s), got ${e.args.length}`,
                        at: e.callee,
                    });
                }
                e.args.forEach(walk);
                code.push({ op: builtin.op });
                return;
            }

            const callee = byName.get(e.callee);
            if (!callee) {
                // A parameter, local, or input with this name is a value, not a function.
                if (
                    slots.has(e.callee) ||
                    stateFields.includes(e.callee) ||
                    staticInputs.includes(e.callee)
                ) {
                    errors.push({
                        message:
                            `\`${e.callee}\` is a number, not a function. ` +
                            'moveby-lang is first-order, so only a declared function can be called.',
                        at: e.callee,
                    });
                } else {
                    errors.push({ message: `unknown function \`${e.callee}\``, at: e.callee });
                }
                code.push({ op: 'Push', value: 0 });
                return;
            }
            if (e.args.length !== callee.params.length) {
                errors.push({
                    message: `\`${e.callee}\` takes ${callee.params.length} argument(s), got ${e.args.length}`,
                    at: e.callee,
                });
            }
            e.args.forEach(walk);
            code.push({
                op: 'Call',
                target: callPlaceholder(e.callee),
                arity: callee.params.length,
                fpDelta: 0, // the caller's own frame size; filled in below, once it is final
            });
            return;
        }

        errors.push({ message: 'unsupported expression' });
    };

    walk(unit.body);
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

/** Depth-first search for a cycle reachable from `start`, by function name. */
function findCycle(start: string, byName: Map<string, FunDecl>): string[] | undefined {
    const path: string[] = [];
    const onPath = new Set<string>();
    const done = new Set<string>();

    const visit = (name: string): string[] | undefined => {
        if (onPath.has(name)) return [...path.slice(path.indexOf(name)), name];
        if (done.has(name)) return undefined;
        const decl = byName.get(name);
        if (!decl) return undefined;

        onPath.add(name);
        path.push(name);
        for (const callee of calleeNames(decl.body, byName)) {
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

/** Every user function this expression calls, directly. */
function calleeNames(e: Expression, byName: Map<string, FunDecl>): string[] {
    const out: string[] = [];
    const walk = (n: Expression): void => {
        if (isCall(n)) {
            if (byName.has(n.callee)) out.push(n.callee);
            n.args.forEach(walk);
        } else if (isBinary(n) || isImplicitMul(n)) {
            walk(n.left);
            walk(n.right);
        } else if (isNegate(n)) {
            walk(n.operand);
        } else if (isLetIn(n)) {
            walk(n.value);
            walk(n.body);
        } else if (isIfElse(n)) {
            walk(n.condition);
            walk(n.whenTrue);
            walk(n.whenFalse);
        }
    };
    walk(e);
    return out;
}
