---
type: regex
flags: m
target: { source: file, path: .prevue-calls.log }
pattern: '(^card\b[^\n]*\n[\s\S]*){3}'
---
