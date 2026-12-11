package prevue.application.domain.model

import java.io.File
import kotlinx.coroutines.CompletableDeferred
import prevue.application.port.FailureKind

data class Board(
    val file: File,
    val cards: List<Card>,
    val focus: Int,
    val gen: Int = 0,
    val epoch: BoardEpoch = BoardEpoch(),
) {
    val focusCard: Card get() = cards[focus]

    fun advance(): Board = copy(gen = gen + 1)

    fun focusOn(index: Int): Board = copy(focus = index)

    fun reread(specs: List<PreviewSpec>): Board {
        val kept = cards.associateBy { it.spec.previewId }
        val at = specs.indexOfFirst { it.previewId == focusCard.spec.previewId }
        return copy(
            cards = specs.map { s -> kept[s.previewId]?.copy(spec = s, pending = null, pendingGen = -1) ?: Card(s) },
            focus = if (at >= 0) at else focus.coerceAtMost(specs.size - 1),
            epoch = BoardEpoch(),
        )
    }

    fun begin(index: Int, boardGen: Int, f: CompletableDeferred<CardResult>): Board = withCard(index) { it.begin(boardGen, f) }

    fun record(index: Int, boardGen: Int, r: CardResult): Board = withCard(index) { it.record(boardGen, r) }

    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    fun settled(): Board = copy(cards = cards.map { c ->
        val p = c.pending?.takeIf { it.isCompleted } ?: return@map c
        try { c.record(c.pendingGen, p.getCompleted()) } catch (e: Throwable) { c.copy(pending = null) }
    })

    fun forget(indices: Collection<Int>): Board =
        if (indices.isEmpty()) this else copy(cards = cards.mapIndexed { i, c -> if (i in indices) Card(c.spec) else c })

    fun view(): BoardView = BoardView(file, focus, gen, cards.mapIndexed { i, c -> c.view(i, gen) }, cards.map { it.spec })

    private fun withCard(index: Int, f: (Card) -> Card): Board = copy(cards = cards.toMutableList().also { it[index] = f(it[index]) })

    companion object {
        fun open(file: File, specs: List<PreviewSpec>, focus: Int): Board =
            Board(file, specs.map { Card(it) }, focus.coerceIn(0, maxOf(0, specs.size - 1)))
    }
}

class BoardEpoch

data class Card(
    val spec: PreviewSpec,
    val gen: Int = -1,
    val result: CardResult? = null,
    val pending: CompletableDeferred<CardResult>? = null,
    val pendingGen: Int = -1,
    val changed: Boolean = true,
) {
    fun fresh(boardGen: Int): Boolean = gen == boardGen && result != null

    fun hasImage(boardGen: Int): Boolean = fresh(boardGen) && (result as? CardResult.Drawn)?.shot?.out?.ok == true

    fun writing(boardGen: Int): CompletableDeferred<CardResult>? = pending?.takeIf { pendingGen == boardGen }

    fun begin(boardGen: Int, f: CompletableDeferred<CardResult>): Card = copy(pendingGen = boardGen, pending = f)

    fun record(boardGen: Int, r: CardResult): Card =
        copy(result = r, gen = boardGen, pending = if (pendingGen == boardGen) null else pending, changed = differs(result, r))

    private fun differs(before: CardResult?, after: CardResult): Boolean {
        val old = (before as? CardResult.Drawn)?.shot?.out?.pixels
        val new = (after as? CardResult.Drawn)?.shot?.out?.pixels
        return old == null || new == null || old != new
    }

    fun view(index: Int, boardGen: Int): CardView {
        val r = result
        val shot = (r as? CardResult.Drawn)?.shot
        val out = shot?.out
        val failed = r as? CardResult.WriteFailed
        return CardView(
            index = index, previewId = spec.previewId, fqn = spec.fqn, name = spec.functionName,
            params = spec.params, gen = gen, stale = gen != boardGen, rendered = r != null,
            paramIndex = spec.paramIndex, paramCount = spec.paramCount, paramLabel = spec.paramLabel,
            ok = out?.ok ?: failed?.let { false }, failure = out?.failure ?: failed?.let { FailureKind.EXCEPTION },
            message = out?.message ?: failed?.message,
            width = out?.width, height = out?.height, artifactRevision = shot?.artifactRevision,
            image = out?.image, tree = out?.tree, taskMs = out?.taskMs, renderMs = out?.renderMs, phases = out?.phases,
            changed = changed,
        )
    }
}
