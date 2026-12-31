import json
from pathlib import Path
import shutil
import sys

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / "src"
sys.path[:0] = [str(SRC), str(REPO / "tools")]
from dev_client import copy_python_client as copy_client, sdk_argv


def copy_checkout(root):
    for folder in ("clients/agent", "mcp", "contract", "launcher"):
        shutil.copytree(SRC / folder, Path(root) / "src" / folder,
                        ignore=shutil.ignore_patterns("__pycache__"))
    (Path(root) / "src/server").mkdir(exist_ok=True)
    return Path(root) / "src"


def next_call(out, key="next"):
    from clients.agent.commands import addressed
    slot = json.loads(json.dumps(out[key + "Call"]))
    addressed(slot, out.get("repo"), "")
    return slot
