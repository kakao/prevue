#!/usr/bin/env python3
import sys

from dev_client import checkout, emit

if __name__ == "__main__":
    if len(sys.argv) != 1:
        sys.exit("usage: tools/stop-worktree.py")
    sys.exit(emit(checkout("stop", {"mine": True})))
