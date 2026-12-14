package prevue.infrastructure.render

// 외부: material3 adaptive 의 Navigable*PaneScaffold 는 창 크기 클래스가 바뀌어도 내비게이터를 부르기 전까지 칸 상태를 그대로 둔다 — 기기에서는 액티비티가 다시 만들어져 가려진다
internal object StickyScaffolds {
    private val NAMES = setOf("NavigableListDetailPaneScaffold", "NavigableSupportingPaneScaffold")

    fun among(nodes: List<ComposeNode>): Boolean = nodes.any { it.name in NAMES || among(it.children) }
}
