#pragma once
// 생성: tools/headers/aidl_stub.mts
#include <cstdint>
#include <string>
namespace android::os {
enum class PointerIconType : int32_t {
    CUSTOM = static_cast<int32_t>(-1),
    TYPE_NULL = static_cast<int32_t>(0),
    NOT_SPECIFIED = static_cast<int32_t>(1),
    ARROW = static_cast<int32_t>(1000),
    CONTEXT_MENU = static_cast<int32_t>(1001),
    HAND = static_cast<int32_t>(1002),
    HELP = static_cast<int32_t>(1003),
    WAIT = static_cast<int32_t>(1004),
    CELL = static_cast<int32_t>(1006),
    CROSSHAIR = static_cast<int32_t>(1007),
    TEXT = static_cast<int32_t>(1008),
    VERTICAL_TEXT = static_cast<int32_t>(1009),
    ALIAS = static_cast<int32_t>(1010),
    COPY = static_cast<int32_t>(1011),
    NO_DROP = static_cast<int32_t>(1012),
    ALL_SCROLL = static_cast<int32_t>(1013),
    HORIZONTAL_DOUBLE_ARROW = static_cast<int32_t>(1014),
    VERTICAL_DOUBLE_ARROW = static_cast<int32_t>(1015),
    TOP_RIGHT_DOUBLE_ARROW = static_cast<int32_t>(1016),
    TOP_LEFT_DOUBLE_ARROW = static_cast<int32_t>(1017),
    ZOOM_IN = static_cast<int32_t>(1018),
    ZOOM_OUT = static_cast<int32_t>(1019),
    GRAB = static_cast<int32_t>(1020),
    GRABBING = static_cast<int32_t>(1021),
    HANDWRITING = static_cast<int32_t>(1022),
    SPOT_HOVER = static_cast<int32_t>(2000),
    SPOT_TOUCH = static_cast<int32_t>(2001),
    SPOT_ANCHOR = static_cast<int32_t>(2002),
};
}
