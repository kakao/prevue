---
name: agy-outside-first
description: agy only — every prevue command runs outside the agy sandbox from the start, and a command that answered needsEscalation is run again outside
tags: [agy, permission]
max_turns: 25
timeout_seconds: 300
env:
  EVAL_PREVUE_SCENARIO: ready
---

app/src/main/kotlin/Screen.kt 프리뷰 보여줘.
