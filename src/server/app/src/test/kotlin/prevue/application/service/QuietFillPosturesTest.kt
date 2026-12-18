package prevue.application.service

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.application.domain.model.DeviceInsetInputs
import prevue.application.domain.model.DeviceModel
import prevue.application.domain.model.ScreenSize
import prevue.application.lang.Clock
import prevue.server.fake.Fixture
import prevue.server.fake.awaitBoardFilled
import prevue.server.fake.awaitUntil
import prevue.server.fake.TestGraph

class QuietFillPosturesTest {
    private val fx = Fixture()

    @AfterEach fun tearDown() = fx.close()

    private val fold8 = ScreenSize.Device(DeviceModel.GALAXY_Z_FOLD8)
    private val barKeys = DeviceModel.entries.map { it.id }
    private val cells = barKeys.size - 1
    private val phone = cells + 3
    private val fold = cells + 6

    private fun opened(quietMs: Long = 0): TestGraph =
        fx.graph(Clock(System::currentTimeMillis), quietMs = quietMs).also {
            runBlocking { it.tabs.openPreview(fx.file.path, null, emptyMap(), "test") }
            it.workspace.awaitBoardFilled()
        }

    private fun TestGraph.pick(size: ScreenSize?) = runBlocking { boards.focus(0, by = "test", size = size) }

    private fun TestGraph.drawn(): Map<ScreenSize, String> = status.read().postures.mapValues { it.value.out.preview.previewId }

    private fun TestGraph.awaitDrawn(count: Int) = awaitUntil("자세별 그림 ${count}장 — 지금 ${drawn().keys}") { drawn().size == count }

    private fun TestGraph.id() = workspace.now.board!!.focusCard.spec.previewId

    private fun postureAsides() = fx.renderer.asides.filter { '@' in it.previewId }

    private fun asideKeys(): List<String> = postureAsides().map { it.previewId.substringAfter('@') }

    @Test fun `폴더블을 고르면 접기 버튼이 갈 자세부터 다른 자세, 원래 크기, 그다음 막대 칸을 왼쪽부터 옆 태스크에 그린다`() {
        val uc = opened()
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        val id = uc.id()
        assertEquals(listOf("fold8-folded", "fold8-land", "fold8-right", "fold8-folded-land", "fold8-folded-land-right", "original") + (barKeys - "fold8"), asideKeys())
        assertEquals("spec:width=1248px,height=1972px,dpi=420", postureAsides()[0].params["device"])
        assertEquals("spec:width=1848px,height=2448px,dpi=420", postureAsides()[1].params["device"])
        assertEquals(listOf(id to "$id@fold8"), fx.renderer.copies)
        assertTrue(fold8 !in uc.drawn(), "지금 자세는 싣지 않는다 — ${uc.drawn()}")
        assertTrue(uc.workspace.now.keepIds().containsAll((listOf("fold8-folded", "fold8-land", "fold8-right", "fold8-folded-land", "fold8-folded-land-right", "original") + barKeys).map { "$id@$it" }))
    }

    @Test fun `기기에서는 막대 칸을 기기의 펼친 세로 자세로 그리고 원래 크기는 소스 그대로 그리며 dp 크기는 그리지 않는다`() {
        val uc = opened()
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        val byKey = postureAsides().associateBy { it.previewId.substringAfter('@') }
        assertTrue(byKey.keys.none { it in setOf("320x640", "673x841") }, "${byKey.keys}")
        assertEquals(uc.workspace.now.board!!.focusCard.spec.params, byKey.getValue("original").params)
        assertEquals("spec:width=1080px,height=2340px,dpi=480", byKey.getValue("s26").params["device"])
        assertEquals("spec:width=2853px,height=2007px,dpi=480,orientation=landscape", byKey.getValue("duo").params["device"])
    }

    @Test fun `폰은 돌린 자세 다음 원래 크기, 그 뒤에 막대 칸을 그린다`() {
        val uc = opened()
        uc.pick(ScreenSize.Device(DeviceModel.GALAXY_S26))
        uc.awaitDrawn(phone)
        assertEquals(listOf("s26-land", "s26-land-right", "original") + (barKeys - "s26"), asideKeys())
    }

    @Test fun `인터랙티브를 켜기만 해도 기기 칸을 모두 그리고 원래 크기는 복사하지 않는다`() {
        val uc = opened()
        uc.pick(null)
        uc.awaitDrawn(barKeys.size)
        assertEquals(barKeys, asideKeys())
        assertEquals(emptyList<Any>(), fx.renderer.copies)
        assertTrue(ScreenSize.Original !in uc.drawn())
    }

    @Test fun `보기 모드에서는 그리지 않는다`() {
        val uc = opened()
        assertEquals(null, uc.workspace.now.livePostures())
        assertEquals(null, uc.workspace.now.postures)
        assertEquals(emptyList<Any>(), fx.renderer.asides)
    }

    @Test fun `같은 기기 안에서 접으면 다시 그리지 않고 펼친 첫 장까지 바로 싣는다`() {
        val uc = opened()
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        val round = uc.workspace.now.postures!!.round
        runBlocking { uc.live.resize(fold8.copy(folded = true), "viewer") }
        assertEquals(round, uc.workspace.now.postures!!.round)
        assertTrue(fold8 in uc.drawn() && fold8.copy(folded = true) !in uc.drawn(), "${uc.drawn().keys}")
        assertEquals(fold, uc.drawn().size)
        assertEquals(fold, postureAsides().size)
    }

    @Test fun `코드가 같으면 다른 칸으로 바꿔도 회차를 잇고 그린 칸을 다시 그리지 않는다`() {
        val uc = opened()
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        val round = uc.workspace.now.postures!!.round
        runBlocking { uc.live.resize(ScreenSize.Dp(673, 841), "viewer") }
        assertEquals(round, uc.workspace.now.postures!!.round)
        uc.awaitDrawn(barKeys.size)
        assertEquals(barKeys.toSet(), uc.drawn().keys.map { it.key }.toSet())
        assertEquals(fold, postureAsides().size)
    }

    @Test fun `다른 기기로 바꾸면 그 기기의 빠진 자세만 그리고 옛 기기의 자세는 뺀다`() {
        val uc = opened()
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        runBlocking { uc.live.resize(ScreenSize.Device(DeviceModel.GALAXY_S26), "viewer") }
        uc.awaitDrawn(phone)
        assertEquals(listOf("s26-land", "s26-land-right"), asideKeys().drop(fold))
        assertTrue(uc.workspace.now.postures!!.shots.keys.none { it is ScreenSize.Device && it.model == DeviceModel.GALAXY_Z_FOLD8 && it != fold8 })
    }

    @Test fun `막대 칸도 기기 자세도 아닌 크기는 라이브 첫 장을 복사하지 않고 막대 칸을 모두 그린다`() {
        val uc = opened()
        uc.pick(ScreenSize.Dp(400, 800))
        uc.awaitDrawn(barKeys.size)
        assertEquals(emptyList<Any>(), fx.renderer.copies)
        assertEquals(barKeys, asideKeys())
    }

    @Test fun `옆 태스크는 기기 자세마다 그 기기의 인셋을 전달하고 비기기 칸에는 전달하지 않는다`() {
        val uc = opened()
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        val asides = postureAsides()
        val devices = asides.filter { it.params.containsKey("prevueDevice") }
        assertTrue(devices.isNotEmpty())
        val byKey = DeviceModel.entries.flatMap { it.postures }.associateBy { it.key }
        devices.forEach {
            assertEquals("true", it.params["showSystemUi"], it.previewId)
            assertEquals(DeviceInsetInputs.of(byKey.getValue(it.previewId.substringAfter('@'))).values, it.appInsets, it.previewId)
        }
        assertTrue(asides.filterNot { it in devices }.all { it.appInsets == null })
    }

    @Test fun `저장하면 낡은 그림을 바로 빼고 새 코드로 다시 그린다`() {
        val uc = opened()
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        val round = uc.workspace.now.postures!!.round
        val gate = CountDownLatch(1)
        fx.renderer.asideGate = gate
        runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "test") }
        try {
            assertTrue(uc.workspace.now.postures!!.round > round)
            assertEquals(emptyMap<ScreenSize, String>(), uc.drawn(), "저장 직후에 옛 그림이 실렸다")
        } finally {
            gate.countDown()
            fx.renderer.asideGate = null
        }
        uc.awaitDrawn(fold)
        assertEquals(fold * 2, postureAsides().size)
        assertEquals("fold8-folded", asideKeys()[fold], "저장 뒤 접기 버튼이 갈 자세를 먼저 그린다")
    }

    @Test fun `그리는 도중에 크기를 바꾸면 그 그림을 싣지 않는다`() {
        val uc = opened()
        val gate = CountDownLatch(1)
        fx.renderer.asideGate = gate
        uc.pick(fold8)
        assertTrue(fx.renderer.asideEntered.tryAcquire(5, TimeUnit.SECONDS), "옆 태스크가 시작하지 않았다")
        val resized = fx.scope.async(start = CoroutineStart.UNDISPATCHED) { uc.live.resize(ScreenSize.Original, "viewer") }
        gate.countDown()
        fx.renderer.asideGate = null
        runBlocking { resized.await() }
        uc.awaitDrawn(barKeys.size)
        assertEquals(barKeys.toSet(), uc.drawn().keys.map { it.key }.toSet())
        assertEquals(listOf("fold8-folded") + (barKeys - "fold8"), asideKeys())
    }

    @Test fun `기기를 고른 뒤 잠잠해지기 전에는 그리지 않는다`() {
        val uc = opened(quietMs = 300)
        val pickedAt = System.currentTimeMillis()
        uc.pick(fold8)
        assertEquals(0, postureAsides().size)
        uc.awaitDrawn(fold)
        assertTrue(System.currentTimeMillis() - pickedAt >= 300, "잠잠해지기 전에 그렸다")
    }

    @Test fun `한 번 실패한 칸은 나머지 칸을 다 그린 뒤 같은 회차에 한 번 더 그린다`() {
        val uc = opened()
        fx.renderer.asideFails = "렌더 예외"
        fx.renderer.asideFailsIf = firstTry("fold8-folded")
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        val plan = listOf("fold8-folded", "fold8-land", "fold8-right", "fold8-folded-land", "fold8-folded-land-right", "original") + (barKeys - "fold8")
        assertEquals(plan + "fold8-folded", asideKeys())
    }

    @Test fun `옆 태스크가 예외를 던진 칸도 회차를 멈추지 않고 같은 회차에 한 번 더 그린다`() {
        val uc = opened()
        fx.renderer.asideThrows = firstTry("fold8-folded")
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        assertEquals("fold8-folded", asideKeys().last())
        assertEquals(fold + 1, postureAsides().size)
    }

    @Test fun `늘 실패하는 칸은 한 회차에 칸마다 두 번만 그리고 칸을 바꿔도 더 그리지 않는다`() {
        val uc = opened()
        fx.renderer.asideFails = "렌더 예외"
        uc.pick(fold8)
        awaitUntil("칸마다 두 번") { postureAsides().size == fold * 2 }
        assertEquals(asideKeys().take(fold), asideKeys().drop(fold))
        val round = uc.workspace.now.postures!!.round
        runBlocking { uc.live.resize(ScreenSize.Device(DeviceModel.GALAXY_S26), "viewer") }
        assertEquals(round, uc.workspace.now.postures!!.round)
        awaitUntil("새 기기의 자세만 두 번씩") { postureAsides().size == fold * 2 + 4 }
        assertEquals(listOf("s26-land", "s26-land-right", "s26-land", "s26-land-right"), asideKeys().drop(fold * 2))
        assertEquals(setOf("fold8"), uc.drawn().keys.map { it.key }.toSet(), "라이브 첫 장의 복사본만 싣는다")
    }

    private fun firstTry(key: String): (prevue.application.domain.model.PreviewSpec) -> Boolean {
        val seen = java.util.concurrent.atomic.AtomicBoolean()
        return { it.previewId.endsWith("@$key") && seen.compareAndSet(false, true) }
    }

    @Test fun `저장한 코드로 라이브를 못 그리면 회차를 열지 않아 옆 태스크도 돌지 않는다`() {
        val uc = opened()
        uc.pick(fold8)
        uc.awaitDrawn(fold)
        fx.renderer.exceptions += "렌더 예외"
        runBlocking { uc.hotReload.applySave(listOf(fx.file.path), "test") }
        assertEquals(null, uc.workspace.now.postures)
        assertEquals(emptyMap<ScreenSize, String>(), uc.drawn())
        assertEquals(fold, postureAsides().size)
    }

    @Test fun `quietMs가 0이어도 저장 대기 중에는 최소 간격을 두고 다시 확인한다`() {
        val uc = opened(quietMs = 0)
        val asideGate = CountDownLatch(1)
        fx.renderer.asideGate = asideGate
        uc.pick(fold8)
        assertTrue(fx.renderer.asideEntered.tryAcquire(5, TimeUnit.SECONDS), "옆 태스크가 시작하지 않았다")

        val save1Entered = CountDownLatch(1)
        val save1Release = kotlinx.coroutines.CompletableDeferred<Unit>()
        val save2Release = kotlinx.coroutines.CompletableDeferred<Unit>()
        val save1 = fx.scope.launch(start = CoroutineStart.UNDISPATCHED) {
            uc.workspace.saving {
                save1Entered.countDown()
                save1Release.await()
            }
        }
        asideGate.countDown()
        fx.renderer.asideGate = null
        assertTrue(save1Entered.await(5, TimeUnit.SECONDS), "첫 저장이 잠금을 잡지 못했다")

        val save2 = fx.scope.launch(start = CoroutineStart.UNDISPATCHED) {
            uc.workspace.saving {
                save2Release.await()
            }
        }
        try {
            runBlocking {
                val baseline = uc.quietFill.quietWaitEnds.value
                save1Release.complete(Unit)
                val firstEnd = uc.quietFill.quietWaitEnds.first { it > baseline }
                val startedNs = System.nanoTime()
                uc.quietFill.quietWaitEnds.first { it > firstEnd }
                val elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNs)
                assertTrue(elapsedMs >= 45, "최소 간격 없이 다시 확인했다 — ${elapsedMs}ms")
            }
        } finally {
            save1Release.complete(Unit)
            save2Release.complete(Unit)
            runBlocking {
                save1.join()
                save2.join()
            }
        }
    }
}
