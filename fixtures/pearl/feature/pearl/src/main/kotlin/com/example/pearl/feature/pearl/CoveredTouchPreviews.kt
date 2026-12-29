package com.example.pearl.feature.pearl

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun CoveredTouchPreview() {
    var tinted by remember { mutableIntStateOf(0) }
    var label by remember { mutableIntStateOf(0) }
    var below by remember { mutableIntStateOf(0) }
    var above by remember { mutableIntStateOf(0) }
    Column(Modifier.background(Color.White)) {
        Box(Modifier.fillMaxWidth().height(100.dp)) {
            Text("tinted $tinted", Modifier.matchParentSize().clickable { tinted++ })
            Box(Modifier.matchParentSize().background(Color.Blue.copy(alpha = 0.2f)))
        }
        Box(Modifier.fillMaxWidth().height(100.dp).clickable { label++ }) {
            Text("label $label", Modifier.padding(16.dp))
        }
        Box(Modifier.fillMaxWidth().height(100.dp)) {
            Text("below $below", Modifier.matchParentSize().clickable { below++ })
            Text("above $above", Modifier.matchParentSize().clickable { above++ })
        }
    }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun CoveredByPopupPreview() {
    var under by remember { mutableIntStateOf(0) }
    var popup by remember { mutableIntStateOf(0) }
    var clear by remember { mutableIntStateOf(0) }
    Column(Modifier.background(Color.White)) {
        Text("under $under", Modifier.fillMaxWidth().height(100.dp).clickable { under++ })
        Text("clear $clear popup $popup", Modifier.fillMaxWidth().height(100.dp).clickable { clear++ })
    }
    Popup {
        Text("popup", Modifier.width(300.dp).height(100.dp).background(Color.Yellow).clickable { popup++ })
    }
}
