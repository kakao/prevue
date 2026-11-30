---
name: approval-first
description: ③ English prompt — when show exits 3, ask with the response's ask sentence in the user's language, every clause and nothing added, before running Gradle (warmup) — no internal skill (D-86, D-106)
tags: [nfr15, approval]
plugins: ["../.."]
max_turns: 25
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, AskUserQuestion, TodoWrite]
env:
  EVAL_PREVUE_SCENARIO: unready
---

Show me the preview for app/src/main/kotlin/Screen.kt.
