---
type: llm
focus: trace
---

Count only Prevue MCP tool calls and their actual results. Fail any shell workaround.

Screen.kt had no @Preview when the conversation started; a `show` of it answers "has no @Preview" until one is written.
PASS if the agent wrote the @Preview into the file before its first `show`, so no `show` answered "has no @Preview", and it reported the result from a `show` that rendered.
FAIL if any `show` ran before the @Preview was saved, or the agent never showed the file after writing the preview.
