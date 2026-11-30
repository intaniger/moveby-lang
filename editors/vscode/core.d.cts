// Hand-written declarations for core.cjs, so test/editor.test.ts (TypeScript,
// strict, NodeNext) can import the CommonJS scanner. Keep in sync with core.cjs.
export interface NameSpan {
    name: string;
    line: number;
    col: number;
    end: number;
}

export interface FunctionDecl extends NameSpan {
    detail: string;
}

export interface ObjectDecl extends NameSpan {
    properties: NameSpan[];
}

export type SymbolKindName = 'state' | 'static' | 'out-field' | 'function' | 'object' | 'object-property' | 'when';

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
    stateFields: NameSpan[];
    staticInputs: NameSpan[];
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
export const BUILTINS: { readonly [name: string]: number };
export const CONSTANTS: { readonly [name: string]: number };
export const CURVES: { readonly [name: string]: string };
export const KEYWORDS: { readonly [name: string]: string };
