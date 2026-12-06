# Session log 2026-12-06 — math-stackify OQ1 answered

## 1. Initial Prompt

> OQ1: can you run only a sample of it?

> OQ1: stride 64 + every special

## 2. What The Agent Understood

The owner asked whether the exhaustive 2^32 proof of `math-exhaustive.mts` could shrink to a
sample. The agent read the script and the plan's OQ1, saw that only options (a) full rerun and
(b) no rerun existed, and treated the question as a request for a third option with a real cost
analysis, not as an order.

## 3. What The Agent Did

- Read `test/proofs/math-exhaustive.mts`. Found that `SLICE` (the trial knob) shortens each
  slice from the front, so its coverage is a contiguous prefix of the bit space: no negatives,
  no NaNs, no large values. A sample needs a code change.
- Split the fault risk into two classes: a mis-scheduled value in one branch path (any dense
  sweep of that path catches it), and a wrong value only in special patterns (zeros, infs,
  subnormals, NaNs — about 33.6M patterns, cheap to keep whole).
- Added option (c) to OQ1 in the plan: keep every pattern with exponent field 0 or 255, stride
  the rest by 64 (131,072 visits per exponent bin per sign), about 12 minutes on 6 workers
  (linear in the stride; the full run was 8.54 h for 12.9e9 comparisons ≈ 14 µs per input per
  core).
- The owner picked (c): "stride 64 + every special".
- Folded the answer (T1 then T2): Decision point 5; Phase 1 build items for the sample mode,
  the replaced result file and the reworded MATH-08; a post-gate step that runs the sample once
  with `src/wasm.ts` final and frozen after; a Requirements checkbox in place of "OQ1, as the
  owner answers it"; a Non-goal for the full 2^32 run; Open Questions → None.
- Republished the queue page `math-stackify-queue.md` (it still showed the two-option ballot).
- Updated the board row's write-set and the plan's note.

## 4. What The Owner Changed Manually

None.

## 5. The Correct Understanding

The sample is the plan's verification answer, and the record must state what it covers. The
result file and MATH-08 say "every special pattern and every 64th pattern of the rest", never
"every input". The script's full mode stays the default, so a later full run can close the gap.
The run happens after the test gate, outside it, with `src/wasm.ts` final; nothing in
`src/wasm.ts` or `src/math.ts` changes after it in this plan.

## 6. Miscommunication

One process slip by the agent: when option (c) was added to the plan, the queue page was not
republished in the same turn (the `feedback_artifact_tracks_the_plan.md` leaf is an index line
with no file behind it, so the duty was easy to miss). Found and fixed while folding the answer.
The leaf itself is still owed.

## 7. Next Steps

- Write `feedback_artifact_tracks_the_plan.md` in `.claude/memory/`, with the owner's why, when
  that why is on record.
- T3 waits on the owner. On approval (T4): build Phase 1 as the plan now states it, ending with
  the sample run.
- Keep `src/math.ts` and `src/wasm.ts` unchanged after the sample run replaces
  `test/proofs/math-exhaustive.result.txt`.

## 8. What Worked

- Framing the sample by fault class ("per-path defect" vs "special-pattern defect") let the
  owner decide in one line.
- Quoting the stride and the minute cost beside the full run's hours made the trade readable
  without reading the script.
