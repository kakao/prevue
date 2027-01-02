package prevue.outbound.dump

import java.io.File
import java.util.zip.ZipFile
import prevue.outbound.source.isUnder
import prevue.outbound.source.PreparedOutput
import prevue.common.runCatchingCancellable
import prevue.json.Json
import prevue.json.string
import prevue.json.strings

internal class DumpPaths(
    val classPath: List<String>,
    val projectClassPath: List<String>,
    val compileClassPath: List<String>,
    val rClassJars: List<String>,
    val resourceDirs: List<String>,
    val assetsDirs: List<String> = emptyList(),
    val layout: RepoLayout = RepoLayout.UNKNOWN,
    val kmp: KmpPaths = KmpPaths.NONE,
)

internal class KmpPaths(
    val sourceRoots: Map<String, List<String>> = emptyMap(),
    val moduleCompileClassPaths: Map<String, List<String>> = emptyMap(),
    val includedBuildFiles: List<String> = emptyList(),
) {
    operator fun plus(other: KmpPaths) =
        KmpPaths(other.sourceRoots + sourceRoots, other.moduleCompileClassPaths + moduleCompileClassPaths,
            (includedBuildFiles + other.includedBuildFiles).distinct())

    companion object {
        val NONE = KmpPaths()
    }
}

internal class RepoLayout(
    val root: String?, val moduleDirs: Map<String, String>, val moduleResourceRoots: Map<String, List<String>> = emptyMap(),
    val prepared: List<PreparedOutput> = emptyList(),
) {
    operator fun plus(other: RepoLayout) = RepoLayout(
        root ?: other.root, other.moduleDirs + moduleDirs, other.moduleResourceRoots + moduleResourceRoots, prepared + other.prepared,
    )

    companion object {
        val UNKNOWN = RepoLayout(null, emptyMap())
    }
}

internal class Derivation private constructor(
    internal val compileOwnClassPath: List<String>?,
    val borrowedFrom: String?,
    val borrowedCount: Int,
    val derivedFrom: String?,
    internal val fillFrom: ClasspathSpec?,
    internal val exactArgs: Boolean = false,
    val renderOverlay: File? = null,
) {
    companion object {
        val NONE = Derivation(null, null, 0, null, null)
        fun borrowed(ownClassPath: List<String>, from: String?, count: Int) = Derivation(ownClassPath, from, count, null, null)
        fun derived(ownClassPath: List<String>, from: ClasspathSpec) = Derivation(ownClassPath, null, 0, from.project, from)
        fun derivedExact(ownClassPath: List<String>, from: ClasspathSpec) = Derivation(ownClassPath, null, 0, from.project, null, exactArgs = true)
        fun rendered(from: String?, count: Int, overlay: File) = Derivation(null, from, count, null, null, renderOverlay = overlay)
    }
}

internal class ClasspathSpec(
    val file: File,
    val project: String,
    val variant: String,
    val namespace: String,
    val resourceApkPath: String,
    paths: DumpPaths,
    derivation: Derivation = Derivation.NONE,
    private val originals: GradleOriginals = GradleOriginals.default,
) {
    val classPath: List<String> = paths.classPath
    val projectClassPath: List<String> = paths.projectClassPath
    val compileClassPath: List<String> = paths.compileClassPath
    val rClassJars: List<String> = paths.rClassJars
    val resourceDirs: List<String> = paths.resourceDirs
    val kmp: KmpPaths = paths.kmp
    val kmpSourceRoots: Map<String, List<String>> = kmp.sourceRoots
    val assetsDirs: List<String> = paths.assetsDirs
    val layout: RepoLayout = paths.layout
    val moduleDirs: Map<String, String> = layout.moduleDirs
    private val declaredRepoRoot: String? = layout.root
    private val declaredModuleDir: String? = moduleDirs[project]
    val borrowedFrom: String? = derivation.borrowedFrom
    val borrowedCount: Int = derivation.borrowedCount
    val derivedFrom: String? = derivation.derivedFrom
    val renderOverlay: File? = derivation.renderOverlay
    private val fillFrom: ClasspathSpec? = derivation.fillFrom
    val moduleCompileClassPaths: Map<String, List<String>> = kmp.moduleCompileClassPaths
    val argsFrom: String? = derivedFrom.takeUnless { derivation.exactArgs }

    private val runtimeOnlyOriginals: List<String> by lazy { originals.forRuntimeOnly(classPath, compileClassPath, repoRoot) }

    val compileFill: List<String> get() = fillFrom?.runtimeOnlyOriginals.orEmpty()

    val modulePath: String = project.trim(':').replace(':', '/')

    val ownClassPath: List<String> = derivation.compileOwnClassPath
        ?: projectClassPath.filter { p -> declaredModuleDir?.let { p.startsWith("$it/build/") } ?: p.contains("/$modulePath/build/") }

    fun kotlinOutputs(): List<File> = ownClassPath.filterNot(rClassJars::contains).map(::File).filter { it.name != "R.jar" }

    fun kotlinBuildMarkers(): List<File> = kotlinOutputs().mapNotNull { f ->
        if (f.isDirectory) File(f, "META-INF").listFiles { x -> x.name.endsWith(".kotlin_module") }?.firstOrNull()
        else f.takeIf { it.name.endsWith(".jar") }
    }

    val moduleDir: File = ownClassPath.firstOrNull()?.let { File(declaredModuleDir ?: it.substringBefore("/build/")) }
        ?: error("$project 의 자기 산출물이 클래스패스에 없다 — 모듈이 컴파일된 적이 없거나 덤프가 낡았다")

    val repoRoot: File = File(declaredRepoRoot ?: moduleDir.absoluteFile.invariantSeparatorsPath.removeSuffix("/$modulePath"))

    val kotlinModuleName: String by lazy {
        ownClassPath.firstNotNullOfOrNull { findKotlinModuleName(File(it)) }
            ?: error("$project 산출물에서 .kotlin_module을 찾지 못했다 — 모듈명을 정할 수 없다")
    }

    val jvmTarget: String by lazy {
        val major = runCatchingCancellable { kotlinOutputs().firstNotNullOfOrNull(::firstKotlinClass)?.let(::classMajor) }.getOrNull()
        major?.takeIf { it > JAVA_8_MAJOR }
            ?.let { minOf(it - CLASS_MAJOR_OFFSET, Runtime.version().feature()).toString() } ?: DEFAULT_JVM_TARGET
    }

    private fun firstKotlinClass(root: File): ByteArray? = when {
        root.isDirectory -> root.walkTopDown().filter { it.isFile && it.name.endsWith(".class") }
            .map { it.readBytes() }.firstOrNull(::isKotlinClass)
        root.isFile && root.name.endsWith(".jar") -> ZipFile(root).use { z ->
            z.entries().asSequence().filter { it.name.endsWith(".class") && !it.name.startsWith("META-INF/") }
                .map { e -> z.getInputStream(e).use { it.readBytes() } }.firstOrNull(::isKotlinClass)
        }
        else -> null
    }

    private fun findKotlinModuleName(root: File): String? {
        if (root.isDirectory) {
            return File(root, "META-INF").listFiles().orEmpty()
                .firstOrNull { it.name.endsWith(".kotlin_module") }?.name?.removeSuffix(".kotlin_module")
        }
        if (root.isFile && root.name.endsWith(".jar")) {
            ZipFile(root).use { z ->
                return z.entries().asSequence()
                    .firstOrNull { it.name.startsWith("META-INF/") && it.name.endsWith(".kotlin_module") }
                    ?.name?.removePrefix("META-INF/")?.removeSuffix(".kotlin_module")
            }
        }
        return null
    }

    val sourceRoots: List<File>
        get() {
            kmpSourceRoots[project]?.let { roots -> return roots.map(::File).filter { it.isDirectory } }
            val src = File(moduleDir, "src")
            val names = linkedSetOf("main", variant) + variantParts(variant)
            return names.flatMap { n -> listOf(File(src, "$n/java"), File(src, "$n/kotlin")) }.filter { it.isDirectory }
        }

    val resourceRoots: List<File>
        get() {
            layout.moduleResourceRoots[project]?.let { return it.map(::File).filter(File::isDirectory) }
            val src = File(moduleDir, "src")
            val names = linkedSetOf("main", variant) + variantParts(variant) + kmpAndroidSourceSets
            return names.map { File(src, "$it/res") }.filter { it.isDirectory }
        }

    val manifests: List<File>
        get() = (linkedSetOf(variant) + variantParts(variant) + "main" + kmpAndroidSourceSets)
            .map { File(moduleDir, "src/$it/AndroidManifest.xml") }.filter { it.isFile }

    val buildFiles: List<File>
        get() = listOf(
            File(moduleDir, "build.gradle.kts"), File(moduleDir, "build.gradle"),
            File(repoRoot, "build.gradle.kts"), File(repoRoot, "build.gradle"),
            File(repoRoot, "settings.gradle.kts"), File(repoRoot, "settings.gradle"),
            File(repoRoot, "gradle.properties"), File(repoRoot, "gradle/libs.versions.toml"),
            file,
        ).filter { it.isFile } + kmp.includedBuildFiles.map(::File)

    val isKmp: Boolean get() = project in kmpSourceRoots

    private val kmpAndroidSourceSets: List<String>
        get() = if (!isKmp) emptyList() else listOf("android" + variant.replaceFirstChar(Char::uppercase), "androidMain")

    private fun variantParts(v: String): List<String> =
        v.split(Regex("(?=[A-Z])")).filter { it.isNotEmpty() }.map { it.replaceFirstChar(Char::lowercase) }

    val composeStabilityConfig: File? = File(moduleDir, "compose_compiler_config.conf").takeIf { it.isFile }

    fun withResourcesFrom(app: ClasspathSpec): ClasspathSpec {
        require(app.resourceApkPath.isNotBlank()) { "${app.project} 에 리소스 APK가 없다 — 앱 모듈이 아니거나 빌드되지 않았다" }
        val own = rClassJars.toSet()
        val mine = classPath.filter { it !in own }
        val seen = (mine + app.rClassJars).toSet()
        val borrowed = app.classPath.filter { it !in seen && it !in own }
        val inRepo = borrowed.filter { File(it).isUnder(repoRoot) }
        val paths = DumpPaths(
            classPath = mine + app.rClassJars + borrowed,
            projectClassPath = projectClassPath.filter { it !in own } + app.rClassJars + inRepo,
            compileClassPath = compileClassPath, rClassJars = app.rClassJars, resourceDirs = resourceDirs,
            assetsDirs = app.assetsDirs, layout = layout + app.layout, kmp = kmp + app.kmp,
        )
        val derivation = Derivation.borrowed(ownClassPath, app.project.takeIf { borrowed.isNotEmpty() }, borrowed.size)
        return ClasspathSpec(file, project, variant, namespace, app.resourceApkPath, paths, derivation)
    }

    fun dependency(project: String): ClasspathSpec {
        val dir = moduleDirs[project] ?: (repoRoot.invariantSeparatorsPath + "/" + project.trim(':').replace(':', '/'))
        val own = projectClassPath.filter { it.startsWith("$dir/build/") && it !in rClassJars }
        require(own.isNotEmpty()) { "$project 의 산출물이 ${this.project} 덤프에 없다" }
        val exact = moduleCompileClassPaths[project]?.takeIf { it.isNotEmpty() }
        val base = exact?.let { it + compileClassPath.filter { p -> p !in it } } ?: compileClassPath
        val paths = DumpPaths(
            classPath = classPath, projectClassPath = projectClassPath,
            compileClassPath = base + rClassJars.filter { it !in base }, rClassJars = rClassJars, resourceDirs = resourceDirs,
            assetsDirs = assetsDirs, layout = layout, kmp = kmp,
        )
        val derivation = if (exact != null) Derivation.derivedExact(own, from = this) else Derivation.derived(own, from = this)
        return ClasspathSpec(file, project, variant, "", resourceApkPath, paths, derivation)
    }

    val projectModules: List<String>
        get() {
            val byDir = moduleDirs.entries.associate { (path, dir) -> dir to path }
            return projectClassPath.asSequence()
                .filter { File(it).isUnder(repoRoot) && "/build/" in it }
                .map { it.substringBefore("/build/") }
                .map { dir -> byDir[dir] ?: (":" + dir.removePrefix(repoRoot.invariantSeparatorsPath + "/").replace('/', ':')) }
                .filter { it != ":" && it != project }
                .distinct().toList()
        }

    companion object {
        fun appHolds(home: ClasspathSpec, app: ClasspathSpec): Boolean =
            app.classPath.any { File(it).isUnder(File(home.moduleDir, "build")) }

        fun forRender(home: ClasspathSpec, app: ClasspathSpec?, overlay: File): Pair<ClasspathSpec, Boolean> {
            val onApp = app != null && appHolds(home, app)
            val r = if (onApp) app!! else app?.let { home.withResourcesFrom(it) } ?: home
            val ownFirst = if (onApp) home.ownClassPath.filter { it !in home.rClassJars } else emptyList()
            val front = listOf(overlay.absolutePath) + ownFirst
            val paths = DumpPaths(
                classPath = front + r.classPath, projectClassPath = front + r.projectClassPath,
                compileClassPath = r.compileClassPath, rClassJars = r.rClassJars, resourceDirs = r.resourceDirs,
                assetsDirs = r.assetsDirs, layout = home.layout + r.layout, kmp = home.kmp + r.kmp,
            )
            val borrowedCount = if (onApp) (app!!.classPath.toSet() - home.classPath.toSet()).size else r.borrowedCount
            val derivation = Derivation.rendered(app?.project, borrowedCount, overlay)
            return ClasspathSpec(r.file, r.project, r.variant, r.namespace, r.resourceApkPath, paths, derivation) to onApp
        }

        fun load(file: File): ClasspathSpec {
            @Suppress("UNCHECKED_CAST")
            val m = Json.parse(file.readText()) as Map<String, Any?>
            val paths = DumpPaths(
                classPath = m.strings("classPath"), projectClassPath = m.strings("projectClassPath"),
                compileClassPath = m.strings("compileClassPath"), rClassJars = m.strings("rClassJars"), resourceDirs = m.strings("resourceDirs"),
                assetsDirs = m.strings("assetsDirs"),
                kmp = KmpPaths(m.pathLists("kmpSourceRoots"), m.pathLists("moduleCompileClassPaths"), m.strings("includedBuildFiles")),
                layout = RepoLayout(
                    m.string("repoRoot"),
                    (m["moduleDirs"] as? Map<*, *>).orEmpty().map { (k, v) -> k.toString() to v.toString() }.toMap(),
                    m.pathLists("moduleResourceRoots"),
                    PreparedOutput.read(m["sourceFingerprints"]),
                ),
            )
            val spec = ClasspathSpec(
                file, m.string("project") ?: error("project 없음"), m.string("variant") ?: "debug", m.string("namespace") ?: "",
                m.string("resourceApkPath") ?: "", paths,
            )
            require(spec.compileClassPath.isNotEmpty()) {
                "${file.name}에 compileClassPath가 없다 — 최신 dump-classpath.init.gradle.kts로 다시 덤프해라(런타임 jar로는 컴파일이 안 된다)"
            }
            return spec
        }
    }
}

private fun Map<String, Any?>.pathLists(key: String): Map<String, List<String>> =
    (this[key] as? Map<*, *>).orEmpty().map { (k, v) -> k.toString() to (v as? List<*>).orEmpty().map { it.toString() } }.toMap()

private const val CLASS_HEADER_BYTES = 8
private const val CLASS_MAJOR_OFFSET = 44
private const val JAVA_8_MAJOR = 52
private const val DEFAULT_JVM_TARGET = "17"
private val CLASS_MAGIC = byteArrayOf(0xCA.toByte(), 0xFE.toByte(), 0xBA.toByte(), 0xBE.toByte())

private val KOTLIN_METADATA = "Lkotlin/Metadata;".toByteArray()

private fun isKotlinClass(bytes: ByteArray): Boolean =
    (0..bytes.size - KOTLIN_METADATA.size).any { i -> KOTLIN_METADATA.indices.all { bytes[i + it] == KOTLIN_METADATA[it] } }

internal fun classMajor(header: ByteArray): Int? =
    header.takeIf { it.size >= CLASS_HEADER_BYTES && it.copyOfRange(0, 4).contentEquals(CLASS_MAGIC) }
        ?.let { ((it[6].toInt() and 0xFF) shl 8) or (it[7].toInt() and 0xFF) }
