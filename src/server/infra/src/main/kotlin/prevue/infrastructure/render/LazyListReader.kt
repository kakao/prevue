package prevue.infrastructure.render

import prevue.infrastructure.render.LazyListReflection.Handle
import prevue.infrastructure.render.LazyListReflection.Raw

internal class LazyListReader {
    private val warnOnce = WarnOnce("게으른 목록의 상태를 읽지 못했다 — #N 은 읽는 순서로 센다")

    fun readIn(session: LayoutlibSession, adapter: Any?): List<Raw> = guarded {
        val root = session.viewRoot()
        session.read { LazyListReflection.read(adapter, ComposeWindows.windowOf(root?.let(ComposeWindows::floating).orEmpty())) }
    }

    fun rereadIn(session: LayoutlibSession, handles: List<Handle>): List<Raw> =
        if (handles.isEmpty()) emptyList() else guarded { session.read { LazyListReflection.reread(handles) } }

    private fun LayoutlibSession.read(lists: () -> List<Raw>): List<Raw> {
        var raws = emptyList<Raw>()
        onSession { raws = lists() }
        return raws
    }

    private fun guarded(read: () -> List<Raw>): List<Raw> = try {
        read()
    } catch (e: Throwable) {
        warnOnce(e)
        emptyList()
    }
}
