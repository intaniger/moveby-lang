// The grammar of values in a feature file. It is the test's grammar, not the language's:
// a frame can hold `-1`, `NaN` or `Infinity`, and the language's `NUMBER` can spell none
// of them. One parser per type, shared by parameter types and table cells.

import { defineParameterType } from '@cucumber/cucumber';

/** A number together with the text the author wrote: `is about` reads the written digits. */
export interface Written {
    text: string;
    value: number;
}

export type Literal = number;

const NUMBER = /NaN|-?Infinity|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const WHOLE_NUMBER = new RegExp(`^(?:${NUMBER.source})$`);
const NAME = /[_a-zA-Z]\w*/.source;

export function parseF32(text: string): Written {
    if (!WHOLE_NUMBER.test(text)) {
        throw new Error(
            `\`${text}\` is not a number. Write a decimal, \`NaN\`, \`Infinity\` or \`-Infinity\`.`,
        );
    }
    return { text, value: Number(text) };
}

defineParameterType({
    name: 'f32',
    regexp: NUMBER,
    transformer: (text: string) => parseF32(text),
});

defineParameterType({
    name: 'path',
    regexp: new RegExp(`${NAME}(?:\\.(?:\\$kind|\\$args|${NAME}))?`),
    transformer: (text: string) => text,
});

defineParameterType({
    name: 'literal',
    regexp: NUMBER,
    transformer: (text: string): Literal => parseF32(text).value,
});
