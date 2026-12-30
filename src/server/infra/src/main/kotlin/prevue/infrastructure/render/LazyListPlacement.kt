package prevue.infrastructure.render

import prevue.domain.model.LazyItem
import prevue.domain.model.LazyList
import prevue.domain.model.ListItem
import prevue.domain.model.ListState
import prevue.domain.model.ViewNode
import prevue.infrastructure.render.LazyListReflection.Cell
import prevue.infrastructure.render.LazyListReflection.Raw

internal object LazyListPlacement {
    fun placeAll(raws: List<Raw>, nodes: List<ViewNode>): Pair<List<LazyList>, List<ListState>> {
        val claimed = HashMap<Int?, HashSet<List<Int>>>()
        val placed = raws.map { raw ->
            val on = raw.handle.window
            raw to place(raw, if (on == null) nodes else nodes.filter { it.window == on }, claimed.getOrPut(on, ::HashSet))
        }
        return placed.mapNotNull { it.second?.list } to placed.map { (raw, placed) -> state(raw, placed) }
    }

    fun unplaced(raws: List<Raw>): List<ListState> = raws.map { state(it, null) }

    private class Placed(val list: LazyList, val origin: Pair<Int, Int>?)

    private fun state(raw: Raw, placed: Placed?) = ListState(
        raw.handle.id, raw.vertical, raw.total, raw.width, raw.height, raw.start, raw.handle.canForward, raw.handle.canBackward,
        raw.cells.map { ListItem(it.index, it.key, it.x, it.y, it.width, it.height) }, placed?.origin ?: popupOrigin(raw),
        raw.handle.window ?: placed?.list?.window ?: 0,
    )

    private fun popupOrigin(raw: Raw): Pair<Int, Int>? = raw.handle.popupCorner?.takeIf { raw.crossFills }?.let { (left, top) ->
        if (raw.vertical) left to top - raw.start else left - raw.start to top
    }

    private class Fit(val dx: Int, val dy: Int, val matched: List<ViewNode>)

    private fun place(raw: Raw, nodes: List<ViewNode>, claimed: MutableSet<List<Int>>): Placed? {
        val free = nodes.filter { it.sameBox !in claimed }
        val byBox = HashMap<List<Int>, ViewNode>()
        free.forEach { node -> byBox.putIfAbsent(key(raw, node.left, node.top, node.right, node.bottom), node) }
        val fit = bestFit(raw, free, byBox, nodes)
        if (fit == null || fit.matched.isEmpty()) return if (raw.cells.isEmpty()) emptyList(raw, nodes) else null
        fit.matched.forEach { claimed += it.sameBox }
        val box = viewport(raw, fit, nodes)
        val items = raw.cells.map { cell ->
            val left = fit.dx + cell.x
            val top = fit.dy + cell.y
            when {
                !raw.crossFills -> LazyItem(cell.index, cell.line, left, top, left + cell.width, top + cell.height)
                raw.vertical -> LazyItem(cell.index, cell.line, box[0], top, box[2], top + cell.height)
                else -> LazyItem(cell.index, cell.line, left, box[1], left + cell.width, box[3])
            }
        }
        val on = fit.matched.first().window
        val origin = when {
            !raw.crossFills -> fit.dx to fit.dy
            raw.vertical -> box[0] to fit.dy
            else -> fit.dx to box[1]
        }
        return Placed(LazyList(box[0], box[1], box[2], box[3], raw.vertical, raw.total, items, on), origin)
    }

    private fun emptyList(raw: Raw, nodes: List<ViewNode>): Placed? {
        val frame = nodes.filter { it.right - it.left == raw.width && it.bottom - it.top == raw.height }.distinctBy { it.sameBox }.singleOrNull() ?: return null
        return Placed(LazyList(frame.left, frame.top, frame.right, frame.bottom, raw.vertical, raw.total, emptyList(), frame.window), null)
    }

    private fun bestFit(raw: Raw, free: List<ViewNode>, byBox: Map<List<Int>, ViewNode>, all: List<ViewNode>): Fit? {
        val exact = exactFit(raw, free, byBox)
        if (exact != null && exact.matched.size * 2 > raw.cells.size) return exact
        return insetFit(raw, free, byBox, all) ?: exact
    }

    private data class Inset(val dx: Int, val dy: Int, val width: Int, val height: Int)

    private fun insetFit(raw: Raw, free: List<ViewNode>, byBox: Map<List<Int>, ViewNode>, all: List<ViewNode>): Fit? {
        val tried = HashSet<Inset>()
        var best: Pair<Inset, List<ViewNode>>? = null
        for (cell in raw.cells.take((raw.cells.size + 1) / 2)) for (node in free) {
            val inset = insetOf(raw, cell, node) ?: continue
            if (!tried.add(inset)) continue
            val matched = raw.cells.mapNotNull { byBox[insetKey(raw, it, inset)] }
            if (accepts(raw, inset, matched, all) && beats(inset, matched, best)) best = inset to matched
        }
        val (inset, matched) = best ?: return null
        return resolve(raw, inset, matched, all)
    }

    private fun accepts(raw: Raw, inset: Inset, matched: List<ViewNode>, all: List<ViewNode>) =
        matched.size * 2 > raw.cells.size && (matched.size >= 2 || frameOf(raw, inset, matched, all) != null)

    private fun beats(inset: Inset, matched: List<ViewNode>, best: Pair<Inset, List<ViewNode>>?): Boolean {
        val (other, theirs) = best ?: return true
        return matched.size > theirs.size || matched.size == theirs.size && inset.width + inset.height < other.width + other.height
    }

    private fun insetOf(raw: Raw, cell: Cell, node: ViewNode): Inset? {
        val width = if (!raw.crossFills || !raw.vertical) cell.width - (node.right - node.left) else 0
        val height = if (!raw.crossFills || raw.vertical) cell.height - (node.bottom - node.top) else 0
        if (width < 0 || height < 0 || width + height == 0) return null
        val dx = if (!raw.crossFills || !raw.vertical) node.left - cell.x else 0
        val dy = if (!raw.crossFills || raw.vertical) node.top - cell.y else 0
        return Inset(dx, dy, width, height)
    }

    private fun insetKey(raw: Raw, cell: Cell, inset: Inset): List<Int> {
        val (left, top) = inset.dx + cell.x to inset.dy + cell.y
        return key(raw, left, top, left + cell.width - inset.width, top + cell.height - inset.height)
    }

    private fun frameOf(raw: Raw, inset: Inset, matched: List<ViewNode>, all: List<ViewNode>): ViewNode? {
        val axes = Axes(raw.vertical)
        val length = if (raw.vertical) raw.height else raw.width
        val (near, room) = if (raw.vertical) inset.dy to inset.height else inset.dx to inset.width
        return all.firstOrNull { frame ->
            val (start, end) = axes.main(frame)
            end - start == length && start - raw.start in near - room..near && matched.all { frame.contains(it) }
        }
    }

    private fun resolve(raw: Raw, inset: Inset, matched: List<ViewNode>, all: List<ViewNode>): Fit {
        val near = if (raw.vertical) inset.dy else inset.dx
        val room = if (raw.vertical) inset.height else inset.width
        val mainShift = frameOf(raw, inset, matched, all)?.let { Axes(raw.vertical).main(it).first - raw.start } ?: (near - room / 2)
        return if (raw.vertical) Fit(inset.dx - inset.width / 2, mainShift, matched) else Fit(mainShift, inset.dy - inset.height / 2, matched)
    }

    private fun exactFit(raw: Raw, nodes: List<ViewNode>, byBox: Map<List<Int>, ViewNode>): Fit? {
        val tried = HashSet<Pair<Int, Int>>()
        var best: Fit? = null
        for (cell in raw.cells) {
            for (node in nodes) {
                val shift = shiftOf(raw, cell, node) ?: continue
                if (!tried.add(shift)) continue
                val fit = Fit(shift.first, shift.second, matches(raw, shift.first, shift.second, byBox))
                if (fit.matched.size > (best?.matched?.size ?: 0)) best = fit
                if (fit.matched.size == raw.cells.size) return fit
            }
            if (best != null && best.matched.size * 2 > raw.cells.size) return best
        }
        return best
    }

    private fun shiftOf(raw: Raw, cell: Cell, node: ViewNode): Pair<Int, Int>? {
        val dx = if (!raw.crossFills || !raw.vertical) node.left - cell.x else 0
        val dy = if (!raw.crossFills || raw.vertical) node.top - cell.y else 0
        return (dx to dy).takeIf { key(raw, node.left, node.top, node.right, node.bottom) == cellKey(raw, cell, dx, dy) }
    }

    private fun key(raw: Raw, left: Int, top: Int, right: Int, bottom: Int): List<Int> = when {
        !raw.crossFills -> listOf(left, top, right, bottom)
        raw.vertical -> listOf(top, bottom)
        else -> listOf(left, right)
    }

    private fun cellKey(raw: Raw, cell: Cell, dx: Int, dy: Int) = key(raw, dx + cell.x, dy + cell.y, dx + cell.x + cell.width, dy + cell.y + cell.height)

    private fun matches(raw: Raw, dx: Int, dy: Int, byBox: Map<List<Int>, ViewNode>): List<ViewNode> =
        raw.cells.mapNotNull { cell -> byBox[cellKey(raw, cell, dx, dy)] }

    private class Axes(val vertical: Boolean) {
        fun main(node: ViewNode) = if (vertical) node.top to node.bottom else node.left to node.right
        fun cross(node: ViewNode) = if (vertical) node.left to node.right else node.top to node.bottom
        fun box(main: Pair<Int, Int>, cross: Pair<Int, Int>) =
            if (vertical) listOf(cross.first, main.first, cross.second, main.second) else listOf(main.first, cross.first, main.second, cross.second)
    }

    private fun viewport(raw: Raw, fit: Fit, nodes: List<ViewNode>): List<Int> {
        val axes = Axes(raw.vertical)
        val start = (if (raw.vertical) fit.dy else fit.dx) + raw.start
        val main = start to start + if (raw.vertical) raw.height else raw.width
        val frame = nodes.filter { frame -> axes.main(frame) == main && fit.matched.all { frame.contains(it) } }.minByOrNull { area(it) }
        val cross = frame?.let { axes.cross(it) } ?: (fit.matched.minOf { axes.cross(it).first } to fit.matched.maxOf { axes.cross(it).second })
        return axes.box(main, cross)
    }

    private fun area(node: ViewNode) = (node.right - node.left).toLong() * (node.bottom - node.top)
}
