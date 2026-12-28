package prevue.infrastructure.process

import java.io.File

internal object Reveal {
    fun open(dir: File) {
        val os = System.getProperty("os.name").orEmpty()
        val cmd = when {
            os.startsWith("Mac") -> listOf("open", "-R", dir.absolutePath)
            os.startsWith("Windows") -> listOf("explorer.exe", dir.absolutePath)
            else -> listOf("xdg-open", dir.absolutePath)
        }
        ProcessBuilder(cmd).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start()
    }
}
