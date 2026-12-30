package prevue.infrastructure.controller

import dev.zacsweers.metro.Inject
import java.io.File
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import prevue.application.service.HotReload
import prevue.application.service.HotReload.Companion.reloadAnswer
import prevue.application.service.LivePreview
import prevue.application.service.LivePreview.Companion.renderAnswer
import prevue.application.service.PreviewCatalog
import prevue.application.service.Tabs
import prevue.application.service.WorkspaceStatus
import prevue.domain.model.BlockedRequest
import prevue.domain.model.Blocker
import prevue.domain.model.ReloadResult
import prevue.domain.model.ShowResult
import prevue.infrastructure.controller.agent.AgentRenderWait
import prevue.infrastructure.controller.agent.command.Previews
import prevue.infrastructure.controller.agent.command.Reload
import prevue.infrastructure.controller.agent.command.Render
import prevue.infrastructure.controller.agent.command.Show
import prevue.infrastructure.controller.agent.command.Wait
import prevue.infrastructure.controller.agent.command.given
import prevue.infrastructure.controller.agent.requester
import prevue.infrastructure.controller.agent.verdict.Reply
import prevue.infrastructure.controller.agent.verdict.composablePreviews
import prevue.infrastructure.controller.agent.verdict.judged
import prevue.infrastructure.controller.browser.BrowserGallery
import prevue.infrastructure.controller.browser.BrowserTabs
import prevue.infrastructure.controller.browser.toJson
import prevue.infrastructure.controller.http.HttpReply
import prevue.infrastructure.controller.http.mapper.assessedJson
import prevue.infrastructure.controller.http.mapper.toJson
import prevue.infrastructure.json.string

@Inject
internal class PreviewController(
    private val status: WorkspaceStatus,
    private val catalog: PreviewCatalog,
    private val tabs: Tabs,
    private val live: LivePreview,
    private val hotReload: HotReload,
    private val renderWait: AgentRenderWait,
    private val browser: BrowserTabs,
    private val gallery: BrowserGallery,
) {
    fun register(routes: Routes) = with(routes) {
        command(Show, handle = renderWait::show)
        command(Wait, handle = renderWait::await)
        command(Previews, handle = ::previews)
        command(Reload, handle = ::reload)
        command(Render, handle = ::renderNow)
        anyMethod("/project-files.json", viewer = true) { ok(browser.sourceIndex()?.toJson() ?: emptyMap<String, Any?>()) }
        anyMethod("/preview-files.json", viewer = true) { ok(browser.previewFiles(gallery::keptOf)) }
        get("/gallery/card") { request ->
            request.query("file")?.let { gallery.card(it) }?.let(::ok) ?: HttpReply.Json(404, mapOf("ok" to false))
        }
        intent("open") { body ->
            val file = requireNotNull(body.string("file")) { "file(풀패스)이 필요하다" }
            ok(browser.open(file, body.string("fn")?.takeIf { it.isNotEmpty() }).toJson())
        }
    }

    private suspend fun previews(body: Body): Reply {
        body.given(Previews.of)?.takeIf { it.isNotBlank() }?.let { of ->
            return composablePreviews(of, indexed(of), File(status.module().repo).canonicalPath)
        }
        val source = File(requireNotNull(body.given(Previews.file)) { "file 또는 of가 필요하다" })
        return Reply(200, mapOf("file" to source.absolutePath, "previews" to catalog.listPreviews(source.path).map { it.toJson() }))
    }

    private suspend fun indexed(of: String) = withTimeoutOrNull(INDEX_MS) {
        while (catalog.previewsOf(of) == null) delay(INDEX_STEP_MS)
        catalog.previewsOf(of)
    }

    private suspend fun renderNow(body: Body): Reply {
        val shown = draw(body.given(Render.at)?.toLong(), body.given(Render.fresh) == true, body.requester())
        return judged(shown.renderAnswer().ok, shown.assessedJson())
    }

    private suspend fun draw(at: Long?, fresh: Boolean, by: String): ShowResult = when {
        at != null -> live.renderAt(at, by)
        fresh -> tabs.showPreview(by)
        else -> live.rerender(by)
    }

    private suspend fun reload(body: Body): Reply {
        val reloaded = hotReload.applySave(body.given(Reload.files).orEmpty(), body.requester())
        if (reloaded is ReloadResult.NothingShown) throw BlockedRequest(Blocker.NothingShown)
        return judged(reloaded.reloadAnswer().ok, reloaded.assessedJson())
    }

    private companion object {
        const val INDEX_MS = 10_000L
        const val INDEX_STEP_MS = 200L
    }
}
