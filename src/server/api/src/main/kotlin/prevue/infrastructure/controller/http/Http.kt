package prevue.infrastructure.controller.http

import com.sun.net.httpserver.HttpExchange
import java.nio.charset.StandardCharsets.UTF_8
import prevue.application.domain.model.PhraseException
import prevue.application.domain.model.TargetCandidates
import prevue.infrastructure.json.Json

public fun interface HttpEndpoint {
    public val viewer: Boolean get() = false
    public suspend fun route(ex: HttpExchange, path: String, method: String): Boolean
}

internal fun HttpExchange.body(): Map<String, Any?> {
    val text = requestBody.readBytes().toString(UTF_8)
    if (text.isBlank()) return emptyMap()
    val parsed = try {
        Json.parse(text)
    } catch (e: Exception) {
        throw IllegalArgumentException("잘못된 JSON: ${e.message ?: e}", e)
    }
    @Suppress("UNCHECKED_CAST")
    return parsed as? Map<String, Any?> ?: throw IllegalArgumentException("JSON 객체가 아니다")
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

internal fun HttpExchange.json(code: Int, v: Any?) {
    val bytes = Json.str(v).toByteArray(UTF_8)
    responseHeaders.add("Content-Type", "application/json; charset=utf-8")
    responseHeaders.add("Cache-Control", "no-store")
    sendResponseHeaders(code, bytes.size.toLong())
    responseBody.use { it.write(bytes) }
}
