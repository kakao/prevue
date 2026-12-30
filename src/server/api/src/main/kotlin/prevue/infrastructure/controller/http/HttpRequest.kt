package prevue.infrastructure.controller.http

import java.net.URLDecoder
import java.nio.charset.StandardCharsets.UTF_8
import prevue.infrastructure.json.Json

public class HttpRequest internal constructor(
    internal val method: String,
    internal val path: String,
    private val rawQuery: String? = null,
    internal val viewer: Boolean = false,
    private val readBody: () -> ByteArray = { byteArrayOf() },
) {
    internal fun query(name: String): String? =
        rawQuery?.split('&')?.firstNotNullOfOrNull { pair ->
            pair.split('=', limit = 2).takeIf { it.size == 2 && it[0] == name }?.let { URLDecoder.decode(it[1], UTF_8) }
        }?.takeIf { it.isNotEmpty() }

    internal fun body(): Map<String, Any?> {
        val text = readBody().toString(UTF_8)
        if (text.isBlank()) return emptyMap()
        val parsed = try {
            Json.parse(text)
        } catch (e: Exception) {
            throw IllegalArgumentException("잘못된 JSON: ${e.message ?: e}", e)
        }
        @Suppress("UNCHECKED_CAST")
        return parsed as? Map<String, Any?> ?: throw IllegalArgumentException("JSON 객체가 아니다")
    }
}
