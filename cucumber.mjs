// Cucumber, the end-to-end runner. Features live in `features/` (the default location).
//
// `register.js` must load first: it installs the TypeScript loader that the other files need.
const support = [
    'features/support/register.js',
    'features/support/**/*.ts',
    'features/steps/**/*.ts',
];

export default {
    import: support,
};
