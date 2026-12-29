plugins {
    id("prevue.metro")
}

dependencies {
    compileOnly(project(path = ":core", configuration = "apiSurface"))
    runtimeOnly(project(":core"))
    implementation(project(":json"))
    implementation(libs.jna)
}

tasks.named<Test>("test") {
    systemProperty("prevue.contract.update", providers.gradleProperty("contractUpdate").getOrElse("false"))
    inputs.dir("help").withPathSensitivity(PathSensitivity.RELATIVE).withPropertyName("commandHelpBodies")
    inputs.files("../../contract/commands.json", fileTree("../../clients/cli/help") { include("*.txt") })
        .withPathSensitivity(PathSensitivity.RELATIVE).withPropertyName("commandContract")
}
