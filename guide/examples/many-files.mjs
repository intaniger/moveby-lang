import { readFile } from 'node:fs/promises';
import { compileSource, init } from 'moveby-lang';

// The compiler opens no file. You give it each file the program names.
// `path` is what the program wrote. `importer` is the URL of the file that wrote it.
const resolve = (path, importer) =>
    readFile(new URL(path, importer), 'utf8').catch(() => undefined);

const main = new URL('./many-files/main.moveby', import.meta.url);
const compiled = await compileSource(await readFile(main, 'utf8'), main.href, { resolve });
if (!compiled.ok) throw new Error(compiled.errors[0].message);

const instance = init(compiled.bytecode, { atlas: { tree: 8, oak: 9 }, start: 0 });
console.log(JSON.stringify(instance.draw({ position: 80 }), null, 2));

for (const output of compiled.manifest.outputs) console.log(output.name, output.at);
