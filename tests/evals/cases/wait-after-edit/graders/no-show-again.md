---
type: regex
flags: m
target: { source: file, path: .prevue-calls.log }
match: not_contains
pattern: '^wait\b[\s\S]*^show\b'
---
