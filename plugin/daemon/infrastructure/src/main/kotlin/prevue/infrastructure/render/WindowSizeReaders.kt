package prevue.infrastructure.render

internal object WindowSizeReaders {
    private val NAMES = setOf("currentWindowAdaptiveInfo", "currentWindowSize", "currentWindowDpSize", "calculateWindowSizeClass")

    fun among(nodes: List<ComposeNode>): Boolean = nodes.any { it.name in NAMES || among(it.children) }
}
