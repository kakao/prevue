#pragma once
// 생성: tools/headers/aidl_stub.mts
#include <cstdint>
#include <string>
namespace android::os {
enum class InputConfig : int32_t {
    DEFAULT = static_cast<int32_t>(0),
    NO_INPUT_CHANNEL = static_cast<int32_t>(1 << 0),
    NOT_VISIBLE = static_cast<int32_t>(1 << 1),
    NOT_FOCUSABLE = static_cast<int32_t>(1 << 2),
    NOT_TOUCHABLE = static_cast<int32_t>(1 << 3),
    DEPRECATED_PREVENT_SPLITTING = static_cast<int32_t>(1 << 4),
    DUPLICATE_TOUCH_TO_WALLPAPER = static_cast<int32_t>(1 << 5),
    IS_WALLPAPER = static_cast<int32_t>(1 << 6),
    PAUSE_DISPATCHING = static_cast<int32_t>(1 << 7),
    TRUSTED_OVERLAY = static_cast<int32_t>(1 << 8),
    WATCH_OUTSIDE_TOUCH = static_cast<int32_t>(1 << 9),
    SLIPPERY = static_cast<int32_t>(1 << 10),
    DISABLE_USER_ACTIVITY = static_cast<int32_t>(1 << 11),
    DROP_INPUT = static_cast<int32_t>(1 << 12),
    DROP_INPUT_IF_OBSCURED = static_cast<int32_t>(1 << 13),
    SPY = static_cast<int32_t>(1 << 14),
    INTERCEPTS_STYLUS = static_cast<int32_t>(1 << 15),
    CLONE = static_cast<int32_t>(1 << 16),
    GLOBAL_STYLUS_BLOCKS_TOUCH = static_cast<int32_t>(1 << 17),
    SENSITIVE_FOR_PRIVACY = static_cast<int32_t>(1 << 18),
    DISPLAY_TOPOLOGY_AWARE = static_cast<int32_t>(1 << 19),
    DO_NOT_PILFER = static_cast<int32_t>(1 << 20),
};
}
