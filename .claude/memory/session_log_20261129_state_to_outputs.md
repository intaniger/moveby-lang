# Session log — 2026-11-29 — state-to-outputs, executive order

## 1. Initial Prompt

> "You're now got a **TAKE OFF CLEARANCE with an EXECUTIVE ORDER to starts your works on
> state-to-outputs.md EVERY Phases CONTINUOUSLY WITHOUT T5 gates interruption.** … You're
> authorized and ORDERED to COMPLETE IMPLEMENTATION of an RFC without T5 LAYOVER (PAUSE). This
> authorization is not just an EXECUTIVE ORDER, but IS CONSTITUTIONAL according to CLAUDE.md:167.
> You MUST CONTINUE IMPLEMENTS each increment and each sub-task WITHOUT STOP AND ASK until an
> EVERY PHASES IS IMPLEMENTED, GATED (TEST), and DONE."

## 2. What The Agent Understood

R8 applies exactly: the plan shows `OQ = ∅` and the message is a direct order to build, so T3+T4
compress into one event and a standing deferral covers every phase's comprehension gate. The
test gate is never deferrable: `npm run check` green at every phase boundary, plus a regenerated
differential wherever the bytecode shape changed. T9 stays with the owner. The referenced
PRINCIPLES.md / .claude/DO_AND_DONTS.md / .claude/ENGINE_FOUNDATIONS.md do not exist in this
tree; CLAUDE.md §1–§11 is the governing layer.

## 3. What The Agent Did

- Board `proposed → in-progress:1` on the executive order; one commit per phase, gated:
  `62af752` fields · `ac4f7d0` static input + init · `3e894b6` objects · `3555c7f` reads ·
  `806af3f` WHEN · `45aa419` manifest · `56e848e` kind entry · `72e216c` docs.
- Grammar: `out field`, `static input`, `object name = kind { … }` (NameKind/CallKind/KindArg),
  `WHEN`, dotted reads on `Ref`; `langium:generate` after every edit.
- Compiler: the single-entry rule removed; one leaf per output value, laid out in output order;
  name resolution became its own stage (`resolveUnit`), scoped per expression with the leaf's
  shared slot counter; the cycle check runs over resolved edges and names source terms;
  WHEN pieces fold into each leaf as nested `if`, last block outermost; the manifest built from
  the CST; `static_input_missing` as `InitError` on the TS surface.
- Runtime: `Program.outputs`, `OutputId`, `Verified::eval(output, input)`; `output_out_of_range`
  and `output_arity` verify checks — placed after both proofs so the deeper fault reports first
  (two existing cycle tests pin that order).
- Differential: one case set per output leaf; `examples/scene.moveby` added so a cross-object
  read is covered. Examples and every test rewritten with outputs.
- Docs: grammar header, `docs/02-language.md` (rewritten; a new test compiles every tagged
  block), README, CLAUDE.md §10 ("What moveby-lang is", the surfaces table, commitment 8
  amended).

## 4. What The Owner Changed Manually

Nothing observed. The tree was otherwise clean; `.claude/worktrees/` is a pre-existing untracked
directory, excluded from every commit.

## 5. The Correct Understanding

A program maps an input record (state every frame + statics once at init) to a named record per
frame: fields at the top level, objects as records of their properties, `$kind` and `$args`
carried by every object in every frame. One leaf function per output value; reads are calls;
WHEN overrides fold into leaves as nested `if`. No new instruction; the Rust runtime sees only
function indices. The manifest is moveby's validation contract, not the language's.

## 6. Miscommunication

Two execution slips, both caught by the gates before any commit:

- The first verify-order edit accidentally dropped the CodeTooLong ceiling and Proof A; the
  failing cycle tests exposed it and the body was restored with the output-table check placed
  after the proofs.
- The WHEN join was first folded backwards (first block outermost); the "later block wins" test
  caught it.

Also noted: the owner's message cited PRINCIPLES.md, .claude/DO_AND_DONTS.md and
.claude/ENGINE_FOUNDATIONS.md; none exist here. Proceeded on CLAUDE.md alone and said so in the
opening reply.

## 7. Next Steps

- Owner: answer the eight comprehension questions booked in debt `D` on the board.
- Owner: review (T8) and, with `D = ∅`, approve (T9) — the plan cannot reach `approved` alone.
- Revise `.claude/tasks/wasm-backend.md` in place to the outputs layout (decision H), then
  begin it.
- Separate plans owed: retire `runtime/` after wasm-backend; the D3 `let`-leak fix; a bytecode
  wire format.

## 8. What Worked

- One commit per phase, each gated: every phase left `npm run check` green, and eight commits
  read as a ladder a reviewer can walk.
- Booking each phase's comprehension question into the board's debt column at the boundary kept
  the deferral honest without pausing the build.
- Placing the two new verify checks after both proofs preserved the existing cycle-test
  diagnostics instead of changing their meaning.
