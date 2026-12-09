package com.example.pearl.feature.pearl

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.pearl.core.designsystem.PearlColors
import com.example.pearl.core.designsystem.PearlTheme
import com.example.pearl.core.designsystem.PearlType
import com.example.pearl.core.designsystem.colors
import com.example.pearl.core.designsystem.price
import com.example.pearl.core.model.Drink
import com.example.pearl.core.model.menu
import com.example.pearl.core.ui.CupWorld
import com.example.pearl.core.ui.drawCupScene
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class Counter { Compact, Shelf, Bar }

private val Wood = Color(0xFFD9B48F)
private val WoodEdge = Color(0xFFB98D63)
private val Board = Color(0xFF2F3B35)

private class CupMotion(val drink: Drink, val scope: CoroutineScope, val wake: () -> Unit) {
    val world = CupWorld(drink.id).settled(pearls = pearlLevels[2].second, ice = iceLevels[1].second)
    val place = Animatable(Rect.Zero, Rect.VectorConverter)
    val tilt = Animatable(0f)
    val wave = Animatable(0f)
    val phase = Animatable(0f)

    fun slosh(strength: Float) {
        world.stir()
        wake()
        scope.launch { tilt.snapTo(strength * 0.2f); tilt.animateTo(0f, spring(dampingRatio = 0.22f, stiffness = 70f)) }
        scope.launch { wave.snapTo(kotlin.math.abs(strength) * 6f); wave.animateTo(0f, spring(dampingRatio = 0.7f, stiffness = 30f)) }
        scope.launch { phase.animateTo(phase.value + 12f, tween(2000, easing = LinearOutSlowInEasing)) }
    }

    fun moveTo(target: Rect, first: Boolean) {
        scope.launch { if (first) place.snapTo(target) else place.animateTo(target, spring(0.8f, 320f)) }
    }
}

private fun cupIn(slot: Rect, height: Float): Rect {
    val w = height / 1.4f
    return Rect(slot.center.x - w / 2f, slot.bottom - height, slot.center.x + w / 2f, slot.bottom)
}

@Composable
fun CafeCounter(drinks: List<Drink> = menu.take(6)) {
    var selected by rememberSaveable { mutableIntStateOf(drinks[0].id) }
    val widthDp = LocalConfiguration.current.screenWidthDp
    val counter = when {
        widthDp >= 840 -> Counter.Bar
        widthDp >= 600 -> Counter.Shelf
        else -> Counter.Compact
    }
    val scope = rememberCoroutineScope()
    var awake by remember { mutableIntStateOf(0) }
    val cups = remember(drinks) { drinks.map { CupMotion(it, scope) { awake++ } } }
    val shelf = remember { Animatable(if (counter == Counter.Shelf) 1f else 0f) }
    val bar = remember { Animatable(if (counter == Counter.Bar) 1f else 0f) }
    var tick by remember { mutableIntStateOf(0) }
    var lastWidth by remember { mutableIntStateOf(widthDp) }
    var placed by remember { mutableIntStateOf(0) }
    fun choose(id: Int) {
        val hit = cups.first { it.drink.id == id }
        if (id == selected) { hit.slosh(0.8f); return }
        selected = id
        scope.launch { delay(260); hit.slosh(1.2f) }
    }

    LaunchedEffect(cups, awake) {
        var last = -1L
        while (cups.any { !it.world.asleep }) {
            withFrameNanos { now ->
                cups.forEach { it.world.advance(if (last < 0) 1f / 60f else (now - last) / 1e9f) }
                last = now
                tick++
            }
        }
    }
    LaunchedEffect(counter) {
        launch { shelf.animateTo(if (counter == Counter.Shelf) 1f else 0f, spring(CardDamping, CardStiffness)) }
        launch { bar.animateTo(if (counter == Counter.Bar) 1f else 0f, spring(CardDamping, CardStiffness)) }
    }
    LaunchedEffect(widthDp) {
        val delta = widthDp - lastWidth
        lastWidth = widthDp
        if (delta != 0) cups.forEach { it.slosh((delta / 240f).coerceIn(-1.6f, 1.6f)) }
    }

    BoxWithConstraints(Modifier.fillMaxSize().background(PearlColors.canvas)) {
        val density = LocalDensity.current
        val w = constraints.maxWidth.toFloat()
        val h = constraints.maxHeight.toFloat()
        val px = { dp: Float -> dp * density.density }
        val drink = drinks.first { it.id == selected }
        val rest = cups.filter { it.drink.id != selected }
        val hero = cups.first { it.drink.id == selected }
        val shelfY = h * 0.62f
        val backShelfY = h * 0.44f
        val counterTop = h * 0.8f

        val targets: Map<Int, Rect> = when (counter) {
            Counter.Compact -> {
                val heroH = minOf(h * 0.46f, (w - px(96f)) * 1.4f)
                val slotW = (w - px(48f)) / rest.size
                val smallH = minOf(slotW * 1.1f, px(120f))
                mapOf(hero.drink.id to cupIn(Rect(0f, 0f, w, px(120f) + heroH), heroH)) +
                    rest.mapIndexed { i, c -> c.drink.id to cupIn(Rect(px(24f) + i * slotW, 0f, px(24f) + (i + 1) * slotW, h - px(40f)), smallH) }
            }
            Counter.Shelf -> {
                val slotW = (w - px(64f)) / cups.size
                val cupH = minOf(slotW * 1.15f, h * 0.3f)
                cups.mapIndexed { i, c ->
                    val slot = Rect(px(32f) + i * slotW, 0f, px(32f) + (i + 1) * slotW, shelfY)
                    c.drink.id to if (c === hero) cupIn(slot.translate(0f, -px(44f)), cupH * 1.3f) else cupIn(slot, cupH)
                }.toMap()
            }
            Counter.Bar -> {
                val left = w * 0.3f
                val right = w * 0.64f
                val slotW = (right - left) / rest.size
                val cupH = minOf(slotW * 1.2f, h * 0.2f)
                val stationH = minOf(h * 0.5f, (w - right - px(48f)) * 1.4f)
                mapOf(hero.drink.id to cupIn(Rect(right, 0f, w - px(24f), counterTop + px(6f)), stationH)) +
                    rest.mapIndexed { i, c -> c.drink.id to cupIn(Rect(left + i * slotW, 0f, left + (i + 1) * slotW, backShelfY), cupH) }
            }
        }
        LaunchedEffect(targets) {
            val first = placed == 0
            cups.forEach { c -> c.moveTo(targets.getValue(c.drink.id), first) }
            placed++
        }

        Canvas(
            Modifier.fillMaxSize().pointerInput(cups) {
                detectTapGestures { at ->
                    cups.lastOrNull { (it.place.value.takeIf { r -> r.width > 0f } ?: targets.getValue(it.drink.id)).contains(at) }?.let { choose(it.drink.id) }
                }
            },
        ) {
            tick
            val s = shelf.value.coerceIn(0f, 1f)
            val b = bar.value.coerceIn(0f, 1f)
            if (s > 0f) {
                drawRoundRect(Wood.copy(alpha = s), Offset(px(16f), shelfY), Size(w - px(32f), px(14f)), CornerRadius(px(7f)))
                drawRoundRect(WoodEdge.copy(alpha = s), Offset(px(24f), shelfY + px(14f)), Size(w - px(48f), px(6f)), CornerRadius(px(3f)))
            }
            if (b > 0f) {
                val rise = (1f - b) * px(60f)
                drawRoundRect(Wood.copy(alpha = b), Offset(w * 0.28f, backShelfY), Size(w * 0.38f, px(12f)), CornerRadius(px(6f)))
                drawRect(Wood.copy(alpha = b), Offset(0f, counterTop + rise), Size(w, h - counterTop))
                drawRect(WoodEdge.copy(alpha = b), Offset(0f, counterTop + rise), Size(w, px(10f)))
                val pad = hero.place.value.takeIf { it.width > 0f } ?: targets.getValue(hero.drink.id)
                drawOval(Color.Black.copy(alpha = 0.10f * b), Offset(pad.left - px(12f), counterTop - px(4f)), Size(pad.width + px(24f), px(14f)))
            }
            for (c in cups.sortedBy { if (it === hero) 1 else 0 }) {
                val r = c.place.value.takeIf { it.width > 0f } ?: targets.getValue(c.drink.id)
                c.world.tilt = c.tilt.value
                c.world.wave = c.wave.value
                c.world.phase = c.phase.value
                translate(r.left, r.top) { drawCupScene(c.drink.colors, c.world, area = Size(r.width, r.height), lid = 0f) }
            }
        }

        Column(Modifier.padding(start = 24.dp, top = 24.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(stringResource(R.string.pearl_title), style = PearlType.title, color = PearlColors.ink)
            Text("${drink.name} · ${price(drink.cents)}", style = PearlType.body, color = PearlColors.subtle)
        }

        val boardW = with(density) { (w * 0.24f).toDp() }
        if (counter == Counter.Bar || bar.value > 0.01f) Column(
            Modifier
                .offset(x = 24.dp, y = 104.dp)
                .size(boardW, with(density) { (counterTop * 0.78f).toDp() })
                .graphicsLayer { alpha = bar.value.coerceIn(0f, 1f); translationX = (1f - bar.value) * -60.dp.toPx() }
                .clip(RoundedCornerShape(14.dp))
                .background(Board)
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Menu", style = PearlType.label, color = Color.White.copy(alpha = 0.6f))
            drinks.forEach { d ->
                val on = d.id == selected
                Box(Modifier.clip(RoundedCornerShape(8.dp)).clickable(enabled = counter == Counter.Bar) { choose(d.id) }.background(if (on) PearlColors.orange else Color.Transparent).padding(horizontal = 8.dp, vertical = 4.dp), contentAlignment = Alignment.CenterStart) {
                    Text(d.name, style = if (on) PearlType.label else PearlType.body, color = Color.White, maxLines = 1)
                }
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
fun CafeCounterPreview() = PearlTheme { CafeCounter() }
