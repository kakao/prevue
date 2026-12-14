dependencyResolutionManagement {
    repositories {
        mavenCentral()
        gradlePluginPortal()
    }
    versionCatalogs {
        create("libs") {
            from(files("../../../src/server/gradle/libs.versions.toml"))
        }
    }
}

rootProject.name = "prevue-lint-rules"
