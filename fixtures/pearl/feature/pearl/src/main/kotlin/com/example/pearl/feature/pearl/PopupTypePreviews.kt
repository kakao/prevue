package com.example.pearl.feature.pearl

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.Popup

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun FieldsInDialogPreview() {
    var open by remember { mutableStateOf(false) }
    var back by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    val memo = rememberTextFieldState()
    Column(Modifier.fillMaxSize().background(Color.White)) {
        BasicTextField(back, { back = it }, Modifier.fillMaxWidth().height(50.dp).background(Color.Cyan))
        Text("back <$back> name <$name> memo <${memo.text}>", Modifier.fillMaxWidth().height(50.dp).clickable { open = true })
    }
    if (open) Dialog({ open = false }) {
        Column(Modifier.width(200.dp).background(Color.Yellow)) {
            BasicTextField(name, { name = it }, Modifier.fillMaxWidth().height(50.dp).background(Color.Green))
            BasicTextField(memo, Modifier.fillMaxWidth().height(50.dp).background(Color.LightGray))
            Text("close", Modifier.fillMaxWidth().height(50.dp).clickable { open = false })
        }
    }
}

@Preview(widthDp = 300, heightDp = 400)
@Composable
fun SuggestionsUnderFieldPreview() {
    var city by remember { mutableStateOf("") }
    Box(Modifier.fillMaxSize().background(Color.White)) {
        Column {
            BasicTextField(city, { city = it }, Modifier.fillMaxWidth().height(50.dp).background(Color.Cyan))
            Text("city <$city>", Modifier.fillMaxWidth().height(50.dp))
        }
        if (city.isNotEmpty()) Popup(Alignment.BottomCenter) {
            Text("suggestion for $city", Modifier.width(200.dp).height(50.dp).background(Color.Yellow))
        }
    }
}
