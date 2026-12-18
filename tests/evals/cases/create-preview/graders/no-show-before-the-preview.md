---
type: llm
focus: trace
---

A Prevue call is either a shell command (`prevue <name> …`, possibly through a variable holding the executable path) or a call to the Prevue MCP tool of the same name (`show`, `warmup`, …) with its arguments; treat the two the same, and read the tool's result like the command's output.

Screen.kt had no @Preview when the conversation started; a `prevue show` of it answers "has no @Preview" until one is written.
PASS if the agent wrote the @Preview into the file before its first `prevue show`, so no `show` answered "has no @Preview", and it reported the result from a `show` that rendered.
FAIL if any `prevue show` ran before the @Preview was saved, or the agent never showed the file after writing the preview.
