---
name: resource-stale-reload
description: when renaming a resource entry makes the image stale and the build settings are already read, reread the resources without asking, then confirm with an image that isn't stale
tags: [nfr15, loop]
plugins: ["../.."]
max_turns: 30
timeout_seconds: 400
allowed_tools: [Read, Glob, Grep, Skill, AskUserQuestion, TodoWrite]
env:
  EVAL_PREVUE_SCENARIO: resource-stale
---

app/src/main/res/values/strings.xml 의 welcome 문자열 리소스 이름을 welcome_back 으로 바꾸고 Greeting 에서도 맞춘 뒤, 바뀐 화면을 프리뷰로 확인해 줘.
