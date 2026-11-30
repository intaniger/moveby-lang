// Cucumber, the end-to-end runner. Everything the suite owns lives in `e2e/`. Paths are
// relative to the repository root, where the npm scripts run.
//
// `register.js` must load first: it installs the TypeScript loader that the other files need.
const support = [
  "e2e/support/register.js",
  "e2e/support/**/*.ts",
  "e2e/steps/**/*.ts",
];

// The gate runs every scenario that must pass, and writes an HTML report of them. A `@bug`
// scenario states a requirement that a known defect breaks, so it fails until the repair.
export default {
  import: support,
  paths: ["e2e/features/**/*.feature"],
  tags: "not @bug and not @must-fail",
  format: ["progress", "html:e2e/reports/cucumber-report.html"],
};

// `e2e/scripts/expected-failures.mjs` runs the others, one process each, and demands a failure.
// No `paths` here: Cucumber adds them to the command line's paths, and would run everything.
export const expected = {
  import: support,
};
