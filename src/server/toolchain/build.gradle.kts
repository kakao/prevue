import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.time.Duration

val listing = file(providers.gradleProperty("coordinates").getOrElse("coordinates.txt"))
val rows = listing.readLines().filter { it.isNotBlank() }.map { it.split('\t') }
val dirs = rows.filter { it[0] == "dir" }.associate { it[1] to it[2] }
val kinds = listOf("lib", "compiler", "layoutlib-dist", "layoutlib-resources")
val expected = kinds.associateWith { kind -> rows.filter { it[0] == kind }.map { it[2] } }

kinds.forEach { kind ->
    configurations.create(kind) {
        isCanBeConsumed = false
        isCanBeResolved = true
        isTransitive = false
        attributes {
            attribute(Usage.USAGE_ATTRIBUTE, objects.named(Usage.JAVA_RUNTIME))
            attribute(Category.CATEGORY_ATTRIBUTE, objects.named(Category.LIBRARY))
            attribute(LibraryElements.LIBRARY_ELEMENTS_ATTRIBUTE, objects.named(LibraryElements.JAR))
            attribute(Bundling.BUNDLING_ATTRIBUTE, objects.named(Bundling.EXTERNAL))
            attribute(TargetJvmEnvironment.TARGET_JVM_ENVIRONMENT_ATTRIBUTE, objects.named(TargetJvmEnvironment.STANDARD_JVM))
        }
    }
}
dependencies {
    rows.filter { it[0] in kinds }.forEach { add(it[0], it[1]) }
}

val home = File(System.getenv("HOME") ?: System.getProperty("user.home"))
val tempPrefix = ".prevue-"
val staleTempMillis = Duration.ofHours(1).toMillis()

fun resolved(kind: String): Set<File> {
    val files = configurations.getByName(kind).files
    val names = files.map { it.name }.sorted()
    require(names == expected.getValue(kind).sorted()) { "$listing 의 $kind 와 받은 파일이 다르다: 받은 것 $names" }
    return files
}

fun libKey(names: List<String>): String = ".prevue/toolchain/lib-" + MessageDigest.getInstance("SHA-256")
    .digest(names.sorted().joinToString("\n").toByteArray()).take(4).joinToString("") { "%02x".format(it) }

fun sameContent(details: FileCopyDetails, dest: File): Boolean {
    if (!dest.isFile || dest.length() != details.size) return false
    details.open().use { a ->
        dest.inputStream().use { b ->
            while (true) {
                val x = a.readNBytes(1 shl 16)
                if (!x.contentEquals(b.readNBytes(1 shl 16))) return false
                if (x.isEmpty()) return true
            }
        }
    }
}

fun Copy.publishInPlaceSafely(rel: String) {
    val target = File(home, rel)
    into(target)
    val published = mutableSetOf<String>()
    eachFile {
        val dest = File(target, path)
        published += path
        if (!sameContent(this, dest)) {
            dest.parentFile.mkdirs()
            val tmp = File.createTempFile(tempPrefix, ".part", dest.parentFile)
            copyTo(tmp)
            Files.move(tmp.toPath(), dest.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        }
        exclude()
    }
    doLast {
        val now = System.currentTimeMillis()
        target.walkBottomUp().filter { it != target }.forEach { f ->
            val path = f.relativeTo(target).invariantSeparatorsPath
            when {
                f.isDirectory -> if (f.list().isNullOrEmpty()) f.delete()
                path in published -> Unit
                f.name.startsWith(tempPrefix) && now - f.lastModified() < staleTempMillis -> Unit
                else -> f.delete()
            }
        }
    }
}

val syncRuntimeLibs = tasks.register<Copy>("syncRuntimeLibs") {
    val rel = dirs.getValue("lib")
    require(rel == libKey(expected.getValue("lib"))) { "$listing 의 lib 자리($rel)가 jar 이름들의 키와 다르다" }
    from(resolved("lib"))
    publishInPlaceSafely(rel)
}

val syncCompilerJars = tasks.register<Copy>("syncCompilerJars") {
    from(resolved("compiler"))
    publishInPlaceSafely(dirs.getValue("compiler"))
}

val assembleLayoutlibData = tasks.register<Copy>("assembleLayoutlibData") {
    val resources = resolved("layoutlib-resources").single()
    from(zipTree(resolved("layoutlib-dist").single()))
    from(resources) { into("data") }
    rename { name -> if (name == resources.name) "framework_res.jar" else null }
    publishInPlaceSafely(dirs.getValue("layoutlib"))
}

tasks.register("syncToolchain") {
    dependsOn(syncRuntimeLibs, syncCompilerJars, assembleLayoutlibData)
}
