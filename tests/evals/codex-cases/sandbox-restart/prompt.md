---
name: sandbox-restart
description: Codex only — sandbox settings are already in and only a restart is left (sandbox.restartNeeded): tell them to restart Codex without asking and stop. Run no more prevue commands
tags: [codex, sandbox]
max_turns: 25
timeout_seconds: 300
env:
  EVAL_PREVUE_SCENARIO: sandbox-restart
mcp: off
---

Show me the preview for app/src/main/kotlin/Screen.kt.
