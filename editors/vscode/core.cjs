'use strict';

// The scanner and the reserved-name tables behind the moveby extension's providers.
// Pure CommonJS: no `vscode` import, so vitest imports this file directly and
// extension.js only wraps it. The tables sync with src/compile.ts by hand;
// test/editor.test.ts holds the sync (it extracts the compiler's tables and compares).

/** The twelve builtins with their arity (src/compile.ts BUILTINS). */
const BUILTINS = {
    sin: 1,
    cos: 1,
    sqrt: 1,
    abs: 1,
    sign: 1,
    exp: 1,
    max: 2,
    min: 2,
    step: 2,
    mix: 3,
    clamp: 3,
    select: 4,
};

/** pi and tau, the f32 values nearest π and 2π (src/compile.ts CONSTANTS). */
const CONSTANTS = {
    pi: Math.fround(Math.PI),
    tau: Math.fround(2 * Math.PI),
};

/** The interpolate curves (src/compile.ts LINEAR + SPRINGS). */
const CURVES = {
    linear: 'straight between the two ends, holds at each end',
    gentle: 'spring preset — stiffness 120, damping 14',
    wobbly: 'spring preset — stiffness 180, damping 12',
    stiff: 'spring preset — stiffness 210, damping 20',
    noWobble: 'spring preset — stiffness 170, damping 26',
};

/** One hover line per keyword of the Langium grammar. */
const KEYWORDS = {
    WHEN: 'override the named outputs while the condition holds',
    out: 'declare a result — `out field name = expression`',
    field: 'marks an `out` declaration as a scalar field',
    object: 'declare a record of numeric properties',
    state: 'declare the record the host supplies every frame',
    static: 'declare values the host supplies once, at init (`static input`)',
    input: 'the second half of a `static input` declaration',
    import: 'take named functions from another file',
    from: 'the path half of an `import`',
    let: 'name a function (`let f a b = …`) or a local binding (`let x = … in …`)',
    in: 'the body of a `let` binding',
    interpolate: 'map one range of a value onto another, and hold at each end',
    if: 'branch — `else` is mandatory',
    then: 'the true arm of an `if`',
    else: 'the false arm of an `if`',
    delta: 'the change of a state field across a WHEN block\'s rising edge',
};

/**
 * Scan one program's declarations. Line numbers are 0-based; `col` points at the
 * name's first character and `end` one past its last, so an outline can select
 * exactly the name. A declaration starts at column 0 — an indented `let` is a
 * `let-in` binding, not a declaration, and every program under examples/ follows
 * the column-0 rule. Comments are never stripped: the patterns anchor at the line
 * start, so a commented-out declaration never matches.
 */
function scanDeclarations(text) {
    const lines = text.split('\n');
    const scan = {
        symbols: [],
        stateFields: [],
        staticInputs: [],
        outFields: [],
        functions: [],
        objects: [],
        whenBlocks: [],
    };

    /** The names between `{` and its closing `}`, on one line or over many. */
    const namesInside = (startLine, openEnd) => {
        const names = [];
        const line = lines[startLine];
        const close = line.indexOf('}', openEnd);
        if (close !== -1) {
            const inner = line.slice(openEnd, close);
            let offset = 0;
            for (const part of inner.split(',')) {
                const m = /^\s*([_a-zA-Z]\w*)/.exec(part);
                if (m) {
                    const col = openEnd + offset + m[0].indexOf(m[1]);
                    names.push({ name: m[1], line: startLine, col, end: col + m[1].length });
                }
                offset += part.length + 1;
            }
            return { names, endLine: startLine };
        }
        let j = startLine + 1;
        while (j < lines.length) {
            const l = lines[j];
            const closeIdx = l.indexOf('}');
            const body = closeIdx === -1 ? l : l.slice(0, closeIdx);
            let offset = 0;
            for (const part of body.split(',')) {
                const m = /^\s*([_a-zA-Z]\w*)/.exec(part);
                if (m) {
                    const col = offset + m[0].indexOf(m[1]);
                    names.push({ name: m[1], line: j, col, end: col + m[1].length });
                }
                offset += part.length + 1;
            }
            if (closeIdx !== -1) return { names, endLine: j };
            j++;
        }
        return { names, endLine: j };
    };

    /** The `name = …` pairs of an object body, on one line or over many. */
    const propertiesInside = (startLine, openEnd) => {
        const props = [];
        const line = lines[startLine];
        const close = line.indexOf('}', openEnd);
        if (close !== -1) {
            const inner = line.slice(openEnd, close);
            let offset = 0;
            for (const part of inner.split(',')) {
                const m = /^\s*([_a-zA-Z]\w*)\s*=/.exec(part);
                if (m) {
                    const col = openEnd + offset + m[0].indexOf(m[1]);
                    props.push({ name: m[1], line: startLine, col, end: col + m[1].length });
                }
                offset += part.length + 1;
            }
            return { props, endLine: startLine };
        }
        let j = startLine + 1;
        while (j < lines.length) {
            const l = lines[j];
            const closeIdx = l.indexOf('}');
            const body = closeIdx === -1 ? l : l.slice(0, closeIdx);
            let offset = 0;
            for (const part of body.split(',')) {
                const m = /^\s*([_a-zA-Z]\w*)\s*=/.exec(part);
                if (m) {
                    const col = offset + m[0].indexOf(m[1]);
                    props.push({ name: m[1], line: j, col, end: col + m[1].length });
                }
                offset += part.length + 1;
            }
            if (closeIdx !== -1) return { props, endLine: j };
            j++;
        }
        return { props, endLine: j };
    };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        let m;

        if ((m = /^state\s*\{/.exec(line))) {
            const { names, endLine } = namesInside(i, m[0].length);
            scan.stateFields.push(...names);
            scan.symbols.push({ kind: 'state', name: 'state', line: i, endLine, col: 0, end: 5, children: names.map((n) => ({ kind: 'state-field', name: n.name, line: n.line, endLine: n.line, col: n.col, end: n.end })) });
            continue;
        }

        if ((m = /^static\s+input\s*\{/.exec(line))) {
            const { names, endLine } = namesInside(i, m[0].length);
            scan.staticInputs.push(...names);
            scan.symbols.push({ kind: 'static', name: 'static input', line: i, endLine, col: 0, end: 6, children: names.map((n) => ({ kind: 'static-input', name: n.name, line: n.line, endLine: n.line, col: n.col, end: n.end })) });
            continue;
        }

        if ((m = /^out\s+field\s+([_a-zA-Z]\w*)/.exec(line))) {
            const col = m[0].indexOf(m[1]);
            scan.outFields.push({ name: m[1], line: i, col, end: col + m[1].length });
            scan.symbols.push({ kind: 'out-field', name: m[1], line: i, endLine: i, col, end: col + m[1].length });
            continue;
        }

        if ((m = /^let\s+([_a-zA-Z]\w*)\s*([^=]*?)\s*=/.exec(line))) {
            const col = m[0].indexOf(m[1]);
            const detail = m[2].trim();
            scan.functions.push({ name: m[1], detail, line: i, col, end: col + m[1].length });
            scan.symbols.push({ kind: 'function', name: m[1], detail, line: i, endLine: i, col, end: col + m[1].length });
            continue;
        }

        if ((m = /^object\s+([_a-zA-Z]\w*)\s*=/.exec(line))) {
            const col = m[0].indexOf(m[1]);
            const open = line.indexOf('{', m[0].length);
            let properties = [];
            let endLine = i;
            if (open !== -1) {
                ({ props: properties, endLine } = propertiesInside(i, open + 1));
            }
            scan.objects.push({ name: m[1], line: i, col, end: col + m[1].length, properties, endLine });
            scan.symbols.push({ kind: 'object', name: m[1], line: i, endLine, col, end: col + m[1].length, children: properties.map((p) => ({ kind: 'object-property', name: p.name, line: p.line, endLine: p.line, col: p.col, end: p.end })) });
            continue;
        }

        if ((m = /^WHEN\s+(.+?)\s*\{/.exec(line))) {
            const col = m[0].indexOf(m[1]);
            scan.whenBlocks.push({ name: m[1], line: i, col, end: col + m[1].length });
            scan.symbols.push({ kind: 'when', name: m[1], line: i, endLine: i, col, end: col + m[1].length });
            continue;
        }
    }
    return scan;
}

/** The hover line for one word, or null when the word is not a reserved name. */
function hoverFor(word) {
    if (Object.prototype.hasOwnProperty.call(BUILTINS, word)) {
        return `**${word}** — builtin, takes ${BUILTINS[word]} argument(s)`;
    }
    if (word === 'pi') return `**pi** — constant, the f32 value nearest π: \`${CONSTANTS.pi}\``;
    if (word === 'tau') return `**tau** — constant, the f32 value nearest 2π: \`${CONSTANTS.tau}\``;
    if (Object.prototype.hasOwnProperty.call(CURVES, word)) {
        return `**${word}** — interpolate curve. ${CURVES[word]}`;
    }
    if (Object.prototype.hasOwnProperty.call(KEYWORDS, word)) {
        return `**${word}** — ${KEYWORDS[word]}`;
    }
    return null;
}

/** The reserved-name completion entries: keywords, builtins, constants, curves. */
function reservedCompletions() {
    const items = [];
    for (const k of Object.keys(KEYWORDS)) items.push({ label: k, kind: 'keyword', detail: KEYWORDS[k] });
    for (const b of Object.keys(BUILTINS)) items.push({ label: b, kind: 'function', detail: `builtin, takes ${BUILTINS[b]} argument(s)` });
    for (const c of Object.keys(CONSTANTS)) items.push({ label: c, kind: 'constant', detail: 'f32 constant' });
    for (const c of Object.keys(CURVES)) items.push({ label: c, kind: 'curve', detail: CURVES[c] });
    return items;
}

/** The program's own names as completion entries: fields, objects, functions. */
function docCompletions(scan) {
    const items = [];
    for (const f of scan.stateFields) items.push({ label: f.name, kind: 'field', detail: 'state field' });
    for (const s of scan.staticInputs) items.push({ label: s.name, kind: 'field', detail: 'static input' });
    for (const f of scan.outFields) items.push({ label: f.name, kind: 'field', detail: 'field output' });
    for (const fn of scan.functions) {
        items.push({ label: fn.name, kind: 'function', detail: fn.detail ? `let — ${fn.detail}` : 'let' });
    }
    for (const o of scan.objects) {
        items.push({ label: o.name, kind: 'variable', detail: 'object' });
        for (const p of o.properties) {
            items.push({ label: `${o.name}.${p.name}`, kind: 'property', detail: 'object property' });
        }
    }
    return items;
}

/** The properties of one object, in declaration order; empty when it is not one. */
function propertiesOf(scan, object) {
    const found = scan.objects.find((o) => o.name === object);
    return found ? found.properties : [];
}

module.exports = { BUILTINS, CONSTANTS, CURVES, KEYWORDS, scanDeclarations, hoverFor, reservedCompletions, docCompletions, propertiesOf };
