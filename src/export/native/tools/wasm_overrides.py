import re

from layout import AOSP, NATIVE, WORK

PREFIX_MAPS = [f"-ffile-prefix-map={NATIVE}/=", f"-ffile-prefix-map={WORK}/="]

_DROP = {
    "libskia": [
        r"^src/ports/fontations/",
        r"^src/ports/SkFontMgr_fontations",
        r"^src/ports/SkTypeface_fontations",
        r"^src/ports/SkFontScanner_fontations",
        r"^rust/",
        r"^src/codec/SkPngRust",
        r"^src/encode/SkPngRust",
        r"^src/codec/SkRawCodec\.cpp$",
        r"^src/pdf/",
        r"^src/opts/SkOpts_(hsw|skx)\.cpp$",
        r"^src/gpu/",
        r"^src/sksl/codegen/Sk(GLSL|SPIRV|Metal|WGSL|HLSL)",
        r"^tools/",
    ],
}

_DROP.update({
    "liblog": [r"^event_tag_map\.cpp$"],
    "libutils": [r"^Looper\.cpp$"],
    "libcutils": [r"^(canned_)?fs_config\.cpp$"],
    "libandroid_runtime": [r"^android_database_", r"^android_view_MotionPredictor\.cpp$",
                           r"^android_hardware_input_InputApplicationHandle\.cpp$", r"^android_view_Input(Channel|EventReceiver|EventSender)\.cpp$",
                           r"^android_util_Binder\.cpp$", r"^android_os_(MessageQueue|Parcel)\.cpp$", r"^android_util_FileObserver\.cpp$"],
    "libinput": [r"^InputConsumer", r"^InputTransport\.cpp$", r"^MotionPredictor", r"^TfLiteMotionPredictor\.cpp$",
                 r"^Resampler\.cpp$", r"^InputVerifier\.cpp$", r"^KeyboardClassifier\.cpp$", r"^VirtualInputDevice\.cpp$",
                 r"^InputJankTracker\.cpp$", r"^InputDeviceUsageSource\.cpp$"],
})

_DROP["libz"] = [r"^contrib/optimizations/(inffast_chunk|inflate)\.c$"]

_DROP_DEPS = {
    "libskia": {"libskia_rust_ffi", "libskrifa", "libdng_sdk", "libpiex", "libharfbuzz_subset"},
}

_PREPEND = {
    "libskia": [f"{NATIVE}/skia"],
    "libcutils": [f"{AOSP}/system/core/libutils/include"],
    "libincfs-utils": [f"{AOSP}/system/core/libutils/include"],
}

_INPUT_AIDL = ["-include", "binder_stub.h", "-include", "android/os/IInputConstants.h", "-include", "android/os/MotionEventFlag.h"]

_CFLAGS = {
    "libskia": ["-USK_BUILD_FOR_ANDROID", "-msimd128", "-msse4.1"],
    "libexpat": ["-DHAVE_GETRANDOM"],
    "libinput": _INPUT_AIDL,
    "libandroid_runtime": _INPUT_AIDL + ["-UANDROID_UTILS_REF_BASE_DISABLE_IMPLICIT_CONSTRUCTION"],
}


def global_cflags():
    return ["-include", f"{NATIVE}/compat/sys/cdefs.h",
            "-Wno-invalid-specialization",
            "-DNDEBUG", "-UDEBUG",
            "-Werror=return-type",
            f'-DSK_USER_CONFIG_HEADER="{NATIVE}/skia/include/config/SkUserConfig.h"'] + PREFIX_MAPS


def global_includes():
    return [f"{NATIVE}/aconfig", f"{AOSP}/frameworks/native/include", f"{AOSP}/libnativehelper/include",
            f"{AOSP}/libnativehelper/include_jni", f"{AOSP}/libnativehelper/include_platform", f"{AOSP}/libnativehelper/header_only_include",
            f"{AOSP}/external/googletest/googletest/include",
            f"{AOSP}/libnativehelper/include_platform_header_only", f"{AOSP}/hardware/libhardware/include",
            f"{AOSP}/external/perfetto/include", f"{AOSP}/frameworks/av/media/ndk/include", f"{NATIVE}/gen",
            f"{AOSP}/bionic/libc/kernel/uapi"]


_ADD = {
    "libjpeg": ["jsimd_none.c"],
    "libz": ["inflate.c"],
}


def add_srcs(name):
    return _ADD.get(name, [])


def drop_src(name, rel):
    return any(re.search(p, rel) for p in _DROP.get(name, []))


def prepend_includes(name):
    return _PREPEND.get(name, [])


def cflags(name):
    return _CFLAGS.get(name, [])


def adjust(name, props):
    drop = _DROP_DEPS.get(name)
    if drop:
        props = dict(props)
        for k in ("static_libs", "whole_static_libs", "shared_libs", "header_libs"):
            if props.get(k):
                props[k] = [d for d in props[k] if d not in drop]
        props["generated_headers"] = []
        props["generated_sources"] = []
    return props
