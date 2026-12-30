package prevue.infrastructure.controller.agent

import com.sun.net.httpserver.HttpExchange
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.ContributesIntoSet
import dev.zacsweers.metro.Inject
import java.io.File
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import prevue.domain.model.CardResult
import prevue.domain.model.FocusResult
import prevue.domain.model.Miss
import prevue.domain.model.ShowResult
import prevue.domain.model.TouchResult
import prevue.domain.model.TypeResult
import prevue.domain.model.ScrollResult
import prevue.application.service.Boards
import prevue.application.service.HotReload
import prevue.application.service.LivePreview
import prevue.application.service.PreviewCatalog
import prevue.application.service.WorkspaceStatus
import prevue.application.service.Tabs
import prevue.infrastructure.controller.http.mapper.status
import prevue.infrastructure.controller.http.mapper.toJson
import prevue.infrastructure.controller.http.mapper.toPointed
import prevue.infrastructure.controller.http.mapper.toScreenSize
import prevue.infrastructure.controller.http.mapper.toEdgeToEdge
import prevue.infrastructure.controller.http.mapper.toSystemUi
import prevue.infrastructure.json.string
import prevue.infrastructure.controller.agent.command.COMMANDS
import prevue.infrastructure.controller.agent.command.Board
import prevue.infrastructure.controller.agent.command.Card
import prevue.infrastructure.controller.agent.command.Close
import prevue.infrastructure.controller.agent.command.Command
import prevue.infrastructure.controller.agent.command.Focus
import prevue.infrastructure.controller.agent.command.Previews
import prevue.infrastructure.controller.agent.command.Reload
import prevue.infrastructure.controller.agent.command.Render
import prevue.infrastructure.controller.agent.command.Runs
import prevue.infrastructure.controller.agent.command.Scroll
import prevue.infrastructure.controller.agent.command.Selection
import prevue.infrastructure.controller.agent.command.Show
import prevue.infrastructure.controller.agent.command.Status
import prevue.infrastructure.controller.agent.command.Touch
import prevue.infrastructure.controller.agent.command.Type
import prevue.infrastructure.controller.agent.command.Wait
import prevue.infrastructure.controller.agent.command.given
import prevue.infrastructure.controller.agent.verdict.CHOOSE
import prevue.infrastructure.controller.agent.verdict.FAILED
import prevue.infrastructure.controller.agent.verdict.Reply
import prevue.infrastructure.controller.agent.verdict.Verdict
import prevue.infrastructure.controller.agent.verdict.composablePreviews
import prevue.infrastructure.controller.http.HttpEndpoint
import prevue.infrastructure.controller.http.body
import prevue.infrastructure.controller.http.failed
import prevue.infrastructure.controller.http.int
import prevue.infrastructure.controller.http.json

@ContributesIntoSet(AppScope::class)
public class AgentEndpoint @Inject internal constructor(
    private val status: WorkspaceStatus,
    private val catalog: PreviewCatalog,
    private val tabs: Tabs,
    private val boards: Boards,
    private val live: LivePreview,
    private val hotReload: HotReload,
    renderWait: AgentRenderWait,
    private val server: AgentStatus,
) : HttpEndpoint {
    private val handlers: Map<Command, suspend (Map<String, Any?>) -> Reply> = mapOf(
        Show to renderWait::show, Wait to renderWait::await, Close to ::close, Previews to ::previews, Board to { board() }, Card to ::card,
        Reload to ::reload, Render to ::renderNow, Selection to { selection() }, Focus to ::focus, Touch to ::touch,
        Scroll to ::scroll, Type to ::type, Status to { server.reply() },
    )
    private val posted = routes("POST")
    private val read = routes("GET")

    init {
        val declared = COMMANDS.filter { it.runs is Runs.Route }.toSet()
        check(handlers.keys == declared) {
            "선언과 처리 코드의 짝이 다르다: ${((declared - handlers.keys) + (handlers.keys - declared)).map { it.name }}"
        }
    }

    private fun routes(method: String) = handlers.keys
        .mapNotNull { command -> (command.runs as? Runs.Route)?.takeIf { it.method == method }?.let { it.path to command } }.toMap()

    override suspend fun route(ex: HttpExchange, path: String, method: String): Boolean {
        if (path == "/identity") { ex.json(200, server.identity()); return true }
        if (method == "POST" && path == (Selection.runs as Runs.Route).path) { select(ex); return true }
        val command = posted[path].takeIf { method == "POST" } ?: read[path] ?: return false
        val reply = handled(command, ex)
        ex.json(reply.status, Verdict.of(command, reply))
        return true
    }

    private suspend fun handled(command: Command, ex: HttpExchange): Reply = try {
        handlers.getValue(command)(if (command in posted.values) ex.body() else emptyMap())
    } catch (e: Throwable) {
        if (e is CancellationException) throw e
        val (code, body) = failed(e)
        if (code == 500) e.printStackTrace()
        Reply(code, body)
    }

    private suspend fun close(body: Map<String, Any?>): Reply {
        val target = requireNotNull(body.given(Close.target)) { "target(파일 경로 또는 FQN)이 필요하다" }
        return Reply(200, tabs.closeTab(target, body.requester()).toJson())
    }

    private suspend fun card(body: Map<String, Any?>): Reply {
        val index = body.int(Card.index.name)
        val drawn = boards.drawCard(index, body.given(Card.force) == true, body.requester())
        val changed = (drawn as? CardResult.Drawn)?.takeUnless { it.cached }?.let { status.board()?.cards?.getOrNull(index)?.changed }
        return Reply(cardCode(drawn), drawn.toJson() + (changed?.let { mapOf("changed" to it) } ?: emptyMap()))
    }

    private fun cardCode(result: CardResult) = when (result) {
        is CardResult.Skipped -> 409
        is CardResult.Drawn -> okOr422(result.shot.ok || result.cached)
        is CardResult.WriteFailed -> okOr422(result.cached)
        is CardResult.Pending -> 200
    }

    private suspend fun focus(body: Map<String, Any?>): Reply {
        val index = body.int(Focus.index.name)
        val by = body.requester()
        val size = body.toScreenSize()
        val systemUi = body.toSystemUi()
        val edgeToEdge = body.toEdgeToEdge()
        val entering = body.given(Focus.off) != true && body.given(Focus.on) != false
        val focused: FocusResult = if (entering) boards.focus(index, by, size, systemUi, edgeToEdge) else {
            require(size == null && systemUi == null && edgeToEdge == null) { "크기 · 시스템 UI는 인터랙티브 카드에만 준다 — on=true와 함께" }
            boards.exitInteractive(index, by)
        }
        return Reply(okOr422(focused !is FocusResult.On || focused.result.ok), focused.toJson())
    }

    private fun board() = Reply(200, status.board()?.toJson() ?: mapOf("ok" to false, "error" to "보드가 없다 — 파일 경로로 show 한다"))

    private suspend fun select(ex: HttpExchange) {
        val body = ex.body()
        val file = requireNotNull(body.string("file")?.takeIf { it.isNotBlank() }) { "file(풀패스)이 필요하다" }
        val line = requireNotNull((body["line"] as? Number)?.toInt()?.takeIf { it > 0 }) { "line이 필요하다" }
        val by = body.requester()
        tabs.catchUp(by)
        val sel = live.select(file, line, body.toPointed(), by)
        ex.json(200, sel.toJson())
    }

    private fun selection() = status.selection()?.let { Reply(200, it.toJson()) }
        ?: Reply(404, mapOf("ok" to false, "error" to "선택이 없다 — 뷰어에서 화면의 요소를 클릭한다"))

    private suspend fun previews(body: Map<String, Any?>): Reply {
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

    private suspend fun renderNow(body: Map<String, Any?>): Reply {
        val shown = draw(body.given(Render.at)?.toLong(), body.given(Render.fresh) == true, body.requester())
        return Reply(okOr422(shown.ok), shown.toJson())
    }

    private suspend fun draw(at: Long?, fresh: Boolean, by: String): ShowResult = when {
        at != null -> live.renderAt(at, by)
        fresh -> tabs.showPreview(by)
        else -> live.rerender(by)
    }

    private suspend fun reload(body: Map<String, Any?>): Reply {
        val reloaded = hotReload.applySave(body.given(Reload.files).orEmpty(), body.requester())
        return Reply(okOr422(reloaded.ok), reloaded.toJson())
    }

    private suspend fun touch(body: Map<String, Any?>): Reply {
        val type = body.given(Touch.action) ?: "tap"
        val by = body.requester()
        val settle = body.given(Touch.noSettle) != true
        val touched = body.given(Touch.at)?.let { live.touchAt(it, type, by, settle) }
            ?: live.touch(type, body.int(Touch.x.name), body.int(Touch.y.name), by, settle, thumb = body.given(Touch.thumb) == true)
        return when (touched) {
            is TouchResult.Missed -> missed(touched.miss)
            is TouchResult.Settled -> Reply(okOr422(touched.result.ok), touched.toJson())
            is TouchResult.Sent -> Reply(200, touched.toJson())
        }
    }

    private suspend fun scroll(body: Map<String, Any?>): Reply {
        val scrolled = live.scroll(
            body.given(Scroll.amount)?.toDouble(), body.given(Scroll.horizontal) == true, body.given(Scroll.at),
            body.requester(), body.given(Scroll.until),
        )
        return when (scrolled) {
            is ScrollResult.Missed -> missed(scrolled.miss)
            is ScrollResult.Settled -> {
                val notFound = scrolled.result.ok && scrolled.sought && scrolled.found == null
                Reply(if (notFound) 404 else okOr422(scrolled.result.ok), scrolled.toJson())
            }
        }
    }

    private fun missed(miss: Miss) = Reply(miss.status(), miss.toJson(), if (miss is Miss.Choose) CHOOSE else FAILED)

    private suspend fun type(body: Map<String, Any?>): Reply {
        val typed = live.type(body.given(Type.text) ?: "", body.requester())
        return Reply(okOr422(typed is TypeResult.Settled && typed.result.ok), typed.toJson())
    }

    private fun okOr422(ok: Boolean) = if (ok) 200 else 422

    private companion object {
        const val INDEX_MS = 10_000L
        const val INDEX_STEP_MS = 200L
    }
}
