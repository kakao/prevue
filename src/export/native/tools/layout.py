import os
from pathlib import Path

NATIVE = Path(__file__).resolve().parent.parent
WORK = Path(os.environ.get("PREVUE_NATIVE_WORK") or NATIVE / ".work").resolve()
AOSP = WORK / "aosp"
OVERLAY = WORK / "overlay"
OUT = WORK / "out"
LIB = OUT / "lib"
BRIDGE = OUT / "bridge"
EMSDK = WORK / "emsdk"
EMSCRIPTEN = EMSDK / "upstream/emscripten"
LAYOUTLIB_JAR = WORK / "layoutlib.jar"
