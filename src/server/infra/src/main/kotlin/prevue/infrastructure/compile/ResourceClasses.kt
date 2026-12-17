package prevue.infrastructure.compile

import java.io.File
import java.util.zip.ZipFile
import org.objectweb.asm.ClassReader
import org.objectweb.asm.ClassVisitor
import org.objectweb.asm.ClassWriter
import org.objectweb.asm.FieldVisitor
import org.objectweb.asm.Opcodes
import prevue.application.domain.model.ResourceKey

internal class ResourceClasses(val compileDir: File, private val renderDir: File) {
    private val owners = HashMap<String, List<String>>()
    private val jars = HashMap<String, File>()

    fun add(rJars: List<File>, file: String, siblings: Collection<ResourceKey>, ids: Map<ResourceKey, Int>): Boolean {
        if (siblings.isEmpty() || ids.keys.any { !PLAIN.matches(it.name) }) return false
        val packages = owners.getOrPut(file) { packagesWith(rJars, siblings.groupBy({ it.type }, { fieldOf(it.name) }).mapValues { it.value.toSet() }) }
        val changes = ids.entries.groupBy({ it.key.type }, { it.key.name to it.value }).map { (type, fields) ->
            val entries = packages.map { "$it/R$$type.class" }
            if (entries.isEmpty() || entries.any { bytesOf(it) == null }) return false
            entries to fields.toMap()
        }
        for ((entries, fields) in changes) entries.forEach { write(it, withFields(bytesOf(it)!!, fields)) }
        return true
    }

    private fun packagesWith(rJars: List<File>, names: Map<String, Set<String>>): List<String> {
        val first = names.keys.first()
        return rJars.filter { it.isFile }.flatMap { jar ->
            ZipFile(jar).use { zip ->
                val packages = zip.entries().asSequence().map { it.name }.filter { it.endsWith("/R$$first.class") }.map { it.substringBeforeLast('/') }
                packages.filter { pkg ->
                    names.all { (type, wanted) -> zip.bytes("$pkg/R$$type.class")?.let { fieldsOf(it).containsAll(wanted) } == true }
                }.toList()
            }.onEach { jars.putIfAbsent(it, jar) }
        }.distinct()
    }

    private fun bytesOf(entry: String): ByteArray? = File(compileDir, entry).takeIf { it.isFile }?.readBytes() ?: inJar(entry)

    private fun inJar(entry: String): ByteArray? = jars[entry.substringBeforeLast('/')]?.let { jar -> ZipFile(jar).use { it.bytes(entry) } }

    private fun ZipFile.bytes(entry: String): ByteArray? = getEntry(entry)?.let { getInputStream(it).readBytes() }

    private fun write(entry: String, bytes: ByteArray) {
        val outer = entry.substringBeforeLast('/') + "/R.class"
        val files = mapOf(entry to bytes) + listOfNotNull(inJar(outer)?.let { outer to it })
        for (dir in listOf(compileDir, renderDir)) for ((name, content) in files) File(dir, name).apply { parentFile.mkdirs() }.writeBytes(content)
    }

    private fun fieldsOf(bytes: ByteArray): Set<String> = buildSet {
        ClassReader(bytes).accept(object : ClassVisitor(Opcodes.ASM9) {
            override fun visitField(access: Int, name: String, descriptor: String, signature: String?, value: Any?): FieldVisitor? {
                add(name)
                return null
            }
        }, ClassReader.SKIP_CODE or ClassReader.SKIP_DEBUG or ClassReader.SKIP_FRAMES)
    }

    internal companion object {
        private val PLAIN = Regex("\\w+")

        private fun fieldOf(name: String) = name.replace('.', '_').replace('-', '_')

        fun withFields(bytes: ByteArray, ids: Map<String, Int>): ByteArray {
            val writer = ClassWriter(0)
            ClassReader(bytes).accept(object : ClassVisitor(Opcodes.ASM9, writer) {
                private var modifiers = Opcodes.ACC_PUBLIC or Opcodes.ACC_STATIC
                private val present = HashSet<String>()

                override fun visitField(access: Int, name: String, descriptor: String, signature: String?, value: Any?): FieldVisitor? {
                    present += name
                    if (descriptor == "I") modifiers = access
                    return super.visitField(access, name, descriptor, signature, value)
                }

                override fun visitEnd() {
                    for ((name, id) in ids) if (name !in present) super.visitField(modifiers, name, "I", null, id)?.visitEnd()
                    super.visitEnd()
                }
            }, 0)
            return writer.toByteArray()
        }
    }
}
