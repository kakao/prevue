package prevue.infrastructure.render

import prevue.infrastructure.bindings.SystemClocks
import java.awt.Color
import java.awt.image.BufferedImage
import java.nio.file.Path
import javax.imageio.ImageIO
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import prevue.infrastructure.json.Json
import prevue.daemon.fake.realDispatchers

class RenderArtifactStoreTest {
    @TempDir lateinit var directory: Path

    private fun image(color: Color, width: Int = 8, height: Int = 8) = BufferedImage(width, height, BufferedImage.TYPE_INT_RGB).apply {
        createGraphics().let { g -> try { g.color = color; g.fillRect(0, 0, width, height) } finally { g.dispose() } }
    }

    @Test fun `같은 프리뷰의 마지막 이미지와 트리가 남고 완료 뒤 읽을 수 있다`() = runBlocking {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers).closing { store ->
            store.write("card", image(Color.RED), mapOf("revision" to 1), false)
            store.write("card", image(Color.BLUE), mapOf("revision" to 2), false).await()
            store.awaitWrites()
            assertEquals(Color.BLUE.rgb, ImageIO.read(store.imageFile("card")).getRGB(0, 0))
            assertEquals(2, ((Json.parse(store.treeFile("card").readText()) as Map<*, *>)["revision"] as Number).toInt())
            assertFalse(directory.toFile().listFiles().orEmpty().any { it.name.endsWith(".tmp") })
        }
    }

    @Test fun `보호한 산출물은 상한을 넘어도 남는다`() = runBlocking {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers).closing { store ->
            store.maxBytes = 0
            store.protect { setOf("keep") }
            store.write("keep", image(Color.RED), emptyMap(), false).await()
            store.write("drop", image(Color.BLUE), emptyMap(), false).await()
            assertTrue(store.imageFile("keep").isFile)
            assertTrue(store.treeFile("keep").isFile)
            assertFalse(store.imageFile("drop").exists())
            assertFalse(store.treeFile("drop").exists())
        }
    }

    @Test fun `쓰기 실패를 완료 대기에서 전달한다`() = runBlocking<Unit> {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers).closing { store ->
            store.imageFile("broken").mkdirs()
            assertThrows(Exception::class.java) {
                runBlocking { store.write("broken", image(Color.RED), emptyMap(), false).await() }
            }
        }
    }

    @Test fun `성공 뒤 실패도 같은 줄에서 처리하여 이전 그림을 남기지 않는다`() = runBlocking {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers).closing { store ->
            store.write("card", image(Color.RED), emptyMap(), false)
            store.write("card", null, mapOf("failure" to "EXCEPTION"), true).await()
            assertFalse(store.imageFile("card").exists())
            assertEquals("EXCEPTION", (Json.parse(store.treeFile("card").readText()) as Map<*, *>)["failure"])
        }
    }

    @Test fun `쓰기 단계를 쓰기의 결과로 돌려준다`() = runBlocking {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers).closing { store ->
            val phases = store.write("card", image(Color.RED), emptyMap(), false).await()
            assertEquals(setOf("writeQueueMs", "pngMs", "thumbMs", "jsonMs", "pruneMs"), phases.keys)
        }
    }

    @Test fun `닫으면 남은 쓰기를 마치고 그 뒤의 쓰기는 받지 않는다`() {
        val store = RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers)
        val pending = (0 until 6).map { store.write("card$it", image(Color.RED), mapOf("i" to it), false) }
        runBlocking { store.close() }
        assertTrue(pending.all { it.isCompleted })
        assertTrue((0 until 6).all { store.imageFile("card$it").isFile && store.treeFile("card$it").isFile })
        assertThrows(Exception::class.java) { store.write("late", image(Color.RED), emptyMap(), false) }
    }

    // NFR-10.
    @Test fun `산출물 상한 기본은 64MB다`() {
        assertEquals(64, outMaxMb(null))
        assertEquals(8, outMaxMb("8"))
    }

    @Test fun `720px보다 넓은 그림은 폭 720 축소 그림을 함께 쓰고 좁아지면 지운다`() = runBlocking {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers).closing { store ->
            store.write("card", image(Color.RED, 1440, 3000), emptyMap(), false).await()
            val thumb = ImageIO.read(store.thumbFile("card"))
            assertEquals(720, thumb.width)
            assertEquals(1500, thumb.height)
            assertEquals(Color.RED.rgb, thumb.getRGB(360, 750))
            store.write("card", image(Color.BLUE, 600, 900), emptyMap(), false).await()
            assertFalse(store.thumbFile("card").exists())
        }
    }

    @Test fun `실패하면 축소 그림도 지운다`() = runBlocking {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers).closing { store ->
            store.write("card", image(Color.RED, 1000, 1000), emptyMap(), false).await()
            store.write("card", null, mapOf("failure" to "EXCEPTION"), true).await()
            assertFalse(store.thumbFile("card").exists())
        }
    }

    @Test fun `그림을 옮겨 쓰면 축소 그림도 옮긴다`() = runBlocking {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers).closing { store ->
            store.write("from", image(Color.RED, 1000, 1000), emptyMap(), false).await()
            store.copyImage("from", "to").await()
            assertEquals(720, ImageIO.read(store.thumbFile("to")).width)
            store.write("small", image(Color.BLUE), emptyMap(), false).await()
            store.copyImage("small", "to").await()
            assertFalse(store.thumbFile("to").exists())
        }
    }

    @Test fun `보호한 프리뷰의 축소 그림은 원본과 함께 남는다`() = runBlocking {
        RenderArtifactStore(SystemClocks.monotonic, directory.toFile(), realDispatchers).closing { store ->
            store.maxBytes = 0
            store.protect { setOf("keep") }
            store.write("keep", image(Color.RED, 1000, 1000), emptyMap(), false).await()
            store.write("drop", image(Color.BLUE, 1000, 1000), emptyMap(), false).await()
            assertTrue(store.thumbFile("keep").isFile)
            assertFalse(store.thumbFile("drop").exists())
        }
    }
}
