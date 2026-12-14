package prevue.infrastructure.compile

import java.io.File
import org.objectweb.asm.AnnotationVisitor
import org.objectweb.asm.ClassReader
import org.objectweb.asm.ClassVisitor
import org.objectweb.asm.MethodVisitor
import org.objectweb.asm.Opcodes
import prevue.application.lang.runCatchingCancellable
import prevue.application.domain.model.LiteralSite
import prevue.application.domain.model.LiteralTable

internal object LiveLiteralTables {
    fun read(dir: File, sources: List<File>, since: Long): List<LiteralTable> {
        val wanted = sources.map { it.absolutePath }.toSet()
        val classes = dir.walkTopDown().filter { it.isFile && it.name.endsWith(".class") && it.lastModified() >= since }
            .mapNotNull { f -> runCatchingCancellable { Scan().also { ClassReader(f.readBytes()).accept(it, ClassReader.SKIP_FRAMES) } }.getOrNull() }
            .toList()
        return classes.filter { it.literalFile in wanted }.map { ll ->
            val pkg = ll.name.substringBeforeLast('/', "")
            val fileName = File(ll.literalFile!!).name
            val methods = classes.filter { it.name.substringBeforeLast('/', "") == pkg && it.source == fileName }.flatMap { it.methods }
            val composable = methods.groupBy({ it.first }, { it.second }).mapValues { (_, ds) -> ds.all { COMPOSER in it } }
            LiteralTable(ll.literalFile!!, ll.name.replace('/', '.'), ll.infos.map { (key, offset) ->
                val type = key.substringBefore('$')
                LiteralSite(key, offset, type, outermost(key)?.let { composable[it] } == true, convert(type, ll.defaults[key]))
            })
        }
    }

    fun outermost(key: String): String? {
        val m = FUN.findAll(key).lastOrNull() ?: return null
        return m.groupValues[1].replace(OVERLOAD, "").takeIf { CLASSES.matches(key.substring(m.range.last + 1)) }
    }

    private fun convert(type: String, v: Any?): Any? = when (type) {
        "Int" -> v as? Int
        "Long" -> v as? Long
        "Float" -> v as? Float
        "Double" -> v as? Double
        "String" -> v as? String
        "Boolean" -> (v as? Int)?.let { it != 0 }
        "Char" -> (v as? Int)?.toChar()
        "Short" -> (v as? Int)?.toShort()
        "Byte" -> (v as? Int)?.toByte()
        else -> null
    }

    private val FUN = Regex("\\\$fun-([^\$]+)")
    private val CLASSES = Regex("(\\\$class-[^\$]+)*")
    private val OVERLOAD = Regex("-[0-9]+$")
    private const val COMPOSER = "Landroidx/compose/runtime/Composer;"
    private const val INFO = "Landroidx/compose/runtime/internal/LiveLiteralInfo;"
    private const val FILE_INFO = "Landroidx/compose/runtime/internal/LiveLiteralFileInfo;"

    private class Scan : ClassVisitor(Opcodes.ASM9) {
        lateinit var name: String
        var source: String? = null
        val methods = ArrayList<Pair<String, String>>()
        var literalFile: String? = null
        val infos = ArrayList<Pair<String, Int>>()
        val defaults = HashMap<String, Any?>()

        override fun visit(version: Int, access: Int, name: String, signature: String?, superName: String?, interfaces: Array<out String>?) { this.name = name }
        override fun visitSource(source: String?, debug: String?) { this.source = source }

        override fun visitAnnotation(descriptor: String, visible: Boolean): AnnotationVisitor? =
            if (descriptor != FILE_INFO) null else object : AnnotationVisitor(Opcodes.ASM9) {
                override fun visit(n: String?, value: Any?) { if (n == "file") literalFile = value as? String }
            }

        override fun visitMethod(access: Int, name: String, descriptor: String, signature: String?, exceptions: Array<out String>?): MethodVisitor {
            methods += name to descriptor
            val self = this.name
            return object : MethodVisitor(Opcodes.ASM9) {
                var last: Any? = null
                override fun visitAnnotation(d: String, visible: Boolean): AnnotationVisitor? =
                    if (d != INFO) null else object : AnnotationVisitor(Opcodes.ASM9) {
                        var key: String? = null; var offset: Int? = null
                        override fun visit(n: String?, value: Any?) { if (n == "key") key = value as? String; if (n == "offset") offset = value as? Int }
                        override fun visitEnd() { val k = key; val o = offset; if (k != null && o != null) infos += k to o }
                    }
                override fun visitInsn(op: Int) {
                    last = when (op) {
                        in Opcodes.ICONST_M1..Opcodes.ICONST_5 -> op - Opcodes.ICONST_0
                        Opcodes.LCONST_0, Opcodes.LCONST_1 -> (op - Opcodes.LCONST_0).toLong()
                        in Opcodes.FCONST_0..Opcodes.FCONST_2 -> (op - Opcodes.FCONST_0).toFloat()
                        Opcodes.DCONST_0, Opcodes.DCONST_1 -> (op - Opcodes.DCONST_0).toDouble()
                        else -> null
                    }
                }
                override fun visitIntInsn(op: Int, operand: Int) { last = if (op == Opcodes.BIPUSH || op == Opcodes.SIPUSH) operand else null }
                override fun visitLdcInsn(value: Any?) { last = value }
                override fun visitFieldInsn(op: Int, owner: String, n: String, d: String) {
                    if (name == "<clinit>" && op == Opcodes.PUTSTATIC && owner == self && last != null) defaults[n] = last
                    last = null
                }
                override fun visitVarInsn(op: Int, v: Int) { last = null }
                override fun visitTypeInsn(op: Int, t: String) { last = null }
                override fun visitMethodInsn(op: Int, o: String, n: String, d: String, i: Boolean) { last = null }
            }
        }
    }
}
