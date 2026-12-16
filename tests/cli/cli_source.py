import json
from pathlib import Path
import runpy
import shutil
import sys

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / "src"
CLI = SRC / "clients/cli/bin/prevue"
sys.path.insert(0, str(SRC))


def copy_client(output):
    runpy.run_path(str(REPO / "tools/bake-client.py"))["copy_client"](REPO, Path(output))


def copy_checkout(root):
    for folder in ("clients/cli", "clients/sdk", "clients/mcp", "contract", "launcher"):
        shutil.copytree(SRC / folder, Path(root) / "src" / folder,
                        ignore=shutil.ignore_patterns("__pycache__"))
    (Path(root) / "src/server").mkdir(exist_ok=True)
    return str(Path(root) / "src/clients/cli/bin/prevue")


def drawn_call(out, key="next"):
    from clients.cli.next_line import line
    from clients.sdk.commands import addressed
    slot = json.loads(json.dumps(out[key + "Call"]))
    addressed(slot, out.get("repo"), "")
    return line(slot)
