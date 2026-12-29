#!/usr/bin/env python3
import subprocess
import sys

from dev_client import SRC, checkout, emit, sdk_argv


def stop():
    if len(sys.argv) != 1:
        sys.exit("usage: tools/stop-worktree.py")
    code = emit(checkout("stop", {"mine": True}))
    tree = SRC.parent / "build/plugin/runtime"
    if tree.resolve() == tree and (tree / "launcher/locations.py").is_file():
        baked = subprocess.run(sdk_argv("stop", {"mine": True}, tree=tree))
        return code or baked.returncode
    return code


if __name__ == "__main__":
    sys.exit(stop())
