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

The build writes the JavaScript and the type declarations to `out/src/`.

## Import it

> **Known issue B1: the package name does not resolve.** `import ... from 'moveby-lang'` fails with
> `ERR_MODULE_NOT_FOUND`, also after `npm install ../moveby-lang`. Import the built file by its path.

From a project beside the checkout:

```js
import { compileSource, init } from '../moveby-lang/out/src/index.js';
```

The pages of this guide write `'moveby-lang'`. Read it as that path.

## Check the install

Run this from the folder that holds your `moveby-lang` checkout. That folder is outside the
checkout, so check `node -v` there first:

```bash
node -e "import('./moveby-lang/out/src/index.js').then(async (m) => {
  const r = await m.compileSource('out field y = 1 + 1');
  console.log(m.init(r.bytecode, {}).draw({}));
})"
```

It prints `{ y: 2 }`.

## Editor support

A VS Code extension gives highlighting, completion, hover and go-to-definition for `.moveby` files.
It is not on the marketplace. Follow [its install notes](../editors/vscode/README.md#install).

Next: [Quick start](quick-start.md).
