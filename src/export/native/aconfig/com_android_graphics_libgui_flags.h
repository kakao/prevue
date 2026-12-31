#pragma once
// 생성: tools/headers/aconfig_from_binary.mts
#include <stdbool.h>
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS(FLAG) COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_##FLAG
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_ALLOCATE_BUFFER_PRIORITY_INHERITANCE 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_APPLY_PICTURE_PROFILES 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_BBQ_SUPPORT_SCALING_MODES 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_BIGGER_IMAGEREADER 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_BQ_EXTENDEDALLOCATE 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_BQ_GL_FENCE_CLEANUP 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_BQ_PRODUCER_BACKPRESSURE_CONTROL 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_CONSUMER_PRESENT_MODES 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_DEBUG_GPU_PRESENT_TIMES 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_DEFAULT_SCALING_MODE_FREEZE 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_FRAMETIMESTAMPS_PREVIOUSRELEASE 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_OUT_OF_PROCESS_RENDERING 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_REMOVE_CONTROLLED_BY_APP 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_REMOVE_CONTROLLED_BY_APP_IMAGEREADER_ONLY 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_UNAPPLIED_TRANSACTION_CLEANUP 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_USE_BLAST_BUFFER_QUEUE_AIDL 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_USE_REMOTE_BLAST_BUFFER_QUEUE 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_WB_AAOS 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_WB_BIOMETRICS 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_WB_MEDIA_MIGRATION 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_WB_RING_BUFFER 1
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_WB_SURFACECOMPOSER 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_WB_SURFACECONTROL 0
#define COM_ANDROID_GRAPHICS_LIBGUI_FLAGS_WB_SURFACETEXTURE 1
#ifdef __cplusplus
namespace com::android::graphics::libgui::flags {
constexpr inline bool allocate_buffer_priority_inheritance() { return true; }
constexpr inline bool apply_picture_profiles() { return true; }
constexpr inline bool bbq_support_scaling_modes() { return false; }
constexpr inline bool bigger_imagereader() { return false; }
constexpr inline bool bq_extendedallocate() { return true; }
constexpr inline bool bq_gl_fence_cleanup() { return true; }
constexpr inline bool bq_producer_backpressure_control() { return true; }
constexpr inline bool consumer_present_modes() { return true; }
constexpr inline bool debug_gpu_present_times() { return false; }
constexpr inline bool default_scaling_mode_freeze() { return false; }
constexpr inline bool frametimestamps_previousrelease() { return true; }
constexpr inline bool out_of_process_rendering() { return false; }
constexpr inline bool remove_controlled_by_app() { return false; }
constexpr inline bool remove_controlled_by_app_imagereader_only() { return false; }
constexpr inline bool unapplied_transaction_cleanup() { return false; }
constexpr inline bool use_blast_buffer_queue_aidl() { return true; }
constexpr inline bool use_remote_blast_buffer_queue() { return true; }
constexpr inline bool wb_aaos() { return true; }
constexpr inline bool wb_biometrics() { return false; }
constexpr inline bool wb_media_migration() { return true; }
constexpr inline bool wb_ring_buffer() { return true; }
constexpr inline bool wb_surfacecomposer() { return false; }
constexpr inline bool wb_surfacecontrol() { return false; }
constexpr inline bool wb_surfacetexture() { return true; }
}
extern "C" {
#endif
static inline bool com_android_graphics_libgui_flags_allocate_buffer_priority_inheritance(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_apply_picture_profiles(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_bbq_support_scaling_modes(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_bigger_imagereader(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_bq_extendedallocate(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_bq_gl_fence_cleanup(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_bq_producer_backpressure_control(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_consumer_present_modes(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_debug_gpu_present_times(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_default_scaling_mode_freeze(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_frametimestamps_previousrelease(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_out_of_process_rendering(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_remove_controlled_by_app(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_remove_controlled_by_app_imagereader_only(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_unapplied_transaction_cleanup(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_use_blast_buffer_queue_aidl(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_use_remote_blast_buffer_queue(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_wb_aaos(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_wb_biometrics(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_wb_media_migration(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_wb_ring_buffer(void) { return 1; }
static inline bool com_android_graphics_libgui_flags_wb_surfacecomposer(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_wb_surfacecontrol(void) { return 0; }
static inline bool com_android_graphics_libgui_flags_wb_surfacetexture(void) { return 1; }
#ifdef __cplusplus
}
#endif
