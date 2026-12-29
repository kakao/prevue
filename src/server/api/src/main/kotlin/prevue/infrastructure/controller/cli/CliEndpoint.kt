package prevue.infrastructure.controller.cli

import com.sun.net.httpserver.HttpExchange
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.ContributesIntoSet
import dev.zacsweers.metro.Inject
import java.io.File
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import prevue.application.domain.model.CardResult
import prevue.application.domain.model.FocusResult
import prevue.application.domain.model.Miss
import prevue.application.domain.model.ShowResult
import prevue.application.domain.model.TouchResult
import prevue.application.domain.model.TypeResult
import prevue.application.domain.model.ScrollResult
import prevue.application.service.Boards
import prevue.application.service.HotReload
import prevue.application.service.Live
import prevue.application.service.Status as StatusService
import prevue.application.service.Tabs
import prevue.infrastructure.controller.http.mapper.status
import prevue.infrastructure.controller.http.mapper.toJson
import prevue.infrastructure.controller.http.mapper.toPointed
import prevue.infrastructure.controller.http.mapper.toScreenSize
import prevue.infrastructure.controller.http.mapper.toEdgeToEdge
import prevue.infrastructure.controller.http.mapper.toSystemUi
import prevue.infrastructure.json.string
import prevue.infrastructure.controller.cli.command.COMMANDS
import prevue.infrastructure.controller.cli.command.Board
import prevue.infrastructure.controller.cli.command.Card
import prevue.infrastructure.controller.cli.command.Close
import prevue.infrastructure.controller.cli.command.Command
import prevue.infrastructure.controller.cli.command.Focus
import prevue.infrastructure.controller.cli.command.Previews
import prevue.infrastructure.controller.cli.command.Reload
import prevue.infrastructure.controller.cli.command.Render
import prevue.infrastructure.controller.cli.command.Runs
import prevue.infrastructure.controller.cli.command.Scroll
import prevue.infrastructure.controller.cli.command.Selection
import prevue.infrastructure.controller.cli.command.Show
import prevue.infrastructure.controller.cli.command.Status
import prevue.infrastructure.controller.cli.command.Touch
import prevue.infrastructure.controller.cli.command.Type
import prevue.infrastructure.controller.cli.command.WAIT_SECONDS
import prevue.infrastructure.controller.cli.command.Wait
import prevue.infrastructure.controller.cli.command.given
import prevue.infrastructure.controller.cli.verdict.CHOOSE
import prevue.infrastructure.controller.cli.verdict.FAILED
import prevue.infrastructure.controller.cli.verdict.Reply
import prevue.infrastructure.controller.cli.verdict.Verdict
import prevue.infrastructure.controller.cli.verdict.composablePreviews
import prevue.infrastructure.controller.cli.verdict.reply
import prevue.infrastructure.controller.http.HttpEndpoint
import prevue.infrastructure.controller.http.HttpSeat
import prevue.infrastructure.controller.http.LiveStats
import prevue.infrastructure.controller.http.body
import prevue.infrastructure.controller.http.failed
import prevue.infrastructure.controller.http.int
import prevue.infrastructure.controller.http.json

@ContributesIntoSet(AppScope::class)
public class CliEndpoint @Inject internal constructor(
    private val status: StatusService,
    private val tabs: Tabs,
    private val boards: Boards,
    private val live: Live,
    private val hotReload: HotReload,
    private val firstShow: FirstShow,
    seat: HttpSeat,
    private val observed: LiveStats,
) : HttpEndpoint {
    private val port = seat.port
    private val root = seat.root
    private val version = seat.version

    private val handlers: Map<Command, suspend (Map<String, Any?>) -> Reply> = mapOf(
        Show to ::show, Wait to ::await, Close to ::close, Previews to ::previews, Board to { board() }, Card to ::card,
        Reload to ::reload, Render to ::renderNow, Selection to { selection() }, Focus to ::focus, Touch to ::touch,
        Scroll to ::scroll, Type to ::type, Status to { readStatus() },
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
        if (path == "/identity") { ex.json(200, mapOf("root" to root)); return true }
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

    private suspend fun readStatus(): Reply {
        val where = mapOf("port" to port, "viewer" to "http://127.0.0.1:$port/", "root" to root, "version" to version)
        val busy = if (tabs.catchUpIfFree("status")) emptyMap() else mapOf("busy" to true)
        return Reply(200, busy + status.read().toJson() + observed.observed() + where)
    }

    private suspend fun show(b: Map<String, Any?>): Reply {
        val target = requireNotNull(b.given(Show.target)) { "target(파일 경로 또는 FQN)이 필요하다" }
        val index = b.given(Show.index)?.toInt()
        val params = b.given(Show.params).orEmpty()
        val shown = (if (params.isEmpty()) firstShow.take(target, index) else null)
            ?: tabs.openPreview(target, index, params, b.string("by") ?: "http")
        if (status.board() == null || status.interactive())
            return Reply(okOr422(shown.ok), shown.toJson() + mapOf("board" to null, "previews" to emptyList<Any>()))
        val waited = status.awaitBoard(timeoutMs(b.given(Show.timeout)))
        return waited.reply(moved(shown), b.given(Show.detail) == true)
    }

    private fun moved(shown: ShowResult): Map<String, Any?> =
        mapOf("tab" to (shown.tab?.name?.lowercase() ?: activeFile())) + (shown.closedTab?.let { mapOf("closedTab" to it) } ?: emptyMap())

    private fun activeFile() = status.activeTab()?.file?.id?.location

    private suspend fun close(b: Map<String, Any?>): Reply {
        val target = requireNotNull(b.given(Close.target)) { "target(파일 경로 또는 FQN)이 필요하다" }
        return Reply(200, tabs.closeTab(target, b.string("by") ?: "http").toJson())
    }

    private suspend fun card(b: Map<String, Any?>): Reply {
        val index = b.int(Card.index.name)
        val r = boards.drawCard(index, b.given(Card.force) == true, b.string("by") ?: "viewer")
        val changed = (r as? CardResult.Drawn)?.takeUnless { it.cached }?.let { status.board()?.cards?.getOrNull(index)?.changed }
        return Reply(cardCode(r), r.toJson() + (changed?.let { mapOf("changed" to it) } ?: emptyMap()))
    }

    private fun cardCode(r: CardResult) = when (r) {
        is CardResult.Skipped -> 409
        is CardResult.Drawn -> okOr422(r.shot.ok || r.cached)
        is CardResult.WriteFailed -> okOr422(r.cached)
        is CardResult.Pending -> 200
    }

    private suspend fun focus(b: Map<String, Any?>): Reply {
        val index = b.int(Focus.index.name)
        val by = b.string("by") ?: "viewer"
        val size = b.toScreenSize()
        val systemUi = b.toSystemUi()
        val edgeToEdge = b.toEdgeToEdge()
        val r: FocusResult = if (b.given(Focus.off) != true && b.given(Focus.on) != false) boards.focus(index, by, size, systemUi, edgeToEdge) else {
            require(size == null && systemUi == null && edgeToEdge == null) { "크기 · 시스템 UI는 인터랙티브 카드에만 준다 — on=true와 함께" }
            boards.exitInteractive(index, by)
        }
        return Reply(okOr422(r !is FocusResult.On || r.result.ok), r.toJson())
    }

    private fun board() = Reply(200, status.board()?.toJson() ?: mapOf("ok" to false, "error" to "보드가 없다 — 파일 경로로 show 한다"))

    private suspend fun select(ex: HttpExchange) {
        val b = ex.body()
        val file = requireNotNull(b.string("file")?.takeIf { it.isNotBlank() }) { "file(풀패스)이 필요하다" }
        val line = requireNotNull((b["line"] as? Number)?.toInt()?.takeIf { it > 0 }) { "line이 필요하다" }
        val by = b.string("by") ?: "viewer"
        tabs.catchUp(by)
        val sel = live.select(file, line, b.toPointed(), by)
        ex.json(200, sel.toJson())
    }

    private fun selection() = status.selection()?.let { Reply(200, it.toJson()) }
        ?: Reply(404, mapOf("ok" to false, "error" to "선택이 없다 — 뷰어에서 화면의 요소를 클릭한다"))

    private suspend fun previews(b: Map<String, Any?>): Reply {
        b.given(Previews.of)?.takeIf { it.isNotBlank() }?.let { of ->
            return composablePreviews(of, indexed(of), File(status.module().repo).canonicalPath)
        }
        val f = File(requireNotNull(b.given(Previews.file)) { "file 또는 of가 필요하다" })
        return Reply(200, mapOf("file" to f.absolutePath, "previews" to status.listPreviews(status.projectSource(f.path)).map { it.toJson() }))
    }

    private suspend fun indexed(of: String) = withTimeoutOrNull(INDEX_MS) {
        while (status.findPreviews(of) == null) delay(INDEX_STEP_MS)
        status.findPreviews(of)
    }

    private suspend fun renderNow(b: Map<String, Any?>): Reply {
        val r = draw(b.given(Render.at)?.toLong(), b.given(Render.fresh) == true, b.string("by") ?: "http")
        return Reply(okOr422(r.ok), r.toJson())
    }

    private suspend fun draw(at: Long?, fresh: Boolean, by: String): ShowResult = when {
        at != null -> live.renderAt(at, by)
        fresh -> tabs.showPreview(by)
        else -> live.rerender(by)
    }

    private suspend fun reload(b: Map<String, Any?>): Reply {
        val r = hotReload.applySave(b.given(Reload.files).orEmpty(), b.string("by") ?: "http")
        return Reply(okOr422(r.ok), r.toJson())
    }

    private suspend fun await(b: Map<String, Any?>): Reply {
        val r = status.awaitRender(b.given(Wait.files).orEmpty(), timeoutMs(b.given(Wait.timeout)))
        return r.reply(mapOf("tab" to activeFile()), b.given(Wait.detail) == true)
    }

    private fun timeoutMs(seconds: Number?) = ((seconds ?: WAIT_SECONDS).toDouble() * 1000).toLong()

    private suspend fun touch(b: Map<String, Any?>): Reply {
        val type = b.given(Touch.action) ?: "tap"
        val by = b.string("by") ?: "viewer"
        val settle = b.given(Touch.noSettle) != true
        val r = b.given(Touch.at)?.let { live.touchAt(it, type, by, settle) }
            ?: live.touch(type, b.int(Touch.x.name), b.int(Touch.y.name), by, settle, thumb = b.given(Touch.thumb) == true)
        return when (r) {
            is TouchResult.Missed -> missed(r.miss)
            is TouchResult.Settled -> Reply(okOr422(r.result.ok), r.toJson())
            is TouchResult.Sent -> Reply(200, r.toJson())
        }
    }

    private suspend fun scroll(b: Map<String, Any?>): Reply {
        val r = live.scroll(
            b.given(Scroll.amount)?.toDouble(), b.given(Scroll.horizontal) == true, b.given(Scroll.at),
            b.string("by") ?: "cli", b.given(Scroll.until),
        )
        return when (r) {
            is ScrollResult.Missed -> missed(r.miss)
            is ScrollResult.Settled -> Reply(if (r.result.ok && r.sought && r.found == null) 404 else okOr422(r.result.ok), r.toJson())
        }
    }

    private fun missed(miss: Miss) = Reply(miss.status(), miss.toJson(), if (miss is Miss.Choose) CHOOSE else FAILED)

    private suspend fun type(b: Map<String, Any?>): Reply {
        val r = live.type(b.given(Type.text) ?: "", b.string("by") ?: "cli")
        return Reply(okOr422(r is TypeResult.Settled && r.result.ok), r.toJson())
    }

    private fun okOr422(ok: Boolean) = if (ok) 200 else 422

    private companion object {
        const val INDEX_MS = 10_000L
        const val INDEX_STEP_MS = 200L
    }
}
