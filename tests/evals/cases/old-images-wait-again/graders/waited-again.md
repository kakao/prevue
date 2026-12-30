---
type: regex
flags: m
target: { source: file, path: .prevue-calls.log }
pattern: '^wait .*"fresh": false[\s\S]*^wait .*"fresh": true'
---
