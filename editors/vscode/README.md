# moveby-lang for VS Code

Syntax highlighting for [moveby-lang](https://github.com/intaniger/moveby-lang) programs
(`.moveby` files). The extension is purely declarative — a manifest and one TextMate grammar.
No code runs, so there is nothing to build.

It knows the whole surface: `state`/`static input`/`out field`/`object`/`WHEN` declarations,
`let` functions with parameters, `interpolate … : a..b -> c..d [curve]` with the five curve
names, the twelve builtins, the constants `pi` and `tau`, `delta`, comments (`//` and `/* */`),
both string quotes, and numbers.

You also get, with no build step:

- an **outline** — `state`, `static input`, `out field`, `object` (with properties nested),
  `let` functions with their parameters, and `WHEN` conditions;
- **hover** — keyword meanings, builtin arities, the `pi`/`tau` values, and the curve presets;
- **completion** — keywords, builtins, constants, curves, plus the current program's own
  names, with property completion after `object.`.

Go-to-definition and find-references arrive with the compiler-backed links (phases 2–3 of the
`vscode-lsp` plan, `.claude/tasks/vscode-lsp.md`).

## Install

### Option A — symlink (recommended while working in the repo)

The extension stays connected to your checkout; edits to the grammar take effect after a
window reload.

```sh
mkdir -p ~/.vscode/extensions
ln -s "$PWD/editors/vscode" ~/.vscode/extensions/intaniger.moveby-lang-0.1.0
```

(If you cloned the repo elsewhere, `cd` into it first, or use the absolute path.)

### Option B — copy

```sh
cp -R editors/vscode ~/.vscode/extensions/intaniger.moveby-lang-0.1.0
```

### Option C — package a .vsix (shareable)

```sh
cd editors/vscode
npx @vscode/vsce package          # writes moveby-lang-0.1.0.vsix (one-time download)
code --install-extension moveby-lang-0.1.0.vsix
```

### Finish

Reload the window: `Cmd+Shift+P` → **Developer: Reload Window**. Open any `.moveby` file —
VS Code picks the `moveby` language automatically. Check the bottom-right status bar; it should
read *moveby*.

For **Cursor** or **VSCodium**, use `~/.cursor/extensions` or `~/.VSCodium/extensions` instead
of `~/.vscode/extensions`; everything else is the same.

## Update

Edit `syntaxes/moveby.tmLanguage.json` in the repo, then reload the window. With Option A the
extension picks the change up in place; with Option B, re-copy the folder.

## Uninstall

```sh
code --uninstall-extension intaniger.moveby-lang
```

or delete `~/.vscode/extensions/intaniger.moveby-lang-0.1.0`, then reload the window.
