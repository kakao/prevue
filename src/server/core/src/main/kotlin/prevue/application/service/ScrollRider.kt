package prevue.application.service

import prevue.application.domain.rule.ScrollPassed
import prevue.application.domain.rule.ScrollUntil
import prevue.application.domain.rule.Scrolling
import prevue.application.port.LiveSession

internal class ScrollRider(private val passage: ScrollPassed, private val seek: Scrolling.Seek?) : LiveLoop.Rider {
    override suspend fun frame(session: LiveSession) = passage.sample(observe(session, passage::needs))

    override suspend fun stop(session: LiveSession, catchUp: suspend () -> Unit): Boolean {
        if (seek == null || !seek.due()) return false
        catchUp()
        return seek.stops(observe(session, seek::needs))
    }

    private suspend fun observe(session: LiveSession, needs: (ScrollUntil.Observed) -> ScrollUntil.Source?): ScrollUntil.Observed {
        var seen = ScrollUntil.Observed()
        while (true) {
            seen = when (needs(seen) ?: return seen) {
                ScrollUntil.Source.LISTS -> seen.copy(lists = session.lists())
                ScrollUntil.Source.SEMANTICS -> seen.copy(semantics = session.semantics())
                ScrollUntil.Source.TREE -> seen.copy(tree = session.look().tree)
            }
        }
    }
}
