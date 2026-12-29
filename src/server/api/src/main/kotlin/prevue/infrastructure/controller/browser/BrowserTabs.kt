package prevue.infrastructure.controller.browser

import dev.zacsweers.metro.Inject
import java.io.File
import prevue.domain.model.SourceId
import prevue.domain.model.SourceIndex
import prevue.domain.model.phrase
import prevue.application.service.PreviewCatalog
import prevue.application.service.WorkspaceStatus
import prevue.application.service.Tabs
import prevue.infrastructure.controller.browser.BrowserPresenter.OpenResult

@Inject
internal class BrowserTabs(
    private val core: BrowserPresenter,
    private val tabs: Tabs,
    private val status: WorkspaceStatus,
    private val catalog: PreviewCatalog,
) {
    fun switchTab(key: String) = core.post { tabs.openPreview(key, null, emptyMap(), by = "viewer") }

    fun closeTab(key: String) = core.post { tabs.closeTab(key, by = "viewer") }

    fun open(path: String, function: String?): OpenResult {
        val f = File(path)
        val source = catalog.findSource(path) ?: return OpenResult.NoPreview(phrase("open.missing", "file" to f.name))
        if (!source.hosted) return OpenResult.OtherApp(f.absolutePath)
        val specs = catalog.listPreviews(source.id)
        if (specs.isEmpty()) return OpenResult.NoPreview(phrase("open.noPreview", "file" to f.name))
        if (function != null && specs.none { it.functionName == function }) {
            return OpenResult.NoPreview(phrase("open.noFunction", "file" to f.name, "fn" to function))
        }
        core.post { tabs.openFile(source.id, function, by = "viewer") }
        return OpenResult.Opened
    }

    fun sourceIndex(): SourceIndex? = catalog.sourceIndex()

    fun previewFiles(kept: (SourceId) -> Map<String, Any?>?): Map<String, Any?> =
        previewFilesJson(catalog.index(), File(status.module().repo).canonicalPath, kept)
}
