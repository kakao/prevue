#!/usr/bin/env python3
import subprocess
import sys

from dev_client import SRC, checkout, emit, plugin_sdk, sdk_argv


def stop():
    if len(sys.argv) != 1:
        sys.exit("usage: tools/stop-worktree.py")
    code = emit(checkout("stop", {"mine": True}))
    tree = plugin_sdk(SRC.parent / "build/plugin")
    if tree.resolve() == tree and any((tree / file).is_file() for file in ("launcher/locations.py", "launcher/index.js")):
        baked = subprocess.run(sdk_argv("stop", {"mine": True}, tree=tree))
        return code or baked.returncode
    return code


if __name__ == "__main__":
    sys.exit(stop())
