package prevue.infrastructure.bindings

import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.yield
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class CloserTest {
    private class Named(private val name: String, private val events: MutableList<String>, private val fails: Boolean = false) : AutoCloseable {
        override fun close() { events += name; if (fails) error("$name 실패") }
    }

    private class Compiler(events: MutableList<String>) : AutoCloseable by Named("compiler", events)
    private class Engine(events: MutableList<String>) : AutoCloseable by Named("engine", events)

    @Test fun `등록 역순으로 한 번만 닫고 닫은 차례를 남긴다`() = runTest {
        val events = CopyOnWriteArrayList<String>()
        val logs = CopyOnWriteArrayList<String>()
        val closer = Closer { logs += it }
        closer.own(Compiler(events))
        closer.own(Engine(events))
        closer.close()
        closer.close()
        assertEquals(listOf("engine", "compiler"), events)
        assertEquals(listOf("닫음: Engine → Compiler"), logs)
    }

    @Test fun `하나가 실패해도 나머지를 닫는다`() = runTest {
        val events = CopyOnWriteArrayList<String>()
        val logs = CopyOnWriteArrayList<String>()
        val closer = Closer { logs += it }
        closer.own(Compiler(events))
        closer.own(Named("engine", events, fails = true))
        closer.close()
        assertEquals(listOf("engine", "compiler"), events)
        assertEquals(listOf("Named 정리 실패: java.lang.IllegalStateException: engine 실패", "닫음: Compiler"), logs)
    }

    @Test fun `닫은 뒤에 받은 자원은 바로 닫고 거절한다`() = runTest {
        val events = CopyOnWriteArrayList<String>()
        val closer = Closer {}
        closer.close()
        assertThrows(IllegalStateException::class.java) { closer.own(Compiler(events)) }
        assertEquals(listOf("compiler"), events)
    }

    @Test fun `기다리는 닫기를 끝까지 기다린 뒤 다음 자원을 닫는다`() = runTest {
        val events = CopyOnWriteArrayList<String>()
        val closer = Closer {}
        closer.own(Compiler(events))
        closer.own(Any(), { yield(); events += "engine" }, { events += "abandoned" })
        closer.close()
        assertEquals(listOf("engine", "compiler"), events)
    }

    @Test fun `부른 쪽이 취소돼도 기다리는 닫기를 마친다`() = runBlocking<Unit> {
        val events = CopyOnWriteArrayList<String>()
        val release = CompletableDeferred<Unit>()
        val closer = Closer {}
        closer.own(Any(), { release.await(); events += "engine" }, { events += "abandoned" })
        val closing = async(Dispatchers.Default, CoroutineStart.UNDISPATCHED) { closer.close() }
        closing.cancel()
        release.complete(Unit)
        closing.join()
        assertEquals(listOf("engine"), events)
    }

    @Test fun `닫은 뒤에 받은 기다리는 자원은 버리고 거절한다`() = runTest {
        val events = CopyOnWriteArrayList<String>()
        val closer = Closer {}
        closer.close()
        assertThrows(IllegalStateException::class.java) { closer.own(Any(), { events += "engine" }, { events += "abandoned" }) }
        assertEquals(listOf("abandoned"), events)
    }
}
