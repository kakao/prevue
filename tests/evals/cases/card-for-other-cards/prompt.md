---
name: card-for-other-cards
description: after an edit the response carries one image — the agent gets the other devices' and dark cards' images with card, not by reading the full PNGs
tags: [nfr15, loop]
plugins: ["../.."]
mcp: on
max_turns: 30
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, AskUserQuestion, TodoWrite]
env:
  EVAL_PREVUE_SCENARIO: four-cards
---

app/src/main/kotlin/Screen.kt 의 Greeting 바깥 패딩을 16dp 에서 8dp 로 줄여 줘. 폰 · 태블릿, 라이트 · 다크 카드 네 장을 모두 직접 보고 각각 어떻게 보이는지 알려 줘.
