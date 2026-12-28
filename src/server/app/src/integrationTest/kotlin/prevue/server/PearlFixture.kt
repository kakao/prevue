package prevue.server

import prevue.infrastructure.bindings.SystemClocks
import prevue.infrastructure.bindings.InfraConfig
import prevue.infrastructure.bindings.CompilerJars
import prevue.infrastructure.bindings.AndroidPlatforms
import java.io.File
import java.util.concurrent.TimeUnit
import prevue.infrastructure.compile.HotCompiler
import prevue.infrastructure.compile.CompilerClasspath
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.ViewInfoJson
import prevue.application.domain.model.LiveTree
import prevue.application.domain.model.ViewNode
import prevue.application.domain.rule.NodeTarget
import prevue.infrastructure.json.Json
import prevue.server.fake.realDispatchers
import prevue.application.lang.PrevueDispatchers

object PearlFixture {
    private val HOME = System.getProperty("user.home")
    private val ROOT: File? = System.getProperty("prevue.root")?.let(::File)
    val dir: File? = ROOT?.let { File(it.parentFile, "fixtures/pearl") }
    private val DIST: File? = System.getProperty("prevue.dist")?.let(::File)
    val viewer: File? = DIST?.let { File(it, "viewer") }

    private fun main(module: String) = File(dir, "$module/src/main")
    private fun kotlin(module: String, name: String) = File(main(module), "kotlin/com/example/pearl/$module/$name")
    val board: File? get() = dir?.let { kotlin("feature/pearl", "PearlPreviews.kt") }
    val card: File get() = kotlin("core/ui", "DrinkCard.kt")
    val sharedTransition: File get() = kotlin("feature/pearl", "SharedTransitionPreviews.kt")
    val scroll: File get() = kotlin("feature/pearl", "ScrollPreviews.kt")
    val until: File get() = kotlin("feature/pearl", "ScrollUntilPreviews.kt")
    val nestedProvider: File get() = kotlin("feature/pearl", "NestedProviderPreviews.kt")
    val objectProvider: File get() = kotlin("feature/pearl", "ObjectProviderPreviews.kt")
    val companionProvider: File get() = kotlin("feature/pearl", "CompanionProviderPreviews.kt")
    val strings: File get() = File(main("feature/pearl"), "res/values/strings.xml")
    const val BOARD_CARDS = 30
    const val DRINKS = 100

    private val sdk: File? get() =
        listOfNotNull(System.getenv("ANDROID_HOME"), System.getenv("ANDROID_SDK_ROOT"), "$HOME/Library/Android/sdk")
            .map(::File).firstOrNull { File(it, "platforms").isDirectory }

    private const val FIXTURE_GRADLE_IDLE = "-Dorg.gradle.daemon.idletimeout=60000"

    private val gradleHome: File get() = File(System.getenv("GRADLE_USER_HOME") ?: "$HOME/.gradle")

    private fun env(key: String): File? {
        val dist = DIST ?: return null
        val line = File(dist, "server/prevue-env").takeIf { it.isFile }?.readLines()?.firstOrNull { it.startsWith("$key=") } ?: return null
        return File(line.substringAfter('=').trim('"').replace("\$DIST", dist.path).replace("\$HOME", HOME))
    }

    fun layoutlib(): File? = env("PREVUE_LAYOUTLIB")?.takeIf { File(it, "data").isDirectory }

    internal fun hotCompiler(home: ClasspathSpec, overlay: File, dispatchers: PrevueDispatchers = realDispatchers): HotCompiler {
        val jars = CompilerJars.find(env("PREVUE_COMPILER")!!)
        val androidJar = AndroidPlatforms.findJar(mapOf("ANDROID_HOME" to sdk!!.path))
        val classpath = CompilerClasspath(jars.jars + env("PREVUE_BRIDGE")!!, jars.composePlugin, androidJar)
        return HotCompiler(SystemClocks.monotonic, SystemClocks.wall, { home }, classpath, overlay, File("$overlay.modules"), dispatchers)
    }

    internal fun infraConfig(home: ClasspathSpec, app: ClasspathSpec?, cache: File): InfraConfig = InfraConfig(
        home.file, layoutlib()!!, env("PREVUE_COMPILER")!!, env("PREVUE_BRIDGE")!!, 8791,
        resourcesFrom = app?.file, cache = cache, preload = false,
        androidJar = AndroidPlatforms.findJar(mapOf("ANDROID_HOME" to sdk!!.path)),
    )

    fun appCopy(dir: File): File {
        val pkg = "com/example/pearl/feature/pearl"
        val to = File(dir, pkg).apply { mkdirs() }
        for (name in listOf("PearlApp.kt", "PearlScreen.kt")) kotlin("feature/pearl", name).copyTo(File(to, name))
        return File(to, "PearlApp.kt").canonicalFile
    }

    fun stubCopy(dir: File): File {
        val to = File(dir, "com/example/pearl/feature/pearl").apply { mkdirs() }
        return kotlin("feature/pearl", "BlankStub.kt").copyTo(File(to, "BlankStub.kt")).canonicalFile
    }

    fun available(): Boolean = board?.isFile == true && layoutlib() != null && sdk != null && env("PREVUE_COMPILER")?.isDirectory == true

    internal fun warmup(): Pair<ClasspathSpec, ClasspathSpec> {
        val versions = listOf("pearlComposeBom", "pearlCompileSdkMinor")
            .mapNotNull { key -> System.getProperty("prevue.$key")?.let { "ORG_GRADLE_PROJECT_$key" to it } }.toMap()
        val json = warmupJson(board!!, variant = "debug", resourcesFrom = ":app", env = versions)
        return dumpOf(json) to dumpOf(json, "resourcesClasspath")
    }

    internal fun dumpOf(json: String, field: String = "classpath"): ClasspathSpec =
        ClasspathSpec.load(File((Json.parse(json) as Map<*, *>)[field] as? String ?: error("warmup 이 덤프를 뜨지 못했다: $json")))

    fun warmupJson(file: File, variant: String? = null, resourcesFrom: String? = null, env: Map<String, String> = emptyMap()): String {
        val inits = File(gradleHome, "init.d").listFiles().orEmpty().filter { it.isFile }
        check(inits.isEmpty()) { "${gradleHome}/init.d 에 init 스크립트가 있다(${inits.map { it.name }}) — 픽스처 Gradle이 공개 Maven 밖으로 갈 수 있어 뜨지 않는다" }
        val log = File.createTempFile("prevue-warmup", ".json")
        try {
            val arguments = mapOf("file" to file.absolutePath, "variant" to variant, "resourcesFrom" to resourcesFrom).filterValues { it != null }
            val p = ProcessBuilder("python3", File(ROOT, "../tools/fixture-warmup.py").path)
                .redirectError(ProcessBuilder.Redirect.INHERIT)
                .redirectOutput(log)
                .apply {
                    environment()["ANDROID_HOME"] = sdk!!.path
                    environment()["GRADLE_OPTS"] = listOfNotNull(System.getenv("GRADLE_OPTS"), FIXTURE_GRADLE_IDLE).joinToString(" ")
                    environment().putAll(env)
                }
                .start()
            p.outputStream.bufferedWriter().use { it.write(Json.str(arguments)) }
            if (!p.waitFor(10, TimeUnit.MINUTES)) { p.destroyForcibly(); error("warmup 이 10분 안에 끝나지 않았다") }
            val out = log.readText()
            return out.lineSequence().lastOrNull { it.startsWith("{") } ?: error("warmup 응답이 없다(종료 ${p.exitValue()}): $out")
        } finally {
            log.delete()
        }
    }

    fun lineOf(file: File, marker: String): Int =
        file.readLines().indexOfFirst { it.trim() == marker }.also { check(it >= 0) { "${file.name}에 '$marker' 줄이 없다" } } + 1

    class Tree(val width: Int, val height: Int, val nodes: List<ViewNode>) {
        val live get() = LiveTree(width, height, nodes)

        val cards: List<ViewNode> get() = nodes.filter { it.name == "DrinkCard" && it.right > it.left && it.bottom > it.top }
            .distinctBy { it.sameBox }.sortedWith(compareBy({ it.top }, { it.left }))
    }

    @Suppress("UNCHECKED_CAST")
    fun tree(file: File): Tree {
        val json = Json.parse(file.readText()) as Map<String, Any?>
        val size = (json["imageSize"] as List<Number>).map { it.toInt() }
        return Tree(size[0], size[1], ViewInfoJson.nodes(json["composeViewInfo"] as List<Map<String, Any?>>))
    }

    fun cards(tree: File): List<ViewNode> = tree(tree).cards

    fun visibleCards(tree: File): List<ViewNode> = tree(tree).let { t -> t.cards.filter { NodeTarget.shown(it, t.live) } }
}

internal fun prevue.application.domain.model.RenderArtifact.asFile(): File = File(absolutePath)
