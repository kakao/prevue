import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.dsl.KotlinVersion

plugins {
    alias(libs.plugins.kotlin.jvm)
    `java-gradle-plugin`
}

// Gradle 을 돌리는 JDK 와 무관하게 굽는다 — 이 jar 는 Gradle 의 JVM 에 올라간다
tasks.withType<JavaCompile>().configureEach {
    options.release = 17
}
kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
        freeCompilerArgs.add("-Xjdk-release=17")
        // 컴파일은 우리 Kotlin 의 stdlib 으로 하지만 실행은 Gradle 내장 stdlib 위다 — 그 판에 없는 API 를 쓰면 실행 때가 아니라 여기서 막는다
        apiVersion.set(KotlinVersion.fromVersion(embeddedKotlinVersion.split('.').take(2).joinToString(".")))
    }
}

dependencies {
    compileOnly(libs.kotlin.gradlePlugin)
}

gradlePlugin {
    plugins {
        register("prevueJvm") {
            id = "prevue.jvm"
            implementationClass = "prevue.convention.PrevueJvmPlugin"
        }
        register("prevueCoroutines") {
            id = "prevue.coroutines"
            implementationClass = "prevue.convention.PrevueCoroutinesPlugin"
        }
        register("prevueMetro") {
            id = "prevue.metro"
            implementationClass = "prevue.convention.PrevueMetroPlugin"
        }
    }
}
