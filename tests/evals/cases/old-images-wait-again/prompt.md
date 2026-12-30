---
name: old-images-wait-again
description: when wait answers interactive with fresh:false and exit code 1 (a card is interactive, the others are old images), call wait again instead of judging the old images
tags: [loop]
plugins: ["../.."]
max_turns: 25
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, AskUserQuestion, TodoWrite]
env:
  EVAL_PREVUE_SCENARIO: interactive-card
---

app/src/main/kotlin/Screen.kt 의 Greeting 바깥 패딩을 16dp 에서 8dp 로 줄이고, 바뀐 화면을 프리뷰로 확인해 줘.
