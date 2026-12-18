package prevue.infrastructure.compile

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.objectweb.asm.ClassWriter
import org.objectweb.asm.Opcodes

class LostMembersTest {
    private fun facade(vararg methods: String, access: Int = Opcodes.ACC_PUBLIC): ByteArray {
        val w = ClassWriter(0)
        w.visit(Opcodes.V17, Opcodes.ACC_PUBLIC or Opcodes.ACC_FINAL, "a/HomeScreenKt", null, "java/lang/Object", null)
        for (m in methods) w.visitMethod(access or Opcodes.ACC_STATIC, m.substringBefore('('), "(" + m.substringAfter('('), null, null).visitEnd()
        w.visitEnd()
        return w.toByteArray()
    }

    @Test fun `빌드의 클래스에만 있는 메서드가 있으면 잃었다`() {
        val built = facade("HomeScreen(Landroidx/compose/runtime/Composer;I)V")
        val compiled = facade("HomeScreen(Landroidx/compose/ui/Modifier;Landroidx/compose/runtime/Composer;II)V", "HomeScreenPreview(Landroidx/compose/runtime/Composer;I)V")
        assertEquals(setOf("HomeScreen(Landroidx/compose/runtime/Composer;I)V"), LostMembers.of(built, compiled))
    }

    @Test fun `빌드의 멤버가 새 클래스에 다 있으면 잃지 않았다`() {
        val built = facade("HomeScreen(Landroidx/compose/runtime/Composer;I)V")
        val compiled = facade("HomeScreen(Landroidx/compose/runtime/Composer;I)V", "HomeScreenPreview(Landroidx/compose/runtime/Composer;I)V")
        assertTrue(LostMembers.of(built, compiled).isEmpty())
    }

    @Test fun `private · synthetic 멤버는 달라도 잃지 않았다`() {
        assertTrue(LostMembers.of(facade("Preview\$lambda\$4(ILandroidx/compose/runtime/Composer;I)Lkotlin/Unit;", access = Opcodes.ACC_PRIVATE), facade()).isEmpty())
        assertTrue(LostMembers.of(facade("access\$x()V", access = Opcodes.ACC_SYNTHETIC), facade()).isEmpty())
    }
}
