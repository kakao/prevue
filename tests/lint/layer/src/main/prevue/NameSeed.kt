package prevue

import java.io.File

class NameSeed(
    private val m: Long, // 잡는다 MeaninglessName
    private val modified: Long,
) {
    private val c = modified + m // 잡는다 MeaninglessName
    private val tmp = File("scratch") // 잡는다 MeaninglessName
    private val tmpFile = tmp

    fun baselineOutsideRoots(f: File): Long { // 잡는다 MeaninglessName
        val m = f.lastModified() // 잡는다 MeaninglessName
        return m + c + tmpFile.length()
    }

    fun hotPass(hot: List<File>, files: Map<File, Long>): Set<File> {
        val changed = mutableSetOf<File>()
        for (f in hot) if (files[f] != f.lastModified()) changed += f // 잡는다 MeaninglessName
        for (i in hot.indices) changed += hot[i]
        var j = 0
        while (j < hot.size) changed += hot[j++]
        var m = 0 // 잡는다 MeaninglessName
        m += changed.size
        for ((k, v) in files) if (v == 0L) changed += k // 잡는다 MeaninglessName
        return changed
    }

    fun placed(points: List<Pair<Int, Int>>, action: () -> Unit): Int {
        val x = points.sumOf { (x, y) -> x + y }
        val y = points.size
        val sorted = points.sortedWith { a, b -> a.first - b.first }
        val single = points.map { a -> a.first } // 잡는다 MeaninglessName
        repeat(y) { i -> action() }
        points.forEachIndexed { i, _ -> action() }
        try {
            action()
        } catch (e: IllegalStateException) {
            return e.hashCode() + sorted.size + single.size
        }
        val e = x + y // 잡는다 MeaninglessName
        val i = e // 잡는다 MeaninglessName
        val data = i // 잡는다 MeaninglessName
        return data
    }

    fun indexed(i: Int, a: Int, onPair: (n: Int) -> Unit): Int { // 잡는다 MeaninglessName MeaninglessName
        onPair(i)
        return a
    }
}

open class NameBase {
    open fun take(v: Int): Int = v // 잡는다 MeaninglessName
}

class NameChild : NameBase() {
    override fun take(v: Int): Int = v
}
