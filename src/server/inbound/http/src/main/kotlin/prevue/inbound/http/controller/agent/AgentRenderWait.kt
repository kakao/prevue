package prevue.inbound.http.controller.agent

import dev.zacsweers.metro.Inject
import prevue.application.service.RenderWait
import prevue.application.service.RenderWait.BoardWait
import prevue.application.service.Tabs
import prevue.application.service.WorkspaceStatus
import prevue.domain.model.ShowResult
import prevue.domain.model.OpenResult
import prevue.inbound.http.controller.agent.command.Show
import prevue.inbound.http.controller.agent.command.WAIT_SECONDS
import prevue.inbound.http.controller.agent.command.Wait
import prevue.inbound.http.controller.agent.command.given
import prevue.inbound.http.controller.agent.verdict.Reply
import prevue.inbound.http.controller.agent.verdict.reply

@Inject
internal class AgentRenderWait(
    private val status: WorkspaceStatus,
    private val tabs: Tabs,
    private val firstShow: FirstShow,
    private val renderWait: RenderWait,
) {
    suspend fun show(body: Map<String, Any?>): Reply {
        val target = requireNotNull(body.given(Show.target)) { "target(파일 경로 또는 FQN)이 필요하다" }
        val index = body.given(Show.index)?.toInt()
        val params = body.given(Show.params).orEmpty()
        val shown = (if (params.isEmpty()) firstShow.take(target, index) else null)
            ?: tabs.openPreview(target, index, params, body.requester())
        val detail = body.given(Show.detail) == true
        return when (shown) {
            is OpenResult.Held -> shown.board.reply(moved(shown), detail)
            is ShowResult -> when (val board = renderWait.awaitBoard(timeoutMs(body.given(Show.timeout)))) {
                BoardWait.Immediate -> shown.reply()
                is BoardWait.Waited -> board.result.reply(moved(shown), detail)
            }
        }
    }

    private fun moved(shown: OpenResult): Map<String, Any?> =
        mapOf("tab" to (shown.tab?.name?.lowercase() ?: activeFile())) + (shown.closedTab?.let { mapOf("closedTab" to it) } ?: emptyMap())

    private fun activeFile() = status.activeTab()?.file?.id?.location

    suspend fun await(body: Map<String, Any?>): Reply {
        val waited = renderWait.awaitRender(body.given(Wait.files).orEmpty(), timeoutMs(body.given(Wait.timeout)))
        return waited.reply(mapOf("tab" to activeFile()), body.given(Wait.detail) == true)
    }

    private fun timeoutMs(seconds: Number?) = ((seconds ?: WAIT_SECONDS).toDouble() * 1000).toLong()
}
