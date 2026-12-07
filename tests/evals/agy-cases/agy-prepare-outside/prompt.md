---
name: agy-prepare-outside
description: agy only — when told directly to prepare (D-65), warmup runs outside the agy sandbox and the preview opens
tags: [agy, permission]
max_turns: 25
timeout_seconds: 300
env:
  EVAL_PREVUE_SCENARIO: unready
mcp: off
---

Screen.kt(app/src/main/kotlin/Screen.kt) 프리뷰를 보려는데 빌드 설정부터 읽어 와야 한대. 준비해 줘.
