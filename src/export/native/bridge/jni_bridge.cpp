#include "jni_bridge.h"
#include <cmath>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <emscripten.h>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>
#include <SkBitmap.h>
#include <SkCanvas.h>
#include <SkColorSpace.h>
#include <SkPaint.h>
#include <SkStream.h>
#include <include/encode/SkPngEncoder.h>
#include <android/graphics/jni_runtime.h>
#include <android-base/logging.h>
#include <android/log.h>
#include <log/log.h>
#include "Path.h"
#include "Properties.h"
#include <android-base/properties.h>
#include <android-base/strings.h>
#include <input/InputDevice.h>
#include <input/KeyCharacterMap.h>

#include "registrars.inc"
namespace android { jobject android_view_InputDevice_create(JNIEnv* env, const InputDeviceInfo& deviceInfo); }
extern "C" void gate_on_started(JNIEnv*);

JNIEnv gate_env;
static JNINativeInterface table{};
static JavaVM gate_vm;
static JNIInvokeInterface vm_table{};
static std::unordered_map<std::string, void*> methods;
static std::unordered_map<std::string, std::unique_ptr<std::string>> metadata;
static std::vector<std::string> classNames, fieldKeys, methodKeys;

static std::string* intern(const std::string& value) {
    auto& slot = metadata[value];
    if (!slot) slot = std::make_unique<std::string>(value);
    return slot.get();
}
static bool isObject(const void* ref) { return reinterpret_cast<uintptr_t>(ref) & 1; }
static jint handle(const void* ref) { return static_cast<jint>(reinterpret_cast<uintptr_t>(ref)); }
static jobject object(jint encoded) { return reinterpret_cast<jobject>(static_cast<uintptr_t>(static_cast<uint32_t>(encoded))); }
static const std::string& name(const void* id) { return *reinterpret_cast<const std::string*>(id); }
[[noreturn]] static void unsupported(const char* what, const std::string& detail = "") {
    fprintf(stderr, "JNI unsupported: %s %s\n", what, detail.c_str());
    abort();
}

EM_JS(char*, js_bytes_out, (const char* kind, int ref), {
    const bytes = globalThis.jni.bytesOut(UTF8ToString(kind), ref);
    const out = _malloc(bytes.length + 1);
    HEAPU8.set(bytes, out);
    HEAPU8[out + bytes.length] = 0;
    return out;
});
EM_JS(int, js_is_instance, (int ref, const char* cls), { return globalThis.jni.callbacks.isInstance(ref, UTF8ToString(cls)) ? 1 : 0; });
EM_JS(int, js_same, (int a, int b), { return globalThis.jni.callbacks.same(a, b) ? 1 : 0; });
EM_JS(int, js_new_ref, (int ref, int global), { return globalThis.jni.callbacks.newRef(ref, global !== 0); });
EM_JS(void, js_delete_ref, (int ref), { globalThis.jni.callbacks.deleteRef(ref); });
EM_JS(int, js_string_length, (int ref), { return globalThis.jni.callbacks.stringValue(ref).length; });
EM_JS(int, js_string_utf_length, (int ref), { return globalThis.jni.modifiedUtf8(globalThis.jni.callbacks.stringValue(ref)).length; });
EM_JS(void, js_string_region, (int ref, int start, int length, jchar* out), {
    const text = globalThis.jni.callbacks.stringValue(ref);
    for (let i = 0; i < length; i++) HEAPU16[(out >> 1) + i] = text.charCodeAt(start + i);
});
EM_JS(int, js_new_string_utf, (const char* bytes), {
    let end = bytes;
    while (HEAPU8[end]) end++;
    return globalThis.jni.callbacks.newString(globalThis.jni.fromModifiedUtf8(HEAPU8.slice(bytes, end)));
});
EM_JS(int, js_new_string_chars, (const jchar* chars, int length), {
    let text = '';
    for (let i = 0; i < length; i++) text += String.fromCharCode(HEAPU16[(chars >> 1) + i]);
    return globalThis.jni.callbacks.newString(text);
});
EM_JS(int, js_array_length, (int ref), { return globalThis.jni.callbacks.arrayLength(ref); });
EM_JS(int, js_array_element_size, (int ref), { return {Z:1, B:1, C:2, S:2, I:4, F:4, J:8, D:8}[globalThis.jni.callbacks.arrayType(ref)]; });
EM_JS(void, js_array_copy, (int ref, int start, int length, void* memory, int toNative), {
    const java = globalThis.jni.callbacks, type = java.arrayType(ref);
    const view = new DataView(HEAPU8.buffer);
    const size = {Z:1, B:1, C:2, S:2, I:4, F:4, J:8, D:8}[type];
    for (let i = 0; i < length; i++) {
        const at = memory + i * size, index = start + i;
        if (toNative) {
            if (type === 'J') { view.setBigInt64(at, java.arrayGetLong(ref, index), true); continue; }
            const value = java.arrayGetNumber(ref, index);
            switch (type) {
                case 'Z': case 'B': view.setInt8(at, value); break;
                case 'C': view.setUint16(at, value, true); break;
                case 'S': view.setInt16(at, value, true); break;
                case 'I': view.setInt32(at, value, true); break;
                case 'F': view.setFloat32(at, value, true); break;
                case 'D': view.setFloat64(at, value, true); break;
            }
        } else {
            if (type === 'J') { java.arraySetLong(ref, index, view.getBigInt64(at, true)); continue; }
            const value = type === 'Z' ? view.getUint8(at) : type === 'B' ? view.getInt8(at) : type === 'C' ? view.getUint16(at, true)
                : type === 'S' ? view.getInt16(at, true) : type === 'I' ? view.getInt32(at, true) : type === 'F' ? view.getFloat32(at, true) : view.getFloat64(at, true);
            java.arraySetNumber(ref, index, value);
        }
    }
});
EM_JS(int, js_array_get, (int ref, int index), { return globalThis.jni.callbacks.arrayGetObject(ref, index); });
EM_JS(void, js_array_set, (int ref, int index, int value), { globalThis.jni.callbacks.arraySetObject(ref, index, value); });
EM_JS(int, js_new_array, (const char* type, int length), { return globalThis.jni.callbacks.newArray(UTF8ToString(type), length); });
EM_JS(int, js_new_object_array, (const char* cls, int length, int initial), { return globalThis.jni.callbacks.newObjectArray(UTF8ToString(cls), length, initial); });
EM_JS(double, js_field_number, (int ref, const char* key), { return globalThis.jni.callbacks.fieldNumber(ref, UTF8ToString(key)); });
EM_JS(void, js_set_field_number, (int ref, const char* key, double value), { globalThis.jni.callbacks.setFieldNumber(ref, UTF8ToString(key), value); });
EM_JS(int64_t, js_field_long, (int ref, const char* key), { return globalThis.jni.callbacks.fieldLong(ref, UTF8ToString(key)); });
EM_JS(void, js_set_field_long, (int ref, const char* key, int64_t value), { globalThis.jni.callbacks.setFieldLong(ref, UTF8ToString(key), value); });
EM_JS(int, js_field_object, (int ref, const char* key), { return globalThis.jni.callbacks.fieldObject(ref, UTF8ToString(key)); });
EM_JS(void, js_set_field_object, (int ref, const char* key, int value), { globalThis.jni.callbacks.setFieldObject(ref, UTF8ToString(key), value); });
EM_JS(int, js_new_throwable, (const char* cls, int message), { return globalThis.jni.callbacks.newThrowable(UTF8ToString(cls), message); });
EM_JS(int, js_direct_address, (int ref), { return globalThis.jni.callbacks.directAddress(ref); });
EM_JS(double, js_direct_capacity, (int ref), { return globalThis.jni.callbacks.directCapacity(ref); });
EM_JS(int, js_new_direct_buffer, (void* address, int size), {
    return globalThis.jni.callbacks.newDirectBuffer(HEAP8.slice(address, address + size), address);
});
EM_JS(int, js_is_throwable, (const char* cls), { return globalThis.jni.callbacks.isThrowableClass(UTF8ToString(cls)) ? 1 : 0; });
EM_JS(void, js_log, (int priority, const char* tag, const char* message), {
    const read = at => { let end = at; while (HEAPU8[end]) end++; return globalThis.jni.fromModifiedUtf8(HEAPU8.slice(at, end)); };
    globalThis.jni.log(priority, tag ? read(tag) : null, read(message));
});
static char* js_class_name(jint ref) { return js_bytes_out("class", ref); }
static char* js_string_utf(jint ref) { return js_bytes_out("string", ref); }
static void js_array_read(jint ref, jint start, jint length, void* out) { js_array_copy(ref, start, length, out, 1); }
static void js_array_write(jint ref, jint start, jint length, const void* in) { js_array_copy(ref, start, length, const_cast<void*>(in), 0); }

static jint pending = 0;

static const std::string& classOf(jclass cls) {
    if (!cls) unsupported("null class");
    if (!isObject(cls)) return name(cls);
    char* value = js_class_name(handle(cls));
    std::string* token = intern(value);
    free(value);
    return *token;
}

static jfieldID fieldId(jclass cls, const char* field, const char* sig, bool isStatic) {
    std::string key = classOf(cls) + "." + field + ":" + sig;
    std::string* token = intern(key);
    fieldKeys.push_back((isStatic ? "static\t" : "instance\t") + key);
    return reinterpret_cast<jfieldID>(token);
}

template <typename T> static T getNumber(jobject ref, jfieldID id) {
    return static_cast<T>(js_field_number(isObject(ref) ? handle(ref) : 0, name(id).c_str()));
}
template <typename T> static void setNumber(jobject ref, jfieldID id, T value) {
    js_set_field_number(isObject(ref) ? handle(ref) : 0, name(id).c_str(), static_cast<double>(value));
}

static std::unordered_map<void*, jint> borrowed;
static void* borrow(jarray array) {
    jint ref = handle(array), length = js_array_length(ref), size = js_array_element_size(ref);
    void* data = malloc(length * size > 0 ? length * size : 1);
    js_array_read(ref, 0, length, data);
    borrowed[data] = js_new_ref(ref, 1);
    return data;
}
static void giveBack(jarray, void* data, jint mode) {
    auto found = borrowed.find(data);
    if (found == borrowed.end()) unsupported("release of unknown array elements");
    jint ref = found->second;
    if (mode != JNI_ABORT) js_array_write(ref, 0, js_array_length(ref), data);
    if (mode != JNI_COMMIT) {
        js_delete_ref(ref);
        borrowed.erase(found);
        free(data);
    }
}


EM_JS(void, js_call_begin, (const char* key), {
    if (globalThis.jni.traceCalls) console.error('[jni] ' + UTF8ToString(key));
    globalThis.jni.callbacks.callBegin();
});
EM_JS(void, js_call_arg_number, (double value), { globalThis.jni.callbacks.callArgNumber(value); });
EM_JS(void, js_call_arg_long, (int64_t value), { globalThis.jni.callbacks.callArgLong(value); });
EM_JS(void, js_call_arg_object, (int ref), { globalThis.jni.callbacks.callArgObject(ref); });
EM_JS(int, js_call_invoke, (int kind, int target, const char* key), { return globalThis.jni.callbacks.callInvoke(kind, target, UTF8ToString(key)); });
EM_JS(double, js_call_result_number, (), { return globalThis.jni.callbacks.callResultNumber(); });
EM_JS(int64_t, js_call_result_long, (), { return globalThis.jni.callbacks.callResultLong(); });
EM_JS(int, js_call_result_object, (), { return globalThis.jni.callbacks.callResultObject(); });

enum CallKind { VIRTUAL = 0, STATIC = 1, NONVIRTUAL = 2, CONSTRUCT = 3 };

static std::vector<char> parameterCodes(const std::string& key) {
    std::vector<char> codes;
    size_t i = key.find('(') + 1;
    while (key[i] != ')') {
        char c = key[i];
        if (c == '[') {
            while (key[i] == '[') i++;
            if (key[i] == 'L') i = key.find(';', i);
            codes.push_back('L');
        } else if (c == 'L') {
            i = key.find(';', i);
            codes.push_back('L');
        } else codes.push_back(c);
        i++;
    }
    return codes;
}

static void pushArgs(const std::string& key, va_list args) {
    for (char c : parameterCodes(key)) {
        switch (c) {
            case 'Z': case 'B': case 'C': case 'S': case 'I': js_call_arg_number(va_arg(args, int)); break;
            case 'F': case 'D': js_call_arg_number(va_arg(args, double)); break;
            case 'J': js_call_arg_long(va_arg(args, jlong)); break;
            default: { jobject o = va_arg(args, jobject); js_call_arg_object(isObject(o) ? handle(o) : 0); }
        }
    }
}

static void pushArgs(const std::string& key, const jvalue* args) {
    int n = 0;
    for (char c : parameterCodes(key)) {
        const jvalue& v = args[n++];
        switch (c) {
            case 'Z': js_call_arg_number(v.z); break;
            case 'B': js_call_arg_number(v.b); break;
            case 'C': js_call_arg_number(v.c); break;
            case 'S': js_call_arg_number(v.s); break;
            case 'I': js_call_arg_number(v.i); break;
            case 'F': js_call_arg_number(v.f); break;
            case 'D': js_call_arg_number(v.d); break;
            case 'J': js_call_arg_long(v.j); break;
            default: js_call_arg_object(isObject(v.l) ? handle(v.l) : 0);
        }
    }
}

static void invoke(int kind, jobject target, jmethodID id) {
    jint error = js_call_invoke(kind, isObject(target) ? handle(target) : 0, name(id).c_str());
    if (error) {
        if (pending) js_delete_ref(pending);
        pending = js_new_ref(error, 1);
        js_delete_ref(error);
    }
}

template <typename T> static T result() {
    if (pending) return T{};
    return static_cast<T>(js_call_result_number());
}
template <> jlong result<jlong>() { return pending ? 0 : js_call_result_long(); }
template <> jobject result<jobject>() { return pending ? nullptr : object(js_call_result_object()); }

template <typename T> static T callV(int kind, jobject target, jmethodID id, va_list args) {
    js_call_begin(name(id).c_str());
    pushArgs(name(id), args);
    invoke(kind, target, id);
    return result<T>();
}
template <typename T> static T callA(int kind, jobject target, jmethodID id, const jvalue* args) {
    js_call_begin(name(id).c_str());
    pushArgs(name(id), args);
    invoke(kind, target, id);
    return result<T>();
}
static void callVoidV(int kind, jobject target, jmethodID id, va_list args) {
    js_call_begin(name(id).c_str());
    pushArgs(name(id), args);
    invoke(kind, target, id);
}
static void callVoidA(int kind, jobject target, jmethodID id, const jvalue* args) {
    js_call_begin(name(id).c_str());
    pushArgs(name(id), args);
    invoke(kind, target, id);
}

#define VARIADIC(Name, Type) \
    static Type call##Name(JNIEnv*, jobject o, jmethodID m, ...) { va_list a; va_start(a, m); Type r = callV<Type>(VIRTUAL, o, m, a); va_end(a); return r; } \
    static Type callStatic##Name(JNIEnv*, jclass, jmethodID m, ...) { va_list a; va_start(a, m); Type r = callV<Type>(STATIC, nullptr, m, a); va_end(a); return r; } \
    static Type callNonvirtual##Name(JNIEnv*, jobject o, jclass, jmethodID m, ...) { va_list a; va_start(a, m); Type r = callV<Type>(NONVIRTUAL, o, m, a); va_end(a); return r; }
VARIADIC(Object, jobject)
VARIADIC(Boolean, jboolean)
VARIADIC(Byte, jbyte)
VARIADIC(Char, jchar)
VARIADIC(Short, jshort)
VARIADIC(Int, jint)
VARIADIC(Long, jlong)
VARIADIC(Float, jfloat)
VARIADIC(Double, jdouble)
static void callVoid(JNIEnv*, jobject o, jmethodID m, ...) { va_list a; va_start(a, m); callVoidV(VIRTUAL, o, m, a); va_end(a); }
static void callStaticVoid(JNIEnv*, jclass, jmethodID m, ...) { va_list a; va_start(a, m); callVoidV(STATIC, nullptr, m, a); va_end(a); }
static void callNonvirtualVoid(JNIEnv*, jobject o, jclass, jmethodID m, ...) { va_list a; va_start(a, m); callVoidV(NONVIRTUAL, o, m, a); va_end(a); }

#define CALLS(Name, Type) \
    table.Call##Name##MethodV = [](JNIEnv*, jobject o, jmethodID m, va_list a) -> Type { return callV<Type>(VIRTUAL, o, m, a); }; \
    table.Call##Name##MethodA = [](JNIEnv*, jobject o, jmethodID m, const jvalue* a) -> Type { return callA<Type>(VIRTUAL, o, m, a); }; \
    table.Call##Name##Method = call##Name; \
    table.CallStatic##Name##MethodV = [](JNIEnv*, jclass, jmethodID m, va_list a) -> Type { return callV<Type>(STATIC, nullptr, m, a); }; \
    table.CallStatic##Name##MethodA = [](JNIEnv*, jclass, jmethodID m, const jvalue* a) -> Type { return callA<Type>(STATIC, nullptr, m, a); }; \
    table.CallStatic##Name##Method = callStatic##Name; \
    table.CallNonvirtual##Name##MethodV = [](JNIEnv*, jobject o, jclass, jmethodID m, va_list a) -> Type { return callV<Type>(NONVIRTUAL, o, m, a); }; \
    table.CallNonvirtual##Name##MethodA = [](JNIEnv*, jobject o, jclass, jmethodID m, const jvalue* a) -> Type { return callA<Type>(NONVIRTUAL, o, m, a); }; \
    table.CallNonvirtual##Name##Method = callNonvirtual##Name;

static void installCalls() {
    CALLS(Object, jobject)
    CALLS(Boolean, jboolean)
    CALLS(Byte, jbyte)
    CALLS(Char, jchar)
    CALLS(Short, jshort)
    CALLS(Int, jint)
    CALLS(Long, jlong)
    CALLS(Float, jfloat)
    CALLS(Double, jdouble)
    table.CallVoidMethodV = [](JNIEnv*, jobject o, jmethodID m, va_list a) { callVoidV(VIRTUAL, o, m, a); };
    table.CallVoidMethodA = [](JNIEnv*, jobject o, jmethodID m, const jvalue* a) { callVoidA(VIRTUAL, o, m, a); };
    table.CallVoidMethod = callVoid;
    table.CallStaticVoidMethodV = [](JNIEnv*, jclass, jmethodID m, va_list a) { callVoidV(STATIC, nullptr, m, a); };
    table.CallStaticVoidMethodA = [](JNIEnv*, jclass, jmethodID m, const jvalue* a) { callVoidA(STATIC, nullptr, m, a); };
    table.CallStaticVoidMethod = callStaticVoid;
    table.CallNonvirtualVoidMethodV = [](JNIEnv*, jobject o, jclass, jmethodID m, va_list a) { callVoidV(NONVIRTUAL, o, m, a); };
    table.CallNonvirtualVoidMethodA = [](JNIEnv*, jobject o, jclass, jmethodID m, const jvalue* a) { callVoidA(NONVIRTUAL, o, m, a); };
    table.CallNonvirtualVoidMethod = callNonvirtualVoid;
    table.NewObjectA = [](JNIEnv*, jclass, jmethodID m, const jvalue* a) -> jobject { return callA<jobject>(CONSTRUCT, nullptr, m, a); };
}

static jobject newObject(jclass cls, jmethodID ctor, va_list args) {
    const std::string& signature = name(ctor);
    const std::string owner = classOf(cls);
    if (signature == owner + ".<init>(Ljava/lang/String;)V" && js_is_throwable(owner.c_str())) {
        jobject message = va_arg(args, jobject);
        return object(js_new_throwable(owner.c_str(), message ? handle(message) : 0));
    }
    return callV<jobject>(CONSTRUCT, nullptr, ctor, args);
}

static jobject newObjectVariadic(JNIEnv*, jclass cls, jmethodID ctor, ...) {
    va_list args;
    va_start(args, ctor);
    jobject result = newObject(cls, ctor, args);
    va_end(args);
    return result;
}


static constexpr int registrarCount = sizeof(registrars) / sizeof(*registrars);
static bool ran[registrarCount];
static int currentRegistrar = -1;
static std::unordered_map<std::string, int> ownerRegistrar;
static std::vector<std::string> registrarRows;
static void runRegistrar(int index) {
    if (ran[index]) return;
    ran[index] = true;
    int saved = currentRegistrar;
    currentRegistrar = index;
    registrars[index].fn(&gate_env);
    currentRegistrar = saved;
}
static void ensureRegistered(const std::string& owner) {
    auto found = ownerRegistrar.find(owner);
    if (found != ownerRegistrar.end()) runRegistrar(found->second);
}

void* gate_lookup(const char* key) {
    std::string text(key);
    ensureRegistered(text.substr(0, text.find('.')));
    auto found = methods.find(text);
    if (found == methods.end()) unsupported("binding not registered", key);
    return found->second;
}

jclass gate_class(const char* name) { return reinterpret_cast<jclass>(intern(name)); }

#define NUMBER_FIELDS(Name, Type) \
    table.Get##Name##Field = [](JNIEnv*, jobject ref, jfieldID id) -> Type { return getNumber<Type>(ref, id); }; \
    table.Set##Name##Field = [](JNIEnv*, jobject ref, jfieldID id, Type value) { setNumber<Type>(ref, id, value); }; \
    table.GetStatic##Name##Field = [](JNIEnv*, jclass, jfieldID id) -> Type { return getNumber<Type>(nullptr, id); }; \
    table.SetStatic##Name##Field = [](JNIEnv*, jclass, jfieldID id, Type value) { setNumber<Type>(nullptr, id, value); };
#define ARRAYS(Name, Type, Code) \
    table.New##Name##Array = [](JNIEnv*, jsize length) -> Type##Array { return reinterpret_cast<Type##Array>(object(js_new_array(Code, length))); }; \
    table.Get##Name##ArrayElements = [](JNIEnv*, Type##Array array, jboolean* copy) -> Type* { if (copy) *copy = JNI_TRUE; return static_cast<Type*>(borrow(array)); }; \
    table.Release##Name##ArrayElements = [](JNIEnv*, Type##Array array, Type* data, jint mode) { giveBack(array, data, mode); }; \
    table.Get##Name##ArrayRegion = [](JNIEnv*, Type##Array array, jsize start, jsize length, Type* out) { js_array_read(handle(array), start, length, out); }; \
    table.Set##Name##ArrayRegion = [](JNIEnv*, Type##Array array, jsize start, jsize length, const Type* in) { js_array_write(handle(array), start, length, in); };

static void installLogger() {
    android::base::SetLogger([](android::base::LogId, android::base::LogSeverity severity, const char* tag, const char*, unsigned int, const char* message) {
        js_log(severity, tag, message);
    });
}

extern "C" {
int gate_init() {
    if (!methods.empty()) return methods.size();
    table.GetVersion = [](JNIEnv*) -> jint { return JNI_VERSION_1_6; };
    table.FindClass = [](JNIEnv*, const char* className) -> jclass {
        classNames.push_back(className);
        return gate_class(className);
    };
    table.GetObjectClass = [](JNIEnv*, jobject ref) -> jclass {
        char* value = js_class_name(handle(ref));
        jclass cls = gate_class(value);
        free(value);
        return cls;
    };
    table.IsInstanceOf = [](JNIEnv*, jobject ref, jclass cls) -> jboolean {
        if (!ref) return JNI_TRUE;
        classNames.push_back(classOf(cls));
        return js_is_instance(handle(ref), classOf(cls).c_str()) ? JNI_TRUE : JNI_FALSE;
    };
    table.IsSameObject = [](JNIEnv*, jobject a, jobject b) -> jboolean {
        if (!isObject(a) || !isObject(b)) return a == b ? JNI_TRUE : JNI_FALSE;
        return js_same(handle(a), handle(b)) ? JNI_TRUE : JNI_FALSE;
    };
    table.NewGlobalRef = [](JNIEnv*, jobject ref) -> jobject { return isObject(ref) ? object(js_new_ref(handle(ref), 1)) : ref; };
    table.NewWeakGlobalRef = [](JNIEnv*, jobject ref) -> jweak { return isObject(ref) ? object(js_new_ref(handle(ref), 1)) : ref; };
    table.NewLocalRef = [](JNIEnv*, jobject ref) -> jobject { return isObject(ref) ? object(js_new_ref(handle(ref), 0)) : ref; };
    table.DeleteGlobalRef = [](JNIEnv*, jobject ref) { if (isObject(ref)) js_delete_ref(handle(ref)); };
    table.DeleteWeakGlobalRef = [](JNIEnv*, jweak ref) { if (isObject(ref)) js_delete_ref(handle(ref)); };
    table.DeleteLocalRef = [](JNIEnv*, jobject ref) { if (isObject(ref)) js_delete_ref(handle(ref)); };
    table.EnsureLocalCapacity = [](JNIEnv*, jint) -> jint { return JNI_OK; };

    table.GetFieldID = [](JNIEnv*, jclass cls, const char* field, const char* sig) { return fieldId(cls, field, sig, false); };
    table.GetStaticFieldID = [](JNIEnv*, jclass cls, const char* field, const char* sig) { return fieldId(cls, field, sig, true); };
    table.GetMethodID = [](JNIEnv*, jclass cls, const char* method, const char* sig) -> jmethodID {
        std::string key = classOf(cls) + "." + method + sig;
        methodKeys.push_back("instance\t" + key);
        return reinterpret_cast<jmethodID>(intern(key));
    };
    table.GetStaticMethodID = [](JNIEnv*, jclass cls, const char* method, const char* sig) -> jmethodID {
        std::string key = classOf(cls) + "." + method + sig;
        methodKeys.push_back("static\t" + key);
        return reinterpret_cast<jmethodID>(intern(key));
    };
    installCalls();
    NUMBER_FIELDS(Boolean, jboolean)
    NUMBER_FIELDS(Byte, jbyte)
    NUMBER_FIELDS(Char, jchar)
    NUMBER_FIELDS(Short, jshort)
    NUMBER_FIELDS(Int, jint)
    NUMBER_FIELDS(Float, jfloat)
    NUMBER_FIELDS(Double, jdouble)
    table.GetLongField = [](JNIEnv*, jobject ref, jfieldID id) -> jlong { return js_field_long(handle(ref), name(id).c_str()); };
    table.SetLongField = [](JNIEnv*, jobject ref, jfieldID id, jlong value) { js_set_field_long(handle(ref), name(id).c_str(), value); };
    table.GetStaticLongField = [](JNIEnv*, jclass, jfieldID id) -> jlong { return js_field_long(0, name(id).c_str()); };
    table.SetStaticLongField = [](JNIEnv*, jclass, jfieldID id, jlong value) { js_set_field_long(0, name(id).c_str(), value); };
    table.GetObjectField = [](JNIEnv*, jobject ref, jfieldID id) -> jobject { return object(js_field_object(handle(ref), name(id).c_str())); };
    table.SetObjectField = [](JNIEnv*, jobject ref, jfieldID id, jobject value) {
        js_set_field_object(handle(ref), name(id).c_str(), value ? handle(value) : 0);
    };
    table.GetStaticObjectField = [](JNIEnv*, jclass, jfieldID id) -> jobject {
        const std::string& key = name(id);
        if (key == "java/lang/Byte.TYPE:Ljava/lang/Class;") return reinterpret_cast<jobject>(intern("byte"));
        return object(js_field_object(0, key.c_str()));
    };
    table.SetStaticObjectField = [](JNIEnv*, jclass, jfieldID id, jobject value) {
        js_set_field_object(0, name(id).c_str(), value ? handle(value) : 0);
    };

    table.NewStringUTF = [](JNIEnv*, const char* bytes) -> jstring { return bytes ? reinterpret_cast<jstring>(object(js_new_string_utf(bytes))) : nullptr; };
    table.NewString = [](JNIEnv*, const jchar* chars, jsize length) -> jstring { return reinterpret_cast<jstring>(object(js_new_string_chars(chars, length))); };
    table.GetStringLength = [](JNIEnv*, jstring text) -> jsize { return js_string_length(handle(text)); };
    table.GetStringUTFLength = [](JNIEnv*, jstring text) -> jsize { return js_string_utf_length(handle(text)); };
    table.GetStringUTFChars = [](JNIEnv*, jstring text, jboolean* copy) -> const char* {
        if (copy) *copy = JNI_TRUE;
        return js_string_utf(handle(text));
    };
    table.ReleaseStringUTFChars = [](JNIEnv*, jstring, const char* bytes) { free(const_cast<char*>(bytes)); };
    table.GetStringChars = [](JNIEnv*, jstring text, jboolean* copy) -> const jchar* {
        if (copy) *copy = JNI_TRUE;
        jsize length = js_string_length(handle(text));
        auto* out = static_cast<jchar*>(malloc((length + 1) * sizeof(jchar)));
        js_string_region(handle(text), 0, length, out);
        out[length] = 0;
        return out;
    };
    table.ReleaseStringChars = [](JNIEnv*, jstring, const jchar* chars) { free(const_cast<jchar*>(chars)); };
    table.GetStringRegion = [](JNIEnv*, jstring text, jsize start, jsize length, jchar* out) { js_string_region(handle(text), start, length, out); };

    table.GetArrayLength = [](JNIEnv*, jarray array) -> jsize { return js_array_length(handle(array)); };
    table.NewObjectArray = [](JNIEnv*, jsize length, jclass cls, jobject initial) -> jobjectArray {
        return reinterpret_cast<jobjectArray>(object(js_new_object_array(classOf(cls).c_str(), length, isObject(initial) ? handle(initial) : 0)));
    };
    table.GetObjectArrayElement = [](JNIEnv*, jobjectArray array, jsize index) -> jobject { return object(js_array_get(handle(array), index)); };
    table.SetObjectArrayElement = [](JNIEnv*, jobjectArray array, jsize index, jobject value) { js_array_set(handle(array), index, value ? handle(value) : 0); };
    ARRAYS(Boolean, jboolean, "Z")
    ARRAYS(Byte, jbyte, "B")
    ARRAYS(Char, jchar, "C")
    ARRAYS(Short, jshort, "S")
    ARRAYS(Int, jint, "I")
    ARRAYS(Long, jlong, "J")
    ARRAYS(Float, jfloat, "F")
    ARRAYS(Double, jdouble, "D")
    table.GetPrimitiveArrayCritical = [](JNIEnv*, jarray array, jboolean* copy) -> void* { if (copy) *copy = JNI_TRUE; return borrow(array); };
    table.ReleasePrimitiveArrayCritical = [](JNIEnv*, jarray array, void* data, jint mode) { giveBack(array, data, mode); };

    table.NewObjectV = [](JNIEnv*, jclass cls, jmethodID ctor, va_list args) -> jobject { return newObject(cls, ctor, args); };
    table.NewObject = newObjectVariadic;
    table.Throw = [](JNIEnv*, jthrowable error) -> jint {
        if (pending) js_delete_ref(pending);
        pending = js_new_ref(handle(error), 1);
        return JNI_OK;
    };
    table.ThrowNew = [](JNIEnv* env, jclass cls, const char* message) -> jint {
        jobject text = message ? env->NewStringUTF(message) : nullptr;
        jint error = js_new_throwable(classOf(cls).c_str(), text ? handle(text) : 0);
        if (text) js_delete_ref(handle(text));
        if (pending) js_delete_ref(pending);
        pending = js_new_ref(error, 1);
        js_delete_ref(error);
        return JNI_OK;
    };
    table.ExceptionCheck = [](JNIEnv*) -> jboolean { return pending ? JNI_TRUE : JNI_FALSE; };
    table.ExceptionOccurred = [](JNIEnv*) -> jthrowable { return pending ? reinterpret_cast<jthrowable>(object(js_new_ref(pending, 0))) : nullptr; };
    table.ExceptionClear = [](JNIEnv*) { if (pending) js_delete_ref(pending); pending = 0; };
    table.ExceptionDescribe = [](JNIEnv*) { if (pending) fprintf(stderr, "JNI pending exception (handle %d)\n", pending); };
    table.FatalError = [](JNIEnv*, const char* message) { fprintf(stderr, "JNI fatal: %s\n", message); abort(); };
    table.GetDirectBufferAddress = [](JNIEnv*, jobject buffer) -> void* {
        return isObject(buffer) ? reinterpret_cast<void*>(static_cast<uintptr_t>(js_direct_address(handle(buffer)))) : nullptr;
    };
    table.GetDirectBufferCapacity = [](JNIEnv*, jobject buffer) -> jlong { return isObject(buffer) ? static_cast<jlong>(js_direct_capacity(handle(buffer))) : -1; };
    table.NewDirectByteBuffer = [](JNIEnv*, void* address, jlong capacity) -> jobject { return object(js_new_direct_buffer(address, static_cast<int>(capacity))); };
    table.MonitorEnter = [](JNIEnv*, jobject) -> jint { return JNI_OK; };
    table.MonitorExit = [](JNIEnv*, jobject) -> jint { return JNI_OK; };
    table.GetJavaVM = [](JNIEnv*, JavaVM** vm) -> jint { *vm = &gate_vm; return JNI_OK; };
    table.RegisterNatives = [](JNIEnv*, jclass cls, const JNINativeMethod* entries, jint count) -> jint {
        const std::string& owner = classOf(cls);
        for (int i = 0; i < count; ++i) methods[owner + "." + entries[i].name + entries[i].signature] = entries[i].fnPtr;
        if (currentRegistrar >= 0) {
            ownerRegistrar.emplace(owner, currentRegistrar);
            registrarRows.push_back(std::string(registrars[currentRegistrar].name) + "\t" + owner);
        }
        return JNI_OK;
    };
    gate_env.functions = &table;

    vm_table.GetEnv = [](JavaVM*, void** env, jint) -> jint { *env = &gate_env; return JNI_OK; };
    vm_table.AttachCurrentThread = [](JavaVM*, JNIEnv** env, void*) -> jint { *env = &gate_env; return JNI_OK; };
    vm_table.AttachCurrentThreadAsDaemon = vm_table.AttachCurrentThread;
    vm_table.DetachCurrentThread = [](JavaVM*) -> jint { return JNI_OK; };
    gate_vm.functions = &vm_table;

    android::base::InitLogging(nullptr, android::base::StderrLogger);
    installLogger();
    init_android_graphics();
    for (int i = 0; i < registrarCount; ++i) if (!strcmp(registrars[i].name, "android.graphics.Graphics")
            || !strcmp(registrars[i].name, "android.graphics.CreateJavaOutputStreamAdaptor")) runRegistrar(i);
    return methods.size();
}

int gate_register_all() {
    gate_init();
    for (int i = 0; i < registrarCount; ++i) runRegistrar(i);
    return methods.size();
}

void gate_map_owner(const char* registrar, const char* owner) {
    for (int i = 0; i < registrarCount; ++i) {
        if (!strcmp(registrars[i].name, registrar)) {
            ownerRegistrar.emplace(owner, i);
            return;
        }
    }
    unsupported("unknown registrar", registrar);
}

static void initKeyboard() {
    std::vector<std::string> paths;
    for (const std::string& path : android::base::Split(android::base::GetProperty("ro.keyboard.paths", ""), ",")) if (!path.empty()) paths.push_back(path);
    jobjectArray devices = gate_env.NewObjectArray(paths.size(), gate_env.FindClass("android/view/InputDevice"), nullptr);
    int id = 1;
    for (const std::string& path : paths) {
        auto map = android::KeyCharacterMap::load(path, android::KeyCharacterMap::Format::BASE);
        android::InputDeviceInfo info;
        info.initialize(id, 0, 0, android::InputDeviceIdentifier(), "keyboard " + std::to_string(id), true, false, false, android::ui::LogicalDisplayId::DEFAULT);
        info.setKeyboardType(AINPUT_KEYBOARD_TYPE_ALPHABETIC);
        if (map.ok()) info.setKeyCharacterMap(std::move(*map));
        else fprintf(stderr, "keyboard map %s: %s\n", path.c_str(), map.error().message().c_str());
        jobject device = android::android_view_InputDevice_create(&gate_env, info);
        if (device) gate_env.SetObjectArrayElement(devices, id - 1, device);
        id++;
    }
    jclass bridge = gate_env.FindClass("com/android/layoutlib/bridge/Bridge");
    gate_env.CallStaticVoidMethod(bridge, gate_env.GetStaticMethodID(bridge, "setInputManager", "([Landroid/view/InputDevice;)V"), devices);
}

int gate_on_load() {
    gate_init();
    for (int i = 0; i < registrarCount; ++i) {
        runRegistrar(i);
        if (pending) return -1;
    }
    jclass bridge = gate_env.FindClass("com/android/layoutlib/bridge/Bridge");
    jmethodID set = gate_env.GetStaticMethodID(bridge, "setSystemProperties", "()V");
    gate_env.CallStaticVoidMethod(bridge, set);
    if (pending) return -1;
    gate_on_started(&gate_env);
    installLogger();
    if (pending) return -1;
    initKeyboard();
    return pending ? -1 : 0;
}

jint gate_pending() { return pending; }
void gate_clear_pending() { pending = 0; }

void gate_start_runtime() {
    gate_init();
    ensureRegistered("android/graphics/Bitmap");
    gate_on_started(&gate_env);
    installLogger();
}

int gate_call_class_init(const char* key) {
    auto found = methods.find(key);
    if (found == methods.end()) return 0;
    std::string text(key);
    reinterpret_cast<void (*)(JNIEnv*, jclass)>(found->second)(&gate_env, gate_class(text.substr(0, text.find('.')).c_str()));
    return 1;
}

uintptr_t gate_method_pointer(const char* key) {
    auto found = methods.find(key);
    return found == methods.end() ? 0 : reinterpret_cast<uintptr_t>(found->second);
}

const char* gate_registry() {
    static std::string out;
    out.clear();
    for (auto& value : classNames) out += "class\t" + value + "\n";
    for (auto& value : fieldKeys) out += "field\t" + value + "\n";
    for (auto& entry : methods) out += "method\t" + entry.first + "\n";
    for (auto& value : registrarRows) out += "registrar\t" + value + "\n";
    for (auto& value : methodKeys) out += "methodid\t" + value + "\n";
    return out.c_str();
}

void gate_free(jlong fn, jlong ptr) {
    if (fn) reinterpret_cast<void (*)(void*)>(static_cast<uintptr_t>(fn))(reinterpret_cast<void*>(static_cast<uintptr_t>(ptr)));
}

static void dispose_motion_event(void* ptr) {
    using Dispose = void (*)(JNIEnv*, jclass, jlong);
    reinterpret_cast<Dispose>(gate_lookup("android/view/MotionEvent.nativeDispose(J)V"))(
            &gate_env, gate_class("android/view/MotionEvent"), static_cast<jlong>(reinterpret_cast<uintptr_t>(ptr)));
}
jlong gate_motion_event_disposer() { return static_cast<jlong>(reinterpret_cast<uintptr_t>(&dispose_motion_event)); }

int gate_rt_animations_enabled() { return android::uirenderer::Properties::enableRTAnimations ? 1 : 0; }
int gate_color_space_matches(jlong ptr, int named) {
    auto* space = reinterpret_cast<SkColorSpace*>(static_cast<uintptr_t>(ptr));
    skcms_TransferFunction fn;
    skcms_Matrix3x3 xyz;
    space->transferFn(&fn);
    if (!space->toXYZD50(&xyz)) return 0;
    const skcms_TransferFunction& wantFn = SkNamedTransferFn::kSRGB;
    const skcms_Matrix3x3& wantXyz = named == 0 ? SkNamedGamut::kSRGB : SkNamedGamut::kDisplayP3;
    const float got[] = {fn.g, fn.a, fn.b, fn.c, fn.d, fn.e, fn.f}, want[] = {wantFn.g, wantFn.a, wantFn.b, wantFn.c, wantFn.d, wantFn.e, wantFn.f};
    for (int i = 0; i < 7; i++) if (std::fabs(got[i] - want[i]) > 1e-3f) return 0;
    for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) if (std::fabs(xyz.vals[r][c] - wantXyz.vals[r][c]) > 1e-3f) return 0;
    return 1;
}

void gate_render(jlong path) {
    SkBitmap bitmap;
    bitmap.allocPixels(SkImageInfo::MakeN32Premul(256, 256));
    SkCanvas canvas(bitmap);
    canvas.clear(0xfff3f1f8);
    SkPaint paint;
    paint.setAntiAlias(true);
    paint.setColor(0xff1e88e5);
    canvas.drawPath(*android::AsSkPath(path), paint);
    SkFILEWStream output("/frame.png");
    if (!SkPngEncoder::Encode(&output, bitmap.pixmap(), {})) abort();
    output.flush();
}
}
