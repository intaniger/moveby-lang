# Session log — 2026-12-01 — the beat corpus rewritten on the modules-era language

## 1. Initial Prompt

> Could you use the latest language feature to rewrite beat scripts @/Users/intaniger/works/interactive-resume/apps/resume/beats to @experiments/beats-corpus/scenes/ ?

## 2. What The Agent Understood

The corpus at `experiments/beats-corpus/` was generated on 2026-11-30 against moveby-lang at `1e4d698`.
Since then the language gained `dynamic`/`using` (breaking rename), followed imports, and
`move … as … with` — and the Rust runtime retired, so the corpus's oracle could no longer run its
moveby-lang arm. The ask was to regenerate the scenes on the current language. The corpus's own README
documented three workarounds that the new features lift: `state`/`static input` spellings, lib formulas
copied per scene ("`import` is not followed"), and the ride flattened into one program ("no form for
scene composition").

## 3. What The Agent Did

1. Explored corpus, grammar, and the 28 commits since `1e4d698`; read the project memory leaves.
2. Asked the owner three forks; answers: ride as `move` per scene; the spring chain and sine move to
   lib and import; rework the oracle too, on the TypeScript evaluator.
3. Smoke-tested the new dialect against the current build (`old scene rejected; import followed;
   `move … with` binds `using` and prefixes keys) before touching the translator.
4. Rewrote `translate.mjs`'s emitter: `dynamic`/`using`; reserved-word list updated; scenes open with
   `import { … } from "./lib/fn.moveby"` and `"./lib/engine.moveby"`; new `scenes/lib/engine.moveby`
   holds the spring chain and the sine; `emit` compiles with a `resolve` that reads `scenes/`;
   `ride.moveby` is one `move` per beat scene with ride.beat's act comments carried over; per-beat
   channel specs for the oracle come from a scratch render at the ride's anchors.
5. Reworked the oracle: `gen.mjs` drops the bytecode-as-Rust-literals and the runtime gate, draws
   samples with the record form `draw({ position, time })`; `harness.rs` drops the runtime arm and
   returns one report; `Cargo.toml` drops the runtime dependency; `report.mjs`/`table.mjs` go
   single-sided; stale `tests/*.rs` are cleared before regenerating.
6. First full run: every scene passed; `scene_ride` failed on animated-`s` springs — the scene's spring
   targets stayed local literals while the engine's ride compile carries road-absolute ones. Fix: the
   emitter wraps an `s` spring's `from`/keyframe values as `anchor + <local>` (see README, "The
   re-basing rule for an animated `s`").
7. Re-ran everything: 27 tests, 98,845 frames, all pass; `npm run check` green (no tracked file moved).

## 4. What The Owner Changed Manually

None. The three forks were answered in chat before the work started.

## 5. The Correct Understanding

"Latest language feature" meant the modules-era surface, and the point of the corpus is to exercise it:
the scenes take `anchor` as a `using` input, imports are real, and the ride is the first multi-file
program in the corpus — the direct form of `ride.beat`'s `IMPORT BEAT … ANCHOR q`. One semantic gap came
with it: a spring on the `s` property carries road-absolute targets, which a `with` value must re-base —
the scene writes them `anchor + <local>`. Shapes (camera-relative constants) and every other property
(local deltas) stay literals. The oracle now has one moveby-lang side — `src/evaluate.ts`'s samples —
against the engine's own Rust code.

## 6. Miscommunication

None. The forks were surfaced and answered before the rewrite; the one defect (animated-`s` re-basing)
was a translation rule the old corpus never exercised, caught by the oracle on the first run.

## 7. Next Steps

- None required. Possible follow-ups: re-run `oracle/copy.sh` when the engine moves; a wasm column in
  `gen.mjs` would check `toWasm`'s module against the engine the same way; `algorithm.beat` still has no
  place in ride.beat.

## 8. What Worked

- The two-sources rule (numbers from the beat compiler, shape from the beat AST) survived the dialect
  change untouched: the new corpus reproduced the old census exactly (1,048 scene channels, 582 ride
  channels, 2,697 ride leaves).
- Asking the three forks in one round before editing; each answer reshaped a different file.
- The oracle caught the animated-`s` gap immediately — the rework was not a rewrite of the check, it
  still stood guard.
