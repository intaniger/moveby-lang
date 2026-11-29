// Keeps `features/CASES.md` and the feature files in step, in both directions:
//
//   - a row covered by a feature file has a scenario in that file with the row's id as a tag;
//   - every scenario carries exactly one case id, and the catalogue holds that row;
//   - a row marked `n/a` or `gap` has no scenario;
//   - no id appears in two rows.
//
// Usage: node scripts/cases.mjs --check

import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { listScenarios } from './scenarios.mjs';

const CASE_ID = /^[A-Z]+-\d{2}$/;

/** The id and the last column of every case row. */
function readRows(markdown) {
    return markdown
        .split('\n')
        .filter((line) => line.startsWith('|'))
        .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
        .filter((cells) => CASE_ID.test(cells[0]))
        .map((cells) => ({ id: cells[0], cover: cells.at(-1) }));
}

const rows = readRows(await readFile('features/CASES.md', 'utf8'));
const scenarios = await listScenarios();
const problems = [];

const byId = new Map();
for (const row of rows) {
    if (byId.has(row.id)) problems.push(`${row.id} has two rows`);
    byId.set(row.id, row.cover);
    if (!/^([\w-]+\.feature|n\/a\b.*|gap P[1-3]\b.*)$/.test(row.cover)) {
        problems.push(`${row.id}: the cover "${row.cover}" is no feature file, \`n/a\` or \`gap P1-3\``);
    }
}

const proven = new Set();
for (const s of scenarios) {
    const where = `${s.uri}:${s.line}`;
    const ids = s.tags.map((t) => t.slice(1)).filter((t) => CASE_ID.test(t));
    if (ids.length !== 1) {
        problems.push(`${where} carries ${ids.length} case ids, and needs one`);
        continue;
    }
    const [id] = ids;
    const cover = byId.get(id);
    if (cover === undefined) problems.push(`${where}: ${id} has no row`);
    else if (cover !== basename(s.uri)) problems.push(`${where}: ${id} says "${cover}"`);
    else proven.add(id);
}

for (const [id, cover] of byId) {
    if (cover.endsWith('.feature') && !proven.has(id)) {
        problems.push(`${id} names ${cover}, and no scenario there carries it`);
    }
}

if (rows.length === 0) problems.push('features/CASES.md holds no case row');
if (problems.length > 0) {
    console.error(problems.join('\n'));
    process.exit(1);
}
console.log(
    `cases: ${rows.length} rows, ${proven.size} covered by ${scenarios.length} scenarios, ` +
        `${rows.length - proven.size} n/a or gap`,
);
