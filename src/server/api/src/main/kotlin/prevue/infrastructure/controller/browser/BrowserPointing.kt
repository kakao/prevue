package prevue.infrastructure.controller.browser

import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import prevue.domain.model.phrase
import prevue.application.service.LivePreview
import prevue.application.service.PreviewCatalog
import prevue.application.service.WorkspaceStatus
import prevue.application.service.Tabs
import prevue.domain.model.FileMatch
import prevue.domain.model.Pointed
import prevue.domain.model.Selection
import prevue.infrastructure.controller.browser.BrowserPresenter.PointResult

@SingleIn(AppScope::class)
@Inject
internal class BrowserPointing(
    private val core: BrowserPresenter,
    private val status: WorkspaceStatus,
    private val catalog: PreviewCatalog,
    private val live: LivePreview,
    private val tabs: Tabs,
) {
    private var pending: Pointed? = null
    private val chosen = HashMap<String, String>()

    suspend fun point(fileName: String, line: Int, at: Pointed): PointResult {
        val match = catalog.resolveFile(fileName)
        val path = core.onLine { remembered(fileName, match) } ?: when (match) {
            is FileMatch.Path -> match.path
            is FileMatch.Ambiguous -> return core.onLine {
                pending = at
                core.showChoice(PathChoice(fileName, line, match.candidates, status.module().repo))
                PointResult.NeedChoice
            }
            FileMatch.Unknown -> return PointResult.Unknown(phrase("point.unindexed", "file" to fileName, "line" to line))
        }
        return PointResult.Selected(selected(path, line, at))
    }

    suspend fun choose(path: String): PointResult {
        val (c, p) = core.onLine {
            val c = core.choice() ?: return@onLine null
            require(path in c.candidates) { "후보가 아니다: $path" }
            chosen[c.fileName] = path
            (c to pending).also { pending = null; core.showChoice(null) }
        } ?: return PointResult.Unknown(phrase("choose.nothing"))
        return PointResult.Selected(selected(path, c.line, p ?: Pointed.NOTHING))
    }

    fun cancelChoice() = core.post { core.onLine { pending = null; core.showChoice(null) } }

    suspend fun catchUp(): String? {
        tabs.catchUp("viewer")
        return core.treeUrl()
    }

    private fun remembered(fileName: String, match: FileMatch): String? {
        val path = chosen[fileName] ?: return null
        if (match is FileMatch.Ambiguous && path in match.candidates) return path
        chosen.remove(fileName)
        return null
    }

    private suspend fun selected(path: String, line: Int, at: Pointed): Selection = live.select(path, line, at, "viewer")
}
