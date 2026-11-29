# Session log — 2026-11-29 — interpolate syntax

## 1. Initial Prompt

> Let's next move on to syntax design for `interpolate`. You can see that the [original beat-lang](/Users/intaniger/works/interactive-resume/apps/resume/beats) supports animation with SPRING with variety of preset (wobbly, noWobble, stiff, etc.).
>
> *SPRING* is actually a simple linear movement, which can be easily express in this language by just `<property> = <state>` . But the thing that are not supported here yet is *interpolation*. Which is `OVER ...m RANGE start .. end`
>
> My proposal is that we should introduce a new `interpolate` syntax that will be used in `let ... in` statement such as
>
> ```moveby
> let x = interpolate <state> between <domain-start>..<domain-end> to <range-start>..<range-end> [with {wobbly, stiff, etc.}] in
> ```
>
> Please check logical correctness of the syntax, and possibly improve a syntax to be more intuitive for human, better developer experience.

Then: "create a simple artifact, follow [Moveby Decision Queue (1).md] for this one please." Then
the picks: I1 (a) Without chains first · I2 (c) Force d at b · I3 (a) linear · I4 (c) Symbols ·
I5 (b) Rust follows NaN.

## 2. What The Agent Understood

A syntax review, not a build. The owner's premise "SPRING is linear" was wrong: beat's SPRING is a
closed-form damped spring (`wasm-engine/src/spring.rs`). So `with <curve>` is the SPRING port, and
one `interpolate` form merges beat's `EXPR … OVER … RANGE` and `SPRING(to …)`.

## 3. What The Agent Did

- Read beat's grammar (`beat.langium` `ShapeMotion`, `MetreSpringMotion`), `spring.rs`, the
  `t`-track clamp (`engine.rs:1461`) and the release point (`beat-to-road-objects.ts:948`).
- Listed nine syntax issues with fixes (any expression position; `from` over `between`; bounds as
  expressions; greedy right edge; curve names not keywords; lower with comparisons so `a == b` is a
  step; `..` lexing; no new instruction) and five decisions I1–I5.
- Published the page https://claude.ai/artifact/UkzGHnpN248BTjzhaocJjB (v1), in the queue format.
- After the picks: wrote `.claude/tasks/interpolate.md` (`proposed`, 3 phases, OQ1–OQ2 open),
  added the board row (priority 4, dep `state-to-outputs` `approved`), republished the page (v2).
- After OQ1 (a) `[gentle]` and OQ2 (b) stretch: folded both (OQ = ∅, `proposed`), republished the
  page (v3). The fold found two defects in the agent's own draft: the stretch factors on the card
  were rounded down (step slightly above 0.01%; now rounded up), and fixed compiler-made slot names
  would let a nested `interpolate` overwrite the outer one, because `resolveUnit` reuses a slot for
  a repeated name (now fresh slots per occurrence).

## 4. What The Owner Changed Manually

None.

## 5. The Correct Understanding

- Form: `interpolate x: a..b -> c..d [curve]`. Linear by default. Exactly `c` at/before `a`, `d`
  at/after `b`. Each spring is stretched to settle at `b`. No chains in v1. Lowers to `if` +
  existing builtins; runtime untouched.
- I5 was not new: the board's **Known defects D1** already records the `max`/`min`/`clamp` NaN
  split, with the owner's 2026-10-25 ruling "NaN propagates". The pick matches that ruling.

## 6. Miscommunication

- The agent presented D1 as a newly found defect (card I5). It had not read the board's Known
  defects section first.
- Card I2 said "about 2%" remains at `b`. That is the decay envelope `e^-4` alone. The full curve
  leaves 0.64% (`wobbly`) to 8.96% (`noWobble`). The owner picked I2 (c) on the wrong number, so
  OQ2 re-asks it.
- Option I4 (c) wrote the curve as `(gentle)`. That parses today as implicit multiplication or a
  call (`moveby-lang.langium:149–156`). The agent offered it without checking. OQ1 re-asks.

## 7. Next Steps

1. Wait for the owner's T3 of `.claude/tasks/interpolate.md`; build only after `state-to-outputs` is `approved`.
2. Ask whether D1's Rust fix should get its own small plan now, or keep waiting for the `runtime/` retirement plan.

## 8. What Worked

- Measuring each preset's overshoot, step at `b` and settle point with a short script before
  stating any percentage.
- Reusing the earlier queue page's styles and picks collector for a new page.
