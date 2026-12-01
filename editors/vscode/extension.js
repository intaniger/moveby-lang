'use strict';

// The moveby extension's entry point: five providers — three over the pure scanner in
// core.cjs, two over the compiler's links. VS Code supplies the `vscode` module at runtime,
// and esbuild bundles this file with the compiler into dist/extension.js (`npm run build`
// here); the extension host then loads the bundle, not this source.

const vscode = require('vscode');
const core = require('./core.cjs');
// The compiler is TypeScript: esbuild compiles it into the bundle. Only the bundle loads
// in the extension host (the manifest's `main`), so this specifier never runs as-is.
const { compileSource } = require('../../src/index.ts');

const SYMBOL_KINDS = {
    dynamic: vscode.SymbolKind.Struct,
    using: vscode.SymbolKind.Struct,
    'out-field': vscode.SymbolKind.Field,
    function: vscode.SymbolKind.Function,
    object: vscode.SymbolKind.Object,
    'object-property': vscode.SymbolKind.Property,
    'dynamic-input': vscode.SymbolKind.Field,
    'using-input': vscode.SymbolKind.Field,
    'input-group': vscode.SymbolKind.Struct,
    when: vscode.SymbolKind.Event,
};

const COMPLETION_KINDS = {
    keyword: vscode.CompletionItemKind.Keyword,
    function: vscode.CompletionItemKind.Function,
    constant: vscode.CompletionItemKind.Constant,
    curve: vscode.CompletionItemKind.EnumMember,
    field: vscode.CompletionItemKind.Field,
    variable: vscode.CompletionItemKind.Variable,
    property: vscode.CompletionItemKind.Property,
};

function toSymbol(doc, entry) {
    const endChar = doc.lineAt(entry.endLine).text.length;
    const range = new vscode.Range(entry.line, 0, entry.endLine, endChar);
    const selection = new vscode.Range(entry.line, entry.col, entry.line, entry.end);
    const symbol = new vscode.DocumentSymbol(
        entry.name,
        entry.detail ?? '',
        SYMBOL_KINDS[entry.kind] ?? vscode.SymbolKind.Variable,
        range,
        selection,
    );
    if (entry.children) symbol.children = entry.children.map((c) => toSymbol(doc, c));
    return symbol;
}

/**
 * The program's links, from either side of the compile result: a program with an unknown
 * name still links the names that resolved. Recompiled only when the document changed.
 */
const linkCache = new WeakMap();
async function linksFor(doc) {
    const hit = linkCache.get(doc);
    if (hit && hit.version === doc.version) return hit.links;
    const result = await compileSource(doc.getText());
    const links = result.links;
    linkCache.set(doc, { version: doc.version, links });
    return links;
}

/** The VS Code range of one of the links' spans. */
function rangeOf(span) {
    return new vscode.Range(
        span.start.line,
        span.start.character,
        span.end.line,
        span.end.character,
    );
}

function activate(context) {
    const selector = { language: 'moveby' };

    context.subscriptions.push(
        vscode.languages.registerDocumentSymbolProvider(selector, {
            provideDocumentSymbols(doc) {
                return core.scanDeclarations(doc.getText()).symbols.map((s) => toSymbol(doc, s));
            },
        }),

        vscode.languages.registerHoverProvider(selector, {
            provideHover(doc, position) {
                const range = doc.getWordRangeAtPosition(position, /[_a-zA-Z]\w*/);
                if (!range) return null;
                const markdown = core.hoverFor(doc.getText(range));
                return markdown ? new vscode.Hover(new vscode.MarkdownString(markdown)) : null;
            },
        }),

        vscode.languages.registerCompletionItemProvider(selector, {
            provideCompletionItems(doc, position) {
                const scan = core.scanDeclarations(doc.getText());
                const before = doc.lineAt(position).text.slice(0, position.character);
                const dotted = /([_a-zA-Z]\w*)\.$/.exec(before);
                const entries = dotted
                    ? core.propertiesOf(scan, dotted[1]).map((p) => ({ label: p.name, kind: 'property', detail: 'object property' }))
                    : [...core.reservedCompletions(), ...core.docCompletions(scan)];
                return entries.map((entry) => {
                    const item = new vscode.CompletionItem(
                        entry.label,
                        COMPLETION_KINDS[entry.kind] ?? vscode.CompletionItemKind.Text,
                    );
                    item.detail = entry.detail;
                    return item;
                });
            },
        }, '.'),

        vscode.languages.registerDefinitionProvider(selector, {
            async provideDefinition(doc, position) {
                const links = await linksFor(doc);
                const link = core.definitionAt(links, position.line, position.character);
                if (!link || !link.target) return null;
                return new vscode.Location(doc.uri, rangeOf(link.target));
            },
        }),

        vscode.languages.registerReferenceProvider(selector, {
            async provideReferences(doc, position) {
                const [scan, links] = await Promise.all([
                    Promise.resolve(core.scanDeclarations(doc.getText())),
                    linksFor(doc),
                ]);
                return core
                    .referencesAt(scan, links, position.line, position.character)
                    .map((span) => new vscode.Location(doc.uri, rangeOf(span)));
            },
        }),
    );
}

function deactivate() {}

module.exports = { activate, deactivate };
