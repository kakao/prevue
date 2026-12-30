package prevue.infrastructure.render

import prevue.infrastructure.render.LazyListReflection.Handle
import prevue.infrastructure.render.LazyListReflection.Raw

internal class LazyListReader {
    private val warnOnce = WarnOnce("게으른 목록의 상태를 읽지 못했다 — #N 은 읽는 순서로 센다")

    fun readIn(session: LayoutlibSession, adapter: Any?): List<Raw> {
        val root = session.viewRoot()
        return onSession(session) { LazyListReflection.read(adapter, ComposeWindows.windowOf(root?.let(ComposeWindows::floating).orEmpty())) }
    }

    fun rereadIn(session: LayoutlibSession, handles: List<Handle>): List<Raw> =
        if (handles.isEmpty()) emptyList() else onSession(session) { LazyListReflection.reread(handles) }

    private fun onSession(session: LayoutlibSession, read: () -> List<Raw>): List<Raw> {
        var raws = emptyList<Raw>()
        try { session.onSession { raws = read() } } catch (e: Throwable) { warnOnce.invoke(e) }
        return raws
    }
}
