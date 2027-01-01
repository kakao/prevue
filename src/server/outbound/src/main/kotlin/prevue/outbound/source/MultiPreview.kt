package prevue.outbound.source

import java.io.File
import java.util.zip.ZipFile
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import prevue.common.runCatchingCancellable

internal class MultiPreview(classPath: List<String>, private val fingerprints: SourceFingerprints? = null) {
    private val dirs = classPath.map(::File).filter { it.isDirectory }
    private val jars = classPath.map(::File).filter { it.isFile && (it.name.endsWith(".jar") || it.name.endsWith(".zip")) }

    private class Parsed(val stamp: String, val file: File?, val classAnns: List<ClassAnnotation>, val methodAnns: Map<String, List<ClassAnnotation>>)

    private val cache = MutableStateFlow<Map<String, Parsed>>(emptyMap())

    fun expand(fqn: String, depth: Int = 0): List<Map<String, String>> {
        if (depth > 3) return emptyList()
        val out = ArrayList<Map<String, String>>()
        for (a in parsed(fqn).classAnns) {
            val own = previews(a)
            out += own ?: expand(a.type.removePrefix("L").removeSuffix(";").replace('/', '.'), depth + 1)
        }
        return out
    }

    fun direct(classFqn: String, method: String, source: File, hash: () -> String): List<Map<String, String>>? {
        val c = parsed(classFqn)
        val f = c.file ?: return null
        val current = fingerprints?.matches(source.canonicalPath, f, hash) ?: (f.lastModified() >= source.lastModified())
        if (!current) return null
        return c.methodAnns[method].orEmpty().flatMap { previews(it).orEmpty() }
    }

    private fun previews(a: ClassAnnotation): List<Map<String, String>>? = when (a.type) {
        in PREVIEWS -> listOf(a.values)
        in PREVIEW_CONTAINERS -> a.nestedArray("value").map { it.values }
        else -> null
    }

    private fun parsed(fqn: String): Parsed {
        val path = fqn.replace('.', '/') + ".class"
        val old = cache.value[fqn]
        val inDir = dirs.firstNotNullOfOrNull { d -> File(d, path).takeIf { it.isFile } }
        if (inDir != null) {
            val stamp = "dir:${inDir.path}:${inDir.lastModified()}"
            if (old?.stamp == stamp) return old
            return read(fqn, stamp, inDir) { inDir.readBytes() }
        }
        if (old != null && !old.stamp.startsWith("dir:")) {
            val jar = old.file ?: return old
            if (old.stamp == "jar:${jar.path}:${jar.lastModified()}") return old
        }
        for (jar in jars) {
            val bytes = runCatchingCancellable { ZipFile(jar).use { z -> z.getEntry(path)?.let { z.getInputStream(it).readBytes() } } }.getOrNull()
            if (bytes != null) return read(fqn, "jar:${jar.path}:${jar.lastModified()}", jar) { bytes }
        }
        return remember(fqn, Parsed("absent", null, emptyList(), emptyMap()))
    }

    private fun read(fqn: String, stamp: String, file: File, bytes: () -> ByteArray): Parsed {
        val r = ClassAnnotations.readAll(bytes())
        return remember(fqn, Parsed(stamp, file, r.first, r.second))
    }

    private fun remember(fqn: String, p: Parsed): Parsed = p.also { cache.update { m -> m + (fqn to p) } }

    private companion object {
        val PREVIEWS = PreviewLocator.PREVIEW_FQNS.map { "L${it.replace('.', '/')};" }.toSet()
        val PREVIEW_CONTAINERS = PREVIEWS.map { it.removeSuffix(";") + "\$Container;" }.toSet()
    }
}

internal class ClassAnnotation(val type: String, val values: Map<String, String>, private val nested: Map<String, List<ClassAnnotation>>) {
    fun nestedArray(key: String): List<ClassAnnotation> = nested[key].orEmpty()
}

internal object ClassAnnotations {
    fun readAll(b: ByteArray): Pair<List<ClassAnnotation>, Map<String, List<ClassAnnotation>>> =
        runCatchingCancellable { Reader(b).all() }
            .onFailure { System.err.println("prevue: 클래스 애노테이션을 읽지 못했다 — $it") }
            .getOrDefault(emptyList<ClassAnnotation>() to emptyMap())

    private class Reader(val b: ByteArray) {
        var p = 0
        lateinit var pool: Array<Any?>

        fun u1() = b[p++].toInt() and 0xff
        fun u2() = (u1() shl 8) or u1()
        fun u4() = (u2().toLong() shl 16) or u2().toLong()

        fun all(): Pair<List<ClassAnnotation>, Map<String, List<ClassAnnotation>>> {
            p = 8
            readPool()
            p += 6
            skip(u2() * 2)
            skipMembers()
            val methods = LinkedHashMap<String, List<ClassAnnotation>>()
            repeat(u2()) {
                p += 2
                val name = utf8(u2()); p += 2
                val anns = attributes()
                if (anns.isNotEmpty()) methods.putIfAbsent(name, anns)
            }
            return attributes() to methods
        }

        fun attributes(): List<ClassAnnotation> {
            val out = ArrayList<ClassAnnotation>()
            repeat(u2()) {
                val name = utf8(u2()); val len = u4().toInt(); val end = p + len
                if (name == "RuntimeInvisibleAnnotations" || name == "RuntimeVisibleAnnotations") {
                    repeat(u2()) { out += annotation() }
                }
                p = end
            }
            return out
        }

        fun readPool() {
            val n = u2()
            pool = arrayOfNulls(n)
            var i = 1
            while (i < n) {
                when (val tag = u1()) {
                    1 -> { val len = u2(); pool[i] = String(b, p, len, Charsets.UTF_8); p += len }
                    3 -> { pool[i] = ((u2() shl 16) or u2()) }
                    4 -> { pool[i] = Float.fromBits((u2() shl 16) or u2()) }
                    5 -> { pool[i] = (u4() shl 32) or u4(); i++ }
                    6 -> { pool[i] = Double.fromBits((u4() shl 32) or u4()); i++ }
                    7, 8, 16, 19, 20 -> p += 2
                    15 -> p += 3
                    9, 10, 11, 12, 17, 18 -> p += 4
                    else -> error("모르는 상수 풀 태그 $tag")
                }
                i++
            }
        }

        fun utf8(i: Int) = pool[i] as? String ?: ""

        fun skip(n: Int) { p += n }

        fun skipMembers() = repeat(u2()) {
            p += 6
            repeat(u2()) { p += 2; skip(u4().toInt()) }
        }

        fun annotation(): ClassAnnotation {
            val type = utf8(u2())
            val values = LinkedHashMap<String, String>()
            val nested = LinkedHashMap<String, List<ClassAnnotation>>()
            repeat(u2()) {
                val key = utf8(u2())
                when (val v = value()) {
                    is String -> values[key] = v
                    is List<*> -> {
                        @Suppress("UNCHECKED_CAST")
                        val anns = v.filterIsInstance<ClassAnnotation>()
                        if (anns.isNotEmpty()) nested[key] = anns
                    }
                }
            }
            return ClassAnnotation(type, values, nested)
        }

        fun value(): Any? = when (val tag = u1().toChar()) {
            'B', 'C', 'I', 'S' -> (pool[u2()] as? Int)?.toString()
            'J' -> (pool[u2()] as? Long)?.toString()
            'F' -> (pool[u2()] as? Float)?.toString()
            'D' -> (pool[u2()] as? Double)?.toString()
            'Z' -> ((pool[u2()] as? Int) != 0).toString()
            's' -> utf8(u2())
            'e' -> { p += 4; null }
            'c' -> { p += 2; null }
            '@' -> annotation()
            '[' -> (0 until u2()).map { value() }
            else -> error("모르는 element_value 태그 $tag")
        }
    }
}
