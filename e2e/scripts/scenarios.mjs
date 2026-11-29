// Every scenario that Cucumber would run, with its tags, line and description. Both
// checking scripts read this list, so a feature file has one parser: Cucumber's own.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const CUCUMBER = 'node_modules/.bin/cucumber-js';
export const EXPECTED = ['--config', 'e2e/cucumber.mjs', '--profile', 'expected'];

/** One entry per runnable scenario. An outline gives one entry per Examples row. */
export async function listScenarios() {
    const { stdout } = await run(
        CUCUMBER,
        [...EXPECTED, '--dry-run', '--format', 'message', 'e2e/features/**/*.feature'],
        { maxBuffer: 64 * 1024 * 1024 },
    );
    const envelopes = stdout
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .map((line) => JSON.parse(line));

    const nodes = new Map();
    for (const { gherkinDocument } of envelopes) {
        if (!gherkinDocument) continue;
        for (const { scenario } of gherkinDocument.feature?.children ?? []) {
            if (!scenario) continue;
            const description = scenario.description ?? '';
            nodes.set(scenario.id, { line: scenario.location.line, description });
            for (const row of scenario.examples.flatMap((e) => e.tableBody)) {
                nodes.set(row.id, { line: row.location.line, description });
            }
        }
    }

    return envelopes
        .filter((e) => e.pickle)
        .map(({ pickle }) => {
            // The last id is the Examples row for an outline, and the scenario otherwise.
            const node = nodes.get(pickle.astNodeIds.at(-1));
            return {
                uri: pickle.uri,
                name: pickle.name,
                tags: pickle.tags.map((t) => t.name),
                line: node.line,
                description: node.description,
            };
        });
}
