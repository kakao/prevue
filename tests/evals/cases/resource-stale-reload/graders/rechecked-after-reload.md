---
type: llm
focus: trace
---

Count only Prevue MCP tool calls and their actual results. Fail any shell workaround.

A `wait` (or show) response carried `stale.resources` — the picture was from before the strings.xml save.
PASS if, after seeing that, the agent ran `warmup` and then looked at the picture again with a `wait`, `show`,
or `status` (warmup's `nextCall` points to `show`), whose response had no `stale`, before telling the user
the change is visible.
FAIL if it told the user the change is done or visible based on a response that still carried `stale.resources`,
or never ran `warmup`.
