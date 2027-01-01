package prevue.server

import java.io.File
import java.time.LocalTime
import java.time.ZoneId
import java.lang.management.ManagementFactory
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import dev.zacsweers.metro.createGraphFactory
import prevue.common.runCatchingCancellable
import prevue.common.Clock
import prevue.common.MonotonicClock
import prevue.outbound.bindings.SystemClocks
import prevue.inbound.http.bindings.EntryPoints
import prevue.inbound.http.bindings.SessionFiles
import prevue.inbound.http.bindings.PrevueCheckout
import prevue.outbound.bindings.InfraConfig
import prevue.outbound.bindings.RendererLoss

private fun usage(): Nothing {
    System.err.println(
        """
        prevue.server.MainKt --classpath <module-classpath.json> --layoutlib <layoutlib-data dir> --compiler <compiler jars dir>
                          --bridge <bridge classes dir> --viewer <viewer dir> [--out <dir>] [--overlay <dir>] [--port ${ServerArgs.DEFAULT_PORT}]
                          [--android-jar <path>] [--show <file|FQN>[#index]] [--no-watch] [--watch <extra dir>]... [--no-preload]
                          [--idle <분>[m]]   쓰지 않은 지 그만큼 지나면 내린다(기본 ${PrevueServer.DEFAULT_IDLE_MIN}, 0 은 끄기)
                          [--resources-from <app-classpath.json>]   라이브러리 모듈용: 앱 모듈의 리소스 APK와 R.jar를 빌려 쓴다
                          [--root <prevue 체크아웃>]   status 에 싣는다 — 실행기는 자기 체크아웃이 띄운 서버만 쓴다
        """.trimIndent(),
    )
    System.exit(2); throw IllegalStateException()
}

private class Boot(val argv: List<String>, val args: ServerArgs, val clock: Clock, val monotonic: MonotonicClock) {
    val session = SessionFiles(File(requireNotNull(System.getenv("PREVUE_SESSION"))), args.port, monotonic)
    val startedNs = monotonic.nowNs()
    val infra = InfraConfig(args.classpath, args.layoutlib, args.compiler, args.bridge, args.port,
        resourcesFrom = args.resourcesFrom, out = args.out, overlay = args.overlay, androidJar = args.androidJar,
        watching = args.watching, extraWatch = args.extraWatch, preload = args.preload)

    fun log(message: String) {
        val time = LocalTime.ofInstant(clock.nowInstant(), ZoneId.systemDefault()).withNano(0)
        println("[prevue $time] $message")
    }
}

fun main(argv: Array<String>) {
    val args = try { ServerArgs.parse(argv) } catch (e: UsageException) { usage() }
    Respawn.writePid()
    val boot = Boot(argv.toList(), args, SystemClocks.wall, SystemClocks.monotonic)
    val server = PrevueServer(idleTimeoutMs = args.idleMinutes * 60_000, log = boot::log, monotonic = boot.monotonic, finishSession = boot.session::finish)
    runServer(server, boot)?.let { boot.respawn(it) }
    kotlin.system.exitProcess(0)
}

private fun runServer(server: PrevueServer, boot: Boot): List<String>? {
    try {
        return server.run { assemble(boot) }
    } catch (e: java.net.BindException) {
        boot.log("포트를 열지 못했다 — 이미 서버가 있거나 자리가 물려 있다: $e")
        kotlin.system.exitProcess(3)
    } catch (e: java.io.IOException) {
        boot.log("서버 시작·실행 실패 — 경로·포트·입출력을 확인한다: $e")
        kotlin.system.exitProcess(3)
    } catch (e: Throwable) {
        boot.log("서버 실패: $e"); e.printStackTrace()
        kotlin.system.exitProcess(1)
    }
}

private fun Boot.respawn(args: List<String>) {
    log("같은 자리에 다시 띄운다: ${args.windowed(2).firstOrNull { it[0] == "--show" }?.get(1) ?: "보드 없이"}")
    runCatchingCancellable { Respawn.start("prevue.server.MainKt", args, clock) }.onFailure { session.finish(false, false); log("다시 띄우지 못했다: $it") }
}

private fun PrevueServer.assemble(boot: Boot) {
    val hooks = boot.session.hooks(boot::log) { requestStop("HTTP /shutdown", it) }
    val graph = createGraphFactory<PrevueGraph.Factory>()
        .create(boot.infra, scope, PrevueCheckout(boot.args.viewer, root = boot.args.root), hooks, closer, dispatchers)
    val renderer = graph.rendererLoss
    graph.startServer()
    boot.log("values XML ${graph.resourcePatches.rememberValues()}개")
    graph.hotReload.catchUpValuesIn(scope)
    indexPreviewFiles(boot, graph)
    val ui = graph.entryPoints
    watchRenderer(renderer, boot, graph, ui)
    val status = graph.status
    val first = boot.args.show
    first?.let { ui.expectFirstShow(it.substringBefore('#'), it.substringAfter('#', "").toIntOrNull()) }
    serve(ui) { status.lastRenderNs() }
    boot.session.publish()
    boot.log("http://127.0.0.1:${boot.args.port}/  (${boot.monotonic.elapsedMs(boot.startedNs)}ms)")
    val initial = first?.let { drawFirst(graph, boot::log) }
    graph.compilerWarmUp.start(first, after = initial)
}

private fun PrevueServer.watchRenderer(loss: RendererLoss, boot: Boot, graph: PrevueGraph, ui: EntryPoints) {
    scope.launch(CoroutineName("prevue-lost")) {
        val lost = try { loss.await() }
            catch (e: CancellationException) { throw e }
            catch (e: Throwable) { requestFailure("렌더러를 띄우지 못했다", e); return@launch }
        respawnLater(boot, graph, ui, lost.first, lost.second)
    }
}

private fun PrevueServer.indexPreviewFiles(boot: Boot, graph: PrevueGraph) {
    scope.launch(dispatchers.io + CoroutineName("prevue-preview-files")) {
        val startedNs = boot.monotonic.nowNs()
        runCatchingCancellable { graph.watchers.indexPreviewFiles() }.onSuccess {
            boot.log("프리뷰 파일 ${graph.catalog.list()?.size ?: 0}개 (${boot.monotonic.elapsedMs(startedNs)}ms)")
        }.onFailure { boot.log("프리뷰 파일 색인 실패: $it") }
    }
}

private fun PrevueServer.respawnLater(
    boot: Boot,
    graph: PrevueGraph,
    ui: EntryPoints,
    reason: String,
    hung: File?,
) {
    boot.log(reason)
    scope.launch(CoroutineName("prevue-respawn")) {
        kotlinx.coroutines.delay(500)
        val board = runCatchingCancellable { graph.status.board()?.file?.id?.location?.let(::File) }.getOrNull()
        val respawn = if (Respawn.allowed(now = boot.clock.nowMs())) Respawn.args(boot.argv, board, hung) else null
        if (respawn != null) { ui.announceRestart(); requestRestart(reason, respawn) }
        else requestStop("1분 안에 또 렌더 스레드를 잃었다 — 다시 띄우지 않는다. 루프를 고친 뒤 show 도구로 프리뷰를 다시 연다")
    }
}

private fun PrevueServer.drawFirst(graph: PrevueGraph, log: (String) -> Unit): Job =
    scope.launch(CoroutineName("prevue-initial-preview")) {
        try {
            val first = graph.entryPoints.drawFirstShow(ManagementFactory.getRuntimeMXBean().startTime)
            if (first !is prevue.domain.model.ShowResult) return@launch
            val output = first.shot.out
            val cardCount = graph.status.board()?.cards?.size
            log("show ${output.preview.previewId}: ok=${output.ok} task=${output.taskMs}ms render=${output.renderMs}ms" +
                (cardCount?.let { " board=${it}장" } ?: "") + " ${output.failure ?: ""} ${output.image ?: output.message?.text}")
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { log("show 실패: $e"); e.printStackTrace() }
    }
