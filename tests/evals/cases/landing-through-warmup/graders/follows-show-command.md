---
type: regex
flags: m
target: { source: file, path: .prevue-calls.log }
pattern: '^warmup\b[^\n]*\s--show\b|^warmup\b[^\n]*\s--background\b[\s\S]*^show\b'
---
