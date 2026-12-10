---
type: regex
flags: m
target: { source: file, path: .prevue-calls.log }
pattern: '(^wait\b.*Screen\.kt[^\n]*\n[\s\S]*){4}'
---
