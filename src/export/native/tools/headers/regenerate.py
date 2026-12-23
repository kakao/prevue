import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from layout import AOSP, NATIVE

BASE, PLATFORM = AOSP / "frameworks/base", AOSP / "frameworks/native"
FLAGS = {
    "android.content.res": BASE / "core/java/android/content/res/flags.aconfig",
    "android.view.accessibility": BASE / "core/java/android/view/accessibility/flags/accessibility_flags.aconfig",
    "com.android.graphics.hwui.flags": BASE / "libs/hwui/aconfig/hwui_flags.aconfig",
    "com.android.graphics.libgui.flags": PLATFORM / "libs/gui/libgui_flags.aconfig",
    "com.android.graphics.surfaceflinger.flags": PLATFORM / "services/surfaceflinger/surfaceflinger_flags_new.aconfig",
    "com.android.input.flags": PLATFORM / "libs/input/input_flags.aconfig",
}
TEXT_FLAGS = BASE / "core/java/android/text/flags"
ENUMS = ("FocusDirection", "IInputConstants", "InputConfig", "InputEventInjectionResult", "InputEventInjectionSync", "MotionEventFlag",
         "PointerCaptureMode", "PointerIconType")


def python(script, *arguments, **options):
    return subprocess.run([sys.executable, HERE / script, *arguments], check=True, **options)


def main():
    parser = argparse.ArgumentParser(description="Regenerates aconfig/ and gen/ from the pinned sources. macOS only.")
    parser.add_argument("--library", type=Path, required=True, help="libandroid_runtime.dylib of layoutlib-runtime (data/mac-arm/lib64)")
    parser.add_argument("--build-release", type=Path, required=True, help="checkout of platform/build/release")
    parser.add_argument("--release", required=True, help="release configuration, such as cp4a")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder)
        with open(work / "release.tsv", "w") as out:
            python("release_flags.py", options.build_release, options.release, stdout=out)
        declared = [f"{package}={path}" for package, path in FLAGS.items()]
        declared.append("com.android.text.flags=" + ",".join(str(path) for path in sorted(TEXT_FLAGS.glob("*.aconfig"))))
        python("aconfig_from_binary.py", options.library, work / "headers", *declared, env=dict(os.environ, RELEASE_FLAGS=str(work / "release.tsv")))
        for header in (work / "headers").glob("*.h"):
            shutil.copyfile(header, NATIVE / "aconfig" / header.name)
    for name in ENUMS:
        python("aidl_stub.py", next((PLATFORM / "libs").rglob(f"android/os/{name}.aidl")), NATIVE / "gen")
    python("sysprop_stub.py", next((BASE / "libs/hwui").rglob("HWUIProperties.sysprop")), NATIVE / "gen/HWUIProperties.sysprop.h")
    linux = AOSP / "bionic/libc/kernel/uapi/linux"
    python("input_labels.py", linux / "input-event-codes.h", linux / "input.h", NATIVE / "gen/input.h-labels.h")


if __name__ == "__main__":
    main()
