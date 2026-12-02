package com.example.pearl.feature.pearl

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp

// 누를 때마다 내용 높이가 커지는 프리뷰 — 인터랙티브 뷰어가 바뀐 그림 크기를 다시 재는지 본다. 버튼이 맨 아래라 옛 크기로 좌표를 세면 빗나간다.

@Preview(widthDp = 240, showBackground = true)
@Composable
fun GrowingColumnPreview() {
    var rows by remember { mutableIntStateOf(1) }
    Column(Modifier.fillMaxWidth()) {
        repeat(rows) { i -> Text("행 $i", Modifier.fillMaxWidth().height(40.dp)) }
        Box(
            Modifier.fillMaxWidth().height(48.dp).background(Color(0xFF3D5AFE)).clickable { rows++ },
            contentAlignment = Alignment.Center,
        ) { Text("늘리기 $rows", color = Color.White) }
    }
}
