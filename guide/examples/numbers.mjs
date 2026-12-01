import { compileSource, init } from 'moveby-lang';

const compiled = await compileSource(`dynamic { a }
out field sum = a + 0.2
out field root = sqrt(a)`);
const instance = init(compiled.bytecode, {});

console.log(instance.draw({ a: 1 }));
console.log(instance.draw({ a: -1 }));
console.log(JSON.stringify(instance.draw({ a: -1 })));
