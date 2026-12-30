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

    private class FilePattern(val prefix: String, val suffix: String, val route: Route) {
        fun matches(path: String) = path.startsWith(prefix) && path.endsWith(suffix)
        fun overlaps(other: FilePattern) =
            (prefix.startsWith(other.prefix) || other.prefix.startsWith(prefix)) &&
                (suffix.endsWith(other.suffix) || other.suffix.endsWith(suffix))
    }

    private val files = mutableListOf<FilePattern>()
    private val routes = mutableMapOf<Key, Route>()
    private val viewerRoutes = mutableSetOf<ViewerRoute>()
    private val commands = mutableSetOf<Command>()

    private fun register(method: String, path: String, viewer: Boolean, handle: Handler) {
        val key = Key(method, path)
        check(key !in routes && (method != "GET" || files.none { it.matches(path) })) { "중복 경로: $method $path" }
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
                if (post == null) anyMethod(route.path, viewer = false, handler)
                else {
                    exceptPost(route.path, viewer = false, handler)
                    register("POST", route.path, false) { post(it.body()) }
                }
            }
            "POST" -> {
                check(post == null)
                register("POST", route.path, false, handler)
            }
            else -> error("지원하지 않는 메서드: ${route.method}")
        }
    }

    fun anyMethod(path: String, viewer: Boolean, handle: Handler) {
        exceptPost(path, viewer, handle)
        register("POST", path, viewer, handle)
    }

    fun get(path: String, handle: Handler) = register("GET", path, true, handle)

    fun getFiles(prefix: String, suffix: String, handle: suspend (String) -> HttpReply) {
        val pattern = FilePattern(prefix, suffix, Route(true) { handle(it.path.removePrefix(prefix).removeSuffix(suffix)) })
        check(files.none { it.overlaps(pattern) } && routes.keys.none { it.method == "GET" && pattern.matches(it.path) }) {
            "중복 경로: GET $prefix*$suffix"
        }
        files.add(pattern)
    }

    fun read(route: ViewerRoute, handle: Handler) {
        when (route.verb) {
            ViewerMethod.GET -> get(route.path, handle)
            ViewerMethod.ANY -> anyMethod(route.path, viewer = true, handle)
            ViewerMethod.EXCEPT_POST -> exceptPost(route.path, viewer = true, handle)
            else -> error("조회 경로가 아니다: $route")
        }
        viewerRoutes.add(route)
    }

    fun images(route: ViewerRoute, handle: suspend (String) -> HttpReply) {
        check(route.verb == ViewerMethod.FILE)
        getFiles(route.path.substringBefore("{id}"), route.path.substringAfter("{id}"), handle)
        viewerRoutes.add(route)
    }

    fun intent(route: ViewerRoute, handle: suspend (Body) -> HttpReply) {
        check(route.reply != ViewerReply.ACCEPTED)
        bind(route, handle)
    }

    private fun bind(route: ViewerRoute, handle: suspend (Body) -> HttpReply) {
        check(route.verb == ViewerMethod.POST)
        post(route.path, handle)
        viewerRoutes.add(route)
    }

    fun enqueue(route: ViewerRoute, send: (Body) -> Unit) {
        check(route.reply == ViewerReply.ACCEPTED)
        bind(route) { send(it); accepted }
    }

    fun post(path: String, handle: suspend (Body) -> HttpReply) = register("POST", path, true) { handle(it.body()) }

    fun exceptPost(path: String, viewer: Boolean, handle: Handler) {
        register("GET", path, viewer, handle)
        register(OTHER, path, viewer, handle)
    }

    fun build(): HttpEndpoint {
        val declared = COMMANDS.filter { it.runs is Runs.Route }.toSet()
        check(commands == declared) {
            "선언과 처리 코드의 짝이 다르다: ${((declared - commands) + (commands - declared)).map { it.name }}"
        }
        check(viewerRoutes.size == ViewerRoute.entries.size) { "빠진 뷰어 경로: ${ViewerRoute.entries - viewerRoutes}" }
        val table = routes.toMap()
        val patterns = files.toList()
        return HttpEndpoint { request ->
            val method = request.method.takeIf { it == "GET" || it == "POST" } ?: OTHER
            val path = request.path
            val route = table[Key(method, path)] ?: if (method == "GET") patterns.firstOrNull { it.matches(path) }?.route else null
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

    private companion object {
        const val OTHER = "OTHER"
    }
}
