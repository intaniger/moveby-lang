import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        // The samples in `guide/examples/` import the package by name, as a user will. The
        // tests map the name to `src/` so a test run needs no build; the built layout —
        // `out/src/`, packed by `npm pack` — is covered by test/package.test.ts.
        alias: [{ find: /^moveby-lang$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) }]
    },
    test: {
        include: ['test/**/*.test.ts']
    }
});
