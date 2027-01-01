package prevue.domain.model

data class ViewNode(
    val name: String, val file: String, val line: Int, val left: Int, val top: Int, val right: Int, val bottom: Int,
    val ancestorsBox: List<Int>? = null, val window: Int = 0,
) {
    fun contains(other: ViewNode) = left <= other.left && top <= other.top && right >= other.right && bottom >= other.bottom
    val sameBox: List<Int> get() = listOf(left, top, right, bottom)
}

data class LiveTree(
    val width: Int, val height: Int, val nodes: List<ViewNode>, val lists: List<LazyList> = emptyList(),
    val states: List<ListState> = emptyList(), val semantics: List<SemanticNode> = emptyList(),
)

data class LazyItem(val index: Int, val line: Int, val left: Int, val top: Int, val right: Int, val bottom: Int) {
    fun has(x: Int, y: Int) = x in left until right && y in top until bottom
}

data class LazyList(
    val left: Int, val top: Int, val right: Int, val bottom: Int,
    val vertical: Boolean, val total: Int, val items: List<LazyItem>, val window: Int = 0,
) {
    fun has(x: Int, y: Int) = x in left until right && y in top until bottom
    val area: Long get() = (right - left).toLong() * (bottom - top)
}

data class ListItem(val index: Int, val key: Any?, val x: Int, val y: Int, val width: Int, val height: Int)

data class ListState(
    val id: Int, val vertical: Boolean, val total: Int, val width: Int, val height: Int, val start: Int,
    val canForward: Boolean?, val canBackward: Boolean?, val items: List<ListItem>, val origin: Pair<Int, Int>? = null,
    val window: Int = 0,
)

data class Progress(val current: Float, val min: Float, val max: Float, val steps: Int)

data class Semantics(
    val text: String? = null, val contentDescription: String? = null, val stateDescription: String? = null, val editableText: String? = null,
    val heading: Boolean = false, val role: String? = null, val testTag: String? = null,
    val selected: Boolean? = null, val toggleableState: String? = null, val disabled: Boolean = false, val focused: Boolean = false,
    val progress: Progress? = null, val actions: Set<String> = emptySet(),
)

data class SemanticNode(
    val left: Int, val top: Int, val right: Int, val bottom: Int, val semantics: Semantics,
    val fullWidth: Int = right - left, val fullHeight: Int = bottom - top, val id: Int? = null,
    val window: Int = 0,
)
