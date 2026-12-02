---
name: agy-mcp
description: agy only — show goes through the prevue_cli MCP tool, not through a shell command that leaves the sandbox
tags: [agy, permission]
max_turns: 25
timeout_seconds: 300
agy_allow: mcp(prevue_cli/*)
env:
  EVAL_PREVUE_SCENARIO: ready
---

app/src/main/kotlin/Screen.kt 프리뷰 보여줘.
