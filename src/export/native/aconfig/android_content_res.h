#pragma once
// 생성: tools/headers/aconfig_from_binary.mts
#include <stdbool.h>
#define ANDROID_CONTENT_RES(FLAG) ANDROID_CONTENT_RES_##FLAG
#define ANDROID_CONTENT_RES_ALWAYS_FALSE 0
#define ANDROID_CONTENT_RES_APPLY_FONT_WEIGHT_ADJUSTMENT_ON_CACHED_STRINGS 1
#define ANDROID_CONTENT_RES_ASSET_FILE_DESCRIPTOR_FRRO 1
#define ANDROID_CONTENT_RES_BAG_READWRITE_FLAGS 0
#define ANDROID_CONTENT_RES_DEFAULT_LOCALE 1
#define ANDROID_CONTENT_RES_DIMENSION_FRRO 1
#define ANDROID_CONTENT_RES_ENHANCED_DEBUGGING 0
#define ANDROID_CONTENT_RES_FONT_SCALE_CONVERTER_PUBLIC 1
#define ANDROID_CONTENT_RES_GENERATE_EXTERNAL_RESOURCE_IDMAPS 0
#define ANDROID_CONTENT_RES_HANDLE_ALL_CONFIG_CHANGES 1
#define ANDROID_CONTENT_RES_IDMAP_CRC_IS_MTIME 0
#define ANDROID_CONTENT_RES_KEEP_THEME_SETTINGS_NULL_ON_BOOT 1
#define ANDROID_CONTENT_RES_LAYOUT_READWRITE_FLAGS 1
#define ANDROID_CONTENT_RES_MANIFEST_FLAGGING 1
#define ANDROID_CONTENT_RES_MERGE_IDMAP_BINDER_TRANSACTIONS 1
#define ANDROID_CONTENT_RES_MIGRATE_TO_THEME_SERVICE 1
#define ANDROID_CONTENT_RES_NINE_PATCH_FRRO 1
#define ANDROID_CONTENT_RES_REGISTER_RESOURCE_PATHS 1
#define ANDROID_CONTENT_RES_RESOURCE_READWRITE_FLAGS 1
#define ANDROID_CONTENT_RES_RESOURCES_MANAGER_CACHE_LEAK_CLEANUP 1
#define ANDROID_CONTENT_RES_RESOURCES_MINOR_VERSION_SUPPORT 1
#define ANDROID_CONTENT_RES_RRO_CONSTRAINTS 1
#define ANDROID_CONTENT_RES_RRO_CONTROL_FOR_ANDROID_NO_OVERLAYABLE 0
#define ANDROID_CONTENT_RES_SELF_TARGETING_ANDROID_RESOURCE_FRRO 1
#define ANDROID_CONTENT_RES_SYSTEM_CONTEXT_HANDLE_APP_INFO_CHANGED 1
#define ANDROID_CONTENT_RES_TEST_FLAG_1 0
#define ANDROID_CONTENT_RES_TEST_FLAG_2 0
#define ANDROID_CONTENT_RES_TEST_FLAG_3 0
#define ANDROID_CONTENT_RES_UPDATE_AMS_SERVICE_APPINFO 1
#define ANDROID_CONTENT_RES_USE_NEW_ACONFIG_STORAGE 1
#define ANDROID_CONTENT_RES_XML_FILE_SIZE_LIMIT 1
#ifdef __cplusplus
namespace android::content::res {
constexpr inline bool always_false() { return false; }
constexpr inline bool apply_font_weight_adjustment_on_cached_strings() { return true; }
constexpr inline bool asset_file_descriptor_frro() { return true; }
constexpr inline bool bag_readwrite_flags() { return false; }
constexpr inline bool default_locale() { return true; }
constexpr inline bool dimension_frro() { return true; }
constexpr inline bool enhanced_debugging() { return false; }
constexpr inline bool font_scale_converter_public() { return true; }
constexpr inline bool generate_external_resource_idmaps() { return false; }
constexpr inline bool handle_all_config_changes() { return true; }
constexpr inline bool idmap_crc_is_mtime() { return false; }
constexpr inline bool keep_theme_settings_null_on_boot() { return true; }
constexpr inline bool layout_readwrite_flags() { return true; }
constexpr inline bool manifest_flagging() { return true; }
constexpr inline bool merge_idmap_binder_transactions() { return true; }
constexpr inline bool migrate_to_theme_service() { return true; }
constexpr inline bool nine_patch_frro() { return true; }
constexpr inline bool register_resource_paths() { return true; }
constexpr inline bool resource_readwrite_flags() { return true; }
constexpr inline bool resources_manager_cache_leak_cleanup() { return true; }
constexpr inline bool resources_minor_version_support() { return true; }
constexpr inline bool rro_constraints() { return true; }
constexpr inline bool rro_control_for_android_no_overlayable() { return false; }
constexpr inline bool self_targeting_android_resource_frro() { return true; }
constexpr inline bool system_context_handle_app_info_changed() { return true; }
constexpr inline bool test_flag_1() { return false; }
constexpr inline bool test_flag_2() { return false; }
constexpr inline bool test_flag_3() { return false; }
constexpr inline bool update_ams_service_appinfo() { return true; }
constexpr inline bool use_new_aconfig_storage() { return true; }
constexpr inline bool xml_file_size_limit() { return true; }
}
extern "C" {
#endif
static inline bool android_content_res_always_false(void) { return 0; }
static inline bool android_content_res_apply_font_weight_adjustment_on_cached_strings(void) { return 1; }
static inline bool android_content_res_asset_file_descriptor_frro(void) { return 1; }
static inline bool android_content_res_bag_readwrite_flags(void) { return 0; }
static inline bool android_content_res_default_locale(void) { return 1; }
static inline bool android_content_res_dimension_frro(void) { return 1; }
static inline bool android_content_res_enhanced_debugging(void) { return 0; }
static inline bool android_content_res_font_scale_converter_public(void) { return 1; }
static inline bool android_content_res_generate_external_resource_idmaps(void) { return 0; }
static inline bool android_content_res_handle_all_config_changes(void) { return 1; }
static inline bool android_content_res_idmap_crc_is_mtime(void) { return 0; }
static inline bool android_content_res_keep_theme_settings_null_on_boot(void) { return 1; }
static inline bool android_content_res_layout_readwrite_flags(void) { return 1; }
static inline bool android_content_res_manifest_flagging(void) { return 1; }
static inline bool android_content_res_merge_idmap_binder_transactions(void) { return 1; }
static inline bool android_content_res_migrate_to_theme_service(void) { return 1; }
static inline bool android_content_res_nine_patch_frro(void) { return 1; }
static inline bool android_content_res_register_resource_paths(void) { return 1; }
static inline bool android_content_res_resource_readwrite_flags(void) { return 1; }
static inline bool android_content_res_resources_manager_cache_leak_cleanup(void) { return 1; }
static inline bool android_content_res_resources_minor_version_support(void) { return 1; }
static inline bool android_content_res_rro_constraints(void) { return 1; }
static inline bool android_content_res_rro_control_for_android_no_overlayable(void) { return 0; }
static inline bool android_content_res_self_targeting_android_resource_frro(void) { return 1; }
static inline bool android_content_res_system_context_handle_app_info_changed(void) { return 1; }
static inline bool android_content_res_test_flag_1(void) { return 0; }
static inline bool android_content_res_test_flag_2(void) { return 0; }
static inline bool android_content_res_test_flag_3(void) { return 0; }
static inline bool android_content_res_update_ams_service_appinfo(void) { return 1; }
static inline bool android_content_res_use_new_aconfig_storage(void) { return 1; }
static inline bool android_content_res_xml_file_size_limit(void) { return 1; }
#ifdef __cplusplus
}
#endif
