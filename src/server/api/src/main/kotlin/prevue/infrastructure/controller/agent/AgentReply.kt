package prevue.infrastructure.controller.agent

import kotlin.coroutines.cancellation.CancellationException
import prevue.infrastructure.controller.agent.command.Command
import prevue.infrastructure.controller.agent.verdict.Reply
import prevue.infrastructure.controller.agent.verdict.Verdict
import prevue.infrastructure.controller.agent.verdict.refused
import prevue.infrastructure.controller.http.HttpReply
import prevue.infrastructure.controller.http.failed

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
