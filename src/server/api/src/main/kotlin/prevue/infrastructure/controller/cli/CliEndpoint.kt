package prevue.infrastructure.controller.cli

import com.sun.net.httpserver.HttpExchange
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.ContributesIntoSet
import dev.zacsweers.metro.Inject
import java.io.File
import prevue.application.domain.model.BoardView
import prevue.application.domain.model.CardResult
import prevue.application.domain.model.FocusResult
import prevue.application.domain.model.ShowResult
import prevue.application.domain.model.TouchResult
import prevue.application.domain.model.TypeResult
import prevue.application.domain.model.ScrollResult
import prevue.application.service.Boards
import prevue.application.service.HotReload
import prevue.application.service.Live
import prevue.application.service.Status as StatusService
import prevue.application.service.Tabs
import prevue.infrastructure.controller.http.mapper.composablePreviewsJson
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
import prevue.infrastructure.controller.http.HttpEndpoint
import prevue.infrastructure.controller.http.HttpSeat
import prevue.infrastructure.controller.http.LiveStats
import prevue.infrastructure.controller.http.body
import prevue.infrastructure.controller.http.int
import prevue.infrastructure.controller.http.json

@ContributesIntoSet(AppScope::class)
public class CliEndpoint @Inject internal constructor(
    private val status: StatusService,
    private val tabs: Tabs,
    private val boards: Boards,
    private val live: Live,
    private val hotReload: HotReload,
    seat: HttpSeat,
    private val observed: LiveStats,
) : HttpEndpoint {
    private val port = seat.port
    private val root = seat.root
    private val version = seat.version

    private val handlers: Map<Command, suspend (HttpExchange) -> Unit> = mapOf(
        Show to ::show, Wait to ::await, Close to ::close, Previews to { previews(it) }, Board to { board(it) }, Card to ::card,
        Reload to ::reload, Render to ::renderNow, Selection to { selection(it) }, Focus to ::focus, Touch to ::touch,
        Scroll to ::scroll, Type to ::type, Status to ::readStatus,
    )
    private val posted = routes("POST")
    private val read = routes("GET")

    init {
        val declared = COMMANDS.filter { it.runs is Runs.Route }.toSet()
        check(handlers.keys == declared) {
            "선언과 처리 코드의 짝이 다르다: ${((declared - handlers.keys) + (handlers.keys - declared)).map { it.name }}"
        }
    }

    private fun routes(method: String) = handlers.entries
        .mapNotNull { (command, handler) -> (command.runs as? Runs.Route)?.takeIf { it.method == method }?.let { it.path to handler } }.toMap()

    override suspend fun route(ex: HttpExchange, path: String, method: String): Boolean {
        val handler = posted[path].takeIf { method == "POST" } ?: pointing(path, method) ?: read[path] ?: return identity(ex, path)
        handler(ex)
        return true
    }

    private fun pointing(path: String, method: String): (suspend (HttpExchange) -> Unit)? =
        ::select.takeIf { method == "POST" && path == (Selection.runs as Runs.Route).path }

    private fun identity(ex: HttpExchange, path: String): Boolean {
        if (path != "/identity") return false
        ex.json(200, mapOf("root" to root))
        return true
    }

    private suspend fun readStatus(ex: HttpExchange) {
        val where = mapOf("port" to port, "viewer" to "http://127.0.0.1:$port/", "root" to root, "version" to version)
        tabs.catchUp("status")
        ex.json(200, status.read().toJson() + observed.observed() + where)
    }

    private suspend fun show(ex: HttpExchange) {
        val b = ex.body()
        val target = requireNotNull(b.given(Show.target)) { "target(파일 경로 또는 FQN)이 필요하다" }
        val (r, board) = openWithBoard(target, b.given(Show.index)?.toInt(), b.given(Show.params).orEmpty(), b.string("by") ?: "http")
        val previews = board?.previews?.map { it.toJson() } ?: emptyList()
        ex.json(okOr422(r.ok), r.toJson() + mapOf("board" to board?.toJson(), "previews" to previews))
    }

    private suspend fun openWithBoard(target: String, index: Int?, params: Map<String, String>, by: String): Pair<ShowResult, BoardView?> =
        tabs.openPreview(target, index, params, by) to status.board()?.takeUnless { status.interactive() }

    private suspend fun close(ex: HttpExchange) {
        val b = ex.body()
        val target = requireNotNull(b.given(Close.target)) { "target(파일 경로 또는 FQN)이 필요하다" }
        ex.json(200, tabs.closeTab(target, b.string("by") ?: "http").toJson())
    }

    private suspend fun card(ex: HttpExchange) {
        val b = ex.body()
        val index = b.int(Card.index.name)
        val r = boards.drawCard(index, b.given(Card.force) == true, b.string("by") ?: "viewer")
        val changed = (r as? CardResult.Drawn)?.takeUnless { it.cached }?.let { status.board()?.cards?.getOrNull(index)?.changed }
        ex.json(cardCode(r), r.toJson() + (changed?.let { mapOf("changed" to it) } ?: emptyMap()))
    }

    private fun cardCode(r: CardResult) = when (r) {
        is CardResult.Skipped -> 409
        is CardResult.Drawn -> okOr422(r.shot.ok || r.cached)
        is CardResult.WriteFailed -> okOr422(r.cached)
        is CardResult.Pending -> 200
    }

    private suspend fun focus(ex: HttpExchange) {
        val b = ex.body()
        val index = b.int(Focus.index.name)
        val by = b.string("by") ?: "viewer"
        val size = b.toScreenSize()
        val systemUi = b.toSystemUi()
        val edgeToEdge = b.toEdgeToEdge()
        val r: FocusResult = if (b.given(Focus.off) != true && b.given(Focus.on) != false) boards.focus(index, by, size, systemUi, edgeToEdge) else {
            require(size == null && systemUi == null && edgeToEdge == null) { "크기 · 시스템 UI는 인터랙티브 카드에만 준다 — --on과 함께" }
            boards.exitInteractive(index, by)
        }
        ex.json(okOr422(r !is FocusResult.On || r.result.ok), r.toJson())
    }

    private fun board(ex: HttpExchange) =
        ex.json(200, status.board()?.toJson() ?: mapOf("ok" to false, "error" to "보드가 없다 — 파일 경로로 show 한다"))

    private suspend fun select(ex: HttpExchange) {
        val b = ex.body()
        val file = requireNotNull(b.string("file")?.takeIf { it.isNotBlank() }) { "file(풀패스)이 필요하다" }
        val line = requireNotNull((b["line"] as? Number)?.toInt()?.takeIf { it > 0 }) { "line이 필요하다" }
        val sel = live.select(file, line, b.toPointed(), b.string("by") ?: "viewer")
        ex.json(200, sel.toJson())
    }

    private fun selection(ex: HttpExchange) {
        val sel = status.selection()
        ex.json(if (sel == null) 404 else 200, sel?.toJson() ?: mapOf("ok" to false, "error" to "선택이 없다 — 뷰어에서 화면의 요소를 클릭한다"))
    }

    private fun previews(ex: HttpExchange) {
        val b = ex.body()
        b.given(Previews.of)?.takeIf { it.isNotBlank() }?.let { of ->
            ex.json(200, composablePreviewsJson(of, status.findPreviews(of), File(status.module().repo).canonicalPath))
            return
        }
        val f = File(requireNotNull(b.given(Previews.file)) { "file 또는 of가 필요하다" })
        ex.json(200, mapOf("file" to f.absolutePath, "previews" to status.listPreviews(status.source(f.path).id).map { it.toJson() }))
    }

    private suspend fun renderNow(ex: HttpExchange) {
        val b = ex.body()
        val r = draw(b.given(Render.at)?.toLong(), b.given(Render.fresh) == true, b.string("by") ?: "http")
        ex.json(okOr422(r.ok), r.toJson())
    }

    private suspend fun draw(at: Long?, fresh: Boolean, by: String): ShowResult = when {
        at != null -> live.renderAt(at, by)
        fresh -> tabs.showPreview(by)
        else -> live.rerender(by)
    }

    private suspend fun reload(ex: HttpExchange) {
        val b = ex.body()
        val r = hotReload.applySave(b.given(Reload.files).orEmpty(), b.string("by") ?: "http")
        ex.json(okOr422(r.ok), r.toJson())
    }

    private suspend fun await(ex: HttpExchange) {
        val b = ex.body()
        val r = status.awaitRender(b.given(Wait.files).orEmpty(), timeoutMs(b.given(Wait.timeout)))
        ex.json(okOr422(r.ok), r.toJson() + mapOf("tab" to status.activeTab()?.file?.id?.location))
    }

    private fun timeoutMs(seconds: Number?) = ((seconds ?: WAIT_SECONDS).toDouble() * 1000).toLong()

    private suspend fun touch(ex: HttpExchange) {
        val b = ex.body()
        val type = b.given(Touch.action) ?: "tap"
        val by = b.string("by") ?: "viewer"
        val settle = b.given(Touch.noSettle) != true
        val r = b.given(Touch.at)?.let { live.touchAt(it, type, by, settle) }
            ?: live.touch(type, b.int(Touch.x.name), b.int(Touch.y.name), by, settle, thumb = b.given(Touch.thumb) == true)
        ex.json(touchCode(r), r.toJson())
    }

    private fun touchCode(r: TouchResult) = when (r) {
        is TouchResult.Missed -> r.miss.status()
        is TouchResult.Settled -> okOr422(r.result.ok)
        else -> 200
    }

    private suspend fun scroll(ex: HttpExchange) {
        val b = ex.body()
        val r = live.scroll(
            b.given(Scroll.amount)?.toDouble(), b.given(Scroll.horizontal) == true, b.given(Scroll.at),
            b.string("by") ?: "cli", b.given(Scroll.until),
        )
        val code = when (r) {
            is ScrollResult.Missed -> r.miss.status()
            is ScrollResult.Settled -> if (r.result.ok && r.sought && r.found == null) 404 else okOr422(r.result.ok)
        }
        ex.json(code, r.toJson())
    }

    private suspend fun type(ex: HttpExchange) {
        val b = ex.body()
        val r = live.type(b.given(Type.text) ?: "", b.string("by") ?: "cli")
        ex.json(okOr422(r is TypeResult.Settled && r.result.ok), r.toJson())
    }

    private fun okOr422(ok: Boolean) = if (ok) 200 else 422
}
