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
