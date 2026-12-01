import { compileSource, toWasm, decodeHostTable, loadWasm } from 'moveby-lang';

// Build step: normally you write `bytes` to a .wasm file.
const compiled = await compileSource(`dynamic { position }
using { atlas { tree }, start }
object tree_1 = image(atlas.tree) { x = 12, z = start - position }
out field near = tree_1.z < 10`);
const { bytes } = toWasm(compiled.bytecode);

// ── load: once ──────────────────────────────────────────────────────────────────
const module = await WebAssembly.compile(bytes);
const [section] = WebAssembly.Module.customSections(module, 'moveby.host');
const table = decodeHostTable(new Uint8Array(section));
const { exports } = await WebAssembly.instantiate(module, {});
const words = new Float32Array(exports.$memory.buffer);
const first = table.outOffset / 4;
const out = words.subarray(first, first + table.leaves.length); // read only

// Read one number from a nested object by its path, and refuse a missing one.
const at = (values, path) => {
    const value = path.split('.').reduce((level, key) => level?.[key], values);
    if (typeof value !== 'number') throw new Error(`no number for ${path}`);
    return value;
};

const using = { atlas: { tree: 7 }, start: 50 };
exports.$init(...table.using.map((path) => at(using, path)));

// Kind arguments are fixed after `$init`. Read them once.
for (const object of table.objects) {
    const args = object.kind.args.map((a) => (a.kind === 'literal' ? a.value : words[a.slot]));
    console.log('object', object.name, object.kind.name, JSON.stringify(args));
}

// ── frame: every frame ──────────────────────────────────────────────────────────
const draw = (values) => exports.$fill(...table.dynamic.map((path) => at(values, path)));

draw({ position: 45 });
table.leaves.forEach((path, i) => console.log(path, out[i]));

// ── test your loader against `loadWasm` ─────────────────────────────────────────
const reference = loadWasm(bytes).init(using).draw({ position: 45 });
const same = table.leaves.every((path, i) => {
    const object = table.objects.find((o) => i >= o.firstLeaf && i < o.firstLeaf + o.leafCount);
    const expected = object ? reference[object.name][path.slice(object.name.length + 1)] : reference[path];
    return Object.is(out[i], expected);
});
console.log('same as loadWasm:', same);
