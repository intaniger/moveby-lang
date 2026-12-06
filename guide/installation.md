# Installation

## What you need

- **Node.js 22 or newer.** Node 18 and 20 fail with `TypeError: Object.groupBy is not a function`.
  The checkout has an `.nvmrc` that selects 22 for version managers that read it. **It does not
  reach your own project.** In the folder you run your code from, check `node -v`. With nvm, run
  `nvm use 22` in that shell.
- **git** and **npm**.

You do not need Rust to use the language.

## Install from source

moveby-lang is not published to a package registry. Build it from a checkout:

```bash
git clone https://github.com/intaniger/moveby-lang.git
cd moveby-lang
npm install
npm run build
```

The build writes the JavaScript and the type declarations to `out/src/`. It cleans `out/` first, so
no file from an older build survives.

## Install it into your project

moveby-lang is not published to a package registry. Build a checkout as above, then install that
folder into your project:

```bash
npm install ../moveby-lang
```

## Import it

```js
import { compileSource, init } from 'moveby-lang';
```

The pages of this guide import `'moveby-lang'` by name. That works once it is installed as above.

## Check the install

Run this from your project, the folder you installed the package into. Check `node -v` there first:

```bash
node -e "import('moveby-lang').then(async (m) => {
  const r = await m.compileSource('out field y = 1 + 1');
  console.log(m.init(r.bytecode, {}).draw({}));
})"
```

It prints `{ y: 2 }`.

## Editor support

A VS Code extension gives highlighting, completion, hover and go-to-definition for `.moveby` files.
It is not on the marketplace. Follow [its install notes](../editors/vscode/README.md#install).

Next: [Quick start](quick-start.md).
