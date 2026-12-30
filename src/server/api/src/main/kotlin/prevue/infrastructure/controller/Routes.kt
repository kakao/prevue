package prevue.infrastructure.controller

import prevue.infrastructure.controller.agent.answer
import prevue.infrastructure.controller.agent.command.COMMANDS
import prevue.infrastructure.controller.agent.command.Command
import prevue.infrastructure.controller.agent.command.Runs
import prevue.infrastructure.controller.agent.verdict.Reply
import prevue.infrastructure.controller.http.HttpEndpoint
import prevue.infrastructure.controller.http.HttpReply
import prevue.infrastructure.controller.http.HttpRequest

internal typealias Body = Map<String, Any?>
private typealias Handler = suspend (HttpRequest) -> HttpReply

internal fun ok(value: Any?): HttpReply = HttpReply.Json(200, value)
internal val accepted = ok(mapOf("ok" to true))

internal class Routes {
    private data class Key(val method: String, val path: String)
    private class Route(val viewer: Boolean, val handle: Handler)

    private val routes = mutableMapOf<Key, Route>()
    private val commands = mutableSetOf<Command>()

    private fun register(method: String, path: String, viewer: Boolean, handle: Handler) {
        val key = key(method, path)
        check(path == key.path) { "중복 경로: $method $path" }
        check(key !in routes) { "중복 경로: $method $path" }
        routes[key] = Route(viewer, handle)
    }

    fun command(command: Command, post: (suspend (Body) -> HttpReply)? = null, handle: suspend (Body) -> Reply) {
        val route = command.runs as Runs.Route
        check(commands.add(command)) { "중복 명령: ${command.name}" }
        val handler: Handler = { request ->
            command.answer { handle(if (route.method == "POST") request.body() else emptyMap()) }
        }
        when (route.method) {
            "GET" -> {
                register("GET", route.path, false, handler)
                register(OTHER, route.path, false, handler)
                if (post == null) register("POST", route.path, false, handler)
                else register("POST", route.path, false) { post(it.body()) }
            }
            "POST" -> {
                check(post == null)
                register("POST", route.path, false, handler)
            }
            else -> error("지원하지 않는 메서드: ${route.method}")
        }
    }

    fun read(path: String, viewer: Boolean, handle: Handler) {
        for (method in listOf("GET", "POST", OTHER)) register(method, path, viewer, handle)
    }

    fun get(path: String, handle: Handler) = register("GET", path, true, handle)

    fun intent(name: String, handle: suspend (Body) -> HttpReply) =
        register("POST", "/viewer/$name", true) { handle(it.body()) }

    fun enqueue(name: String, send: (Body) -> Unit) = intent(name) { send(it); accepted }

    fun post(path: String, handle: suspend (Body) -> HttpReply) = register("POST", path, true) { handle(it.body()) }

    fun readOnly(path: String, handle: Handler) {
        register("GET", path, true, handle)
        register(OTHER, path, true, handle)
    }

    fun build(): HttpEndpoint {
        val declared = COMMANDS.filter { it.runs is Runs.Route }.toSet()
        check(commands == declared) {
            "선언과 처리 코드의 짝이 다르다: ${((declared - commands) + (commands - declared)).map { it.name }}"
        }
        val table = routes.toMap()
        return HttpEndpoint { request ->
            val method = request.method.takeIf { it == "GET" || it == "POST" } ?: OTHER
            val path = request.path
            val route = table[key(method, path)]
            when {
                route != null -> if (!request.viewer || route.viewer) route.handle(request) else null
                method == "POST" && path.startsWith("/viewer/") -> {
                    request.body()
                    HttpReply.Json(404, mapOf("ok" to false, "error" to "no intent ${path.removePrefix("/viewer/")}"))
                }
                else -> null
            }
        }
    }

    companion object {
        private fun key(method: String, path: String): Key =
            if (method == "GET" && path.startsWith(SHOT) && path.endsWith(".png")) Key(method, SHOT_PATTERN)
            else Key(method, path)

        const val SHOT = "/gallery/shot/"
        const val SHOT_PATTERN = "${SHOT}*.png"
        private const val OTHER = "OTHER"
    }
}
