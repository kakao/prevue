package prevue.outbound.compile

import java.io.File
import java.nio.file.Files
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class KeptOverlayTest {
    private val dir = Files.createTempDirectory("kept").toFile()
    private val ui = File(dir, "core/ui/src/main/kotlin")
    private val feature = File(dir, "feature/src/main/kotlin")
    private val card = File(ui, "Card.kt").path
    private val screen = File(feature, "Screen.kt").path

    @AfterEach fun tearDown() { dir.deleteRecursively() }

    private fun kept(at: Long = 500, vararg sources: Pair<String, String>) = KeptModule(sources.toMap(), at, 3, mapOf("ui-1.kotlin_module" to listOf(card)), "args")

    private val overlay = KeptOverlay("tc", mapOf(":core:ui" to kept(500, card to "a"), ":feature" to kept(500, screen to "b")))

    private val hashes = mutableMapOf(card to "a", screen to "b")
    private val now = mutableMapOf(
        ":core:ui" to KeptOverlay.Now(400, "args", listOf(ui)),
        ":feature" to KeptOverlay.Now(400, "args", listOf(feature)),
    )

    private fun judge(toolchain: String = "tc") = overlay.judge(toolchain, now::get, hashes::get)

    @Test fun `컴파일한 그대로면 모두 이어 쓴다`() {
        val v = judge() as KeptOverlay.Verdict.Keep
        assertEquals(setOf(":core:ui", ":feature"), v.modules.keys)
        assertTrue(v.rebuilt.isEmpty())
    }

    @Test fun `컴파일한 뒤 소스가 바뀌었으면 모듈 하나만이 아니라 전부 버린다 — 다른 모듈이 그 클래스로 컴파일됐다`() {
        hashes[screen] = "c"
        assertTrue(judge() is KeptOverlay.Verdict.Wipe)
    }

    @Test fun `컴파일 없이 바뀐 소스 · 지운 소스 · 소스 루트 밖의 복사본은 전부 버린다`() {
        hashes[card] = "d"
        assertTrue(judge() is KeptOverlay.Verdict.Wipe)
        hashes.remove(card)
        assertTrue(judge() is KeptOverlay.Verdict.Wipe)
        hashes[card] = "a"
        now[":core:ui"] = KeptOverlay.Now(400, "args", listOf(feature))
        assertTrue(judge() is KeptOverlay.Verdict.Wipe)
    }

    @Test fun `컴파일러 · 인자 · 산출물 시각을 모르면 전부 버린다`() {
        assertTrue(judge("other") is KeptOverlay.Verdict.Wipe)
        now[":feature"] = KeptOverlay.Now(400, "changed", listOf(feature))
        assertTrue(judge() is KeptOverlay.Verdict.Wipe)
        now[":feature"] = KeptOverlay.Now(null, "args", listOf(feature))
        assertTrue(judge() is KeptOverlay.Verdict.Wipe)
        now.remove(":feature")
        assertTrue(judge() is KeptOverlay.Verdict.Wipe)
    }

    @Test fun `Gradle이 그 뒤에 다시 빌드한 모듈만 버린다`() {
        now[":feature"] = KeptOverlay.Now(600, "args", listOf(feature))
        val v = judge() as KeptOverlay.Verdict.Keep
        assertEquals(setOf(":core:ui"), v.modules.keys)
        assertEquals(listOf(":feature"), v.rebuilt)
    }

    @Test fun `남긴 기록을 그대로 읽고 다른 형식이나 깨진 기록은 없는 것으로 본다`() {
        val f = File(dir, "o.modules/kept.json")
        overlay.save(f)
        val back = KeptOverlay.read(f)!!
        assertEquals("tc", back.toolchain)
        assertEquals(mapOf(card to "a"), back.modules.getValue(":core:ui").sources)
        assertEquals(listOf(card), back.modules.getValue(":core:ui").indexes["ui-1.kotlin_module"])
        assertEquals(3, back.modules.getValue(":core:ui").next)
        f.writeText(f.readText().replace("\"format\":2", "\"format\":1"))
        assertNull(KeptOverlay.read(f))
        f.writeText("{")
        assertNull(KeptOverlay.read(f))
    }
}
