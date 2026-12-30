package prevue.infrastructure.render

import java.lang.reflect.Method

// 외부: Compose 는 새 창의 컴포지션에 LocalInspectionTables 를 비워 제공해, 그 안의 서브컴포지션이 ui-tooling 의 기록에 오르지 않는다
internal class HiddenCompositions(private val loader: ClassLoader?) {
    private val groupsOf = opened(runtime("tooling.CompositionData"), "getCompositionGroups")
    private val slotsOf = opened(runtime("tooling.CompositionGroup"), "getData")
    private val remembered = runtime("RememberObserverHolder")
    private val wrapped = opened(remembered, "getWrapped")
    private val contexts = COMPOSERS.mapNotNull(::composer).map(::ChildContext).ifEmpty { error("no known composer: $COMPOSERS") }

    fun joinedTo(listed: Set<*>): Set<*> {
        val all = LinkedHashSet(listed)
        val unread = ArrayDeque(listed.filterNotNull())
        while (unread.isNotEmpty()) childrenOf(unread.removeFirst()).filterTo(unread, all::add)
        return all
    }

    private fun childrenOf(composition: Any): List<Any> = buildList {
        fun walk(group: Any) {
            for (slot in slotsOf.invoke(group) as Iterable<*>) addAll(composedFrom(slot ?: continue))
            (groupsOf.invoke(group) as Iterable<*>).forEach { walk(it!!) }
        }
        (groupsOf.invoke(composition) as Iterable<*>).forEach { walk(it!!) }
    }

    private fun composedFrom(slot: Any): List<Any> {
        val held = if (remembered.isInstance(slot)) wrapped.invoke(slot) else slot
        return contexts.firstOrNull { it.holder.isInstance(held) }?.compositions(held).orEmpty()
    }

    private class ChildContext(composer: Class<*>) {
        val holder: Class<*> = Class.forName("${composer.name}\$CompositionContextHolder", false, composer.classLoader)
        private val context = opened(holder, "getRef")
        private val composers = opened(context.returnType, "getComposers")
        private val composition = opened(composer, "getCompositionData")

        fun compositions(held: Any): List<Any> = iterable(composers.invoke(context.invoke(held))).map { composition.invoke(it) }

        // 외부: Compose 1.11 부터 GapComposer 는 자식 컴포저를 Iterable 이 아닌 ScatterSet 에 담는다
        private fun iterable(composers: Any): List<Any?> =
            (composers as? Iterable<*> ?: opened(composers.javaClass, "asSet").invoke(composers) as Iterable<*>).toList()
    }

    private fun runtime(name: String): Class<*> = Class.forName("$RUNTIME.$name", false, loader)

    private fun composer(name: String): Class<*>? = try {
        runtime(name)
    } catch (_: ClassNotFoundException) {
        null
    }

    private companion object {
        const val RUNTIME = "androidx.compose.runtime"
        val COMPOSERS = listOf("ComposerImpl", "GapComposer", "LinkComposer")

        fun opened(type: Class<*>, getter: String): Method = type.getMethod(getter).also { it.trySetAccessible() }
    }
}
