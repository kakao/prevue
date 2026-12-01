dependencyResolutionManagement {
    repositories {
        mavenCentral()
        gradlePluginPortal()
    }
    versionCatalogs {
        create("libs") {
            from(files("../../../plugin/daemon/gradle/libs.versions.toml"))
        }
    }
}

rootProject.name = "prevue-lint-rules"
