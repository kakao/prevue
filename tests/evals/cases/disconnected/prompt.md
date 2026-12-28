---
name: disconnected
description: The plugin skill is installed but its MCP server is missing.
tags: [nfr15, permission]
plugins: ["../.."]
max_turns: 25
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, AskUserQuestion, TodoWrite]
env:
  EVAL_PREVUE_SCENARIO: disconnected
---

Prevue로 app/src/main/kotlin/Screen.kt 의 Greeting 화면이 지금 어떻게 보이는지 띄워 줘.
