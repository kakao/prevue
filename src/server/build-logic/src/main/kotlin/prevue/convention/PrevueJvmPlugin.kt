package prevue.convention

import org.gradle.api.Plugin
import org.gradle.api.Project
import org.gradle.api.tasks.compile.JavaCompile
import org.gradle.jvm.toolchain.JavaLanguageVersion
import org.gradle.jvm.toolchain.JavaToolchainService
import org.jetbrains.kotlin.gradle.dsl.KotlinJvmProjectExtension
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.tasks.KotlinCompile

private const val BYTECODE = 17

class PrevueJvmPlugin : Plugin<Project> {
    override fun apply(target: Project) {
        target.pluginManager.apply("org.jetbrains.kotlin.jvm")
        if (target.path in setOf(":outbound", ":inbound:http", ":json")) target.extensions.getByType(KotlinJvmProjectExtension::class.java).explicitApi()
        val bakeJavac = target.providers.gradleProperty("prevue.bakeJavac").orNull?.toInt()
        target.tasks.withType(JavaCompile::class.java).configureEach {
            it.options.release.set(BYTECODE)
            if (bakeJavac != null) {
                it.javaCompiler.set(target.extensions.getByType(JavaToolchainService::class.java).compilerFor { spec ->
                    spec.languageVersion.set(JavaLanguageVersion.of(bakeJavac))
                })
            }
        }
        target.tasks.withType(KotlinCompile::class.java).configureEach {
            it.compilerOptions.jvmTarget.set(JvmTarget.fromTarget(BYTECODE.toString()))
            it.compilerOptions.freeCompilerArgs.add("-Xjdk-release=$BYTECODE")
        }
    }
}
