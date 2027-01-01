package prevue.application.service

import prevue.domain.model.FailureKind
import prevue.domain.model.GalleryShot
import prevue.common.MonotonicClock
import prevue.common.runCatchingCancellable
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import prevue.domain.model.SourceId
import prevue.domain.model.RenderArtifact
import kotlinx.coroutines.CancellationException
import prevue.domain.model.Phrase
import prevue.domain.model.PreviewSpec
import prevue.domain.model.phrase
import prevue.domain.policy.PreviewExpansion
import prevue.application.port.GalleryShots
import prevue.application.port.PreviewRepository
import prevue.application.port.SourceFileRepository

@SingleIn(AppScope::class)
class GalleryCards @Inject internal constructor(
    private val monotonic: MonotonicClock,
    private val engine: Engine,
    private val previews: PreviewRepository,
    private val sources: SourceFileRepository,
    private val live: LiveShot,
    private val gallery: GalleryShots,
) {
    class Card(val sheets: Int, val front: List<GalleryShot>, val failure: Phrase?)

    private sealed interface Sheet {
        class Drawn(val shot: GalleryShot) : Sheet
        class Failed(val why: Phrase?) : Sheet
    }

    fun image(id: String): RenderArtifact? = gallery.image(id)

    suspend fun draw(path: String): Card? {
        val file = sources.requireProjectSource(path)
        if (sources.modifiedAt(file) == null) return null
        val found = previews.inFile(file)
        val specs = PreviewExpansion.expand(found, engine.instances(found)::getValue).ifEmpty { return null }
        val known = known(file)?.takeIf { it.sheets == specs.size }
        return walk(specs.size) { i -> known?.at(i) ?: shoot(file, specs, i) }
    }

    fun cached(file: SourceId): Card? {
        val known = known(file) ?: return null
        return walk(known.sheets) { known.at(it) }
    }

    private class Known(val sheets: Int, val drawn: Map<Int, GalleryShot>, val failed: Set<Int>) {
        fun at(i: Int): Sheet? = drawn[i]?.let(Sheet::Drawn) ?: Sheet.Failed(null).takeIf { i in failed }
    }

    private fun known(file: SourceId): Known? {
        val kept = gallery.kept(file) ?: return null
        val changed = sources.modifiedAt(file) ?: return null
        return Known(kept.sheets, kept.shots.associateBy { it.index }, kept.failedAt.filterValues { it >= changed }.keys)
    }

    private inline fun walk(sheets: Int, at: (Int) -> Sheet?): Card? {
        val front = ArrayList<GalleryShot>()
        var failure: Phrase? = null
        for (i in 0 until minOf(sheets, GalleryShots.TRY)) {
            if (front.size == GalleryShots.FRONT) break
            when (val s = at(i) ?: return null) {
                is Sheet.Drawn -> front += s.shot
                is Sheet.Failed -> failure = failure ?: s.why
            }
        }
        return Card(sheets, front, failure)
    }

    private suspend fun shoot(file: SourceId, specs: List<PreviewSpec>, index: Int): Sheet {
        val spec = specs[index]
        val failure = gallery.fail(file, specs.size, index)
        val t = monotonic.nowNs()
        val pending = engine.showAside(spec.copy(previewId = spec.previewId + SUFFIX))
        val missing = pending.out.failure == FailureKind.NOT_FOUND
        if (missing) runCatchingCancellable { failure.forget() }
            .onFailure { System.err.println("[prevue] 갤러리 실패 기록을 지우지 못했다 (${spec.previewId}): $it") }
        val why = try {
            val shot = live.shot(pending, null, t, BY)
            if (shot.out.ok && shot.out.image != null) return Sheet.Drawn(gallery.keep(file, specs.size, index, shot.out))
            shot.out.message
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            pending.out.message?.takeIf { missing } ?: phrase("render.writeFailed", "why" to e)
        }
        return Sheet.Failed(why)
    }

    private companion object {
        const val SUFFIX = "@gallery"
        const val BY = "gallery"
    }
}
