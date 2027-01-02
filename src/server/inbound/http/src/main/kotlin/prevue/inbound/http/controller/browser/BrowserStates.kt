package prevue.inbound.http.controller.browser

import prevue.inbound.http.controller.http.STREAM_PATH
import java.io.File
import java.nio.file.Path
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import prevue.common.runCatchingCancellable
import prevue.inbound.http.controller.http.artifactUrl
import prevue.inbound.http.controller.http.mapper.relTo
import prevue.domain.model.StaleReason
import prevue.domain.model.Keyed
import prevue.domain.model.LINES
import prevue.domain.model.Phrase
import prevue.domain.model.Verbatim
import prevue.domain.model.phrase
import prevue.domain.model.phraseOrNull
import prevue.domain.model.CompileResult
import prevue.domain.model.BoardFill
import prevue.domain.model.Blocker
import prevue.domain.model.BoardView
import prevue.domain.model.CardView
import prevue.domain.model.LastResult
import prevue.domain.model.ReloadResult
import prevue.domain.model.SaveTiming
import prevue.domain.model.ScreenSize
import prevue.domain.model.Settled
import prevue.domain.model.Shot
import prevue.domain.model.ShotResult
import prevue.domain.model.ShowResult
import prevue.domain.model.Status
import prevue.domain.model.TabView
import prevue.domain.model.Vacancy
import prevue.domain.model.Work

internal object BrowserStates {
    fun build(now: Status, side: ViewerSide, version: Long, zone: ZoneId = ZoneId.systemDefault()): BrowserState {
        val board = now.board
        val activeTab = now.tabs.firstOrNull { it.active }
        val screen = screenOf(now, activeTab)
        val focusId = focusIdOf(now)
        val focusScreen = focusId?.let { focusScreen(it, now, side) }
        val empty = screen == BrowserState.Screen.EMPTY || screen == BrowserState.Screen.VACANT
        val boardScreen = board?.let {
            val visible = if (it.needsGradleBuild) emptyList() else groups(it.cards, it.focus)
            BoardScreen(it.file.id.location, it.gen, it.focus, visible)
        }
        val fill = fillOf(screen, boardScreen)
        return BrowserState(
            version = version,
            header = header(now, side, board?.file?.name ?: activeTab?.file?.name, focusId),
            screen = screen,
            board = boardScreen,
            focus = focusScreen,
            stale = if (screen == BrowserState.Screen.EMPTY) emptyList() else staleRows(now.stale.filterValues { !it.pending }),
            busy = now.work != null || fill.filling || now.stale.values.any { it.pending },
            boardNote = boardNote(now, fill.note, board, empty),
            who = if (empty) null else who(now, focusId, board, zone),
            timing = timingLine(now, empty, fill),
            error = if (screen == BrowserState.Screen.FOCUS) focusFailure(now.last, focusId) else null,
            selection = now.selection,
            choice = side.choice,
            tabs = tabs(now.tabs, now.module.repo),
            settle = (now.last as? Settled)?.frameStats?.takeIf { focusScreen?.interactive == true }?.let(::settleLine),
            vacant = vacantOf(activeTab, screen),
            buildPending = now.stale.values.any { it.pending },
        )
    }

    private class Fill(val completed: Int, val total: Int) {
        val filling: Boolean get() = completed < total
        val note: Phrase? get() = if (filling) phrase("status.fill", "drawn" to completed, "total" to total) else null
        val nothingYet: Boolean get() = filling && completed == 0
    }

    private fun fillOf(screen: BrowserState.Screen, board: BoardScreen?): Fill {
        if (screen != BrowserState.Screen.BOARD || board == null) return Fill(0, 0)
        val completed = board.groups.sumOf { it.cards.count(CardState::hasCurrentResult) }
        return Fill(completed, board.groups.sumOf { it.cards.size })
    }

    private fun timingLine(now: Status, empty: Boolean, fill: Fill): List<TimingPart> {
        val previousWork = now.work != null || fill.nothingYet
        if (empty || previousWork) return emptyList()
        return timing(now.lastShown, now.boardFill)
    }

    private fun vacantOf(activeTab: TabView?, screen: BrowserState.Screen): Phrase? =
        activeTab?.vacant?.takeIf { screen == BrowserState.Screen.VACANT }?.let { vacantText(activeTab.file.name, it) }

    private fun screenOf(now: Status, activeTab: TabView?): BrowserState.Screen = when {
        now.board != null && now.interactive -> BrowserState.Screen.FOCUS
        now.board != null -> BrowserState.Screen.BOARD
        activeTab?.vacant != null -> BrowserState.Screen.VACANT
        else -> BrowserState.Screen.EMPTY
    }

    private fun focusIdOf(now: Status): String? {
        val board = now.board?.takeIf { now.interactive } ?: return null
        return board.cards.getOrNull(board.focus)?.previewId
    }

    private fun header(now: Status, side: ViewerSide, fileName: String?, focusId: String?): Header {
        val title = fileName ?: focusId?.let { "$it-0" } ?: "Prevue"
        val repo = now.module.repo
        val leaf = Path.of(repo).fileName?.toString() ?: repo
        return Header(
            title = title,
            tabTitle = "$leaf · $title",
            repoPrefix = if (leaf == repo) "" else repo.trimEnd('/', File.separatorChar).removeSuffix(leaf), repoLeaf = leaf,
            module = now.module.module.trimStart(':'), variant = now.module.variant,
            repo = repo,
            branch = side.branch,
            sourceSet = now.module.sourceSet,
        )
    }

    private fun focusScreen(id: String, now: Status, side: ViewerSide): FocusScreen {
        val board = now.board
        val current = now.preview
        val stamp = maxOf(drawnAt(now), side.stillStamp)
        val card = board?.cards?.getOrNull(board.focus)
        val (name, fn) = card?.let { titleLines(it.name, it.params, it.paramIndex, it.paramCount, it.paramLabel) } ?: (null to id)
        val liveSize = side.liveSize.takeIf { now.interactive && now.focusAttachedAt != null }
        return FocusScreen(
            previewId = id, interactive = now.interactive,
            imageUrl = "/$id-0.png?t=$stamp", treeUrl = "/$id-0.viewinfo.json?t=$stamp",
            streamUrl = now.focusAttachedAt?.takeIf { now.interactive }?.let { "$STREAM_PATH?t=$it" },
            pxPerDp = CardSpecs.pxPerDp((if (now.size != null) current?.params else card?.params) ?: current?.params.orEmpty()),
            name = name, fn = fn, size = now.size, systemUi = now.systemUi, deviceInsets = now.deviceInsets,
            postures = now.postures.mapNotNull { (size, shot) -> postureImage(size, shot) },
            inPlace = now.inPlace,
            liveWidth = liveSize?.first,
            liveHeight = liveSize?.second,
        )
    }

    private fun postureImage(size: ScreenSize, shot: Shot): PostureImage? {
        val out = shot.out
        return artifactUrl(out.image, shot.artifactRevision)?.let { PostureImage(size, it, CardSpecs.dpSize(out.preview.params, out.width, out.height)) }
    }

    private fun staleRows(stale: Map<String, StaleReason>): List<StaleRow> = stale.values.map { reason ->
        val names = reason.files.map { File(it).name }.distinct().joinToString(", ")
        val rows = listOfNotNull(Verbatim(names), reason.message, reason.remedy).filter { it !is Verbatim || it.text.isNotBlank() }
        StaleRow(phrase("stale.head", "what" to reason.what), rows)
    }

    private fun boardNote(now: Status, fillNote: Phrase?, board: BoardView?, empty: Boolean): Phrase? {
        val work = now.work
        return when {
            work is Work.Compiling -> progress(work)
            fillNote != null -> fillNote
            work != null -> progress(work)
            empty || board?.needsGradleBuild == true -> null
            now.stale.values.any { it.pending } && now.lastShown !is ReloadResult.CompileFailed -> phrase("status.buildPending")
            else -> failureNote(now.lastShown) ?: board?.let { phrase("status.board", "n" to it.cards.size, "file" to it.file.name) }
        }
    }

    private fun progress(work: Work): Phrase = when (work) {
        is Work.Compiling -> phrase("status.compiling", "files" to work.files.joinToString(", ") { it.name })
        is Work.Rendering -> phrase("status.rendering")
    }

    private fun failureNote(shown: LastResult?): Phrase? = when (shown) {
        is ShowResult -> shown.shot.out.takeIf { !it.ok }?.let { failNote(it.failure?.name, it.message) }
        is ReloadResult.CompileFailed -> failNote("COMPILE", Verbatim(shown.compile.messages))
        else -> null
    }

    private fun drawnAt(now: Status): Long = listOfNotNull(
        (now.last as? ShotResult)?.shot?.artifactRevision,
        (now.lastShown as? ShowResult)?.shot?.artifactRevision,
    ).maxOrNull() ?: 0L

    private fun who(now: Status, focusId: String?, board: BoardView?, zone: ZoneId): Phrase? = now.shownBy.takeIf { it.isNotBlank() }?.let { by ->
        val what = focusId?.let { Verbatim("$it-0") } ?: board?.let { phrase("board.count", "n" to it.cards.size) } ?: Verbatim("")
        phrase("status.who", "by" to by, "time" to clock(now.shownAt, zone), "what" to what)
    }

    fun vacantText(name: String, why: Vacancy): Phrase =
        if (why == Vacancy.DELETED) phrase("vacant.deleted", "file" to name) else phrase("vacant.noPreview", "file" to name)

    fun blockedText(blocker: Blocker): Phrase = when (blocker) {
        Blocker.NothingShown, Blocker.NoBoard -> phrase("blocked.nothingShown")
        Blocker.NotInteractive -> phrase("blocked.notInteractive")
        Blocker.NothingToWait -> phrase("blocked.nothingToWait")
        Blocker.WatchOff -> phrase("blocked.watchOff")
        is Blocker.OutsideWatch -> phrase("blocked.outsideWatch", "files" to blocker.files.joinToString(", "))
    }

    private fun titleLines(fn: String, params: Map<String, String>, paramIndex: Int, paramCount: Int, paramLabel: String?): Pair<String?, String> =
        params["name"] to (if (paramCount > 1) "$fn · ${paramLabel ?: "#$paramIndex"}" else fn)

    private fun tabs(views: List<TabView>, repo: String): List<TabChip> {
        fun base(tab: TabView) = tab.file.nameWithoutExtension
        val root = Path.of(repo).toAbsolutePath().normalize()
        val twins = views.groupingBy(::base).eachCount()
        return views.map { tab ->
            TabChip(
                key = tab.key, name = base(tab),
                dim = "",
                module = tab.module.takeIf { (twins[base(tab)] ?: 0) > 1 && it.isNotBlank() }?.removePrefix(":"),
                title = tab.file.relTo(root),
                active = tab.active, stale = tab.stale, sourceSet = tab.sourceSet,
            )
        }
    }

    fun failNote(kind: String?, message: Phrase?) = phrase("failure.note", "kind" to failText(kind), "message" to (message?.firstLine() ?: Verbatim("")))

    private fun groups(cards: List<CardView>, focus: Int): List<CardGroup> {
        val out = ArrayList<CardGroup>()
        var start = 0
        while (start < cards.size) {
            var end = start
            while (end < cards.size && cards[end].name == cards[start].name) end++
            val run = cards.subList(start, end).map { card(it, focus) }
            out += CardGroup(cards[start].name, run, run.count { it.renderSucceeded == false })
            start = end
        }
        return out
    }

    private fun card(view: CardView, focus: Int): CardState {
        val named = view.params["name"]?.takeIf { it.isNotBlank() }
        val nth = view.paramIndex.takeIf { view.paramCount > 1 }
        val label = when {
            nth == null -> named.orEmpty()
            named == null -> view.paramLabel ?: "#$nth"
            else -> "$named · ${view.paramLabel ?: "#$nth"}"
        }
        val hasResult = view.rendered
        val hasImage = view.ok == true && view.image != null
        val width = view.width?.takeIf { it > 0 }
        val height = view.height?.takeIf { it > 0 }
        val dp = CardSpecs.dpSize(view.params, width, height)
        return CardState(
            index = view.index, previewId = view.previewId, label = label, title = "${view.fqn}\n${view.previewId}",
            args = view.params.filterKeys { it != "name" }.entries.joinToString(" · ") { "${it.key}=${it.value}" },
            specs = CardSpecs.of(view.params, width, height),
            renderSucceeded = view.ok, hasResult = hasResult, stale = hasResult && view.stale, isFocus = view.index == focus,
            imageUrl = artifactUrl(view.image, view.artifactRevision), treeUrl = artifactUrl(view.tree, view.artifactRevision),
            failure = if (hasResult && !hasImage) failureText(view.failure?.name, view.message, 400) else null,
            widthDp = dp.width, heightDp = dp.height, dpGuess = dp.guess,
        )
    }

    private class TimingParts {
        private val parts = ArrayList<TimingPart>()

        fun result(): List<TimingPart> = parts

        fun add(label: Phrase, ms: Long?, limit: Long? = null, head: Boolean = false) {
            if (ms != null) parts += TimingPart(label, ms, limit != null && ms > limit, took(ms), head)
        }

        fun detect(saved: SaveTiming?) {
            if (saved == null) return
            add(phrase("timing.detect"), saved.detectMs)
            if (saved.waitMs > 0) add(phrase("timing.wait"), saved.waitMs)
        }
    }

    private fun timing(shown: LastResult?, fill: BoardFill?): List<TimingPart> {
        val parts = TimingParts()
        val lines = when (shown) {
            is ShowResult -> shown.lines
            is ReloadResult.CompileFailed -> shown.lines
            else -> null
        }
        val bigLines = lines?.takeIf { it > BIG_FILE_LINES }
        when (shown) {
            is ShowResult -> parts.show(shown, fill?.takeIf { it.since == shown.startedAtMs }, bigLines)
            is ReloadResult.CompileFailed -> parts.compileFailed(shown, bigLines)
            is Settled, null -> {}
        }
        return parts.result()
    }

    private fun TimingParts.show(shown: ShowResult, fill: BoardFill?, bigLines: Int?) {
        val compile = shown.shot.compile
        val literals = compile?.exitCode == CompileResult.LITERALS
        detect(shown.timing)
        add(phrase(if (literals) "timing.literals" else "timing.compile"), compile?.ms)
        add(phrase("timing.task"), shown.shot.out.taskMs)
        add(phrase(if (shown.shot.out.freshLoader) "timing.loaderRender" else "timing.render"), shown.shot.out.renderMs)
        val cold = shown.coldMs
        when {
            cold != null -> add(phrase("timing.cold"), cold, COLD_MS, head = true)
            compile != null -> {
                val big = bigLines.takeUnless { literals }
                val label = big?.let { phrase("timing.firstBig", "lines" to it) } ?: phrase("timing.first")
                add(label, shown.saveToScreenMs ?: shown.shot.totalMs, saveLimit(big), head = true)
            }
            else -> add(phrase("timing.first"), shown.shot.totalMs, FIRST_MS, head = true)
        }
        fill?.let { add(phrase("timing.board", "n" to it.cards), it.ms, if (cold != null) null else BOARD_MS) }
    }

    private fun TimingParts.compileFailed(shown: ReloadResult.CompileFailed, bigLines: Int?) {
        detect(shown.timing)
        add(phrase("timing.compile"), shown.compile.ms)
        val label = bigLines?.let { phrase("timing.totalBig", "lines" to it) } ?: phrase("timing.total")
        add(label, shown.totalMs + (shown.timing?.let { it.detectMs + it.waitMs } ?: 0), saveLimit(bigLines), head = true)
    }

    private fun saveLimit(bigLines: Int?) = if (bigLines != null) BIG_SAVE_MS else FIRST_MS

    private fun took(ms: Long): String {
        if (ms < 1_000) return "${ms}ms"
        val cs = (ms + 9) / 10
        return String.format(Locale.ROOT, "%d.%02d", cs / 100, cs % 100).trimEnd('0').trimEnd('.') + "s"
    }

    private fun settleLine(stats: Map<String, Any?>): Phrase? =
        stats["frames"]?.let { phrase("status.settle", "frames" to it, "tick" to stats["tickMs"]) }

    private const val FIRST_MS = 1_000L
    private const val BIG_SAVE_MS = 2_000L
    private const val BIG_FILE_LINES = 640
    private const val BOARD_MS = 3_000L
    private const val COLD_MS = 5_000L

    private fun focusFailure(last: LastResult?, focusId: String?): Phrase? = when (last) {
        is ShowResult -> last.shot.out.takeIf { !it.ok && it.preview.previewId == focusId }?.let { failureText(it.failure?.name, it.message, 1600) }
        is ReloadResult.CompileFailed -> failureText("COMPILE", Verbatim(last.compile.messages), 1600)
        else -> null
    }

    private fun failureText(kind: String?, message: Phrase?, limit: Int) =
        phrase("failure.detail", "kind" to failText(kind), "message" to (message?.clip(limit) ?: Verbatim("")))

    private fun Phrase.firstLine(): Phrase = when (this) {
        is Verbatim -> Verbatim(text.lineSequence().first())
        is Keyed -> if (key == LINES) (args.getValue("head") as Phrase).firstLine() else map { it.lineSequence().first() }
    }

    private fun Phrase.clip(limit: Int): Phrase {
        var left = limit
        fun take(text: String) = text.take(left.coerceAtLeast(0)).also { left -= it.length }
        fun cut(phrase: Phrase): Phrase = when (phrase) {
            is Verbatim -> Verbatim(take(phrase.text))
            is Keyed -> phrase.copy(args = phrase.args.mapValues { (_, value) -> if (value is Phrase) cut(value) else plainOr(value, ::take) })
        }
        return cut(this)
    }

    private fun Keyed.map(change: (String) -> String): Keyed = copy(args = args.mapValues { (_, value) ->
        when (value) {
            is Verbatim -> Verbatim(change(value.text))
            is Keyed -> value.map(change)
            else -> plainOr(value, change)
        }
    })

    private fun plainOr(value: Any?, change: (String) -> String): Any? =
        if (value == null || value is Number || value is Boolean) value else change(value.toString())

    private fun clock(at: String?, zone: ZoneId): String = runCatchingCancellable {
        DateTimeFormatter.ofPattern("HH:mm:ss").withZone(zone).format(Instant.parse(at))
    }.getOrDefault(at.orEmpty())

    private fun failText(kind: String?): Phrase = kind?.let { phraseOrNull("failure.$it") ?: Verbatim(it) } ?: phrase("failure")
}

internal data class ViewerSide(
    val stillStamp: Long = 0,
    val choice: PathChoice? = null,
    val branch: String? = null,
    val liveSize: Pair<Int, Int>? = null,
)
