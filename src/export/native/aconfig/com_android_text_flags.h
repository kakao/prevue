#pragma once
// 생성: tools/headers/aconfig_from_binary.mts
#include <stdbool.h>
#define COM_ANDROID_TEXT_FLAGS(FLAG) COM_ANDROID_TEXT_FLAGS_##FLAG
#define COM_ANDROID_TEXT_FLAGS_ADD_SUPPLEMENTAL_FONT 0
#define COM_ANDROID_TEXT_FLAGS_CHECK_ATTACH_STATE_IN_START_ACTION_MODE 0
#define COM_ANDROID_TEXT_FLAGS_CLEANUP_DUPLICATE_FONT_FALLBACKS 1
#define COM_ANDROID_TEXT_FLAGS_COMPLETE_FONT_LOAD_IN_SYSTEM_SERVICES_READY 1
#define COM_ANDROID_TEXT_FLAGS_DEFAULT_FONT_CUSTOMIZATION 0
#define COM_ANDROID_TEXT_FLAGS_DEPRECATE_ELEGANT_TEXT_HEIGHT_API 1
#define COM_ANDROID_TEXT_FLAGS_EMOJI_PRESENTATION_FONT_FALLBACK 1
#define COM_ANDROID_TEXT_FLAGS_FIX_LINE_HEIGHT_FOR_LOCALE 1
#define COM_ANDROID_TEXT_FLAGS_HANDWRITING_CURSOR_POSITION 1
#define COM_ANDROID_TEXT_FLAGS_HANDWRITING_GESTURE_WITH_TRANSFORMATION 0
#define COM_ANDROID_TEXT_FLAGS_HANDWRITING_TRACK_DISABLED 1
#define COM_ANDROID_TEXT_FLAGS_INSERT_FONT_FAMILY 1
#define COM_ANDROID_TEXT_FLAGS_INSERT_MODE_CRASH_UPDATE_LAYOUT_SPAN 1
#define COM_ANDROID_TEXT_FLAGS_INSERT_MODE_CRASH_WHEN_DELETE 1
#define COM_ANDROID_TEXT_FLAGS_INSERT_MODE_HIGHLIGHT_RANGE 0
#define COM_ANDROID_TEXT_FLAGS_INSERT_MODE_NOT_UPDATE_SELECTION 0
#define COM_ANDROID_TEXT_FLAGS_LANGUAGE_SPECIFIC_EXTENT 1
#define COM_ANDROID_TEXT_FLAGS_LETTER_SPACING_JUSTIFICATION 1
#define COM_ANDROID_TEXT_FLAGS_MISSING_GETTER_APIS 0
#define COM_ANDROID_TEXT_FLAGS_NEW_FONTS_FALLBACK_XML 1
#define COM_ANDROID_TEXT_FLAGS_NO_BREAK_NO_HYPHENATION_SPAN 1
#define COM_ANDROID_TEXT_FLAGS_PER_APP_FONTATION_SETTINGS 0
#define COM_ANDROID_TEXT_FLAGS_RUST_HYPHENATOR 1
#define COM_ANDROID_TEXT_FLAGS_SPLIT_SHOW_PASSWORDS_TO_TOUCH_AND_PHYSICAL 1
#define COM_ANDROID_TEXT_FLAGS_TTS_SPAN_DURATION 1
#define COM_ANDROID_TEXT_FLAGS_TYPEFACE_CACHE_FOR_VAR_SETTINGS 0
#define COM_ANDROID_TEXT_FLAGS_TYPEFACE_REDESIGN_READONLY 1
#define COM_ANDROID_TEXT_FLAGS_USE_BOUNDS_FOR_WIDTH 1
#define COM_ANDROID_TEXT_FLAGS_USE_FONTATION_BY_DEFAULT 0
#define COM_ANDROID_TEXT_FLAGS_USE_REGION_FOR_FONT_FALLBACK 1
#define COM_ANDROID_TEXT_FLAGS_VERTICAL_TEXT_LAYOUT 1
#define COM_ANDROID_TEXT_FLAGS_WORD_STYLE_AUTO 1
#ifdef __cplusplus
namespace com::android::text::flags {
constexpr inline bool add_supplemental_font() { return false; }
constexpr inline bool check_attach_state_in_start_action_mode() { return false; }
constexpr inline bool cleanup_duplicate_font_fallbacks() { return true; }
constexpr inline bool complete_font_load_in_system_services_ready() { return true; }
constexpr inline bool default_font_customization() { return false; }
constexpr inline bool deprecate_elegant_text_height_api() { return true; }
constexpr inline bool emoji_presentation_font_fallback() { return true; }
constexpr inline bool fix_line_height_for_locale() { return true; }
constexpr inline bool handwriting_cursor_position() { return true; }
constexpr inline bool handwriting_gesture_with_transformation() { return false; }
constexpr inline bool handwriting_track_disabled() { return true; }
constexpr inline bool insert_font_family() { return true; }
constexpr inline bool insert_mode_crash_update_layout_span() { return true; }
constexpr inline bool insert_mode_crash_when_delete() { return true; }
constexpr inline bool insert_mode_highlight_range() { return false; }
constexpr inline bool insert_mode_not_update_selection() { return false; }
constexpr inline bool language_specific_extent() { return true; }
constexpr inline bool letter_spacing_justification() { return true; }
constexpr inline bool missing_getter_apis() { return false; }
constexpr inline bool new_fonts_fallback_xml() { return true; }
constexpr inline bool no_break_no_hyphenation_span() { return true; }
constexpr inline bool per_app_fontation_settings() { return false; }
constexpr inline bool rust_hyphenator() { return true; }
constexpr inline bool split_show_passwords_to_touch_and_physical() { return true; }
constexpr inline bool tts_span_duration() { return true; }
constexpr inline bool typeface_cache_for_var_settings() { return false; }
constexpr inline bool typeface_redesign_readonly() { return true; }
constexpr inline bool use_bounds_for_width() { return true; }
constexpr inline bool use_fontation_by_default() { return false; }
constexpr inline bool use_region_for_font_fallback() { return true; }
constexpr inline bool vertical_text_layout() { return true; }
constexpr inline bool word_style_auto() { return true; }
}
extern "C" {
#endif
static inline bool com_android_text_flags_add_supplemental_font(void) { return 0; }
static inline bool com_android_text_flags_check_attach_state_in_start_action_mode(void) { return 0; }
static inline bool com_android_text_flags_cleanup_duplicate_font_fallbacks(void) { return 1; }
static inline bool com_android_text_flags_complete_font_load_in_system_services_ready(void) { return 1; }
static inline bool com_android_text_flags_default_font_customization(void) { return 0; }
static inline bool com_android_text_flags_deprecate_elegant_text_height_api(void) { return 1; }
static inline bool com_android_text_flags_emoji_presentation_font_fallback(void) { return 1; }
static inline bool com_android_text_flags_fix_line_height_for_locale(void) { return 1; }
static inline bool com_android_text_flags_handwriting_cursor_position(void) { return 1; }
static inline bool com_android_text_flags_handwriting_gesture_with_transformation(void) { return 0; }
static inline bool com_android_text_flags_handwriting_track_disabled(void) { return 1; }
static inline bool com_android_text_flags_insert_font_family(void) { return 1; }
static inline bool com_android_text_flags_insert_mode_crash_update_layout_span(void) { return 1; }
static inline bool com_android_text_flags_insert_mode_crash_when_delete(void) { return 1; }
static inline bool com_android_text_flags_insert_mode_highlight_range(void) { return 0; }
static inline bool com_android_text_flags_insert_mode_not_update_selection(void) { return 0; }
static inline bool com_android_text_flags_language_specific_extent(void) { return 1; }
static inline bool com_android_text_flags_letter_spacing_justification(void) { return 1; }
static inline bool com_android_text_flags_missing_getter_apis(void) { return 0; }
static inline bool com_android_text_flags_new_fonts_fallback_xml(void) { return 1; }
static inline bool com_android_text_flags_no_break_no_hyphenation_span(void) { return 1; }
static inline bool com_android_text_flags_per_app_fontation_settings(void) { return 0; }
static inline bool com_android_text_flags_rust_hyphenator(void) { return 1; }
static inline bool com_android_text_flags_split_show_passwords_to_touch_and_physical(void) { return 1; }
static inline bool com_android_text_flags_tts_span_duration(void) { return 1; }
static inline bool com_android_text_flags_typeface_cache_for_var_settings(void) { return 0; }
static inline bool com_android_text_flags_typeface_redesign_readonly(void) { return 1; }
static inline bool com_android_text_flags_use_bounds_for_width(void) { return 1; }
static inline bool com_android_text_flags_use_fontation_by_default(void) { return 0; }
static inline bool com_android_text_flags_use_region_for_font_fallback(void) { return 1; }
static inline bool com_android_text_flags_vertical_text_layout(void) { return 1; }
static inline bool com_android_text_flags_word_style_auto(void) { return 1; }
#ifdef __cplusplus
}
#endif
