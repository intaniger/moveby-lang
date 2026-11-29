// Runs every scenario that must fail, and demands that it does.
//
//   @bug        a known defect. The scenario states the required behaviour, so it fails
//               today. When someone repairs the defect it passes, this script goes red,
//               and the tag must come off.
//   @must-fail  a proof that the harness itself fails loud.
//
// Each scenario runs in its own process: a compiler that throws can leave the shared parser
// dirty, and the next scenario would then fail for the wrong reason. A scenario names its
// symptom on a `Fails with:` line, so a failure for some other cause does not count.

import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { CUCUMBER, listScenarios } from './scenarios.mjs';

/** Run one scenario. Resolves with the exit code and the output, and never rejects. */
function runOne({ uri, line }) {
    return new Promise((resolve) => {
        execFile(
            CUCUMBER,
            ['--profile', 'expected', `${uri}:${line}`],
            { maxBuffer: 16 * 1024 * 1024 },
            (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }),
        );
    });
}

/** Why this run does not count as the expected failure, or `undefined` when it does. */
function problem(scenario, { code, output }) {
    const symptom = /^\s*Fails with: (.+)$/m.exec(scenario.description)?.[1].trim();
    if (!symptom) return 'has no `Fails with:` line';
    if (code === 0) {
        return 'passed. If a defect is repaired, remove its `@bug` tag and its `Fails with:` line';
    }
    if (!output.includes('1 scenario (1 failed)')) return `did not run as one failed scenario:\n${output}`;
    if (!output.includes(symptom)) return `failed without the symptom "${symptom}":\n${output}`;
    return undefined;
}

const scenarios = (await listScenarios()).filter(
    (s) => s.tags.includes('@bug') || s.tags.includes('@must-fail'),
);
if (scenarios.length === 0) {
    console.error('expected-failures: no @bug and no @must-fail scenario. Nothing was checked.');
    process.exit(1);
}

const problems = [];
const queue = [...scenarios];
async function worker() {
    for (let s = queue.shift(); s; s = queue.shift()) {
        const why = problem(s, await runOne(s));
        if (why) problems.push(`${s.uri}:${s.line} "${s.name}" ${why}`);
    }
}
await Promise.all(Array.from({ length: Math.min(8, availableParallelism()) }, worker));

const bugs = scenarios.filter((s) => s.tags.includes('@bug'));
console.log(
    `expected-failures: ${scenarios.length} scenarios (${bugs.length} @bug, ` +
        `${scenarios.length - bugs.length} @must-fail), ${scenarios.length - problems.length} failed as stated`,
);
if (problems.length > 0) {
    console.error(problems.join('\n\n'));
    process.exit(1);
}
