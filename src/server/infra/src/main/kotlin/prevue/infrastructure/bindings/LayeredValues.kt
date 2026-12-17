package prevue.infrastructure.bindings

import dev.zacsweers.metro.Inject
import java.io.File
import prevue.application.domain.model.ResourceEntry
import prevue.application.domain.model.ResourceFile
import prevue.application.domain.model.ResourceKey
import prevue.application.domain.model.ResourceLookup
import prevue.application.port.ResourceValues
import prevue.infrastructure.compile.HotCompiler
import prevue.infrastructure.dump.ClasspathSpec
import prevue.infrastructure.render.BootingEngine
import prevue.infrastructure.render.ResourceOverlay

@Inject
internal class LayeredValues(private val engine: BootingEngine, private val compiler: HotCompiler, private val spec: ClasspathSpec) : ResourceValues {
    private suspend fun overlay(): ResourceOverlay = checkNotNull(engine.overlay())

    override val preparedAtMs: Long? = listOf(File(spec.resourceApkPath), spec.file).filter { it.isFile }.maxOfOrNull { it.lastModified() }

    override suspend fun ready(): Boolean = engine.overlay() != null

    override suspend fun parse(file: ResourceFile, text: String): List<ResourceEntry>? = overlay().parse(File(file.path), text)

    override suspend fun lookup(keys: Collection<ResourceKey>): Map<ResourceKey, ResourceLookup> = overlay().let { o -> keys.associateWith(o::lookup) }

    override suspend fun declare(file: ResourceFile, siblings: Collection<ResourceKey>, keys: Collection<ResourceKey>): Boolean {
        val overlay = overlay()
        val ids = keys.associateWith { overlay.idOf(it) ?: return false }
        return compiler.declareResources(spec.rClassJars.map(::File), file.path, siblings, ids)
    }

    override suspend fun put(file: ResourceFile, text: String, keys: Collection<ResourceKey>): Boolean = overlay().put(File(file.path), text, keys)
}
