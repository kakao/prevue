package prevue.infrastructure.controller.agent

import dev.zacsweers.metro.Inject
import prevue.application.service.Tabs
import prevue.application.service.WorkspaceStatus
import prevue.infrastructure.controller.agent.verdict.Reply
import prevue.infrastructure.controller.http.HttpSeat
import prevue.infrastructure.controller.http.LiveStats
import prevue.infrastructure.controller.http.mapper.toJson

@Inject
internal class AgentStatus(
    private val status: WorkspaceStatus,
    private val tabs: Tabs,
    private val seat: HttpSeat,
    private val observed: LiveStats,
) {
    fun identity() = mapOf("root" to seat.root)

    suspend fun reply(): Reply {
        val where = mapOf("port" to seat.port, "viewer" to "http://127.0.0.1:${seat.port}/", "root" to seat.root, "version" to seat.version)
        val busy = if (tabs.catchUpIfFree("status")) emptyMap() else mapOf("busy" to true)
        return Reply(200, busy + status.read().toJson() + observed.observed() + where)
    }
}
