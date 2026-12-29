import os
from pathlib import Path

from launcher import host

TREE = Path(os.path.abspath(__file__)).parent.parent
CHECKOUT = TREE.parent if (TREE / "server").is_dir() and TREE.name == "src" else None
ROOT = CHECKOUT / "plugin" if CHECKOUT else TREE.parent
DIST = CHECKOUT / "build/plugin" if CHECKOUT else ROOT
CLI = (CHECKOUT / "src/clients/cli/bin" if CHECKOUT else ROOT / "bin") / host.CLI
HELP = TREE / ("clients/cli/help" if CHECKOUT else "help")
DUMP_INIT = (CHECKOUT / "src/server/gradle/dump-classpath.init.gradle.kts" if CHECKOUT
             else DIST / "toolchain/dump-classpath.init.gradle.kts")
CONTRACT = TREE / "contract/commands.json"
