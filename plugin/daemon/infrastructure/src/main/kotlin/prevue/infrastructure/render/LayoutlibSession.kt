package prevue.infrastructure.render

import prevue.application.port.MonotonicClock
import android.content.res.Configuration
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewRootImpl
import com.android.ide.common.rendering.api.RenderSession
import com.android.internal.lang.System_Delegate
import com.android.layoutlib.bridge.impl.RenderAction
import com.android.tools.rendering.classloading.ModuleClassLoader
import com.android.tools.rendering.RenderLogger
import com.android.tools.rendering.RenderResult
import com.android.tools.rendering.RenderTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.Callable
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import prevue.application.domain.model.AppInsets
import prevue.application.domain.model.PreviewSpec
import prevue.application.domain.model.SystemBars
import prevue.application.domain.model.systemBars
import prevue.application.lang.runCatchingCancellable
import prevue.application.port.Frame
import prevue.application.port.RenderOutput

internal class LayoutlibSession(
    private val monotonic: MonotonicClock,
    preview: PreviewSpec,
    val task: RenderTask,
    val lease: RendererLease,
    val logger: RenderLogger,
    private val surfaces: SessionSurfaces,
    private val painter: DeviceChromePainter,
    private val timeoutSec: () -> Long,
) {
    var preview: PreviewSpec = preview
        private set
    val clock = SessionClock(monotonic)
    private val chrome = DeviceChromePainter.layoutOf(preview)
    private var barsPlaced = false
    private var placedWarning: String? = null
    private var lastHash = 0L
    private var anchored = false
    private var pressUnseen = false
    private var lastWheelMs = Long.MIN_VALUE
    private var pendingConfig: Configuration? = null

    init {
        System.err.println("[prevue] 그리기 시작 ${preview.previewId} (${preview.fqn})")
    }

    fun anchor() {
        if (anchored) return
        val start = clock.next()
        // 외부: layoutlib 17 세션 시각은 (이번 setNanosTime 값 − 직전 값) + 코레오그래퍼 시각이고, 렌더러는 세션을 시각 0 으로 만든다. hwui 는 첫 프레임이 1ms 미만이면 렌더 스레드 애니메이터에서 abort 한다
        onSession { repeat(2) { System_Delegate.setNanosTime(start) } }
        advanceCallbacks(clock.advance(FIRST_FRAME_NS))
        anchored = true
    }

    fun withPlacedWarning(out: RenderOutput): RenderOutput {
        val why = placedWarning ?: return out
        placedWarning = null
        return if (out.ok) out.copy(warnings = out.warnings + why) else out
    }

    fun renderPlaced(): RenderResult {
        if (!barsPlaced) {
            val insets = preview.appInsets
            val bars = preview.systemBars as? SystemBars.Shown
            when {
                insets != null -> placeInsets(insets)
                bars != null -> placeBars(bars)
                else -> {
                    task.inflate().get(timeoutSec(), TimeUnit.SECONDS)?.dispose()
                    anchor()
                }
            }
            barsPlaced = true
        }
        return task.render().get(timeoutSec(), TimeUnit.SECONDS).also { dispatchPendingConfig() }
    }

    private fun placeInsets(insets: AppInsets) {
        task.runAsyncRenderAction(Callable { prepareInsetRuntime() }).get(timeoutSec(), TimeUnit.SECONDS)
        task.inflate().get(timeoutSec(), TimeUnit.SECONDS)?.dispose()
        val root = viewRoot() ?: return
        onSession {
            LayoutlibInsets.apply(root, insets, fitContent = LayoutlibBars.fitsContent(task, preview))
            LayoutlibBars.hideDeviceBars(root, preview.systemBars)
        }
        if (LayoutlibBars.fitsContent(task, preview)) task.layout().get(timeoutSec(), TimeUnit.SECONDS)?.dispose()
        onSession { placedWarning = ComposeRestart.withPlacedInsets(root)?.let(ComposeRestart::warning) }
        anchor()
    }

    private fun prepareInsetRuntime() {
        val loader = task.classLoader as ModuleClassLoader
        val name = "androidx.compose.ui.platform.GlobalSnapshotManager"
        if (!loader.hasLoadedClass(name)) return
        val manager = loader.loadClass(name)
        val started = manager.getDeclaredField("started").apply { isAccessible = true }.get(null) as AtomicBoolean
        if (!started.get()) return
        val dispatcherClass = loader.loadClass("androidx.compose.ui.platform.AndroidUiDispatcher")
        val companion = dispatcherClass.getField("Companion").get(null)
        val context = companion.javaClass.getMethod("getMain").invoke(companion)
        val dispatcher = context.javaClass.getDeclaredField("element").apply { isAccessible = true }.get(context)
        for (flag in listOf("scheduledTrampolineDispatch", "scheduledFrameDispatch")) {
            dispatcherClass.getDeclaredField(flag).apply { isAccessible = true }.setBoolean(dispatcher, false)
        }
        started.set(false)
        (manager.getDeclaredField("sent").apply { isAccessible = true }.get(null) as AtomicBoolean).set(false)
    }

    private fun placeBars(bars: SystemBars.Shown) {
        val unprepared = try {
            task.runAsyncRenderAction(Callable { prepareInsetRuntime() }).get(timeoutSec(), TimeUnit.SECONDS)
            null
        } catch (e: Throwable) {
            "컴포지션을 다시 만들 준비를 하지 못했다: $e"
        }
        task.inflate().get(timeoutSec(), TimeUnit.SECONDS)?.dispose()
        val root = viewRoot()
        var placed: Result<Unit> = Result.failure(IllegalStateException("세션의 루트 뷰를 찾지 못했다"))
        if (root != null) onSession {
            placed = runCatchingCancellable { LayoutlibBars.place(root, bars, fitContent = !task.context.configuration.isEdgeToEdge) }
        }
        if (root != null && placed.isSuccess) {
            if (LayoutlibBars.fitsContent(task, preview)) task.layout().get(timeoutSec(), TimeUnit.SECONDS)?.dispose()
            onSession { placedWarning = (unprepared ?: ComposeRestart.withPlacedInsets(root))?.let(ComposeRestart::warning) }
        }
        placed.exceptionOrNull()?.let { System.err.println("[prevue] 바 inset 을 넣지 못했다 — layoutlib 공통 바로 그린다: $it") }
        if (root != null) anchor()
    }

    fun advanceCallbacks(at: Long = clock.next()) {
        task.executeCallbacks(at).get(timeoutSec(), TimeUnit.SECONDS)
    }

    fun step(ms: Long, frameMs: Long) {
        anchor()
        var elapsed = 0L
        while (elapsed < ms) {
            val dt = minOf(frameMs, ms - elapsed)
            advanceCallbacks(clock.step(dt * 1_000_000))
            elapsed += dt
        }
    }

    fun frame(forceImage: Boolean, ripples: RippleCalmer, stepMs: Long? = null): Frame {
        anchor()
        val t0 = monotonic.nowNs()
        if (pendingConfig != null && stepMs == null) { advanceCallbacks(); advanceCallbacks(clock.lend(CONFIG_FRAME_NS)) }
        advanceCallbacks(stepMs?.let { clock.advance(it * 1_000_000) } ?: clock.next())
        pressUnseen = false
        if (hasSession()) ripples.calm(task) { readViewRoot() }
        val result = task.render().get(timeoutSec(), TimeUnit.SECONDS)
        val img = try { result.renderedImage.copy } finally { result.dispose() }
        dispatchPendingConfig()
        chrome?.let { layout -> img?.let { painter.paint(it, layout, clearCorners = false) } }
        val bitmap = img?.toBitmap()
        val h = bitmap?.let { RenderOutputs.pixelHash(it.pixels) } ?: 0L
        val changed = h != lastHash
        lastHash = h
        val (hq, cq) = queueSizes()
        return Frame(changed, !changed && hq == 0 && cq == 0, bitmap?.takeIf { changed || forceImage }, hq, cq, monotonic.elapsedMs(t0))
    }

    fun resize(next: PreviewSpec, widthDp: Int, heightDp: Int): Boolean {
        val content = contentView() ?: return false
        val resources = content.resources
        val density = resources.configuration.densityDpi / DENSITY_BASE
        val wPx = (widthDp * density).roundToInt()
        val hPx = (heightDp * density).roundToInt()
        task.setOverrideRenderSize(wPx, hPx)
        val windowSized = next.systemBars !is SystemBars.Shown
        onSession {
            if (windowSized) content.layoutParams = (content.layoutParams ?: ViewGroup.LayoutParams(wPx, hPx)).apply { width = wPx; height = hPx }
            content.requestLayout()
        }
        val cfg = Configuration(resources.configuration).apply {
            screenWidthDp = widthDp
            screenHeightDp = heightDp
            smallestScreenWidthDp = minOf(widthDp, heightDp)
            orientation = if (widthDp > heightDp) Configuration.ORIENTATION_LANDSCAPE else Configuration.ORIENTATION_PORTRAIT
        }
        task.layout().get(timeoutSec(), TimeUnit.SECONDS)?.dispose()
        pendingConfig = cfg
        configure(contentView() ?: content, cfg)
        preview = next
        return true
    }

    // 외부: 루트를 다시 배치하면 AndroidComposeView 의 Configuration 이 처음 값으로 돌아가, 새 크기를 그린 틱 뒤에 넘겨야 남는다
    private fun dispatchPendingConfig() {
        val cfg = pendingConfig ?: return
        pendingConfig = null
        configure(contentView() ?: return, cfg)
    }

    private fun configure(content: View, cfg: Configuration) = onSession {
        content.resources.updateConfiguration(cfg, content.resources.displayMetrics)
        content.dispatchConfigurationChanged(cfg)
        val loader = task.classLoader as? ModuleClassLoader ?: return@onSession
        val snapshotName = "androidx.compose.runtime.snapshots.Snapshot"
        if (loader.hasLoadedClass(snapshotName)) {
            val snapshot = loader.loadClass(snapshotName).getField("Companion").get(null)
            snapshot.javaClass.getMethod("sendApplyNotifications").invoke(snapshot)
        }
    }

    private fun contentView(): View? = onRenderSession(::readContentView)

    private fun readContentView(): View? {
        val session = surfaces.renderSession.value.get(task) as? RenderSession ?: return null
        return session.rootViews?.firstOrNull()?.viewObject as? View
    }

    private fun readViewRoot(): ViewGroup? = readContentView()?.rootView as? ViewGroup

    private fun hasSession() = surfaces.renderSession.value.get(task) != null

    private fun <T> onRenderSession(read: () -> T?): T? {
        if (!hasSession()) return null
        var out: T? = null
        onSession { out = read() }
        return out
    }

    // 외부: LaunchedEffect 의 delay 는 AndroidUiDispatcher 가 Delay 가 아니라 kotlinx DefaultExecutor 의 실제 시계로 잰다
    fun realClockWarning(): String? = runCatchingCancellable {
        val executor = task.classLoader!!.loadClass("kotlinx.coroutines.DefaultExecutor")
        val nextTime = executor.superclass.getDeclaredMethod("getNextTime").apply { isAccessible = true }
        REAL_CLOCK_DELAY.takeIf { nextTime.invoke(executor.getField("INSTANCE").get(null)) as Long != Long.MAX_VALUE }
    }.onFailure { System.err.println("[prevue] 실제 시계 대기를 읽지 못했다 — render --at 이 delay 를 알리지 못한다: $it") }.getOrNull()

    fun onSession(seconds: Long = SESSION_ACTION_SEC, block: () -> Unit) {
        task.runAsyncRenderActionWithSession(block, seconds, TimeUnit.SECONDS).get(seconds, TimeUnit.SECONDS)
    }

    fun viewRoot(): ViewGroup? = onRenderSession(::readViewRoot)

    fun readTree(result: RenderResult): TreeRead {
        val t = monotonic.nowNs()
        var read: TreeRead = TreeRead.NotCompose
        try {
            onSession(TREE_REFRESH_SEC) { read = runCatchingCancellable { ViewInfoJson.read(result.rootViews) }.getOrElse(::failedRead) }
        } catch (e: Throwable) {
            read = failedRead(e)
        }
        val ms = monotonic.elapsedMs(t)
        if (ms > SLOW_TREE_MS) println("[prevue] 트리 짓기 ${ms}ms")
        return read
    }

    private fun failedRead(e: Throwable) = TreeRead.Failed((e.cause ?: e).toString())

    fun queueSizes(): Pair<Int, Int> {
        var out = 0 to 0
        onSession {
            val data = RenderAction.getCurrentContext()?.sessionInteractiveData ?: return@onSession
            out = data.handlerMessageQueue.size() to (choreographerCallbacks.get(data.choreographerCallbacks) as List<*>).size
        }
        return out
    }

    suspend fun touch(type: String, x: Int, y: Int) {
        anchor()
        when (type.lowercase()) {
            "press" -> { fire(RenderSession.TouchEventType.PRESS, x, y); pressUnseen = true }
            "drag" -> { deliverPendingPress(); fire(RenderSession.TouchEventType.DRAG, x, y) }
            "release" -> { deliverPendingPress(); fire(RenderSession.TouchEventType.RELEASE, x, y) }
            "tap" -> tap(x, y)
            "long" -> longPress(x, y)
            else -> error("터치 종류는 tap · press · drag · release · long 이다: $type")
        }
    }

    private fun fire(type: RenderSession.TouchEventType, x: Int, y: Int) {
        task.triggerTouchEvent(type, x, y, clock.next()).get(timeoutSec(), TimeUnit.SECONDS)
    }

    private suspend fun deliverPendingPress() {
        if (!pressUnseen) return
        pumpCallbacks()
        pressUnseen = false
    }

    private suspend fun tap(x: Int, y: Int) {
        fire(RenderSession.TouchEventType.PRESS, x, y)
        pumpCallbacks()
        fire(RenderSession.TouchEventType.RELEASE, x, y)
        pressUnseen = false
    }

    private suspend fun longPress(x: Int, y: Int) {
        fire(RenderSession.TouchEventType.PRESS, x, y)
        val until = monotonic.nowNs() + (ViewConfiguration.getLongPressTimeout() + LONG_PRESS_MARGIN_MS) * 1_000_000L
        while (monotonic.nowNs() < until) {
            advanceCallbacks()
            delay(FRAME_MS)
        }
        fire(RenderSession.TouchEventType.RELEASE, x, y)
        pressUnseen = false
    }

    private suspend fun pumpCallbacks() {
        for (i in 0 until MAX_PRESS_PUMPS) {
            delay(PRESS_PUMP_GAP_MS)
            advanceCallbacks()
            if (i >= 1 && queueSizes() == (0 to 0)) break
        }
    }

    fun wheel(root: ViewGroup, x: Int, y: Int, dx: Float, dy: Float) {
        onSession {
            val ms = maxOf(SystemClock.uptimeMillis(), lastWheelMs + 1).also { lastWheelMs = it }
            val cfg = ViewConfiguration.get(root.context)
            val wheel = mouseEvent(ms, MotionEvent.ACTION_SCROLL, x, y) {
                setAxisValue(MotionEvent.AXIS_VSCROLL, -dy / cfg.scaledVerticalScrollFactor)
                setAxisValue(MotionEvent.AXIS_HSCROLL, dx / cfg.scaledHorizontalScrollFactor)
            }
            dispatch(root, wheel)
            for (action in intArrayOf(MotionEvent.ACTION_HOVER_MOVE, MotionEvent.ACTION_HOVER_EXIT)) {
                dispatch(root, mouseEvent(ms, action, x, y))
            }
        }
    }

    private fun mouseEvent(ms: Long, action: Int, x: Int, y: Int, axes: MotionEvent.PointerCoords.() -> Unit = {}): MotionEvent {
        val props = arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = MotionEvent.TOOL_TYPE_MOUSE })
        val coords = arrayOf(MotionEvent.PointerCoords().apply { this.x = x.toFloat(); this.y = y.toFloat(); axes() })
        return MotionEvent.obtain(ms, ms, action, 1, props, coords, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_MOUSE, 0)
    }

    private fun dispatch(root: ViewGroup, ev: MotionEvent) {
        try { root.dispatchGenericMotionEvent(ev) } finally { ev.recycle() }
    }

    fun type(root: ViewGroup, text: String): String? {
        var why: String? = null
        onSession {
            val focused = root.findFocus()
            why = if (focused == null) "포커스된 텍스트 필드가 없다"
                else try { TextInput.insert(focused, text) } catch (e: Exception) { "글자를 넣지 못했다: $e" }
        }
        return why
    }

    fun focusedViewName(): String? {
        val root = viewRoot() ?: error("세션의 루트 뷰를 찾지 못했다")
        var name: String? = null
        onSession { name = root.findFocus()?.javaClass?.simpleName }
        return name
    }

    fun ensureTouchMode(attachError: String?): String? = try {
        val root = viewRoot()
        val wasTouchMode = root != null && switchToTouchMode(root)
        attachError ?: when {
            root == null -> "세션의 루트 뷰를 찾지 못했다"
            wasTouchMode -> null
            else -> "창이 터치 모드로 붙지 않았다 — 렌더러가 창 세션의 addToDisplay를 거치지 않는다"
        }
    } catch (e: Exception) {
        attachError ?: "터치 모드를 확인하지 못했다: $e"
    }

    private fun switchToTouchMode(root: ViewGroup): Boolean {
        var was = false
        onSession {
            was = root.isInTouchMode
            val impl = root.viewRootImpl
            if (!was && impl != null) {
                ViewRootImpl::class.java.getDeclaredMethod("ensureTouchModeLocally", java.lang.Boolean.TYPE)
                    .apply { isAccessible = true }.invoke(impl, true)
            }
        }
        return was
    }

    private companion object {
        const val REAL_CLOCK_DELAY = "delay() · withTimeout처럼 실제 시계로 기다리는 코루틴이 있다 — kotlinx delay는 --at이 밀지 못해 그 뒤의 변화는 이 그림에 없거나 실행마다 다를 수 있다. " +
            "보려면 delay 대신 tween의 delayMillis 같은 애니메이션 API로 기다리거나, 프리뷰에서 그 상태를 바로 주어라"
        const val SESSION_ACTION_SEC = 2L
        const val TREE_REFRESH_SEC = 5L
        const val SLOW_TREE_MS = 50
        const val LONG_PRESS_MARGIN_MS = 150
        const val FRAME_MS = 16L
        const val FIRST_FRAME_NS = 1_000_000L
        const val PRESS_PUMP_GAP_MS = 8L
        const val MAX_PRESS_PUMPS = 4
        const val DENSITY_BASE = 160f
        const val CONFIG_FRAME_NS = 17_000_000L

        val choreographerCallbacks by lazy {
            Class.forName("com.android.layoutlib.bridge.util.ChoreographerCallbacks").getDeclaredField("mCallbacks").apply { isAccessible = true }
        }
    }
}
