# Glossary

| Word | Meaning |
|---|---|
| **program** | the text you compile: one file, or several |
| **dynamic input** | a number you give every frame |
| **using input** | a number you give once, at `init` |
| **input path** | the dotted name of an input in a group: `camera.x` |
| **output** | an `out field` or an `object` |
| **leaf** | one number of the result: a field, or one property of an object |
| **leaf path** | the name of a leaf: `camera_y`, `tree_1.scale` |
| **frame** | the record that one `draw` returns |
| **kind** | the call written after `object name =`: a name and arguments |
| **bytecode** | the compiled program, as a JavaScript object |
| **manifest** | the list of what a program declares |
| **instance** | a program bound to its `using` inputs; it draws frames |
| **module** | the `.wasm` file that `toWasm` makes |
| **host** | your code, which runs a program and uses its numbers |
| **host table** | the description inside a module: inputs, leaves, objects |
| **snapshot** | the stored input value of a `delta` block that is on |
