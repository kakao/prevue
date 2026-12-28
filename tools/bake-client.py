import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile

PARTS = ("bin", "cli", "skills")
REPO = Path(__file__).resolve().parent.parent


def copy_client(repo, output, *, release=False):
    src = repo / "src"
    cli = src / "clients/cli"
    (output / "bin").mkdir(parents=True, exist_ok=True)
    for command in (("prevue", "prevue.cmd", "prevue-mcp", "prevue-mcp.cmd") if release else ("prevue-mcp", "prevue-mcp.cmd")):
        shutil.copy2(cli / "bin" / command, output / "bin" / command)
    libraries = {
        "clients/sdk": src / "clients/sdk",
        "clients/mcp": src / "clients/mcp",
        "launcher": src / "launcher",
    }
    if release:
        libraries["clients/cli"] = cli
    for target, directory in libraries.items():
        dest = output / "cli" / target
        dest.mkdir(parents=True, exist_ok=True)
        for script in directory.glob("*.py"):
            shutil.copy2(script, dest / script.name)
    shutil.copytree(cli / "help", output / "cli/help", dirs_exist_ok=True)
    shutil.copytree(src / "contract", output / "cli/contract", dirs_exist_ok=True)


def bake(repo, output, *, release=False):
    with tempfile.TemporaryDirectory(prefix="prevue-client-") as scratch:
        staging = Path(scratch)
        copy_client(repo, staging, release=release)
        subprocess.run(["sh", str(repo / "tools/gen-agents.sh"), "--product", str(staging / "skills")], check=True)
        for part in PARTS:
            target, source = output / part, staging / part
            target.mkdir(parents=True, exist_ok=True)
            for old in target.rglob("*"):
                if (old.is_file() or old.is_symlink()) and not (source / old.relative_to(target)).is_file():
                    old.unlink()
            for old in sorted(target.rglob("*"), key=lambda p: len(p.parts), reverse=True):
                if old.is_dir() and not old.is_symlink() and not any(old.iterdir()):
                    old.rmdir()
            shutil.copytree(source, target, dirs_exist_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--client-only", action="store_true")
    parser.add_argument("--release", action="store_true")
    args = parser.parse_args()
    if args.client_only:
        copy_client(REPO, args.output, release=args.release)
    else:
        bake(REPO, args.output, release=args.release)
