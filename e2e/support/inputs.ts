// Read a `name | value` table against the names the program declares.

import type { DataTable } from '@cucumber/cucumber';
import { parseF32 } from './grammar.js';
import type { DrawValues } from '../../src/index.js';

/**
 * Every name must be declared and must appear once. `init` and `draw` ignore a value that
 * the program does not declare, so without this check a misspelled name would pass in
 * silence.
 *
 * A `Map`, not an object: `__proto__` is a legal moveby-lang name.
 */
export function readInputs(
    table: DataTable | undefined,
    declared: readonly string[],
    what: 'dynamic input' | 'using input',
): Map<string, number> {
    const values = new Map<string, number>();
    for (const row of table?.raw() ?? []) {
        if (row.length !== 2) throw new Error(`a ${what} row is \`| name | value |\``);
        const [name, cell] = row;
        if (!declared.includes(name)) {
            const list = declared.join(', ') || 'none';
            throw new Error(`\`${name}\` is not a declared ${what}. Declared: ${list}`);
        }
        if (values.has(name)) throw new Error(`the table names \`${name}\` twice`);
        values.set(name, parseF32(cell).value);
    }
    return values;
}

/**
 * The nested object the host calls take: every declared path under its own group, so
 * `camera.x` lands under `camera` → `x`. Every key is an own property, so a leaf named
 * `__proto__` carries its value like any other (defect D5's rule, on the host's object).
 *
 * When `refuse` is a message head, a leaf with no row throws it — the dynamic step refuses
 * a short table on purpose. When it is `null`, the leaf stays missing: `init` reports the
 * stable `using_missing` code, and the scenario checks it.
 */
function nestPaths(
    values: ReadonlyMap<string, number>,
    declared: readonly string[],
    refuse: string | null,
): DrawValues {
    const out: DrawValues = {};
    const setKey = (target: DrawValues, key: string, value: number | DrawValues): void => {
        Object.defineProperty(target, key, {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
        });
    };
    for (const path of declared) {
        const value = values.get(path);
        if (value === undefined) {
            if (refuse === null) continue;
            throw new Error(`${refuse} leaves out the declared input \`${path}\``);
        }
        const segments = path.split('.');
        let level = out;
        for (const segment of segments.slice(0, -1)) {
            const nested = level[segment];
            if (typeof nested !== 'object' || nested === null || typeof nested === 'number') {
                const next: DrawValues = {};
                setKey(level, segment, next);
                level = next;
            } else {
                level = nested;
            }
        }
        setKey(level, segments.at(-1)!, value);
    }
    return out;
}

/** The object `draw` takes: every declared dynamic path, nested as the declaration is. */
export function toStateRecord(
    values: ReadonlyMap<string, number>,
    declared: readonly string[],
): DrawValues {
    return nestPaths(values, declared, 'the dynamic table');
}

/** The object `init` takes: every declared using path, nested the same way. */
export function toUsingValues(
    values: ReadonlyMap<string, number>,
    declared: readonly string[],
): DrawValues {
    return nestPaths(values, declared, null);
}
