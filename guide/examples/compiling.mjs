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
