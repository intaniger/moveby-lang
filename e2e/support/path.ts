// Read one value out of a frame by `name` or `object.key`. A name can hold dots, because a
// named `move` puts its name before each key (`a.board`). So the whole path is tried as a
// key first, and then it is split at its last dot.
//
// Every lookup asks for an own key. A plain object inherits `constructor` and `toString`, so
// a bare `frame[name]` would find a value that the program never produced.

import type { DrawResult } from '../../src/index.js';

export type Lookup = { found: true; value: unknown } | { found: false };

/** The object and the key of a path, split at its last dot; `key` is absent for a bare name. */
export function splitPath(path: string): { head: string; key: string | undefined } {
    const cut = path.lastIndexOf('.');
    return cut === -1
        ? { head: path, key: undefined }
        : { head: path.slice(0, cut), key: path.slice(cut + 1) };
}

export function read(frame: DrawResult, path: string): Lookup {
    if (Object.hasOwn(frame, path)) return { found: true, value: frame[path] };
    const { head, key } = splitPath(path);
    if (key === undefined || !Object.hasOwn(frame, head)) return { found: false };
    const value: unknown = frame[head];
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) {
        return { found: false };
    }
    return { found: true, value: (value as Record<string, unknown>)[key] };
}
