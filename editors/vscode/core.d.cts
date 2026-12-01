// Hand-written declarations for core.cjs, so test/editor.test.ts (TypeScript,
// strict, NodeNext) can import the CommonJS scanner. Keep in sync with core.cjs.
export interface NameSpan {
    name: string;
    line: number;
    col: number;
    end: number;
    /** The members a group holds, when this member is one. */
    children?: NameSpan[];
}

export interface FunctionDecl extends NameSpan {
    detail: string;
}

export interface ObjectDecl extends NameSpan {
    properties: NameSpan[];
}

export type SymbolKindName = 'dynamic' | 'using' | 'out-field' | 'function' | 'object' | 'object-property' | 'when' | 'dynamic-input' | 'using-input' | 'input-group';

export interface SymbolEntry {
    kind: SymbolKindName;
    name: string;
    detail?: string;
    line: number;
    endLine: number;
    col: number;
    end: number;
    children?: SymbolEntry[];
}

export interface ScanResult {
    symbols: SymbolEntry[];
    dynamicFields: NameSpan[];
    usingInputs: NameSpan[];
    outFields: NameSpan[];
    functions: FunctionDecl[];
    objects: ObjectDecl[];
    whenBlocks: NameSpan[];
}

export interface CompletionEntry {
    label: string;
    kind: 'keyword' | 'function' | 'constant' | 'curve' | 'field' | 'variable' | 'property';
    detail: string;
}

export function scanDeclarations(text: string): ScanResult;
export function hoverFor(word: string): string | null;
export function reservedCompletions(): CompletionEntry[];
export function docCompletions(scan: ScanResult): CompletionEntry[];
export function propertiesOf(scan: ScanResult, object: string): NameSpan[];

/** A 0-based source span, half-open: the shape the compiler's links carry. */
export interface Span {
    start: { line: number; character: number };
    end: { line: number; character: number };
}

/** One link of the compiler's `CompileResult.links`. */
export interface LinkEntry {
    ref: Span;
    kind: 'leaf' | 'input' | 'local' | 'func' | 'constant' | 'object' | 'builtin' | 'curve';
    path: string;
    target: Span | null;
}

/** Does the span hold the position? The bounds are half-open, end-touching. */
export function spanHolds(span: Span, line: number, character: number): boolean;

/** The link whose read holds the position, or null. */
export function definitionAt(links: LinkEntry[], line: number, character: number): LinkEntry | null;

/** Every position that names the thing under the position, declaration first. */
export function referencesAt(
    scan: ScanResult,
    links: LinkEntry[],
    line: number,
    character: number,
): Span[];

export const BUILTINS: { readonly [name: string]: number };
export const CONSTANTS: { readonly [name: string]: number };
export const CURVES: { readonly [name: string]: string };
export const KEYWORDS: { readonly [name: string]: string };
