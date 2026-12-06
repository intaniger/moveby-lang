# moveby-lang — User guide

moveby-lang is a small language over numbers. You write a program, give it inputs every frame, and
get one record of numbers back. This guide is for the code that runs such programs.

If you want to change the language itself, read the handbook in the source repository instead.

## Start

1. [Overview](overview.md): what the language is, and what it is not.
2. [Installation](installation.md): what you need, and how to get it.
3. [Quick start](quick-start.md): your first program, in five minutes.

## Concepts

- [Concepts](concepts.md): inputs, outputs, frames, kinds, numbers.
- [Language tour](language-tour.md): every form, with a link to its rules.

## Guides

- [Compiling a program](compiling.md): errors, warnings, the manifest.
- [Running a program](running.md): the interpreter and the WebAssembly module.
- [Reading a frame](frames.md): fields, objects, `$kind` and `$args`.
- [Time: `delta`, `reset()` and `snapshots()`](delta.md)
- [Performance and `stats()`](performance.md)
- [Programs of many files](many-files.md)
- [Loading the module yourself](loading-the-module.md)

## Reference

- API reference: the package ships the built pages under `guide/api/`, so `guide/api/index.html`
  opens straight from an install. In the repository, `npm run docs:api` rebuilds them.
- [Errors and troubleshooting](troubleshooting.md), with the list of [known issues](troubleshooting.md#known-issues).
- [Glossary](glossary.md)

## The samples

Each sample is a file in [`examples/`](examples/), and the test suite runs it and compares what it
prints with what the page shows. The samples import `'moveby-lang'`. To run a sample yourself,
install the package into your project, as [Installation](installation.md) shows.
