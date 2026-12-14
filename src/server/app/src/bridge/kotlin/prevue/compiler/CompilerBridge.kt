package prevue.compiler

import org.jetbrains.kotlin.cli.common.CompilerSystemProperties
import org.jetbrains.kotlin.cli.jvm.K2JVMCompiler
import java.io.ByteArrayOutputStream
import java.io.PrintStream

object CompilerBridge {
    init { CompilerSystemProperties.KOTLIN_COMPILER_ENVIRONMENT_KEEPALIVE_PROPERTY.value = "true" }

    private val compiler = K2JVMCompiler()

    @JvmStatic
    fun compile(args: Array<String>): String {
        val buf = ByteArrayOutputStream()
        val exit = PrintStream(buf, true, "UTF-8").use { out -> compiler.exec(out, *args) }
        return exit.name + "\n" + buf.toString("UTF-8")
    }
}
