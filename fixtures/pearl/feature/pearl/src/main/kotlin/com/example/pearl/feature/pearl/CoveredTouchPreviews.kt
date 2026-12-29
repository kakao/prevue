package com.example.pearl.feature.pearl

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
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

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun PlacedPopupPreview() {
    var upper by remember { mutableIntStateOf(0) }
    var lower by remember { mutableIntStateOf(0) }
    var placed by remember { mutableIntStateOf(0) }
    Box(Modifier.fillMaxSize().background(Color.White)) {
        Column {
            Text("upper $upper placed $placed", Modifier.fillMaxWidth().height(200.dp).clickable { upper++ })
            Text("lower $lower", Modifier.fillMaxWidth().height(200.dp).clickable { lower++ })
        }
        Popup(Alignment.BottomCenter) {
            Text("placed", Modifier.width(200.dp).height(120.dp).background(Color.Yellow).clickable { placed++ })
        }
    }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun HintPopupPreview() {
    var beneath by remember { mutableIntStateOf(0) }
    Box(Modifier.fillMaxSize().background(Color.White)) {
        Text("beneath $beneath", Modifier.fillMaxSize().clickable { beneath++ })
        Popup(Alignment.Center) {
            Text("hint", Modifier.width(200.dp).height(120.dp).background(Color.Yellow))
        }
    }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun CoveredByDialogPreview() {
    var open by remember { mutableStateOf(true) }
    var outside by remember { mutableIntStateOf(0) }
    var confirmed by remember { mutableIntStateOf(0) }
    Column(Modifier.fillMaxSize().background(Color.White)) {
        Text("outside $outside confirmed $confirmed open $open", Modifier.fillMaxWidth().height(40.dp).clickable { outside++ })
    }
    if (open) AlertDialog(
        onDismissRequest = { open = false },
        confirmButton = { TextButton({ confirmed++ }) { Text("confirm") } },
        text = { Text("dialog body") },
    )
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun CoveredByMenuPreview() {
    var open by remember { mutableStateOf(true) }
    var picked by remember { mutableIntStateOf(0) }
    var far by remember { mutableIntStateOf(0) }
    Column(Modifier.fillMaxSize().background(Color.White)) {
        Box(Modifier.height(60.dp)) {
            Text("picked $picked open $open")
            DropdownMenu(open, { open = false }) {
                DropdownMenuItem({ Text("first") }, { picked = 1 })
                DropdownMenuItem({ Text("second") }, { picked = 2 })
            }
        }
        Text("far $far", Modifier.fillMaxWidth().height(320.dp).clickable { far++ })
    }
}
