package prevue.infrastructure.bindings

import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.withContext

public class Closer(private val log: (String) -> Unit) {
    private class Resource(val name: String, val close: suspend () -> Unit)
    private class Owned(val resources: List<Resource> = emptyList(), val closing: Boolean = false)

    private val owned = MutableStateFlow(Owned())

    public fun <T : AutoCloseable> own(resource: T): T = own(resource, { close() }, { close() })

    public fun <T : Any> own(resource: T, close: suspend T.() -> Unit, abandon: T.() -> Unit): T {
        val entry = Resource(resource.javaClass.simpleName) { resource.close() }
        val before = owned.getAndUpdate { if (it.closing) it else Owned(it.resources + entry) }
        if (!before.closing) return resource
        try { resource.abandon() } finally { error("닫는 중에는 자원을 받지 않는다") }
    }

    public suspend fun close(): Unit = withContext(NonCancellable) {
        val resources = owned.getAndUpdate { Owned(closing = true) }.resources
        val closed = resources.asReversed().mapNotNull { resource ->
            try { resource.close(); resource.name } catch (e: Throwable) { log("${resource.name} 정리 실패: $e"); null }
        }
        if (closed.isNotEmpty()) log("닫음: ${closed.joinToString(" → ")}")
    }
}
