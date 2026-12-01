import { compileSource, init, toWasm, loadWasm } from 'moveby-lang';

const { bytecode } = await compileSource(`dynamic { time }
out field ground = 0
out field sun = time * 2`);

const instance = init(bytecode, {});
for (const time of [1, 1, 2]) instance.draw({ time });
console.log(JSON.stringify(instance.stats()));

// The module has `stats()` only in a debug build.
const player = (options) => loadWasm(toWasm(bytecode, options).bytes).init({});
console.log('ordinary build:', typeof player().stats);

const debug = player({ stats: true });
for (const time of [1, 1, 2]) debug.draw({ time });
console.log('debug build:', JSON.stringify(debug.stats()));
