#pragma once
// 생성: tools/headers/aconfig_from_binary.mts
#include <stdbool.h>
#define ANDROID_VIEW_ACCESSIBILITY(FLAG) ANDROID_VIEW_ACCESSIBILITY_##FLAG
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_BUTTON_USABILITY_IMPROVEMENTS 0
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_CHARACTER_IN_WINDOW_API 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_CHILD_SORT_STRATEGY_API 0
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_EXPANSION_STATE_API 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_EXTRA_RENDERING_INFO_COLOR_ADDITIONS 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_IS_REQUIRED_API 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_IS_VISITED_API 0
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_LAYOUT_BASED_ACTIONS_API 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_MATH_API 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_OVERLAY_CALLBACKS 0
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_SELECTION_API 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_SELECTION_POSITION_APP_GETTERS_API 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_SELECTION_POSITION_OFFSET_TYPES 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_SORT_DIRECTION_API 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_TEXT_CHANGE_TYPES_API 1
#define ANDROID_VIEW_ACCESSIBILITY_A11Y_WINDOW_INFO_ASSOCIATION 1
#define ANDROID_VIEW_ACCESSIBILITY_A11YMENU_REFRESH 0
#define ANDROID_VIEW_ACCESSIBILITY_ALLOW_A11Y_BUTTON_ON_LARGE_SCREEN 0
#define ANDROID_VIEW_ACCESSIBILITY_BATCH_ACCESSIBILITY_EVENTS 0
#define ANDROID_VIEW_ACCESSIBILITY_BRAILLE_DISPLAY_HID 1
#define ANDROID_VIEW_ACCESSIBILITY_CLEANUP_UI_AUTOMATION_PERMISSIONS 1
#define ANDROID_VIEW_ACCESSIBILITY_CLEAR_PREFETCH_ON_CLEAR_CACHE 0
#define ANDROID_VIEW_ACCESSIBILITY_COLLECTION_INFO_ITEM_COUNTS 1
#define ANDROID_VIEW_ACCESSIBILITY_DEPRECATE_ACCESSIBILITY_ANNOUNCEMENT_APIS 1
#define ANDROID_VIEW_ACCESSIBILITY_DEPRECATE_ANI_LABEL_FOR_APIS 1
#define ANDROID_VIEW_ACCESSIBILITY_DIALOG_FORCE_SAFE_LABEL 1
#define ANDROID_VIEW_ACCESSIBILITY_ENABLE_CAPTIONS_EASY_READER 1
#define ANDROID_VIEW_ACCESSIBILITY_ENABLE_COLOR_FILTER 0
#define ANDROID_VIEW_ACCESSIBILITY_ENABLE_MAGNIFICATION_NEW_SETTINGS_PAGE 0
#define ANDROID_VIEW_ACCESSIBILITY_ENABLE_REFRESH_WINDOW_INFO 1
#define ANDROID_VIEW_ACCESSIBILITY_ENABLE_TRUSTED_ACCESSIBILITY_SERVICE_API 0
#define ANDROID_VIEW_ACCESSIBILITY_FILTER_ACCESSIBILITY_EVENTS 1
#define ANDROID_VIEW_ACCESSIBILITY_FIX_A11Y_LOCK_SCREEN_JANK 1
#define ANDROID_VIEW_ACCESSIBILITY_FIX_BAD_TOKEN_EXCEPTION_ON_TEARDOWN 0
#define ANDROID_VIEW_ACCESSIBILITY_FIX_FOCUS_SCROLLING_OFFSETS 1
#define ANDROID_VIEW_ACCESSIBILITY_FIX_TAKE_SCREENSHOT_OF_WINDOW_BOUNDS 1
#define ANDROID_VIEW_ACCESSIBILITY_FLASH_NOTIFICATION_SYSTEM_API 1
#define ANDROID_VIEW_ACCESSIBILITY_GLOBAL_ACTION_MEDIA_PLAY_PAUSE 1
#define ANDROID_VIEW_ACCESSIBILITY_GLOBAL_ACTION_MENU 1
#define ANDROID_VIEW_ACCESSIBILITY_GRANULAR_SCROLLING 1
#define ANDROID_VIEW_ACCESSIBILITY_INDETERMINATE_RANGE_INFO 1
#define ANDROID_VIEW_ACCESSIBILITY_MOTION_EVENT_OBSERVING 1
#define ANDROID_VIEW_ACCESSIBILITY_MULTIPLE_REQUEST_PREPARER_FIX 0
#define ANDROID_VIEW_ACCESSIBILITY_NEW_SHORTCUT_LIFECYCLE 0
#define ANDROID_VIEW_ACCESSIBILITY_PREVENT_LEAKING_VIEWROOTIMPL 0
#define ANDROID_VIEW_ACCESSIBILITY_REDUCE_WINDOW_CONTENT_CHANGED_EVENT_THROTTLE 0
#define ANDROID_VIEW_ACCESSIBILITY_REFRESH_WITH_EXTRA_DATA_ASYNC 0
#define ANDROID_VIEW_ACCESSIBILITY_REMOVE_CHILD_HOVER_CHECK_FOR_TOUCH_EXPLORATION 1
#define ANDROID_VIEW_ACCESSIBILITY_RESTRICT_CROSS_USER_CURRENT_TO_SYSTEM_CONTEXTS 0
#define ANDROID_VIEW_ACCESSIBILITY_RESTRICT_VIEWGROUP_ACCESSIBILITY_EVENT_POPULATION 0
#define ANDROID_VIEW_ACCESSIBILITY_SUPPLEMENTAL_DESCRIPTION 1
#define ANDROID_VIEW_ACCESSIBILITY_SUPPORT_LEGACY_REQUEST_RECTANGLE_ON_SCREEN_OVERRIDES 0
#define ANDROID_VIEW_ACCESSIBILITY_SUPPORT_MULTIPLE_LABELEDBY 1
#define ANDROID_VIEW_ACCESSIBILITY_SUPPORT_SYSTEM_PINCH_ZOOM_OPT_OUT_APIS 0
#define ANDROID_VIEW_ACCESSIBILITY_TRI_STATE_CHECKED 1
#define ANDROID_VIEW_ACCESSIBILITY_UI_AUTOMATION_SUPPRESS_EXCEPTION_ON_DISCONNECT 1
#define ANDROID_VIEW_ACCESSIBILITY_VOLUME_SHORTCUT_SILENT_FOR_MAGNIFICATION 1
#ifdef __cplusplus
namespace android::view::accessibility {
constexpr inline bool a11y_button_usability_improvements() { return false; }
constexpr inline bool a11y_character_in_window_api() { return true; }
constexpr inline bool a11y_child_sort_strategy_api() { return false; }
constexpr inline bool a11y_expansion_state_api() { return true; }
constexpr inline bool a11y_extra_rendering_info_color_additions() { return true; }
constexpr inline bool a11y_is_required_api() { return true; }
constexpr inline bool a11y_is_visited_api() { return false; }
constexpr inline bool a11y_layout_based_actions_api() { return true; }
constexpr inline bool a11y_math_api() { return true; }
constexpr inline bool a11y_overlay_callbacks() { return false; }
constexpr inline bool a11y_selection_api() { return true; }
constexpr inline bool a11y_selection_position_app_getters_api() { return true; }
constexpr inline bool a11y_selection_position_offset_types() { return true; }
constexpr inline bool a11y_sort_direction_api() { return true; }
constexpr inline bool a11y_text_change_types_api() { return true; }
constexpr inline bool a11y_window_info_association() { return true; }
constexpr inline bool a11ymenu_refresh() { return false; }
constexpr inline bool allow_a11y_button_on_large_screen() { return false; }
constexpr inline bool batch_accessibility_events() { return false; }
constexpr inline bool braille_display_hid() { return true; }
constexpr inline bool cleanup_ui_automation_permissions() { return true; }
constexpr inline bool clear_prefetch_on_clear_cache() { return false; }
constexpr inline bool collection_info_item_counts() { return true; }
constexpr inline bool deprecate_accessibility_announcement_apis() { return true; }
constexpr inline bool deprecate_ani_label_for_apis() { return true; }
constexpr inline bool dialog_force_safe_label() { return true; }
constexpr inline bool enable_captions_easy_reader() { return true; }
constexpr inline bool enable_color_filter() { return false; }
constexpr inline bool enable_magnification_new_settings_page() { return false; }
constexpr inline bool enable_refresh_window_info() { return true; }
constexpr inline bool enable_trusted_accessibility_service_api() { return false; }
constexpr inline bool filter_accessibility_events() { return true; }
constexpr inline bool fix_a11y_lock_screen_jank() { return true; }
constexpr inline bool fix_bad_token_exception_on_teardown() { return false; }
constexpr inline bool fix_focus_scrolling_offsets() { return true; }
constexpr inline bool fix_take_screenshot_of_window_bounds() { return true; }
constexpr inline bool flash_notification_system_api() { return true; }
constexpr inline bool global_action_media_play_pause() { return true; }
constexpr inline bool global_action_menu() { return true; }
constexpr inline bool granular_scrolling() { return true; }
constexpr inline bool indeterminate_range_info() { return true; }
constexpr inline bool motion_event_observing() { return true; }
constexpr inline bool multiple_request_preparer_fix() { return false; }
constexpr inline bool new_shortcut_lifecycle() { return false; }
constexpr inline bool prevent_leaking_viewrootimpl() { return false; }
constexpr inline bool reduce_window_content_changed_event_throttle() { return false; }
constexpr inline bool refresh_with_extra_data_async() { return false; }
constexpr inline bool remove_child_hover_check_for_touch_exploration() { return true; }
constexpr inline bool restrict_cross_user_current_to_system_contexts() { return false; }
constexpr inline bool restrict_viewgroup_accessibility_event_population() { return false; }
constexpr inline bool supplemental_description() { return true; }
constexpr inline bool support_legacy_request_rectangle_on_screen_overrides() { return false; }
constexpr inline bool support_multiple_labeledby() { return true; }
constexpr inline bool support_system_pinch_zoom_opt_out_apis() { return false; }
constexpr inline bool tri_state_checked() { return true; }
constexpr inline bool ui_automation_suppress_exception_on_disconnect() { return true; }
constexpr inline bool volume_shortcut_silent_for_magnification() { return true; }
}
extern "C" {
#endif
static inline bool android_view_accessibility_a11y_button_usability_improvements(void) { return 0; }
static inline bool android_view_accessibility_a11y_character_in_window_api(void) { return 1; }
static inline bool android_view_accessibility_a11y_child_sort_strategy_api(void) { return 0; }
static inline bool android_view_accessibility_a11y_expansion_state_api(void) { return 1; }
static inline bool android_view_accessibility_a11y_extra_rendering_info_color_additions(void) { return 1; }
static inline bool android_view_accessibility_a11y_is_required_api(void) { return 1; }
static inline bool android_view_accessibility_a11y_is_visited_api(void) { return 0; }
static inline bool android_view_accessibility_a11y_layout_based_actions_api(void) { return 1; }
static inline bool android_view_accessibility_a11y_math_api(void) { return 1; }
static inline bool android_view_accessibility_a11y_overlay_callbacks(void) { return 0; }
static inline bool android_view_accessibility_a11y_selection_api(void) { return 1; }
static inline bool android_view_accessibility_a11y_selection_position_app_getters_api(void) { return 1; }
static inline bool android_view_accessibility_a11y_selection_position_offset_types(void) { return 1; }
static inline bool android_view_accessibility_a11y_sort_direction_api(void) { return 1; }
static inline bool android_view_accessibility_a11y_text_change_types_api(void) { return 1; }
static inline bool android_view_accessibility_a11y_window_info_association(void) { return 1; }
static inline bool android_view_accessibility_a11ymenu_refresh(void) { return 0; }
static inline bool android_view_accessibility_allow_a11y_button_on_large_screen(void) { return 0; }
static inline bool android_view_accessibility_batch_accessibility_events(void) { return 0; }
static inline bool android_view_accessibility_braille_display_hid(void) { return 1; }
static inline bool android_view_accessibility_cleanup_ui_automation_permissions(void) { return 1; }
static inline bool android_view_accessibility_clear_prefetch_on_clear_cache(void) { return 0; }
static inline bool android_view_accessibility_collection_info_item_counts(void) { return 1; }
static inline bool android_view_accessibility_deprecate_accessibility_announcement_apis(void) { return 1; }
static inline bool android_view_accessibility_deprecate_ani_label_for_apis(void) { return 1; }
static inline bool android_view_accessibility_dialog_force_safe_label(void) { return 1; }
static inline bool android_view_accessibility_enable_captions_easy_reader(void) { return 1; }
static inline bool android_view_accessibility_enable_color_filter(void) { return 0; }
static inline bool android_view_accessibility_enable_magnification_new_settings_page(void) { return 0; }
static inline bool android_view_accessibility_enable_refresh_window_info(void) { return 1; }
static inline bool android_view_accessibility_enable_trusted_accessibility_service_api(void) { return 0; }
static inline bool android_view_accessibility_filter_accessibility_events(void) { return 1; }
static inline bool android_view_accessibility_fix_a11y_lock_screen_jank(void) { return 1; }
static inline bool android_view_accessibility_fix_bad_token_exception_on_teardown(void) { return 0; }
static inline bool android_view_accessibility_fix_focus_scrolling_offsets(void) { return 1; }
static inline bool android_view_accessibility_fix_take_screenshot_of_window_bounds(void) { return 1; }
static inline bool android_view_accessibility_flash_notification_system_api(void) { return 1; }
static inline bool android_view_accessibility_global_action_media_play_pause(void) { return 1; }
static inline bool android_view_accessibility_global_action_menu(void) { return 1; }
static inline bool android_view_accessibility_granular_scrolling(void) { return 1; }
static inline bool android_view_accessibility_indeterminate_range_info(void) { return 1; }
static inline bool android_view_accessibility_motion_event_observing(void) { return 1; }
static inline bool android_view_accessibility_multiple_request_preparer_fix(void) { return 0; }
static inline bool android_view_accessibility_new_shortcut_lifecycle(void) { return 0; }
static inline bool android_view_accessibility_prevent_leaking_viewrootimpl(void) { return 0; }
static inline bool android_view_accessibility_reduce_window_content_changed_event_throttle(void) { return 0; }
static inline bool android_view_accessibility_refresh_with_extra_data_async(void) { return 0; }
static inline bool android_view_accessibility_remove_child_hover_check_for_touch_exploration(void) { return 1; }
static inline bool android_view_accessibility_restrict_cross_user_current_to_system_contexts(void) { return 0; }
static inline bool android_view_accessibility_restrict_viewgroup_accessibility_event_population(void) { return 0; }
static inline bool android_view_accessibility_supplemental_description(void) { return 1; }
static inline bool android_view_accessibility_support_legacy_request_rectangle_on_screen_overrides(void) { return 0; }
static inline bool android_view_accessibility_support_multiple_labeledby(void) { return 1; }
static inline bool android_view_accessibility_support_system_pinch_zoom_opt_out_apis(void) { return 0; }
static inline bool android_view_accessibility_tri_state_checked(void) { return 1; }
static inline bool android_view_accessibility_ui_automation_suppress_exception_on_disconnect(void) { return 1; }
static inline bool android_view_accessibility_volume_shortcut_silent_for_magnification(void) { return 1; }
#ifdef __cplusplus
}
#endif
