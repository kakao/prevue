package prevue.application.service

import prevue.application.domain.rule.ScrollPassed
import prevue.application.domain.rule.ScrollUntil
import prevue.application.domain.rule.Scrolling
import prevue.application.port.LiveSession

internal class ScrollRider(private val passage: ScrollPassed, private val seek: Scrolling.Seek?) : LiveLoop.Rider {
    override suspend fun frame(s: LiveSession) = passage.sample(observe(s, passage::needs))

    override suspend fun stop(s: LiveSession, catchUp: suspend () -> Unit): Boolean {
        if (seek == null || !seek.due()) return false
        catchUp()
        return seek.stops(observe(s, seek::needs))
    }

    private suspend fun observe(s: LiveSession, needs: (ScrollUntil.Observed) -> ScrollUntil.Source?): ScrollUntil.Observed {
        var seen = ScrollUntil.Observed()
        while (true) {
            seen = when (needs(seen) ?: return seen) {
                ScrollUntil.Source.LISTS -> seen.copy(lists = s.lists())
                ScrollUntil.Source.SEMANTICS -> seen.copy(semantics = s.semantics())
                ScrollUntil.Source.TREE -> seen.copy(tree = s.look().tree)
            }
        }
    }
}
