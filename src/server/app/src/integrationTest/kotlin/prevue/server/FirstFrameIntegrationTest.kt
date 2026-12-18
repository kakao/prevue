package prevue.server

import java.io.File
import java.nio.file.Files
import javax.imageio.ImageIO
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIf
import prevue.server.fake.realDispatchers
import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.RenderEngine
import prevue.infrastructure.render.toBitmap
import prevue.infrastructure.source.SourcePreviewRepository

@EnabledIf("prevue.server.FirstFrameIntegrationTest#available")
class FirstFrameIntegrationTest {
    @Test fun `공유 로더로 다른 프리뷰를 먼저 그린 뒤에도 선택 알약 첫 그림이 단독 로더와 같다`() = runBlocking {
        val out = Files.createTempDirectory("prevue-first-frame").toFile()
        try {
            val (home, app) = PearlFixture.warmup()
            val (spec, onApp) = ClasspathSpec.forRender(home, app, File(out, "overlay"))
            assertTrue(onApp, "앱 덤프가 :core:ui를 담지 않는다")
            val previews = SourcePreviewRepository(spec.classPath)
            val cardSpec = previews.inFile(PearlFixture.card).first()
            val pillSpec = previews.inFile(File(PearlFixture.card.parentFile, "PillNavBar.kt")).single()

            RenderEngine(SystemClocks.monotonic, spec, PearlFixture.layoutlib()!!, out, realDispatchers).closing { engine ->
                val first = engine.written(engine.show(cardSpec, ownLoader = false))
                assertTrue(first.ok, first.message?.text)

                val shared = engine.written(engine.show(pillSpec, ownLoader = false))
                assertTrue(shared.ok, shared.message?.text)

                val isolated = engine.written(engine.show(pillSpec, ownLoader = true))
                assertTrue(isolated.ok, isolated.message?.text)

                val sharedBitmap = ImageIO.read(shared.image?.asFile()).toBitmap()
                val isolatedBitmap = ImageIO.read(isolated.image?.asFile()).toBitmap()
                assertTrue(
                    sharedBitmap.width == isolatedBitmap.width &&
                        sharedBitmap.height == isolatedBitmap.height &&
                        sharedBitmap.pixels.contentEquals(isolatedBitmap.pixels),
                    "공유 로더를 재사용한 첫 그림이 단독 로더의 첫 그림과 다르다",
                )
            }
        } finally {
            out.deleteRecursively()
        }
    }

    companion object {
        @JvmStatic fun available(): Boolean = PearlFixture.available()
    }
}
