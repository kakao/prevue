package prevue.infrastructure.render

import prevue.domain.model.SemanticNode

internal class SemanticsReader {
    private val warnOnce = WarnOnce("시맨틱 트리를 읽지 못했다 — scroll 응답에 semantics 가 빠진다")

    fun readIn(session: LayoutlibSession): List<SemanticNode> {
        var reads = emptyList<SemanticsTree.Read>()
        try {
            val root = session.viewRoot() ?: return emptyList()
            session.onSession { reads = listOf(SemanticsTree.read(root)) + ComposeWindows.floating(root).map { SemanticsTree.read(it.compose, it.place) } }
        } catch (e: Throwable) {
            warnOnce.invoke(e)
        }
        reads.firstNotNullOfOrNull { it.failure }?.let(warnOnce::invoke)
        return reads.flatMap { it.nodes }
    }
}
