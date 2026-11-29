// Read one value out of a frame by `name` or `object.key`.
//
// Every lookup asks for an own key. A plain object inherits `constructor` and `toString`, so
// a bare `frame[name]` would find a value that the program never produced.

import type { DrawResult } from '../../src/index.js';

export type Lookup = { found: true; value: unknown } | { found: false };

export function read(frame: DrawResult, path: string): Lookup {
    const [head, key] = path.split('.');
    if (!Object.hasOwn(frame, head)) return { found: false };
    const value: unknown = frame[head];
    if (key === undefined) return { found: true, value };
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) {
        return { found: false };
    }
    return { found: true, value: (value as Record<string, unknown>)[key] };
}
