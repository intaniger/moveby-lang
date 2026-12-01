# Compiling a program

```ts
compileSource(text, uri?, { resolve }?): Promise<CompileResult>
```

- `text` is the program.
- `uri` names it in messages. The default is `file:///input.moveby`.
- `resolve` reads the other files a program names. See [Programs of many files](many-files.md).

The compiler runs on Node only.

## The result

The compiler does not throw for a mistake in a program. Check `ok`.

| `ok` | Fields |
|---|---|
| `true` | `bytecode`, `manifest`, `warnings`, `links` |
| `false` | `errors`, `warnings`, `links` |

You run `bytecode`. You read `manifest`. `links` is for editor tooling.

<!-- file: compiling.mjs -->
```js
import { compileSource } from 'moveby-lang';

// A mistake in a program is a result, not an exception.
const broken = await compileSource(`dynamic { time }
out field y = tmie * 2`);
console.log('ok', broken.ok);
for (const error of broken.errors) console.log(error.at, '-', error.message);

// A warning does not stop the compile.
const warned = await compileSource(`dynamic { position }
out field walked = 0
WHEN position > 50 { walked = delta position }`);
console.log('ok', warned.ok);
for (const warning of warned.warnings) console.log(warning.at, '-', warning.message);

// The manifest says what the program declares.
const good = await compileSource(`dynamic { time }
using { atlas { tree } }
object tree_1 = image(atlas.tree) { x = time }`);
console.log(JSON.stringify(good.manifest, null, 2));
```

<!-- output: compiling.mjs -->
```text
ok false
tmie - unknown name `tmie`
ok true
input.moveby:3 - the condition of the block at input.moveby:3 reads `position`, and the value measures it with `delta position`. The block turns on when `position` passes the condition, and the rising edge restarts `delta position` at 0 from that frame, so the value always starts from the frame the condition chose. The program still compiles.
{
  "kinds": [
    "image"
  ],
  "dynamic": [
    "time"
  ],
  "using": [
    "atlas.tree"
  ],
  "outputs": [
    {
      "name": "tree_1",
      "type": "object",
      "kind": {
        "name": "image",
        "id": 0,
        "args": [
          {
            "using": "atlas.tree"
          }
        ]
      },
      "properties": [
        "x"
      ],
      "at": "input.moveby:3"
    }
  ],
  "blocks": []
}
```

## Errors and warnings

Each one is `{ message, at? }`. The `message` says what is wrong and what the rule is.

`at` says what the message is about, when the compiler can say. It can be a name (`tmie` above), a
`file:line`, an empty string (for example on a syntax error), or absent. **It is not reliably a
location.** Show the message to the author, and do not parse `at`.

## The manifest

The manifest lists what the program declares. Use it to check a program against your own rules
before you run it, for example "every `image` object has `x` and `z`".

| Field | Holds |
|---|---|
| `kinds` | every call name the program uses, sorted |
| `dynamic`, `using` | the input paths, in order |
| `outputs` | one entry per output: `name`, `type`, `at` (`file:line`), and for an object its `kind` and `properties` |
| `blocks` | one entry per `delta` block: `index` and `at` |

## Deeply nested programs

An expression nested about fifty parentheses deep is compiled on a second thread with a larger
stack.

> **Known issue B1 (second symptom).** The built package cannot find the file for that thread. Such a
> program gets the error "the expression nests deeper than the compiler can read (Cannot find
> module …)". Split the expression into `let` functions.
