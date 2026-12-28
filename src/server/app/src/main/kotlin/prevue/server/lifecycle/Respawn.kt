package prevue.server

import java.io.File
import java.lang.management.ManagementFactory
import java.nio.file.Files
import prevue.application.lang.Clock
import prevue.application.lang.runCatchingCancellable
import prevue.infrastructure.bindings.replaceSessionFile

object Respawn {
    private const val ENV_AT = "PREVUE_RESPAWNED_AT"
    private const val WINDOW_MS = 60_000L

    fun allowed(env: Map<String, String> = System.getenv(), now: Long): Boolean =
        env[ENV_AT]?.toLongOrNull()?.let { now - it >= WINDOW_MS } ?: true

    fun args(argv: List<String>, board: File?, hung: File?): List<String> {
        val out = ArrayList<String>()
        var original: String? = null
        var i = 0
        while (i < argv.size) {
            if (argv[i] == "--show" && i + 1 < argv.size) { original = argv[i + 1]; i += 2; continue }
            out += argv[i]; i++
        }
        fun same(target: String?, f: File?) = target != null && f != null && File(target.substringBefore('#')).canonicalFile == f.canonicalFile
        val show = board?.path?.takeUnless { same(it, hung) } ?: original?.takeUnless { same(it, hung) }
        return if (show != null) out + listOf("--show", show) else out
    }

    fun start(mainClass: String, args: List<String>, clock: Clock) {
        val home = File(System.getProperty("java.home"))
        val java = File(home, "bin/java.exe").takeIf(File::isFile)?.path ?: File(home, "bin/java").path
        val cmd = listOf(java) + jvmArgs(ManagementFactory.getRuntimeMXBean().inputArguments) +
            listOf("-cp", System.getProperty("java.class.path"), mainClass) + args
        ProcessBuilder(cmd).inheritIO().apply { environment()[ENV_AT] = clock.nowMs().toString() }.start()
    }

    fun jvmArgs(input: List<String>): List<String> = input.filterNot { it.startsWith("-XX:AOTCacheOutput=") }

    fun writePid(env: Map<String, String> = System.getenv()) {
        val f = env["PREVUE_PID_FILE"]?.let(::File) ?: return
        runCatchingCancellable {
            val process = ProcessHandle.current()
            val pid = process.pid()
            if (System.getProperty("os.name").startsWith("Windows")) {
                val started = process.info().startInstant().orElse(null)?.toEpochMilli()
                val path = f.toPath()
                val temporary = Files.createTempFile(path.parent, "server-pid-", ".tmp")
                try {
                    Files.writeString(temporary, if (started == null) "$pid\n" else "$pid $started\n")
                    replaceSessionFile(temporary, path, retrySharing = true)
                } finally {
                    Files.deleteIfExists(temporary)
                }
            } else {
                f.writeText("$pid\n")
            }
        }
            .onFailure {
                if (System.getProperty("os.name").startsWith("Windows")) throw it
                System.err.println("[prevue] pid 파일을 못 고쳤다($f): $it")
            }
    }
}
