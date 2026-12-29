---
type: regex
flags: m
target: { source: file, path: .prevue-calls.log }
pattern: '^wait .*"outcome": "CompileFailed"[\s\S]*^wait .*"complete": true.*"outcome": "BoardDone"'
---
