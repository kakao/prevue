import java.security.MessageDigest
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.kotlin.jvm)
}

group = "prevue"

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions.jvmTarget.set(JvmTarget.JVM_17)
}

val detektVersion = rootProject.extra["prevue.detektVersion"] as String

dependencies {
    compileOnly("dev.detekt:detekt-api:$detektVersion")
}

// detekt alpha.6이 Gradle 데몬 안에서 JAR 경로로 클래스 로더를 재사용한다.
tasks.jar {
    val kotlinVersion = libs.versions.kotlin.get()
    val ruleSources = fileTree("src/main")
    val buildScript = layout.projectDirectory.file("build.gradle.kts").asFile
    archiveFileName.set(providers.provider {
        val digest = MessageDigest.getInstance("SHA-256")
        digest.update("$detektVersion:$kotlinVersion".toByteArray())
        for (file in (ruleSources.files + buildScript).sorted()) {
            digest.update(file.relativeTo(projectDir).invariantSeparatorsPath.toByteArray())
            digest.update(0)
            digest.update(file.readBytes())
            digest.update(0)
        }
        "lint-rules-${digest.digest().toHexString()}.jar"
    })
}
