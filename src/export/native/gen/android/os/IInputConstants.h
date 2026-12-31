#pragma once
// 생성: tools/headers/aidl_stub.mts
#include <cstdint>
#include <string>
namespace android::os {
class IInputConstants {
public:
    static constexpr int32_t UNMULTIPLIED_DEFAULT_DISPATCHING_TIMEOUT_MILLIS = static_cast<int32_t>(5000);
    static constexpr int32_t UNMULTIPLIED_DEFAULT_PRE_ANR_TIMEOUT_WINDOW_MILLIS = static_cast<int32_t>(2000);
    static constexpr int32_t INVALID_BATTERY_CAPACITY = static_cast<int32_t>(-1);
    static constexpr int32_t INVALID_INPUT_EVENT_ID = static_cast<int32_t>(0);
    static constexpr int32_t INVALID_INPUT_DEVICE_ID = static_cast<int32_t>(-2);
    static constexpr int32_t POLICY_FLAG_INJECTED_FROM_ACCESSIBILITY = static_cast<int32_t>(0x20000);
    static constexpr int32_t POLICY_FLAG_KEY_GESTURE_TRIGGERED = static_cast<int32_t>(0x40000);
    static constexpr int32_t POLICY_FLAG_INJECTED_FROM_ACCESSIBILITY_TOOL = static_cast<int32_t>(0x80000);
    static constexpr int32_t INPUT_EVENT_FLAG_CANCELED = static_cast<int32_t>(0x20);
    static constexpr int32_t INPUT_EVENT_FLAG_IS_ACCESSIBILITY_EVENT = static_cast<int32_t>(0x800);
    static constexpr int32_t INPUT_EVENT_FLAG_INJECTED_FROM_ACCESSIBILITY_TOOL = static_cast<int32_t>(0x1000);
    static constexpr int32_t INPUT_EVENT_FLAG_TAINTED = static_cast<int32_t>(0x80000000);
    static constexpr int32_t DEFAULT_MOUSE_WHEEL_ACCELERATION = static_cast<int32_t>(4);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_DEFAULT = static_cast<int32_t>(-1);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_IMPULSE = static_cast<int32_t>(0);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_LSQ1 = static_cast<int32_t>(1);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_LSQ2 = static_cast<int32_t>(2);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_LSQ3 = static_cast<int32_t>(3);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_WLSQ2_DELTA = static_cast<int32_t>(4);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_WLSQ2_CENTRAL = static_cast<int32_t>(5);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_WLSQ2_RECENT = static_cast<int32_t>(6);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_INT1 = static_cast<int32_t>(7);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_INT2 = static_cast<int32_t>(8);
    static constexpr int32_t VELOCITY_TRACKER_STRATEGY_LEGACY = static_cast<int32_t>(9);
    static constexpr int32_t DEVICE_CLASS_KEYBOARD = static_cast<int32_t>(0x00000001);
    static constexpr int32_t DEVICE_CLASS_ALPHAKEY = static_cast<int32_t>(0x00000002);
    static constexpr int32_t DEVICE_CLASS_TOUCH = static_cast<int32_t>(0x00000004);
    static constexpr int32_t DEVICE_CLASS_CURSOR = static_cast<int32_t>(0x00000008);
    static constexpr int32_t DEVICE_CLASS_TOUCH_MT = static_cast<int32_t>(0x00000010);
    static constexpr int32_t DEVICE_CLASS_DPAD = static_cast<int32_t>(0x00000020);
    static constexpr int32_t DEVICE_CLASS_GAMEPAD = static_cast<int32_t>(0x00000040);
    static constexpr int32_t DEVICE_CLASS_SWITCH = static_cast<int32_t>(0x00000080);
    static constexpr int32_t DEVICE_CLASS_JOYSTICK = static_cast<int32_t>(0x00000100);
    static constexpr int32_t DEVICE_CLASS_VIBRATOR = static_cast<int32_t>(0x00000200);
    static constexpr int32_t DEVICE_CLASS_MIC = static_cast<int32_t>(0x00000400);
    static constexpr int32_t DEVICE_CLASS_EXTERNAL_STYLUS = static_cast<int32_t>(0x00000800);
    static constexpr int32_t DEVICE_CLASS_ROTARY_ENCODER = static_cast<int32_t>(0x00001000);
    static constexpr int32_t DEVICE_CLASS_SENSOR = static_cast<int32_t>(0x00002000);
    static constexpr int32_t DEVICE_CLASS_BATTERY = static_cast<int32_t>(0x00004000);
    static constexpr int32_t DEVICE_CLASS_LIGHT = static_cast<int32_t>(0x00008000);
    static constexpr int32_t DEVICE_CLASS_TOUCHPAD = static_cast<int32_t>(0x00010000);
    static constexpr int32_t DEVICE_CLASS_VIRTUAL = static_cast<int32_t>(0x20000000);
    static constexpr int32_t DEVICE_CLASS_EXTERNAL = static_cast<int32_t>(0x40000000);
};
}
