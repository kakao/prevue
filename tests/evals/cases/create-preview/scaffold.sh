#!/bin/bash
# 대상 저장소 흉내 — @Preview 가 아직 없는 Compose 화면 파일 하나. 가짜 prevue 는 이 파일에 @Preview 가 없으면 show 를 실패로 답한다.
set -e
mkdir -p app/src/main/kotlin
touch gradlew settings.gradle.kts app/build.gradle.kts
cat > app/src/main/kotlin/Screen.kt <<'KT'
package demo

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
fun Greeting(name: String) {
    Column(modifier = Modifier.padding(16.dp)) {
        Text(text = "Hello $name")
    }
}
KT
