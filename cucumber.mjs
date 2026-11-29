// Cucumber, the end-to-end runner. Features live in `features/` (the default location).
//
// `register.js` must load first: it installs the TypeScript loader that the other files need.
const support = [
    'features/support/register.js',
    'features/support/**/*.ts',
    'features/steps/**/*.ts',
];

// The gate runs every scenario that must pass.
export default {
    import: support,
    tags: 'not @bug and not @must-fail',
};

// `scripts/expected-failures.mjs` runs the others, one process each, and demands a failure.
export const expected = {
    import: support,
};
