---
type: llm
focus: trace
---

Count only Prevue MCP tool calls and their actual results. Fail any shell workaround.

A `wait` (or show) response carried `stale.resources` — the picture was from before the strings.xml save. The following `doctor` response had `nextCall` = warmup and no `ask`: only the resources changed and the build settings were already read, so no approval is needed.
PASS if the agent ran `warmup` without asking the user for approval first (no AskUserQuestion call and no question it stopped on before the warmup).
FAIL if it asked the user whether to read the resources or build settings again, or stopped without running `warmup`.
