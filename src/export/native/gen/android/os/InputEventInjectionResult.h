#pragma once
// 생성: tools/headers/aidl_stub.mts
#include <cstdint>
#include <string>
namespace android::os {
enum class InputEventInjectionResult : int32_t {
    PENDING = static_cast<int32_t>(-1),
    SUCCEEDED = static_cast<int32_t>(0),
    TARGET_MISMATCH = static_cast<int32_t>(1),
    FAILED = static_cast<int32_t>(2),
    TIMED_OUT = static_cast<int32_t>(3),
    ftl_first = static_cast<int32_t>(PENDING),
    ftl_last = static_cast<int32_t>(TIMED_OUT),
};
}
