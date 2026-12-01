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
    dynamic: 'declare the record the host supplies every frame',
    using: 'declare values the host supplies once, at init',
    import: 'take named functions from another file',
    from: 'the path half of an `import`',
    as: 'rename one imported name in the importing file',
    move: 'instantiate another file: its outputs join this program\'s outputs',
    with: 'give each `using` input of a moved file: set it, or pass your own by name',
    let: 'name a function (`let f a b = …`) or a local binding (`let x = … in …`)',
    in: 'the body of a `let` binding',
    interpolate: 'map one range of a value onto another, and hold at each end',
    if: 'branch — `else` is mandatory',
    then: 'the true arm of an `if`',
    else: 'the false arm of an `if`',
    delta: 'the change of a dynamic input across a WHEN block\'s rising edge',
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
        dynamicFields: [],
        usingInputs: [],
        outFields: [],
        functions: [],
        objects: [],
        whenBlocks: [],
    };

    /** Skip whitespace from (line, col) forward, over as many lines as it takes. */
    const skipSpace = (j, col) => {
        for (;;) {
            const line = lines[j] ?? '';
            while (col < line.length && /\s/.test(line[col])) col++;
            if (col < line.length || j + 1 >= lines.length) return { j, col };
            j++;
            col = 0;
        }
    };

    /**
     * The members between `{` and its matching `}`, on one line or over many. A member is
     * a bare name, or a group: `name { … }`, whose members are scanned the same way. The
     * scan stops at the `}` it cannot consume, so the caller steps past it.
     */
    const membersInside = (startLine, openEnd) => {
        const members = [];
        let { j, col } = skipSpace(startLine, openEnd);
        for (;;) {
            const line = lines[j] ?? '';
            if (line[col] === undefined || line[col] === '}') return { members, endLine: j, col };
            const m = /^([_a-zA-Z]\w*)/.exec(line.slice(col));
            if (!m) return { members, endLine: j, col };
            const name = { name: m[1], line: j, col, end: col + m[1].length };
            col += m[1].length;
            ({ j, col } = skipSpace(j, col));
            if ((lines[j] ?? '')[col] === '{') {
                const nested = membersInside(j, col + 1);
                members.push({ ...name, children: nested.members });
                j = nested.endLine;
                col = nested.col + 1; // past the group's own close brace
            } else {
                members.push(name);
            }
            ({ j, col } = skipSpace(j, col));
            if ((lines[j] ?? '')[col] === ',') {
                ({ j, col } = skipSpace(j, col + 1));
                continue;
            }
            return { members, endLine: j, col };
        }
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

    /** One outline entry per member: a leaf keeps `leafKind`; a group nests its members. */
    const symbolEntry = (member, leafKind) => ({
        kind: member.children ? 'input-group' : leafKind,
        name: member.name,
        line: member.line,
        endLine: member.line,
        col: member.col,
        end: member.end,
        ...(member.children ? { children: member.children.map((c) => symbolEntry(c, leafKind)) } : {}),
    });

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        let m;

        if ((m = /^dynamic\s*\{/.exec(line))) {
            const { members, endLine } = membersInside(i, m[0].length);
            scan.dynamicFields.push(...members);
            scan.symbols.push({ kind: 'dynamic', name: 'dynamic', line: i, endLine, col: 0, end: 7, children: members.map((n) => symbolEntry(n, 'dynamic-input')) });
            continue;
        }

        if ((m = /^using\s*\{/.exec(line))) {
            const { members, endLine } = membersInside(i, m[0].length);
            scan.usingInputs.push(...members);
            scan.symbols.push({ kind: 'using', name: 'using', line: i, endLine, col: 0, end: 5, children: members.map((n) => symbolEntry(n, 'using-input')) });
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

/** One completion per input leaf: a bare leaf by its name, a group member by its path. */
function inputCompletions(members, prefix, detail) {
    const items = [];
    for (const m of members) {
        const path = prefix === '' ? m.name : `${prefix}.${m.name}`;
        if (m.children) items.push(...inputCompletions(m.children, path, detail));
        else items.push({ label: path, kind: 'field', detail });
    }
    return items;
}

/** The program's own names as completion entries: fields, objects, functions. */
function docCompletions(scan) {
    const items = [];
    items.push(...inputCompletions(scan.dynamicFields, '', 'dynamic input'));
    items.push(...inputCompletions(scan.usingInputs, '', 'using input'));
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

// ── navigation over the compiler's links ────────────────────────────────────────
//
// `compileSource` returns one `Link` per resolved name: the read's own span (`ref`), what
// it resolved to (`kind`, `path`), and the declaration's span (`target`, null when the
// name has none in this file). Both spans are 0-based line/character pairs, half-open —
// the same shape and bounds as a VS Code Range.

/** Does the span hold the 0-based position? The bounds are half-open, and a position at
    the end still counts when it touches the span from the left — where a caret rests just
    after a typed name, and where VS Code's own word selection lands. */
function spanHolds(span, line, character) {
    if (line < span.start.line || line > span.end.line) return false;
    if (line === span.start.line && character < span.start.character) return false;
    if (line === span.end.line) {
        if (character > span.end.character) return false;
        if (character === span.end.character) {
            return span.start.character < span.end.character || span.start.line < span.end.line;
        }
    }
    return true;
}

/** Do two spans name the same characters? */
function sameSpan(a, b) {
    return (
        a !== null &&
        b !== null &&
        a.start.line === b.start.line &&
        a.start.character === b.start.character &&
        a.end.line === b.end.line &&
        a.end.character === b.end.character
    );
}

/**
 * The link whose read holds the position, or null: what go-to-definition needs. The
 * definition itself is the link's `target`, which may be null for a builtin or a constant.
 */
function definitionAt(links, line, character) {
    return links.find((link) => spanHolds(link.ref, line, character)) ?? null;
}

/** The scanned declaration under the position, as a span, or null. A position at the
    name's end still touches it — where a caret rests just after a typed name. */
function declaredAt(scan, line, character) {
    const hit = (n) => n.line === line && character >= n.col && character <= n.end;
    const spanOf = (n) => ({
        start: { line: n.line, character: n.col },
        end: { line: n.line, character: n.end },
    });
    const hitIn = (members) => {
        for (const n of members) {
            if (hit(n)) return spanOf(n);
            if (n.children) {
                const found = hitIn(n.children);
                if (found) return found;
            }
        }
        return null;
    };
    for (const members of [scan.dynamicFields, scan.usingInputs]) {
        const found = hitIn(members);
        if (found) return found;
    }
    for (const f of scan.outFields) if (hit(f)) return spanOf(f);
    for (const fn of scan.functions) if (hit(fn)) return spanOf(fn);
    for (const o of scan.objects) {
        if (hit(o)) return spanOf(o);
        for (const p of o.properties) if (hit(p)) return spanOf(p);
    }
    return null;
}

// ── navigation across files ─────────────────────────────────────────────────────
//
// A program names other files by `import` and `move`. A link whose declaration sits in
// another file carries that file's uri as `targetFile`.

/** One spelling of a uri, for comparison: an editor and the compiler encode differently. */
function fileKey(uri) {
    try {
        return decodeURIComponent(uri);
    } catch {
        return uri;
    }
}

/**
 * The resolver `compileSource` takes: the text of an open document first, then the disk.
 * `open` maps a uri to its text; `readDisk` reads a uri, and throws when it has no file.
 */
function resolverOver(open, readDisk) {
    const documents = new Map([...open].map(([uri, text]) => [fileKey(uri), text]));
    return async (path, importer) => {
        const uri = new URL(path, importer).toString();
        const key = fileKey(uri);
        return documents.has(key) ? documents.get(key) : readDisk(uri);
    };
}

/** Where the name under the position is declared: a uri and a span, or null. */
function definitionTarget(links, line, character, uri) {
    const link = definitionAt(links, line, character);
    return link && link.target ? { uri: link.targetFile ?? uri, span: link.target } : null;
}

/**
 * The declaration the position names, from the declaration itself or from a read of it:
 * a uri and a span, or null.
 */
function namedAt(scan, links, line, character, uri) {
    const declared = declaredAt(scan, line, character);
    if (declared) return { uri, span: declared };
    const read = definitionTarget(links, line, character, uri);
    if (read) return read;
    // A name only the compiler tracks, such as a `let … in` binding.
    const local = links.find(
        (l) => !l.targetFile && l.target && spanHolds(l.target, line, character),
    );
    return local ? { uri, span: local.target } : null;
}

/**
 * Every position that names one declaration, over many files: the declaration first, then
 * each read that links to it. `files` holds each file's uri and its links.
 */
function referencesAcross(named, files) {
    const key = fileKey(named.uri);
    const reads = files.flatMap((file) =>
        file.links
            .filter(
                (l) =>
                    sameSpan(l.target, named.span) && fileKey(l.targetFile ?? file.uri) === key,
            )
            .map((l) => ({ uri: file.uri, span: l.ref })),
    );
    return [named, ...reads.filter((r) => !(fileKey(r.uri) === key && sameSpan(r.span, named.span)))];
}

/**
 * Every position that names the thing under the position: the declaration itself, then
 * each read the compiler linked to it. A read works as well as a declaration, and so does
 * a `let` binding, whose name only the compiler tracks — both land on the same target. A
 * name with no links and no declaration gives no positions.
 */
function referencesAt(scan, links, line, character) {
    // A target in another file has this file's coordinates to no purpose: leave it out.
    const here = links.filter((l) => !l.targetFile);
    const onRead = definitionAt(here, line, character);
    const onTarget = here.find((l) => l.target && spanHolds(l.target, line, character)) ?? null;
    const target =
        declaredAt(scan, line, character) ??
        (onRead ? onRead.target : null) ??
        (onTarget ? onTarget.target : null);
    if (target === null) return [];
    const refs = here.filter((l) => sameSpan(l.target, target)).map((l) => l.ref);
    if (!refs.some((r) => sameSpan(r, target))) refs.unshift(target);
    return refs;
}

module.exports = { BUILTINS, CONSTANTS, CURVES, KEYWORDS, scanDeclarations, hoverFor, reservedCompletions, docCompletions, propertiesOf, spanHolds, definitionAt, referencesAt, resolverOver, definitionTarget, namedAt, referencesAcross };
