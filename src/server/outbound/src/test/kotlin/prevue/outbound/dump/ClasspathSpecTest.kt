package prevue.outbound.dump

import prevue.domain.model.BuildOutput
import prevue.outbound.source.contains
import prevue.outbound.source.ownerOf
import prevue.outbound.source.sourceRoot
import java.io.File
import java.nio.file.Files
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ClasspathSpecTest {
    private val root = Files.createTempDirectory("prevue-spec").toFile().canonicalFile
    @AfterEach fun tearDown() { root.deleteRecursively() }

    private fun out(module: String, kind: String, name: String = module.substringAfterLast('/')): String =
        File(root, "$module/build/$kind").apply {
            if (kind.endsWith(".jar")) { parentFile.mkdirs(); writeText("") }
            else { File(this, "META-INF").mkdirs(); File(this, "META-INF/$name.kotlin_module").writeText("") }
        }.invariantSeparatorsPath
    private val libClasses = out("feature/foryou", "classes", "impl")
    private val libR = out("feature/foryou", "R.jar")
    private val dsClasses = out("core/designsystem", "classes")
    private val dsJar = out("core/designsystem", "classes.jar")
    private val uiClasses = out("core/ui", "classes")
    private val appClasses = out("app", "classes")
    private val appR = out("app", "R.jar")
    private val libJar = out("feature/foryou", "classes.jar")
    init { listOf("feature/foryou", "core/designsystem", "core/ui").forEach { File(root, "$it/src/main/kotlin").mkdirs() } }

    private fun spec(project: String, cp: List<String>, pcp: List<String>, compile: List<String>, r: List<String>, apk: String = "") =
        ClasspathSpec(File(root, "$project.json"), project, "debug", "", apk, DumpPaths(classPath = cp, projectClassPath = pcp, compileClassPath = compile, rClassJars = r, resourceDirs = emptyList()))

    private val home = spec(":feature:foryou", listOf(libR, libClasses, uiClasses, dsClasses, "/m2/compose-alpha.jar"),
        listOf(libR, libClasses, uiClasses, dsClasses), listOf("/m2/compose-alpha.jar"), listOf(libR))
    private val app = spec(":app", listOf(appR, appClasses, libJar, dsJar, "/m2/compose-beta.jar"),
        listOf(appR, appClasses, libJar, dsJar), listOf(dsJar, "/m2/compose-beta.jar"), listOf(appR), apk = "app.ap_")
    private val overlay = File(root, "overlay")

    @Test fun `앱에서 리소스를 빌려도 포함된 빌드의 설정과 모듈 빌드 파일을 감시한다`() {
        val settings = File(root, "components/settings.gradle.kts")
        val build = File(root, "components/ui/build.gradle.kts")
        val file = File(root, "app.json").apply {
            writeText("""{"project":":app","resourceApkPath":"app.ap_","projectClassPath":["$appClasses"],
                "compileClassPath":["$dsJar"],"includedBuildFiles":["$settings","$build"]}""")
        }
        val loaded = ClasspathSpec.load(file)
        for (spec in listOf(loaded, home.withResourcesFrom(loaded))) {
            assertTrue(spec.buildFiles.containsAll(listOf(settings, build)))
        }
        assertFalse(settings in home.buildFiles)
    }

    @Test fun `Kotlin 컴파일의 표지는 kotlin_module과 jar이고 자기 R jar와 표지 없는 디렉터리는 보지 않는다`() {
        val javac = File(root, "feature/foryou/build/javac").apply { mkdirs() }.invariantSeparatorsPath
        val s = spec(":feature:foryou", listOf(libR, libClasses, javac), listOf(libR, libClasses, javac), emptyList(), listOf(libR))
        assertEquals(listOf(File(libClasses, "META-INF/impl.kotlin_module")), s.kotlinBuildMarkers())
        assertEquals(listOf(File(libClasses, "META-INF/impl.kotlin_module")), s.withResourcesFrom(app).kotlinBuildMarkers())
        assertEquals(listOf(File(libJar)), spec(":feature:foryou", listOf(libJar), listOf(libJar), emptyList(), emptyList()).kotlinBuildMarkers())
    }

    @Test fun `핫 컴파일의 jvm-target 은 Gradle 이 구운 Kotlin 클래스의 버전을 따르고 클래스가 없으면 17이다`() {
        fun header(major: Int, kotlin: Boolean = true) =
            byteArrayOf(0xCA.toByte(), 0xFE.toByte(), 0xBA.toByte(), 0xBE.toByte(), 0, 0, (major shr 8).toByte(), major.toByte()) +
                (if (kotlin) "Lkotlin/Metadata;" else "Ljava/lang/Object;").toByteArray()
        File(libClasses, "com/example/Retry.class").apply { parentFile.mkdirs(); writeBytes(header(65)) }
        val javac = File(root, "feature/foryou/build/javac").apply { mkdirs(); File(this, "BuildConfig.class").writeBytes(header(61, kotlin = false)) }.invariantSeparatorsPath
        assertEquals("21", spec(":feature:foryou", listOf(libR, javac, libClasses), listOf(libR, javac, libClasses), emptyList(), listOf(libR)).jvmTarget)
        assertEquals("17", spec(":core:ui", listOf(uiClasses), listOf(uiClasses), emptyList(), emptyList()).jvmTarget)
        File(uiClasses, "com/example/Old.class").apply { parentFile.mkdirs(); writeBytes(header(52)) }
        assertEquals("17", spec(":core:ui", listOf(uiClasses), listOf(uiClasses), emptyList(), emptyList()).jvmTarget)

        val jar = File(root, "core/designsystem/build/full.jar")
        java.util.zip.ZipOutputStream(jar.outputStream()).use { z ->
            z.putNextEntry(java.util.zip.ZipEntry("META-INF/designsystem.kotlin_module")); z.closeEntry()
            z.putNextEntry(java.util.zip.ZipEntry("com/example/J.class")); z.write(header(61, kotlin = false)); z.closeEntry()
            z.putNextEntry(java.util.zip.ZipEntry("com/example/Ds.class")); z.write(header(65)); z.closeEntry()
        }
        val jarPath = jar.invariantSeparatorsPath
        assertEquals("21", spec(":core:designsystem", listOf(jarPath), listOf(jarPath), emptyList(), emptyList()).jvmTarget)
        File(root, "core/designsystem/build/far.jar").also { far ->
            java.util.zip.ZipOutputStream(far.outputStream()).use { z -> z.putNextEntry(java.util.zip.ZipEntry("F.class")); z.write(header(44 + 99)); z.closeEntry() }
            val farPath = far.invariantSeparatorsPath
            assertEquals(Runtime.version().feature().toString(), spec(":core:designsystem", listOf(farPath), listOf(farPath), emptyList(), emptyList()).jvmTarget)
        }
        assertEquals(null, classMajor(byteArrayOf(0, 0, 0, 0, 0, 0, 0, 65)))
    }

    @Test fun `앱이 담은 모듈은 앱 클래스패스로 그리고 자기 산출물을 앞에 둔다`() {
        val (r, onApp) = ClasspathSpec.forRender(home, app, overlay)
        assertTrue(onApp)
        assertEquals(listOf(overlay.path, libClasses) + app.classPath, r.classPath)
        assertEquals("app.ap_", r.resourceApkPath)
        assertFalse("/m2/compose-alpha.jar" in r.classPath)
        assertEquals(":app", r.borrowedFrom)
        assertEquals(overlay, r.renderOverlay)
        assertEquals(null, home.renderOverlay)
    }

    @Test fun `앱이 안 담은 모듈은 모듈 클래스패스에 리소스만 빌린다`() {
        val other = spec(":app", listOf(appR, appClasses, "/m2/compose-beta.jar"), listOf(appR, appClasses), emptyList(), listOf(appR), apk = "app.ap_")
        val (r, onApp) = ClasspathSpec.forRender(home, other, overlay)
        assertFalse(onApp)
        assertEquals(overlay.path, r.classPath.first())
        assertTrue(libClasses in r.classPath && "/m2/compose-alpha.jar" in r.classPath)
        assertFalse(libR in r.classPath)
    }

    @Test fun `의존 모듈의 컴파일 인자는 앱 덤프에서 끌어낸다`() {
        val ds = app.dependency(":core:designsystem")
        assertEquals(listOf(dsJar), ds.ownClassPath)
        assertEquals(listOf(dsJar, "/m2/compose-beta.jar", appR), ds.compileClassPath)
        assertEquals(File(root, "core/designsystem"), ds.moduleDir)
        assertEquals(":app", ds.derivedFrom)
        assertEquals(":app", ds.argsFrom)
        assertEquals(null, app.derivedFrom)
    }

    @Test fun `덤프가 실은 KMP 모듈의 컴파일 클래스패스가 있으면 앱 것보다 앞에 두고 덤프를 권하지 않는다`() {
        val ownCompile = listOf(dsJar, "/m2/ui-tooling-preview-api.jar", "/m2/foundation-api.jar")
        val kmpApp = ClasspathSpec(File(root, ":app.json"), ":app", "debug", "", "app.ap_",
            DumpPaths(classPath = app.classPath, projectClassPath = app.projectClassPath, compileClassPath = app.compileClassPath,
                rClassJars = app.rClassJars, resourceDirs = emptyList(), kmp = KmpPaths(moduleCompileClassPaths = mapOf(":feature:foryou" to ownCompile))))
        val lib = kmpApp.dependency(":feature:foryou")
        assertEquals(ownCompile + "/m2/compose-beta.jar" + appR, lib.compileClassPath)
        assertEquals(emptyList<String>(), lib.compileFill)
        assertEquals(":app", lib.derivedFrom)
        assertEquals(null, lib.argsFrom)
        val other = kmpApp.dependency(":core:designsystem")
        assertEquals(listOf(dsJar, "/m2/compose-beta.jar", appR), other.compileClassPath)
        assertEquals(":app", other.argsFrom)
    }

    @Test fun `덤프 JSON 의 필드를 그대로 싣고 compileClassPath 가 없으면 거절한다`() {
        val json = File(root, "foryou.json").apply {
            writeText(
                """{"project":":feature:foryou","variant":"demoDebug","namespace":"ns","resourceApkPath":"x.ap_",
                "classPath":["$libClasses","/m2/a.jar"],"projectClassPath":["$libClasses"],"compileClassPath":["/m2/a.jar"],
                "rClassJars":["$libR"],"resourceDirs":["/res"]}""",
            )
        }
        val s = ClasspathSpec.load(json)
        assertEquals(json, s.file)
        assertEquals(listOf(":feature:foryou", "demoDebug", "ns", "x.ap_"), listOf(s.project, s.variant, s.namespace, s.resourceApkPath))
        assertEquals(listOf(libClasses, "/m2/a.jar"), s.classPath)
        assertEquals(listOf(libClasses), s.projectClassPath)
        assertEquals(listOf("/m2/a.jar"), s.compileClassPath)
        assertEquals(listOf(libR), s.rClassJars)
        assertEquals(listOf("/res"), s.resourceDirs)
        assertEquals(listOf(libClasses), s.ownClassPath)
        assertEquals(listOf(null, 0, null), listOf(s.borrowedFrom, s.borrowedCount, s.derivedFrom))
        assertEquals(emptyList<String>(), s.compileFill)

        val rootPath = root.invariantSeparatorsPath
        val minimal = File(root, "min.json").apply { writeText("""{"project":":x","projectClassPath":["$rootPath/x/build/classes"],"compileClassPath":["/m2/a.jar"]}""") }
        val m = ClasspathSpec.load(minimal)
        assertEquals(listOf("debug", "", ""), listOf(m.variant, m.namespace, m.resourceApkPath))

        val old = File(root, "old.json").apply { writeText("""{"project":":x","projectClassPath":["$rootPath/x/build/classes"],"classPath":["/m2/a.jar"]}""") }
        assertTrue(runCatching { ClasspathSpec.load(old) }.exceptionOrNull()?.message.orEmpty().contains("compileClassPath가 없다"))
    }

    @Test fun `리소스를 빌린 덤프는 무엇을 얼마나 빌렸는지 싣고 컴파일은 자기 산출물로 한다`() {
        val other = spec(":app", listOf(appR, appClasses, "/m2/compose-beta.jar"), listOf(appR, appClasses), emptyList(), listOf(appR), apk = "app.ap_")
        val r = home.withResourcesFrom(other)
        assertEquals(":app", r.borrowedFrom)
        assertEquals(2, r.borrowedCount)
        assertEquals(listOf(libClasses, uiClasses, dsClasses, "/m2/compose-alpha.jar", appR, appClasses, "/m2/compose-beta.jar"), r.classPath)
        assertEquals(listOf(libClasses, uiClasses, dsClasses, appR, appClasses), r.projectClassPath)
        assertEquals(home.compileClassPath, r.compileClassPath)
        assertEquals(listOf(appR), r.rClassJars)
        assertEquals(home.ownClassPath, r.ownClassPath)
        assertEquals(null, r.derivedFrom)

        val nothing = spec(":app", listOf(appR), listOf(appR), emptyList(), listOf(appR), apk = "app.ap_")
        val n = home.withResourcesFrom(nothing)
        assertEquals(null, n.borrowedFrom)
        assertEquals(0, n.borrowedCount)
    }

    @Test fun `저장소 루트와 이름 앞부분만 같은 옆 디렉터리의 산출물은 저장소 모듈로 치지 않는다`() {
        val sibling = "${root.invariantSeparatorsPath}-other/lib/build/classes"
        val other = spec(":app", listOf(appR, appClasses, sibling), listOf(appR, appClasses, sibling), emptyList(), listOf(appR), apk = "app.ap_")
        val r = home.withResourcesFrom(other)
        assertEquals(listOf(libClasses, uiClasses, dsClasses, appR, appClasses), r.projectClassPath)
        assertEquals(listOf(":core:ui", ":core:designsystem", ":app"), r.projectModules)
        assertEquals(emptyList<String>(), other.projectModules)
    }

    @Test fun `그릴 덤프의 빌린 수는 앱 클래스패스면 모듈에 없는 앱 항목 전부다`() {
        val (onApp, _) = ClasspathSpec.forRender(home, app, overlay)
        assertEquals((app.classPath.toSet() - home.classPath.toSet()).size, onApp.borrowedCount)
        assertEquals(app.compileClassPath, onApp.compileClassPath)
        assertEquals(null, onApp.derivedFrom)
        val other = spec(":app", listOf(appR, appClasses, "/m2/compose-beta.jar"), listOf(appR, appClasses), emptyList(), listOf(appR), apk = "app.ap_")
        val (borrowing, _) = ClasspathSpec.forRender(home, other, overlay)
        assertEquals(home.withResourcesFrom(other).borrowedCount, borrowing.borrowedCount)
        val (alone, onAlone) = ClasspathSpec.forRender(home, null, overlay)
        assertFalse(onAlone)
        assertEquals(listOf(null, 0), listOf(alone.borrowedFrom, alone.borrowedCount))
        assertEquals(listOf(overlay.path) + home.classPath, alone.classPath)
    }

    @Test fun `끌어낸 의존 모듈은 출처 덤프의 경로와 리소스를 쓰고 namespace 는 비운다`() {
        val ds = app.dependency(":core:designsystem")
        assertEquals(listOf(":core:designsystem", "debug", "", "app.ap_"), listOf(ds.project, ds.variant, ds.namespace, ds.resourceApkPath))
        assertEquals(app.classPath, ds.classPath)
        assertEquals(app.projectClassPath, ds.projectClassPath)
        assertEquals(app.rClassJars, ds.rClassJars)
        assertEquals(app.file, ds.file)
        assertEquals(listOf(null, 0), listOf(ds.borrowedFrom, ds.borrowedCount))

        val withNs = File(root, "app-ns.json").apply {
            writeText(
                """{"project":":app","namespace":"demo.app","resourceApkPath":"app.ap_","classPath":["$appClasses","$dsJar"],
                "projectClassPath":["$appClasses","$dsJar"],"compileClassPath":["$dsJar"],"rClassJars":[]}""",
            )
        }
        assertEquals("", ClasspathSpec.load(withNs).dependency(":core:designsystem").namespace)
    }

    @Test fun `감시 그래프는 의존 먼저이고 렌더 모듈이 마지막이다`() {
        val g = WatchGraph.of(home, app)
        assertEquals(listOf(":core:designsystem", ":core:ui", ":feature:foryou"), g.nodes.map { it.path })
        assertEquals(listOf(BuildOutput(File(libClasses).path)), g.nodes.last().outputs)
        assertEquals(listOf(":core:designsystem"), g.builtBy(listOf(BuildOutput(File(dsJar).path))))
    }

    @Test fun `앱 렌더러의 감시 그래프는 앱이 담은 모듈 전부와 앱이다`() {
        File(root, "app/src/main/kotlin").mkdirs()
        val g = WatchGraph.ofApp(home, app)
        assertEquals(listOf(":core:designsystem", ":feature:foryou", ":app"), g.nodes.map { it.path })
        assertEquals(":feature:foryou", g.home)
        assertEquals(listOf(BuildOutput(File(appClasses).path)), g.node(":app")!!.outputs)
    }

    @Test fun `KMP 모듈은 덤프가 적은 Android 컴파일의 소스 세트를 감시한다`() {
        val shared = out("shared", "classes.jar")
        val common = File(root, "shared/src/commonMain/kotlin").apply { mkdirs() }
        val android = File(root, "shared/src/androidMain/kotlin").apply { mkdirs() }
        File(root, "shared/src/iosMain/kotlin").mkdirs()
        val json = File(root, "app-kmp.json").apply {
            writeText("""{"project":":app","variant":"debug","resourceApkPath":"app.ap_",
                "classPath":["$appR","$appClasses","$shared"],"projectClassPath":["$appR","$appClasses","$shared"],
                "compileClassPath":["/m2/c.jar"],"rClassJars":["$appR"],"resourceDirs":[],
                "kmpSourceRoots":{":shared":["${android.invariantSeparatorsPath}","${common.invariantSeparatorsPath}","${File(root, "shared/src/gone/kotlin").invariantSeparatorsPath}"]}}""")
        }
        val kmpApp = ClasspathSpec.load(json)
        val g = WatchGraph.ofApp(kmpApp, kmpApp)
        assertEquals(listOf(android.sourceRoot(), common.sourceRoot()), g.node(":shared")!!.sourceRoots)
        val (r, _) = ClasspathSpec.forRender(kmpApp.dependency(":shared"), kmpApp, overlay)
        assertEquals(kmpApp.kmpSourceRoots, r.kmpSourceRoots)
    }

    @Test fun `링크 경로로 적힌 소스 루트의 감시 그래프도 실제 경로의 파일을 품고 그 모듈이 갖는다`() {
        val shared = out("shared", "classes.jar")
        val real = File(root, "shared/src/commonMain/kotlin").apply { mkdirs() }
        val links = Files.createTempDirectory("prevue-spec-link").toFile()
        val link = Files.createSymbolicLink(File(links, "shared").toPath(), File(root, "shared").toPath()).toFile()
        try {
            val json = File(root, "app-link.json").apply {
                writeText("""{"project":":app","variant":"debug","resourceApkPath":"app.ap_",
                    "classPath":["$appR","$appClasses","$shared"],"projectClassPath":["$appR","$appClasses","$shared"],
                    "compileClassPath":["/m2/c.jar"],"rClassJars":["$appR"],"resourceDirs":[],
                    "kmpSourceRoots":{":shared":["${File(link, "src/commonMain/kotlin").invariantSeparatorsPath}"]}}""")
            }
            val g = WatchGraph.ofApp(ClasspathSpec.load(json), ClasspathSpec.load(json))
            val f = File(real, "a/Screen.kt")
            assertTrue(g.contains(f))
            assertEquals(":shared", g.ownerOf(f))
        } finally { link.delete(); links.deleteRecursively() }
    }

    @Test fun `덤프 JSON 의 moduleCompileClassPaths 를 읽어 KMP 모듈 컴파일에 쓴다`() {
        val shared = out("shared", "classes.jar")
        val json = File(root, "app-kmp-compile.json").apply {
            writeText("""{"project":":app","variant":"debug","resourceApkPath":"app.ap_",
                "classPath":["$appR","$appClasses","$shared"],"projectClassPath":["$appR","$appClasses","$shared"],
                "compileClassPath":["/m2/c.jar"],"rClassJars":["$appR"],"resourceDirs":[],
                "moduleCompileClassPaths":{":shared":["/m2/shared-only.jar"]}}""")
        }
        val kmpApp = ClasspathSpec.load(json)
        assertEquals(mapOf(":shared" to listOf("/m2/shared-only.jar")), kmpApp.moduleCompileClassPaths)
        assertEquals(listOf("/m2/shared-only.jar", "/m2/c.jar", appR), kmpApp.dependency(":shared").compileClassPath)
        val noField = File(root, "app-old.json").apply { writeText(json.readText().replace(Regex(",\\s*\"moduleCompileClassPaths\":\\{[^}]*\\}"), "")) }
        assertEquals(listOf("/m2/c.jar", appR), ClasspathSpec.load(noField).dependency(":shared").compileClassPath)
    }

    @Test fun `KMP 모듈 자신의 컴파일 클래스패스 뒤에 앱 것을 붙여 Compose 런타임 같은 빠진 jar를 메우고 빈 목록은 없는 것으로 본다`() {
        val nonCompose = listOf("/m2/koin-core.jar")
        val kmpApp = ClasspathSpec(File(root, ":app.json"), ":app", "debug", "", "app.ap_",
            DumpPaths(classPath = app.classPath, projectClassPath = app.projectClassPath, compileClassPath = listOf("/m2/compose-runtime.jar"),
                rClassJars = app.rClassJars, resourceDirs = emptyList(),
                kmp = KmpPaths(moduleCompileClassPaths = mapOf(":feature:foryou" to nonCompose, ":core:designsystem" to emptyList()))))
        assertEquals(nonCompose + "/m2/compose-runtime.jar" + appR, kmpApp.dependency(":feature:foryou").compileClassPath)
        val empty = kmpApp.dependency(":core:designsystem")
        assertEquals(listOf("/m2/compose-runtime.jar", appR), empty.compileClassPath)
        assertEquals(":app", empty.argsFrom)
    }

    @Test fun `선택한 변형의 모듈별 리소스 원본을 쓰고 경로 정보가 없는 덤프만 관례로 찾는다`() {
        val custom = File(root, "shared/src/main/res-common").apply { mkdirs() }
        val standard = File(root, "shared/src/main/res").apply { mkdirs() }
        val shared = out("shared", "classes.jar")
        val dump = File(root, "paths.json")
        fun load(extra: String): ClasspathSpec {
            dump.writeText("""{"project":":app","variant":"debug","resourceApkPath":"app.ap_",
                "classPath":["$appClasses","$shared"],"projectClassPath":["$appClasses","$shared"],
                "compileClassPath":["/m2/c.jar"]$extra}""")
            return ClasspathSpec.load(dump).dependency(":shared")
        }
        assertEquals(listOf(custom), load(""","moduleResourceRoots":{":shared":["$custom"]}""").resourceRoots)
        assertEquals(emptyList<File>(), load(""","moduleResourceRoots":{":shared":[]}""").resourceRoots)
        assertEquals(listOf(standard), load("").resourceRoots)
    }

    @Test fun `KMP 모듈의 res 와 매니페스트는 androidMain 에서도 찾고 앱의 에셋 디렉터리는 그릴 덤프까지 간다`() {
        val shared = out("shared", "classes.jar")
        val res = File(root, "shared/src/androidMain/res").apply { mkdirs() }
        val manifest = File(root, "shared/src/androidMain/AndroidManifest.xml").apply { writeText("<manifest/>") }
        val json = File(root, "app-assets.json").apply {
            writeText("""{"project":":app","variant":"debug","resourceApkPath":"app.ap_",
                "classPath":["$appR","$appClasses","$shared"],"projectClassPath":["$appR","$appClasses","$shared"],
                "compileClassPath":["/m2/c.jar"],"rClassJars":["$appR"],"resourceDirs":[],"assetsDirs":["/app/assets"],
                "kmpSourceRoots":{":shared":["${File(root, "shared/src/commonMain/kotlin").invariantSeparatorsPath}"]}}""")
        }
        val kmpApp = ClasspathSpec.load(json)
        val dep = kmpApp.dependency(":shared")
        assertEquals(listOf(res), dep.resourceRoots)
        assertEquals(listOf(manifest), dep.manifests)
        assertEquals(listOf("/app/assets"), ClasspathSpec.forRender(dep, kmpApp, overlay).first.assetsDirs)
        assertEquals(listOf("/app/assets"), home.withResourcesFrom(kmpApp).assetsDirs)
        assertEquals(emptyList<File>(), home.resourceRoots)
    }
    @Test fun `projectDir 을 옮긴 저장소는 덤프의 moduleDirs 로 모듈과 저장소 루트를 찾는다`() {
        val layout = mapOf(":" to root.invariantSeparatorsPath, ":app" to File(root, "src/app").invariantSeparatorsPath,
            ":widgets" to File(root, "src/core/design/widgets").invariantSeparatorsPath)
        val widgetsClasses = out("src/core/design/widgets", "classes", "widgets")
        val widgetsJar = out("src/core/design/widgets", "classes.jar")
        val remappedAppClasses = out("src/app", "classes", "app")
        File(root, "src/core/design/widgets/src/main/kotlin").mkdirs()
        File(root, "src/app/src/main/kotlin").mkdirs()
        fun remapped(project: String, cp: List<String>, compile: List<String>, apk: String = "") =
            ClasspathSpec(File(root, "$project.json"), project, "debug", "", apk,
                DumpPaths(classPath = cp, projectClassPath = cp, compileClassPath = compile, rClassJars = emptyList(), resourceDirs = emptyList(),
                    layout = RepoLayout(root.invariantSeparatorsPath, layout)))
        val widgets = remapped(":widgets", listOf(widgetsClasses), listOf("/m2/compose-ui.jar"))
        val remappedApp = remapped(":app", listOf(remappedAppClasses, widgetsJar), listOf(widgetsJar), apk = "app.ap_")

        assertEquals(root, widgets.repoRoot)
        assertEquals(File(root, "src/core/design/widgets"), widgets.moduleDir)
        assertEquals(listOf(":widgets"), remappedApp.projectModules)
        assertEquals(listOf(widgetsJar), remappedApp.dependency(":widgets").ownClassPath)

        val g = WatchGraph.ofApp(widgets, remappedApp)
        assertEquals(listOf(":widgets", ":app"), g.nodes.map { it.path })
        assertEquals(":widgets", g.ownerOf(File(root, "src/core/design/widgets/src/main/kotlin/Card.kt")))
    }
}
