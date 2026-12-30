// Kotlin 플러그인은 build-logic 이 컴파일 때 본 판과 같은 것을, Metro 플러그인(build-logic 은 id 로만 적용한다 · Gradle 이 JDK 21+ 여야 풀린다)은 그 판을 여기서 모든 모듈의 클래스패스에 올린다.
plugins {
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.metro) apply false
}

val serverSources = subprojects.filter { it.path != ":fake" }.map { it.file("src/main/kotlin") }
val catalog = libs
subprojects {
    pluginManager.withPlugin("org.jetbrains.kotlin.jvm") {
        if (path !in setOf(":fake", ":json", ":inbound:watcher")) dependencies.add("testImplementation", project(":fake"))
        if (path in setOf(":core", ":inbound:http", ":app")) {
            tasks.named<Test>("test") {
                systemProperty("prevue.server.root", rootDir)
                inputs.file(rootProject.file("gradle.properties")).withPathSensitivity(PathSensitivity.RELATIVE)
                inputs.files(serverSources).withPathSensitivity(PathSensitivity.RELATIVE).withPropertyName("serverSources")
            }
        }
        if (path != ":app") {
            dependencies.add("testImplementation", catalog.junit.jupiter.api)
            dependencies.add("testRuntimeOnly", catalog.junit.jupiter.engine)
            dependencies.add("testRuntimeOnly", catalog.junit.platform.launcher)
            val coroutinesScope = if (path == ":outbound") "testCompileOnly" else "testImplementation"
            dependencies.add(coroutinesScope, catalog.kotlinx.coroutines.renderer)
            dependencies.add("testImplementation", catalog.kotlinx.coroutines.test.get().toString()) { isTransitive = false }
            dependencies.add("testImplementation", catalog.turbine.get().toString()) { isTransitive = false }
            tasks.withType<Test>().configureEach {
                useJUnitPlatform()
                testLogging {
                    events("failed")
                    exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
                }
            }
        }
    }
}
