'use strict';

// The moveby extension's entry point: three providers over the pure scanner in
// core.cjs. No build step; VS Code supplies the `vscode` module at runtime.

const vscode = require('vscode');
const core = require('./core.cjs');

const SYMBOL_KINDS = {
    state: vscode.SymbolKind.Struct,
    static: vscode.SymbolKind.Struct,
    'out-field': vscode.SymbolKind.Field,
    function: vscode.SymbolKind.Function,
    object: vscode.SymbolKind.Object,
    'object-property': vscode.SymbolKind.Property,
    'state-field': vscode.SymbolKind.Field,
    'static-input': vscode.SymbolKind.Field,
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
    );
}

function deactivate() {}

module.exports = { activate, deactivate };
