plugins {
    id("prevue.metro")
}

dependencies {
    compileOnly(project(path = ":core", configuration = "apiSurface"))
    runtimeOnly(project(":core"))
    implementation(project(":json"))
}
