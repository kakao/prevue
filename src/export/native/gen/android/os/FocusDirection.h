#pragma once
// 생성: tools/headers/aidl_stub.mts
#include <cstdint>
#include <string>
namespace android::os {
enum class FocusDirection : int32_t {
    UNDEFINED = static_cast<int32_t>(0x00000000),
    BACKWARD = static_cast<int32_t>(0x00000001),
    FORWARD = static_cast<int32_t>(0x00000002),
    LEFT = static_cast<int32_t>(0x00000011),
    UP = static_cast<int32_t>(0x00000021),
    RIGHT = static_cast<int32_t>(0x00000042),
    DOWN = static_cast<int32_t>(0x00000082),
};
}
