package prevue.application.domain.rule

import prevue.application.domain.model.StaleReason
import prevue.application.domain.model.Phrase
import prevue.application.domain.model.Verbatim
import prevue.application.domain.model.WorkspaceState
import prevue.application.domain.model.phrase
import prevue.application.domain.model.FailureKind
import prevue.application.domain.model.RenderOutput
import prevue.application.domain.model.SourceId
import java.time.Instant

object StaleReasons {
    const val COMPILE = "compile"
    const val BUILD = "build"
    const val RESOURCES = "resources"
    const val BUILD_FILES = "build-files"
    const val EXPECT_ACTUAL = "expect-actual"

    fun compileFailed(at: Instant, files: List<String>, messages: String, hint: Phrase? = null) = reason(at, files,
        phrase("stale.compile"), hint ?: phrase("stale.compile.remedy"),
        messages.lineSequence().firstOrNull { it.isNotBlank() }?.let(::Verbatim))

    fun resources(at: Instant, files: List<String>, shown: SourceId?, why: Phrase? = null) = reason(at, files,
        phrase("stale.resources"), phrase("stale.resources.remedy", "file" to placeholder(shown)), why, missesSave = true)

    fun expectActual(at: Instant, files: List<String>) = reason(at, files,
        phrase("stale.expectActual"), phrase("stale.expectActual.remedy"), missesSave = true)

    fun buildFiles(at: Instant, files: List<String>, shown: SourceId? = null) = reason(at, files,
        phrase("stale.buildFiles"), phrase("stale.buildFiles.remedy", "file" to placeholder(shown)))

    fun missingRClass(at: Instant, out: RenderOutput): StaleReason? {
        if (out.failure != FailureKind.EXCEPTION) return null
        val name = MISSING_CLASS.findAll(out.message?.text.orEmpty()).map { it.groupValues[1].replace('/', '.') }
            .firstOrNull { R_CLASS.containsMatchIn(it) } ?: return null
        val file = out.preview.file
        return reason(at, listOfNotNull(file?.location), phrase("stale.rClass", "name" to name),
            phrase("stale.rClass.remedy", "file" to placeholder(file)))
    }

    private val MISSING_CLASS = Regex("""(?:ClassNotFoundException|NoClassDefFoundError):? ([\w.$/]+)""")
    private val R_CLASS = Regex("""(^|[./])R(\$\w+)?$""")

    fun outputsGone(at: Instant, files: List<String>) = reason(at, files,
        phrase("stale.outputsGone"), phrase("stale.outputsGone.remedy"), pending = true)

    fun buildPending(at: Instant, change: List<String>, own: Boolean) = reason(at, change,
        phrase("stale.buildPending", "who" to who(own)),
        phrase("stale.buildPending.remedy"), pending = true)

    fun classPending(at: Instant, change: List<String>, file: SourceId?, message: Phrase?) = reason(at, change,
        phrase("stale.classPending"),
        phrase("stale.classPending.remedy", "file" to placeholder(file)), message, pending = true)

    fun redrawFailed(at: Instant, change: List<String>, own: Boolean) = reason(at, change,
        phrase("stale.redrawFailed", "who" to who(own)), phrase("stale.redrawFailed.remedy"))

    private fun placeholder(file: SourceId?): Any = file?.location ?: phrase("stale.filePlaceholder")

    private fun who(own: Boolean) = if (own) phrase("stale.who.own") else phrase("stale.who.deps")

    private fun reason(
        at: Instant, files: List<String>, what: Phrase, remedy: Phrase, message: Phrase? = null, pending: Boolean = false, missesSave: Boolean = false,
    ) = StaleReason(files, what, remedy, at.toString(), message, pending, missesSave)
}

val WorkspaceState.buildPending: Boolean get() = stale[StaleReasons.BUILD]?.pending == true
