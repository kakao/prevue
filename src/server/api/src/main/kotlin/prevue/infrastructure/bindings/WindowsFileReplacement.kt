package prevue.infrastructure.bindings

import com.sun.jna.Memory
import com.sun.jna.Native
import com.sun.jna.Pointer
import com.sun.jna.WString
import com.sun.jna.win32.StdCallLibrary
import java.nio.file.FileSystemException
import java.nio.file.Path

private const val DELETE_ACCESS = 0x10000
private const val SHARE_ALL = 7
private const val OPEN_EXISTING = 3
private const val FILE_ATTRIBUTE_NORMAL = 0x80
private const val FILE_RENAME_INFO_EX = 22
private const val FILE_RENAME_REPLACE_IF_EXISTS = 0x01
private const val FILE_RENAME_POSIX_SEMANTICS = 0x02

private interface Kernel32 : StdCallLibrary {
    // 외부: Win32 CreateFileW는 매개변수 7개를 정해진 순서로 받는다.
    @Suppress("LongParameterList")
    fun CreateFileW(
        path: WString,
        access: Int,
        sharing: Int,
        security: Pointer?,
        disposition: Int,
        attributes: Int,
        template: Pointer?,
    ): Pointer
    fun SetFileInformationByHandle(handle: Pointer, type: Int, information: Pointer, size: Int): Int
    fun CloseHandle(handle: Pointer): Int
}

private val kernel32 = Native.load("kernel32", Kernel32::class.java)

public fun replaceWindowsSessionFile(source: Path, target: Path) {
    val name = target.toAbsolutePath().toString()
    // 외부: FILE_RENAME_INFO의 Flags 뒤에는 포인터 경계에 맞춘 RootDirectory 핸들이 온다.
    val lengthOffset = 2L * Native.POINTER_SIZE
    val nameOffset = lengthOffset + Int.SIZE_BYTES
    val nameBytes = name.length * Char.SIZE_BYTES
    Memory(nameOffset + nameBytes + Char.SIZE_BYTES).use { information ->
        information.clear()
        information.setInt(0, FILE_RENAME_REPLACE_IF_EXISTS or FILE_RENAME_POSIX_SEMANTICS)
        information.setInt(lengthOffset, nameBytes)
        information.setWideString(nameOffset, name)
        val handle = kernel32.CreateFileW(
            WString(source.toAbsolutePath().toString()), DELETE_ACCESS, SHARE_ALL, null, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, null,
        )
        if (Pointer.nativeValue(handle) == -1L) throw FileSystemException(source.toString(), null, "CreateFileW: ${Native.getLastError()}")
        try {
            if (kernel32.SetFileInformationByHandle(handle, FILE_RENAME_INFO_EX, information, information.size().toInt()) == 0) {
                throw FileSystemException(source.toString(), target.toString(), "FileRenameInfoEx: ${Native.getLastError()}")
            }
        } finally {
            kernel32.CloseHandle(handle)
        }
    }
}
