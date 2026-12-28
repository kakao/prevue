import ctypes as c
from ctypes import wintypes as w
from functools import lru_cache
import msvcrt
import os
import stat
import time


advapi = c.WinDLL("advapi32", use_last_error=True)
kernel = c.WinDLL("kernel32", use_last_error=True)
PVOID = c.c_void_p
PPVOID = c.POINTER(PVOID)
LPDWORD = c.POINTER(w.DWORD)


class SecurityAttributes(c.Structure):
    _fields_ = [("length", w.DWORD), ("descriptor", PVOID), ("inherit", w.BOOL)]


class Acl(c.Structure):
    _fields_ = [("revision", w.BYTE), ("reserved", w.BYTE), ("size", w.WORD),
                ("count", w.WORD), ("padding", w.WORD)]


def bind(dll, name, result, *arguments):
    function = getattr(dll, name)
    function.restype = result
    function.argtypes = arguments
    return function


current_process = bind(kernel, "GetCurrentProcess", w.HANDLE)
close_handle = bind(kernel, "CloseHandle", w.BOOL, w.HANDLE)
free = bind(kernel, "LocalFree", PVOID, PVOID)
create_directory = bind(kernel, "CreateDirectoryW", w.BOOL, w.LPCWSTR, c.POINTER(SecurityAttributes))
create_file = bind(kernel, "CreateFileW", w.HANDLE, w.LPCWSTR, w.DWORD, w.DWORD,
                   c.POINTER(SecurityAttributes), w.DWORD, w.DWORD, w.HANDLE)
open_token = bind(advapi, "OpenProcessToken", w.BOOL, w.HANDLE, w.DWORD, c.POINTER(w.HANDLE))
token_info = bind(advapi, "GetTokenInformation", w.BOOL, w.HANDLE, c.c_int, PVOID, w.DWORD, LPDWORD)
sid_string = bind(advapi, "ConvertSidToStringSidW", w.BOOL, PVOID, PPVOID)
descriptor_from_string = bind(advapi, "ConvertStringSecurityDescriptorToSecurityDescriptorW", w.BOOL,
                              w.LPCWSTR, w.DWORD, PPVOID, LPDWORD)
file_security = bind(advapi, "GetNamedSecurityInfoW", w.DWORD, w.LPCWSTR, c.c_int, w.DWORD,
                     PPVOID, PPVOID, PPVOID, PPVOID, PPVOID)
get_ace = bind(advapi, "GetAce", w.BOOL, PVOID, w.DWORD, PPVOID)


def string_of(sid):
    value = PVOID()
    if not sid_string(sid, c.byref(value)):
        raise c.WinError(c.get_last_error())
    try:
        return c.wstring_at(value)
    finally:
        free(value)


@lru_cache(maxsize=1)
def user_sid():
    token = w.HANDLE()
    if not open_token(current_process(), 0x0008, c.byref(token)):
        raise c.WinError(c.get_last_error())
    try:
        size = w.DWORD()
        token_info(token, 1, None, 0, c.byref(size))
        buffer = c.create_string_buffer(size.value)
        if not token_info(token, 1, buffer, size, c.byref(size)):
            raise c.WinError(c.get_last_error())
        return string_of(PVOID.from_buffer(buffer).value)
    finally:
        close_handle(token)


def private_descriptor(inheritance):
    descriptor = PVOID()
    user = user_sid()
    if not descriptor_from_string(f"O:{user}D:P(A;{inheritance};FA;;;{user})", 1, c.byref(descriptor), None):
        raise c.WinError(c.get_last_error())
    return descriptor


def make_private_directory(path):
    descriptor = private_descriptor("OICI")
    try:
        attributes = SecurityAttributes(c.sizeof(SecurityAttributes), descriptor, False)
        if not create_directory(str(path), c.byref(attributes)):
            error = c.get_last_error()
            if error != 183:
                raise c.WinError(error)
    finally:
        free(descriptor)


def make_private_tree(path):
    try:
        make_private_directory(path)
    except FileNotFoundError:
        if path == path.parent:
            raise
        make_private_tree(path.parent)
        make_private_directory(path)


def text_io(handle, flags, mode):
    if handle == PVOID(-1).value:
        raise c.WinError(c.get_last_error())
    try:
        fd = msvcrt.open_osfhandle(handle, flags | os.O_BINARY)
    except OSError:
        close_handle(handle)
        raise
    return os.fdopen(fd, mode, encoding="utf-8", errors="replace" if mode == "r" else "strict")


def replace_file(temporary, path):
    for attempt in range(10):
        try:
            os.replace(temporary, path)
            return
        except OSError as error:
            if error.winerror not in (5, 32, 33) or attempt == 9:
                raise
            time.sleep(0.03)


def open_shared_file(path):
    handle = create_file(str(path), 0x80000000, 7, None, 3, 0x80, None)
    return text_io(handle, os.O_RDONLY, "r")


def open_private_file(path):
    descriptor = private_descriptor("")
    try:
        attributes = SecurityAttributes(c.sizeof(SecurityAttributes), descriptor, False)
        handle = create_file(str(path), 0x40000000, 0, c.byref(attributes), 1, 0x80, None)
        return text_io(handle, os.O_WRONLY, "w")
    finally:
        free(descriptor)


def check(path, *, private):
    if os.lstat(path).st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise PermissionError(f"Unsafe Prevue authentication path: {path}")
    owner, acl, descriptor = PVOID(), PVOID(), PVOID()
    error = file_security(str(path), 1, 5, c.byref(owner), None, c.byref(acl), None, c.byref(descriptor))
    if error:
        raise c.WinError(error)
    try:
        current = user_sid()
        principals = {current}
        if not private:
            principals.update(("S-1-3-4", "S-1-5-18", "S-1-5-32-544"))
        if not owner or not acl or string_of(owner) != current:
            raise PermissionError(f"Unsafe Prevue authentication path: {path}")
        for index in range(c.cast(acl, c.POINTER(Acl)).contents.count):
            ace = PVOID()
            if not get_ace(acl, index, c.byref(ace)):
                raise c.WinError(c.get_last_error())
            kind = w.BYTE.from_address(ace.value).value
            if kind == 1:
                continue
            if kind != 0 or string_of(ace.value + 8) not in principals:
                raise PermissionError(f"Unsafe Prevue authentication path: {path}")
    finally:
        free(descriptor)
