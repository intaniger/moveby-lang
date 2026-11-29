// How a check compares a frame value with what a feature file wrote.

import type { Literal } from './grammar.js';

/**
 * Exact. The written decimal first becomes the nearest `f32`, as every number in a frame is
 * one. `Object.is` makes `NaN` equal `NaN`, and keeps `-0` apart from `0`.
 */
export function isExactly(actual: unknown, expected: Literal): boolean {
    return typeof actual === 'number' && Object.is(actual, Math.fround(expected));
}

/** A frame value as a person reads it. `JSON.stringify` loses `-0`, `NaN` and `Infinity`. */
export function show(value: unknown): string {
    if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
    if (typeof value === 'string') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(show).join(', ')}]`;
    if (typeof value === 'object' && value !== null) {
        const entries = Object.entries(value).map(([k, v]) => `${k}: ${show(v)}`);
        return `{ ${entries.join(', ')} }`;
    }
    return String(value);
}
