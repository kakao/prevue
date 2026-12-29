#pragma once
#include <jni.h>
extern JNIEnv gate_env;
void* gate_lookup(const char* key);
jclass gate_class(const char* name);
inline jobject gate_object(jint encoded) { return reinterpret_cast<jobject>(static_cast<uintptr_t>(static_cast<uint32_t>(encoded))); }
inline jint gate_handle(const void* ref) { return static_cast<jint>(reinterpret_cast<uintptr_t>(ref)); }
