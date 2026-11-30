# moveby-lang for VS Code

Syntax highlighting and navigation for [moveby-lang](https://github.com/intaniger/moveby-lang)
programs (`.moveby` files). The highlighting is declarative — a manifest and one TextMate
grammar. The navigation is compiler-backed: the extension bundles the moveby-lang compiler
(`npm run build` here), reads its resolved links, and never guesses a name's meaning.

It knows the whole surface: `state`/`static input`/`out field`/`object`/`WHEN` declarations,
`let` functions with parameters, `interpolate … : a..b -> c..d [curve]` with the five curve
names, the twelve builtins, the constants `pi` and `tau`, `delta`, comments (`//` and `/* */`),
both string quotes, and numbers.

You also get:

- an **outline** — `state`, `static input`, `out field`, `object` (with properties nested),
  `let` functions with their parameters, and `WHEN` conditions;
- **hover** — keyword meanings, builtin arities, the `pi`/`tau` values, and the curve presets;
- **completion** — keywords, builtins, constants, curves, plus the current program's own
  names, with property completion after `object.`;
- **go-to-definition** — every read of a name jumps to its declaration: a state field to
  `state { … }`, a static input, an output, an object and its properties, a `let` function,
  its parameters, and a `let … in` binding. Builtins and `pi`/`tau` have no declaration
  in the file, so they go nowhere;
- **find-references** — from the declaration or from any read: the declaration itself, then
  every read the compiler linked to it. Navigation is per file: the compiler does not follow
  `import` across files yet.

## Install

The extension loads `dist/extension.js`, the esbuild bundle of the entry and the compiler.
Build it once, from the repository root:

```sh
cd editors/vscode
npm install          # one-time: the devDependencies (esbuild)
npm run build        # writes dist/extension.js and dist/parse-worker.mjs
```

### Option A — symlink (recommended while working in the repo)

The extension stays connected to your checkout; edits to the grammar take effect after a
window reload, and edits to the compiler after another `npm run build`.

```sh
mkdir -p ~/.vscode/extensions
ln -s "$PWD/editors/vscode" ~/.vscode/extensions/intaniger.moveby-lang-0.1.0
```

(If you cloned the repo elsewhere, `cd` into it first, or use the absolute path.)

### Option B — copy

```sh
cp -R editors/vscode ~/.vscode/extensions/intaniger.moveby-lang-0.1.0
```

The copy needs the built `dist/` inside it, so build first (see above).

### Option C — package a .vsix (shareable)

```sh
cd editors/vscode
npm install && npm run build    # the bundle goes into the .vsix
npx @vscode/vsce package        # writes moveby-lang-0.1.0.vsix (one-time download)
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
extension picks the change up in place; with Option B, re-copy the folder. A change to the
compiler or the providers (`src/`, `extension.js`, `core.cjs`) needs `npm run build` again.

## Uninstall

```sh
code --uninstall-extension intaniger.moveby-lang
```

or delete `~/.vscode/extensions/intaniger.moveby-lang-0.1.0`, then reload the window.
