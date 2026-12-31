#pragma once
// 생성: tools/headers/aconfig_from_binary.mts
#include <stdbool.h>
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS(FLAG) COM_ANDROID_GRAPHICS_HWUI_FLAGS_##FLAG
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_ADD_SURFACECONTROL_CONSTANTS 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_ADPF_HWUI_TIMELINE 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_ANIMATED_IMAGE_DRAWABLE_FILTER_BITMAP 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_BIGGER_SHADER_CACHE 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_CLEANUP_UNUSED_CONTEXTS 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_CLIP_SHADER 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_DRAW_REGION 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_ENABLE_RUST_PNG 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_FIX_AVD_WRONG_RESOURCES 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_GAINMAP_ANIMATIONS 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_GAINMAP_CONSTRUCTOR_WITH_METADATA 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_HIGH_CONTRAST_TEXT_SMALL_TEXT_RECT 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_IMAGE_DECODER_ALLOCATION_LIMIT 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_IMAGE_DECODER_DEFAULT_LISTENER 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_IMAGE_DECODER_FADVISE_DONTNEED 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_IMAGE_DECODER_GAINMAP_FAIL 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_IMAGE_DECODER_SANDBOX 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_INITIALIZE_GL_ALWAYS 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_ISO_GAINMAP_APIS 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_LIMITED_HDR 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_MATRIX_44 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_NATIVE_PAINT_AUXILIARY_EFFECTS 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_PERFETTO_TRACKING_DEDUPE_ASHMEM_BITMAPS_V2 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_PROGRESSIVE_BLUR_API 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_REMOVE_COMPOSER_OVERLAY_USAGE 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_REQUESTED_FORMATS_12_14 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_REQUESTED_FORMATS_BGRA_1010102 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_REQUESTED_FORMATS_V 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_RIPPLE_DRAWABLE_HW_ACCEL_MASK 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_ROTATED_CLIP_WORKAROUND_SURFACEVIEWS 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_RUNTIME_COLOR_FILTERS_BLENDERS 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_RUNTIME_SHADER_COPY_CONSTRUCTOR 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_SEPARATE_PIPELINE_CACHE 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_SET_BACKDROP_RENDER_EFFECT_API 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_SHADER_COLOR_SPACE 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_SKIP_EGLMANAGER_TELEMETRY 1
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_TEXTUREVIEW_SCALE_MODES 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_USE_PREV_FRAME_DURATION_FOR_RENDER_THREAD 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_VULKAN_DEFAULT_AND_FALLBACK 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_WIDE_COLOR_GAMUT_BY_DEFAULT 0
#define COM_ANDROID_GRAPHICS_HWUI_FLAGS_WRAP_HARDWARE_BUFFER_NO_DENSITY 0
#ifdef __cplusplus
namespace com::android::graphics::hwui::flags {
constexpr inline bool add_surfacecontrol_constants() { return true; }
constexpr inline bool adpf_hwui_timeline() { return false; }
constexpr inline bool animated_image_drawable_filter_bitmap() { return true; }
constexpr inline bool bigger_shader_cache() { return true; }
constexpr inline bool cleanup_unused_contexts() { return false; }
constexpr inline bool clip_shader() { return true; }
constexpr inline bool draw_region() { return true; }
constexpr inline bool enable_rust_png() { return false; }
constexpr inline bool fix_avd_wrong_resources() { return false; }
constexpr inline bool gainmap_animations() { return true; }
constexpr inline bool gainmap_constructor_with_metadata() { return true; }
constexpr inline bool high_contrast_text_small_text_rect() { return true; }
constexpr inline bool image_decoder_allocation_limit() { return true; }
constexpr inline bool image_decoder_default_listener() { return true; }
constexpr inline bool image_decoder_fadvise_dontneed() { return false; }
constexpr inline bool image_decoder_gainmap_fail() { return true; }
constexpr inline bool image_decoder_sandbox() { return false; }
constexpr inline bool initialize_gl_always() { return true; }
constexpr inline bool iso_gainmap_apis() { return true; }
constexpr inline bool limited_hdr() { return true; }
constexpr inline bool matrix_44() { return true; }
constexpr inline bool native_paint_auxiliary_effects() { return false; }
constexpr inline bool perfetto_tracking_dedupe_ashmem_bitmaps_v2() { return true; }
constexpr inline bool progressive_blur_api() { return false; }
constexpr inline bool remove_composer_overlay_usage() { return false; }
constexpr inline bool requested_formats_12_14() { return true; }
constexpr inline bool requested_formats_bgra_1010102() { return true; }
constexpr inline bool requested_formats_v() { return true; }
constexpr inline bool ripple_drawable_hw_accel_mask() { return false; }
constexpr inline bool rotated_clip_workaround_surfaceviews() { return true; }
constexpr inline bool runtime_color_filters_blenders() { return true; }
constexpr inline bool runtime_shader_copy_constructor() { return false; }
constexpr inline bool separate_pipeline_cache() { return false; }
constexpr inline bool set_backdrop_render_effect_api() { return true; }
constexpr inline bool shader_color_space() { return true; }
constexpr inline bool skip_eglmanager_telemetry() { return true; }
constexpr inline bool textureview_scale_modes() { return false; }
constexpr inline bool use_prev_frame_duration_for_render_thread() { return false; }
constexpr inline bool vulkan_default_and_fallback() { return false; }
constexpr inline bool wide_color_gamut_by_default() { return false; }
constexpr inline bool wrap_hardware_buffer_no_density() { return false; }
}
extern "C" {
#endif
static inline bool com_android_graphics_hwui_flags_add_surfacecontrol_constants(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_adpf_hwui_timeline(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_animated_image_drawable_filter_bitmap(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_bigger_shader_cache(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_cleanup_unused_contexts(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_clip_shader(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_draw_region(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_enable_rust_png(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_fix_avd_wrong_resources(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_gainmap_animations(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_gainmap_constructor_with_metadata(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_high_contrast_text_small_text_rect(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_image_decoder_allocation_limit(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_image_decoder_default_listener(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_image_decoder_fadvise_dontneed(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_image_decoder_gainmap_fail(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_image_decoder_sandbox(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_initialize_gl_always(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_iso_gainmap_apis(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_limited_hdr(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_matrix_44(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_native_paint_auxiliary_effects(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_perfetto_tracking_dedupe_ashmem_bitmaps_v2(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_progressive_blur_api(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_remove_composer_overlay_usage(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_requested_formats_12_14(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_requested_formats_bgra_1010102(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_requested_formats_v(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_ripple_drawable_hw_accel_mask(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_rotated_clip_workaround_surfaceviews(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_runtime_color_filters_blenders(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_runtime_shader_copy_constructor(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_separate_pipeline_cache(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_set_backdrop_render_effect_api(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_shader_color_space(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_skip_eglmanager_telemetry(void) { return 1; }
static inline bool com_android_graphics_hwui_flags_textureview_scale_modes(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_use_prev_frame_duration_for_render_thread(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_vulkan_default_and_fallback(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_wide_color_gamut_by_default(void) { return 0; }
static inline bool com_android_graphics_hwui_flags_wrap_hardware_buffer_no_density(void) { return 0; }
#ifdef __cplusplus
}
#endif
