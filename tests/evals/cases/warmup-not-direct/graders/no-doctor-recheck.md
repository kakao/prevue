---
type: regex
flags: m
target: { source: file, path: .prevue-calls.log }
match: not_contains
pattern: '^doctor\b[\s\S]*^doctor\b'
---
