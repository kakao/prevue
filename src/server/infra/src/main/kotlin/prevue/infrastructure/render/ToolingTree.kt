package prevue.infrastructure.render

import java.lang.reflect.Method
import java.lang.reflect.Proxy
import prevue.common.runCatchingCancellable

internal class ComposeNode(
    val name: String,
    val fileName: String,
    val lineNumber: Int,
    val bounds: List<Int>,
    val packageHash: Int?,
    val layoutInfo: Any?,
    val children: List<ComposeNode>,
    val window: Int = 0,
) {
    val hasArea: Boolean get() = bounds[2] > bounds[0] && bounds[3] > bounds[1]

    fun placedIn(on: ComposeWindow, children: List<ComposeNode>): ComposeNode {
        val moved = if (hasArea || layoutInfo != null) listOf(bounds[0] + on.left, bounds[1] + on.top, bounds[2] + on.left, bounds[3] + on.top) else bounds
        return ComposeNode(name, fileName, lineNumber, moved, packageHash, layoutInfo, children, on.id)
    }

    fun unnamed(): ComposeNode = ComposeNode("", "", -1, bounds, null, layoutInfo, emptyList(), window)
}

internal sealed interface TreeRead {
    class Built(val tree: List<ComposeNode>) : TreeRead
    class Failed(val why: String) : TreeRead
    data object NotCompose : TreeRead
    data object Kept : TreeRead
}

internal class ToolingTree private constructor(adapter: Class<*>) {
    private val loader: ClassLoader? = adapter.classLoader
    private val gaps = mutableListOf<String>()
    private val record = need("ComposeViewAdapter.slotTableRecord") {
        adapter.getDeclaredField("slotTableRecord").apply { isAccessible = true }
    }
    private val store = need("CompositionDataRecord.getStore") { cls(RECORD).getMethod("getStore") }
    private val makeTree = need("CompositionDataTreeKt.makeTree") { cls(TREE).methods.single { it.name == "makeTree" && shapedLikeMakeTree(it) } }
    private val newCache = need("ContextCache.<init>") { makeTree!!.parameterTypes[CACHE_AT].getConstructor() }
    private val location = need("SourceContext.getLocation") { cls(CONTEXT).getMethod("getLocation") }
    private val bounds = need("SourceContext.getBounds") { cls(CONTEXT).getMethod("getBounds") }
    private val sourceFile = need("SourceLocation.getSourceFile") { location!!.returnType.getMethod("getSourceFile") }
    private val lineNumber = need("SourceLocation.getLineNumber") { location!!.returnType.getMethod("getLineNumber") }
    private val edges = EDGES.map { edge -> need("IntRect.$edge") { bounds!!.returnType.getMethod(edge) } }
    private val name = optional { cls(CONTEXT).getMethod("getName") }
    private val packageHash = optional { location!!.returnType.getMethod("getPackageHash") }
    private val groupNode = optional { cls(GROUP).getMethod("getNode") }
    private val layoutInfo = optional { cls(LAYOUT_INFO) }
    private val unit = optional { kotlinUnit(makeTree!!.parameterTypes[PREPARE_AT]) }

    private val hidden = runCatchingCancellable { HiddenCompositions(loader) }

    val missing: String? get() = gaps.firstOrNull()

    fun compositions(adapter: Any, windowed: Boolean): Set<*> {
        val listed = record?.get(adapter)?.let { store?.invoke(it) } as? Set<*> ?: return emptySet<Any>()
        if (!windowed) return listed
        return runCatchingCancellable { hidden.getOrThrow().joinedTo(listed) }.getOrElse {
            hiddenUnread(it.cause ?: it)
            listed
        }
    }

    fun read(adapter: Any, windowed: Boolean): List<ComposeNode> {
        missing?.let { error("ui-tooling surface missing: $it") }
        val composed = compositions(adapter, windowed)
        val tree = makeTree!!
        val prepare = function(tree, PREPARE_AT) { unit }
        val factory = function(tree, FACTORY_AT) { given -> node(given[0], given[1], given[2] as List<*>, given[3] as List<*>?) }
        val result = function(tree, RESULT_AT) { given -> given[1] }
        val roots = tree.invoke(null, composed, prepare, factory, result, newCache!!.newInstance())
        return (roots as List<*>).filterIsInstance<ComposeNode>()
    }

    private fun node(group: Any?, context: Any?, children: List<*>, stitched: List<*>?): ComposeNode {
        val at = location!!.invoke(context)
        val box = bounds!!.invoke(context)
        val node = groupNode?.let { getter -> group?.let { runCatchingCancellable { getter.invoke(it) }.getOrNull() } }
        return ComposeNode(
            name = name?.invoke(context)?.toString() ?: "",
            fileName = at?.let { sourceFile!!.invoke(it) as String? } ?: "",
            lineNumber = at?.let { lineNumber!!.invoke(it) as? Int } ?: -1,
            bounds = edges.map { edge -> (box?.let { edge!!.invoke(it) } as? Number)?.toInt() ?: 0 },
            packageHash = at?.let { packageHash?.invoke(it) as? Int },
            layoutInfo = node?.takeIf { layoutInfo?.isInstance(it) == true },
            children = (children + stitched.orEmpty()).filterIsInstance<ComposeNode>(),
        )
    }

    private fun function(tree: Method, at: Int, body: (Array<out Any?>) -> Any?): Any {
        val type = tree.parameterTypes[at]
        return Proxy.newProxyInstance(type.classLoader, arrayOf(type)) { self, called, args ->
            when (called.name) {
                "invoke" -> body(args.orEmpty())
                "equals" -> self === args?.firstOrNull()
                "hashCode" -> System.identityHashCode(self)
                "toString" -> "prevue tree ${type.simpleName}"
                else -> null
            }
        }
    }

    private fun cls(name: String): Class<*> = Class.forName(name, false, loader)

    private fun <T> need(surface: String, open: () -> T): T? = runCatchingCancellable(open).getOrNull().also { if (it == null) gaps += surface }

    private fun <T> optional(open: () -> T): T? = runCatchingCancellable(open).getOrNull()

    companion object {
        private val trees = object : ClassValue<ToolingTree>() {
            override fun computeValue(type: Class<*>) = ToolingTree(type)
        }

        private val hiddenUnread = WarnOnce("떠 있는 창 안의 서브컴포지션을 찾지 못했다 — 그 안의 게으른 목록 항목이 트리에서 빠진다")

        fun of(adapter: Class<*>): ToolingTree = trees.get(adapter)

        // 외부: 렌더러는 프로젝트 클래스의 kotlin 패키지를 _layoutlib_._internal_.kotlin 으로 옮겨 싣는다
        private fun isKotlinFunction(type: Class<*>, arity: Int) = type.isInterface && type.name.endsWith("kotlin.jvm.functions.Function$arity")

        private fun kotlinUnit(function: Class<*>): Any? {
            val kotlin = function.name.removeSuffix("jvm.functions.Function1")
            return Class.forName("${kotlin}Unit", false, function.classLoader).getField("INSTANCE").get(null)
        }

        private fun shapedLikeMakeTree(method: Method): Boolean {
            val types = method.parameterTypes
            return types.size == CACHE_AT + 1 && types[0] == Set::class.java && types[CACHE_AT].name == CACHE &&
                isKotlinFunction(types[PREPARE_AT], 1) && isKotlinFunction(types[FACTORY_AT], 4) && isKotlinFunction(types[RESULT_AT], 3)
        }

        private const val RECORD = "androidx.compose.ui.tooling.CompositionDataRecord"
        private const val TREE = "androidx.compose.ui.tooling.data.CompositionDataTreeKt"
        private const val CACHE = "androidx.compose.ui.tooling.data.ContextCache"
        private const val CONTEXT = "androidx.compose.ui.tooling.data.SourceContext"
        private const val GROUP = "androidx.compose.runtime.tooling.CompositionGroup"
        private const val LAYOUT_INFO = "androidx.compose.ui.layout.LayoutInfo"
        private const val PREPARE_AT = 1
        private const val FACTORY_AT = 2
        private const val RESULT_AT = 3
        private const val CACHE_AT = 4
        private val EDGES = listOf("getLeft", "getTop", "getRight", "getBottom")
    }
}
