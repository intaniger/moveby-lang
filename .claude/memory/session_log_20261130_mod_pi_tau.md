---
name: session-log-20261130-mod-pi-tau
description: RFC mod-pi-tau — `%` (Euclidean), `pi`, `tau` for beat-style oscillation; proposed, OQ1 open (pi/tau name scope)
metadata:
  type: project
---

# Session log 2026-11-30 — `%`, `pi` and `tau`

## 1. Initial Prompt

"Let's discuss about adding `mod` operator and `pi` constant. The objective of adding `mod` is to
enable OSCILLATE functionality like what is in beat lang."

## 2. What The Agent Understood

The beat-port experiment had no fold for an oscillator's phase. The agent offered five forks:
spelling, negative semantics, `pi`/`tau`, an `oscillate` form, and where `time` comes from. It
first claimed that truncated `%` makes the wave run backwards. That was wrong for sine (see §6).

## 3. What The Agent Did

- Read the engine's `eval_oscillation` (`experiments/.../oracle/src/spring.rs:208`) and the
  translator's workaround (`translate.mjs:271`).
- Measured in a scratch dir: Rust `%` + floored fix, then Rust `rem_euclid`, against the TS arm
  (`Math.fround(a % b)`, fix `Math.fround(r + Math.abs(b))`): 198,393 random f32 pairs, 0
  mismatches each. `2 * pi` (f32) = `tau` bits `0x40C90FDB`.
- Drew `x % 3` truncated vs floored, and measured sine/triangle below zero.
- Wrote `.claude/tasks/mod-pi-tau.md` (`proposed`, 3 phases, OQ1 open). Board row, priority 6.
- Owner asked for a decision artifact with all questions. Republished
  https://claude.ai/artifact/4N5J2fty9BUyJMiVbop2xT as round 3 (storage key
  `moveby-lang-queue-picks-r3`): 26 choices now, 3 later, 15 comprehension questions. Answers come
  back by copy-paste. IDs are plan-prefixed (`MPT-`, `WB-`, `LM-`, `CASES-`).

- Later in the thread: discussed `delta`; published the delta decision queue and the shared memory
  layout page; after both features were built, redesigned the layout against the build and wrote
  `.claude/tasks/instance-memory.md` (`proposed`, OQ1–3 open), board priority 9.

## 4. What The Owner Changed Manually

None.

## 5. The Correct Understanding

- `a % b`, infix, at the `*` `/` level, left-assoc. Value = Rust `f32::rem_euclid`: always in
  `[0, |b|)`; `-1 % 3 = 2`, `1 % -3 = 1`. One new instruction `Mod`, bit-exact across evaluators.
- `pi` and `tau` are f32 constants (`Push`); a bare `pi`/`tau` always means the constant. Which
  declarations may take the name is OQ1 — the owner never saw that scope, so it is not decided.
- No `oscillate` form: an oscillator is a user `let`.
- `time` is a plain `state` field. The owner plans a `delta` keyword under `WHEN` later.
- The main use of `%` is oscillation. Judge `%` semantics by what an oscillator needs.

## 6. Miscommunication

The agent said truncated `%` "runs the wave backwards". For sine it does not: `sin(τ·u)` is
periodic, so a shifted `u` gives the same value. Truncated breaks only waves that read `u`
directly (the triangle reaches −2.667). Corrected in the same session, after the diagram request.

## 7. Next Steps

1. Get the answer to OQ1, fold it in, then T3 on `.claude/tasks/mod-pi-tau.md` from the owner.
2. Start phase 1 from `main`: the D15/D16 work it waited on is committed (`f58333c`) and
   merged (`68fbc2a`).
3. Revise `.claude/tasks/wasm-backend.md` to owe a `Mod` lowering (no float remainder in wasm).
4. Get answers to OQ1–3 of `.claude/tasks/instance-memory.md`, fold them in, then T3.

## 8. What Worked

A number diagram plus a measured table settled the semantics question in one turn. Measuring
bit-exactness before proposing put `Mod` in the bit-exact class with evidence.
