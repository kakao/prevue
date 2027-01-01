package com.example.pearl.feature.pearl

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.Popup

@Composable
private fun BackRows() {
    LazyColumn(Modifier.fillMaxSize().background(Color.White)) {
        items(40) { row -> Text("back $row", Modifier.fillMaxWidth().height(48.dp)) }
    }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun ListInDialogPreview() {
    BackRows()
    Dialog({}) {
        Column(Modifier.width(200.dp).background(Color.Yellow)) {
            Text("pick a city", Modifier.height(40.dp))
            LazyColumn(Modifier.fillMaxWidth().height(240.dp)) {
                items(40) { row -> Text("city $row", Modifier.fillMaxWidth().height(48.dp)) }
            }
        }
    }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun LongMenuPreview() {
    BackRows()
    DropdownMenu(true, {}) {
        repeat(30) { DropdownMenuItem({ Text("choice $it") }, {}) }
    }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun NoticeOverListPreview() {
    Box {
        BackRows()
        Popup(Alignment.TopCenter) {
            Text("notice", Modifier.width(120.dp).height(40.dp).background(Color.Yellow))
        }
    }
}

@Composable
private fun TownPicker() {
    var picked by remember { mutableIntStateOf(-1) }
    Column(Modifier.width(200.dp).background(Color.Yellow)) {
        Text("picked $picked", Modifier.height(40.dp))
        LazyColumn(Modifier.fillMaxWidth().height(240.dp)) {
            items(40) { row -> Text("town $row", Modifier.fillMaxWidth().height(48.dp).clickable { picked = row }) }
        }
    }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun PickInDialogPreview() {
    BackRows()
    Dialog({}) { TownPicker() }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun PickInWrappedDialogPreview() {
    BackRows()
    Dialog({}) { BoxWithConstraints { TownPicker() } }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun PickInPopupPreview() {
    BackRows()
    Popup(Alignment.Center) { TownPicker() }
}
