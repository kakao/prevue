package com.example.pearl.feature.pearl

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.pearl.core.designsystem.PearlColors
import com.example.pearl.core.designsystem.PearlTheme
import com.example.pearl.core.designsystem.PearlType
import com.example.pearl.core.designsystem.colors
import com.example.pearl.core.designsystem.price
import com.example.pearl.core.model.Drink
import com.example.pearl.core.model.menu
import com.example.pearl.core.ui.Cup

private data class MockOrder(val drink: Drink, val date: String, val options: String, val status: String, val live: Boolean)

private val mockOrders = listOf(
    MockOrder(menu[0], "Today · 9:41", "M · 50% · Pearls", "Preparing", true),
    MockOrder(menu[4], "Dec 16 · 14:20", "L · 30% · Jelly", "Picked up", false),
    MockOrder(menu[2], "Dec 12 · 08:05", "M · 0% · No topping", "Picked up", false),
    MockOrder(menu[5], "Dec 9 · 17:32", "S · 70% · Pearls", "Picked up", false),
)

@Composable
private fun MockChip(text: String, selected: Boolean) {
    Box(
        Modifier.clip(RoundedCornerShape(20.dp)).background(if (selected) PearlColors.ink else PearlColors.sheet)
            .padding(horizontal = 16.dp, vertical = 8.dp),
    ) {
        Text(text, style = PearlType.nav, color = if (selected) Color.White else PearlColors.subtle)
    }
}

@Composable
private fun MockOrderCard(order: MockOrder) {
    val c = order.drink.colors
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(PearlColors.sheet).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(order.date, style = PearlType.meta, color = PearlColors.subtle, modifier = Modifier.weight(1f))
            Box(
                Modifier.clip(RoundedCornerShape(10.dp)).background(if (order.live) PearlColors.orangeSoft else PearlColors.muted)
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            ) {
                Text(order.status, style = PearlType.meta, color = if (order.live) PearlColors.orangeInk else PearlColors.forest)
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(56.dp, 64.dp).clip(RoundedCornerShape(14.dp)).background(c.card), contentAlignment = Alignment.Center) {
                Cup(c, Modifier.size(34.dp, 48.dp))
            }
            Column(Modifier.weight(1f).padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(order.drink.name, style = PearlType.card, color = PearlColors.ink, maxLines = 1)
                Text(order.options, style = PearlType.meta, color = PearlColors.subtle)
            }
            Text(price(order.drink.cents), style = PearlType.label, color = PearlColors.ink)
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(PearlColors.line))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(PearlColors.muted).padding(vertical = 10.dp),
                contentAlignment = Alignment.Center,
            ) { Text("Receipt", style = PearlType.label, color = PearlColors.ink) }
            Box(
                Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(PearlColors.orange).padding(vertical = 10.dp),
                contentAlignment = Alignment.Center,
            ) { Text("Reorder", style = PearlType.label, color = Color.White) }
        }
    }
}

@Composable
private fun MockOrderHistory() {
    Column(
        Modifier.fillMaxSize().background(PearlColors.canvas).padding(start = 24.dp, end = 24.dp, top = 40.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("Order history", style = PearlType.title.copy(fontSize = 28.sp, lineHeight = 36.sp), color = PearlColors.ink)
            Text("4 orders this month", style = PearlType.body, color = PearlColors.subtle)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MockChip("All", true)
            MockChip("Preparing", false)
            MockChip("Picked up", false)
        }
        mockOrders.take(3).forEach { MockOrderCard(it) }
    }
}

@Preview(showBackground = true, widthDp = 360, heightDp = 780)
@Composable
fun OrderHistoryMockPreview() = PearlTheme { MockOrderHistory() }
