package prevue.application.service

import prevue.server.fake.observedSource
import kotlinx.coroutines.CancellationException
import prevue.application.port.PreviewRepository
import prevue.outbound.source.SourcePreviewRepository
import app.cash.turbine.test
import java.io.File
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import prevue.server.fake.Fixture
import prevue.inbound.http.controller.browser.previewFilesJson
import prevue.inbound.http.controller.http.mapper.toJson
import prevue.domain.model.ComposableOrigin
import prevue.domain.model.Pointed
import prevue.domain.model.SourceChange
import prevue.domain.model.WorkspaceEvent

class PreviewCatalogTest {
    private val fx = Fixture(previews = 2)
    private val uc = fx.graph()

    @AfterEach fun tearDown() = fx.close()

    private fun filesChanged() = uc.workspace.events.filter { it == WorkspaceEvent.PreviewFilesChanged }
    private fun names() = uc.catalog.list()!!.map { it.file.name }.sorted()
    private fun change(changed: List<File> = emptyList(), created: List<File> = emptyList(), deleted: List<File> = emptyList()) =
        runBlocking { uc.watchers.indexPreviewFiles(SourceChange(changed.map(File::observedSource), 0, 0, 0, created.map(File::observedSource), deleted.map(File::observedSource))) }

    private fun failingOutline(cause: Throwable) = object : PreviewRepository by SourcePreviewRepository(fx.spec.classPath) {
        override fun outline(text: String, functions: Collection<String>): Nothing = throw cause
    }

    @Test fun `첫 색인 실패를 알리고 이후의 파일 변경으로 실패가 지워지지 않는다`() = runBlocking {
        val failure = IllegalStateException("broken")
        val graph = fx.graph(previews = failingOutline(failure))
        graph.workspace.events.filter { it == WorkspaceEvent.PreviewFilesChanged }.test {
            assertSame(failure, runCatching { graph.watchers.indexPreviewFiles() }.exceptionOrNull())
            awaitItem()
            assertEquals(PreviewCatalog.Listing(null, failed = true), graph.catalog.listing())
            val other = fx.previewFile("Other").apply { writeText("package demo") }
            graph.watchers.indexPreviewFiles(SourceChange(listOf(other.observedSource()), 0, 0, 0))
            assertEquals(PreviewCatalog.Listing(null, failed = true), graph.catalog.listing())
            expectNoEvents()
        }
    }

    @Test fun `종료로 취소된 색인은 실패를 알리지 않는다`() = runBlocking {
        val cancellation = CancellationException()
        val graph = fx.graph(previews = failingOutline(cancellation))
        graph.workspace.events.filter { it == WorkspaceEvent.PreviewFilesChanged }.test {
            assertSame(cancellation, runCatching { graph.watchers.indexPreviewFiles() }.exceptionOrNull())
            assertEquals(PreviewCatalog.Listing(null, failed = false), graph.catalog.listing())
            expectNoEvents()
        }
    }

    @Test fun `처음 훑으면 프리뷰가 있는 파일만 함수와 함께 실린다`() {
        assertNull(uc.catalog.list())
        fx.libFile
        runBlocking {
            filesChanged().test {
                uc.watchers.indexPreviewFiles()
                awaitItem()
            }
        }
        val files = uc.catalog.list()!!
        assertEquals(listOf("Cards.kt"), files.map { it.file.name })
        assertEquals(listOf("Card0", "Card1"), files.single().functions)
        assertEquals(":app", files.single().file.module)
    }

    @Test fun `새 파일 · 프리뷰 변화 · 삭제는 알리고 mtime만 바뀐 저장은 조용하다`() {
        runBlocking {
            filesChanged().test {
                uc.watchers.indexPreviewFiles()
                awaitItem()

                val other = fx.previewFile("Other")
                change(created = listOf(other))
                assertEquals(listOf("Cards.kt", "Other.kt"), names())
                awaitItem()

                fx.file.setLastModified(fx.file.lastModified() + 2_000)
                change(changed = listOf(fx.file))
                expectNoEvents()

                fx.file.appendText("@Preview\nfun Card9() {}\n")
                change(changed = listOf(fx.file))
                assertEquals(listOf("Card0", "Card1", "Card9"), uc.catalog.list()!!.first { it.file.name == "Cards.kt" }.functions)
                awaitItem()

                other.delete()
                change(deleted = listOf(other))
                assertEquals(listOf("Cards.kt"), names())
                awaitItem()
            }
        }
    }

    private fun calls(name: String) = uc.catalog.list()!!.single { it.file.name == name }.calls

    private fun screens() = File(fx.srcRoot, "demo/Screens.kt").apply {
        writeText("""
            package demo
            @Composable fun Banner() { Text("x") }
            @Preview @Composable fun ScreenPreview() { AppTheme { Banner(); Chip(); Text("y") } }
        """.trimIndent())
    }

    private fun lib(name: String, text: String) = File(fx.libRoot, "lib/$name.kt").apply { parentFile.mkdirs(); writeText("package lib\n$text") }

    @Test fun `Preview 본문이 직접 부른 이름은 프로젝트에 정의가 있는 것만 싣고, 정의는 파일이 아닌 모듈을 단다`() {
        runBlocking { uc.watchers.indexPreviewFiles() }
        change(created = listOf(screens(), lib("Chips", "@Composable fun Chip() {}\n")))
        assertEquals(mapOf("ScreenPreview" to listOf("Banner", "Chip")), calls("Screens.kt"))
        val defs = uc.catalog.index()!!.composables
        assertEquals(":app", defs.getValue("Banner").single().file.module)
        assertEquals(":lib", defs.getValue("Chip").single().file.module)
        assertEquals(listOf("Banner", "Chip", "ScreenPreview"), defs.keys.sorted())
    }

    @Test fun `안쪽 정의는 출처 칩용으로만 모듈을 달고, 호출 거르기와 of 에는 들지 않으며 최상위 이름에 진다`() {
        runBlocking { uc.watchers.indexPreviewFiles() }
        val detail = File(fx.srcRoot, "demo/Detail.kt").apply {
            writeText("""
                package demo
                @Composable fun DetailScreen() {
                    @Composable fun AddBar() { Text("x") }
                    @Composable fun Chip() {}
                    AddBar()
                }
                @Preview @Composable fun DetailPreview() {
                    @Composable fun Local() {}
                    Local(); DetailScreen()
                }
            """.trimIndent())
        }
        change(created = listOf(detail, lib("Chips", "@Composable fun Chip() {}\n")))
        val index = uc.catalog.index()!!
        assertEquals(listOf("AddBar", "Local"), index.innerComposables.keys.sorted())
        assertEquals(":app", index.innerComposables.getValue("AddBar").single().file.module)
        assertEquals(":lib", index.composables.getValue("Chip").single().file.module)
        assertFalse("AddBar" in index.composables)
        assertEquals(listOf("DetailScreen"), calls("Detail.kt")["DetailPreview"])
        assertEquals(emptyList<Any>(), uc.catalog.previewsOf("AddBar")!!.definitions)
        @Suppress("UNCHECKED_CAST")
        val sent = previewFilesJson(uc.catalog.listing(), fx.srcRoot.path)["composables"] as List<Map<String, Any?>>
        assertEquals(listOf(":app", ":lib"), sent.filter { it["name"] in setOf("AddBar", "Chip") }.map { it["module"] as String }.sorted())
    }

    @Test fun `가리킨 프로젝트 컴포저블의 정의 모듈은 하나로 정해질 때만 싣는다`() {
        fun origin(node: String?, kind: ComposableOrigin? = ComposableOrigin.PROJECT) =
            runBlocking { uc.live.select(fx.file.path, 3, Pointed(node, emptyList(), null, "Card0", origin = kind), "viewer") }.toJson()["origin"]
        fun project(module: String?) = if (module == null) mapOf("kind" to "project") else mapOf("kind" to "project", "module" to module)
        val twin = "@Composable fun Twin() {}\n"
        val chips = "@Composable fun Chip() {\n    @Composable fun Dot() {}\n    Dot()\n}\n"
        val app = File(fx.srcRoot, "demo/Twin.kt").apply { writeText("package demo\n$twin") }
        change(created = listOf(app, lib("Chips", chips), lib("Twin", twin)))
        assertEquals(project(null), origin("Chip"))

        runBlocking { uc.watchers.indexPreviewFiles() }
        assertEquals(project(":lib"), origin("Chip"))
        assertEquals(project(":lib"), origin("Dot"))
        assertEquals(project(null), origin("Twin"))
        assertEquals(project(null), origin("Missing"))
        assertEquals(project(null), origin(null))
        assertEquals(mapOf("kind" to "compose"), origin("Chip", ComposableOrigin.COMPOSE))
        assertNull(origin("Chip", null))
    }

    @Test fun `다른 파일에 정의가 생기면 그 파일만 읽고도 호출이 늘고, 정의만 바뀐 저장도 알린다`() {
        runBlocking {
            filesChanged().test {
                uc.watchers.indexPreviewFiles()
                awaitItem()
                val screens = screens()
                change(created = listOf(screens))
                awaitItem()
                assertEquals(listOf("Banner"), calls("Screens.kt")["ScreenPreview"])

                screens.appendText("\n@Preview @Composable fun Unread() { Chip() }\n")
                val theme = lib("Theme", "@Composable fun AppTheme(content: @Composable () -> Unit) {}\n@Composable fun Chip() {}\n")
                change(created = listOf(theme))
                awaitItem()
                assertEquals(mapOf("ScreenPreview" to listOf("AppTheme", "Banner", "Chip")), calls("Screens.kt"))

                theme.writeText("package lib\n@Composable fun AppTheme(content: @Composable () -> Unit) {}\n")
                change(changed = listOf(theme))
                awaitItem()
                assertEquals(listOf("AppTheme", "Banner"), calls("Screens.kt")["ScreenPreview"])

                theme.setLastModified(theme.lastModified() + 2_000)
                change(changed = listOf(theme))
                expectNoEvents()
            }
        }
    }

    private fun previewsOf(name: String) = uc.catalog.previewsOf(name)!!

    @Test fun `컴포저블 이름으로 본문이 직접 부르는 Preview 의 FQN 을 찾고, 점이 든 이름은 마지막 마디로 찾는다`() {
        assertNull(uc.catalog.previewsOf("Banner"))
        runBlocking { uc.watchers.indexPreviewFiles() }
        change(created = listOf(screens(), lib("Chips", "@Composable fun Chip() {}\n")))
        val banner = previewsOf("Banner")
        assertEquals(listOf("demo.ScreensKt.ScreenPreview" to "ScreenPreview"), banner.previews.map { it.fqn to it.function })
        assertEquals(listOf(":app"), banner.definitions.map { it.file.module })
        assertEquals("Banner", previewsOf(" Banner() ").name)
        val chip = previewsOf("lib.Chip")
        assertEquals("Chip", chip.name)
        assertEquals(listOf("demo.ScreensKt.ScreenPreview"), chip.previews.map { it.fqn })
        assertEquals(listOf(":lib"), chip.definitions.map { it.file.module })
    }

    @Test fun `같은 이름의 정의가 여럿이면 모두 싣고 Preview 는 이름으로만 찾는다`() {
        runBlocking { uc.watchers.indexPreviewFiles() }
        change(created = listOf(screens(), lib("Banners", "@Composable fun Banner() {}\n")))
        val banner = previewsOf("Banner")
        assertEquals(listOf(":app", ":lib"), banner.definitions.map { it.file.module }.sorted())
        assertEquals(listOf("demo.ScreensKt.ScreenPreview"), banner.previews.map { it.fqn })
    }

    @Test fun `다른 앱의 파일은 프리뷰가 있어도 싣지 않는다`() {
        runBlocking { uc.watchers.indexPreviewFiles() }
        val elsewhere = File(fx.root, "other-app/src/X.kt").apply { parentFile.mkdirs(); writeText("package x\n@Preview\nfun X() {}\n") }
        change(created = listOf(elsewhere))
        assertEquals(listOf("Cards.kt"), names())
    }
}
