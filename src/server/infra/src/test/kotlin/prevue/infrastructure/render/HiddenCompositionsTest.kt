package prevue.infrastructure.render

import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class HiddenCompositionsTest {
    @TempDir lateinit var dir: Path

    private fun runtime(composer: String, childSet: String, holder: String = "CompositionContextHolder"): ClassLoader {
        val runtime = "androidx.compose.runtime"
        return JavaFakes.compiled(dir, mapOf(
            "$runtime.tooling.CompositionData" to "public interface CompositionData { Iterable<CompositionGroup> getCompositionGroups(); }",
            "$runtime.tooling.CompositionGroup" to "public interface CompositionGroup extends CompositionData { Iterable<Object> getData(); }",
            "$runtime.RememberObserverHolder" to "public class RememberObserverHolder { Object held;" +
                " public RememberObserverHolder(Object held) { this.held = held; } public Object getWrapped() { return held; } }",
            "$runtime.ScatterSet" to "import java.util.*; public class ScatterSet<E> { Set<E> all = new LinkedHashSet<>();" +
                " public void add(E one) { all.add(one); } public Set<E> asSet() { return all; } }",
            "$runtime.ChildSet" to "public class ChildSet<E> extends $childSet<E> {}",
            "$runtime.$composer" to "public class $composer { tooling.Composition composition;" +
                " public $composer(tooling.Composition composition) { this.composition = composition; }" +
                " public $runtime.tooling.CompositionData getCompositionData() { return composition; }" +
                " public static class Context { ChildSet<$composer> children = new ChildSet<>(); public ChildSet<$composer> getComposers() { return children; } }" +
                " public static class $holder { Context context = new Context(); public Context getRef() { return context; } } }",
            "$runtime.tooling.Composition" to "import java.util.*; public class Composition implements CompositionGroup { String name; List<Object> slots;" +
                " public Composition(String name, Object... slots) { this.name = name; this.slots = List.of(slots); }" +
                " public Iterable<Object> getData() { return slots; } public String toString() { return name; }" +
                " public Iterable<CompositionGroup> getCompositionGroups() {" +
                " return name.endsWith(\"/\") ? List.of() : List.of(new Composition(name + \"/\", slots.toArray())); }" +
                " public static Object context(boolean remembered, Composition... children) {" +
                " $runtime.$composer.$holder held = new $runtime.$composer.$holder();" +
                " for (Composition child : children) held.getRef().getComposers().add(new $runtime.$composer(child));" +
                " return remembered ? new $runtime.RememberObserverHolder(held) : held; }" +
                " public static Composition screen() { Composition label = new Composition(\"label\", \"text\");" +
                " Composition item = new Composition(\"item\", context(true, label));" +
                " return new Composition(\"dialog\", \"text\", context(false, item, new Composition(\"other\"))); } }",
        ).mapValues { (_, body) -> body.replace(" tooling.Composition", " $runtime.tooling.Composition").replace("(tooling.Composition", "($runtime.tooling.Composition") })
    }

    private fun found(loader: ClassLoader): List<String> {
        val dialog = loader.loadClass("androidx.compose.runtime.tooling.Composition").getMethod("screen").invoke(null)
        return HiddenCompositions(loader).joinedTo(setOf(dialog)).map { it.toString() }
    }

    @Test fun `기록에 오른 컴포지션이 품은 자식을 손자까지 한 번씩 찾아 뒤에 잇는다`() {
        assertEquals(listOf("dialog", "item", "other", "label"), found(runtime("ComposerImpl", "java.util.LinkedHashSet")))
    }

    @Test fun `자식 컴포저를 ScatterSet에 담는 판에서도 찾는다`() {
        assertEquals(listOf("dialog", "item", "other", "label"), found(runtime("GapComposer", "ScatterSet")))
    }

    @Test fun `아는 컴포저가 없거나 자식을 쥔 표면이 없으면 열지 못한다`() {
        assertThrows(IllegalStateException::class.java) { HiddenCompositions(runtime("NewComposer", "ScatterSet")) }
        assertThrows(ClassNotFoundException::class.java) { HiddenCompositions(runtime("LinkComposer", "ScatterSet", holder = "NewHolder")) }
    }
}
