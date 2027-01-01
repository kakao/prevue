import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile

PARTS = ("bin", "runtime", "skills")
REPO = Path(__file__).resolve().parent.parent


def copy_client(repo, output):
    src = repo / "src"
    mcp = src / "mcp"
    (output / "bin").mkdir(parents=True, exist_ok=True)
    for command in ("prevue-mcp", "prevue-mcp.cmd"):
        shutil.copy2(mcp / "bin" / command, output / "bin" / command)
    runtime = output / "runtime"
    subprocess.run(["node", str(repo / "tools/bundle-client.mjs"), str(runtime.resolve())], check=True)
    shutil.copy2(mcp / "bin/node.sh", runtime / "node.sh")
    shutil.copytree(mcp / "help", runtime / "help", dirs_exist_ok=True)
    (runtime / "contract").mkdir()
    shutil.copy2(src / "contract/commands.json", runtime / "contract")


def bake(repo, output):
    version = output / "VERSION"
    if version.is_symlink() or version.exists() and not version.is_file():
        raise ValueError(f"Cannot replace output version: {version}")
    for part in PARTS:
        target = output / part
        if target.is_symlink() or target.exists() and not target.is_dir():
            raise ValueError(f"Cannot replace output directory: {target}")
    legacy = output / "cli"
    if legacy.exists() and not legacy.is_symlink():
        if not (legacy / "launcher/locations.py").is_file() and not (legacy / "clients/cli/main.py").is_file():
            raise ValueError(f"Unrecognized cli directory: {legacy}")
    with tempfile.TemporaryDirectory(prefix="prevue-client-") as scratch:
        staging = Path(scratch)
        copy_client(repo, staging)
        subprocess.run(["sh", str(repo / "tools/gen-agents.sh"), "--product", str(staging / "skills")], check=True)
        for part in PARTS:
            target, source = output / part, staging / part
            target.mkdir(parents=True, exist_ok=True)
            for old in target.rglob("*"):
                if old.is_symlink() or old.is_file() and not (source / old.relative_to(target)).is_file():
                    old.unlink()
            for old in sorted(target.rglob("*"), key=lambda p: len(p.parts), reverse=True):
                if old.is_dir() and not old.is_symlink() and not any(old.iterdir()):
                    old.rmdir()
            shutil.copytree(source, target, dirs_exist_ok=True)
        if legacy.is_symlink():
            legacy.unlink()
        elif legacy.exists():
            shutil.rmtree(legacy)
        source = repo / "plugin/VERSION"
        if source.resolve() != version.resolve():
            shutil.copy2(source, version)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    bake(REPO, parser.parse_args().output)
