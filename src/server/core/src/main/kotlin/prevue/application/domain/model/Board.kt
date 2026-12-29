package prevue.application.domain.model

data class Board(
    val file: SourceFile,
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
            cards = specs.map { s -> kept[s.previewId]?.copy(spec = s, writing = null) ?: Card(s) },
            focus = if (at >= 0) at else focus.coerceAtMost(specs.size - 1),
            epoch = BoardEpoch(),
        )
    }

    fun begin(index: Int, write: CardWrite): Board = withCard(index) { it.begin(write) }

    fun end(index: Int, write: CardWrite, result: CardResult?): Board = withCard(index) { it.end(write, result) }

    fun record(index: Int, boardGen: Int, r: CardResult): Board = withCard(index) { it.record(boardGen, r) }

    fun forget(indices: Collection<Int>): Board =
        if (indices.isEmpty()) this else copy(cards = cards.mapIndexed { index, card -> if (index in indices) card.forget() else card })

    fun forgetLost(lost: Collection<CardResult>): Board = forget(cards.indices.filter { index -> lost.any { it === cards[index].result } })

    fun view(): BoardView = BoardView(file, focus, gen, cards.mapIndexed { i, c -> c.view(i, gen) }, cards.map { it.spec })

    private fun withCard(index: Int, f: (Card) -> Card): Board = copy(cards = cards.toMutableList().also { it[index] = f(it[index]) })

    companion object {
        fun open(file: SourceFile, specs: List<PreviewSpec>, focus: Int): Board =
            Board(file, specs.map { Card(it) }, focus.coerceIn(0, maxOf(0, specs.size - 1)))
    }
}

class BoardEpoch

data class CardWrite(val id: Long, val gen: Int)

data class Card(
    val spec: PreviewSpec,
    val gen: Int = -1,
    val result: CardResult? = null,
    val writing: CardWrite? = null,
    val changed: Boolean = true,
) {
    fun fresh(boardGen: Int): Boolean = gen == boardGen && result != null

    fun hasImage(boardGen: Int): Boolean = fresh(boardGen) && (result as? CardResult.Drawn)?.shot?.out?.ok == true

    fun writing(boardGen: Int): CardWrite? = writing?.takeIf { it.gen == boardGen }

    fun begin(write: CardWrite): Card = copy(writing = write)

    fun end(write: CardWrite, result: CardResult?): Card = when {
        writing != write -> this
        result == null -> copy(writing = null)
        else -> record(write.gen, result)
    }

    fun forget(): Card = Card(spec, writing = writing)

    fun record(boardGen: Int, r: CardResult): Card = copy(result = r, gen = boardGen, writing = null, changed = differs(result, r))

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
            changed = changed, thumbnail = out?.thumbnail,
        )
    }
}
