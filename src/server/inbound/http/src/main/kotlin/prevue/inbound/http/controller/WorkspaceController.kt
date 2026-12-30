package prevue.inbound.http.controller

import dev.zacsweers.metro.Inject
import prevue.application.service.Boards
import prevue.application.service.LivePreview
import prevue.application.service.Tabs
import prevue.application.service.WorkspaceStatus
import prevue.domain.model.Blocker
import prevue.domain.model.CardResult
import prevue.domain.model.FocusResult
import prevue.domain.model.orBlocked
import prevue.inbound.http.controller.agent.AgentStatus
import prevue.inbound.http.controller.agent.command.Board
import prevue.inbound.http.controller.agent.command.Card
import prevue.inbound.http.controller.agent.command.Close
import prevue.inbound.http.controller.agent.command.Focus
import prevue.inbound.http.controller.agent.command.Selection
import prevue.inbound.http.controller.agent.command.Status
import prevue.inbound.http.controller.agent.command.given
import prevue.inbound.http.controller.agent.requester
import prevue.inbound.http.controller.agent.verdict.Reply
import prevue.inbound.http.controller.agent.verdict.judged
import prevue.inbound.http.controller.agent.verdict.reply
import prevue.inbound.http.controller.browser.BrowserInput
import prevue.inbound.http.controller.browser.BrowserPointing
import prevue.inbound.http.controller.browser.BrowserTabs
import prevue.inbound.http.controller.browser.ViewerFeed
import prevue.inbound.http.controller.browser.ViewerTarget
import prevue.inbound.http.controller.browser.toJson
import prevue.inbound.http.controller.http.HttpReply
import prevue.inbound.http.controller.http.int
import prevue.inbound.http.controller.http.mapper.toEdgeToEdge
import prevue.inbound.http.controller.http.mapper.toJson
import prevue.inbound.http.controller.http.mapper.toPointed
import prevue.json.string

@Inject
internal class WorkspaceController(
    private val status: WorkspaceStatus,
    private val boards: Boards,
    private val tabs: Tabs,
    private val live: LivePreview,
    private val server: AgentStatus,
    private val pointing: BrowserPointing,
    private val browser: BrowserTabs,
    private val input: BrowserInput,
) {
    fun register(routes: Routes, feed: ViewerFeed, target: ViewerTarget) = with(routes) {
        command(Status) { server.reply() }
        command(Board) { board() }
        command(Card, handle = ::card)
        command(Focus, handle = ::focus)
        command(Close, handle = ::close)
        command(Selection, post = ::select) { selection() }
        anyMethod("/identity", viewer = false) { ok(server.identity()) }
        read(ViewerRoute.APP) {
            val (name, icon) = target.identity
            ok(mapOf("name" to name, "icon" to (icon != null), "prevue" to target.version, "reveal" to (target.reveal != null)))
        }
        read(ViewerRoute.STATE) { ok(feed.current()) }
        intent(ViewerRoute.REVEAL) {
            val open = target.reveal ?: return@intent HttpReply.Json(404, mapOf("ok" to false, "error" to "열 수 없다"))
            open()
            accepted
        }
        enqueue(ViewerRoute.FOCUS) { input.enterFocus(it.int(Focus.index.name)) }
        enqueue(ViewerRoute.EXIT) { input.exitFocus() }
        enqueue(ViewerRoute.TAB) { browser.switchTab(requireNotNull(it.string("key")) { "key가 필요하다" }) }
        enqueue(ViewerRoute.CLOSE) { browser.closeTab(requireNotNull(it.string("key")) { "key가 필요하다" }) }
        enqueue(ViewerRoute.CANCEL) { pointing.cancelChoice() }
        intent(ViewerRoute.POINT) { body ->
            val name = requireNotNull(body.string("fileName")) { "fileName이 필요하다" }
            ok(pointing.point(name, body.int("line"), body.toPointed()).toJson())
        }
        intent(ViewerRoute.CHOOSE) { ok(pointing.choose(requireNotNull(it.string("path")) { "path가 필요하다" }).toJson()) }
        intent(ViewerRoute.CATCHUP) { ok(mapOf("ok" to true, "treeUrl" to pointing.catchUp())) }
    }

    private suspend fun close(body: Body): Reply {
        val target = requireNotNull(body.given(Close.target)) { "target(파일 경로 또는 FQN)이 필요하다" }
        return Reply(200, tabs.closeTab(target, body.requester()).toJson())
    }

    private suspend fun card(body: Body): Reply {
        val index = body.int(Card.index.name)
        val drawn = boards.drawCardSnapshot(index, body.given(Card.force) == true, body.requester())
        if (drawn.result is CardResult.Skipped) return Reply(409, drawn.toJson())
        return judged(drawn.renderAnswer().ok, drawn.toJson())
    }

    private suspend fun focus(body: Body): Reply {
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
        return focused.reply()
    }

    private fun board() = Reply(200, status.boardSnapshot().orBlocked(Blocker.NoBoard).toJson())

    private suspend fun select(body: Body): HttpReply {
        val file = requireNotNull(body.string("file")?.takeIf { it.isNotBlank() }) { "file(풀패스)이 필요하다" }
        val line = requireNotNull((body["line"] as? Number)?.toInt()?.takeIf { it > 0 }) { "line이 필요하다" }
        val by = body.requester()
        tabs.catchUp(by)
        return HttpReply.Json(200, live.select(file, line, body.toPointed(), by).toJson())
    }

    private fun selection() = status.selection()?.let { Reply(200, it.toJson()) }
        ?: Reply(404, mapOf("ok" to false, "error" to "선택이 없다 — 뷰어에서 화면의 요소를 클릭한다"))
}
