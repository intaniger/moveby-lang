# Time: `delta`, `reset()` and `snapshots()`

The language has no clock. `time` is an input like any other: you decide what it means and pass it.

`delta name` is the change of a `dynamic` input since the enclosing `WHEN` block turned on:

<!-- file: delta.moveby -->
```moveby-lang
dynamic { time }

out field walked = 0

WHEN time > 1 { walked = delta time }
```

- **Rising edge:** the first frame on which the condition holds. The instance stores the input, and
  `delta` is 0.
- **While it holds:** `delta` is the current value minus the stored one.
- **Falling edge:** the stored value is dropped. The next rising edge stores a new one.

<!-- file: delta.mjs -->
```js
import { readFileSync } from 'node:fs';
import { compileSource, init } from 'moveby-lang';

const source = readFileSync(new URL('./delta.moveby', import.meta.url), 'utf8');
const compiled = await compileSource(source);
const instance = init(compiled.bytecode, {});

const show = (time) =>
    console.log('time', time, JSON.stringify(instance.draw({ time })), JSON.stringify(instance.snapshots()));

show(0); // the condition does not hold
show(2); // rising edge: the instance stores time = 2
show(5); // 3 since the rising edge
show(0); // falling edge: the stored value is dropped
show(7); // a new rising edge, from 7
show(9);

instance.reset();
console.log('reset', JSON.stringify(instance.snapshots()));
show(10); // a rising edge again

console.log(JSON.stringify(compiled.manifest.blocks));
```

<!-- output: delta.mjs -->
```text
time 0 {"walked":0} []
time 2 {"walked":0} [{"index":0,"values":{"time":2}}]
time 5 {"walked":3} [{"index":0,"values":{"time":2}}]
time 0 {"walked":0} []
time 7 {"walked":0} [{"index":0,"values":{"time":7}}]
time 9 {"walked":2} [{"index":0,"values":{"time":7}}]
reset []
time 10 {"walked":0} [{"index":0,"values":{"time":10}}]
[{"index":0,"at":"input.moveby:5"}]
```

## What follows from this

- A frame now depends on the frames drawn before it.
- **A jump forward** past the condition turns the block on at the frame you land on, with `delta` 0.
- **A jump back** before it turns the block off.
- A reload starts every measurement again.

## `reset()`

Drops every stored value, so the next frame that holds is a rising edge. Call it when you replay or
restart, and the restart does not pass through a frame where the condition is false.

## `snapshots()`

Lists the blocks that are on, in file order: `{ index, values }`. `values` maps an input to its
stored value. `manifest.blocks` maps `index` to the block's `file:line`.

It is a copy, for display and debugging. You cannot write it back to restore an instance.

The methods are `snapshots()` and `stats()`. Only the frame keys `$kind` and `$args` start with `$`.
