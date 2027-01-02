package prevue.application.service

import prevue.server.fake.observedSource
import kotlinx.coroutines.CancellationException
import prevue.application.port.PreviewRepository
import prevue.outbound.source.SourcePreviewRepository
import app.cash.turbine.test
import java.io.File
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import prevue.server.fake.Fixture
import prevue.server.fake.TestGraph
import prevue.inbound.http.controller.browser.previewFilesJson
import prevue.inbound.http.controller.http.mapper.toJson
import prevue.domain.model.ComposableOrigin
import prevue.domain.model.Pointed
import prevue.domain.model.PreviewSpec
import prevue.domain.model.SourceChange
import prevue.domain.model.SourceId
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
            assertEquals(PreviewCatalog.Listing.Failed, graph.catalog.listing())
            val other = fx.previewFile("Other").apply { writeText("package demo") }
            graph.watchers.indexPreviewFiles(SourceChange(listOf(other.observedSource()), 0, 0, 0))
            assertEquals(PreviewCatalog.Listing.Failed, graph.catalog.listing())
            expectNoEvents()
        }
    }

    @Test fun `종료로 취소된 색인은 실패를 알리지 않는다`() = runBlocking {
        val cancellation = CancellationException()
        val graph = fx.graph(previews = failingOutline(cancellation))
        graph.workspace.events.filter { it == WorkspaceEvent.PreviewFilesChanged }.test {
            assertSame(cancellation, runCatching { graph.watchers.indexPreviewFiles() }.exceptionOrNull())
            assertEquals(PreviewCatalog.Listing.Building, graph.catalog.listing())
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

    @Test fun `열면서 컴파일한 새 파일의 멀티프리뷰를 같은 서버에서 함수 이름으로 다시 연다`() = openVariants("VariantPreview")

    @Test fun `다른 파일에 선언한 멀티프리뷰를 쓰고 Preview 글자가 없어도 열면서 확인한 함수가 남는다`() = openVariants("Card")

    @Test fun `빌드가 필요해 그리지 않은 파일도 한 번 열면 함수 이름으로 다시 찾는다`() = runBlocking {
        uc.watchers.indexPreviewFiles()
        val file = fx.previewFile("Platform").apply { appendText("actual fun platform() = 1\n") }
        fx.compiler.unbuilt = setOf("demo.PlatformKt")
        uc.sourceFiles.update(listOf(file.observedSource()), emptyList())
        assertFalse(file.name in names())
        uc.tabs.openPreview(file.path, null, emptyMap(), "test")
        assertTrue(file.name in names())
        uc.tabs.openPreview("Platform1", null, emptyMap(), "test")
        val board = uc.workspace.now.board!!
        assertEquals("Platform1", board.focusCard.spec.functionName)
        assertTrue(board.needsGradleBuild)
        assertTrue(fx.renderer.shown.isEmpty())
    }

    private fun openVariants(function: String) = runBlocking {
        val file = File(fx.srcRoot, "demo/Variants.kt")
        val source = file.observedSource()
        val repository = SourcePreviewRepository(fx.spec.classPath)
        val graph = fx.graph(previews = object : PreviewRepository by repository {
            override fun inFile(id: SourceId): List<PreviewSpec> {
                if (id != source.id) return repository.inFile(id)
                if (fx.compiler.compiled.none { file in it }) return emptyList()
                return listOf("Day", "Night").mapIndexed { index, name ->
                    PreviewSpec("demo.VariantsKt.$function", name, emptyMap(), id, index)
                }
            }
        })
        graph.watchers.indexPreviewFiles()
        file.writeText("package demo\n@ThemeVariants @Composable fun $function() {}")
        graph.watchers.applySources(SourceChange(emptyList(), 0, 0, 0, created = listOf(source)), { error(it) }, {})
        assertFalse(graph.catalog.list()!!.any { it.file.id == source.id })
        graph.workspace.events.filter { it == WorkspaceEvent.PreviewFilesChanged }.test {
            graph.tabs.openPreview(file.path, null, emptyMap(), "test")
            assertEquals(2, graph.workspace.now.board!!.cards.size)
            graph.tabs.openPreview(function, 1, emptyMap(), "test")
            assertEquals("Night", graph.workspace.now.board!!.focusCard.spec.previewId)
            awaitItem()
            graph.watchers.indexPreviewFiles(SourceChange(listOf(source), 0, 0, 0))
            assertEquals(listOf(function), graph.catalog.list()!!.single { it.file.id == source.id }.functions)
            graph.tabs.openPreview(file.path, null, emptyMap(), "test")
            expectNoEvents()
            check(file.delete())
            graph.watchers.indexPreviewFiles(SourceChange(emptyList(), 0, 0, 0, deleted = listOf(source)))
            awaitItem()
            assertFalse(graph.catalog.list()!!.any { it.file.id == source.id })
        }
    }

    private fun duringFirstRead(file: File, change: () -> SourceChange) = runBlocking {
        val source = file.observedSource()
        val repository = SourcePreviewRepository(fx.spec.classPath)
        lateinit var graph: TestGraph
        lateinit var update: Job
        var first = true
        graph = fx.graph(previews = object : PreviewRepository by repository {
            override fun inFile(id: SourceId): List<PreviewSpec> {
                val found = repository.inFile(id)
                if (id == source.id && first) {
                    first = false
                    val event = change()
                    update = launch(start = CoroutineStart.UNDISPATCHED) { graph.watchers.indexPreviewFiles(event) }
                }
                return found
            }
        })
        graph.watchers.indexPreviewFiles()
        update.join()
        graph.catalog.list()!!.associate { it.file.name to it.functions }
    }

    @Test fun `처음 훑는 중에 감시가 추가한 프리뷰를 앞서 읽은 빈 결과가 지우지 않는다`() {
        val file = File(fx.srcRoot, "demo/New.kt").apply { writeText("package demo\nfun NoPreview() {}") }
        val listed = duringFirstRead(file) {
            val created = listOf(fx.previewFile("New", 1), fx.previewFile("More", 1))
            SourceChange(emptyList(), 0, 0, 0, created = created.map(File::observedSource))
        }
        assertEquals(listOf("New0"), listed["New.kt"])
        assertEquals(listOf("More0"), listed["More.kt"])
    }

    @Test fun `처음 훑는 중에 삭제한 파일을 앞서 읽은 결과가 되살리지 않는다`() {
        val listed = duringFirstRead(fx.file) {
            check(fx.file.delete())
            SourceChange(emptyList(), 0, 0, 0, deleted = listOf(fx.file.observedSource()))
        }
        assertFalse(fx.file.name in listed)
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
