package prevue

import dev.zacsweers.metro.Assisted
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.Named
import dev.zacsweers.metro.Provides

@Inject
class InjectedConstructorSeed(
    @Named("named") val named: Int = 1,
    @param:LintQualifier val qualified: Int = 2,
    @Assisted val assisted: Int = 3,
    @IntRange(from = 0) val unqualified: Int = 4, // 잡는다 InjectedDefault
)

class InjectedExplicitConstructorSeed @Inject constructor(val unqualified: Int = 5) // 잡는다 InjectedDefault

class InjectedMemberSeed {
    @Inject
    fun member(unqualified: Int = 6) = unqualified // 잡는다 InjectedDefault

    fun regular(defaulted: Int = 7) = defaulted
}

@Provides
fun provided(unqualified: Int = 8) = unqualified // 잡는다 InjectedDefault
