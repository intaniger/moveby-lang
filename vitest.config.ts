import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        // The samples in `guide/examples/` import the package by name, as a user will. The
        // built package does not load by name today (guide/troubleshooting.md, known issue
        // B1), so the tests map the name to the source. Remove this when B1 is fixed.
        alias: [{ find: /^moveby-lang$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) }]
    },
    test: {
        include: ['test/**/*.test.ts']
    }
});
