package prevue.infrastructure.bindings

import java.io.File
import dev.zacsweers.metro.AppScope
import dev.zacsweers.metro.Inject
import dev.zacsweers.metro.SingleIn
import prevue.infrastructure.dump.AppIdentity
import prevue.infrastructure.process.Reveal
import prevue.infrastructure.source.GitHead

@SingleIn(AppScope::class)
@Inject
public class TargetCheckout internal constructor(dumps: Dumps, paths: DaemonPaths) {
    public val repoRoot: File = dumps.target.repoRoot
    private val identity = (dumps.app ?: dumps.home).let { AppIdentity(it.manifests, it.resourceDirs.map(::File)) }

    public val outDir: File = paths.out
    public val appName: String? get() = identity.name
    public val appIcon: ByteArray? get() = identity.icon

    public fun branch(): String? = GitHead.read(repoRoot)
    public fun reveal(): Unit = Reveal.open(repoRoot)
}
