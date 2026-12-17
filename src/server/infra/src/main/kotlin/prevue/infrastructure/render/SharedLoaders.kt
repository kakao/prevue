package prevue.infrastructure.render

import com.android.tools.rendering.RenderTask
import com.android.tools.rendering.classloading.ModuleClassLoader
import java.io.File
import kotlin.concurrent.withLock
import prevue.infrastructure.dump.ClasspathSpec
import prevue.application.domain.model.PreviewSpec

internal class SharedLoaders(private val spec: ClasspathSpec, surfaces: RendererSurfaces) {
    enum class Role { LIVE, ASIDE, ISOLATED }

    var currentEmpty = true
        private set
    var current: ClassLoader? = null
    private val pools = mutableMapOf<Role, Shim.Libraries>()
    private val owners = mutableMapOf<ModuleClassLoader, Shim.Libraries>()
    private val active = HashMap<ModuleClassLoader, Int>()
    private val retired = LinkedHashSet<ModuleClassLoader>()

    private val manager: Any = surfaces.manager.value
    private val loaderParent = surfaces.loaderParent.value
    private val sharedLoader = surfaces.sharedLoader.value
    private val sharedLock = surfaces.sharedLock.value

    fun claimedForNewGeneration() {
        currentEmpty = false
    }

    private fun create(role: Role): ModuleClassLoader {
        if (role == Role.ISOLATED) return Shim.isolatedLoader(loaderParent, spec.classPath, spec.projectClassPath)
        val pool = pools.getOrPut(role) { Shim.Libraries(spec.classPath, spec.projectClassPath) }
        check(active.keys.none { owners[it] === pool })
        return pool.create().also { owners[it] = pool }
    }

    fun <T> building(role: Role, build: () -> T): T {
        val own = role == Role.ISOLATED
        val kept = sharedLock.withLock {
            val shared = sharedLoader.get(manager) as ModuleClassLoader?
            val owner = owners[shared]
            if (own || owner == null || owner !== pools[role]) {
                sharedLoader.set(manager, create(role))
                if (!own && shared != null) {
                    retired += shared
                    current = null
                }
            }
            shared
        }
        if (!own) disposeRetired()
        return try {
            build()
        } finally {
            if (own) restore(kept)
        }
    }

    private fun restore(kept: ModuleClassLoader?) = sharedLock.withLock {
        retired += sharedLoader.get(manager) as ModuleClassLoader
        sharedLoader.set(manager, kept)
    }

    fun track(task: RenderTask, lease: RendererLease): ClassLoader? {
        val loader = task.classLoader
        lease.onRelease { try { task.releaseRender() } finally { released(loader) } }
        if (loader is ModuleClassLoader) active[loader] = (active[loader] ?: 0) + 1
        return loader
    }

    private fun released(loader: ClassLoader?) {
        if (loader !is ModuleClassLoader) return
        val remaining = (active[loader] ?: 1) - 1
        if (remaining > 0) active[loader] = remaining else active.remove(loader)
        disposeRetired()
    }

    val cacheHits: Long get() = pools.values.sumOf { it.hits() }

    fun reportBlank(p: PreviewSpec, why: RenderVerdict.Blank, loader: ClassLoader?, gen: Int, tasks: Int) {
        val previewClass = p.fqn.substringBeforeLast('.')
        val overlay = spec.projectClassPath.firstOrNull()?.let { File(it, previewClass.replace('.', '/') + ".class") }
        System.err.println(
            "[prevue] 빈 그림 $why — ${p.fqn} · gen=$gen tasks=$tasks ${describe(loader, previewClass)}" +
                " · 오버레이=${overlay?.takeIf { it.isFile }?.lastModified() ?: "없음"}",
        )
    }

    private fun describe(loader: ClassLoader?, name: String): String =
        "currentEmpty=$currentEmpty current=${loader != null && loader === current} held=${(loader as? ModuleClassLoader)?.hasLoadedClass(name)}"

    fun codeChanged() {
        sharedLock.withLock {
            (sharedLoader.get(manager) as? ModuleClassLoader)?.let { retired += it }
            sharedLoader.set(manager, null)
        }
        currentEmpty = true
        current = null
        disposeRetired()
    }

    fun buildChanged() {
        val old = pools.values.toList()
        pools.clear()
        old.filterNot { it in owners.values }.forEach { it.close() }
        codeChanged()
    }

    private fun disposeRetired() {
        val unused = retired.filter { it !in active }
        for (loader in unused) {
            loader.dispose()
            val pool = owners.remove(loader) ?: continue
            if (pool !in pools.values && pool !in owners.values) pool.close()
        }
        retired.removeAll(unused.toSet())
    }
}
