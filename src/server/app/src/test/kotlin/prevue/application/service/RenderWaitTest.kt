package prevue.application.service

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.Board
import prevue.domain.model.PreviewSpec
import prevue.domain.model.WaitResult
import prevue.infrastructure.store.InMemoryWorkspaceStore
import prevue.server.fake.Fixture
import prevue.server.fake.observedSource

@OptIn(ExperimentalCoroutinesApi::class)
class RenderWaitTest {
    private val fixture = Fixture()
    private val store = InMemoryWorkspaceStore()
    private val source = fixture.file.observedSource().id
    private val preview = PreviewSpec("demo.Card", "Card", emptyMap(), source, 0)

    @AfterEach fun down() = fixture.close()

    @Test fun `컴파일이 30ms 걸리면 보드는 남은 20ms만 기다린다`() = runTest {
        val graph = fixture.graph(store = store, monotonic = { testScheduler.currentTime * 1_000_000 })
        val board = Board.open(graph.sourceFiles.source(source), listOf(preview), 0)
        val waiting = async { graph.renderWait.awaitRender(listOf(fixture.file.path), 50) }
        advanceTimeBy(30)
        graph.workspace.exclusive {
            it.openBoard(board)
            it.markCompiled(mapOf(source to fixture.file.lastModified()))
        }
        advanceTimeBy(19)
        runCurrent()
        assertFalse(waiting.isCompleted)
        advanceTimeBy(1)
        runCurrent()
        assertTrue(waiting.isCompleted)
        val answer = waiting.await() as WaitResult.TimedOut
        assertEquals(50L, answer.waitedMs)
        assertEquals(board.view(), answer.board)
    }

    @Test fun `상태 조회는 대기를 시작하지 않고 컴파일과 보드 대기는 취소하면 구독을 푼다`() = runTest {
        val graph = fixture.graph(store = store, scope = backgroundScope, monotonic = { testScheduler.currentTime * 1_000_000 })
        runCurrent()
        val subscribers = (store.state as MutableStateFlow<*>).subscriptionCount
        val baseline = subscribers.value
        val compiling = async { graph.renderWait.awaitRender(listOf(fixture.file.path), 500) }
        runCurrent()
        assertEquals(baseline + 1, subscribers.value)
        compiling.cancelAndJoin()
        assertEquals(baseline, subscribers.value)

        val board = Board.open(graph.sourceFiles.source(source), listOf(preview), 0)
        store.edit { it.copy(board = board) }
        val drawing = async { graph.renderWait.awaitBoard(500) }
        runCurrent()
        assertEquals(baseline + 1, subscribers.value)
        assertEquals(board.view(), graph.status.read().board)
        assertEquals(baseline + 1, subscribers.value)
        drawing.cancelAndJoin()
        assertEquals(baseline, subscribers.value)
        assertEquals(0L, testScheduler.currentTime)
    }

    @Test fun `단일 그림과 조작 중인 보드는 열자마자 답한다`() = runTest {
        val graph = fixture.graph(store = store)
        store.edit { it.copy(current = preview) }
        assertEquals(RenderWait.BoardWait.Immediate, graph.renderWait.awaitBoard(500))
        val board = Board.open(graph.sourceFiles.source(source), listOf(preview), 0)
        store.edit { it.copy(board = board, interactive = true) }
        assertEquals(RenderWait.BoardWait.Immediate, graph.renderWait.awaitBoard(500))
        assertEquals(0L, testScheduler.currentTime)
    }
}
