# 옛 모양 KMP 픽스처

옛 모양 KMP 라이브러리(`kotlin.multiplatform` + `com.android.library`)를 담은 작은 앱이다. Prevue 통합 테스트(`KmpLegacyIntegrationTest`)가 이 모양의 덤프 길을 본다 — 모듈 파일 warmup이 Kotlin 컴파일 태스크(`compile<V>KotlinAndroid`)를 찾는 것과, 앱 덤프가 앱이 실제로 고른 라이브러리 플레이버의 소스를 감시하는 것이다.

- **AGP 8이다.** AGP 9는 이 조합을 막고, 비켜 가는 `android.builtInKotlin=false` · `android.newDsl=false`는 빌드 전체에 걸려 [pearl-kmp](../pearl-kmp/README.md)(새 모양)에 함께 둘 수 없다. 버전은 `gradle/libs.versions.toml`에 고정한다.
- **플레이버가 앱과 다르다.** `:app`은 env(dev · prod), `:lib`는 tier(free · paid)이고 앱은 `missingDimensionStrategy`로 paid를 고른다. free가 먼저라 고른 변형을 읽지 못하면 첫 `*ebug`인 freeDebug로 떨어진다.
- pearl의 규칙을 따른다 — 독립 Gradle 프로젝트, 공개 Maven만, 그림 · 글꼴 파일 없음. iOS 타깃은 두지 않는다.
