package prevue.infrastructure.render

import java.awt.image.BufferedImage
import java.nio.file.Path
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import prevue.application.domain.model.FailureKind
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.RenderOutput
import prevue.application.domain.model.Verbatim
import prevue.infrastructure.bindings.SystemClocks
import prevue.server.fake.dispatchersOn

class PendingWriteTest {
    @TempDir lateinit var directory: Path
    private val preview = PreviewSpec("demo.CardKt.Preview", "card", emptyMap(), null, 0)

    @Test fun `옮겨 쓰기는 저장을 기다리지 않고 돌아오고 끝난 뒤에 경로와 시간을 낸다`() = runTest {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), dispatchersOn(StandardTestDispatcher(testScheduler))).closing { store ->
            store.write("card", BufferedImage(1000, 1000, BufferedImage.TYPE_INT_RGB), emptyMap(), false)
            val out = RenderOutput(true, preview, null, null, 1000, 1000, 1, 1, "SUCCESS", null, null, false, phases = mapOf("buildMs" to 1L))
            val pending = store.copyImage(out, "card@fold8")
            val waiting = async(start = CoroutineStart.UNDISPATCHED) { pending.written() }

            assertFalse(waiting.isCompleted)
            assertFalse(store.imageFile("card@fold8").exists())
            assertNull(pending.out.image)
            assertNull(pending.out.thumbnail)

            val written = waiting.await()
            assertEquals("card@fold8", written.preview.previewId)
            assertEquals(store.imageFile("card@fold8").artifact(), written.image)
            assertEquals(store.thumbFile("card@fold8").artifact(), written.thumbnail)
            assertNull(written.tree)
            assertTrue(store.imageFile("card@fold8").isFile && store.thumbFile("card@fold8").isFile)
            assertEquals(setOf("writeQueueMs", "copyMs"), written.phases.keys)
        }
    }

    @Test fun `실패 결과의 트리 경로도 저장이 끝난 뒤에 낸다`() = runTest {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), dispatchersOn(StandardTestDispatcher(testScheduler))).closing { store ->
            val outputs = RenderOutputs(SystemClocks.monotonic, store, DeviceChromePainter(TimeGlyphs.ios))
            val pending = outputs.failed(preview, FailureKind.EXCEPTION, Verbatim("actual"), RenderTiming.failedBeforeRender(true))

            assertEquals(FailureKind.EXCEPTION, pending.out.failure)
            assertNull(pending.out.tree)
            assertFalse(store.treeFile("card").exists())

            val written = pending.written()
            assertNull(written.image)
            assertEquals(store.treeFile("card").artifact(), written.tree)
            assertTrue(store.treeFile("card").isFile)
            assertEquals(setOf("writeQueueMs", "pngMs", "thumbMs", "jsonMs", "pruneMs"), written.phases.keys)
        }
    }
}
