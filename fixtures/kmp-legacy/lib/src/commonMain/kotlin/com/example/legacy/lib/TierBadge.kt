package com.example.legacy.lib

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.tooling.preview.Preview

expect fun tierName(): String

@Composable
fun TierBadge(tier: String, modifier: Modifier = Modifier) {
    BasicText(
        text = tier,
        modifier = modifier
            .background(Color(0xFF2E6B5E), RoundedCornerShape(12.dp))
            .padding(horizontal = 16.dp, vertical = 8.dp),
    )
}

@Preview(showBackground = true)
@Composable
fun TierBadgePreview() {
    TierBadge("paid")
}
