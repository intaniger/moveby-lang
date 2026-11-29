// How a check compares a frame value with what a feature file wrote.

import type { Literal, Written } from './grammar.js';

/**
 * Exact. A written number first becomes the nearest `f32`, as every number in a frame is
 * one. `Object.is` makes `NaN` equal `NaN`, and keeps `-0` apart from `0`.
 */
export function isExactly(actual: unknown, expected: Literal): boolean {
    if (typeof expected === 'number') return Object.is(actual, Math.fround(expected));
    if (typeof expected === 'string') return actual === expected;
    return (
        Array.isArray(actual) &&
        actual.length === expected.length &&
        expected.every((item, i) => isExactly(actual[i], item))
    );
}

/**
 * To the written digits: within half a unit of the last digit the author wrote. `349.29`
 * allows 0.005 and `350` allows 0.5, so the feature file itself states the precision.
 *
 * This serves the transcendentals. ECMA-262 lets an engine approximate `Math.cos`, so an
 * exact check on such a result can fail on another Node version.
 */
export function isAbout(actual: unknown, expected: Written): boolean {
    if (!Number.isFinite(expected.value)) {
        throw new Error(`\`is about ${expected.text}\` has no digits to read. Use \`is\`.`);
    }
    return (
        typeof actual === 'number' &&
        Math.abs(actual - expected.value) <= halfLastDigit(expected.text)
    );
}

function halfLastDigit(text: string): number {
    const [mantissa, exponent = '0'] = text.split(/[eE]/);
    const decimals = mantissa.split('.')[1]?.length ?? 0;
    return 0.5 * 10 ** (Number(exponent) - decimals);
}

/** Two frame values with the same own keys and, by the exact rule, the same leaves. */
export function isSame(a: unknown, b: unknown): boolean {
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
        return Object.is(a, b);
    }
    const keys = Object.keys(a);
    return (
        Array.isArray(a) === Array.isArray(b) &&
        keys.length === Object.keys(b).length &&
        keys.every(
            (k) =>
                Object.hasOwn(b, k) &&
                isSame((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
        )
    );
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
