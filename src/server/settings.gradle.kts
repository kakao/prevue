// 모듈 공통 설정(바이트코드 17 · 코루틴 판)은 build-logic 의 convention plugin 이 갖는다(D-140)
pluginManagement {
    includeBuild("build-logic")
}

rootProject.name = "prevue"

dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        // 렌더러·layoutlib은 Google Maven, 컴파일러는 Central. 사내 저장소는 쓰지 않는다.
        google()
        mavenCentral()
    }
}

// :api 와 :infra 는 :core 와 :json 에 의존한다. :app 은 서버 층과 독립 감시 클라이언트를 prevue.jar 로 묶고 :fake 는 테스트에서만 쓴다.
// 목록은 gradle.properties 의 prevue.layers 다. 테스트 · 린트는 Gradle 밖에서 그 파일을 읽으므로 -P · 홈 설정이 덮지 못하게 여기서도 파일을 직접 읽는다.
val layers = java.util.Properties().apply { settingsDir.resolve("gradle.properties").reader().use { load(it) } }
    .getProperty("prevue.layers").orEmpty().split(",").map { it.trim() }.filter { it.isNotEmpty() }
require(layers.isNotEmpty()) { "gradle.properties 에 prevue.layers 가 없다" }
include(layers.map { ":" + it.replace("/", ":") })
// 조립 · 테스트 · 설치 산출물. 루트는 빌드 파일만 갖는다(D-140) — installPrevue · test 는 태스크 이름으로 여기서 그대로 돈다.
include(":app", ":fake", ":watcher")
project(":watcher").projectDir = file("../clients/watcher")
