#pragma once
// 생성: tools/headers/aidl_stub.mts
#include <cstdint>
#include <string>
namespace android::os {
enum class InputEventInjectionSync : int32_t {
    NONE = static_cast<int32_t>(0),
    WAIT_FOR_RESULT = static_cast<int32_t>(1),
    WAIT_FOR_FINISHED = static_cast<int32_t>(2),
    ftl_first = static_cast<int32_t>(NONE),
    ftl_last = static_cast<int32_t>(WAIT_FOR_FINISHED),
};
}
