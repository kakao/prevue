package prevue.daemon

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
import prevue.daemon.fake.realDispatchers
import prevue.application.port.PrevueDispatchers

/**
 * 통합 테스트의 대상 `fixtures/pearl`. 덤프는 이 체크아웃의 `bin/prevue warmup`이 뜬다 — 덤프 자리가 체크아웃 경로로 정해져 워크트리마다
 * 제 것이 있어야 하고, 픽스처를 고치면 다시 떠야 한다. 늘 부른다: Gradle이 증분이라 이미 떴으면 몇 초다.
 * 픽스처는 공개 Maven만 쓰는 저장소의 일부라 대상 저장소의 Gradle 승인 규칙 밖이다(implement의 멈춤 목록) — 그 전제가 깨지는 머신이면 뜨지 않는다.
 */
object PearlFixture {
    private val HOME = System.getProperty("user.home")
    private val ROOT: File? = System.getProperty("prevue.root")?.let(::File)
    val dir: File? = ROOT?.let { File(it.parentFile, "fixtures/pearl") }
    val viewer: File? = ROOT?.let { File(it, "viewer") }

    private fun main(module: String) = File(dir, "$module/src/main")
    // 모듈 경로가 곧 패키지 꼬리다(core/ui → com.example.pearl.core.ui)
    private fun kotlin(module: String, name: String) = File(main(module), "kotlin/com/example/pearl/$module/$name")
    /** 보드 — 프리뷰 30장. */
    val board: File? get() = dir?.let { kotlin("feature/pearl", "PearlPreviews.kt") }
    val card: File get() = kotlin("core/ui", "DrinkCard.kt")
    val sharedTransition: File get() = kotlin("feature/pearl", "SharedTransitionPreviews.kt")
    val scroll: File get() = kotlin("feature/pearl", "ScrollPreviews.kt")
    /** `scroll --until`의 네 모양 — 카드 순서대로 LazyColumn(100칸) · LazyRow · Column · Row. */
    val until: File get() = kotlin("feature/pearl", "ScrollUntilPreviews.kt")
    /** 중첩 클래스 제공자(`Providers.Fruits`) 하나 — 카드 셋. */
    val nestedProvider: File get() = kotlin("feature/pearl", "NestedProviderPreviews.kt")
    val objectProvider: File get() = kotlin("feature/pearl", "ObjectProviderPreviews.kt")
    /** companion object 제공자(값 셋)와 기본값 생성자 인자 제공자(값 둘) — 카드 다섯. */
    val companionProvider: File get() = kotlin("feature/pearl", "CompanionProviderPreviews.kt")
    val systemUi: File get() = kotlin("feature/pearl", "SystemUiPreviews.kt")
    val strings: File get() = File(main("feature/pearl"), "res/values/strings.xml")
    /** [board]의 카드 수. 멀티 프리뷰 · `@PreviewParameter` 펼치기가 줄면 여기서 잡힌다. */
    const val BOARD_CARDS = 30
    /** 앱 메뉴의 음료 수 — 게으른 그리드의 전체 칸 수다. */
    const val DRINKS = 100

    private val sdk: File? get() =
        listOfNotNull(System.getenv("ANDROID_HOME"), System.getenv("ANDROID_SDK_ROOT"), "$HOME/Library/Android/sdk")
            .map(::File).firstOrNull { File(it, "platforms").isDirectory }

    private const val FIXTURE_DAEMON_IDLE = "-Dorg.gradle.daemon.idletimeout=60000"

    private val gradleHome: File get() = File(System.getenv("GRADLE_USER_HOME") ?: "$HOME/.gradle")

    /** installPrevue가 적은 툴체인 자리 하나. 값은 `$ROOT` · `$HOME` 기준이다. */
    private fun env(key: String): File? {
        val root = ROOT ?: return null
        val line = File(root, "daemon/daemon/build/prevue-env").takeIf { it.isFile }?.readLines()?.firstOrNull { it.startsWith("$key=") } ?: return null
        return File(line.substringAfter('=').trim('"').replace("\$ROOT", root.path).replace("\$HOME", HOME))
    }

    fun layoutlib(): File? = env("PREVUE_LAYOUTLIB")?.takeIf { File(it, "data").isDirectory }

    /** 데몬과 같은 상주 컴파일러 — 저장을 진짜로 컴파일한다. [overlay]는 렌더 클래스패스 앞에 둔 그 자리다. */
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

    /** 목록 ↔ 상세 앱의 소스 둘을 [dir] 아래 패키지 경로 그대로 복사한다 — 저장은 복사본에 하고 커밋된 픽스처는 건드리지 않는다. 복사본의 `PearlApp.kt`. */
    fun appCopy(dir: File): File {
        val pkg = "com/example/pearl/feature/pearl"
        val to = File(dir, pkg).apply { mkdirs() }
        for (name in listOf("PearlApp.kt", "PearlScreen.kt")) kotlin("feature/pearl", name).copyTo(File(to, name))
        return File(to, "PearlApp.kt").canonicalFile
    }

    /** 빌드에 있는 프리뷰 없는 스텁(`BlankStub.kt`)을 [dir] 아래 패키지 경로 그대로 복사한다. 복사본의 그 파일. */
    fun stubCopy(dir: File): File {
        val to = File(dir, "com/example/pearl/feature/pearl").apply { mkdirs() }
        return kotlin("feature/pearl", "BlankStub.kt").copyTo(File(to, "BlankStub.kt")).canonicalFile
    }

    /** 툴체인(렌더러 · 컴파일러)과 Android SDK가 있어야 돈다. 없으면 통합 테스트를 건너뛴다. */
    fun available(): Boolean = board?.isFile == true && layoutlib() != null && sdk != null && env("PREVUE_COMPILER")?.isDirectory == true

    /** `:feature:pearl` 덤프와 리소스를 빌릴 `:app` 덤프 — Gradle 한 번. */
    internal fun warmup(): Pair<ClasspathSpec, ClasspathSpec> {
        val versions = listOf("pearlComposeBom", "pearlCompileSdkMinor")
            .mapNotNull { key -> System.getProperty("prevue.$key")?.let { "ORG_GRADLE_PROJECT_$key" to it } }.toMap()
        val json = warmupJson(board!!, "--variant", "debug", "--resources-from", ":app", env = versions)
        return dumpOf(json) to dumpOf(json, "resourcesClasspath")
    }

    internal fun dumpOf(json: String, field: String = "classpath"): ClasspathSpec =
        ClasspathSpec.load(File(Regex("\"$field\": \"([^\"]+)\"").find(json)?.groupValues?.get(1) ?: error("warmup 이 덤프를 뜨지 못했다: $json")))

    /** 이 체크아웃의 `bin/prevue warmup [file] [args]`의 마지막 JSON 줄. 실패해도 그 줄을 돌려준다 — 멈추는 이유도 판정 대상이다. */
    fun warmupJson(file: File, vararg args: String, env: Map<String, String> = emptyMap()): String {
        val inits = File(gradleHome, "init.d").listFiles().orEmpty().filter { it.isFile }
        check(inits.isEmpty()) { "${gradleHome}/init.d 에 init 스크립트가 있다(${inits.map { it.name }}) — 픽스처 Gradle이 공개 Maven 밖으로 갈 수 있어 뜨지 않는다" }
        val log = File.createTempFile("prevue-warmup", ".json")
        try {
            val p = ProcessBuilder(listOf(File(ROOT, "bin/prevue").path, "warmup", file.path) + args)
                .redirectError(ProcessBuilder.Redirect.INHERIT)
                .redirectOutput(log)
                .apply {
                    environment()["ANDROID_HOME"] = sdk!!.path
                    environment()["GRADLE_OPTS"] = listOfNotNull(System.getenv("GRADLE_OPTS"), FIXTURE_DAEMON_IDLE).joinToString(" ")
                    environment().putAll(env)
                }
                .start()
            if (!p.waitFor(10, TimeUnit.MINUTES)) { p.destroyForcibly(); error("warmup 이 10분 안에 끝나지 않았다") }
            val out = log.readText()
            return out.lineSequence().lastOrNull { it.startsWith("{") } ?: error("warmup 응답이 없다(종료 ${p.exitValue()}): $out")
        } finally {
            log.delete()
        }
    }

    /** [file]에서 [marker]가 있는 줄(1부터). 겨냥할 줄을 번호로 박지 않는다 — 픽스처를 고쳐도 따라온다. */
    fun lineOf(file: File, marker: String): Int =
        file.readLines().indexOfFirst { it.trim() == marker }.also { check(it >= 0) { "${file.name}에 '$marker' 줄이 없다" } } + 1

    class Tree(val width: Int, val height: Int, val nodes: List<ViewNode>) {
        val live get() = LiveTree(width, height, nodes)

        /** 목록 카드 전부(같은 박스는 하나로, 읽는 순서). */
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

    /** 트리의 목록 카드 중 다 보이는 것(목록에 잘리지 않은 것) — 누를 자리를 그림 좌표로 박지 않는다. */
    fun visibleCards(tree: File): List<ViewNode> = tree(tree).let { t -> t.cards.filter { NodeTarget.shown(it, t.live) } }
}
