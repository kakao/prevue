import os
from pathlib import Path

NATIVE = Path(__file__).resolve().parent.parent
WORK = Path(os.environ.get("PREVUE_NATIVE_WORK") or NATIVE / ".work").resolve()
AOSP = WORK / "aosp"
OVERLAY = WORK / "overlay"
OUT = WORK / "out"
LIB = OUT / "lib"
BRIDGE = OUT / "bridge"
TOOLCHAIN = WORK / "emscripten"
EMSCRIPTEN = TOOLCHAIN / "emscripten"
EM_CONFIG = WORK / "emscripten.config"
NODE = WORK / "node"
LAYOUTLIB_JAR = WORK / "layoutlib.jar"


def sources():
    return [line.split("\t") for line in (NATIVE / "sources.tsv").read_text().splitlines()]


def environment():
    kept = {name: value for name, value in os.environ.items() if not name.startswith(("EM_", "EMCC_", "EMMAKEN_"))}
    return dict(kept, EM_CONFIG=str(EM_CONFIG), PATH=f"{NODE / 'bin'}{os.pathsep}{os.environ['PATH']}")
