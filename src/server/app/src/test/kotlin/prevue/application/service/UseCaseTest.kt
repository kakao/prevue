package prevue.application.service

import prevue.domain.model.ShowResult
import prevue.domain.model.OpenResult
import prevue.application.service.HotReload.Companion.reloadAnswer
import prevue.domain.model.BuildOutput
import prevue.domain.policy.StaleReasons
import prevue.server.fake.observedSource
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertNotNull
import prevue.domain.model.Keyed
import prevue.domain.model.BlockedRequest
import prevue.domain.model.Blocker
import prevue.domain.model.PhraseException
import prevue.domain.model.TabMove
import prevue.domain.model.TargetCandidates
import app.cash.turbine.test
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.future.future
import prevue.domain.model.BoardFill
import prevue.domain.model.Pointed
import java.io.File
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.BuildChange
import prevue.domain.model.FailureKind
import prevue.domain.model.CardResult
import prevue.domain.model.DeviceModel
import prevue.domain.model.ScreenSize
import prevue.domain.model.SystemUi
import prevue.domain.model.SystemBars
import prevue.domain.model.SystemUiState
import org.junit.jupiter.api.assertThrows
import prevue.domain.model.ExternalResult
import prevue.domain.model.ReloadResult
import prevue.domain.model.SkipReason
import prevue.domain.model.Vacancy
import prevue.domain.model.WaitResult
import prevue.domain.model.WorkspaceEvent
import prevue.server.fake.FakeClock
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.TestGraph
import prevue.server.fake.awaitSettled
import prevue.server.fake.awaitState

class UseCaseTest {
    private val fx = Fixture()

    @AfterEach fun tearDown() = fx.close()

    private fun opened(clock: FakeClock = FakeClock()): TestGraph =
        fx.graph(clock).also { runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }; it.workspace.awaitBoardFilled() }

    private fun TestGraph.save(by: String = "test"): ReloadResult = runBlocking { hotReload.applySave(listOf(fx.file.path), by) }

    @Test fun `저장하는 동안 status는 컴파일 중이고 끝나면 저장한 쪽이 마지막으로 그린 쪽이다`() {
        val uc = opened()
        assertEquals("test", uc.status.read().shownBy)
        val during = CopyOnWriteArrayList<Any?>()
        fx.compiler.fails = { _, _ -> during += uc.status.read().work; false }
        uc.save(by = "watch")
        assertEquals(listOf(prevue.domain.model.Work.Compiling(listOf(uc.sourceFiles.source(fx.file.observedSource().id)), "watch")), during.distinct())
        val after = uc.status.read()
        assertEquals("watch", after.shownBy)
        assertEquals(null, after.work)
        assertTrue(after.lastShown is prevue.domain.model.ShowResult)
    }

    @Test fun `컴파일이 실패해도 진행을 걷고 실패가 마지막으로 보여 준 것이다`() {
        val uc = opened()
        fx.compiler.ok = false
        uc.save(by = "watch")
        val status = uc.status.read()
        assertEquals(null, status.work)
        assertTrue(status.lastShown is ReloadResult.CompileFailed)
        assertEquals("watch", status.shownBy)
    }
    private fun TestGraph.boardFills(): Flow<BoardFill> = workspace.state.map { it.boardFill }.distinctUntilChanged().filterNotNull()
    private fun <T> async(block: suspend () -> T): CompletableFuture<T> = CompletableFuture.supplyAsync { runBlocking { block() } }
    private fun <T> queued(block: suspend () -> T): CompletableFuture<T> = fx.scope.future(start = CoroutineStart.UNDISPATCHED) { block() }

    @Test fun `저장은 아직 컴파일 안 된 새 파일을 함께 싣고 실패하면 다음에 다시 싣는다`() {
        val uc = opened()
        val ws = uc.workspace
        val fresh = java.io.File(fx.srcRoot, "demo/Fresh.kt").apply { writeText("package demo\nfun fresh() = 1\n") }
        ws.noteCreated(listOf(fresh.observedSource().id), emptyList())

        fx.compiler.ok = false
        fx.compiler.compiled.clear()
        uc.save()
        assertEquals(setOf(fx.file, fresh.canonicalFile), fx.compiler.compiled.flatten().toSet())
        assertEquals(setOf(fresh.observedSource().id), ws.now.newFiles)

        fx.compiler.ok = true
        uc.save()
        assertTrue(ws.now.newFiles.isEmpty())
        fx.compiler.compiled.clear()
        uc.save()
        assertEquals(listOf(fx.file), fx.compiler.compiled.flatten(), "한 번 실은 새 파일은 다시 싣지 않는다 — 그 뒤의 수정은 저장으로 온다")

        ws.noteCreated(listOf(fresh.observedSource().id), emptyList()); ws.noteCreated(emptyList(), listOf(fresh.observedSource().id))
        assertTrue(ws.now.newFiles.isEmpty(), "지운 새 파일은 싣지 않는다")
    }

    private fun watched(): TestGraph = opened().also { runBlocking { it.watchers.noteBehindBuild() } }

    @Test fun `감시가 시작될 때 빌드 뒤로 바뀐 소스는 새 파일처럼 다음 컴파일에 함께 실린다`() {
        val before = java.io.File(fx.srcRoot, "demo/Shape.kt").apply { writeText("package demo\nval blob = 1\n") }
        fx.compiler.built = mapOf(":app" to before.lastModified() - 60_000)
        val uc = watched()
        assertTrue(before.observedSource().id in uc.workspace.now.newFiles)
        fx.compiler.needs = setOf(before.canonicalFile)
        fx.compiler.compiled.clear()

        val result = uc.save()

        assertTrue(result is ReloadResult.Rendered, "$result")
        assertEquals(1, fx.compiler.compiled.size, "한 번에 함께 싣는다 — 실패하고 다시 하지 않는다")
        assertTrue(before.canonicalFile in fx.compiler.compiled.single())
        assertTrue(before.observedSource().id !in uc.workspace.now.newFiles)
    }

    @Test fun `앞 서버의 오버레이에 이어 쓴 소스는 빌드 뒤에 바뀌었어도 새 파일로 올리지 않는다`() {
        val kept = java.io.File(fx.srcRoot, "demo/Shape.kt").apply { writeText("package demo\nval blob = 1\n") }
        val edited = java.io.File(fx.srcRoot, "demo/Edited.kt").apply { writeText("package demo\nval edited = 1\n") }
        fx.compiler.built = mapOf(":app" to kept.lastModified() - 60_000)
        fx.compiler.kept = mapOf(kept.canonicalPath to kept.readText(), edited.canonicalPath to "old")
        val uc = watched()
        assertTrue(kept.observedSource().id !in uc.workspace.now.newFiles)
        assertTrue(edited.observedSource().id in uc.workspace.now.newFiles, "이어 쓴 뒤에 또 바뀐 소스는 시드다")
    }

    @Test fun `과거 시각으로 저장된 의존 파일만 시드에 넣고 최신 공통 소스는 붙잡지 않는다`() {
        val screen = fx.file
        val edited = java.io.File(fx.srcRoot, "demo/Edited.kt").apply { writeText("package demo\nval n = 2"); setLastModified(1000) }
        val common = java.io.File(fx.srcRoot, "demo/Common.kt").apply { writeText("package demo\nexpect fun value(): Int") }
        fx.compiler.built = mapOf(":app" to screen.lastModified() + 60_000)
        common.setLastModified(screen.lastModified() + 120_000)
        fx.compiler.kept = mapOf(screen.canonicalPath to screen.readText(), edited.canonicalPath to "package demo\nval n = 1", common.canonicalPath to common.readText())
        val uc = fx.graph()
        val ws = uc.workspace
        runBlocking { uc.watchers.noteBehindBuild() }
        assertEquals(setOf(edited.observedSource().id), ws.now.newFiles)
        runBlocking { uc.tabs.openPreview(screen.path, null, emptyMap(), "test") }
        assertEquals(listOf(listOf(screen.canonicalFile, edited.canonicalFile)), fx.compiler.compiled.toList())
        assertFalse(StaleReasons.EXPECT_ACTUAL in ws.now.stale)
    }

    @Test fun `빌드 시각을 모르면 소스를 새 파일로 올리지 않는다`() {
        val before = java.io.File(fx.srcRoot, "demo/Shape.kt").apply { writeText("package demo\nval blob = 1\n") }
        val uc = watched()
        fx.compiler.compiled.clear()
        uc.save()
        assertEquals(listOf(listOf(fx.file)), fx.compiler.compiled.toList())
        assertTrue(before.observedSource().id !in uc.workspace.now.newFiles)
    }

    @Test fun `오류가 함께 실은 새 파일 안에만 났으면 그것을 빼고 다시 해 저장은 그려진다`() {
        val uc = opened()
        val ws = uc.workspace
        val half = java.io.File(fx.srcRoot, "demo/Half.kt").apply { writeText("package demo\n") }.canonicalFile
        ws.noteCreated(listOf(half.observedSource().id), emptyList())
        fx.compiler.broken = setOf(half)
        fx.compiler.compiled.clear()

        val result = uc.save()
        assertTrue(result is ReloadResult.Rendered, "$result")
        assertEquals(listOf(listOf(fx.file, half), listOf(fx.file)), fx.compiler.compiled.toList())
        assertTrue(ws.now.newFiles.isEmpty(), "자기 오류로 실패한 새 파일은 더 싣지 않는다 — 고치면 저장으로 온다")
    }

    @Test fun `Gradle이 이미 구운 새 파일은 싣지 않는다`() {
        val uc = opened()
        val ws = uc.workspace
        val built = java.io.File(fx.srcRoot, "demo/Built.kt").apply { writeText("package demo\n"); setLastModified(1_000_000) }
        ws.noteCreated(listOf(built.observedSource().id), emptyList())
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        fx.compiler.compiled.clear()
        uc.save()
        assertEquals(listOf(fx.file), fx.compiler.compiled.flatten())
        assertTrue(ws.now.newFiles.isEmpty())
    }

    @Test fun `인터랙티브 중에 청한 다른 카드는 라이브를 두고 옆 태스크로 그린다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test") }
        val current = ws.now.current
        val shownBefore = fx.renderer.shown.toList()

        val result = runBlocking { uc.boards.drawCard(1, force = true, by = "test") }
        assertTrue(result is CardResult.Drawn, "$result")
        assertEquals(listOf(ws.now.board!!.cards[1].spec), fx.renderer.treeAsides.toList())
        assertEquals(shownBefore, fx.renderer.shown.toList())
        assertEquals(current, ws.now.current)

        fx.renderer.shown.clear()
        uc.save()
        runBlocking { uc.boards.awaitFills() }
        assertEquals(listOf(ws.now.board!!.cards[0].spec), fx.renderer.shown.toList())
        assertFalse(ws.now.board!!.cards[1].hasResultFor(ws.now.board!!.gen))
    }

    @Test fun `current는 live 태스크이고 reload는 board focus부터 그린다`() {
        val uc = opened()
        val board = uc.workspace.now.board!!
        assertEquals(board.cards.last().spec, uc.workspace.now.current)

        fx.renderer.shown.clear()
        uc.save()
        assertEquals(board.cards[board.focus].spec, fx.renderer.shown.first())
    }

    @Test fun `render at 은 자기 로더의 새 태스크에서 시계를 민다`() {
        val uc = opened()
        val current = uc.workspace.now.current!!
        val result = runBlocking { uc.live.renderAt(1600, "test") }
        assertTrue(result.ok, result.shot.out.message?.text)
        assertEquals(listOf(current), fx.renderer.ownLoaderShown.toList())
    }

    @Test fun `저장은 프리뷰 인자를 다시 읽어 그 인자로 그린다`() {
        val uc = opened()
        fx.file.writeText(fx.file.readText().replaceFirst("@Preview\nfun Card1", "@Preview(widthDp = 480)\nfun Card1"))
        runBlocking { uc.boards.exitInteractive(1, "test") }
        fx.renderer.shown.clear()
        uc.save()
        val board = uc.workspace.now.board!!
        assertEquals("480", board.focusCard.spec.params["widthDp"])
        assertEquals("480", fx.renderer.shown.first().params["widthDp"])
    }

    @Test fun `저장으로 프리뷰가 늘거나 줄면 카드 수가 따라가고 포커스는 같은 프리뷰에 남는다`() {
        val uc = opened()
        runBlocking { uc.boards.exitInteractive(2, "test") }
        val focused = uc.workspace.now.board!!.focusCard.spec.previewId
        fx.file.writeText(fx.file.readText().replaceFirst("@Preview\nfun Card0() {}\n", "") + "@Preview\nfun Card3() {}\n@Preview\nfun Card4() {}\n")
        uc.save()
        val board = uc.workspace.now.board!!
        assertEquals(listOf("Card1", "Card2", "Card3", "Card4"), board.cards.map { it.spec.functionName })
        assertEquals(focused, board.focusCard.spec.previewId)
        assertTrue(board.cards.take(2).all { it.result != null })
        uc.workspace.awaitBoardFilled()
    }

    @Test fun `FQN은 그 파일의 보드를 깔고 그 카드로 조작에 들어간다`() {
        fx.file.writeText(fx.file.readText().replaceFirst("@Preview\nfun Card1", "@Preview(widthDp = 480)\nfun Card1"))
        val uc = fx.graph()
        val shown = runBlocking { uc.tabs.openPreview("demo.CardsKt.Card1", null, emptyMap(), "test") }
        val state = uc.workspace.now
        assertEquals(TabMove.OPENED, shown.tab)
        assertEquals(fx.file.canonicalPath, state.activeTab)
        assertEquals(fx.file.canonicalPath, state.activeTabOrNull()!!.file.id.location)
        assertEquals(1, state.board!!.focus)
        assertTrue(state.interactive)
        assertNotNull(state.focusAttachedAt)
        assertEquals("480", state.current!!.params["widthDp"])
        assertEquals(listOf("Card1"), fx.renderer.shown.map { it.previewId }.filterNot { it.endsWith("-warm") })

        fx.file.writeText(fx.file.readText().replace("widthDp = 480", "widthDp = 600"))
        fx.renderer.shown.clear()
        uc.save()
        assertEquals("600", fx.renderer.shown.first().params["widthDp"])
    }

    @Test fun `이미 보는 파일의 FQN은 보드를 다시 열지 않고 그 카드로 들어간다`() {
        val uc = opened()
        val before = uc.workspace.now.board!!
        val shown = runBlocking { uc.tabs.openPreview("demo.CardsKt.Card2", null, emptyMap(), "test") }
        val board = uc.workspace.now.board!!
        assertEquals(TabMove.SWITCHED, shown.tab)
        assertSame(before.epoch, board.epoch)
        assertEquals(2, board.focus)
        assertTrue(uc.workspace.now.interactive)
        assertTrue(board.cards.all { it.result != null })
    }

    @Test fun `보드에 아직 없는 함수의 FQN은 보드를 다시 읽어 그 카드로 들어간다`() {
        val uc = opened()
        fx.file.appendText("@Preview\nfun Card9() {}\n")
        runBlocking { uc.tabs.openPreview("demo.CardsKt.Card9", null, emptyMap(), "test") }
        assertEquals("Card9", uc.workspace.now.board!!.focusCard.spec.functionName)
        assertTrue(uc.workspace.now.interactive)
    }

    @Test fun `JvmName 파일의 FQN도 그 파일 보드로 들어간다`() {
        val named = File(fx.srcRoot, "demo/Named.kt").apply {
            writeText("@file:JvmName(\"Shelf\")\npackage demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun Shelf0() {}\n")
        }
        val uc = fx.graph()
        runBlocking { uc.tabs.openPreview("demo.Shelf.Shelf0", null, emptyMap(), "test") }
        assertEquals(named.canonicalPath, uc.workspace.now.activeTab)
        assertTrue(uc.workspace.now.interactive)
    }

    @Test fun `숨은 탭의 FQN은 그 보드를 되살려 그 카드로 들어간다`() {
        val uc = opened()
        val other = fx.previewFile("NewsCard")
        runBlocking { uc.tabs.openPreview(other.path, null, emptyMap(), "test") }
        uc.workspace.awaitBoardFilled()
        val shown = runBlocking { uc.tabs.openPreview("demo.CardsKt.Card1", null, emptyMap(), "test") }
        val state = uc.workspace.now
        assertEquals(TabMove.SWITCHED, shown.tab)
        assertEquals(fx.file.canonicalPath, state.activeTab)
        assertEquals(1, state.board!!.focus)
        assertTrue(state.interactive)
        assertEquals(2, state.tabs.size)
    }

    @Test fun `FQN의 index는 그 함수의 카드 중 몇째다 — 제공자 값으로 나뉜 카드도 센다`() {
        File(fx.srcRoot, "demo/Names.kt").writeText("package demo\nclass Names : PreviewParameterProvider<String> { override val values = sequenceOf(\"a\", \"b\") }\n")
        fx.file.writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun Card0() {}\n@Preview\nfun Card1(@PreviewParameter(Names::class) n: String) {}\n")
        fx.renderer.providerValues["demo.Names"] = 2
        val uc = fx.graph()
        runBlocking { uc.tabs.openPreview("demo.CardsKt.Card1", 1, emptyMap(), "test") }
        val board = uc.workspace.now.board!!
        assertEquals(2, board.focus)
        assertEquals(1, board.focusCard.spec.paramIndex)
    }

    @Test fun `소스를 못 찾은 FQN은 보드 없는 한 장으로 그리지 않고 파일 경로를 권한다`() {
        val uc = fx.graph()
        val failure = runCatching { runBlocking { uc.tabs.openPreview("demo.NowhereKt.Card0", null, emptyMap(), "test") } }.exceptionOrNull()
        assertEquals("tabs.fqnNoSource", ((failure as PhraseException).phrase as Keyed).key)
        assertNull(uc.workspace.now.board)
        assertTrue(uc.workspace.now.tabs.isEmpty())
    }

    @Test fun `파일 클래스를 뺀 이름도 하나뿐이면 그 함수의 카드로 들어간다`() {
        val uc = fx.graph()
        runBlocking { uc.tabs.openPreview("demo.Card1", null, emptyMap(), "test") }
        val state = uc.workspace.now
        assertEquals(fx.file.canonicalPath, state.activeTab)
        assertEquals("demo.CardsKt.Card1", state.board!!.focusCard.spec.fqn)
        assertTrue(state.interactive)
    }

    @Test fun `함수 이름만 줘도 하나뿐이면 그 함수의 index번째 카드로 들어간다`() {
        File(fx.srcRoot, "demo/Names.kt").writeText("package demo\nclass Names : PreviewParameterProvider<String> { override val values = sequenceOf(\"a\", \"b\") }\n")
        fx.file.writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun Card0() {}\n@Preview\nfun Card1(@PreviewParameter(Names::class) n: String) {}\n")
        fx.renderer.providerValues["demo.Names"] = 2
        val uc = fx.graph()
        runBlocking { uc.tabs.openPreview("Card1", 1, emptyMap(), "test") }
        val board = uc.workspace.now.board!!
        assertEquals(2, board.focus)
        assertEquals(1, board.focusCard.spec.paramIndex)
    }

    @Test fun `같은 이름의 프리뷰가 여럿이면 열지 않고 전체 이름을 모두 돌려준다`() {
        File(fx.srcRoot, "demo/More.kt").writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun Card1() {}\n")
        val uc = fx.graph()
        for (target in listOf("Card1", "demo.Card1")) {
            val error = runCatching { runBlocking { uc.tabs.openPreview(target, null, emptyMap(), "test") } }.exceptionOrNull()
            assertEquals(setOf("demo.CardsKt.Card1", "demo.MoreKt.Card1"), (error as TargetCandidates).candidates.toSet(), target)
            assertEquals("tabs.fqnMany", (error.phrase as Keyed).key)
        }
        assertNull(uc.workspace.now.board)
        runBlocking { uc.tabs.openPreview("demo.MoreKt.Card1", null, emptyMap(), "test") }
        assertEquals("demo.MoreKt.Card1", uc.workspace.now.board!!.focusCard.spec.fqn)
    }

    @Test fun `짧은 이름으로 그 파일의 탭을 닫는다`() {
        val uc = opened()
        runBlocking { uc.tabs.closeTab("Card1", "test") }
        assertTrue(uc.workspace.now.tabs.isEmpty())
    }

    @Test fun `없는 함수 이름은 FQN이 아니라고 거절한다`() {
        val uc = fx.graph()
        val error = runCatching { runBlocking { uc.tabs.openPreview("Nowhere", null, emptyMap(), "test") } }.exceptionOrNull()
        assertEquals("tabs.notFqn", ((error as PhraseException).phrase as Keyed).key)
    }

    @Test fun `다른 패키지를 가리킨 짧은 이름은 같은 함수 이름이어도 열지 않는다`() {
        val uc = fx.graph()
        val error = runCatching { runBlocking { uc.tabs.openPreview("other.Card1", null, emptyMap(), "test") } }.exceptionOrNull()
        assertEquals("tabs.fqnNoSource", ((error as PhraseException).phrase as Keyed).key)
    }

    @Test fun `제공자 값 개수가 바뀐 저장은 값이 다른 파일에 있어도 카드 수가 따라간다`() {
        File(fx.srcRoot, "demo/Names.kt").writeText("package demo\nclass Names : PreviewParameterProvider<String> { override val values = sampleNames.asSequence() }\n")
        val samples = File(fx.srcRoot, "demo/Samples.kt").apply { writeText("package demo\nval sampleNames = listOf(\"a\", \"b\")\n") }
        fx.file.writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun Card0(@PreviewParameter(Names::class) n: String) {}\n")
        fx.renderer.providerValues["demo.Names"] = 2
        val uc = opened()
        assertEquals(2, uc.workspace.now.board!!.cards.size)

        fx.renderer.providerValues["demo.Names"] = 3
        runBlocking { uc.hotReload.applySave(listOf(samples.path), "test") }
        assertEquals(3, uc.workspace.now.board!!.cards.size)
        uc.workspace.awaitBoardFilled()
    }

    @Test fun `제공자 값 이름이 카드까지 간다 — 못 지은 값은 이름이 없다`() {
        File(fx.srcRoot, "demo/Names.kt").writeText("package demo\nclass Names : PreviewParameterProvider<String> { override val values = sequenceOf(\"a\", \"b\") }\n")
        fx.file.writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun Card0(@PreviewParameter(Names::class) n: String) {}\n")
        fx.renderer.providerLabels["demo.Names"] = listOf("a", null)
        val board = opened().workspace.now.board!!
        assertEquals(listOf("a", null), board.cards.map { it.spec.paramLabel })
        assertEquals(listOf("a", null), board.view().cards.map { it.paramLabel })
    }

    @Test fun `FQN의 index가 그 함수의 프리뷰 수를 넘으면 첫 장으로 바꾸지 않고 거절한다`() {
        val uc = fx.graph()
        val failure = runCatching { runBlocking { uc.tabs.openPreview("demo.CardsKt.Card1", 5, emptyMap(), "test") } }.exceptionOrNull()
        assertTrue(failure is IllegalArgumentException, "$failure")
    }

    @Test fun `저장으로 프리뷰 함수가 다 사라지면 글자가 주석에 남아도 탭을 비운다`() {
        val uc = opened()
        fx.file.writeText("package demo\n// @Preview 는 다른 파일로 옮겼다\nval moved = true\nfun Card0() {}\n")
        assertEquals(ReloadResult.NothingShown, uc.save())
        assertEquals(Vacancy.NO_PREVIEWS, uc.workspace.now.activeTabOrNull()!!.vacant)
    }

    @Test fun `카드 렌더는 기다리는 저장에 양보한다`() {
        val uc = opened()
        val gate = CountDownLatch(1)
        fx.renderer.showGate = gate
        fx.renderer.showEntered.drainPermits()
        val holder = async { uc.boards.drawCard(0, force = true, by = "test") }
        assertTrue(fx.renderer.showEntered.tryAcquire(5, TimeUnit.SECONDS))

        val card = queued { uc.boards.drawCard(1, force = true, by = "test") }
        val reload = queued { uc.hotReload.applySave(listOf(fx.file.path), "test") }
        assertTrue(uc.workspace.reloadPending)

        fx.renderer.showGate = null; gate.countDown()
        holder.get(5, TimeUnit.SECONDS)
        assertEquals(CardResult.Skipped(1, SkipReason.RELOAD), card.get(5, TimeUnit.SECONDS))
        assertTrue(reload.get(5, TimeUnit.SECONDS).reloadAnswer().ok)
    }

    @Test fun `await는 mtime과 컴파일 시각을 함께 본다`() {
        val uc = opened()
        fx.file.setLastModified(50_000_000)
        uc.save()

        fx.file.setLastModified(40_000_000)
        val stale = runBlocking { uc.renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 20) }
        assertTrue(stale is WaitResult.TimedOut)

        uc.save()
        assertTrue(RenderWait.Assessment(runBlocking { uc.renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 5_000) }).ok)

        val waiting = queued { uc.renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 5_000) }
        fx.file.setLastModified(60_000_000)
        uc.save()
        assertTrue(RenderWait.Assessment(waiting.get(5, TimeUnit.SECONDS)).ok)
    }

    @Test fun `저장 반영 대기의 마감과 경과는 벽시계 이동에 영향받지 않는다`() = runTest {
        var wallMs = 10_000_000L
        val uc = fx.graph(clock = { wallMs }, monotonic = { testScheduler.currentTime * 1_000_000 })
        val waiting = async { uc.renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 50) }
        runCurrent()

        wallMs += 10_000
        advanceTimeBy(49)
        runCurrent()
        assertFalse(waiting.isCompleted)
        wallMs -= 20_000
        advanceTimeBy(1)
        runCurrent()

        val result = waiting.await() as WaitResult.TimedOut
        assertEquals(50L, result.waitedMs)
    }

    @Test fun `기다릴 수 없는 파일은 기다리지 않고 거절한다`() {
        val idle = fx.graph()
        val none = runCatching { runBlocking { idle.renderWait.awaitRender(emptyList(), timeoutMs = 5_000) } }.exceptionOrNull()
        assertEquals(Blocker.NothingToWait, (none as BlockedRequest).blocker)

        val uc = opened()
        val gone = runCatching { runBlocking { uc.renderWait.awaitRender(listOf(java.io.File(fx.srcRoot, "demo/Gone.kt").path), timeoutMs = 5_000) } }.exceptionOrNull()
        assertTrue(gone is IllegalArgumentException && "파일이 없다" in gone.message!!, "$gone")
        val outside = java.io.File(fx.root, "elsewhere/Out.kt").apply { parentFile.mkdirs(); writeText("package x\n") }
        val out = runCatching { runBlocking { uc.renderWait.awaitRender(listOf(outside.path), timeoutMs = 5_000) } }.exceptionOrNull()
        assertEquals(Blocker.OutsideWatch(listOf("Out.kt")), (out as BlockedRequest).blocker)

        val unwatched = fx.graph(watchRoots = false)
        val off = runCatching { runBlocking { unwatched.renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 5_000) } }.exceptionOrNull()
        assertEquals(Blocker.WatchOff, (off as BlockedRequest).blocker)
    }

    @Test fun `조립이 화면이 든 그림을 산출물 상한에서 지킨다`() {
        val uc = opened()
        assertEquals(uc.workspace.now.keepIds(), fx.renderer.protected())
        assertTrue(fx.renderer.protected().isNotEmpty())
    }

    @Test fun `FQN으로 들어간 뒤의 기다림은 그 파일 보드로 답한다`() {
        val uc = fx.graph()
        runBlocking { uc.tabs.openPreview("demo.CardsKt.Card0", null, emptyMap(), "test") }
        uc.save()
        val answer = runBlocking { uc.renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 5_000) }
        assertEquals(fx.file.canonicalPath, (answer as WaitResult.BoardDone).file.id.location)
    }

    @Test fun `컴파일 시각은 세대를 올린 뒤에 적는다`() {
        val uc = opened()
        val gate = CountDownLatch(1)
        fx.renderer.codeGate = gate
        val reload = async { uc.hotReload.applySave(listOf(fx.file.path), "test") }
        assertTrue(fx.renderer.codeEntered.tryAcquire(5, TimeUnit.SECONDS))

        val waiting = queued { uc.renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 5_000) }
        assertFalse(waiting.isDone, "세대가 오르기 전에 await가 답했다")

        gate.countDown()
        val answer = waiting.get(5, TimeUnit.SECONDS) as WaitResult.BoardDone
        reload.get(5, TimeUnit.SECONDS)
        assertTrue(RenderWait.Assessment(answer).ok)
        assertEquals(1, answer.gen)
    }

    @Test fun `밖의 빌드는 끝나면 스스로 닫고 닫은 뒤의 낡음을 싣는다`() {
        val uc = opened()
        val built = BuildChange(own = listOf(BuildOutput(java.io.File(fx.root, "app/build/classes").absolutePath)), outputsExist = true)
        assertEquals(ExternalResult.BuildPending, runBlocking { uc.externalBuilds.applyBuild(built, done = false) })
        assertTrue("build" in uc.workspace.now.stale)

        val result = runBlocking { uc.externalBuilds.applyBuild(built, done = true) }
        assertTrue(result is ExternalResult.Redrawn && result.result.ok)
        assertFalse("build" in uc.workspace.now.stale)
        assertTrue((result as ExternalResult.Redrawn).result.stale.isEmpty())
        assertEquals(listOf(":app"), fx.compiler.cleared.toList())
    }

    @Test fun `의존 모듈의 빌드는 그 모듈의 오버레이만 버리고 엔진을 새로 받게 한다`() {
        val uc = opened()
        val result = runBlocking { uc.externalBuilds.applyBuild(BuildChange(own = listOf(BuildOutput(fx.libOut.absolutePath)), outputsExist = true), done = true) }
        assertTrue(result is ExternalResult.Redrawn)
        assertEquals(listOf(":lib"), fx.compiler.cleared.toList())
        assertEquals(1, fx.renderer.buildChanges)
    }

    @Test fun `모듈을 넘는 저장은 모듈마다 의존 먼저 컴파일한다`() {
        val uc = opened()
        assertTrue(runBlocking { uc.hotReload.applySave(listOf(fx.file.path, fx.libFile.path), "test") }.reloadAnswer().ok)
        assertEquals(listOf(":lib" to listOf(fx.libFile), ":app" to listOf(fx.file)), fx.compiler.compiledBy.toList())
    }

    @Test fun `보드 카드의 링크 에러도 옛 호출자를 함께 컴파일해 고친다`() {
        val uc = opened()
        fx.compiler.overlay = setOf("lib.ThemeKt")
        fx.compiler.callers = listOf(fx.file)
        fx.renderer.exceptions += "View layout failed\njava.lang.NoSuchMethodError: 'void lib.ThemeKt.Wheel(java.lang.String, androidx.compose.runtime.Composer, int)'"
        val result = runBlocking { uc.boards.drawCard(1, force = true, by = "test") }
        assertTrue(result is CardResult.Drawn && result.shot.out.ok, result.toString())
        assertEquals(listOf(":app" to listOf(fx.file)), fx.compiler.compiledBy.toList())
    }

    @Test fun `R 클래스를 못 찾은 렌더는 낡은 빌드 설정을 다시 읽도록 안내한다`() {
        val uc = fx.graph(FakeClock())
        fx.renderer.exceptions += "java.lang.ClassNotFoundException: com.example.share.common.R\$color\n    at com.example.domain.line.LineResUtils.getLineBgColorId(LineResUtils.kt:62)"
        val shown = runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") } as ShowResult
        assertEquals(FailureKind.EXCEPTION, shown.shot.out.failure)
        val why = shown.stale["build-files"]
        assertTrue(why != null && "Ask your agent to refresh the build settings for ${fx.file.path}" in why.remedy.text, shown.stale.toString())
    }

    @Test fun `보드 카드가 R 클래스를 못 찾아도 덤프가 낡았다고 세운다`() {
        val uc = opened()
        fx.renderer.exceptions += "java.lang.NoClassDefFoundError: com/foo/LineResUtils\nCaused by: java.lang.ClassNotFoundException: com.foo.R\$string"
        runBlocking { uc.boards.drawCard(1, force = true, by = "test") }
        assertTrue("build-files" in uc.workspace.now.stale)
    }

    @Test fun `R 이 아닌 클래스를 못 찾은 렌더는 낡음이 아니다`() {
        val uc = fx.graph(FakeClock())
        fx.renderer.exceptions += "java.lang.ClassNotFoundException: com.foo.Rx\$color"
        val shown = runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") } as ShowResult
        assertTrue(shown.stale.isEmpty(), shown.stale.toString())
    }

    @Test fun `프리뷰가 없을 때의 리소스 · 빌드 파일 변화도 다음 show 가 싣는다`() {
        val uc = fx.graph(FakeClock())
        val change = BuildChange(resources = listOf(java.io.File(fx.root, "app/x.ap_").absolutePath), buildFiles = listOf(java.io.File(fx.root, "settings.gradle.kts").absolutePath), outputsExist = false)
        assertEquals(ExternalResult.NoPreview, runBlocking { uc.externalBuilds.applyBuild(change, done = true) })
        val shown = runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") } as ShowResult
        assertEquals(setOf("resources", "build-files"), shown.stale.keys)
    }

    @Test fun `끌어낸 인자로 실패하면 그 모듈의 덤프를 권한다`() {
        val uc = opened()
        fx.compiler.derived = setOf(":lib")
        fx.compiler.fails = { module, _ -> module == ":lib" }
        val failed = runBlocking { uc.hotReload.applySave(listOf(fx.libFile.path), "test") } as ReloadResult.CompileFailed
        assertTrue("Ask your agent to read the build settings for ${fx.libFile.path}" in failed.compile.hint?.text.orEmpty(), failed.compile.hint?.text)
        assertEquals(failed.compile.hint, uc.workspace.now.stale.getValue("compile").remedy)
    }

    @Test fun `의존 모듈의 시그니처 변경은 다른 모듈의 호출자까지 함께 컴파일한다`() {
        val uc = opened()
        fx.compiler.overlay = setOf("lib.ThemeKt")
        fx.compiler.callers = listOf(fx.file)
        fx.renderer.exceptions += "Exception raised during rendering: 'long lib.ThemeKt.accent(int, androidx.compose.runtime.Composer, int)'"
        val result = runBlocking { uc.hotReload.applySave(listOf(fx.libFile.path), "test") }
        assertTrue(result.reloadAnswer().ok, (result as? ReloadResult.Rendered)?.result?.shot?.out?.message?.text)
        assertEquals(uc.workspace.graph.roots, fx.compiler.callerRoots)
        assertEquals(listOf(":lib" to listOf(fx.libFile), ":lib" to listOf(fx.libFile), ":app" to listOf(fx.file)), fx.compiler.compiledBy.toList())
    }

    @Test fun `보여 주는 것이 없으면 저장도 밖의 변화도 거른다`() {
        val uc = fx.graph()
        assertEquals(ReloadResult.NothingShown, uc.save("watch"))
        val built = BuildChange(own = listOf(BuildOutput(java.io.File(fx.root, "app/build/classes").absolutePath)), outputsExist = true)
        assertEquals(ExternalResult.NoPreview, runBlocking { uc.externalBuilds.applyBuild(built, done = true) })
        assertTrue(uc.workspace.now.stale.isEmpty())
    }

    @Test fun `감시가 부른 리로드는 활동이다`() {
        val uc = opened()
        val before = uc.workspace.now.lastRenderMs
        uc.save("watch")
        assertTrue(uc.workspace.now.lastRenderMs > before)
    }

    @Test fun `keepIds는 보드의 카드 전부와 current다`() {
        val uc = opened()
        val ws = uc.workspace
        assertEquals(ws.now.board!!.cards.map { it.spec.previewId }.toSet(), ws.now.keepIds())
    }

    @Test fun `live가 바뀌었을 때만 읽기 전에 한 장 맞춘다`() {
        val uc = opened()
        val rerendered = fx.renderer.rerenders.get()
        assertEquals(null, runBlocking { uc.tabs.catchUp("status") })
        assertEquals(rerendered, fx.renderer.rerenders.get())

        fx.renderer.moving = true
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        val caughtUp = runBlocking { uc.tabs.catchUp("status") }
        assertEquals("status", caughtUp?.shot?.by)
        fx.renderer.moving = false
        runBlocking { uc.awaitSettled() }
        assertEquals(null, runBlocking { uc.tabs.catchUp("status") })
    }

    @Test fun `줄이 비었을 때만 맞추면 바쁠 때는 그리지 않고 비었을 때는 한 장 맞춘다`() {
        val uc = opened()
        fx.renderer.moving = true
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        val before = fx.renderer.rerenders.get()
        assertFalse(runBlocking { uc.workspace.exclusive { uc.tabs.catchUpIfFree("status") } })
        assertEquals(before, fx.renderer.rerenders.get())
        assertTrue(runBlocking { uc.tabs.catchUpIfFree("status") })
        assertEquals("status", (uc.workspace.now.lastResult as prevue.domain.model.ShowResult).shot.by)
    }

    @Test fun `정착 그림을 아직 싣지 않았을 때 맞추면 다시 그리지 않고 그 그림을 싣는다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking {
            uc.boards.focus(0, by = "test")
            uc.awaitSettled()
            ws.exclusive { }
            val before = ws.now.lastResult
            val settled = async(start = CoroutineStart.UNDISPATCHED) { uc.engine.shots.first { !it.claimed } }
            uc.live.touch("tap", 1, 1, "viewer", settle = false)
            var drawn = 0
            val caught = ws.exclusive {
                async(start = CoroutineStart.UNDISPATCHED) { uc.tabs.catchUp("viewer"); ws.now.lastResult }.also { settled.await(); drawn = fx.renderer.rerenders.get() }
            }.await()
            assertTrue(caught !== before)
            assertEquals(settled.await().pending.out.preview, (caught as prevue.domain.model.Settled).shot.out.preview)
            assertEquals(drawn, fx.renderer.rerenders.get())
            ws.exclusive { }
            assertSame(caught, ws.now.lastResult)
        }
    }

    @Test fun `인터랙티브 중 가리키기는 맞춰 둔 조작 화면을 다시 그리지 않고 싣는다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test") }
        fx.renderer.moving = true
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        val id = ws.now.board!!.focusCard.spec.previewId
        runBlocking { uc.tabs.catchUp("viewer") }
        val rerendered = fx.renderer.rerenders.get()
        val sel = runBlocking { uc.live.select(fx.file.path, 3, Pointed("Text", listOf("Text"), null, id), "viewer") }
        assertEquals(rerendered, fx.renderer.rerenders.get())
        assertEquals("viewer", (ws.now.lastResult as prevue.domain.model.ShowResult).shot.by)
        assertEquals(ws.now.lastResult!!.image!!.absolutePath, sel.image)
    }

    @Test fun `인터랙티브 밖에서 정착하면 그 카드가 정착한 상태를 새 주소로 가리킨다`() {
        val uc = opened()
        val ws = uc.workspace
        val index = ws.now.board!!.cards.indexOfFirst { it.spec.previewId == ws.now.current!!.previewId }
        val before = ws.now.board!!.cards[index].result
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        ws.state.awaitState("정착의 기록", 2_000) { it.lastResult is prevue.domain.model.Settled }
        runBlocking { ws.exclusive { } }
        val after = ws.now.board!!.cards[index].result as CardResult.Drawn
        assertTrue(after !== before)
        assertEquals((before as CardResult.Drawn).shot.out, after.shot.out)
    }

    @Test fun `인터랙티브 중 정착은 카드의 기록을 바꾸지 않는다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test") }
        runBlocking { ws.exclusive { } }
        val before = ws.now.board!!.cards[0].result
        val shown = ws.now.lastResult
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        ws.state.awaitState("터치의 정착", 2_000) { it.lastResult is prevue.domain.model.Settled && it.lastResult !== shown }
        runBlocking { ws.exclusive { } }
        assertTrue(ws.now.board!!.cards[0].result === before)
    }

    private fun Workspace.failWriting(index: Int) = runBlocking {
        exclusive { ed -> ed.updateBoard { it.record(index, it.gen, CardResult.WriteFailed(index, prevue.domain.model.Verbatim("디스크 가득"))) } }
    }

    @Test fun `그림이 없는 카드는 정착한 그림을 제 그림으로 갖는다`() {
        val uc = opened()
        val ws = uc.workspace
        val index = ws.now.board!!.cards.indexOfFirst { it.spec.previewId == ws.now.current!!.previewId }
        ws.failWriting(index)
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        ws.state.awaitState("정착의 기록", 2_000) { it.lastResult is prevue.domain.model.Settled }
        runBlocking { ws.exclusive { } }
        val settled = ws.now.lastResult as prevue.domain.model.Settled
        assertEquals(settled.shot.out, (ws.now.board!!.cards[index].result as CardResult.Drawn).shot.out)
    }

    @Test fun `크기를 주고 켜면 그 크기로 열고 끄면 소스 그대로 다시 그린다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        assertEquals("320", fx.renderer.opened.last().params["widthDp"])
        assertEquals(ScreenSize.Dp(320, 640), uc.status.read().size)
        assertEquals(null, ws.now.board!!.focusCard.spec.params["widthDp"])
        runBlocking { uc.boards.exitInteractive(0, "test") }
        assertEquals(ws.now.board!!.focusCard.spec, fx.renderer.shown.first { it.previewId == ws.now.board!!.focusCard.spec.previewId && it.params.isEmpty() })
        assertEquals(null, uc.status.read().size)
    }

    @Test fun `켜진 카드의 크기를 바꿔도 인터랙티브는 켜져 있고 저장해도 크기가 남는다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test") }
        val opens = fx.renderer.opened.size
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8)) }
        assertTrue(ws.now.interactive)
        assertEquals(opens + 1, fx.renderer.opened.size)
        assertEquals("spec:width=2448px,height=1848px,dpi=420,orientation=landscape", ws.now.current!!.params["device"])
        uc.save()
        assertEquals("spec:width=2448px,height=1848px,dpi=420,orientation=landscape", fx.renderer.opened.last().params["device"])
        assertEquals(ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8), uc.status.read().size)
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8)) }
        assertEquals(opens + 2, fx.renderer.opened.size)
        runBlocking { uc.boards.focus(0, by = "test") }
        assertEquals(ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8), uc.status.read().size)
        runBlocking { uc.live.resize(ScreenSize.Original, "viewer") }
        assertEquals(null, ws.now.current!!.params["device"])
        assertTrue(ws.now.interactive)
    }

    @Test fun `보드에서 인터랙티브가 아니면 크기를 바꾸지 않는다`() {
        val uc = opened()
        assertThrows<IllegalArgumentException> { runBlocking { uc.live.resize(ScreenSize.Dp(320, 640), "viewer") } }
        assertEquals(null, uc.workspace.now.cardOverride)
    }

    @Test fun `다른 탭으로 옮기면 크기 덮어쓰기를 푼다`() {
        val uc = opened()
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        val other = fx.previewFile("Other")
        runBlocking { uc.tabs.openPreview(other.path, null, emptyMap(), "test") }
        assertEquals(null, uc.workspace.now.cardOverride)
        assertEquals(null, uc.status.read().size)
    }

    @Test fun `시스템 UI를 켜면 그 한 장만 바를 그리고 끄면 어노테이션대로 돌아온다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test", systemUi = SystemUi.ON) }
        assertEquals("true", fx.renderer.opened.last().params["showSystemUi"])
        assertEquals(SystemUiState(SystemUi.ON, annotated = false, SystemBars.COMMON), uc.status.read().systemUi)
        assertTrue(uc.status.read().systemUi!!.shown)
        assertEquals(null, ws.now.board!!.focusCard.spec.params["showSystemUi"])
        runBlocking { uc.boards.exitInteractive(0, "test") }
        assertEquals(null, ws.now.cardOverride)
        assertEquals(null, uc.status.read().systemUi)
        assertEquals(null, ws.now.current!!.params["showSystemUi"])
    }

    @Test fun `크기와 시스템 UI는 함께 얹히고 따로 풀린다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test", size = ScreenSize.Dp(320, 640)) }
        runBlocking { uc.live.setSystemUi(SystemUi.ON, "viewer") }
        assertEquals("true", ws.now.current!!.params["showSystemUi"])
        assertEquals("spec:width=840px,height=1680px,dpi=420", ws.now.current!!.params["device"])
        assertEquals(ScreenSize.Dp(320, 640), uc.status.read().size)
        runBlocking { uc.live.resize(ScreenSize.Original, "viewer") }
        assertEquals(null, uc.status.read().size)
        assertEquals("true", ws.now.current!!.params["showSystemUi"])
        assertEquals(SystemUi.ON, uc.status.read().systemUi!!.choice)
        runBlocking { uc.live.setSystemUi(SystemUi.ANNOTATED, "viewer") }
        assertEquals(null, ws.now.cardOverride)
        assertEquals(SystemUiState(SystemUi.ANNOTATED, annotated = false), uc.status.read().systemUi)
        assertFalse(uc.status.read().systemUi!!.shown)
        assertTrue(ws.now.interactive)
    }

    @Test fun `보드에서 인터랙티브가 아니어도 기본값 요청은 오류 없이 넘긴다`() {
        val uc = opened()
        assertEquals(null, runBlocking { uc.live.resize(ScreenSize.Original, "viewer") })
        assertEquals(null, runBlocking { uc.live.setSystemUi(SystemUi.ANNOTATED, "viewer") })
        assertEquals(null, uc.workspace.now.cardOverride)
        assertFalse(uc.workspace.now.interactive)
    }

    @Test fun `보드에서 인터랙티브가 아니면 시스템 UI를 바꾸지 않는다`() {
        val uc = opened()
        assertThrows<IllegalArgumentException> { runBlocking { uc.live.setSystemUi(SystemUi.ON, "viewer") } }
        assertEquals(null, uc.workspace.now.cardOverride)
        assertEquals(null, uc.status.read().systemUi)
    }

    @Test fun `인터랙티브에서 나오면 카드를 처음 화면으로 다시 그린다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test") }
        val entered = fx.renderer.shown.size
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        runBlocking { uc.boards.exitInteractive(0, "viewer") }
        assertEquals(ws.now.board!!.focusCard.spec, fx.renderer.shown[entered])
        val after = (ws.now.board!!.focusCard.result as prevue.domain.model.CardResult.Drawn).shot
        assertEquals("viewer", after.by)
        assertEquals(fx.renderer.opened.size, fx.renderer.closes.get())
    }

    @Test fun `인터랙티브에서 저장한 뒤 나오면 나머지 카드를 이어 그린다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test") }
        uc.save()
        val board = ws.now.board!!
        assertTrue(board.cards.drop(1).none { it.hasResultFor(board.gen) })
        runBlocking { uc.boards.exitInteractive(0, "viewer") }
        ws.awaitBoardFilled()
    }

    @Test fun `나가며 다시 그리기가 실패하면 카드와 마지막 결과를 그대로 둔다`() {
        val uc = opened()
        val ws = uc.workspace
        runBlocking { uc.boards.focus(0, by = "test") }
        val card = ws.now.board!!.focusCard.result
        val last = ws.now.lastResult
        fx.renderer.exceptions += "렌더 시간 초과"
        runBlocking { uc.boards.exitInteractive(0, "viewer") }
        assertEquals(card, ws.now.board!!.focusCard.result)
        assertTrue(last === ws.now.lastResult)
        assertFalse(ws.now.interactive)
    }

    @Test fun `쓰기에 실패한 카드를 가리키면 그림이 없고 마지막 한 장으로 대신하지 않는다`() {
        val uc = opened()
        val ws = uc.workspace
        val index = ws.now.board!!.cards.lastIndex
        ws.failWriting(index)
        assertTrue(ws.now.lastResult?.image != null)
        val sel = runBlocking { uc.live.select(fx.file.path, 3, Pointed("Text", listOf("Text"), null, ws.now.board!!.cards[index].spec.previewId), "viewer") }
        assertEquals(ws.now.board!!.cards[index].spec, sel.preview)
        assertEquals(null to null, sel.image to sel.tree)
    }

    @Test fun `다른 모듈의 파일을 열면 그 모듈이 보이고 렌더 모듈에 남는다`() {
        val uc = opened()
        assertEquals(":app" to listOf(":app"), uc.status.read().let { it.module.module to it.renderModules })
        val lib = java.io.File(fx.libRoot, "lib/LibCards.kt").apply {
            parentFile.mkdirs(); writeText("package lib\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun LibCard() {}\n")
        }
        runBlocking { uc.tabs.openPreview(lib.path, null, emptyMap(), "test") }
        assertEquals(":lib" to listOf(":app", ":lib"), uc.status.read().let { it.module.module to it.renderModules })
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        assertEquals(":app" to listOf(":app", ":lib"), uc.status.read().let { it.module.module to it.renderModules })
    }

    @Test fun `연 전의 다른 파일의 컴파일 실패는 새 보드의 기다림을 막지 않는다`() {
        val uc = opened()
        fx.compiler.ok = false
        runBlocking { uc.hotReload.applySave(listOf(fx.libFile.path), "test") }
        fx.compiler.ok = true
        assertTrue(runBlocking { uc.renderWait.awaitRender(listOf(fx.libFile.path), timeoutMs = 2_000) } is WaitResult.CompileFailed)

        fx.file.setLastModified(1_000)
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        val answer = runBlocking { uc.renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 2_000) }
        assertTrue(answer is WaitResult.BoardDone, "$answer")
        assertTrue("compile" in (answer as WaitResult.BoardDone).stale)

        fx.compiler.ok = false
        runBlocking { uc.hotReload.applySave(listOf(fx.libFile.path), "test") }
        assertTrue(runBlocking { uc.renderWait.awaitRender(emptyList(), timeoutMs = 2_000) } is WaitResult.CompileFailed)
    }

    @Test fun `채우기는 다 쓴 뒤 연 시각 기점으로 보드 시간을 한 번 알린다`() {
        val uc = fx.graph(FakeClock())
        runBlocking {
            uc.boardFills().test {
                val shown = uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") as ShowResult
                uc.workspace.awaitBoardFilled()
                val fill = awaitItem()
                uc.boards.awaitFills()
                expectNoEvents()
                assertEquals(shown.startedAtMs to uc.workspace.now.board!!.cards.size, fill.since to fill.cards)
            }
        }
    }

    @Test fun `쓰기를 기다리는 사이 다시 열린 보드에는 옛 채우기의 보드 시간을 알리지 않는다`() {
        val uc = fx.graph(FakeClock())
        val ws = uc.workspace
        val gate = CountDownLatch(1)
        fx.renderer.awaitWritesHold = gate
        runBlocking {
            uc.boardFills().test {
                val first = uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test", since = 1_000) as ShowResult
                assertTrue(fx.renderer.awaitWritesEntered.tryAcquire(5, TimeUnit.SECONDS))

                val again = uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test", since = 2_000) as ShowResult
                ws.awaitBoardFilled()
                gate.countDown()
                assertTrue(first.startedAtMs != again.startedAtMs)
                assertEquals(again.startedAtMs, awaitItem().since, "옛 채우기가 새 보드에 보드 시간을 알렸다")
                uc.boards.awaitFills()
                expectNoEvents()
            }
        }
    }

    private fun TestGraph.heldCard(index: Int, gate: CountDownLatch): CompletableFuture<CardResult> {
        fx.renderer.writeHold = workspace.now.board!!.cards[index].spec.previewId to gate
        val held = async { boards.drawCard(index, force = true, by = "old") }
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))
        return held
    }

    private fun TestGraph.drawnBy(index: Int) = (workspace.now.board!!.cards[index].result as CardResult.Drawn).shot.by

    @Test fun `저장 전에 시작한 쓰기가 늦게 끝나도 새 회차의 카드를 덮지 않는다`() {
        val uc = opened()
        val gate = CountDownLatch(1)
        val old = uc.heldCard(1, gate)
        uc.save()
        uc.workspace.awaitBoardFilled()
        val redrawn = uc.workspace.now.board!!.cards[1]

        gate.countDown()
        assertEquals("old", (old.get(5, TimeUnit.SECONDS) as CardResult.Drawn).shot.by)
        assertTrue(uc.workspace.now.board!!.cards[1] === redrawn, "앞 회차가 새 회차의 카드를 덮었다")
    }

    @Test fun `같은 회차를 다시 그리면 먼저 시작한 쓰기가 늦게 끝나도 나중 결과가 남는다`() {
        val uc = opened()
        val gate = CountDownLatch(1)
        val old = uc.heldCard(1, gate)
        runBlocking { uc.boards.drawCard(1, force = true, by = "new") }

        gate.countDown()
        assertEquals("old", (old.get(5, TimeUnit.SECONDS) as CardResult.Drawn).shot.by)
        assertEquals("new", uc.drawnBy(1))
    }

    @Test fun `쓰는 중인 카드를 정착이 먼저 적으면 정착한 그림이 남는다`() {
        val uc = opened()
        val ws = uc.workspace
        val gate = CountDownLatch(1)
        val old = uc.heldCard(1, gate)
        assertEquals(ws.now.board!!.cards[1].spec, ws.now.current)
        runBlocking { uc.live.touch("tap", 1, 1, "viewer", settle = false) }
        ws.state.awaitState("정착의 기록", 2_000) { it.lastResult is prevue.domain.model.Settled }
        runBlocking { ws.exclusive { } }
        val settled = (ws.now.lastResult as prevue.domain.model.Settled).shot.out

        gate.countDown()
        old.get(5, TimeUnit.SECONDS)
        assertEquals(settled, (ws.now.board!!.cards[1].result as CardResult.Drawn).shot.out)
    }

    @Test fun `쓰는 중인 카드를 여럿이 청하면 한 번만 그리고 같은 결과를 받는다`() {
        val uc = opened()
        runBlocking { uc.workspace.exclusive { ed -> ed.updateBoard { it.advance() } } }
        fx.renderer.shown.clear()
        val gate = CountDownLatch(1)
        fx.renderer.writeHold = uc.workspace.now.board!!.cards[1].spec.previewId to gate
        val first = async { uc.boards.drawCard(1, force = false, by = "first") }
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))
        assertEquals(CardResult.Pending(1), runBlocking { uc.boards.drawCard(1, force = false, by = "peek", await = false) })
        val second = queued { uc.boards.drawCard(1, force = false, by = "second") }
        runBlocking { uc.workspace.exclusive { } }

        gate.countDown()
        val shared = first.get(5, TimeUnit.SECONDS)
        assertTrue(shared === second.get(5, TimeUnit.SECONDS), "쓰는 중인 작업에 합류하지 않았다")
        assertEquals("first", uc.drawnBy(1))
        assertEquals(1, fx.renderer.shown.size)
    }

    @Test fun `다시 연 보드에는 옛 보드의 쓰기 완료를 적지 않는다`() {
        val uc = opened()
        val ws = uc.workspace
        val gate = CountDownLatch(1)
        fx.renderer.writeHold = ws.now.board!!.cards[1].spec.previewId to gate
        val old = async { uc.boards.drawCard(1, force = true, by = "old") }
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))

        val before = ws.now.board!!.epoch
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }; ws.awaitBoardFilled()
        assertTrue(ws.now.board!!.epoch != before)
        val fresh = ws.now.board!!.cards[1].result

        gate.countDown()
        assertEquals("old", ((old.get(5, TimeUnit.SECONDS) as CardResult.Drawn).shot.by))
        assertTrue(ws.now.board!!.cards[1].result === fresh, "옛 보드의 쓰기가 새 보드의 카드를 덮었다")
    }

    @Test fun `빌드 안내로 전환하면 이전 세션을 닫고 입력으로도 새 세션을 열지 않는다`() {
        val uc = opened()
        val other = fx.previewFile("Platform").apply { appendText("actual fun platform() = 1\n") }
        fx.compiler.unbuilt = setOf("demo.PlatformKt")
        runBlocking {
            uc.boards.focus(0, "test")
            val closed = fx.renderer.closes.get()
            val sessions = fx.renderer.opened.size
            uc.tabs.openPreview(other.path, null, emptyMap(), "test")
            assertEquals(closed + 1, fx.renderer.closes.get())
            assertThrows<PhraseException> { runBlocking { uc.live.touch("tap", 1, 1, "test", settle = false) } }
            assertEquals(sessions, fx.renderer.opened.size)
            assertNull(uc.workspace.now.lastResult)
        }
    }

    @Test fun `클래스 없는 공통 파일은 다른 모듈의 빌드와 이전 오버레이를 건너뛰고 자기 빌드가 끝나면 그린다`() {
        val uc = fx.graph()
        fx.file.appendText("expect fun platform(): String\n")
        fx.compiler.unbuilt = setOf("demo.CardsKt")
        fx.compiler.overlay = fx.compiler.unbuilt
        fx.compiler.built = mapOf(":app" to fx.file.lastModified() + 1_000)
        val ws = uc.workspace
        runBlocking {
            repeat(2) {
                val opened = uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test")
                assertTrue(opened is OpenResult.Held)
                assertEquals(setOf("expect-actual"), ws.now.stale.keys)
                assertEquals(fx.file.canonicalPath, ws.now.current?.file?.location)
                assertNull(ws.now.lastResult)
                assertTrue(ws.now.board!!.cards.all { it.result == null })
            }
            assertTrue(fx.compiler.compiled.isEmpty())
            assertThrows<PhraseException> { runBlocking { uc.tabs.showPreview("test") } }
            assertNull(uc.tabs.catchUp("status"))
            uc.hotReload.applySave(listOf(fx.libFile.path), "test")
            val other = BuildChange(own = listOf(BuildOutput(fx.libOut.absolutePath)), outputsExist = true)
            uc.externalBuilds.applyBuild(other.copy(outputsExist = false), done = true)
            assertTrue(uc.renderWait.awaitRender(listOf(fx.file.path), timeoutMs = 500) is WaitResult.BoardDone)
            uc.externalBuilds.applyBuild(other, done = false)
            uc.externalBuilds.applyBuild(other, done = true)
            assertEquals(setOf("expect-actual"), ws.now.stale.keys)
            assertTrue(fx.renderer.shown.isEmpty() && fx.renderer.asides.isEmpty())
            fx.file.writeText(fx.file.readText().replace("package demo", "package moved").replace("Card0", "First") +
                "@Preview\nfun More() {}\n")
            uc.hotReload.applySave(listOf(fx.file.path), "test")
            val own = BuildChange(own = listOf(BuildOutput(File(fx.root, "app/build/classes").absolutePath)), outputsExist = true)
            val result = uc.externalBuilds.applyBuild(own, done = true)
            assertTrue(result is ExternalResult.Redrawn && result.result.ok)
            uc.boards.awaitFills()
            assertTrue(ws.now.stale.isEmpty())
            assertEquals("moved.CardsKt.First", ws.now.board!!.focusCard.spec.fqn)
            assertEquals(4, ws.now.board!!.cards.size)
            assertTrue(ws.now.board!!.cards.all { it.result?.ok == true })
        }
    }

    @Test fun `저장 뒤 링크 오류의 호출자가 actual뿐이면 다시 컴파일하지 않고 빌드를 안내한다`() {
        val uc = opened()
        fx.libFile.appendText("actual fun platform() = 1\n")
        fx.compiler.overlay = setOf("demo.CardsKt")
        fx.compiler.callers = listOf(fx.libFile)
        fx.compiler.broken = setOf(fx.libFile)
        fx.renderer.exceptions += "NoSuchMethodError: 'void demo.CardsKt.Wheel(int)'"
        val result = (uc.save() as ReloadResult.Rendered).result
        assertEquals(listOf(listOf(fx.file)), fx.compiler.compiled.toList())
        assertEquals(listOf(fx.libFile.canonicalPath), result.stale["expect-actual"]?.files)
        assertEquals(FailureKind.LINKAGE, result.shot.out.failure)
        assertEquals(result.stale.getValue("expect-actual").remedy, result.shot.out.message)
    }

    @Test fun `카드 링크 오류는 actual만 보류하고 일반 호출자를 컴파일해 복구한다`() {
        val uc = opened()
        val shared = fx.previewFile("Platform").apply { appendText("actual fun platform() = 1\n") }
        fx.compiler.overlay = setOf("lib.ThemeKt")
        fx.compiler.callers = listOf(shared, fx.file)
        fx.compiler.broken = setOf(shared)
        fx.renderer.exceptions += "NoSuchMethodError: 'void lib.ThemeKt.Wheel(int)'"
        val card = runBlocking { uc.boards.drawCardSnapshot(1, force = true, by = "test") }
        assertTrue((card.result as CardResult.Drawn).shot.ok)
        assertEquals(listOf(listOf(fx.file)), fx.compiler.compiled.toList())
        assertEquals(listOf(shared.canonicalPath), card.stale["expect-actual"]?.files)
        assertFalse(card.renderAnswer().ok)
    }
}
