package prevue.inbound.http.controller.agent

import kotlin.coroutines.cancellation.CancellationException
import prevue.inbound.http.controller.agent.command.Command
import prevue.inbound.http.controller.agent.verdict.Reply
import prevue.inbound.http.controller.agent.verdict.Verdict
import prevue.inbound.http.controller.agent.verdict.refused
import prevue.inbound.http.controller.http.HttpReply
import prevue.inbound.http.controller.http.failed

internal suspend fun Command.answer(handle: suspend () -> Reply): HttpReply {
    val reply = try {
        handle()
    } catch (cause: Throwable) {
        if (cause is CancellationException) throw cause
        val (code, body) = failed(cause)
        if (code == 500) cause.printStackTrace()
        refused(cause) ?: Reply(code, body)
    }
    return HttpReply.Json(reply.status, Verdict.of(this, reply))
}
