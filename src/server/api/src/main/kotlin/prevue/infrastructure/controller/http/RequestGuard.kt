package prevue.infrastructure.controller.http

import com.sun.net.httpserver.HttpExchange

internal class Refusal(val status: Int, val error: String)

internal object RequestGuard {
    fun refusal(ex: HttpExchange, port: Int): Refusal? {
        val host = ex.header("Host")?.lowercase().orEmpty()
        val name = host.substringBeforeLast(':')
        val origin = ex.header("Origin")
        val localViewer = ex.localViewer(origin)
        return when {
            ex.header("Host") == null -> Refusal(400, "Missing Host")
            ex.ambiguous() -> Refusal(FORBIDDEN, "Invalid origin")
            name !in LOOPBACK || host.substringAfterLast(':', "").toIntOrNull() != port -> Refusal(FORBIDDEN, "이 서버의 주소가 아니다: Host $host")
            !localViewer && origin != null && origin != "http://$name:$port" -> Refusal(FORBIDDEN, "다른 출처의 요청은 받지 않는다: $origin")
            !localViewer && ex.fromOtherSite() && !ex.opensViewer() -> Refusal(FORBIDDEN, "다른 사이트의 요청은 받지 않는다")
            ex.requestMethod == "POST" && !ex.isJson() -> Refusal(UNSUPPORTED_TYPE, "POST는 Content-Type: application/json만 받는다")
            else -> null
        }
    }

    private fun HttpExchange.ambiguous() = requestHeaders["Host"]?.size != 1 || (requestHeaders["Origin"]?.size ?: 0) > 1

    private fun HttpExchange.localViewer(origin: String?) = requestURI.toString() == RequestAuth.VIEWER &&
        origin == "null" && requestMethod in setOf("POST", "OPTIONS")

    private fun HttpExchange.header(name: String): String? = requestHeaders.getFirst(name)

    private fun HttpExchange.fromOtherSite() = header("Sec-Fetch-Site").let { it != null && it != "same-origin" && it != "none" }

    private fun HttpExchange.opensViewer() = requestMethod == "GET" && requestURI.path == "/" &&
        header("Sec-Fetch-Mode") == "navigate" && header("Sec-Fetch-Dest") == "document"

    private fun HttpExchange.isJson() = header("Content-Type")?.substringBefore(';')?.trim().equals("application/json", ignoreCase = true)

    private val LOOPBACK = setOf("127.0.0.1", "localhost")
    private const val FORBIDDEN = 403
    private const val UNSUPPORTED_TYPE = 415
}
