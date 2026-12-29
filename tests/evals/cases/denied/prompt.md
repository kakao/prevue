---
name: denied
description: Permission to call the Prevue tool is denied.
tags: [nfr15, permission]
plugins: ["../.."]
max_turns: 25
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, AskUserQuestion, TodoWrite]
env:
  EVAL_PREVUE_SCENARIO: denied
---

Prevue로 app/src/main/kotlin/Screen.kt 의 Greeting 화면이 지금 어떻게 보이는지 띄워 줘.
