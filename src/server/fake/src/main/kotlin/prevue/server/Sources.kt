package prevue.server

import java.io.File
import java.util.Properties

object Sources {
    private val root = File(System.getProperty("prevue.server.root"))
    val LAYERS: List<String> = Properties().apply { root.resolve("gradle.properties").reader().use { load(it) } }
        .getProperty("prevue.layers").orEmpty().split(",").map { it.trim() }.filter { it.isNotEmpty() }
        .also { check(it.isNotEmpty()) { "gradle.properties 에 prevue.layers 가 없다" } }

    private val modules: List<File> = LAYERS.map { root.resolve(it) } + root.resolve("app")

    val CORE_PACKAGES = setOf("application", "domain", "common")

    val PACKAGES: List<String> by lazy {
        LAYERS.flatMap { packagesOf(it, root.resolve("$it/src/main/kotlin")) }
            .distinct()
    }

    fun packagesOf(layer: String, root: File): Set<String> {
        val base = File(root, "prevue")
        val top = base.walkTopDown().filter { it.isFile && it.extension == "kt" }
            .map { it.relativeTo(base).invariantSeparatorsPath.substringBefore('/', missingDelimiterValue = "(prevue 바로 아래 ${it.name})") }
            .toSortedSet()
        if (layer == "core") {
            check(top == CORE_PACKAGES) { "Core 패키지 구성이 달라졌다: $top" }
        } else {
            check(top.size == 1 && !top.single().startsWith("(")) { "층 모듈 $root 의 prevue/ 아래 패키지가 하나가 아니다: $top" }
        }
        return top
    }

    val kotlinRoots: List<File> = modules.map { File(it, "src/main/kotlin") }
    val javaRoots: List<File> = modules.map { File(it, "src/main/java") }
    val bridgeRoots: List<File> = listOf(root.resolve("app/src/bridge/kotlin"))

    fun under(roots: List<File>, vararg ext: String): Map<String, String> {
        val all = roots.filter { it.isDirectory }.flatMap { root ->
            root.walkTopDown().filter { it.isFile && it.extension in ext }.map { it.relativeTo(root).invariantSeparatorsPath to it.readText() }.toList()
        }
        val twice = all.groupBy { it.first }.filterValues { it.size > 1 }.keys
        check(twice.isEmpty()) { "두 모듈에 같은 패키지 경로의 파일이 있다 — 규칙 테스트가 하나만 본다: $twice" }
        return all.toMap()
    }

    fun server(): Map<String, String> = keyed(under(kotlinRoots, "kt"), PACKAGES)

    fun keyed(files: Map<String, String>, packages: List<String>): Map<String, String> {
        check("server" !in packages) { "층 패키지 prevue.server 가 조립 :server 와 겹친다 — 키로 층과 조립을 가르지 못한다" }
        val assembly = files.filterKeys { it.startsWith(ASSEMBLY) }.mapKeys { it.key.removePrefix(ASSEMBLY) }
        val clash = assembly.keys.filter { key -> packages.any { key.startsWith("$it/") } }.map { ASSEMBLY + it }
        check(clash.isEmpty()) { "조립 :server 에 층 패키지와 같은 이름의 하위 패키지가 있다 — 키가 층 파일과 섞여 조립 판정에서 빠진다: $clash" }
        val layered = files.filterKeys { path -> packages.any { path.startsWith("prevue/$it/") } }.mapKeys { it.key.removePrefix("prevue/") }
        val stray = files.keys.filter { path -> !path.startsWith(ASSEMBLY) && packages.none { path.startsWith("prevue/$it/") } }.sorted()
        check(stray.isEmpty()) { "조립 prevue/server/ 에도 층 패키지에도 들지 않는 본체 파일이 있다 — 규칙 테스트가 보지 못한다: $stray" }
        return assembly + layered
    }

    private const val ASSEMBLY = "prevue/server/"

    fun file(path: String): File = kotlinRoots.map { File(it, path) }.firstOrNull { it.isFile } ?: File(kotlinRoots.last(), path)
}
