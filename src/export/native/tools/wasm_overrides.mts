import { AOSP, NATIVE, WORK } from './layout.mts';
import { strings, type Properties } from './bp.mts';

export const prefixMaps = [
  `-ffile-prefix-map=${NATIVE}/=`,
  `-ffile-prefix-map=${WORK}/=`,
];

export const globalFlags = [
  '-include',
  `${NATIVE}/compat/sys/cdefs.h`,
  '-Wno-invalid-specialization',
  '-DNDEBUG',
  '-UDEBUG',
  '-Werror=return-type',
  `-DSK_USER_CONFIG_HEADER="${NATIVE}/skia/include/config/SkUserConfig.h"`,
  ...prefixMaps,
];

export const globalIncludes = [
  `${NATIVE}/aconfig`,
  `${AOSP}/frameworks/native/include`,
  `${AOSP}/libnativehelper/include`,
  `${AOSP}/libnativehelper/include_jni`,
  `${AOSP}/libnativehelper/include_platform`,
  `${AOSP}/libnativehelper/header_only_include`,
  `${AOSP}/external/googletest/googletest/include`,
  `${AOSP}/libnativehelper/include_platform_header_only`,
  `${AOSP}/hardware/libhardware/include`,
  `${AOSP}/external/perfetto/include`,
  `${AOSP}/frameworks/av/media/ndk/include`,
  `${NATIVE}/gen`,
  `${AOSP}/bionic/libc/kernel/uapi`,
];

export const drop: Record<string, RegExp[]> = {
  libskia: [
    /^src\/ports\/fontations\//,
    /^src\/ports\/SkFontMgr_fontations/,
    /^src\/ports\/SkTypeface_fontations/,
    /^src\/ports\/SkFontScanner_fontations/,
    /^rust\//,
    /^src\/codec\/SkPngRust/,
    /^src\/encode\/SkPngRust/,
    /^src\/codec\/SkRawCodec\.cpp$/,
    /^src\/pdf\//,
    /^src\/opts\/SkOpts_(hsw|skx)\.cpp$/,
    /^src\/gpu\//,
    /^src\/sksl\/codegen\/Sk(GLSL|SPIRV|Metal|WGSL|HLSL)/,
    /^tools\//,
  ],
  liblog: [
    /^event_tag_map\.cpp$/,
  ],
  libutils: [
    /^Looper\.cpp$/,
  ],
  libcutils: [
    /^(canned_)?fs_config\.cpp$/,
  ],
  libandroid_runtime: [
    /^android_database_/,
    /^android_view_MotionPredictor\.cpp$/,
    /^android_hardware_input_InputApplicationHandle\.cpp$/,
    /^android_view_Input(Channel|EventReceiver|EventSender)\.cpp$/,
    /^android_util_Binder\.cpp$/,
    /^android_os_(MessageQueue|Parcel)\.cpp$/,
    /^android_util_FileObserver\.cpp$/,
  ],
  libinput: [
    /^InputConsumer/,
    /^InputTransport\.cpp$/,
    /^MotionPredictor/,
    /^TfLiteMotionPredictor\.cpp$/,
    /^Resampler\.cpp$/,
    /^InputVerifier\.cpp$/,
    /^KeyboardClassifier\.cpp$/,
    /^VirtualInputDevice\.cpp$/,
    /^InputJankTracker\.cpp$/,
    /^InputDeviceUsageSource\.cpp$/,
  ],
  libz: [
    /^contrib\/optimizations\/(inffast_chunk|inflate)\.c$/,
  ],
};

export const prepend: Record<string, string[]> = {
  libskia: [`${NATIVE}/skia`],
  libcutils: [`${AOSP}/system/core/libutils/include`],
  'libincfs-utils': [`${AOSP}/system/core/libutils/include`],
};

export const extraFlags: Record<string, string[]> = {
  libskia: ['-USK_BUILD_FOR_ANDROID', '-msimd128', '-msse4.1'],
  libexpat: ['-DHAVE_GETRANDOM'],
  libinput: ['-include', 'binder_stub.h', '-include', 'android/os/IInputConstants.h', '-include', 'android/os/MotionEventFlag.h'],
  libandroid_runtime: ['-include', 'binder_stub.h', '-include', 'android/os/IInputConstants.h', '-include', 'android/os/MotionEventFlag.h', '-UANDROID_UTILS_REF_BASE_DISABLE_IMPLICIT_CONSTRUCTION'],
};

export const extraSources: Record<string, string[]> = {
  libjpeg: ['jsimd_none.c'],
  libz: ['inflate.c'],
};

const skipped = new Set(['libskia_rust_ffi', 'libskrifa', 'libdng_sdk', 'libpiex', 'libharfbuzz_subset']);

export const dependencies = ['static_libs', 'whole_static_libs', 'shared_libs', 'header_libs'];

export function adjust(name: string, props: Properties) {
  if (name !== 'libskia') return props;
  for (const key of dependencies) {
    if (props[key]) props[key] = strings(props[key]).filter(item => !skipped.has(item));
  }
  props.generated_headers = [];
  props.generated_sources = [];
  return props;
}
