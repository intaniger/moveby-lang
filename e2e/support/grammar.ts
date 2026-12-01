// The grammar of values in a feature file. It is the test's grammar, not the language's:
// a frame can hold `-1`, `NaN` or `Infinity`, and the language's `NUMBER` can spell none
// of them. One parser per type, shared by parameter types and table cells.

import { defineParameterType } from '@cucumber/cucumber';

/** A number together with the text the author wrote: `is about` reads the written digits. */
export interface Written {
    text: string;
    value: number;
}

/** A frame value: a number, a call name, or the list of a call kind's arguments. */
export type Literal = number | string | Array<number | string>;

const NUMBER = /NaN|-?Infinity|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const STRING = /"(?:[^"\\]|\\.)*"/;
const LIST = /\[.*\]/;
const NAME = /[_a-zA-Z]\w*/.source;

const WHOLE_NUMBER = new RegExp(`^(?:${NUMBER.source})$`);
const WHOLE_STRING = new RegExp(`^(?:${STRING.source})$`);
/** One list item and the comma or the end after it. */
const ITEM = new RegExp(`\\s*(${STRING.source}|[^,"\\s]+)\\s*(,|$)`, 'y');

export function parseF32(text: string): Written {
    if (!WHOLE_NUMBER.test(text)) {
        throw new Error(
            `\`${text}\` is not a number. Write a decimal, \`NaN\`, \`Infinity\` or \`-Infinity\`.`,
        );
    }
    return { text, value: Number(text) };
}

function parseScalar(text: string): number | string {
    return WHOLE_STRING.test(text) ? (JSON.parse(text) as string) : parseF32(text).value;
}

function parseList(body: string): Array<number | string> {
    const items: Array<number | string> = [];
    let at = 0;
    while (body.slice(at).trim() !== '') {
        ITEM.lastIndex = at;
        const match = ITEM.exec(body);
        if (!match || (match[2] === ',' && body.slice(ITEM.lastIndex).trim() === '')) {
            throw new Error(`\`[${body}]\` is not a list of numbers and "strings"`);
        }
        items.push(parseScalar(match[1]));
        at = ITEM.lastIndex;
    }
    return items;
}

export function parseLiteral(text: string): Literal {
    return text.startsWith('[') ? parseList(text.slice(1, -1)) : parseScalar(text);
}

defineParameterType({
    name: 'f32',
    regexp: NUMBER,
    transformer: (text: string) => parseF32(text),
});

// A key of a named `move` holds dots, so a path is any chain of names, and may end in
// `$kind` or `$args`.
defineParameterType({
    name: 'path',
    regexp: new RegExp(`${NAME}(?:\\.${NAME})*(?:\\.(?:\\$kind|\\$args))?`),
    transformer: (text: string) => text,
});

defineParameterType({
    name: 'literal',
    regexp: [STRING, LIST, NUMBER],
    transformer: (text: string) => parseLiteral(text),
});
