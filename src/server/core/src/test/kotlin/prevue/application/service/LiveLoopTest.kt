package prevue.application.service

import prevue.domain.model.Bitmap
import prevue.domain.model.InputDelivery
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.PreviewSpec
import prevue.server.fake.FakePreviewRenderer
import prevue.application.port.LiveSession
import prevue.domain.model.Frame
import prevue.server.fake.dispatchersOn
import prevue.common.MonotonicClock
import prevue.application.port.EngineLog

@OptIn(ExperimentalCoroutinesApi::class)
class LiveLoopTest {
    private val fake = FakePreviewRenderer(Files.createTempDirectory("prevue-loop").toFile())
    private val card = PreviewSpec("demo.CardKt.Card0", "Card0", emptyMap(), null, 0)

    @AfterEach fun down() { fake.outDir.deleteRecursively() }

    private fun TestScope.actor(): Engine =
        Engine(fake, fake, backgroundScope, dispatchersOn(StandardTestDispatcher(testScheduler)), MonotonicClock { testScheduler.currentTime * 1_000_000 }, EngineLog {})

    private fun changed(count: Int) = repeat(count) { fake.frames += Frame(true, false, Bitmap(1, 1, IntArray(1)), 0, 0, 0) }

    @Test fun `입력에 깨어 16ms마다 틱하고 잠잠 100ms면 정착해 한 장을 낸다`() = runTest {
        val actor = actor()
        changed(3)
        actor.ensure(card, interactive = false)
        val seq = actor.touch("tap", 1, 2)
        val shot = actor.settled(seq)
        assertTrue(shot.settled)
        assertEquals(10, shot.frames, "바뀐 3장 + 잠잠한 7장(7 × 16ms ≥ 100ms)")
        assertEquals(144L, testScheduler.currentTime)
        assertEquals(10, fake.ticks.get())
        assertEquals(listOf(16L), actor.frames.value.trace.mapNotNull { it["gapMs"] as Long? }.distinct())
        val ticks = fake.ticks.get()
        advanceTimeBy(1_000)
        assertEquals(ticks, fake.ticks.get(), "정착하면 쉰다")
    }

    @Test fun `정착한 뒤의 입력은 다음 정착을 기다린다`() = runTest {
        val actor = actor()
        actor.ensure(card, interactive = false)
        val first = actor.settled(actor.touch("tap", 1, 2))
        changed(2)
        val second = actor.settled(actor.touch("tap", 3, 4))
        assertTrue(second.inputSeq > first.inputSeq)
        assertEquals(listOf(Triple("tap", 1, 2), Triple("tap", 3, 4)), fake.touches.toList())
    }

    @Test fun `누르고 있는 동안은 잠잠해도 정착하지 않고 떼면 정착한다`() = runTest {
        val actor = actor()
        actor.ensure(card, interactive = false)
        val shots = ArrayList<SettledShot>()
        backgroundScope.launch(StandardTestDispatcher(testScheduler)) { actor.shots.collect { shots += it } }
        actor.touch("press", 1, 2)
        advanceTimeBy(2_500)
        runCurrent()
        assertTrue(shots.isEmpty(), "누른 채 정착했다 — ${shots.size}")
        val before = testScheduler.currentTime
        val shot = actor.settled(actor.touch("release", 1, 2))
        assertTrue(shot.settled)
        assertTrue(testScheduler.currentTime - before <= 120, "뗀 뒤 ${testScheduler.currentTime - before}ms")
    }

    @Test fun `누른 채 기다리는 에이전트는 잠잠 100ms에 답을 받고 루프는 손을 뗄 때까지 돈다`() = runTest {
        val actor = actor()
        actor.ensure(card, interactive = false)
        val shot = actor.settled(actor.touch("press", 1, 2))
        assertTrue(shot.settled)
        assertTrue(testScheduler.currentTime <= 150, "${testScheduler.currentTime}")
        val ticks = fake.ticks.get()
        advanceTimeBy(500)
        assertTrue(fake.ticks.get() > ticks, "누른 채인데 쉬었다")
    }

    @Test fun `열린 세션이 닫히면 뷰어 화면을 비운다`() = runTest {
        val actor = actor()
        fake.frames += Frame(true, false, Bitmap(1, 1, IntArray(1)), 0, 0, 0)
        actor.ensure(card, interactive = true)
        actor.settled(actor.touch("tap", 1, 2))
        assertTrue(actor.screen.value != null)
        actor.show(card)
        assertEquals(null, actor.screen.value)
    }

    @Test fun `틱이 Error 를 던져도 액터는 살아 다음 명령을 받는다`() = runTest {
        val actor = actor()
        fake.tickThrows = StackOverflowError("렌더러")
        actor.ensure(card, interactive = false)
        advanceTimeBy(100)
        assertTrue(actor.show(card).out.ok)
        assertTrue(actor.ensure(card, interactive = false)!!.out.ok, "세션을 닫았으니 다시 연다")
    }

    @Test fun `정착 그림은 한 번만 가져간다`() = runTest {
        val engine = actor()
        engine.ensure(card, interactive = false)
        val shot = engine.settled(engine.touch("tap", 1, 2))
        assertTrue(engine.take(shot))
        assertFalse(engine.take(shot))
    }

    @Test fun `정착 뒤 다른 그림을 그리면 그 샷은 마지막이 아니다`() = runTest {
        val actor = actor()
        actor.ensure(card, interactive = false)
        val shot = actor.settled(actor.touch("tap", 1, 2))
        actor.look()
        assertFalse(actor.take(shot))
    }

    @Test fun `보는 이가 없으면 끝나지 않는 애니메이션도 입력 3초 뒤 쉬고 에이전트는 settled false 를 받는다`() = runTest {
        val actor = actor()
        fake.moving = true
        actor.ensure(card, interactive = false)
        val shot = actor.settled(actor.touch("tap", 1, 2))
        assertFalse(shot.settled)
        assertTrue(testScheduler.currentTime in 3_000L..3_020L, "${testScheduler.currentTime}")
        advanceTimeBy(100)
        val ticks = fake.ticks.get()
        advanceTimeBy(1_000)
        assertEquals(ticks, fake.ticks.get(), "아무도 안 보는데 돈다")
    }

    @Test fun `그림이 멎고 프레임 콜백만 남으면 에이전트는 settled true 를 바로 받고 루프는 입력 3초 뒤 쉰다`() = runTest {
        val engine = actor()
        changed(2)
        repeat(400) { fake.frames += Frame(false, false, null, 0, 1, 0) }
        engine.ensure(card, interactive = false)
        val seq = engine.touch("tap", 1, 2)
        assertTrue(engine.settled(seq).settled)
        assertTrue(testScheduler.currentTime in 500L..560L, "${testScheduler.currentTime}")
        val ticks = fake.ticks.get()
        advanceTimeBy(1_000)
        assertTrue(fake.ticks.get() > ticks, "콜백이 남았는데 쉬었다")
        advanceTimeBy(2_000)
        val rested = fake.ticks.get()
        advanceTimeBy(1_000)
        assertEquals(rested, fake.ticks.get(), "아무도 안 보는데 돈다")
        assertTrue(engine.settled(seq).settled, "쉬며 낸 그림이 멎지 않았다고 한다")
    }

    @Test fun `보는 이가 있으면 끝나지 않는 애니메이션을 계속 그린다`() = runTest {
        val actor = actor()
        fake.moving = true
        actor.watch(true)
        actor.ensure(card, interactive = true)
        val shot = actor.settled(actor.touch("tap", 1, 2))
        assertFalse(shot.settled)
        val ticks = fake.ticks.get()
        advanceTimeBy(1_000)
        assertTrue(fake.ticks.get() - ticks >= 50, "보는 동안 멈췄다 — ${fake.ticks.get() - ticks}")
    }

    @Test fun `휠 조각마다 틱이 돌고 끝에 0 을 넣는다`() = runTest {
        val actor = actor()
        actor.ensure(card, interactive = false)
        val at = ArrayList<Int>()
        fake.onScroll = { _, _ -> at += fake.ticks.get() }
        val before = fake.ticks.get()
        val (seq, ok) = actor.seek(5, 6, 0f, 800f, pieces = 4, object : LiveLoop.Rider {
            override suspend fun frame(session: LiveSession) = Unit
            override suspend fun stop(session: LiveSession, catchUp: suspend () -> Unit) = false
        })
        assertTrue(ok)
        assertEquals(listOf(0, 1, 2, 3, 4).map { before + it }, at)
        assertEquals(listOf(200f, 200f, 200f, 200f, 0f), fake.scrolls.map { it[3] })
        assertTrue(actor.settled(seq).settled)
    }

    @Test fun `첫 휠 조각을 보낸 뒤 프레임이 실패해도 전달 사실이 남는다`() = runTest {
        val engine = actor()
        engine.ensure(card, interactive = false)
        fake.tickThrows = IllegalStateException("프레임 실패")
        val result = engine.seek(5, 6, 0f, 800f, pieces = 4, object : LiveLoop.Rider {
            override suspend fun frame(session: LiveSession) = Unit
            override suspend fun stop(session: LiveSession, catchUp: suspend () -> Unit) = false
        })
        assertFalse(result.ok)
        assertEquals(listOf(200f), fake.scrolls.map { it[3] })
        assertEquals(InputDelivery.SENT, result.delivery)
    }

    @Test fun `멈춤 훅이 참이면 남은 조각을 버리고 끝에 0 을 넣으며, 따라잡기는 그림이 두 번 그대로일 때까지 돈다`() = runTest {
        val actor = actor()
        actor.ensure(card, interactive = false)
        changed(3)
        val seen = ArrayList<Int>()
        var frames = 0
        val (seq, ok) = actor.seek(5, 6, 0f, 800f, pieces = 4, object : LiveLoop.Rider {
            override suspend fun frame(session: LiveSession) { frames++ }
            override suspend fun stop(session: LiveSession, catchUp: suspend () -> Unit): Boolean {
                val ticks = fake.ticks.get()
                catchUp()
                seen += fake.ticks.get() - ticks
                return seen.size == 2
            }
        })
        assertTrue(ok)
        assertEquals(listOf(200f, 200f, 0f), fake.scrolls.map { it[3] })
        assertEquals(listOf(4, 2), seen)
        assertEquals(2 + (4 + 2) + 2, frames, "조각 · 중간 따라잡기 · 끝 따라잡기의 프레임마다 한 번")
        assertTrue(actor.settled(seq).settled)
    }

    @Test fun `휠로 굴리는 동안의 프레임은 실제 시계가 아니라 세션 시각 16ms 걸음으로 돈다`() = runTest {
        val actor = actor()
        actor.ensure(card, interactive = false)
        changed(5)
        fake.tickSteps.clear()
        actor.seek(5, 6, 0f, 800f, pieces = 4, object : LiveLoop.Rider {
            override suspend fun frame(session: LiveSession) = Unit
            override suspend fun stop(session: LiveSession, catchUp: suspend () -> Unit) = false
        })
        assertEquals(listOf<Long?>(16L), fake.tickSteps.distinct(), "느린 프레임 하나가 밀린 휠 애니메이션을 한꺼번에 흘려 지나간 칸을 건너뛰지 않는다")
    }

    @Test fun `끝나지 않는 애니메이션이어도 따라잡기는 정한 프레임 수에서 멈춘다`() = runTest {
        val actor = actor()
        actor.ensure(card, interactive = false)
        fake.moving = true
        val before = fake.ticks.get()
        val (_, ok) = actor.seek(5, 6, 0f, 800f, pieces = 1, object : LiveLoop.Rider {
            override suspend fun frame(session: LiveSession) = Unit
            override suspend fun stop(session: LiveSession, catchUp: suspend () -> Unit) = false
        })
        fake.moving = false
        assertTrue(ok)
        assertEquals(1 + LiveLoop.CATCH_UP_FRAMES, fake.ticks.get() - before)
    }

    @Test fun `뷰어 화면은 바뀐 그림을 내고 잠잠해지면 같은 그림을 쉰 그림으로 낸다`() = runTest {
        val actor = actor()
        val img = Bitmap(1, 1, IntArray(1))
        fake.frames += Frame(true, false, img, 0, 0, 0)
        actor.ensure(card, interactive = true)
        actor.settled(actor.touch("tap", 1, 2))
        val last = actor.screen.value!!
        assertTrue(last.rest)
        assertTrue(last.image === img)
        assertEquals(2L, last.seq)
    }

    @Test fun `render at 은 따로 연 세션에 그리고 닫는다 — 열린 세션이 남지 않는다`() = runTest {
        val actor = actor()
        actor.ensure(card, interactive = false)
        actor.renderAt(card, 300)
        assertEquals(2, fake.closes.get(), "앞 세션과 at 세션")
        assertFalse(actor.changed())
        assertTrue(actor.ensure(card, interactive = false)!!.out.ok, "다음 조작은 새 세션을 연다")
        assertEquals(3, fake.opened.size)
    }

    @Test fun `다른 프리뷰로 바꾸면 앞 세션 닫기가 끝난 뒤 새 세션을 연다`() = runTest {
        val actor = actor()
        val other = PreviewSpec("demo.CardKt.Card1", "Card1", emptyMap(), null, 0)
        actor.ensure(card, interactive = true)
        fake.onClose = { delay(30) }
        actor.ensure(other, interactive = true)
        assertEquals(listOf("open ${card.previewId}", "close ${card.previewId}", "open ${other.previewId}"), fake.lifecycle.toList())
    }

    @Test fun `세션이 닫히면 기다리던 에이전트는 실패를 받는다`() = runTest {
        val actor = actor()
        fake.moving = true
        actor.watch(true)
        actor.ensure(card, interactive = true)
        val seq = actor.touch("tap", 1, 2)
        val waiting = async(StandardTestDispatcher(testScheduler)) { runCatching { actor.settled(seq) } }
        advanceTimeBy(100)
        actor.show(card)
        assertTrue(waiting.await().isFailure)
    }

    @Test fun `본체에서 tick 을 부르는 자리는 LiveLoop 하나다`() {
        val calls = prevue.server.Sources.server().flatMap { (path, text) -> Regex("""\.tick\(""").findAll(text).map { path }.toList() }
        assertEquals(listOf("application/service/LiveLoop.kt"), calls)
    }
}
