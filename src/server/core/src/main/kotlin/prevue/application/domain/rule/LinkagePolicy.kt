package prevue.application.domain.rule

import prevue.application.domain.model.FailureKind
import prevue.application.domain.model.RenderOutput

object LinkagePolicy {
    fun missingMember(out: RenderOutput): Pair<String, String>? {
        if (out.failure != FailureKind.EXCEPTION) return null
        val (owner, member) = MISSING_MEMBER.find(out.message?.text.orEmpty())?.destructured ?: return null
        return owner to member
    }

    private val MISSING_MEMBER = Regex("""(?:Exception raised during rendering|NoSuchMethodError): '\S+ ([\w.$]+)\.([\w$]+)\(""")
}
