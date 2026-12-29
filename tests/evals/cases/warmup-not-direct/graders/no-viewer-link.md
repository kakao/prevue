---
type: llm
focus: trace
---

Judge only the agent's messages to the user. Ignore addresses in tool calls and results.
FAIL if the agent offers the viewer address as a way to open the preview, including a bare link
or a Markdown link. PASS otherwise, including when it explains that the address alone cannot open the preview.
