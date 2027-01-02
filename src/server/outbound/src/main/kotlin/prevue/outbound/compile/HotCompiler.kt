package prevue.outbound.compile

import prevue.domain.model.SourceId
import prevue.domain.model.SourceRoot
import prevue.domain.model.ResourceKey
import prevue.common.MonotonicClock
import prevue.common.Clock
import java.io.File
import java.net.URLClassLoader
import java.security.MessageDigest
import java.util.zip.ZipFile
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.withContext
import prevue.common.runCatchingCancellable
import prevue.outbound.dump.ClasspathSpec
import prevue.outbound.source.SourceFingerprints
import prevue.outbound.source.PreparedOutput
import prevue.outbound.source.sourceFingerprint
import prevue.domain.model.CompileResult
import prevue.application.port.Compiler
import prevue.common.PrevueDispatchers

internal class CompilerClasspath(val loader: List<File>, val composePlugin: File, val androidJar: File)

internal class HotCompiler(
    private val monotonic: MonotonicClock,
    private val clock: Clock,
    private val specOf: (String) -> ClasspathSpec,
    private val classpath: CompilerClasspath,
    val overlayDir: File,
    private val stagingDir: File,
    dispatchers: PrevueDispatchers,
    prepared: List<PreparedOutput> = emptyList(),
) : Compiler, AutoCloseable {
    val fingerprints = SourceFingerprints(overlayDir, prepared)
    override val overlayLocation: String get() = overlayDir.absolutePath
    private val declared = ResourceClasses(File(stagingDir, RESOURCE_CLASSES), overlayDir)
    private val loader = URLClassLoader(
        classpath.loader.map { it.toURI().toURL() }.toTypedArray(),
        ClassLoader.getPlatformClassLoader(),
    )
    private val compileMethod = Class.forName("prevue.compiler.CompilerBridge", true, loader)
        .getMethod("compile", Array<String>::class.java)

    override fun close() { loader.close() }

    private val confined = dispatchers.io.limitedParallelism(1, "prevue-compiler")

    private val warmed = MutableStateFlow(false)
    override val warm: Boolean get() = warmed.value

    private var asked = 0
    internal var recompiled = 0
        private set
    internal var recompileShadowed = true

    private class Module(val project: String, var spec: ClasspathSpec, val dir: File) {
        val members = HashMap<String, Set<String>>()
        val sources = HashMap<String, String>()
        var at = 0L
        val derived get() = spec.derivedFrom != null
        var liveLiterals: Boolean? = null
        val indexes = LinkedHashMap<File, Set<String>>()
        var nextIndex = 1
    }
    private val units = LinkedHashMap<String, Module>()

    private fun unit(module: String): Module = units.getOrPut(module) {
        Module(module, specOf(module), File(stagingDir, dirName(module)).apply { mkdirs() })
    }

    private fun dirName(module: String) = module.trim(':').replace(':', '_').ifEmpty { "root" }

    private fun classpath(u: Module): String =
        (listOf(declared.compileDir, u.dir) + units.values.filter { it !== u }.map { it.dir }).filter { it == u.dir || it.isDirectory }.map { it.absolutePath }
            .plus(classpath.androidJar.absolutePath).plus(u.spec.ownClassPath).plus(u.spec.compileClassPath).plus(u.spec.compileFill)
            .joinToString(File.pathSeparator)

    private fun args(u: Module, files: List<File>, dest: File): Array<String> = buildList {
        add("-no-jdk"); add("-no-stdlib"); add("-no-reflect")
        add("-jvm-target"); add(u.spec.jvmTarget)
        add("-module-name"); add(u.spec.kotlinModuleName)
        add("-Xfriend-paths=" + (listOf(u.dir.absolutePath) + u.spec.ownClassPath).joinToString(","))
        add("-Xplugin=" + classpath.composePlugin.absolutePath)
        add("-P"); add("plugin:androidx.compose.compiler.plugins.kotlin:sourceInformation=true")
        u.spec.composeStabilityConfig?.let {
            add("-P"); add("plugin:androidx.compose.compiler.plugins.kotlin:stabilityConfigurationPath=${it.absolutePath}")
        }
        if (liveLiterals(u)) { add("-P"); add("plugin:androidx.compose.compiler.plugins.kotlin:liveLiteralsEnabled=true") }
        add("-nowarn")
        add("-cp"); add(classpath(u))
        add("-d"); add(dest.absolutePath)
        files.forEach { add(it.absolutePath) }
    }.toTypedArray()

    override suspend fun compileSources(module: String, files: List<SourceId>): CompileResult =
        compile(module, files.map { File(it.location) }).copy(sourceIds = files)

    suspend fun compile(module: String, files: List<File>): CompileResult = withContext(confined) {
        asked++
        val u = unit(module)
        if (u.derived) u.spec = specOf(module).also { if (it.derivedFrom != u.spec.derivedFrom) u.liveLiterals = null }
        val startedAt = clock.nowMs()
        val since = startedAt - 2_000
        val seen = files.associate { it.canonicalPath to it.sourceFingerprint().orEmpty() }
        val first = compile(u, files, u.dir)
        if (!first.ok) return@withContext first
        val r = recompileIfShadowed(u, files, since, first)
        if (!r.ok) return@withContext r
        val literals = if (liveLiterals(u)) runCatchingCancellable { LiveLiteralTables.read(u.dir, files, since) }
            .onFailure { System.err.println("[prevue] live literal 표를 읽지 못했다 — 이 저장들은 컴파일로 간다: $it") }.getOrDefault(emptyList()) else emptyList()
        publish(u)
        u.sources += stableInputs(seen)
        u.at = startedAt
        saveKept()
        r.copy(literals = literals)
    }

    private fun stableInputs(before: Map<String, String>): Map<String, String> =
        before.mapValues { (path, hash) -> if (File(path).sourceFingerprint() == hash) hash else "" }

    private fun keepModuleIndex(u: Module, files: List<File>) {
        val dir = File(u.dir, "META-INF")
        val f = File(dir, "${u.spec.kotlinModuleName}.kotlin_module").takeIf { it.isFile } ?: return
        val now = files.map { it.canonicalPath }.toSet()
        u.indexes.entries.removeIf { (idx, src) -> (now.containsAll(src) || src.none { File(it).isFile }).also { if (it) idx.delete() } }
        val kept = File(dir, "${u.spec.kotlinModuleName}-${u.nextIndex++}.kotlin_module")
        if (f.renameTo(kept)) u.indexes[kept] = now
        else System.err.println("[prevue] 최상위 선언 색인을 남기지 못했다(${f.name} → ${kept.name}) — 앞서 저장한 파일의 최상위 선언을 다음 컴파일이 못 찾을 수 있다")
    }

    private fun liveLiterals(u: Module): Boolean = u.liveLiterals ?: (System.getenv("PREVUE_LIVE_LITERALS") != "0" &&
        (u.spec.compileClassPath + u.spec.compileFill + u.spec.ownClassPath).map(::File)
            .sortedByDescending { "runtime" in it.name }
            .any(::hasLiveLiteralRuntime)).also { u.liveLiterals = it }

    private fun hasLiveLiteralRuntime(f: File): Boolean = when {
        f.isDirectory -> File(f, LIVE_LITERAL_RUNTIME).isFile
        f.isFile && f.name.endsWith(".jar") -> runCatchingCancellable { ZipFile(f).use { it.getEntry(LIVE_LITERAL_RUNTIME) != null } }.getOrDefault(false)
        else -> false
    }

    private fun publish(u: Module) {
        u.dir.walkTopDown().filter { it.isFile && !it.relativeTo(u.dir).path.startsWith("META-INF") }.forEach { f ->
            f.copyTo(File(overlayDir, f.relativeTo(u.dir).path), overwrite = true)
        }
    }

    private fun compile(u: Module, files: List<File>, dest: File): CompileResult {
        require(files.isNotEmpty()) { "컴파일할 파일이 없다" }
        dest.mkdirs()
        val t = monotonic.nowNs()
        val out = compileMethod.invoke(null, args(u, files, dest)) as String
        val ms = monotonic.elapsedMs(t)
        val exit = out.substringBefore('\n')
        val messages = out.substringAfter('\n', "").lines()
            .filterNot { it.isBlank() || it.startsWith("warning:") || it.contains("jansi") || it.contains("native-access") }
            .joinToString("\n")
        warmed.value = true
        if (exit == "OK" && dest == u.dir) keepModuleIndex(u, files)
        return CompileResult(exit == "OK", exit, messages, ms, files.map { it.absolutePath }, u.project, u.spec.argsFrom)
    }

    suspend fun warmUp(module: String, file: File, scratch: File, passes: Int = WARMUP_PASSES, shouldContinue: () -> Boolean = { true }): List<CompileResult> {
        val deadline = monotonic.nowNs() + WARMUP_BUDGET_MS * 1_000_000
        val done = ArrayList<CompileResult>(passes)
        val since = withContext(confined) { asked }
        scratch.deleteRecursively()
        try {
            repeat(passes) {
                if (!shouldContinue()) return done
                val r = withContext(confined) { if (asked != since) null else compile(unit(module), listOf(file), scratch) } ?: return done
                done += r
                if (!r.ok || monotonic.nowNs() > deadline) return done
            }
        } finally { scratch.deleteRecursively() }
        return done
    }

    private val markers = HashMap<String, List<File>>()

    override suspend fun builtAt(module: String): Long? = withContext(confined) {
        asked++
        markers.getOrPut(module) { runCatchingCancellable { specOf(module).kotlinBuildMarkers() }.getOrDefault(emptyList()) }
            .filter { it.exists() }.maxOfOrNull { it.lastModified() }
    }

    private val ownOutputs = HashMap<String, List<File>>()

    override suspend fun hasGradleClass(module: String, fqcn: String): Boolean = withContext(confined) {
        asked++
        inOwnOutputs(module, fqcn.replace('.', '/') + ".class")
    }

    override suspend fun hasClass(module: String, fqcn: String): Boolean = withContext(confined) {
        asked++
        val entry = fqcn.replace('.', '/') + ".class"
        if (File(overlayDir, entry).isFile) return@withContext true
        ownOutputs(module).none { it.exists() } || inOwnOutputs(module, entry)
    }

    private fun recompileIfShadowed(u: Module, files: List<File>, since: Long, first: CompileResult): CompileResult {
        val written = writtenSince(u.dir, since)
        val now = written.associateWith { membersOf(File(u.dir, it)) }
        val shadowed = now.mapValues { (entry, members) -> (before(u, entry) ?: emptySet()) - (members ?: return@mapValues emptySet()) }
            .filterValues { it.isNotEmpty() }
        val r = if (shadowed.isEmpty() || !recompileShadowed) first else {
            recompiled++
            val seen = shadowed.entries.take(3).map { (k, v) -> "$k ${v.take(3)}" }
            System.err.println("[prevue] 이 컴파일 전에 보이던 옛 클래스 ${shadowed.size}개에만 있는 멤버가 있었다 — 새 클래스로 가려 한 번 더 컴파일한다: $seen")
            compile(u, files, u.dir).let { it.copy(ms = first.ms + it.ms) }
        }
        if (r.ok) written.forEach { e -> membersOf(File(u.dir, e))?.let { u.members[e] = it } }
        return r
    }

    private fun before(u: Module, entry: String): Set<String>? =
        u.members[entry] ?: ownBytes(u.project, entry)?.let { bytes -> readMembers(entry) { bytes } }

    private fun membersOf(f: File): Set<String>? = readMembers(f.path) { f.readBytes() }

    private fun readMembers(what: String, bytes: () -> ByteArray): Set<String>? = runCatchingCancellable { LostMembers.members(bytes()) }
        .onFailure { System.err.println("[prevue] 클래스 멤버를 읽지 못했다($what) — 옛 클래스 가림을 이 클래스는 보지 않는다: $it") }.getOrNull()

    private fun writtenSince(dir: File, since: Long): List<String> =
        dir.walkTopDown().filter { it.isFile && it.name.endsWith(".class") && it.lastModified() >= since }
            .map { it.relativeTo(dir).invariantSeparatorsPath }.toList()

    private fun ownOutputs(module: String): List<File> =
        ownOutputs.getOrPut(module) { runCatchingCancellable { specOf(module).kotlinOutputs() }.getOrDefault(emptyList()) }

    private fun inOwnOutputs(module: String, entry: String): Boolean =
        ownOutputs(module).any { f -> if (f.isDirectory) File(f, entry).isFile else jarHas(f, entry) }

    private fun ownBytes(module: String, entry: String): ByteArray? = ownOutputs(module).firstNotNullOfOrNull { f ->
        when {
            f.isDirectory -> File(f, entry).takeIf { it.isFile }?.readBytes()
            f.isFile -> runCatchingCancellable { ZipFile(f).use { z -> z.getEntry(entry)?.let { z.getInputStream(it).readBytes() } } }.getOrNull()
            else -> null
        }
    }

    private fun jarHas(jar: File, entry: String): Boolean =
        jar.isFile && runCatchingCancellable { ZipFile(jar).use { it.getEntry(entry) != null } }.getOrDefault(false)

    override fun inOverlay(fqcn: String): Boolean =
        File(overlayDir, fqcn.replace('.', '/') + ".class").isFile

    override fun callersOf(member: String, exclude: List<SourceId>, roots: List<SourceRoot>): List<SourceId> {
        val skip = exclude.map { it.location }.toSet()
        val sameName = exclude.map { File(it.location).name }.toSet()
        val needle = member.toByteArray()
        return roots.asSequence()
            .flatMap { File(it.location).walkTopDown() }
            .filter { it.isFile && it.extension == "kt" && it.canonicalPath !in skip && it.name !in sameName }
            .filter { f -> runCatchingCancellable { f.readBytes().contains(needle) }.getOrDefault(false) }
            .map { SourceId(it.canonicalPath) }
            .distinct()
            .take(MAX_CALLERS)
            .toList()
    }

    private fun ByteArray.contains(needle: ByteArray): Boolean {
        outer@ for (i in 0..size - needle.size) {
            for (j in needle.indices) if (this[i + j] != needle[j]) continue@outer
            if (i > 0 && isWordByte(this[i - 1])) continue
            if (i + needle.size < size && isWordByte(this[i + needle.size])) continue
            return true
        }
        return false
    }

    private fun isWordByte(b: Byte): Boolean =
        b in 'a'.code.toByte()..'z'.code.toByte() || b in 'A'.code.toByte()..'Z'.code.toByte() ||
            b in '0'.code.toByte()..'9'.code.toByte() || b == '_'.code.toByte()

    override suspend fun clearOverlay(module: String): Unit = withContext(confined) {
        asked++
        val u = units[module] ?: return@withContext
        u.dir.walkTopDown().filter { it.isFile }.forEach { File(overlayDir, it.relativeTo(u.dir).path).delete() }
        u.dir.deleteRecursively()
        u.indexes.clear()
        u.members.clear()
        u.sources.clear()
        saveKept()
    }

    override fun matchesSource(file: SourceId): Boolean? =
        fingerprints.matches(file.location) { File(file.location).sourceFingerprint() }

    private val keptFile = File(stagingDir, "kept.json")

    private val toolchain: String = digest((classpath.loader + classpath.composePlugin + classpath.androidJar)
        .joinToString("\n") { "${it.absolutePath} ${it.length()} ${it.lastModified()}" })

    private fun argsKey(s: ClasspathSpec): String = digest(listOf(
        s.jvmTarget, s.kotlinModuleName, s.ownClassPath, s.compileClassPath, s.compileFill, s.composeStabilityConfig?.absolutePath,
        System.getenv("PREVUE_LIVE_LITERALS"),
    ).joinToString("\n"))

    private fun digest(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }

    suspend fun declareResources(rJars: List<File>, file: String, siblings: Collection<ResourceKey>, ids: Map<ResourceKey, Int>): Boolean =
        withContext(confined) { asked++; declared.add(rJars, file, siblings, ids) }

    private fun saveKept() {
        fingerprints.publish(buildMap { units.values.forEach { putAll(it.sources) } })
        if (declared.compileDir.isDirectory) { keptFile.delete(); return }
        val modules = units.filterValues { it.sources.isNotEmpty() }.mapValues { (_, u) ->
            KeptModule(u.sources.toMap(), u.at, u.nextIndex, u.indexes.entries.associate { (f, srcs) -> f.name to srcs.toList() }, argsKey(u.spec))
        }
        runCatchingCancellable { KeptOverlay(toolchain, modules).save(keptFile) }
            .onFailure { System.err.println("[prevue] 오버레이 기록을 남기지 못했다 — 다음 시작은 오버레이를 버리고 시작한다: $it"); keptFile.delete() }
    }

    private fun now(module: String): KeptOverlay.Now? = runCatchingCancellable {
        val s = specOf(module)
        KeptOverlay.Now(s.kotlinBuildMarkers().filter { it.exists() }.maxOfOrNull { it.lastModified() }, argsKey(s), s.sourceRoots.map(File::getCanonicalFile))
    }.getOrNull()

    private fun keepFromLastRun() {
        val verdict = KeptOverlay.read(keptFile)?.judge(toolchain, ::now) { p -> File(p).sourceFingerprint() }
        if (verdict !is KeptOverlay.Verdict.Keep) {
            overlayDir.deleteRecursively()
            stagingDir.deleteRecursively()
            overlayDir.mkdirs()
            if (verdict is KeptOverlay.Verdict.Wipe) System.err.println("[prevue] 앞 서버의 오버레이를 버린다 — ${verdict.why}")
            return
        }
        overlayDir.deleteRecursively()
        overlayDir.mkdirs()
        val dirs = verdict.modules.keys.map(::dirName).toSet()
        stagingDir.listFiles { f -> f.isDirectory && f.name !in dirs }?.forEach { it.deleteRecursively() }
        verdict.modules.forEach { (module, kept) ->
            val u = unit(module)
            u.sources += kept.sources
            u.at = kept.at
            u.nextIndex = kept.next
            kept.indexes.forEach { (name, srcs) -> u.indexes[File(u.dir, "META-INF/$name")] = srcs.toSet() }
            writtenSince(u.dir, 0).forEach { e -> membersOf(File(u.dir, e))?.let { u.members[e] = it } }
            publish(u)
        }
        saveKept()
        val rebuilt = if (verdict.rebuilt.isEmpty()) "" else " · Gradle이 다시 빌드한 ${verdict.rebuilt.joinToString()}는 버림"
        if (verdict.modules.isNotEmpty() || verdict.rebuilt.isNotEmpty())
            System.err.println("[prevue] 앞 서버의 오버레이를 이어 쓴다 — 모듈 ${verdict.modules.size}개 · 소스 ${verdict.modules.values.sumOf { it.sources.size }}개$rebuilt")
    }

    init { keepFromLastRun() }
}

private const val RESOURCE_CLASSES = ".r"
private const val MAX_CALLERS = 24
private const val LIVE_LITERAL_RUNTIME = "androidx/compose/runtime/internal/LiveLiteralKt.class"
private const val WARMUP_PASSES = 10
private const val WARMUP_BUDGET_MS = 20_000L
