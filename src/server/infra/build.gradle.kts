plugins {
    id("prevue.metro")
}

dependencies {
    api(project(":core"))
    implementation(project(":json"))
    // 렌더러 jar 안의 옛 kotlin-reflect 보다 앞에 둔다 — :app 의 같은 줄과 같은 이유다.
    implementation(libs.kotlin.reflect)
    implementation(libs.renderer)
    implementation(libs.layoutlib)
}
