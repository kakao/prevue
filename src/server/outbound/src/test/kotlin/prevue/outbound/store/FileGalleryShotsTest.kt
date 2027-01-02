package prevue.outbound.store

import prevue.domain.model.SourceId
import prevue.server.fake.testFile
import java.awt.image.BufferedImage
import java.io.File
import prevue.outbound.render.artifact
import java.nio.file.Files
import javax.imageio.ImageIO
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.PreviewSpec
import prevue.domain.model.RenderOutput
import prevue.server.fake.realDispatchers

class FileGalleryShotsTest {
    private val dir = Files.createTempDirectory("prevue-gallery").toFile()
    private val root = File(dir, "gallery")
    private var clock = 1_000L

    @AfterEach fun cleanup() { dir.deleteRecursively() }

    private fun store(maxBytes: Long = Long.MAX_VALUE) = FileGalleryShots(root, realDispatchers, maxBytes) { clock }

    private fun out(name: String, w: Int, h: Int, label: String? = null): RenderOutput {
        val png = File(dir, "$name-0.png").apply { ImageIO.write(BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB), "PNG", this) }
        val spec = PreviewSpec("demo.$name", name, emptyMap(), null, 0, paramLabel = label)
        return RenderOutput(true, spec, png.artifact(), null, w, h, 1, 1, "SUCCESS", null, null, false)
    }

    @Test fun `넓은 그림은 폭 600 으로 비율을 지켜 줄이고 좁은 그림은 키우지 않는다`() = runBlocking {
        val s = store()
        val wide = s.keep(SourceId("/r/A.kt"), 2, 0, out("A0", 1080, 2400))
        val narrow = s.keep(SourceId("/r/A.kt"), 2, 1, out("A1", 400, 800, "dark"))
        assertEquals(600 to 1333, wide.width to wide.height)
        assertEquals(600 to 1333, ImageIO.read(s.image(wide.id)?.testFile()).let { it.width to it.height })
        assertEquals(400 to 800, narrow.width to narrow.height)
        assertEquals("A1" to "dark", narrow.name to narrow.variant)
    }

    @Test fun `다시 띄워도 남은 그림과 이름 · 그린 시각을 읽는다`() = runBlocking {
        store().keep(SourceId("/r/A.kt"), 4, 0, out("A0", 100, 200))
        clock = 2_000L
        store().keep(SourceId("/r/A.kt"), 4, 2, out("A2", 100, 200))
        val kept = store().kept(SourceId("/r/A.kt"))!!
        assertEquals(emptyMap<Int, Long>(), kept.failedAt)
        assertEquals(4, kept.sheets)
        assertEquals(listOf(0 to 1_000L, 2 to 2_000L), kept.shots.map { it.index to it.drawnAt })
        assertTrue(store().image(kept.shots[1].id)!!.testFile().isFile)
        assertNull(store().kept(SourceId("/r/B.kt")))
    }

    @Test fun `장 수가 줄면 범위 밖 장을 지운다`() = runBlocking {
        val s = store()
        s.keep(SourceId("/r/A.kt"), 3, 2, out("A2", 100, 200))
        val first = s.keep(SourceId("/r/A.kt"), 1, 0, out("A0", 100, 200))
        assertEquals(listOf(0), s.kept(SourceId("/r/A.kt"))!!.shots.map { it.index })
        assertEquals(listOf("0.png", "shots.json"), s.image(first.id)!!.testFile().parentFile.list()!!.sorted())
    }

    @Test fun `상한을 넘으면 오래 쓴 파일부터 통째로 지운다`() = runBlocking {
        val s = store()
        s.keep(SourceId("/r/Old.kt"), 1, 0, out("Old", 300, 600))
        File(root.listFiles()!!.single(), "shots.json").setLastModified(1_000)
        val one = root.walk().filter { it.isFile }.sumOf { it.length() }
        val capped = store(maxBytes = one + one / 2)
        capped.keep(SourceId("/r/New.kt"), 1, 0, out("New", 300, 600))
        assertNull(capped.kept(SourceId("/r/Old.kt")))
        assertNotNull(capped.kept(SourceId("/r/New.kt")))
        assertTrue(root.walk().filter { it.isFile }.sumOf { it.length() } <= one + one / 2)
    }

    @Test fun `같은 장을 동시에 남겨도 온전한 그림 하나만 남는다`() = runBlocking {
        val s = store()
        val outs = (0 until 8).map { out("C$it", 1080, 2400) }
        outs.map { o -> async(Dispatchers.IO) { s.keep(SourceId("/r/C.kt"), 1, 0, o) } }.awaitAll()
        val shot = s.kept(SourceId("/r/C.kt"))!!.shots.single()
        assertEquals(600 to 1333, ImageIO.read(s.image(shot.id)?.testFile()).let { it.width to it.height })
        assertEquals(listOf("0.png", "shots.json"), s.image(shot.id)!!.testFile().parentFile.list()!!.sorted())
    }

    @Test fun `파일이 사라진 장은 남은 것으로 치지 않는다`() = runBlocking {
        val s = store()
        val shot = s.keep(SourceId("/r/A.kt"), 2, 0, out("A0", 100, 200))
        s.keep(SourceId("/r/A.kt"), 2, 1, out("A1", 100, 200))
        s.image(shot.id)!!.testFile().delete()
        assertEquals(listOf(1), s.kept(SourceId("/r/A.kt"))!!.shots.map { it.index })
        assertNull(s.image(shot.id))
    }

    @Test fun `못 그린 장도 시각과 함께 남고 그리면 지워지며 장 수가 바뀌면 옛 기록을 버린다`() = runBlocking {
        val s = store()
        s.keep(SourceId("/r/A.kt"), 4, 0, out("A0", 100, 200))
        clock = 2_000L
        s.fail(SourceId("/r/A.kt"), 4, 1)
        assertEquals(mapOf(1 to 2_000L), store().kept(SourceId("/r/A.kt"))!!.failedAt)
        s.keep(SourceId("/r/A.kt"), 4, 1, out("A1", 100, 200))
        assertEquals(emptyMap<Int, Long>(), s.kept(SourceId("/r/A.kt"))!!.failedAt)
        s.fail(SourceId("/r/A.kt"), 5, 2)
        val k = s.kept(SourceId("/r/A.kt"))!!
        assertEquals(5 to emptyList<Int>(), k.sheets to k.shots.map { it.index })
        assertEquals(setOf(2), k.failedAt.keys)
        assertEquals(listOf("shots.json"), root.listFiles()!!.single().list()!!.toList())
    }

    @Test fun `늦게 도착한 누락 응답이 같은 시각에 새로 시작한 장의 실패 기록을 지우지 않는다`() = runBlocking {
        val gallery = store()
        val file = SourceId("/r/A.kt")
        val first = gallery.fail(file, 3, 0)
        val second = gallery.fail(file, 3, 0)
        gallery.fail(file, 3, 1)
        gallery.keep(file, 3, 2, out("A2", 100, 200))
        first.forget()
        assertEquals(setOf(0, 1), store().kept(file)!!.failedAt.keys)
        second.forget()
        val kept = store().kept(file)!!
        assertEquals(setOf(1), kept.failedAt.keys)
        assertEquals(listOf(2), kept.shots.map { it.index })
    }

    @Test fun `빌드가 바뀌면 못 그린 기록을 잊고 그린 장은 남긴다`() = runBlocking {
        val s = store()
        s.keep(SourceId("/r/A.kt"), 2, 0, out("A0", 100, 200))
        s.fail(SourceId("/r/A.kt"), 2, 1)
        s.forgetFailures()
        val k = store().kept(SourceId("/r/A.kt"))!!
        assertEquals(listOf(0) to emptyMap<Int, Long>(), k.shots.map { it.index } to k.failedAt)
    }

    @Test fun `모르는 id 는 그림이 없다`() {
        assertNull(store().image("nope-0"))
        assertNull(store().image("../x"))
    }
}
