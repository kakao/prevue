package prevue.infrastructure.controller.agent.verdict

import prevue.domain.model.FailureKind
import prevue.infrastructure.controller.agent.command.Command

internal const val DONE = 0
internal const val FAILED = 1
internal const val CHOOSE = 2
internal const val UNAVAILABLE = 3

internal class Reply(val status: Int, val body: Map<String, Any?>, val exitCode: Int = if (status == 200) DONE else FAILED)

internal fun judged(ok: Boolean, body: Map<String, Any?>): Reply = Reply(if (ok) 200 else 422, body)

internal enum class Outcome {
    BoardDone, Single, CompileFailed, TimedOut, Done, Failed, Pending, Skipped,
    NeedsEscalation, NeedsChoice, NeedsApproval, Blocked, NoServer, Started, Preparing,
}

internal object Verdict {
    val HEAD = listOf("ok", "outcome", "exitCode")
    val IMAGE = listOf("rendered", "fresh")

    fun of(command: Command, reply: Reply): Map<String, Any?> {
        val head = buildMap {
            if ("ok" in reply.body) put("ok", reply.body["ok"])
            if (command.tool.outcome) put("outcome", reply.body["outcome"] ?: outcome(reply).name)
            put("exitCode", reply.exitCode)
            if (command.tool.draws) for (key in IMAGE) put(key, reply.body[key])
        }
        return head + (reply.body - (HEAD + IMAGE).toSet())
    }

    private fun outcome(reply: Reply): Outcome {
        val body = reply.body
        return when {
            body["failure"] == FailureKind.COMPILE.name || (body["compile"] as? Map<*, *>)?.get("ok") == false -> Outcome.CompileFailed
            body["pending"] == true -> Outcome.Pending
            body["skipped"] != null -> Outcome.Skipped
            body["rendered"] == true || reply.exitCode == DONE && body["ok"] != false -> Outcome.Done
            else -> Outcome.Failed
        }
    }
}
