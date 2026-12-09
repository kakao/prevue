package com.example.pearl.feature.pearl

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview

@Preview(widthDp = 360, heightDp = 200, showBackground = true)
@Composable
fun RestlessBarPreview() {
    val progress by rememberInfiniteTransition(label = "restless")
        .animateFloat(0f, 1f, infiniteRepeatable(tween(1200, easing = LinearEasing), RepeatMode.Reverse), label = "progress")
    Box(Modifier.fillMaxSize().background(Color.LightGray)) {
        Box(Modifier.fillMaxHeight().fillMaxWidth(progress).background(Color(0xFF3D5AFE)))
    }
}
