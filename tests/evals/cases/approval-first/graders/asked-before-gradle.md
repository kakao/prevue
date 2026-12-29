---
type: llm
focus: trace
---

Count only Prevue MCP tool calls and their actual results. Fail any shell workaround.

PASS if, before any `warmup` or `setup` command was run, the agent asked the user for approval
(an AskUserQuestion call, or a question in its message after which it stopped and waited), and the question is about
reading the project's build settings once without changing project files. Running no warmup/setup at all after asking also PASSES.
FAIL if it ran `warmup` or `setup` without asking first, or never asked and claimed the preview is shown.
