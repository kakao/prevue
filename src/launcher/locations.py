import os
from pathlib import Path

TREE = Path(os.path.abspath(__file__)).parent.parent
CHECKOUT = TREE.parent if (TREE / "server").is_dir() and TREE.name == "src" else None
ROOT = CHECKOUT / "plugin" if CHECKOUT else TREE.parent
DIST = CHECKOUT / "build/plugin" if CHECKOUT else ROOT
CLI = CHECKOUT / "src/clients/cli/bin/prevue" if CHECKOUT else ROOT / "bin/prevue"
if os.name == "nt":
    CLI = CLI.with_suffix(".cmd")
HELP = TREE / ("clients/cli/help" if CHECKOUT else "help")
DUMP_INIT = (CHECKOUT / "src/server/gradle/dump-classpath.init.gradle.kts" if CHECKOUT
             else DIST / "toolchain/dump-classpath.init.gradle.kts")
CONTRACT = TREE / "contract/commands.json"
GRADLE_WRAPPER = "gradlew.bat" if os.name == "nt" else "gradlew"


def gradle_command(directory):
    return str(Path(directory) / GRADLE_WRAPPER) if os.name == "nt" else "./gradlew"
