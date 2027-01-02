package prevue.inbound.http.controller.agent

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import prevue.domain.model.OpenResult
import prevue.domain.model.ShowResult
import prevue.common.MonotonicClock
import prevue.application.service.WorkspaceStatus
import prevue.application.service.Tabs

@SingleIn(AppScope::class)
internal class FirstShow @Inject constructor(
    private val tabs: Tabs,
    private val status: WorkspaceStatus,
    private val monotonic: MonotonicClock,
) {
    private class Drawn(val result: OpenResult, val atNs: Long)
    private class Expected(val target: String, val index: Int?) {
        val drawn = CompletableDeferred<Drawn?>()
        val taken = MutableStateFlow(false)
    }

    private val expected = MutableStateFlow<Expected?>(null)

    fun expect(target: String, index: Int?) {
        expected.value = Expected(target, index)
    }

    suspend fun draw(startedAtMs: Long): OpenResult {
        val first = checkNotNull(expected.value) { "첫 보드를 정하지 않았다" }
        try {
            return tabs.openPreview(first.target, first.index, emptyMap(), AGENT, since = startedAtMs)
                .also { first.drawn.complete(Drawn(it, monotonic.nowNs())) }
        } finally {
            first.drawn.complete(null)
        }
    }

    suspend fun take(target: String, index: Int?): OpenResult? {
        val first = expected.value?.takeIf { it.target == target && it.index == index } ?: return null
        if (!first.taken.compareAndSet(expect = false, update = true)) return null
        val drawn = first.drawn.await() ?: return null
        val shown = when (val result = drawn.result) {
            is ShowResult -> result.shot.out.preview.file
            is OpenResult.Held -> result.board.file.id.takeIf { status.board()?.needsGradleBuild == true }
        }
        return drawn.result.takeIf { monotonic.elapsedMs(drawn.atNs) < FRESH_MS && shown != null && status.activeTab()?.file?.id == shown }
    }

    private companion object {
        const val FRESH_MS = 10_000L
    }
}
