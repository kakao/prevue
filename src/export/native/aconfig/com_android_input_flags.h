#pragma once
// 생성: tools/headers/aconfig_from_binary.mts
#include <stdbool.h>
#define COM_ANDROID_INPUT_FLAGS(FLAG) COM_ANDROID_INPUT_FLAGS_##FLAG
#define COM_ANDROID_INPUT_FLAGS_A11Y_CRASH_ON_INCONSISTENT_EVENT_STREAM 0
#define COM_ANDROID_INPUT_FLAGS_CANCEL_TOUCHES_ON_ABSOLUTE_CAPTURE_RELEASE 1
#define COM_ANDROID_INPUT_FLAGS_CANCEL_TOUCHES_ON_TOPOLOGY_CHANGE 1
#define COM_ANDROID_INPUT_FLAGS_COLLECT_PALM_REJECTION_QUALITY_METRICS 0
#define COM_ANDROID_INPUT_FLAGS_DEPRECATE_SPLIT_TOUCH_APIS 0
#define COM_ANDROID_INPUT_FLAGS_DEVICE_ASSOCIATIONS 1
#define COM_ANDROID_INPUT_FLAGS_DISABLE_REJECT_TOUCH_ON_STYLUS_HOVER 0
#define COM_ANDROID_INPUT_FLAGS_DISPATCH_TOUCH_MODE_TO_VISIBLE_WINDOWS_ONLY 1
#define COM_ANDROID_INPUT_FLAGS_ENABLE_ANR_WARNING_CALLBACK_INPUT_DISPATCHER 1
#define COM_ANDROID_INPUT_FLAGS_ENABLE_ATTENTION_SERVICE_APIS 1
#define COM_ANDROID_INPUT_FLAGS_ENABLE_AXIS_TWIST 0
#define COM_ANDROID_INPUT_FLAGS_ENABLE_BUTTON_STATE_VERIFICATION 0
#define COM_ANDROID_INPUT_FLAGS_ENABLE_CAPTURED_VERIFICATION 1
#define COM_ANDROID_INPUT_FLAGS_ENABLE_CLICK_INTENSITY_SLIDER 0
#define COM_ANDROID_INPUT_FLAGS_ENABLE_GAMEPAD_MOUSE 0
#define COM_ANDROID_INPUT_FLAGS_ENABLE_HOST_CONTROLLED_TOUCHPAD_HAPTICS 0
#define COM_ANDROID_INPUT_FLAGS_ENABLE_INBOUND_EVENT_VERIFICATION 0
#define COM_ANDROID_INPUT_FLAGS_ENABLE_INPUT_JANK_TRACKER 1
#define COM_ANDROID_INPUT_FLAGS_ENABLE_LIBGESTURES_EVENT_TRACING 0
#define COM_ANDROID_INPUT_FLAGS_ENABLE_MULTI_DEVICE_SAME_WINDOW_STREAM 0
#define COM_ANDROID_INPUT_FLAGS_ENABLE_OUTBOUND_EVENT_VERIFICATION 0
#define COM_ANDROID_INPUT_FLAGS_ENABLE_READ_INPUT_DEVICE_WAKEUP_EVENT_COUNT 1
#define COM_ANDROID_INPUT_FLAGS_ENFORCE_DISPOSE_BEFORE_FINALIZE 0
#define COM_ANDROID_INPUT_FLAGS_FIX_ACTION_UP_RESAMPLING 1
#define COM_ANDROID_INPUT_FLAGS_FIX_MOUSE_POINTER_CAPTURE_CONSISTENCY 1
#define COM_ANDROID_INPUT_FLAGS_INPUT_DEVICE_PRIMARY_DIRECTIONAL_MOTION_AXIS_API 1
#define COM_ANDROID_INPUT_FLAGS_LOW_LEVEL_TRACING 0
#define COM_ANDROID_INPUT_FLAGS_MIGRATE_TO_NEW_INPUT_CONSUMER 1
#define COM_ANDROID_INPUT_FLAGS_ONLY_RECONFIGURE_MERGED_DEVICES_ONCE 1
#define COM_ANDROID_INPUT_FLAGS_OVERRIDE_KEY_BEHAVIOR_PERMISSION_APIS 1
#define COM_ANDROID_INPUT_FLAGS_PREVENT_EVENTHUB_ITERATOR_INVALIDATION 1
#define COM_ANDROID_INPUT_FLAGS_SHOW_POINTERS_FOR_PARTIAL_SCREENSHARE 0
#define COM_ANDROID_INPUT_FLAGS_STOP_SENDING_DEVICE_RESET 1
#define COM_ANDROID_INPUT_FLAGS_SWAP_VOLUME_KEYS 1
#ifdef __cplusplus
namespace com::android::input::flags {
constexpr inline bool a11y_crash_on_inconsistent_event_stream() { return false; }
constexpr inline bool cancel_touches_on_absolute_capture_release() { return true; }
constexpr inline bool cancel_touches_on_topology_change() { return true; }
constexpr inline bool collect_palm_rejection_quality_metrics() { return false; }
constexpr inline bool deprecate_split_touch_apis() { return false; }
constexpr inline bool device_associations() { return true; }
constexpr inline bool disable_reject_touch_on_stylus_hover() { return false; }
constexpr inline bool dispatch_touch_mode_to_visible_windows_only() { return true; }
constexpr inline bool enable_anr_warning_callback_input_dispatcher() { return true; }
constexpr inline bool enable_attention_service_apis() { return true; }
constexpr inline bool enable_axis_twist() { return false; }
constexpr inline bool enable_button_state_verification() { return false; }
constexpr inline bool enable_captured_verification() { return true; }
constexpr inline bool enable_click_intensity_slider() { return false; }
constexpr inline bool enable_gamepad_mouse() { return false; }
constexpr inline bool enable_host_controlled_touchpad_haptics() { return false; }
constexpr inline bool enable_inbound_event_verification() { return false; }
constexpr inline bool enable_input_jank_tracker() { return true; }
constexpr inline bool enable_libgestures_event_tracing() { return false; }
constexpr inline bool enable_multi_device_same_window_stream() { return false; }
constexpr inline bool enable_outbound_event_verification() { return false; }
constexpr inline bool enable_read_input_device_wakeup_event_count() { return true; }
constexpr inline bool enforce_dispose_before_finalize() { return false; }
constexpr inline bool fix_action_up_resampling() { return true; }
constexpr inline bool fix_mouse_pointer_capture_consistency() { return true; }
constexpr inline bool input_device_primary_directional_motion_axis_api() { return true; }
constexpr inline bool low_level_tracing() { return false; }
constexpr inline bool migrate_to_new_input_consumer() { return true; }
constexpr inline bool only_reconfigure_merged_devices_once() { return true; }
constexpr inline bool override_key_behavior_permission_apis() { return true; }
constexpr inline bool prevent_eventhub_iterator_invalidation() { return true; }
constexpr inline bool show_pointers_for_partial_screenshare() { return false; }
constexpr inline bool stop_sending_device_reset() { return true; }
constexpr inline bool swap_volume_keys() { return true; }
}
extern "C" {
#endif
static inline bool com_android_input_flags_a11y_crash_on_inconsistent_event_stream(void) { return 0; }
static inline bool com_android_input_flags_cancel_touches_on_absolute_capture_release(void) { return 1; }
static inline bool com_android_input_flags_cancel_touches_on_topology_change(void) { return 1; }
static inline bool com_android_input_flags_collect_palm_rejection_quality_metrics(void) { return 0; }
static inline bool com_android_input_flags_deprecate_split_touch_apis(void) { return 0; }
static inline bool com_android_input_flags_device_associations(void) { return 1; }
static inline bool com_android_input_flags_disable_reject_touch_on_stylus_hover(void) { return 0; }
static inline bool com_android_input_flags_dispatch_touch_mode_to_visible_windows_only(void) { return 1; }
static inline bool com_android_input_flags_enable_anr_warning_callback_input_dispatcher(void) { return 1; }
static inline bool com_android_input_flags_enable_attention_service_apis(void) { return 1; }
static inline bool com_android_input_flags_enable_axis_twist(void) { return 0; }
static inline bool com_android_input_flags_enable_button_state_verification(void) { return 0; }
static inline bool com_android_input_flags_enable_captured_verification(void) { return 1; }
static inline bool com_android_input_flags_enable_click_intensity_slider(void) { return 0; }
static inline bool com_android_input_flags_enable_gamepad_mouse(void) { return 0; }
static inline bool com_android_input_flags_enable_host_controlled_touchpad_haptics(void) { return 0; }
static inline bool com_android_input_flags_enable_inbound_event_verification(void) { return 0; }
static inline bool com_android_input_flags_enable_input_jank_tracker(void) { return 1; }
static inline bool com_android_input_flags_enable_libgestures_event_tracing(void) { return 0; }
static inline bool com_android_input_flags_enable_multi_device_same_window_stream(void) { return 0; }
static inline bool com_android_input_flags_enable_outbound_event_verification(void) { return 0; }
static inline bool com_android_input_flags_enable_read_input_device_wakeup_event_count(void) { return 1; }
static inline bool com_android_input_flags_enforce_dispose_before_finalize(void) { return 0; }
static inline bool com_android_input_flags_fix_action_up_resampling(void) { return 1; }
static inline bool com_android_input_flags_fix_mouse_pointer_capture_consistency(void) { return 1; }
static inline bool com_android_input_flags_input_device_primary_directional_motion_axis_api(void) { return 1; }
static inline bool com_android_input_flags_low_level_tracing(void) { return 0; }
static inline bool com_android_input_flags_migrate_to_new_input_consumer(void) { return 1; }
static inline bool com_android_input_flags_only_reconfigure_merged_devices_once(void) { return 1; }
static inline bool com_android_input_flags_override_key_behavior_permission_apis(void) { return 1; }
static inline bool com_android_input_flags_prevent_eventhub_iterator_invalidation(void) { return 1; }
static inline bool com_android_input_flags_show_pointers_for_partial_screenshare(void) { return 0; }
static inline bool com_android_input_flags_stop_sending_device_reset(void) { return 1; }
static inline bool com_android_input_flags_swap_volume_keys(void) { return 1; }
#ifdef __cplusplus
}
#endif
