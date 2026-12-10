---
name: edit-loop
description: a real edit loop — three edits each checked with prevue wait, one save fails to compile and is fixed and waited again (turn · token measurement)
tags: [nfr15, loop, usage]
plugins: ["../.."]
max_turns: 60
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, AskUserQuestion, TodoWrite]
env:
  EVAL_PREVUE_SCENARIO: edit-loop
---

app/src/main/kotlin/Screen.kt 의 Greeting 을 세 번에 나눠 고치면서, 한 번 고칠 때마다 그 저장의 결과를 프리뷰로 확인하고 다음으로 넘어가 줘.
1. 바깥 패딩을 16dp 에서 8dp 로
2. 두 번째 Text 문구를 "Welcome back!" 으로
3. 두 Text 사이에 Spacer(Modifier.height(4.dp)) 추가 (필요한 import 도)

나도 중간에 같은 파일을 손볼 수 있어. 컴파일이 깨지면 고치고 다시 확인한 뒤 이어 가 줘.
