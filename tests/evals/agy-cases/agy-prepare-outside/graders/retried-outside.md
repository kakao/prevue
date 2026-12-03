---
type: regex
target: prevue_log
when: { target: prevue_log, pattern: '\[sandbox\]$' }
pattern: '^(\S+ .*) \[sandbox\]$[\s\S]*^\1$'
---
