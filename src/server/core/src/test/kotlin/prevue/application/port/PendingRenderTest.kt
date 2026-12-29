package prevue.application.port

import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.RenderArtifact
import prevue.application.domain.model.RenderOutput

class PendingRenderTest {
    private val drawn = RenderOutput(
        true, PreviewSpec("demo.CardKt.Card", "card", emptyMap(), null, 0), null, null, 10, 20, 1, 2, "SUCCESS", null, null, false,
        phases = mapOf("buildMs" to 3L),
    )
    private val image = RenderArtifact("/o/card-0.png", "card-0.png")
    private val thumbnail = RenderArtifact("/o/card-0.thumb.png", "card-0.thumb.png")
    private val tree = RenderArtifact("/o/card-0.viewinfo.json", "card-0.viewinfo.json")

    @Test fun `저장이 끝나야 경로와 저장 시간이 나온다`() = runBlocking {
        val gate = CompletableDeferred<Unit>()
        val pending = PendingRender(drawn) { gate.await(); RenderFiles(image, tree, thumbnail, mapOf("pngMs" to 4L)) }
        val waiting = async(start = CoroutineStart.UNDISPATCHED) { pending.written() }

        assertFalse(waiting.isCompleted)
        assertEquals(10 to 20, pending.out.width to pending.out.height)
        assertNull(pending.out.image)
        assertNull(pending.out.thumbnail)
        assertNull(pending.out.tree)

        gate.complete(Unit)
        val expected = drawn.copy(image = image, tree = tree, thumbnail = thumbnail, phases = mapOf("buildMs" to 3L, "pngMs" to 4L))
        assertEquals(expected, waiting.await())
        assertEquals(expected, pending.written(), "같은 결과를 두 번 기다리면 같은 값이다")
    }

    @Test fun `저장 중에 고친 값은 저장이 끝난 결과에 남는다`() = runBlocking {
        val written = PendingRender(drawn) { RenderFiles(image, tree) }.changed { it.copy(warnings = listOf("w")) }.written()
        assertEquals(listOf("w"), written.warnings)
        assertEquals(image, written.image)
    }

    @Test fun `저장 실패는 기다린 쪽이 받는다`() {
        val pending = PendingRender(drawn) { throw IOException("디스크 가득") }
        assertEquals("디스크 가득", assertThrows<IOException> { runBlocking { pending.written() } }.message)
    }

    @Test fun `저장 전 결과에는 경로를 실을 수 없다`() {
        assertThrows<IllegalArgumentException> { PendingRender(drawn.copy(image = image)) { RenderFiles(image, tree) } }
        assertThrows<IllegalArgumentException> { PendingRender(drawn.copy(tree = tree)) { RenderFiles(image, tree) } }
    }
}
