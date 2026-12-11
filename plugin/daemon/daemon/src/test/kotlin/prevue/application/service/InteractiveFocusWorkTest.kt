package prevue.application.service

import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.ScreenSize
import prevue.application.domain.model.Work
import prevue.application.domain.model.WorkspaceState
import prevue.application.port.WorkspaceStore
import prevue.daemon.fake.Fixture
import prevue.daemon.fake.TestGraph
import prevue.daemon.fake.awaitBoardFilled
import prevue.infrastructure.store.InMemoryWorkspaceStore

class InteractiveFocusWorkTest {
    private val fx = Fixture()

    @AfterEach fun tearDown() = fx.close()

    private class Recording(private val inner: WorkspaceStore = InMemoryWorkspaceStore()) : WorkspaceStore by inner {
        val works = CopyOnWriteArrayList<Work?>()
        @Volatile var on = false
        override fun edit(f: (WorkspaceState) -> WorkspaceState): WorkspaceState = inner.edit(f).also { if (on) works += it.work }
    }

    private val store = Recording()

    private fun opened(): TestGraph =
        fx.graph(store = store).also { runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }; it.workspace.awaitBoardFilled() }

    private fun recordWorks(block: () -> Unit): List<Work?> {
        store.works.clear()
        store.on = true
        try { block() } finally { store.on = false }
        return store.works.toList()
    }

    @Test fun `이미 그린 카드로 interactive에 들어가면 Work Rendering을 켜지 않는다`() {
        val uc = opened()

        val works = recordWorks { runBlocking { uc.boards.focus(1, by = "test") } }

        assertFalse(works.any { it is Work.Rendering })
        assertTrue(uc.workspace.now.interactive)
        assertNotNull(uc.workspace.now.focusAttachedAt)
    }

    @Test fun `크기를 바꾸며 interactive에 들어가면 Work Rendering을 켠다`() {
        val uc = opened()

        val works = recordWorks { runBlocking { uc.boards.focus(1, by = "test", size = ScreenSize.Dp(320, 640)) } }

        assertTrue(works.any { it is Work.Rendering })
    }

    @Test fun `아직 그리지 않은 카드로 interactive에 들어가면 Work Rendering을 켠다`() {
        val uc = fx.graph(store = store)
        val fqn = "demo.CardsKt.Card1"

        val works = recordWorks { runBlocking { uc.tabs.openPreview(fqn, null, emptyMap(), "test") } }

        assertTrue(works.any { it is Work.Rendering })
        assertTrue(uc.workspace.now.interactive)
    }

    @Test fun `이미 그린 탭을 interactive로 복원하면 Work Rendering을 켜지 않는다`() {
        val uc = opened()
        val other = fx.previewFile("Other")
        runBlocking { uc.tabs.openPreview(other.path, null, emptyMap(), "test") }
        uc.workspace.awaitBoardFilled()

        val works = recordWorks { runBlocking { uc.tabs.openPreview("demo.CardsKt.Card1", null, emptyMap(), "test") } }

        assertEquals(0, works.count { it is Work.Rendering })
        assertTrue(uc.workspace.now.interactive)
    }
}
