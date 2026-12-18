package prevue.infrastructure.dump

import java.io.File
import java.util.zip.ZipFile
import prevue.infrastructure.source.isUnder
import prevue.application.lang.runCatchingCancellable

internal class GradleOriginals(private val files2: File, private val outDir: File) {

    private val groupsOf: Map<String, List<File>> by lazy {
        files2.listFiles().orEmpty().filter { it.isDirectory }
            .flatMap { g -> g.listFiles().orEmpty().filter { it.isDirectory }.map { it.name to g } }
            .groupBy({ it.first }, { it.second })
    }

    fun forRuntimeOnly(classPath: List<String>, compileClassPath: List<String>, repoRoot: File): List<String> {
        val compiled = compileClassPath.mapNotNull(::coordinate).toSet()
        return classPath.asSequence()
            .filterNot { File(it).isUnder(repoRoot) }
            .mapNotNull(::coordinate).distinct()
            .filter { it !in compiled }
            .mapNotNull { (artifact, version) -> original(artifact, version) }
            .map { it.path }.toList()
    }

    private fun original(artifact: String, version: String): File? {
        val hits = groupsOf[artifact].orEmpty().mapNotNull { g ->
            File(g, "$artifact/$version").listFiles().orEmpty().flatMap { h -> h.listFiles().orEmpty().toList() }
                .firstOrNull { it.name == "$artifact-$version.aar" || it.name == "$artifact-$version.jar" }
                ?.let { g.name to it }
        }
        val (group, file) = hits.singleOrNull() ?: return null
        if (file.name.endsWith(".jar")) return file
        val out = File(outDir, "$group-$artifact-$version.jar")
        if (!out.isFile) runCatchingCancellable {
            ZipFile(file).use { z ->
                val e = z.getEntry("classes.jar") ?: return null
                out.parentFile.mkdirs()
                val tmp = File(outDir, ".${out.name}.tmp")
                z.getInputStream(e).use { i -> tmp.outputStream().use { i.copyTo(it) } }
                if (!tmp.renameTo(out)) tmp.delete()
            }
        }.onFailure { System.err.println("[prevue] $group:$artifact:$version 의 classes.jar를 꺼내지 못했다 — 이 라이브러리는 메우지 않는다: $it") }
        return out.takeIf { it.isFile }
    }

    companion object {
        fun coordinate(path: String): Pair<String, String>? {
            val name = if (path.endsWith("/jars/classes.jar")) path.substringBefore("/jars/classes.jar").substringAfterLast('/')
            else path.substringAfterLast('/').removeSuffix(".jar").removeSuffix("-runtime").removeSuffix("-api")
            val m = Regex("^(.+?)-(\\d[^/]*)$").find(name) ?: return null
            return m.groupValues[1] to m.groupValues[2]
        }

        val default: GradleOriginals by lazy {
            val gradleHome = System.getenv("GRADLE_USER_HOME")?.let(::File) ?: File(System.getProperty("user.home"), ".gradle")
            GradleOriginals(File(gradleHome, "caches/modules-2/files-2.1"), File(System.getProperty("user.home"), ".prevue/originals"))
        }
    }
}
