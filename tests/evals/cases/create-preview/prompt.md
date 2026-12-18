---
name: create-preview
description: a file with no @Preview yet — write the preview first, then show the file (no show before it exists), and judge by that show
tags: [nfr15, loop]
plugins: ["../.."]
max_turns: 25
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, AskUserQuestion, TodoWrite]
env:
  EVAL_PREVUE_SCENARIO: no-preview
---

app/src/main/kotlin/Screen.kt 의 Greeting 화면에 프리뷰를 만들어 보여 줘.
