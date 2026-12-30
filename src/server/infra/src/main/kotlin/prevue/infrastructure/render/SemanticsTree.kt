package prevue.infrastructure.render

import android.view.View
import android.view.ViewGroup
import java.lang.reflect.Method
import kotlin.math.roundToInt
import prevue.domain.model.Progress
import prevue.domain.model.SemanticNode
import prevue.domain.model.Semantics
import prevue.common.runCatchingCancellable

internal object SemanticsTree {
    class Read(val nodes: List<SemanticNode>, val failure: Throwable?)

    fun read(root: View, window: ComposeWindow = ComposeWindow.CONTENT): Read {
        val view = composeView(root) ?: return Read(emptyList(), null)
        val keys = Keys(view.javaClass.classLoader)
        val owner = view.javaClass.getMethod("getSemanticsOwner").invoke(view)
        val top = owner.javaClass.getMethod("getRootSemanticsNode").invoke(owner)
        var failure: Throwable? = null
        val nodes = buildList {
            fun walk(node: Any) {
                if (!placed(node)) return
                runCatchingCancellable {
                    semantics(node, keys)?.let { said -> box(node)?.let { box -> add(node(box, said, size(node), id(node)).on(window)) } }
                }.onFailure { failure = failure ?: it }
                children(node).forEach { walk(it) }
            }
            walk(top)
        }
        return Read(nodes, failure)
    }

    fun composeView(view: View): View? {
        if (runCatchingCancellable { view.javaClass.getMethod("getSemanticsOwner") }.isSuccess) return view
        if (view !is ViewGroup) return null
        return (0 until view.childCount).firstNotNullOfOrNull { composeView(view.getChildAt(it)) }
    }

    private class Keys(cl: ClassLoader?) {
        private val props = holder(cl, "SemanticsProperties")
        private val acts = holder(cl, "SemanticsActions")
        private fun holder(cl: ClassLoader?, name: String) = Class.forName("androidx.compose.ui.semantics.$name", true, cl).getField("INSTANCE").get(null)
        private fun of(holder: Any, getter: String): Any? = runCatchingCancellable { holder.javaClass.getMethod(getter).invoke(holder) }.getOrNull()
        val text = of(props, "getText")
        val contentDescription = of(props, "getContentDescription")
        val stateDescription = of(props, "getStateDescription")
        val editableText = of(props, "getEditableText")
        val heading = of(props, "getHeading")
        val role = of(props, "getRole")
        val testTag = of(props, "getTestTag")
        val selected = of(props, "getSelected")
        val toggleableState = of(props, "getToggleableState")
        val disabled = of(props, "getDisabled")
        val focused = of(props, "getFocused")
        val progress = of(props, "getProgressBarRangeInfo")
        val actions = listOf("click" to "getOnClick", "longClick" to "getOnLongClick", "scrollBy" to "getScrollBy", "setText" to "getSetText")
            .mapNotNull { (name, getter) -> of(acts, getter)?.let { name to it } }
    }

    private fun semantics(node: Any, keys: Keys): Semantics? {
        val config = method(node, "getConfig", 0).invoke(node)
        val contains = method(config, "contains", 1)
        val get = method(config, "get", 1)
        fun has(key: Any?) = key != null && contains.invoke(config, key) as Boolean
        fun value(key: Any?): Any? = if (has(key)) get.invoke(config, key) else null
        fun texts(key: Any?) = (value(key) as? List<*>)?.mapNotNull { it?.toString() }?.takeIf { it.isNotEmpty() }?.joinToString("\n")
        val read = Semantics(
            text = texts(keys.text),
            contentDescription = texts(keys.contentDescription),
            stateDescription = value(keys.stateDescription)?.toString(),
            editableText = value(keys.editableText)?.toString(),
            heading = has(keys.heading),
            role = value(keys.role)?.toString(),
            testTag = value(keys.testTag)?.toString(),
            selected = value(keys.selected) as? Boolean,
            toggleableState = (value(keys.toggleableState) as? Enum<*>)?.name,
            disabled = has(keys.disabled),
            focused = value(keys.focused) == true,
            progress = value(keys.progress)?.let { progress(it) },
            actions = keys.actions.filter { (_, key) -> has(key) }.map { it.first }.toSet(),
        )
        return read.takeUnless { it == Semantics() }
    }

    private fun progress(progress: Any): Progress? = runCatchingCancellable {
        val current = progress.javaClass.getMethod("getCurrent").invoke(progress) as Float
        val range = progress.javaClass.getMethod("getRange").invoke(progress)
        fun end(name: String) = (range.javaClass.getMethod(name).invoke(range) as Number).toFloat()
        val steps = progress.javaClass.getMethod("getSteps").invoke(progress) as Int
        Progress(current, end("getStart"), end("getEndInclusive"), steps)
    }.getOrNull()

    private fun box(node: Any): List<Int>? = runCatchingCancellable {
        val bounds = method(node, "getBoundsInWindow", 0).invoke(node)
        listOf("getLeft", "getTop", "getRight", "getBottom").map { (method(bounds, it, 0).invoke(bounds) as Float).roundToInt() }
    }.getOrNull()?.takeIf { it[2] > it[0] && it[3] > it[1] }

    // 외부: 게으른 목록은 재사용을 기다리는 아이템을 배치하지 않은 채(isDeactivated) 시맨틱 트리에 남겨 두고, 그 박스가 보이는 아이템과 겹친다
    private fun placed(node: Any): Boolean = runCatchingCancellable {
        val layout = method(node, "getLayoutInfo", 0).invoke(node)
        val (isPlaced, isDeactivated) = flags.get(layout.javaClass)
        (isPlaced?.invoke(layout) as? Boolean ?: true) && !(isDeactivated?.invoke(layout) as? Boolean ?: false)
    }.getOrDefault(true)

    private val flags = object : ClassValue<Pair<Method?, Method?>>() {
        override fun computeValue(type: Class<*>): Pair<Method?, Method?> {
            fun named(name: String) = type.methods.firstOrNull { it.name == name && it.parameterCount == 0 }?.also { it.trySetAccessible() }
            return named("isPlaced") to named("isDeactivated")
        }
    }

    private fun node(box: List<Int>, semantics: Semantics, size: Pair<Int, Int>?, id: Int?) =
        SemanticNode(box[0], box[1], box[2], box[3], semantics, size?.first ?: (box[2] - box[0]), size?.second ?: (box[3] - box[1]), id)

    private fun SemanticNode.on(window: ComposeWindow) = copy(
        left = left + window.left, top = top + window.top, right = right + window.left, bottom = bottom + window.top, window = window.id,
    )

    private fun id(node: Any): Int? = runCatchingCancellable { method(node, "getId", 0).invoke(node) as Int }.getOrNull()

    // 외부: SemanticsNode.size 는 IntSize 값 클래스라 JVM 에서 너비(위 32비트)·높이(아래 32비트)를 묶은 long 이고 게터 이름이 맹글링된다
    private fun size(node: Any): Pair<Int, Int>? = runCatchingCancellable {
        val get = sizes.get(node.javaClass) ?: return null
        val packed = get.invoke(node) as Long
        (packed shr 32).toInt() to (packed and 0xFFFFFFFFL).toInt()
    }.getOrNull()

    private val sizes = object : ClassValue<Method?>() {
        override fun computeValue(type: Class<*>): Method? =
            type.methods.firstOrNull { it.parameterCount == 0 && it.name.startsWith("getSize-") && it.returnType == java.lang.Long.TYPE }
    }

    private fun children(node: Any): List<Any> = (method(node, "getChildren", 0).invoke(node) as List<*>).filterNotNull()

    private val methods = object : ClassValue<HashMap<String, Method>>() {
        override fun computeValue(type: Class<*>) = HashMap<String, Method>()
    }

    private fun method(target: Any, name: String, params: Int): Method = methods.get(target.javaClass).getOrPut("$name/$params") {
        target.javaClass.methods.first { it.name == name && it.parameterCount == params }
    }
}
