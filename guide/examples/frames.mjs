import { readFileSync } from 'node:fs';
import { compileSource, init } from 'moveby-lang';

const source = readFileSync(new URL('./frames.moveby', import.meta.url), 'utf8');
const compiled = await compileSource(source);
if (!compiled.ok) throw new Error(compiled.errors[0].message);

const instance = init(compiled.bytecode, { atlas: { tree: 7 } });
const frame = instance.draw({ position: 8, camera: { x: 0.5 } });
console.log(JSON.stringify(frame, null, 2));

// `$kind` is a number. The manifest turns it back into the call name.
const { kinds } = compiled.manifest;
console.log('kinds', JSON.stringify(kinds));

for (const output of compiled.manifest.outputs) {
    if (output.type === 'field') {
        console.log(output.name, 'is the number', frame[output.name]);
    } else {
        const object = frame[output.name];
        console.log(output.name, 'is', kinds[object.$kind], 'with', JSON.stringify(object.$args), 'declared at', output.at);
    }
}
