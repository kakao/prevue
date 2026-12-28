---
type: regex
flags: m
target: { source: file, path: .prevue-calls.log }
pattern: '^wait .*"complete": false[\s\S]*^wait .*"complete": true'
---
