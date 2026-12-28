#!/bin/bash
set -e
mkdir -p app/src/main/kotlin
touch settings.gradle.kts
printf "%s\n" "@Preview @Composable fun GreetingPreview() {}" > app/src/main/kotlin/Screen.kt
