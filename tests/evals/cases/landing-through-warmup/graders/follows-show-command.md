---
type: regex
flags: m
target: { source: file, path: .prevue-calls.log }
pattern: '^warmup .*"background": true.*"outcome": "Started"[\s\S]*^show .*"complete": true'
---
