package prevue.domain.model

data class SourceIndex(val root: String, val roots: List<String>, val files: Map<String, List<String>>)
