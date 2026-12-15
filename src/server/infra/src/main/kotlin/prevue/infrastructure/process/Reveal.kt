package prevue.infrastructure.process

import java.io.File

internal object Reveal {
    fun open(dir: File) {
        val mac = System.getProperty("os.name").orEmpty().startsWith("Mac")
        val cmd = if (mac) listOf("open", "-R", dir.absolutePath) else listOf("xdg-open", dir.absolutePath)
        ProcessBuilder(cmd).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start()
    }
}
