package prevue.infrastructure.render

import java.io.File
import java.net.URLClassLoader
import java.nio.file.Path
import javax.tools.ToolProvider
import org.junit.jupiter.api.Assertions.assertEquals

internal object JavaFakes {
    fun compiled(dir: Path, sources: Map<String, String>): ClassLoader {
        val files = sources.map { (fqn, body) ->
            val home = fqn.substringBeforeLast('.')
            File(dir.toFile(), fqn.replace('.', '/') + ".java").apply { parentFile.mkdirs(); writeText("package $home; $body") }
        }
        val stdlib = File(Unit::class.java.protectionDomain.codeSource.location.toURI())
        val arguments = listOf("-nowarn", "-cp", stdlib.path, "-d", dir.toString()) + files.map { it.path }
        assertEquals(0, ToolProvider.getSystemJavaCompiler().run(null, null, null, *arguments.toTypedArray()))
        return URLClassLoader(arrayOf(dir.toUri().toURL(), stdlib.toURI().toURL()), null)
    }
}
