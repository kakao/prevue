import shutil
import subprocess
import sys

from layout import AOSP, NATIVE, OVERLAY

PATCHES = NATIVE / "patches"


def apply():
    shutil.rmtree(OVERLAY, ignore_errors=True)
    for patch in sorted(PATCHES.rglob("*.patch")):
        source = patch.relative_to(PATCHES).with_suffix("")
        target = OVERLAY / source
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(AOSP / source, target)
        done = subprocess.run(["patch", "-s", "-F0", "-p0", str(target), str(patch)], capture_output=True, text=True)
        if done.returncode:
            sys.exit(f"patch failed: {source}\n{done.stdout}{done.stderr}")
