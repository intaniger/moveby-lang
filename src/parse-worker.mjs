// The deep-parse fallback: parse and compile on a thread whose stack is sized for it.
//
// `compileSource` catches the RangeError a too-deep program raises on the main thread and
// hands the text here. This file is plain JavaScript on purpose: a worker thread loads it
// before any TypeScript loader the parent registered can apply, so it sets up its own.
//
// One stack caveat, stated rather than hidden: the transcendentals still go through
// `Math.sin` and friends, so a result here matches the main thread's evaluator bit for bit
// for everything but `sin cos sqrt exp pow`. The same caveat is on `src/evaluate.ts`.
import { parentPort } from 'node:worker_threads';

// In a checkout the entry point is `src/index.ts`, and reading it needs the loader hooks
// that `tsx` provides. In a built package `./index.js` is plain JavaScript, and the first
// import already works. Either way `api` ends up as the front end of this same tree.
let api;
try {
    api = await import('./index.js');
} catch {
    const { register } = await import('tsx/esm/api');
    register();
    api = await import('./index.js');
}

parentPort.on('message', async ({ text, uri }) => {
    try {
        const parsed = await api.parse(text, uri);
        const result = parsed.ok ? api.compile(parsed.ast) : parsed;
        parentPort.postMessage(result);
    } catch (error) {
        parentPort.postMessage({
            ok: false,
            errors: [
                {
                    message:
                        `the expression nests deeper than the compiler can read ` +
                        `(${error.message})`,
                },
            ],
            warnings: [],
        });
    }
});
