package prevue.domain.model

data class Board(
    val file: SourceFile,
    val cards: List<Card>,
    val focus: Int,
    val gen: Int = 0,
    val epoch: BoardEpoch = BoardEpoch(),
    val needsGradleBuild: Boolean = false,
) {
    val round: BoardRound get() = BoardRound(epoch, gen)
    val focusCard: Card get() = cards[focus]

    fun advance(): Board = copy(gen = gen + 1, needsGradleBuild = false)

    fun focusOn(index: Int): Board = copy(focus = index)

    fun reread(specs: List<PreviewSpec>): Board {
        val kept = cards.associateBy { it.spec.previewId }
        val at = specs.indexOfFirst { it.previewId == focusCard.spec.previewId }
        return copy(
            cards = specs.map { spec -> kept[spec.previewId]?.copy(spec = spec, writing = null) ?: Card(spec) },
            focus = if (at >= 0) at else focus.coerceAtMost(specs.size - 1),
            epoch = BoardEpoch(),
        )
    }

    fun begin(index: Int, write: CardWrite): Board = withCard(index) { it.begin(write) }

    fun end(index: Int, write: CardWrite, result: CardResult.Completed?): Board = withCard(index) { it.end(write, result) }

    fun record(index: Int, boardGen: Int, result: CardResult.Completed): Board = withCard(index) { it.record(boardGen, result) }

    fun forget(indices: Collection<Int>): Board =
        if (indices.isEmpty()) this else copy(cards = cards.mapIndexed { index, card -> if (index in indices) card.forget() else card })

    fun forgetLost(lost: Collection<CardResult.Completed>): Board = forget(cards.indices.filter { index -> lost.any { it === cards[index].result } })

    val hasAllResults: Boolean get() = cards.all { it.hasResultFor(gen) }

    internal fun cardViews(): List<CardView> = cards.mapIndexed { index, card -> card.view(index, gen) }

    fun view(): BoardView = BoardView(file, focus, gen, cardViews(), cards.map { it.spec }, needsGradleBuild)

    private fun withCard(index: Int, edit: (Card) -> Card): Board = copy(cards = cards.toMutableList().also { it[index] = edit(it[index]) })

    companion object {
        fun open(file: SourceFile, specs: List<PreviewSpec>, focus: Int): Board =
            Board(file, specs.map { Card(it) }, focus.coerceIn(0, maxOf(0, specs.size - 1)))
    }
}

class BoardEpoch

data class BoardRound(val epoch: BoardEpoch, val gen: Int)

data class CardWrite(val id: Long, val gen: Int)

data class Card(
    val spec: PreviewSpec,
    val gen: Int = -1,
    val result: CardResult.Completed? = null,
    val writing: CardWrite? = null,
    val changed: Boolean = true,
) {
    fun hasResultFor(boardGen: Int): Boolean = gen == boardGen && result != null

    fun hasImage(boardGen: Int): Boolean = hasResultFor(boardGen) && result?.ok == true

    fun writing(boardGen: Int): CardWrite? = writing?.takeIf { it.gen == boardGen }

    fun undrawn(boardGen: Int): Boolean = !hasResultFor(boardGen) && writing(boardGen) == null

    fun begin(write: CardWrite): Card = copy(writing = write)

    fun end(write: CardWrite, result: CardResult.Completed?): Card = when {
        writing != write -> this
        result == null -> copy(writing = null)
        else -> record(write.gen, result)
    }

    fun forget(): Card = Card(spec, writing = writing)

    fun record(boardGen: Int, recorded: CardResult.Completed): Card =
        copy(result = recorded, gen = boardGen, writing = null, changed = differs(result, recorded))

    private fun differs(before: CardResult.Completed?, after: CardResult.Completed): Boolean {
        val old = (before as? CardResult.Drawn)?.shot?.out?.pixels
        val new = (after as? CardResult.Drawn)?.shot?.out?.pixels
        return old == null || new == null || old != new
    }

    fun view(index: Int, boardGen: Int): CardView {
        val latest = result
        val shot = (latest as? CardResult.Drawn)?.shot
        val out = shot?.out
        val failed = latest as? CardResult.WriteFailed
        return CardView(
            index = index, previewId = spec.previewId, fqn = spec.fqn, name = spec.functionName,
            params = spec.params, gen = gen, stale = gen != boardGen, rendered = latest != null,
            paramIndex = spec.paramIndex, paramCount = spec.paramCount, paramLabel = spec.paramLabel,
            ok = latest?.ok, failure = out?.failure ?: failed?.let { FailureKind.EXCEPTION },
            message = out?.message ?: failed?.message,
            width = out?.width, height = out?.height, artifactRevision = shot?.artifactRevision,
            image = out?.image, tree = out?.tree, taskMs = out?.taskMs, renderMs = out?.renderMs, phases = out?.phases,
            changed = changed, thumbnail = out?.thumbnail,
        )
    }
}
