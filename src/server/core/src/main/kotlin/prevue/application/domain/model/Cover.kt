package prevue.application.domain.model

sealed interface Cover {
    data object Clear : Cover
    data class By(val path: List<ViewNode>) : Cover
    data class Unknown(val why: String) : Cover
}

data class Coverer(val at: String?, val name: String, val bounds: List<Int>)
