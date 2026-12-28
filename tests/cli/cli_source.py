import json
from pathlib import Path
import runpy
import shutil
import sys

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / "src"
sys.path[:0] = [str(SRC), str(REPO / "tools")]
from dev_client import sdk_argv


def copy_client(output):
    runpy.run_path(str(REPO / "tools/bake-client.py"))["copy_client"](REPO, Path(output))


def copy_checkout(root):
    for folder in ("clients/cli/help", "clients/sdk", "clients/mcp", "contract", "launcher"):
        shutil.copytree(SRC / folder, Path(root) / "src" / folder,
                        ignore=shutil.ignore_patterns("__pycache__"))
    (Path(root) / "src/server").mkdir(exist_ok=True)
    return Path(root) / "src"


def next_call(out, key="next"):
    from clients.sdk.commands import addressed
    slot = json.loads(json.dumps(out[key + "Call"]))
    addressed(slot, out.get("repo"), "")
    return slot
