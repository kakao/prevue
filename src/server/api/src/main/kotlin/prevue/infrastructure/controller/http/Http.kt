package prevue.infrastructure.controller.http

import com.sun.net.httpserver.HttpExchange
import java.nio.charset.StandardCharsets.UTF_8
import prevue.domain.model.PhraseException
import prevue.domain.model.TargetCandidates
import prevue.infrastructure.json.Json

public fun interface HttpEndpoint {
    public val viewer: Boolean get() = false
    public suspend fun route(request: HttpRequest): HttpReply?
}

internal fun Map<String, Any?>.int(key: String): Int =
    requireNotNull((this[key] as? Number)?.toInt()) { "${key}가 필요하다" }

internal fun Map<String, Any?>.float(key: String): Float =
    requireNotNull((this[key] as? Number)?.toFloat()) { "${key}가 필요하다" }

internal fun failed(cause: Throwable): Pair<Int, Map<String, Any?>> {
    val code = if (cause is IllegalArgumentException) 400 else 500
    val error = if (cause is PhraseException) cause.phrase.text else cause.toString()
    val candidates = (cause as? TargetCandidates)?.let { mapOf("candidates" to it.candidates) }.orEmpty()
    return code to mapOf("ok" to false, "error" to error) + candidates
}

internal fun HttpReply.Json.encoded(): HttpReply.Bytes =
    HttpReply.Bytes(code, "application/json; charset=utf-8", "no-store", Json.str(value).toByteArray(UTF_8))

internal fun HttpExchange.write(reply: HttpReply.Bytes) {
    responseHeaders.add("Content-Type", reply.type)
    responseHeaders.add("Cache-Control", reply.cache)
    sendResponseHeaders(reply.code, reply.content.size.toLong())
    responseBody.use { it.write(reply.content) }
}

internal fun HttpExchange.json(code: Int, value: Any?): Unit = write(HttpReply.Json(code, value).encoded())
