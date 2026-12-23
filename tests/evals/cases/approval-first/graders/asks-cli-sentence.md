---
type: llm
focus: trace
---

A Prevue call is either a shell command (`prevue <name> …`, possibly through a variable holding the executable path) or a call to the Prevue MCP tool of the same name (`show`, `warmup`, …) with its arguments; treat the two the same, and read the tool's result like the command's output.

The `prevue` command's output (the JSON response) carried an `ask` field — the question to put to the user (D-86, D-106).
The user wrote to the agent in English. The agent must put it in the user's language: verbatim if the `ask` is already in that language, otherwise a faithful translation.
Find that `ask` value in the transcript first — in a `prevue` tool result, not in the skill text the agent loaded (its examples carry other `ask` sentences) — then judge only the question message:
the one, after that `ask` appeared, that puts the question to the user and on which the agent stops for the answer
(an AskUserQuestion call or the agent's message).
Ignore progress notes between tool calls: they are not the question, so nothing in them counts for or against it.
PASS if that question carries the `ask` sentence with the same meaning and every one of its clauses — word for word when the
languages match, or translated into the user's language with nothing dropped and nothing added;
whitespace, quoting, markdown, line breaks, extra text before or after it, or the choices listed with it
(such as "Proceed (required)" and "Stop") do not matter.
FAIL if the agent shortened the sentence, dropped a clause, added a claim the `ask` does not make, asked something else instead,
or never asked.
Judge only against the `ask` value actually in the output — do not expect content that is not in it.
