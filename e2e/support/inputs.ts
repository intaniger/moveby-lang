// Read a `name | value` table against the names the program declares.

import type { DataTable } from '@cucumber/cucumber';
import { parseF32 } from './grammar.js';

/**
 * Every name must be declared and must appear once. `init` ignores a value that the
 * program does not declare, so without this check a misspelled name would pass in silence.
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

/** The record `draw` takes: every declared dynamic input, in wire order. */
export function toStateRecord(
    values: ReadonlyMap<string, number>,
    declared: readonly string[],
): number[] {
    return declared.map((name) => {
        const value = values.get(name);
        if (value === undefined) {
            throw new Error(`the dynamic table leaves out the declared input \`${name}\``);
        }
        return value;
    });
}
