---
name: feedback-artifact-tracks-plan
description: After any edit to a plan (RFC) that has a decision page/artifact, republish the artifact in the same turn — never ask first.
metadata:
  type: feedback
---

When a plan in `.claude/tasks/` has a published artifact (a decision page, a design page), every
edit to the plan is followed, in the same turn, by republishing that artifact so it matches the
plan. Do not offer it, do not ask.

**Why:** the owner, 2026-11-30, after being asked a third time whether to republish the
`wasm-backend` decision page: "ALWAYS update the artifact to match the plan (RFC). Don't ask me
again."

**How to apply:** trigger = any write to a plan whose board note, References or memory names an
artifact URL (e.g. `wasm-backend` → https://claude.ai/artifact/JVqAoN3uKk9nvX8SsvgUrP,
`instance-memory` → https://claude.ai/artifact/YUynYkmHe86hWM8vaNVBCC). Action = edit the page's
source and publish to the same URL in that turn; say in one line that it was updated. Keep the
page's look; change only the content the plan changed.

Related: [[session-log-20261130-wasm-backend-review]]
