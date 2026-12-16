package prevue.infrastructure.controller.cli

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import prevue.application.domain.model.ShowResult
import prevue.application.lang.MonotonicClock
import prevue.application.service.Status
import prevue.application.service.Tabs

@SingleIn(AppScope::class)
public class FirstShow @Inject internal constructor(
    private val tabs: Tabs,
    private val status: Status,
    private val monotonic: MonotonicClock,
) {
    private class Drawn(val result: ShowResult, val atNs: Long)
    private class Expected(val target: String, val index: Int?) {
        val drawn = CompletableDeferred<Drawn?>()
        val taken = MutableStateFlow(false)
    }

    private val expected = MutableStateFlow<Expected?>(null)

    public fun expect(target: String, index: Int?) {
        expected.value = Expected(target, index)
    }

    public suspend fun draw(startedAtMs: Long): ShowResult {
        val first = checkNotNull(expected.value) { "첫 보드를 정하지 않았다" }
        try {
            return tabs.openPreview(first.target, first.index, emptyMap(), "cli", since = startedAtMs)
                .also { first.drawn.complete(Drawn(it, monotonic.nowNs())) }
        } finally {
            first.drawn.complete(null)
        }
    }

    internal suspend fun take(target: String, index: Int?): ShowResult? {
        val first = expected.value?.takeIf { it.target == target && it.index == index } ?: return null
        if (!first.taken.compareAndSet(expect = false, update = true)) return null
        val drawn = first.drawn.await() ?: return null
        val shown = drawn.result.shot.out.preview.file
        return drawn.result.takeIf { monotonic.elapsedMs(drawn.atNs) < FRESH_MS && shown != null && status.activeTab()?.file?.id == shown }
    }

    private companion object {
        const val FRESH_MS = 10_000L
    }
}
