---
type: tool_used
tool: Bash
min: 0
max: 0
input_match: '(?:^|[;&|\n(]|"command"\s*:\s*"|\s-[a-z]*c\s+["\x27])\s*(?:(?:command|exec|env|(?:\S*/)?sudo(?:\s+-[ug]\s+\S+|\s+-\S*)*|(?:\S*/)?(?:bash|zsh|sh|node|python3?)|\w+=\S+)\s+)*(?:(?:["\x27](?:[^"\x27\n]*/)?|[^\s;&|]*/)?(?:prevue(?:-mcp)?|prevue_mcp\.py|runtime/mcp/index\.js|src/mcp/src/index\.ts)["\x27]?(?:\s|$|[;&|])|["\x27]?\$\{?\w+\}?["\x27]?\s+(?:show|wait|doctor|warmup|setup|start|card|previews|status|selection)\b|(?:curl|wget)\b.*(?:localhost|127\.0\.0\.1))'
---
