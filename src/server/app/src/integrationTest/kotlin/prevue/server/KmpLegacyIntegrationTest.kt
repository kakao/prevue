package prevue.server

import prevue.server.fake.observedSource
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIf
import prevue.domain.model.PreviewSpec
import prevue.outbound.bindings.SystemClocks
import prevue.outbound.dump.ClasspathSpec
import prevue.outbound.render.RenderEngine
import prevue.outbound.source.sourceFingerprint
import prevue.server.fake.realDispatchers

@EnabledIf("prevue.server.KmpLegacyIntegrationTest#available")
class KmpLegacyIntegrationTest {
    @Test fun `옛 모양 KMP 모듈 파일로 warmup한 덤프에 그 모듈의 Kotlin 산출물이 있고 프리뷰가 그려진다`() = runBlocking {
        val json = PearlFixture.warmupJson(KmpLegacyFixture.badge, resourcesFrom = ":app")
        val home = PearlFixture.dumpOf(json)
        val app = PearlFixture.dumpOf(json, "resourcesClasspath")
        assertEquals(KmpLegacyFixture.LIB, home.project)
        val badge = KmpLegacyFixture.badge
        val own = home.layout.prepared.single { badge.canonicalPath in it.sources }
        assertEquals(badge.sourceFingerprint(), own.sources.getValue(badge.canonicalPath))
        val kotlinOut = "kotlin-classes/${home.variant}"
        assertTrue(home.projectClassPath.any { it.endsWith(kotlinOut) }, "${home.variant} 덤프의 자기 클래스 — ${home.projectClassPath}")
        val out = Files.createTempDirectory("prevue-kmp-legacy").toFile()
        try {
            val (spec, _) = ClasspathSpec.forRender(home, app, File(out, "overlay"))
            RenderEngine(SystemClocks.monotonic, spec, PearlFixture.layoutlib()!!, out, realDispatchers).closing { engine ->
                val preview = PreviewSpec(KmpLegacyFixture.PREVIEW, "tier-badge", mapOf("showBackground" to "true"), KmpLegacyFixture.badge.observedSource().id, 0)
                val shot = engine.showAside(preview, tree = false).out
                assertTrue(shot.ok, shot.message?.text)
            }
        } finally {
            out.deleteRecursively()
        }
    }

    @Test fun `앱과 플레이버가 다른 옛 모양 라이브러리는 앱 덤프가 앱이 고른 플레이버의 소스 세트를 감시한다`() {
        val app = PearlFixture.dumpOf(PearlFixture.warmupJson(KmpLegacyFixture.app, variant = "devDebug"))
        val roots = app.kmpSourceRoots[KmpLegacyFixture.LIB].orEmpty().map { File(it).canonicalFile }
        assertTrue(KmpLegacyFixture.paidRoot.canonicalFile in roots, "${KmpLegacyFixture.LIB} 감시 루트 — $roots")
        val tier = File(KmpLegacyFixture.paidRoot, "com/example/legacy/lib/Tier.kt")
        val paid = app.layout.prepared.single { tier.canonicalPath in it.sources }
        assertEquals(tier.sourceFingerprint(), paid.sources.getValue(tier.canonicalPath))
        assertTrue(paid.sources.keys.none { "/androidFree/" in it })
        val sets = roots.map { it.relativeTo(KmpLegacyFixture.libSrc.canonicalFile).path.substringBefore('/') }
        assertTrue(sets.none { "free" in it.lowercase() }, "앱이 고르지 않은 free 소스 세트를 감시한다 — $sets")
    }

    companion object {
        @JvmStatic fun available() = KmpLegacyFixture.available()
    }
}
