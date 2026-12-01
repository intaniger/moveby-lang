import { compileSource, evaluate, init, toWasm, loadWasm } from 'moveby-lang';

const compiled = await compileSource(`dynamic { time }
using { speed }
out field x = speed * time`);
const { bytecode } = compiled;

// The interpreter.
console.log(JSON.stringify(init(bytecode, { speed: 3 }).draw({ time: 2 })));

// The WebAssembly module.
const wasm = toWasm(bytecode);
if (!wasm.ok) throw new Error(wasm.diagnostic.message);
console.log(wasm.bytes.constructor.name, JSON.stringify(loadWasm(wasm.bytes).init({ speed: 3 }).draw({ time: 2 })));

// One stateless call. The input is a flat array: dynamic inputs first, then `using` inputs.
console.log(JSON.stringify(evaluate(bytecode, [2, 3])));

// Host mistakes throw, with a stable `code`.
try {
    init(bytecode, {});
} catch (error) {
    console.log(error.code, '| name:', error.name, '| path:', error.path);
}
try {
    init(bytecode, { speed: 3 }).draw({ tme: 2 });
} catch (error) {
    console.log(error.code, '| name:', error.name, '| path:', error.path);
}
