---
type: regex
flags: m
match: "count:1"
target: { source: file, path: .prevue-calls.log }
pattern: '^\w+ '
---
