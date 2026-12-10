package com.example.pearl.feature.pearl

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionLayout
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.animateBounds
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.pearl.core.designsystem.PearlButton
import com.example.pearl.core.designsystem.PearlChip
import com.example.pearl.core.designsystem.PearlColors
import com.example.pearl.core.designsystem.PearlTheme
import com.example.pearl.core.designsystem.PearlType
import com.example.pearl.core.designsystem.colors
import com.example.pearl.core.designsystem.label
import com.example.pearl.core.designsystem.pressable
import com.example.pearl.core.designsystem.price
import com.example.pearl.core.model.Drink
import com.example.pearl.core.model.menu
import com.example.pearl.core.ui.BagButton
import com.example.pearl.core.ui.BodyKind
import com.example.pearl.core.ui.CupWorld
import com.example.pearl.core.ui.drawCupScene
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import com.example.pearl.core.designsystem.R as DS

private enum class Counter { Compact, Grid, Kiosk }

private val cupSizes = listOf("S" to 0.86f, "M" to 1f, "L" to 1.12f)
private const val LargeCents = 70
private val Tile = RoundedCornerShape(18.dp)

private data class Choice(val size: Int = 1, val ice: Int = 1, val pearls: Int = 2)

private class Line(val drink: Drink, val size: Int) {
    val cents: Int get() = drink.cents + if (size == 2) LargeCents else 0
}

private class CupMotion(val drink: Drink, val scope: CoroutineScope, val wake: () -> Unit) {
    val world = CupWorld(drink.id).settled(pearls = pearlLevels[2].second, ice = iceLevels[1].second)
    val place = Animatable(Rect.Zero, Rect.VectorConverter)
    val scale = Animatable(1f)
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

    val alpha = Animatable(1f)
    var pendingFly = false
    var pendingAppear = false
    private var flyJob: Job? = null

    fun fly(target: Rect) {
        scope.launch { alpha.animateTo(1f, tween(120)) }
        flyJob?.cancel()
        flyJob = scope.launch { if (place.value.width <= 0f) place.snapTo(target) else place.animateTo(target, spring(0.8f, 320f)) }
    }

    fun appear(target: Rect, leaving: Boolean) {
        flyJob?.cancel()
        scope.launch {
            if (place.value.width > 0f) {
                if (leaving) alpha.animateTo(0f, tween(120)) else alpha.snapTo(0f)
                place.snapTo(target)
                alpha.animateTo(1f, tween(220))
            } else place.snapTo(target)
        }
    }

    fun follow(target: Rect) {
        if (flyJob?.isActive == true) return
        scope.launch {
            if (alpha.value < 1f) alpha.snapTo(1f)
            place.snapTo(target)
        }
    }

    fun drawn(slot: Rect?): Rect = place.value.takeIf { it.width > 0f } ?: slot ?: Rect.Zero
}

private fun cupIn(slot: Rect, scale: Float = 1f): Rect {
    val h = minOf(slot.height / 1.08f, slot.width * 1.4f) * scale
    val w = h / 1.4f
    return Rect(slot.center.x - w / 2f, slot.bottom - h, slot.center.x + w / 2f, slot.bottom)
}

private class Cafe(val drinks: List<Drink>, val scope: CoroutineScope, wake: () -> Unit) {
    val cups = drinks.map { CupMotion(it, scope, wake) }
    val choices = mutableStateMapOf<Int, Choice>()
    val bag = mutableStateListOf<Line>()
    val slots = mutableStateMapOf<Int, Rect>()
    var bagSpot by mutableStateOf(Rect.Zero)
    var origin by mutableStateOf(Rect.Zero)
    var selected by mutableIntStateOf(drinks[0].id)
    var previous = -1
    val info = Animatable(1f)
    var flying by mutableStateOf<Pair<CupMotion, Rect>?>(null)
    val flight = Animatable(0f)
    val bounce = Animatable(1f)

    val hero: CupMotion get() = cups.first { it.drink.id == selected }
    fun choice(id: Int = selected) = choices[id] ?: Choice()

    fun slot(id: Int, active: Boolean = true): Modifier =
        if (active) Modifier.onGloballyPositioned { slots[id] = it.boundsInRoot().translate(-origin.topLeft) } else Modifier
    fun bagTarget(active: Boolean = true): Modifier =
        if (active) Modifier.onGloballyPositioned { bagSpot = it.boundsInRoot().translate(-origin.topLeft) } else Modifier

    fun choose(id: Int, moveCup: Boolean = true) {
        val cup = cups.first { it.drink.id == id }
        if (id == selected) { cup.slosh(0.8f); return }
        val left = selected
        previous = left
        cups.forEach {
            it.pendingFly = false
            it.pendingAppear = false
        }
        if (moveCup) {
            cups.first { it.drink.id == left }.pendingAppear = true
            cup.pendingFly = true
        }
        selected = id
        scope.launch { delay(400); if (previous == left) previous = -1 }
        scope.launch { info.snapTo(0f); delay(120); info.animateTo(1f, tween(240)) }
        scope.launch { delay(260); cup.slosh(1.2f) }
    }

    fun size(i: Int) {
        val now = choice()
        if (now.size == i) return
        choices[selected] = now.copy(size = i)
        val cup = hero
        scope.launch { cup.scale.animateTo(cupSizes[i].second, spring(dampingRatio = 0.32f, stiffness = 260f)) }
        cup.slosh(if (i > now.size) 0.9f else -0.7f)
    }

    fun ice(i: Int) {
        choices[selected] = choice().copy(ice = i)
        refill(BodyKind.ICE, iceLevels[i].second)
    }

    fun pearls(i: Int) {
        choices[selected] = choice().copy(pearls = i)
        refill(BodyKind.PEARL, pearlLevels[i].second)
    }

    private fun refill(kind: BodyKind, n: Int) {
        val cup = hero
        val now = cup.world.count(kind)
        if (n > now) cup.world.add(kind, n - now) else cup.world.remove(kind, now - n)
        cup.slosh(0.4f)
    }

    fun add() {
        val cup = hero
        val line = Line(cup.drink, choice().size)
        val mine = cup to cup.drawn(slots[cup.drink.id])
        scope.launch {
            try {
                flying = mine
                flight.snapTo(0f)
                flight.animateTo(1f, tween(620, easing = FastOutSlowInEasing))
            } finally {
                if (flying === mine) flying = null
                bag += line
            }
            bounce.snapTo(1.45f)
            bounce.animateTo(1f, spring(dampingRatio = 0.3f, stiffness = 420f))
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun CafeCounter(drinks: List<Drink> = menu.take(6)) {
    var kept by rememberSaveable { mutableIntStateOf(drinks[0].id) }
    val config = LocalConfiguration.current
    val widthDp = config.screenWidthDp
    val heightDp = config.screenHeightDp
    val counter = when {
        widthDp >= 840 -> Counter.Kiosk
        widthDp >= 600 -> Counter.Grid
        else -> Counter.Compact
    }
    val scope = rememberCoroutineScope()
    var awake by remember { mutableIntStateOf(0) }
    var tick by remember { mutableIntStateOf(0) }
    val cafe = remember(drinks) { Cafe(drinks, scope) { awake++ }.also { it.selected = kept } }
    kept = cafe.selected
    var lastWidth by remember { mutableIntStateOf(widthDp) }
    var lastHeight by remember { mutableIntStateOf(heightDp) }

    LaunchedEffect(cafe, awake) {
        var last = -1L
        while (cafe.cups.any { !it.world.asleep }) {
            withFrameNanos { now ->
                cafe.cups.forEach { it.world.advance(if (last < 0) 1f / 60f else (now - last) / 1e9f) }
                last = now
                tick++
            }
        }
    }
    LaunchedEffect(widthDp, heightDp) {
        val dw = widthDp - lastWidth
        val dh = heightDp - lastHeight
        lastWidth = widthDp
        lastHeight = heightDp
        val delta = if (kotlin.math.abs(dw) >= kotlin.math.abs(dh)) dw else dh
        if (delta != 0) cafe.cups.forEach { it.slosh((delta / 240f).coerceIn(-1.6f, 1.6f)) }
    }
    cafe.cups.forEach { cup ->
        key(cup.drink.id) {
            val target = cafe.slots[cup.drink.id]
            LaunchedEffect(target) {
                target?.let {
                    when {
                        cup.pendingFly -> {
                            cup.pendingFly = false
                            cup.fly(it)
                        }
                        cup.pendingAppear -> {
                            cup.pendingAppear = false
                            val leaving = cup.drink.id == cafe.previous
                            if (leaving) cafe.previous = -1
                            cup.appear(it, leaving)
                        }
                        else -> cup.follow(it)
                    }
                }
            }
        }
    }

    Box(Modifier.fillMaxSize().background(PearlColors.canvas).safeDrawingPadding().onGloballyPositioned { cafe.origin = it.boundsInRoot() }) {
        SharedTransitionLayout(Modifier.fillMaxSize()) {
            AnimatedContent(
                targetState = counter,
                transitionSpec = { fadeIn(tween(220)) togetherWith fadeOut(tween(180)) },
                label = "counter",
            ) { mode ->
                val active = mode == counter
                when (mode) {
                    Counter.Compact -> ProductPage(cafe, this@SharedTransitionLayout, this@AnimatedContent, active)
                    Counter.Grid -> GridPage(cafe, this@SharedTransitionLayout, this@AnimatedContent, active)
                    Counter.Kiosk -> KioskPage(cafe, this@SharedTransitionLayout, this@AnimatedContent, active)
                }
            }
        }
        Canvas(Modifier.fillMaxSize()) {
            tick
            val hero = cafe.hero
            for (c in cafe.cups.sortedBy { if (it === hero) 1 else 0 }) {
                val r = cupIn(c.drawn(cafe.slots[c.drink.id]), if (c === hero) c.scale.value else 1f)
                if (r.width <= 0f) continue
                c.world.tilt = c.tilt.value
                c.world.wave = c.wave.value
                c.world.phase = c.phase.value
                val a = c.alpha.value
                if (a <= 0.01f) continue
                if (a < 0.99f) drawContext.canvas.saveLayer(Rect(r.left - r.width * 0.2f, r.top - r.height * 0.3f, r.right + r.width * 0.2f, r.bottom), Paint().apply { alpha = a })
                translate(r.left, r.top) { drawCupScene(c.drink.colors, c.world, area = Size(r.width, r.height), lid = 0f) }
                if (a < 0.99f) drawContext.canvas.restore()
            }
            cafe.flying?.let { (c, from) ->
                val p = cafe.flight.value
                val to = cafe.bagSpot
                val start = cupIn(from, c.scale.value)
                val end = Rect(to.center.x - to.height * 0.2f, to.center.y - to.height * 0.28f, to.center.x + to.height * 0.2f, to.center.y + to.height * 0.28f)
                val r = lerp(start, end, p).translate(0f, -kotlin.math.sin(p * Math.PI).toFloat() * 48.dp.toPx())
                translate(r.left, r.top) { drawCupScene(c.drink.colors, c.world, area = Size(r.width, r.height), lid = 0f) }
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun Modifier.counterBounds(
    key: Any,
    shared: SharedTransitionScope,
    visibility: AnimatedVisibilityScope,
): Modifier = with(shared) {
    this@counterBounds
        .sharedBounds(rememberSharedContentState(key), visibility)
        .animateBounds(shared)
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun Modifier.counterItemBounds(
    id: Int,
    selected: Boolean,
    shared: SharedTransitionScope,
    visibility: AnimatedVisibilityScope,
): Modifier = if (selected) {
    with(visibility) {
        this@counterItemBounds.animateEnterExit(
            fadeIn() + scaleIn(initialScale = 0.85f),
            fadeOut() + scaleOut(targetScale = 0.85f),
        )
    }.let { with(shared) { it.animateBounds(shared) } }
} else {
    counterBounds("drink-$id", shared, visibility)
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun AppBar(
    cafe: Cafe,
    shared: SharedTransitionScope,
    visibility: AnimatedVisibilityScope,
    active: Boolean,
    showBag: Boolean = true,
) {
    Row(
        Modifier.fillMaxWidth().counterBounds("app-bar", shared, visibility).padding(start = 24.dp, end = 16.dp, top = 20.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(stringResource(R.string.pearl_title), style = PearlType.title, color = PearlColors.ink)
            Text(stringResource(R.string.pearl_count, cafe.drinks.size), style = PearlType.meta, color = PearlColors.subtle)
        }
        if (showBag) {
            BagButton(
                cafe.bag.size,
                stringResource(R.string.pearl_bag, cafe.bag.size),
                cafe.bagTarget(active).counterBounds("bag", shared, visibility),
                onDark = false,
                ring = PearlColors.canvas,
                bounce = cafe.bounce.value,
            )
        }
    }
}

@Composable
private fun Stage(cafe: Cafe, modifier: Modifier, active: Boolean) {
    val c = cafe.hero.drink.colors
    val bg by animateColorAsState(c.card, tween(220), label = "stage")
    Box(modifier.clip(RoundedCornerShape(28.dp)).background(bg)) {
        Box(Modifier.fillMaxSize().padding(top = 12.dp, bottom = 6.dp).then(cafe.slot(cafe.selected, active)))
    }
}

@Composable
private fun Info(cafe: Cafe, modifier: Modifier = Modifier) {
    val d = cafe.hero.drink
    Row(modifier.graphicsLayer { alpha = cafe.info.value; translationY = (1f - cafe.info.value) * 8.dp.toPx() }, verticalAlignment = Alignment.Top) {
        Column(Modifier.weight(1f)) {
            Text(d.name, style = PearlType.title, color = PearlColors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(stringResource(d.kind.label), style = PearlType.body, color = PearlColors.subtle, maxLines = 1)
        }
        Text(price(Line(d, cafe.choice().size).cents), style = PearlType.price, color = PearlColors.ink, modifier = Modifier.padding(start = 12.dp, top = 4.dp))
    }
}

@Composable
private fun ColumnScope.Options(cafe: Cafe) {
    val now = cafe.choice()
    Option(stringResource(R.string.pearl_size)) {
        cupSizes.forEachIndexed { i, (label, _) -> PearlChip(if (i == 2) "$label +${price(LargeCents)}" else label, selected = now.size == i, modifier = Modifier.weight(1f)) { cafe.size(i) } }
    }
    Option(stringResource(R.string.pearl_ice)) {
        iceLevels.forEachIndexed { i, (label, _) -> PearlChip(stringResource(label), selected = now.ice == i, modifier = Modifier.weight(1f), accent = PearlColors.ink) { cafe.ice(i) } }
    }
    Option(stringResource(R.string.pearl_pearls)) {
        pearlLevels.forEachIndexed { i, (label, _) -> PearlChip(stringResource(label), selected = now.pearls == i, modifier = Modifier.weight(1f), accent = PearlColors.ink, padding = 2.dp) { cafe.pearls(i) } }
    }
}

@Composable
private fun Option(title: String, content: @Composable RowScope.() -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, style = PearlType.label, color = PearlColors.ink)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), content = content)
    }
}

@Composable
private fun AddButton(cafe: Cafe, modifier: Modifier = Modifier) {
    PearlButton(stringResource(R.string.pearl_add, price(Line(cafe.hero.drink, cafe.choice().size).cents)), modifier, icon = DS.drawable.ic_bag) { cafe.add() }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun ProductPage(cafe: Cafe, shared: SharedTransitionScope, visibility: AnimatedVisibilityScope, active: Boolean) {
    Column(Modifier.fillMaxSize()) {
        AppBar(cafe, shared, visibility, active)
        Column(Modifier.weight(1f).padding(horizontal = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Stage(cafe, Modifier.fillMaxWidth().weight(1f).counterBounds("drink-${cafe.selected}", shared, visibility), active)
            Info(cafe, Modifier.counterBounds("info", shared, visibility))
            Column(Modifier.counterBounds("options", shared, visibility), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Options(cafe)
            }
            AddButton(cafe, Modifier.fillMaxWidth().counterBounds("add-button", shared, visibility))
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            cafe.drinks.forEach { d ->
                val on = d.id == cafe.selected
                val edge by animateColorAsState(if (on) PearlColors.ink else Color.Transparent, tween(200), label = "tile")
                val itemModifier = Modifier.counterItemBounds(d.id, on, shared, visibility)
                Box(Modifier.weight(1f).aspectRatio(0.82f).then(itemModifier).border(2.dp, edge, Tile).padding(3.dp).clip(Tile).background(d.colors.card).pressable({ cafe.choose(d.id) }, Tile, d.name)) {
                    Box(Modifier.fillMaxSize().padding(6.dp).then(if (on) Modifier else cafe.slot(d.id, active)))
                }
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun GridPage(cafe: Cafe, shared: SharedTransitionScope, visibility: AnimatedVisibilityScope, active: Boolean) {
    val d = cafe.hero.drink
    Column(Modifier.fillMaxSize()) {
        AppBar(cafe, shared, visibility, active)
        Row(
            Modifier.padding(horizontal = 24.dp, vertical = 8.dp).fillMaxWidth().clip(Tile).background(PearlColors.sheet).padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f).counterBounds("info", shared, visibility)) {
                Text(d.name, style = PearlType.label, color = PearlColors.ink, maxLines = 1)
                Text(price(Line(d, cafe.choice().size).cents), style = PearlType.body, color = PearlColors.subtle)
            }
            AddButton(cafe, Modifier.counterBounds("add-button", shared, visibility))
        }
        Column(Modifier.weight(1f).padding(horizontal = 24.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            cafe.drinks.chunked(3).forEach { row ->
                Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    row.forEach { drink ->
                        val on = drink.id == cafe.selected
                        val edge by animateColorAsState(if (on) drink.colors.card else Color.Transparent, tween(200), label = "edge")
                        Column(
                            Modifier.weight(1f).fillMaxHeight().counterBounds("drink-${drink.id}", shared, visibility).border(3.dp, edge, Tile).padding(3.dp).clip(Tile).background(PearlColors.sheet)
                                .pressable({ cafe.choose(drink.id, moveCup = false) }, Tile, drink.name),
                        ) {
                            Box(Modifier.fillMaxWidth().weight(1f).background(drink.colors.card).padding(top = 12.dp, bottom = 8.dp).then(cafe.slot(drink.id, active)))
                            Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                                Text(drink.name, style = PearlType.label, color = PearlColors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(price(drink.cents), style = PearlType.meta, color = PearlColors.subtle)
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun KioskPage(cafe: Cafe, shared: SharedTransitionScope, visibility: AnimatedVisibilityScope, active: Boolean) {
    Row(Modifier.fillMaxSize()) {
        Column(Modifier.width(280.dp).fillMaxHeight().background(PearlColors.sheet)) {
            AppBar(cafe, shared, visibility, active, showBag = false)
            Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                cafe.drinks.forEach { d ->
                    val on = d.id == cafe.selected
                    val bg by animateColorAsState(if (on) PearlColors.orangeSoft else Color.Transparent, tween(200), label = "row")
                    val itemModifier = Modifier.counterItemBounds(d.id, on, shared, visibility)
                    Row(
                        Modifier.fillMaxWidth().then(itemModifier).clip(Tile).background(bg).pressable({ cafe.choose(d.id) }, Tile, d.name).padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.size(52.dp).clip(RoundedCornerShape(14.dp)).background(d.colors.card).padding(4.dp).then(if (on) Modifier else cafe.slot(d.id, active)))
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(d.name, style = PearlType.label, color = PearlColors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(price(d.cents), style = PearlType.meta, color = PearlColors.subtle)
                        }
                    }
                }
            }
        }
        Column(Modifier.weight(1f).fillMaxHeight().padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Stage(cafe, Modifier.fillMaxWidth().weight(1f).counterBounds("drink-${cafe.selected}", shared, visibility), active)
            Info(cafe, Modifier.counterBounds("info", shared, visibility))
            Column(Modifier.counterBounds("options", shared, visibility), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Options(cafe)
            }
            AddButton(cafe, Modifier.fillMaxWidth().counterBounds("add-button", shared, visibility))
        }
        Column(Modifier.width(260.dp).fillMaxHeight().counterBounds("bag", shared, visibility).background(PearlColors.sheet).padding(20.dp)) {
            Text(stringResource(R.string.pearl_bag_title), style = PearlType.title, color = PearlColors.ink)
            Spacer(Modifier.height(12.dp))
            Box(Modifier.fillMaxWidth().height(56.dp).then(cafe.bagTarget(active)))
            if (cafe.bag.isEmpty()) Text(stringResource(R.string.pearl_bag_empty), style = PearlType.body, color = PearlColors.subtle)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                cafe.bag.groupBy { it.drink.id to it.size }.forEach { (_, lines) ->
                    val line = lines.first()
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(10.dp).clip(RoundedCornerShape(5.dp)).background(line.drink.colors.card))
                        Text("${lines.size} × ${line.drink.name} (${cupSizes[line.size].first})", style = PearlType.body, color = PearlColors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f).padding(start = 8.dp))
                        Text(price(lines.sumOf { it.cents }), style = PearlType.body, color = PearlColors.subtle)
                    }
                }
            }
            Row {
                Text(stringResource(R.string.pearl_total), style = PearlType.label, color = PearlColors.ink, modifier = Modifier.weight(1f))
                Text(price(cafe.bag.sumOf { it.cents }), style = PearlType.price, color = PearlColors.ink)
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
fun CafeCounterPreview() = PearlTheme { CafeCounter() }
