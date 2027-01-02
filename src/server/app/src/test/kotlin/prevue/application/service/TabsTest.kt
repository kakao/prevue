package prevue.application.service

import app.cash.turbine.test
import kotlinx.coroutines.flow.filterIsInstance
import prevue.domain.model.Pointed
import java.nio.file.Files
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.future.future
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.server.fake.observedSource
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.awaitUntil
import prevue.domain.model.CardResult
import prevue.domain.model.TabMove
import prevue.domain.model.WorkspaceEvent
import prevue.domain.model.VacantTab
import prevue.domain.model.Vacancy
import prevue.domain.model.ReloadResult
import prevue.domain.model.WaitResult
import prevue.domain.policy.StaleReasons
import prevue.domain.policy.TabPolicy

class TabsTest {
    private val fx = Fixture()
    private val uc = fx.graph()
    private val ws = uc.workspace

    @AfterEach fun tearDown() = fx.close()

    private fun show(file: java.io.File, index: Int? = null, params: Map<String, String> = emptyMap()) =
        runBlocking { uc.tabs.openPreview(file.path, index, params, "test") }.also { ws.awaitBoardFilled() }

    @Test fun `다른 파일을 show 하면 새 탭이 열리고 앞 탭은 남는다`() {
        val screen = fx.file
        val card = fx.previewFile("NewsCard")
        assertEquals(TabMove.OPENED, show(screen).tab)
        assertEquals(TabMove.OPENED, show(card).tab)
        assertEquals(listOf(screen.canonicalPath, card.canonicalPath), ws.now.tabs.map { it.key })
        assertEquals(card.canonicalPath, ws.now.activeTab)
        assertEquals(card.canonicalPath, ws.now.board!!.file.id.location)

        assertEquals(TabMove.SWITCHED, show(screen).tab)
        assertEquals(screen.canonicalPath, ws.now.board!!.file.id.location)
        assertEquals(2, ws.now.tabs.size)
    }

    @Test fun `돌아가는 경로로 열어도 정규 경로의 탭 하나다`() {
        val screen = fx.file
        val roundabout = java.io.File(screen.parentFile, "../${screen.parentFile.name}/${screen.name}")
        show(roundabout)
        assertEquals(screen.canonicalPath, ws.now.board!!.file.id.location)
        show(screen)
        assertEquals(listOf(screen.canonicalPath), ws.now.tabs.map { it.key })
        assertEquals(screen.canonicalPath, ws.now.activeTab)
        assertEquals(screen.canonicalPath, ws.now.board!!.file.id.location)
    }

    @Test fun `심볼릭 링크와 원본은 같은 탭이며 원본이 다시 생기면 탭을 되살린다`() {
        val screen = fx.file
        val link = Files.createSymbolicLink(screen.resolveSibling("Alias.kt").toPath(), screen.toPath()).toFile()
        show(link)
        show(screen)
        assertEquals(listOf(screen.canonicalPath), ws.now.tabs.map { it.key })

        val text = screen.readText()
        assertTrue(screen.delete())
        runBlocking { uc.tabs.trackFiles(emptyList(), listOf(screen.observedSource().id)) }
        assertEquals(Vacancy.DELETED, ws.now.activeTabOrNull()?.vacant)

        screen.writeText(text)
        runBlocking { uc.tabs.trackFiles(listOf(screen.observedSource().id), emptyList()) }
        ws.awaitBoardFilled()
        assertEquals(listOf(screen.canonicalPath), ws.now.tabs.map { it.key })
        assertNull(ws.now.activeTabOrNull()?.vacant)
    }

    @Test fun `낡지 않은 탭을 되살릴 때는 파일을 읽지 않는다`() {
        val screen = fx.file
        show(screen)
        val epoch = ws.now.board!!.epoch
        show(fx.previewFile("NewsCard"))
        screen.writeText("package com.example\n")

        show(screen)
        assertEquals(epoch, ws.now.board!!.epoch)
        assertEquals(null, ws.now.tabs.single { it.key == screen.canonicalPath }.vacant)
    }

    @Test fun `되살릴 때는 화면부터 옮기고 한 장을 그린다`() {
        val screen = fx.file
        show(screen)
        show(fx.previewFile("NewsCard"))
        val shownAtRender = java.util.concurrent.CopyOnWriteArrayList<String?>()
        fx.renderer.onShow = { shownAtRender += ws.now.board?.file?.id?.location }

        show(screen)
        fx.renderer.onShow = null
        assertEquals(listOf(screen.canonicalPath), shownAtRender, "화면을 옮기기 전에 그렸다")
        assertEquals(ws.now.board!!.focusCard.spec, ws.now.current)
    }

    @Test fun `낡지 않은 탭으로 옮기면 보드를 되살리고 한 장만 그린다`() {
        val screen = fx.file
        show(screen, index = 1)
        val epoch = ws.now.board!!.epoch
        show(fx.previewFile("NewsCard"))
        fx.renderer.shown.clear()

        show(screen)
        assertEquals(epoch, ws.now.board!!.epoch, "되살린 보드가 아니라 새로 연 보드다")
        assertEquals(1, ws.now.board!!.focus, "보던 자리가 남아야 한다")
        assertEquals(listOf(ws.now.board!!.focusCard.spec), fx.renderer.shown.toList())
    }

    @Test fun `저장은 지금 보는 탭만 그리고 숨은 탭은 낡음 점을 찍는다`() {
        val screen = fx.file
        val card = fx.previewFile("NewsCard")
        show(screen); show(card)
        fx.renderer.shown.clear()

        runBlocking { uc.hotReload.applySave(listOf(card.path), "test") }; ws.awaitBoardFilled()
        assertEquals(setOf("NewsCard0", "NewsCard1"), fx.renderer.shown.map { it.functionName }.toSet())
        assertEquals(listOf(true, false), ws.now.tabViews().map { it.stale })

        screen.appendText("@Preview\nfun Card3() {}\n")
        fx.renderer.shown.clear()
        show(screen)
        assertEquals(4, ws.now.board!!.cards.size)
        assertEquals(setOf("Card0", "Card1", "Card2", "Card3"), fx.renderer.shown.map { it.functionName }.toSet())
        assertEquals(listOf(false, false), ws.now.tabViews().map { it.stale })
    }

    @Test fun `기다림은 지금 보는 탭을 답한다`() {
        val screen = fx.file
        val card = fx.previewFile("NewsCard")
        show(card); show(screen)
        runBlocking { uc.hotReload.applySave(listOf(card.path), "test") }
        val answer = runBlocking { uc.renderWait.awaitRender(listOf(card.path), 2_000) }
        assertTrue(answer is WaitResult.BoardDone, "$answer")
        assertEquals(screen.canonicalPath, (answer as WaitResult.BoardDone).file.id.location)
    }

    @Test fun `상한을 넘으면 가장 오래 안 본 탭을 닫는다`() {
        val files = (0 until TabPolicy.LIMIT).map { fx.previewFile("F$it", 1) }
        files.forEach { show(it) }
        show(files[0])
        val shown = show(fx.previewFile("F10", 1))
        assertEquals(files[1].canonicalPath, shown.closedTab)
        assertEquals(TabPolicy.LIMIT, ws.now.tabs.size)
        assertFalse(ws.now.tabs.any { it.key == files[1].canonicalPath })
    }

    @Test fun `지금 탭을 닫으면 바로 아래 탭으로 가고 맨 아래면 위 탭이며 마지막 탭을 닫으면 빈 화면이다`() {
        val first = fx.file
        val second = fx.previewFile("B")
        val third = fx.previewFile("C")
        show(first); show(second); show(third); show(first)

        val closed = runBlocking { uc.tabs.closeTab(first.path, "test") }
        assertEquals(second.canonicalPath, closed.active)
        assertEquals(second.canonicalPath, ws.now.board!!.file.id.location)
        show(third)
        runBlocking { uc.tabs.closeTab(third.path, "test") }
        assertEquals(second.canonicalPath, ws.now.activeTab)
        assertEquals(second.canonicalPath, ws.now.board!!.file.id.location)
        show(third)
        runBlocking { uc.tabs.closeTab(second.path, "test") }
        assertEquals(third.canonicalPath, ws.now.board!!.file.id.location)
        runBlocking { uc.tabs.closeTab(third.path, "test") }
        assertNull(ws.now.board); assertNull(ws.now.current); assertNull(ws.now.activeTab)
    }

    @Test fun `선택은 탭을 옮겨도 남고 그 탭을 닫을 때만 지운다`() {
        val first = fx.file
        val second = fx.previewFile("B")
        show(first)
        runBlocking { uc.live.select(first.path, 3, Pointed("Text", listOf("Text"), null, "Card0"), "viewer") }
        show(second)
        assertEquals(first.path, ws.now.selection?.file)
        runBlocking { uc.tabs.closeTab(second.path, "test") }
        assertEquals(first.path, ws.now.selection?.file)
        runBlocking { uc.tabs.closeTab(first.path, "test") }
        assertNull(ws.now.selection)
    }

    @Test fun `파일과 함수로 열면 그 함수의 첫 카드에 선 보드로 연다 — 숨은 탭도 같고 한 장 진입은 아니다`() {
        show(fx.previewFile("B"))
        runBlocking { uc.tabs.openFile(fx.file.observedSource().id, "Card1", "test") }
        ws.awaitBoardFilled()
        assertEquals(fx.file.canonicalPath, ws.now.activeTab)
        assertEquals(1, ws.now.board!!.focus)
        assertFalse(ws.now.interactive)

        show(fx.previewFile("C"))
        runBlocking { uc.tabs.openFile(fx.file.observedSource().id, "Card2", "test") }
        ws.awaitBoardFilled()
        assertEquals(2, ws.now.board!!.focus)
    }

    @Test fun `지금 탭을 다시 열면 그리지 않고 한 장 보기면 보드로 나가기만 한다`() {
        show(fx.file)
        val epoch = ws.now.board!!.epoch
        fx.renderer.shown.clear()
        assertNull(runBlocking { uc.tabs.openFile(fx.file.observedSource().id, "Card2", "test") })
        assertEquals(epoch, ws.now.board!!.epoch)
        assertEquals(emptyList<Any>(), fx.renderer.shown.toList())

        runBlocking { uc.boards.focus(0, by = "test") }
        assertTrue(ws.now.interactive)
        assertNull(runBlocking { uc.tabs.openFile(fx.file.observedSource().id, null, "test") })
        assertFalse(ws.now.interactive)
        assertEquals(epoch, ws.now.board!!.epoch)
    }

    @Test fun `탭을 옮기면 인터랙티브가 끝난다`() {
        show(fx.file)
        runBlocking { uc.boards.focus(0, by = "test") }
        show(fx.previewFile("B"))
        assertFalse(ws.now.interactive)
    }

    @Test fun `숨은 사이에 끝난 쓰기는 그 탭의 보드에 바로 적고 되살릴 때 다시 그리지 않는다`() {
        val screen = fx.file
        show(screen)
        val gate = CountDownLatch(1)
        fx.renderer.writeHold = ws.now.board!!.cards[1].spec.previewId to gate
        val pending = CompletableFuture.supplyAsync { runBlocking { uc.boards.drawCard(1, force = true, by = "held") } }
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))
        show(fx.previewFile("B"))
        gate.countDown()
        assertEquals("held", (pending.get(5, TimeUnit.SECONDS) as CardResult.Drawn).shot.by)
        val hidden = ws.now.tabs.single { it.key == screen.canonicalPath }.board!!.cards[1]
        assertEquals("held", (hidden.result as CardResult.Drawn).shot.by)
        fx.renderer.shown.clear()

        show(screen)
        assertEquals(listOf(ws.now.board!!.focusCard.spec), fx.renderer.shown.toList())
        assertEquals("held", (ws.now.board!!.cards[1].result as CardResult.Drawn).shot.by)
        assertNull(ws.now.board!!.cards[1].writing)
    }

    private fun <T> queued(block: suspend () -> T): CompletableFuture<T> = fx.scope.future(start = CoroutineStart.UNDISPATCHED) { block() }

    private fun openedWritingCard1(gate: CountDownLatch) {
        fx.renderer.onShow = { if (it.functionName == "Card1") fx.renderer.writeHold = it.previewId to gate }
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))
        fx.renderer.onShow = null
        runBlocking { uc.boards.awaitFills() }
    }

    @Test fun `되살리는 도중에 끝난 쓰기도 잃지 않고 보드가 다 찬다`() {
        val gate = CountDownLatch(1)
        openedWritingCard1(gate)
        show(fx.previewFile("B"))
        val hidden = { ws.now.tabs.single { it.key == fx.file.canonicalPath }.board!!.cards[1] }
        assertNull(hidden().result)
        fx.renderer.onLost = {
            fx.renderer.onLost = null
            gate.countDown()
            awaitUntil("되살리는 도중의 완료") { hidden().result != null }
        }
        fx.renderer.shown.clear()

        show(fx.file)
        assertNull(fx.renderer.onLost)
        assertEquals(listOf(ws.now.board!!.focusCard.spec), fx.renderer.shown.toList())
    }

    @Test fun `쓰는 중에 숨었다 돌아온 카드는 다시 그리지 않고 그 쓰기에 합류한다`() {
        val gate = CountDownLatch(1)
        openedWritingCard1(gate)
        show(fx.previewFile("B"))
        fx.renderer.shown.clear()
        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
        val joined = queued { uc.boards.drawCard(1, force = false, by = "back") }
        runBlocking { ws.exclusive { } }
        assertFalse(joined.isDone)

        gate.countDown()
        assertEquals(1, (joined.get(5, TimeUnit.SECONDS) as CardResult.Drawn).index)
        ws.awaitBoardFilled()
        assertEquals(listOf(ws.now.board!!.focusCard.spec), fx.renderer.shown.toList())
    }

    @Test fun `다시 쓰는 중에 앞 그림이 지워진 카드도 되살릴 때 그 쓰기를 기다리고 다시 그리지 않는다`() {
        show(fx.file)
        val gate = CountDownLatch(1)
        val card = ws.now.board!!.cards[1]
        fx.renderer.writeHold = card.spec.previewId to gate
        val held = queued { uc.boards.drawCard(1, force = true, by = "held") }
        assertTrue(fx.renderer.writeEntered.tryAcquire(5, TimeUnit.SECONDS))
        show(fx.previewFile("B"))
        java.io.File((card.result as CardResult.Drawn).shot.out.image!!.absolutePath).delete()
        fx.renderer.shown.clear()

        runBlocking { uc.tabs.openPreview(fx.file.path, null, emptyMap(), "test"); uc.boards.awaitFills() }
        assertNull(ws.now.board!!.cards[1].result)
        gate.countDown()
        held.get(5, TimeUnit.SECONDS)
        assertEquals("held", (ws.now.board!!.cards[1].result as CardResult.Drawn).shot.by)
        assertEquals(listOf(ws.now.board!!.focusCard.spec), fx.renderer.shown.toList())
    }

    @Test fun `닫은 탭의 늦은 완료는 버린다`() {
        val gate = CountDownLatch(1)
        openedWritingCard1(gate)
        val held = queued { uc.boards.drawCard(1, force = false, by = "held") }
        runBlocking { ws.exclusive { } }
        assertFalse(held.isDone)
        show(fx.previewFile("B"))
        runBlocking { uc.tabs.closeTab(fx.file.path, "test") }
        val before = ws.now

        gate.countDown()
        assertTrue(held.get(5, TimeUnit.SECONDS) is CardResult.Drawn)
        assertEquals(before, ws.now)
    }

    @Test fun `숨은 사이에 지워진 그림만 다시 그린다`() {
        val screen = fx.file
        show(screen)
        val gone = ws.now.board!!.cards[2]
        show(fx.previewFile("B"))
        assertFalse(gone.spec.previewId in ws.now.keepIds())
        java.io.File((gone.result as CardResult.Drawn).shot.out.image!!.absolutePath).delete()
        fx.renderer.shown.clear()

        show(screen)
        assertEquals(listOf(ws.now.board!!.focusCard.spec, gone.spec), fx.renderer.shown.toList())
    }

    @Test fun `Gradle 산출물보다 새 파일은 그리기 전에 컴파일한다 — 숨은 탭은 낡고 같은 내용은 다시 안 한다`() {
        val screen = fx.file.apply { setLastModified(1_000_000) }
        val card = fx.previewFile("NewsCard").apply { setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        show(screen)
        assertTrue(fx.compiler.compiled.isEmpty(), "Gradle이 구운 내용은 컴파일하지 않는다")

        show(card)
        assertEquals(listOf(listOf(card.canonicalFile)), fx.compiler.compiled.toList())
        assertEquals(listOf(true, false), ws.now.tabViews().map { it.stale })

        show(screen); show(card)
        assertEquals(1, fx.compiler.compiled.size, "같은 내용은 다시 컴파일하지 않는다")
    }

    @Test fun `Gradle 산출물이 소스보다 새로워도 프리뷰 클래스가 거기 없으면 그리기 전에 컴파일한다`() {
        val card = fx.previewFile("NewsCard").apply { setLastModified(1_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        fx.compiler.unbuilt = setOf("demo.NewsCardKt")
        show(card)
        assertEquals(listOf(listOf(card.canonicalFile)), fx.compiler.compiled.toList())

        show(fx.file.apply { setLastModified(1_000_000) }); show(card)
        assertEquals(1, fx.compiler.compiled.size, "산출물에 있는 파일 · 이미 읽은 내용은 컴파일하지 않는다")
    }

    @Test fun `감시가 알린 새 파일은 산출물 시각을 몰라도 열 때 컴파일한다`() {
        show(fx.file)
        val card = fx.previewFile("NewsCard")
        ws.noteCreated(listOf(card.observedSource().id), emptyList())
        show(card)
        assertEquals(listOf(listOf(card.canonicalFile)), fx.compiler.compiled.toList())
        assertTrue(ws.now.newFiles.isEmpty())
    }

    @Test fun `여는 파일이 최신이어도 빌드 뒤에 바뀐 소스가 있으면 첫 그림 전에 함께 컴파일한다`() {
        val screen = fx.file.apply { setLastModified(1_000_000) }
        val callee = java.io.File(fx.srcRoot, "demo/Callee.kt").apply { writeText("package demo\nval inset = 1\n"); setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        ws.noteCreated(listOf(callee.observedSource().id), emptyList())

        show(screen)

        assertEquals(listOf(listOf(screen.canonicalFile, callee.canonicalFile)), fx.compiler.compiled.toList())
        assertTrue(ws.now.newFiles.isEmpty())
        assertEquals(1, fx.renderer.codeChanges)
    }

    @Test fun `앞 서버의 오버레이에 그 내용이 있으면 빌드보다 새 파일도 컴파일 없이 연다`() {
        val card = fx.previewFile("NewsCard").apply { setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        fx.compiler.kept = mapOf(card.canonicalPath to card.readText())
        show(card)
        assertTrue(fx.compiler.compiled.isEmpty())

        val other = fx.previewFile("Other").apply { setLastModified(4_000_000) }
        fx.compiler.kept = mapOf(other.canonicalPath to "old")
        show(other)
        assertEquals(listOf(listOf(other.canonicalFile)), fx.compiler.compiled.toList(), "이어 쓴 뒤에 또 바뀐 파일은 컴파일한다")
    }

    @Test fun `Gradle이 따라잡은 새 파일만 남았으면 최신 파일은 컴파일 없이 연다`() {
        val screen = fx.file.apply { setLastModified(1_000_000) }
        val built = java.io.File(fx.srcRoot, "demo/Built.kt").apply { writeText("package demo\n"); setLastModified(1_500_000) }
        ws.noteCreated(listOf(built.observedSource().id), emptyList())
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        show(screen)
        assertTrue(fx.compiler.compiled.isEmpty())
    }

    @Test fun `콜드 렌더러는 열기 전 컴파일 동안 따로 한 장 그려 데우고 첫 그림은 컴파일 뒤에 그린다`() {
        val card = fx.previewFile("NewsCard").apply { setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        show(card)
        assertEquals(listOf(listOf(card.canonicalFile)), fx.compiler.compiled.toList())
        assertEquals(1, fx.renderer.asides.size)
        assertTrue(fx.renderer.asides.single().previewId.endsWith("-warm"))
        assertTrue(fx.renderer.shown.none { it.previewId.endsWith("-warm") })
        assertFalse(ws.now.board!!.focusCard.spec.previewId.endsWith("-warm"))
        assertEquals(1, fx.renderer.codeChanges)

        val other = fx.previewFile("Other").apply { setLastModified(3_000_000) }
        show(other)
        assertEquals(1, fx.renderer.asides.size, "한 번 그린 렌더러는 다시 데우지 않는다")
    }

    @Test fun `새 파일은 옛 산출물에 클래스가 없어 데우지 않는다`() {
        val card = fx.previewFile("NewsCard")
        ws.noteCreated(listOf(card.observedSource().id), emptyList())
        show(card)
        assertTrue(fx.renderer.asides.isEmpty())
    }

    @Test fun `빌드 뒤에 바뀐 여는 파일은 옛 산출물에 클래스가 있어 컴파일하는 동안 데운다`() {
        val card = fx.previewFile("NewsCard").apply { setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        ws.noteCreated(listOf(card.observedSource().id), emptyList())
        show(card)
        assertEquals(listOf(listOf(card.canonicalFile)), fx.compiler.compiled.toList())
        assertEquals(1, fx.renderer.asides.size)
        assertTrue(fx.renderer.shown.none { it.previewId.endsWith("-warm") })
    }

    @Test fun `Gradle 산출물에 클래스가 없는 새 파일은 데우지 않는다`() {
        val card = fx.previewFile("NewsCard").apply { setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        fx.compiler.unbuilt = setOf("demo.NewsCardKt")
        ws.noteCreated(listOf(card.observedSource().id), emptyList())
        show(card)
        assertTrue(fx.renderer.asides.isEmpty())
    }

    @Test fun `시드 적재가 끝나기 전에 열면 적재를 기다려 시드와 함께 컴파일한다`() {
        val screen = fx.file.apply { setLastModified(1_000_000) }
        val callee = java.io.File(fx.srcRoot, "demo/Callee.kt").apply { writeText("package demo\nval inset = 1\n"); setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        val noting = kotlinx.coroutines.Job()
        ws.seededBy(noting)

        val opened = CompletableFuture.supplyAsync { show(screen) }
        org.junit.jupiter.api.assertThrows<java.util.concurrent.TimeoutException> { opened.get(300, TimeUnit.MILLISECONDS) }
        ws.noteCreated(listOf(callee.observedSource().id), emptyList())
        noting.complete()
        opened.get(10, TimeUnit.SECONDS)

        assertEquals(listOf(listOf(screen.canonicalFile, callee.canonicalFile)), fx.compiler.compiled.toList())
        assertTrue(ws.now.newFiles.isEmpty())
    }

    @Test fun `시드 적재가 끝나기 전에 연 새 파일은 적재 뒤에 새 파일로 보고 데우지 않는다`() {
        val card = fx.previewFile("NewsCard").apply { setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        fx.compiler.unbuilt = setOf("demo.NewsCardKt")
        val noting = kotlinx.coroutines.Job()
        ws.seededBy(noting)

        val opened = CompletableFuture.supplyAsync { show(card) }
        org.junit.jupiter.api.assertThrows<java.util.concurrent.TimeoutException> { opened.get(300, TimeUnit.MILLISECONDS) }
        ws.noteCreated(listOf(card.observedSource().id), emptyList())
        noting.complete()
        opened.get(10, TimeUnit.SECONDS)

        assertTrue(fx.renderer.asides.isEmpty())
    }

    @Test fun `여는 파일만 실패하고 함께 실을 새 파일이 없으면 다시 하지 않는다`() {
        val card = fx.previewFile("NewsCard").apply { setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        fx.compiler.ok = false
        show(card)
        assertEquals(1, fx.compiler.compiled.size)
    }

    @Test fun `여는 파일이 부르는 새 파일은 처음부터 함께 실어 한 번에 성공한다`() {
        show(fx.file)
        val card = fx.previewFile("NewsCard")
        val needed = fx.previewFile("Needed")
        ws.noteCreated(listOf(card.observedSource().id, needed.observedSource().id), emptyList())
        fx.compiler.needs = setOf(needed.canonicalFile)
        fx.compiler.compiled.clear()
        show(card)
        assertEquals(listOf(listOf(card.canonicalFile, needed.canonicalFile)), fx.compiler.compiled.toList())
        assertTrue(ws.now.newFiles.isEmpty())
        assertNull(ws.now.lastCompileFailure)
    }

    @Test fun `열기 전 컴파일이 실패하면 기다림이 빈 그림 대신 컴파일 오류로 답한다`() {
        show(fx.file)
        val card = fx.previewFile("NewsCard")
        val link = Files.createSymbolicLink(card.resolveSibling("NewsAlias.kt").toPath(), card.toPath()).toFile()
        ws.noteCreated(listOf(card.observedSource().id), emptyList())
        fx.compiler.ok = false
        show(link)
        val answer = runBlocking { uc.renderWait.awaitRender(listOf(link.path), 2_000) }
        assertTrue(answer is WaitResult.CompileFailed, "$answer")
        assertEquals(setOf(card.observedSource().id), ws.now.newFiles, "남의 탓일 수 있는 실패면 다음 컴파일이 다시 싣는다")

        fx.compiler.ok = true
        show(card)
        assertNull(ws.now.lastCompileFailure)
        assertFalse("compile" in ws.now.stale)
    }
    @Test fun `지금 탭의 파일이 프리뷰를 잃으면 빈 탭이 되고 되살리면 다시 연다`() {
        val card = fx.previewFile("NewsCard")
        show(card)
        fx.renderer.shown.clear()
        runBlocking {
            ws.events.filterIsInstance<WorkspaceEvent.TabVacated>().test {
                card.writeText("package demo\nfun NewsCard0() {}\n")
                assertEquals(ReloadResult.NothingShown, uc.hotReload.applySave(listOf(card.path), "test"))
                assertNull(ws.now.board)
                assertEquals(Vacancy.NO_PREVIEWS, ws.now.tabViews().single().vacant)
                assertTrue(fx.renderer.shown.isEmpty(), "옛 함수로 그리지 않는다")
                awaitItem()
                uc.hotReload.applySave(listOf(card.path), "test")
                expectNoEvents()
            }
        }

        card.writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun NewsCard0() {}\n")
        assertTrue(runBlocking { uc.hotReload.applySave(listOf(card.path), "test") } is ReloadResult.Rendered)
        ws.awaitBoardFilled()
        assertEquals(1, ws.now.board!!.cards.size)
        assertNull(ws.now.tabViews().single().vacant)
    }

    @Test fun `지금 탭의 파일이 지워지면 빈 탭이고 다시 생기면 다시 연다`() {
        val card = fx.previewFile("NewsCard")
        show(card)
        val text = card.readText()
        card.delete()
        runBlocking { uc.tabs.trackFiles(emptyList(), listOf(card.observedSource().id)) }
        assertNull(ws.now.board)
        assertEquals(Vacancy.DELETED, ws.now.tabViews().single().vacant)
        card.writeText(text)
        runBlocking { uc.tabs.trackFiles(listOf(card.observedSource().id), emptyList()) }
        ws.awaitBoardFilled()
        assertEquals(2, ws.now.board!!.cards.size)
        assertNull(ws.now.tabViews().single().vacant)
    }

    @Test fun `숨은 탭의 파일이 지워진 뒤 옮기면 빈 탭이다`() {
        val screen = fx.file
        val card = fx.previewFile("NewsCard")
        show(screen); show(card)
        runBlocking { uc.hotReload.applySave(listOf(card.path), "test") }; ws.awaitBoardFilled()
        screen.delete()
        val failure = runCatching { runBlocking { uc.tabs.openPreview(screen.path, null, emptyMap(), "viewer") } }.exceptionOrNull()
        assertTrue(failure is VacantTab, "빈 탭은 VacantTab 으로 답한다: $failure")
        assertEquals(screen.canonicalPath, ws.now.activeTab)
        assertNull(ws.now.board); assertNull(ws.now.current)
        assertEquals(Vacancy.DELETED, ws.now.tabViews().first { it.active }.vacant)
        assertEquals(listOf(screen.canonicalPath, card.canonicalPath), ws.now.tabs.map { it.key })
    }

    @Test fun `빈 탭으로 옮겨 가며 닫으면 빈 화면으로 끝난다`() {
        val screen = fx.file
        val card = fx.previewFile("NewsCard")
        show(screen); show(card)
        screen.delete()
        runBlocking { uc.tabs.closeTab(card.path, "viewer") }
        assertEquals(screen.canonicalPath, ws.now.activeTab)
        assertEquals(Vacancy.DELETED, ws.now.tabViews().single().vacant)
    }
    @Test fun `빈 탭을 되살리면 보던 카드로 가고 파일 없는 reload 도 되살린다`() {
        val card = fx.previewFile("NewsCard", n = 3)
        show(card, index = 2)
        card.writeText("package demo\nfun NewsCard0() {}\n")
        runBlocking { uc.hotReload.applySave(listOf(card.path), "test") }
        assertNull(ws.now.board)
        fx.previewFile("NewsCard", n = 3)
        assertTrue(runBlocking { uc.hotReload.applySave(emptyList(), "reload") } is ReloadResult.Rendered)
        ws.awaitBoardFilled()
        assertEquals(2, ws.now.board!!.focus, "보던 카드로 돌아와야 한다")
    }

    @Test fun `빈 탭의 저장이 컴파일에 실패하면 낡음이 남고 wait 가 그것으로 답한다`() {
        val card = fx.previewFile("NewsCard")
        show(card)
        card.writeText("package demo\nfun NewsCard0() {}\n")
        runBlocking { uc.hotReload.applySave(listOf(card.path), "test") }
        val vacant = runCatching { runBlocking { uc.renderWait.awaitRender(listOf(card.path), 2_000) } }.exceptionOrNull()
        assertTrue(vacant is VacantTab, "빈 탭은 지난 그림이 아니라 그 까닭으로 답한다: $vacant")

        fx.compiler.ok = false
        card.writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\n@Preview\nfun NewsCard0() { oops }\n")
        assertEquals(ReloadResult.NothingShown, runBlocking { uc.hotReload.applySave(listOf(card.path), "test") })
        assertTrue("compile" in ws.now.stale)
        assertNull(ws.now.board)
        val failed = runCatching { runBlocking { uc.renderWait.awaitRender(listOf(card.path), 2_000) } }.exceptionOrNull()
        assertTrue(failed != null && failed !is VacantTab, "컴파일 실패로 답한다: $failed")
    }

    @Test fun `Gradle 빌드보다 새 expect actual 파일을 열면 컴파일하지 않고 Gradle 빌드 필요로 세운다`() {
        val file = java.io.File(fx.srcRoot, "demo/Platform.kt").apply {
            parentFile.mkdirs()
            writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\nexpect fun platform(): String\n@Preview\nfun Platform0() {}\n")
        }
        fx.compiler.built = mapOf(":app" to file.lastModified() - 60_000)
        fx.compiler.compiled.clear()
        show(file)
        assertTrue(fx.compiler.compiled.isEmpty(), "핫 컴파일로 보냈다: ${fx.compiler.compiled}")
        assertEquals(listOf(file.canonicalPath), ws.now.stale[StaleReasons.EXPECT_ACTUAL]?.files)
        assertFalse(StaleReasons.COMPILE in ws.now.stale)
        assertEquals(file.canonicalPath, ws.now.board!!.file.id.location)

        file.writeText(file.readText().replace("expect fun platform(): String\n", ""))
        runBlocking { uc.hotReload.applySave(listOf(fx.srcRoot.path + "/demo/../demo/Platform.kt"), "test") }
        assertFalse(StaleReasons.EXPECT_ACTUAL in ws.now.stale, "열며 붙잡은 파일을 다른 경로 모양의 저장이 풀지 못했다")
    }

    @Test fun `새 공통 파일은 데우지 않고 다른 새 파일만 컴파일하며 선언을 지우면 그린다`() {
        val file = fx.previewFile("Platform").apply { appendText("actual fun platform() = 1\n") }
        val seed = fx.previewFile("Other")
        fx.compiler.built = mapOf(":app" to minOf(seed.lastModified(), file.lastModified()) - 60_000)
        fx.compiler.unbuilt = setOf("demo.PlatformKt")
        val created = listOf(file.observedSource(), seed.observedSource())
        uc.sourceFiles.update(created, emptyList())
        ws.noteCreated(created.map { it.id }, emptyList())
        runBlocking { uc.tabs.openPreview("demo.PlatformKt.Platform0", null, emptyMap(), "test") }
        assertEquals(listOf(listOf(seed)), fx.compiler.compiled.toList())
        assertTrue(fx.renderer.asides.isEmpty() && fx.renderer.shown.isEmpty())
        assertEquals(setOf(StaleReasons.EXPECT_ACTUAL), ws.now.stale.keys)
        assertFalse(ws.now.interactive)
        assertNull(ws.now.work)

        file.writeText(file.readText().replace("actual fun", "fun"))
        val result = runBlocking { uc.hotReload.applySave(listOf(file.path), "test") }
        assertTrue(result is ReloadResult.Rendered && result.result.ok)
        ws.awaitBoardFilled()
        assertFalse(ws.now.board!!.needsGradleBuild)
        assertTrue(ws.now.stale.isEmpty())
    }

    @Test fun `최신 expect actual 파일을 열 때는 빌드 뒤에 바뀐 소스만 컴파일하고 붙잡지 않는다`() {
        val file = java.io.File(fx.srcRoot, "demo/Platform.kt").apply {
            parentFile.mkdirs()
            writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\nexpect fun platform(): String\n@Preview\nfun Platform0() {}\n")
            setLastModified(1_000_000)
        }
        val callee = java.io.File(fx.srcRoot, "demo/Callee.kt").apply { writeText("package demo\nval inset = 1\n"); setLastModified(3_000_000) }
        fx.compiler.built = mapOf(":app" to 2_000_000L)
        ws.noteCreated(listOf(callee.observedSource().id), emptyList())
        show(file)
        assertEquals(listOf(listOf(callee.canonicalFile)), fx.compiler.compiled.toList())
        assertFalse(StaleReasons.EXPECT_ACTUAL in ws.now.stale, "바뀌지 않은 파일을 Gradle 빌드 필요로 세웠다")
        assertTrue(ws.now.newFiles.isEmpty())
    }

    @Test fun `빈 탭을 expect actual 파일 저장으로 되살리면 컴파일하지 않고 Gradle 빌드 필요로 세운다`() {
        val card = fx.previewFile("NewsCard")
        show(card)
        card.writeText("package demo\nfun NewsCard0() {}\n")
        runBlocking { uc.hotReload.applySave(listOf(card.path), "test") }
        assertEquals(Vacancy.NO_PREVIEWS, ws.now.tabViews().single().vacant)

        card.writeText("package demo\nimport androidx.compose.ui.tooling.preview.Preview\nactual fun platform(): String = \"android\"\n@Preview\nfun NewsCard0() {}\n")
        fx.compiler.compiled.clear()
        val result = runBlocking { uc.hotReload.applySave(listOf(card.path), "test") }
        assertTrue(result is ReloadResult.Rendered, "$result")
        assertTrue(fx.compiler.compiled.isEmpty(), "핫 컴파일로 보냈다: ${fx.compiler.compiled}")
        assertEquals(listOf(card.absolutePath), ws.now.stale[StaleReasons.EXPECT_ACTUAL]?.files)
        assertFalse(StaleReasons.COMPILE in ws.now.stale)
        assertNull(ws.now.tabViews().single().vacant)
    }

    @Test fun `파라미터를 주고 탭을 열면 그 탭의 카드 전부에 적용되어 그려진다`() {
        show(fx.file, params = mapOf("uiMode" to "night"))
        val cards = ws.now.board!!.cards
        assertTrue(cards.size >= 2)
        assertTrue(cards.all { it.spec.params["uiMode"] == "night" })
        assertEquals(cards.map { it.spec.previewId }.toSet(), fx.renderer.shown.map { it.previewId }.toSet())
        assertTrue(fx.renderer.shown.all { it.params["uiMode"] == "night" })
    }
}
