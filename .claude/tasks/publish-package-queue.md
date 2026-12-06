# ride · publish-package · decision queue

Round 1 is answered. On 2026-12-02 the owner answered Q1–Q7 in one pasted list (T1), and the
answers are folded into [publish-package.md](publish-package.md) (T2). They are decisions 90–96
in `~/works/interactive-resume/docs/engine-library/10-decisions.md`. This page is the record of
the round. The plan file is the source of truth.

**Round 2 is answered.** The phase-2 build stopped on 2026-12-06 (T10): a design flaw the plan did
not measure — npm packs a `files` directory wholesale, so `guide/api/`, the git-ignored TypeDoc
output, ships with the guide and cannot be excluded by any npm mechanism. On 2026-12-06 the owner
picked **(b)** — ship `guide/api/` fresh, `docs:api` joins `prepublishOnly` (decision 116). The
answer is folded into [publish-package.md](publish-package.md) (T2); `OQ = ∅`; the build resumed
at phase 2 on the standing R8 order. Phase 1 is built and `verified:1`; it closed D21 and wrote
`test/package.test.ts`.

**7+1** answered **0** open your picks: **8 of 9**

## Answered this round — round 1

| ID | Decision | Answer | Decision |
|---|---|---|---|
| Q1 | Does decision 56 change? | **(a) amend** — moveby-lang publishes | 90 |
| Q2 | The package name | **`@i7r.tech/moveby-lang`** | 91 |
| Q3 | The license | **(b) Apache-2.0** | 92 |
| Q4 | What the reader gets besides the code | **(b) README and `guide/`** | 93 |
| Q5 | The `bun` line | **(a) keep it for good** | 94 |
| Q6 | D22: `InitError` puts the path in `name` | **(a) fix before the first publish** | 95 |
| Q7 | Comments in `src/` that cite private context | **(b) reword them** | 96 |
| [Q8](#q8) | Where the generated API reference lives | **(b) ship it fresh** — `docs:api` in `prepublishOnly`; cost: ~77 files, ~1 MB on every install | 116 |
| [T3](#t3) | Approve `publish-package` | **compressed with T4** by the standing executive order of 2026-12-06, resumed on the Q8 pick | — |

## The cards

Round 1's seven, as answered, then the one open card.

---

**Q1** · publish-package · blocks: everything · Answered **(a) · decision 90**

### Does decision 56 change?

Decision 56 said: "The package bundles ride's compiler into its `moveby` command when the
package builds. ride stays unpublished. A ride change needs a moveby rebuild." You amended it.

```
now                                    before
──────────────────────────             ──────────────────────────
ride ──npm publish──► registry         ride ◄──git pull──── moveby build
                │                        (your SSH key unlocked it)
                ▼
   moveby installs @i7r.tech/moveby-lang
   a ride change → version → publish    a ride change → moveby rebuilds
```

The cost you accepted: every ride change needs a version number and a publish, for as long as
users hold the package. `@i7r/moveby` may depend on the package, or still bundle it — the
moveby side decides in its own plan.

---

**Q2** · publish-package · blocks: phase 2 and the publish · Answered **`@i7r.tech/moveby-lang` · decision 91**

### The package name

You named the scope yourself: neither lettered option. `package.json` gets
`"name": "@i7r.tech/moveby-lang"` in phase 2.

```
npm install @i7r.tech/moveby-lang     # publish needs --access public
```

Two facts stand behind it. npm's scope rules say a scope follows the usual package-name rules:
URL-safe characters, no leading dots or underscores. npm's own validator
(`validate-npm-package-name`) passes the name with no error and no warning (checked
2026-12-02). What no document states is whether npm's organization form accepts the dot when
you create the `@i7r.tech` org. That check is yours, in the npm UI; it is step 1 of the
owner's checklist in the plan. The publish adds `--access public`, because a scoped package is
private by default.

---

**Q3** · publish-package · blocks: phase 2 · Answered **(b) · decision 92**

### The license

Apache-2.0. Phase 2 adds the `LICENSE` file and the `license` field. Anyone may use, change
and sell the code, and the text carries an explicit patent grant. It is longer than MIT; the
cost you accepted is the longer file.

---

**Q4** · publish-package · blocks: phase 2 · Answered **(b) · decision 93**

### What the reader gets besides the code

`guide/` ships beside the README.

```
tarball now                 tarball before (a)
README.md                   README.md
guide/   31 files           (no guide; links pointed at a private repository)
```

The five `../docs/` links in the guide change, because `docs/` stays out. A README link that
does not resolve inside the package is removed or made absolute. The phase-2 test
`package: every relative link in the packed README resolves inside the package` holds the
promise: the guide pages stay true in the package.

---

**Q5** · publish-package · blocks: phase 1 · Answered **(a) · decision 94**

### The `bun` line

The `bun` line stays for good. bun runs `src/`; Node runs `out/src/`. There is no 0.1.1.

```
              import "@i7r.tech/moveby-lang"
                        │
       ┌────────────────┼─────────────────┐
    "types"          "bun"            "default"
       ▼                ▼                 ▼
 out/src/index.d.ts  src/index.ts   out/src/index.js
      (tsc)          (the source)   (the build)  ── parse-worker.mjs
```

The cost you accepted: two code paths can differ. The repository's tests compare them bit for
bit (`npm run check` runs the behaviour suite on `evaluate` and on the module), so a user sees
nothing this repository has not seen. Decision 87, moveby's git dependency, keeps working as
it does today.

---

**Q6** · publish-package · blocks: phase 3 · Answered **(a) · decision 95**

### D22: `InitError` puts the path in `name`

Fixed in phase 3, before the first publish. `InitError` gets `path` and stops overwriting
`name`, the shape `DrawError` already has.

```ts
// src/evaluate.ts:51-56, today
export class InitError extends Error {
    readonly code = 'using_missing';
    constructor(readonly name: string) {   // ← overwrites Error.prototype.name
        super(`no value for the declared using input \`${name}\``);
    }
}
```

```
today                      after phase 3
err.name                   err.name
→ "moveby.using.tree"      → "InitError"
err.path                   err.path
→ undefined                → "moveby.using.tree"
```

The cost you accepted: this plan collides with `instance-memory` on `F` (`src/evaluate.ts`),
so one of the two waits. The guide example `engines.mjs` and its expected output change with
the fix.

---

**Q7** · publish-package · blocks: phase 2 · Answered **(b) · decision 96**

### Comments in `src/` that cite private context

Reworded. The comments say the rule, not the source. About 33 lines in 7 files change, and a
test then forbids `.claude/` in the packed text.

```ts
// src/fold.ts:15, today
// The rules of the synthesis are numbered in `.claude/tasks/fold.md`, Architecture. The rules
// that this file applies are in `rewrite`; each one names its number.
// after phase 2: the same rules, stated without the private path
```

---

**Q8** · publish-package · blocks: phase 2 (the build stopped on it) · **Answered (b) · decision 116**

### Where the generated API reference lives

**Answered 2026-12-06: (b) — ship `guide/api/` fresh.** `prepublishOnly` (phase 4) runs `build`,
then `docs:api`, then `check`; the exact allowed list admits all of `guide/**`, `guide/api/**`
included. The cost accepted: every install grows by ~77 generated files, about 1 MB unpacked. The
rest of this card is the record of the fork as it stood.

The plan's phase 2 puts `guide` in `files`, so the package ships the user guide you decided on in
Q4. But `guide/` holds one more thing: `guide/api/`, the HTML reference that `npm run docs:api`
generates. It is build output — git does not track it — and it is stale on this disk (generated
2026-12-01 18:48; it predates the last `src/index.ts` edit and does not mention `verify` or
`VERIFY_CODES`, which the package exports today).

The phase-2 build measured what npm actually does (npm 11.6.2, `npm pack --dry-run`):

```
files entry tried              guide files in the tarball
─────────────────────────      ──────────────────────────
"guide"                        all 107, guide/api's ~77 included
"guide/*.md"                   the same 107   (a pattern under a
"guide/examples"               the same 107    directory packs the
"guide/README.md" (one file!)  the same 107    whole directory)
.npmignore: guide/api          not excluded
files: [ "guide", "!guide/api" ]   not honoured
```

So npm ships `guide/api/` whenever it sits on disk, and no npm setting keeps it out. The
tarball's contents would depend on whether you had run `docs:api` lately — sometimes 81 files,
sometimes 157, sometimes with a stale reference inside. The plan's own promise — "a test pins the
list of packed files" — cannot hold. That is the design flaw that stopped the build (T10). Q8
picks the way out. All three options keep every Q4 promise: the guide prose ships, its links stay
true in the package, and the tarball becomes deterministic.

```
the tarball you publish (unpacked)         files
──────────────────────────────────         ─────
(a) and (c):  code + guide prose           ~81     ~1.45 MB
(b):          code + guide prose + api/    157     ~2.35 MB
phase 1 today (no guide yet)                50     ~1.38 MB
```

**Option (a) — move the generated reference out of `guide/`.** `typedoc.json` writes its output to
`out/api` instead of `guide/api`; the `.gitignore` line and two prose references move with it. The
directory `files` names holds only what should ship. Cost: two files outside this plan's write-set
change (`typedoc.json`, `.gitignore` — one line each, which is why the fork is yours), you delete
the old `guide/api/` once, and `npm run build` cleans `out/`, so regenerated reference pages do
not survive a rebuild — regenerate with `npm run docs:api` when you want them. A package user has
no API reference (they cannot run `docs:api`; it needs the dev dependencies).

**Option (b) — ship it, fresh.** `prepublishOnly` (phase 4) also runs `docs:api`, and the allowed
list gains `guide/api/**`. The published package carries a current HTML reference — the one thing
a package user cannot build for themselves. Cost: every install grows by 77 generated files and
about 1 MB; the publish runs TypeDoc each time; a generated page ships beside the hand-written
guide. moveby pulls the package in CI, so the size lands on every moveby build too.

**Option (c) — keep it out by the exact-list test alone.** `files` gains `guide` as the plan says;
the packed-list test pins the guide prose only, so it goes red whenever `guide/api/` exists at
pack time. Because `prepublishOnly` runs `npm run check`, npm refuses the publish while the
directory sits there — the guard is loud. Cost: you remove `guide/api/` by hand before every
publish, and after every `docs:api` run the whole gate is red until you do (the test gate must be
green at every phase boundary). `npm publish --no-verify` bypasses the guard silently.

```
                        (a) move it out     (b) ship fresh      (c) test only
tarball                  ~81 files, lean     157 files, +1 MB    ~81 files, lean
user gets the reference  no                  yes, current        no
stale content can ship   no                  no                  no
write-set                +2 files, 1 line    unchanged           unchanged
after every docs:api     nothing to do       nothing to do       gate red until removed
before every publish     nothing to do       nothing to do       remove the directory
CI installs (moveby)     lean                +1 MB every time    lean
```

Why (a), weakly: it is the only option where nothing about the publish depends on what happens to
be on disk, the package stays lean for every consumer, and the cost is one config line and a
one-time delete. Take (b) instead if you want package users to hold the API reference — that is a
product call, not an engineering one, and it is the only option that gives them one. Avoid (c)
unless you want the gate to police your working tree forever.

*That recommendation was the agent's, pre-answer. The owner picked (b), against it — the product
call won.*

---

**T3** · publish-package · gate: `OQ = ∅` — met by the Q8 fold

### Approve `publish-package`

Q8 was the last open question. The answer folded into the plan (T2), and the standing executive
order of 2026-12-06 compressed T3 with T4 again: the build resumed at phase 2 the same day, with
the same standing deferral over every phase. Phase 3 pins the 24 export names and fixes D22;
phase 4 adds `prepublishOnly` and hands over the publish checklist. The agent never publishes;
`"private": true` stays until your checklist removes it.

---

## Your answers

Round 1 and Q8 are recorded above. No card is open. The record:

```
Q8  (guide/api in the package):  (x) b — ship it fresh, docs:api in prepublishOnly   (116)
T3  (approve publish-package):   (x) — the standing order, resumed on the Q8 pick
```

Sources: [publish-package.md](publish-package.md) (folded 2026-12-02, Q8 folded 2026-12-06), the
board (`_index.md`, row 14), decisions 90–96 and 116 in
`~/works/interactive-resume/docs/engine-library/10-decisions.md`, npm docs "Scope" and
`validate-npm-package-name` (checked 2026-12-02). The answers are yours. The agent never
publishes.
