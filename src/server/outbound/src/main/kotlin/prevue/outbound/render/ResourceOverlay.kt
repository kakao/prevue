package prevue.outbound.render

import com.android.ide.common.rendering.api.ArrayResourceValue
import com.android.ide.common.rendering.api.AttrResourceValue
import com.android.ide.common.rendering.api.PluralsResourceValue
import com.android.ide.common.rendering.api.ResourceNamespace
import com.android.ide.common.rendering.api.ResourceReference
import com.android.ide.common.rendering.api.StyleResourceValue
import com.android.ide.common.rendering.api.StyleableResourceValue
import com.android.ide.common.resources.AbstractResourceRepository
import com.android.ide.common.resources.ResourceItem
import com.android.ide.common.resources.ResourceVisitor
import com.android.ide.common.resources.SingleNamespaceResourceRepository
import com.android.ide.common.resources.configuration.FolderConfiguration
import com.android.ide.common.util.PathString
import com.android.resources.ResourceType
import com.android.resources.base.BasicResourceItem
import com.android.resources.base.LoadableResourceRepository
import com.android.resources.base.RepositoryLoader
import com.android.tools.render.Renderer
import com.android.tools.res.CacheableResourceRepository
import com.android.tools.res.LocalResourceRepository
import com.android.tools.res.SingleRepoResourceRepositoryManager
import com.android.tools.res.ids.ResourceIdManager
import com.google.common.collect.ArrayListMultimap
import com.google.common.collect.ImmutableListMultimap
import com.google.common.collect.ListMultimap
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream
import java.io.StringReader
import javax.xml.stream.XMLInputFactory
import javax.xml.stream.XMLStreamConstants
import javax.xml.stream.XMLStreamException
import java.nio.file.Path
import java.util.EnumMap
import java.util.Locale
import kotlinx.coroutines.flow.MutableStateFlow
import prevue.common.runCatchingCancellable
import prevue.domain.model.ResourceEntry
import prevue.domain.model.ResourceKey
import prevue.domain.model.ResourceLookup

internal class ResourceOverlay private constructor(
    private val base: CacheableResourceRepository, private val layered: Layered, private val ids: ResourceIdManager,
) {
    private val items = MutableStateFlow<Map<ResourceKey, ResourceItem>>(emptyMap())
    private var last: Triple<String, String, List<Parsed>>? = null

    private class Parsed(val entry: ResourceEntry, val item: ResourceItem)

    fun parse(file: File, text: String): List<ResourceEntry>? = read(file, text)?.map { it.entry }

    fun lookup(key: ResourceKey): ResourceLookup {
        items.value[key]?.let { return ResourceLookup.Value(canonical(it)) }
        val type = ResourceType.fromClassName(key.type) ?: return ResourceLookup.NoName
        val all = base.getResources(ResourceNamespace.RES_AUTO, type, key.name)
        if (all.isEmpty()) return ResourceLookup.NoName
        val config = FolderConfiguration.getConfigForQualifierString(key.qualifiers) ?: return ResourceLookup.NoConfig
        val i = slotOf(all, config)
        return if (i < 0) ResourceLookup.NoConfig else ResourceLookup.Value(canonical(all[i]))
    }

    fun put(file: File, text: String, keys: Collection<ResourceKey>): Boolean {
        val parsed = read(file, text)?.associateBy { it.entry.key } ?: return false
        val add = keys.map { k -> k to (parsed[k]?.item ?: return false) }
        items.value = items.value + add
        layered.publish(items.value.values)
        return true
    }

    fun idOf(key: ResourceKey): Int? =
        ResourceType.fromClassName(key.type)?.let { ids.getOrGenerateId(ResourceReference(ResourceNamespace.RES_AUTO, it, key.name)) }

    private fun read(file: File, text: String): List<Parsed>? {
        last?.let { (p, t, r) -> if (p == file.path && t == text) return r }
        if (!completeXml(text)) return null
        val f = ValuesFile(file, text)
        if (f.failed) return null
        val r = f.items.map { Parsed(ResourceEntry(ResourceKey(it.type.getName(), it.name, it.configuration.qualifierString), canonical(it)), it) }
        last = Triple(file.path, text, r)
        return r
    }

    private fun canonical(item: ResourceItem): String {
        val v = item.resourceValue ?: return ""
        return when (v) {
            is PluralsResourceValue -> (0 until v.pluralsCount).joinToString(SEP) { "${v.getQuantity(it)}=${v.getValue(it)}" }
            is ArrayResourceValue -> (0 until v.elementCount).joinToString(SEP) { v.getElement(it) }
            is StyleResourceValue -> "${v.parentStyleName}{" + v.definedItems.joinToString(SEP) { "${it.attrName}=${it.value}" } + "}"
            is StyleableResourceValue -> v.allAttributes.joinToString(SEP) { attr(it) }
            is AttrResourceValue -> attr(v)
            else -> when (item.type) {
                ResourceType.COLOR -> color(v.value.orEmpty())
                ResourceType.DIMEN -> dimen(v.value.orEmpty())
                else -> v.value.orEmpty()
            }
        }
    }

    private fun attr(a: AttrResourceValue) = "${a.name}:${a.formats.sorted()}:${a.attributeValues.toSortedMap()}"

    private fun color(s: String): String {
        val t = s.trim()
        if (!t.startsWith("#")) return t
        val h = t.substring(1).lowercase()
        return "#" + when (h.length) {
            3 -> "ff" + h.map { "$it$it" }.joinToString("")
            4 -> h.map { "$it$it" }.joinToString("")
            6 -> "ff$h"
            else -> h
        }
    }

    private fun dimen(s: String): String {
        val m = DIMEN.matchEntire(s.trim()) ?: return s.trim()
        val unit = m.groupValues[2].let { if (it == "dip") "dp" else it }
        return String.format(Locale.ROOT, "%.2f", m.groupValues[1].toDouble()).trimEnd('0').trimEnd('.') + unit
    }

    private class ValuesFile(file: File, text: String) : LocalResourceRepository<File>(""), LoadableResourceRepository {
        private val resDir = file.parentFile.parentFile
        private val table = EnumMap<ResourceType, ListMultimap<String, ResourceItem>>(ResourceType::class.java)
        val items: List<ResourceItem> get() = table.values.flatMap { it.values() }
        var failed = false
            private set

        init {
            val bytes = text.toByteArray()
            object : RepositoryLoader<ValuesFile>(resDir.toPath(), listOf(PathString(file)), ResourceNamespace.RES_AUTO) {
                override fun addResourceItem(item: BasicResourceItem, repository: ValuesFile) {
                    table.getOrPut(item.type) { ArrayListMultimap.create() }.put(item.name, item)
                }
                override fun getInputStream(file: PathString): InputStream = ByteArrayInputStream(bytes)
                override fun handleParsingError(file: PathString, e: Exception) { failed = true }
            }.loadRepositoryContents(this)
        }

        override fun accept(visitor: ResourceVisitor): ResourceVisitor.VisitResult = acceptByResources(table, visitor)
        override fun getNamespace(): ResourceNamespace = ResourceNamespace.RES_AUTO
        override fun getPackageName(): String? = null
        override fun getLibraryName(): String? = null
        override fun getOrigin(): Path = resDir.toPath()
        override fun getResourceUrl(relativeResourcePath: String) = RepositoryLoader.portableFileName(resDir.path) + "/" + relativeResourcePath
        override fun getSourceFile(relativeResourcePath: String, forFileResource: Boolean): PathString = PathString(resDir).resolve(relativeResourcePath)
        override fun containsUserDefinedResources() = true
        override fun getMap(namespace: ResourceNamespace, resourceType: ResourceType): ListMultimap<String, ResourceItem>? =
            if (namespace == ResourceNamespace.RES_AUTO) table[resourceType] else null
        override fun computeResourceDirs(): MutableSet<File> = mutableSetOf(resDir)
    }

    private class Layered(private val base: CacheableResourceRepository) : AbstractResourceRepository(), CacheableResourceRepository {
        private class Layer(val merged: Map<ResourceType, ListMultimap<String, ResourceItem>>, val gen: Long)

        private val layer = MutableStateFlow(Layer(emptyMap(), 0))

        fun publish(items: Collection<ResourceItem>) {
            val merged = items.groupBy { it.type }.mapValues { (type, l) -> merge(type, l.groupBy { it.name }) }
            layer.value = Layer(merged, layer.value.gen + 1)
        }

        private fun merge(type: ResourceType, over: Map<String, List<ResourceItem>>): ListMultimap<String, ResourceItem> {
            val r = ArrayListMultimap.create(base.getResources(ResourceNamespace.RES_AUTO, type))
            for ((name, list) in over) {
                val have = r.get(name)
                for (item in list) {
                    val i = slotOf(have, item.configuration)
                    if (i >= 0) have[i] = item else have.add(item)
                }
            }
            return ImmutableListMultimap.copyOf(r)
        }

        override val modificationCount: Long get() = base.modificationCount + layer.value.gen
        override fun getNamespaces(): Set<ResourceNamespace> = base.namespaces

        override fun getResourcesInternal(namespace: ResourceNamespace, resourceType: ResourceType): ListMultimap<String, ResourceItem> =
            layer.value.merged[resourceType]?.takeIf { namespace == ResourceNamespace.RES_AUTO } ?: base.getResources(namespace, resourceType)

        override fun accept(visitor: ResourceVisitor): ResourceVisitor.VisitResult = base.accept(visitor)
        override fun getPublicResources(namespace: ResourceNamespace, type: ResourceType): Collection<ResourceItem> = base.getPublicResources(namespace, type)
        override fun getLeafResourceRepositories(): Collection<SingleNamespaceResourceRepository> = base.leafResourceRepositories
    }

    companion object {
        internal fun completeXml(text: String): Boolean = try {
            val factory = XMLInputFactory.newDefaultFactory().apply {
                setProperty(XMLInputFactory.SUPPORT_DTD, false)
                setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false)
            }
            val reader = factory.createXMLStreamReader(StringReader(text.removePrefix("\uFEFF")))
            try {
                while (reader.hasNext()) {
                    if (reader.next() == XMLStreamConstants.DTD) throw XMLStreamException("DOCTYPE")
                }
                true
            } finally {
                reader.close()
            }
        } catch (_: XMLStreamException) {
            false
        }

        internal fun slotOf(items: List<ResourceItem>, config: FolderConfiguration): Int {
            val exact = items.indexOfFirst { it.configuration == config }
            if (exact >= 0) return exact
            val bare = unversioned(config)
            val near = items.indices.filter { unversioned(items[it].configuration) == bare }
            return near.singleOrNull() ?: -1
        }

        private fun unversioned(c: FolderConfiguration): FolderConfiguration = FolderConfiguration.copyOf(c).apply { versionQualifier = null }

        private const val SEP = "\u0000"
        private val DIMEN = Regex("""(-?[0-9]*\.?[0-9]+)\s*([a-z]+)""")
        private val MANAGER_FIELDS = listOf("appResources", "projectResources", "moduleResources")

        fun install(renderer: Renderer): ResourceOverlay? = runCatchingCancellable {
            val manager = renderer.module.resourceRepositoryManager as SingleRepoResourceRepositoryManager
            val base = manager.appResources
            val layered = Layered(base)
            val fields = MANAGER_FIELDS.map { SingleRepoResourceRepositoryManager::class.java.getDeclaredField(it).apply { isAccessible = true } }
            fields.forEach { it.set(manager, layered) }
            ResourceOverlay(base, layered, renderer.module.resourceIdManager)
        }.onFailure { System.err.println("[prevue] 리소스 값 핫리로드를 끄고 낡음으로 간다 — 렌더러의 리소스 저장소를 감싸지 못했다: $it") }.getOrNull()
    }
}
