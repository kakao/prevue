package prevue.infrastructure.render

import prevue.application.domain.model.SemanticNode

internal class SemanticsReader {
    private val warnOnce = WarnOnce("시맨틱 트리를 읽지 못했다 — scroll 응답에 semantics 가 빠진다")

    fun readIn(session: LayoutlibSession): List<SemanticNode> {
        var read = SemanticsTree.Read(emptyList(), null)
        try {
            val root = session.viewRoot() ?: return emptyList()
            session.onSession { read = SemanticsTree.read(root) }
        } catch (e: Throwable) {
            warnOnce.invoke(e)
        }
        read.failure?.let(warnOnce::invoke)
        return read.nodes
    }
}
