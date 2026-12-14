package prevue.infrastructure.dump

import java.io.File
import prevue.application.domain.model.ModuleGraph
import prevue.application.domain.model.ModuleNode
import prevue.application.lang.runCatchingCancellable

internal object WatchGraph {
    fun of(home: ClasspathSpec, base: ClasspathSpec): ModuleGraph {
        val deps = home.projectModules.reversed().mapNotNull { m ->
            runCatchingCancellable { base.dependency(m) }.getOrElse { runCatchingCancellable { home.dependency(m) }.getOrNull() }
        }
        return ModuleGraph(home.project, deps.map { node(it, home.rClassJars) }.filter { it.sourceRoots.isNotEmpty() } + node(home, home.rClassJars))
    }

    fun ofApp(home: ClasspathSpec, app: ClasspathSpec): ModuleGraph {
        val skip = (home.rClassJars + app.rClassJars).toSet()
        val mods = app.projectModules.reversed().mapNotNull { m ->
            if (m == home.project) home else runCatchingCancellable { app.dependency(m) }.getOrNull()
        }
        val nodes = (mods + app).map { node(it, skip) }.filter { it.sourceRoots.isNotEmpty() || it.path == home.project }
        return ModuleGraph(home.project, if (nodes.any { it.path == home.project }) nodes else nodes + node(home, skip))
    }

    private fun node(s: ClasspathSpec, skip: Collection<String>) = ModuleNode(
        s.project, s.sourceRoots,
        s.ownClassPath.filter { it !in skip }.map { File(it) },
        runCatchingCancellable { s.kotlinModuleName }.getOrNull(),
        s.resourceRoots,
        s.isKmp,
    )
}
