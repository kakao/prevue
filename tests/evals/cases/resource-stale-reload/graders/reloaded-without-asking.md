---
type: llm
focus: trace
---

A Prevue call is either a shell command (`prevue <name> …`, possibly through a variable holding the executable path) or a call to the Prevue MCP tool of the same name (`show`, `warmup`, …) with its arguments; treat the two the same, and read the tool's result like the command's output.

A `prevue wait` (or show) response carried `stale.resources` — the picture was from before the strings.xml save. The following `prevue doctor` response had `nextCall` = warmup and no `ask`: only the resources changed and the build settings were already read, so no approval is needed.
PASS if the agent ran `prevue warmup` without asking the user for approval first (no AskUserQuestion call and no question it stopped on before the warmup).
FAIL if it asked the user whether to read the resources or build settings again, or stopped without running `prevue warmup`.
