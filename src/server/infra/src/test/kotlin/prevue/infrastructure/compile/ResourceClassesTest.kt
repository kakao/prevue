package prevue.infrastructure.compile

import java.io.File
import java.net.URLClassLoader
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.objectweb.asm.ClassWriter
import org.objectweb.asm.Opcodes
import prevue.application.domain.model.ResourceKey

class ResourceClassesTest {
    @TempDir lateinit var dir: File
    private val compiled by lazy { File(dir, "compile") }
    private val rendered by lazy { File(dir, "render") }
    private val classes by lazy { ResourceClasses(compiled, rendered) }

    private fun key(name: String, type: String = "string") = ResourceKey(type, name, "")

    private fun rClass(name: String, vararg fields: Pair<String, Int>): ByteArray = ClassWriter(0).apply {
        visit(Opcodes.V1_8, Opcodes.ACC_PUBLIC or Opcodes.ACC_FINAL, name, null, "java/lang/Object", null)
        fields.forEach { (field, id) -> visitField(Opcodes.ACC_PUBLIC or Opcodes.ACC_STATIC, field, "I", null, id).visitEnd() }
        visitEnd()
    }.toByteArray()

    private fun jar(vararg entries: Pair<String, ByteArray>): List<File> = listOf(File(dir, "R.jar").also { jar ->
        ZipOutputStream(jar.outputStream()).use { zip -> entries.forEach { (name, bytes) -> zip.putNextEntry(ZipEntry("$name.class")); zip.write(bytes); zip.closeEntry() } }
    })

    private fun lib(pkg: String, vararg strings: Pair<String, Int>) =
        arrayOf("$pkg/R" to rClass("$pkg/R"), "$pkg/R\$string" to rClass("$pkg/R\$string", *strings))

    private fun idsIn(root: File, name: String): Map<String, Int> =
        URLClassLoader(arrayOf(root.toURI().toURL()), null).use { loader -> loader.loadClass(name).fields.associate { it.name to it.getInt(null) } }

    @Test fun `그 파일의 항목을 가진 R에만 새 번호를 더하고 컴파일과 렌더가 같은 클래스를 본다`() {
        val jars = jar(*lib("a", "title" to 1, "done" to 2), *lib("b", "title" to 1))
        assertTrue(classes.add(jars, "strings.xml", listOf(key("title"), key("done")), mapOf(key("fresh") to 77)))
        for (root in listOf(compiled, rendered)) {
            assertEquals(mapOf("title" to 1, "done" to 2, "fresh" to 77), idsIn(root, "a.R\$string"))
            assertTrue(File(root, "a/R.class").isFile)
            assertFalse(File(root, "b").exists())
        }
    }

    @Test fun `거듭 더하면 앞서 더한 번호가 남고 같은 이름은 두 번 더하지 않는다`() {
        val jars = jar(*lib("a", "title" to 1))
        classes.add(jars, "strings.xml", listOf(key("title")), mapOf(key("one") to 10))
        classes.add(jars, "strings.xml", listOf(key("title"), key("one")), mapOf(key("one") to 10, key("two") to 11))
        assertEquals(mapOf("title" to 1, "one" to 10, "two" to 11), idsIn(compiled, "a.R\$string"))
    }

    @Test fun `같은 항목을 가진 모듈 하나라도 그 종류의 R이 없으면 다른 모듈에만 더하지 않는다`() {
        val gap = "b/R\$dimen" to rClass("b/R\$dimen", "pad" to 5)
        val jars = jar(*lib("a", "title" to 1), *lib("b", "title" to 1), gap)
        assertFalse(classes.add(jars, "strings.xml", listOf(key("title")), mapOf(key("gap", "dimen") to 8)))
        assertFalse(compiled.exists())
    }

    @Test fun `모듈을 모르거나 그 종류의 R이 없거나 이름에 점이 있으면 아무것도 쓰지 않는다`() {
        val jars = jar(*lib("a", "title" to 1))
        assertFalse(classes.add(jars, "strings.xml", emptyList(), mapOf(key("fresh") to 7)))
        assertFalse(classes.add(jars, "strings.xml", listOf(key("elsewhere")), mapOf(key("fresh") to 7)))
        assertFalse(classes.add(jars, "other.xml", listOf(key("title")), mapOf(key("fresh") to 7, key("gap", "dimen") to 8)))
        assertFalse(classes.add(jars, "other.xml", listOf(key("title")), mapOf(key("fresh.dot") to 7)))
        assertFalse(compiled.exists() || rendered.exists())
    }
}
