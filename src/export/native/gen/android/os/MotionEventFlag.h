#pragma once
// 생성: tools/headers/aidl_stub.mts
#include <cstdint>
#include <string>
#include <android/os/IInputConstants.h>
namespace android::os {
enum class MotionEventFlag : int32_t {
    WINDOW_IS_OBSCURED = static_cast<int32_t>(0x1),
    WINDOW_IS_PARTIALLY_OBSCURED = static_cast<int32_t>(0x2),
    HOVER_EXIT_PENDING = static_cast<int32_t>(0x4),
    IS_GENERATED_GESTURE = static_cast<int32_t>(0x8),
    CANCELED = static_cast<int32_t>(IInputConstants::INPUT_EVENT_FLAG_CANCELED),
    NO_FOCUS_CHANGE = static_cast<int32_t>(0x40),
    PRIVATE_FLAG_SUPPORTS_ORIENTATION = static_cast<int32_t>(0x80),
    PRIVATE_FLAG_SUPPORTS_DIRECTIONAL_ORIENTATION = static_cast<int32_t>(0x100),
    IS_ACCESSIBILITY_EVENT = static_cast<int32_t>(IInputConstants::INPUT_EVENT_FLAG_IS_ACCESSIBILITY_EVENT),
    INJECTED_FROM_ACCESSIBILITY_TOOL = static_cast<int32_t>(IInputConstants::INPUT_EVENT_FLAG_INJECTED_FROM_ACCESSIBILITY_TOOL),
    TAINTED = static_cast<int32_t>(IInputConstants::INPUT_EVENT_FLAG_TAINTED),
    TARGET_ACCESSIBILITY_FOCUS = static_cast<int32_t>(0x40000000),
};
}
