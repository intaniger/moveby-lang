import { readFileSync } from 'node:fs';
import { compileSource, init, toWasm, loadWasm } from 'moveby-lang';

// 1. Compile the text of a program.
const source = readFileSync(new URL('./quick-start.moveby', import.meta.url), 'utf8');
const compiled = await compileSource(source);
if (!compiled.ok) {
    throw new Error(compiled.errors.map((e) => e.message).join('\n'));
}

// 2. Make an instance. This program declares no `using` input, so the object is empty.
const instance = init(compiled.bytecode, {});

// 3. Draw frames. Each call takes the dynamic inputs and returns one record.
for (const time of [0, 1, 4]) {
    console.log(time, JSON.stringify(instance.draw({ time })));
}

// 4. The same program as a WebAssembly module.
const wasm = toWasm(compiled.bytecode);
if (!wasm.ok) throw new Error(wasm.diagnostic.message);
const player = loadWasm(wasm.bytes).init({});
console.log('wasm', JSON.stringify(player.draw({ time: 1 })));
