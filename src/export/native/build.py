#!/usr/bin/env python3
"""HTML 내보내기가 브라우저에서 쓰는 그리기 모듈(native.wasm)을 공개 AOSP 소스에서 굽는다.

layoutlib의 네이티브 라이브러리(libandroid_runtime과 hwui · Skia · minikin · HarfBuzz · ICU)를 Emscripten으로 옮긴 것이다.

  python3 src/export/native/build.py --out <폴더>

Python 3 · Git · patch · JDK 21 이상이 있어야 한다. 소스 · Emscripten · layoutlib jar는 고정한 커밋과 해시로 받는다. 받은 것과
중간 결과는 .work/ 에 두고, PREVUE_NATIVE_WORK 로 자리를 바꾼다.

dist/ 는 손으로 고치지 않는다. 이 폴더를 고친 PR에서 "Export native module" 워크플로가 모듈을 구워 dist/ 와 비교한다. 바꿀 때는 그
실행의 export-native 첨부 파일을 dist/ 에 푼다.

되돌리면 조용히 깨지는 것
  - 플래그 헤더(aconfig/)의 값은 layoutlib 바이너리에서 읽는다. 서버와 다르면 픽셀이 달라진다.
  - -DNDEBUG 가 없으면 Skia가 디버그 판이 되어 layoutlib이 지나가는 자리에서 멈춘다.
  - -Werror=return-type 이 없으면 wasm 갈래가 없는 함수가 값을 돌려주지 않고 끝난다.
  - 모든 모듈이 SK_USER_CONFIG_HEADER 하나를 본다. 다르면 모듈마다 바이트 순서가 어긋난다.
  - 바인딩은 두 번 만든다. 등록되는 클래스는 한 번 링크해 불러 봐야 안다.

layoutlib 버전을 올릴 때
  1. 맞는 AOSP 커밋으로 sources.tsv 를, 새 jar의 버전과 해시로 이 파일을 고친다.
  2. macOS에서 tools/headers/regenerate.py 를 돌린다. 17.1.0은 platform/build/release 1dd4bb079b8d 의 cp4a 다.
  3. 패치가 맞는 자리에 들어갔는지 본다. 문맥이 짧은 패치는 엉뚱한 자리에 들어가도 성공한다.
  4. 내보낸 화면이 서버와 픽셀까지 같은지 확인한다.
"""
import argparse
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parent / "tools"))
import layout
from apply_patches import apply

LIBRARIES = ("libandroid_runtime libhwui libminikin libandroidfw libinput libhostgraphics libui-types libskia libharfbuzz_ng libft2 "
             "libicu_static libicui18n libicuuc libicuuc_stubdata libpng libjpeg libwebp-decode libwebp-encode libwuffs_mirror_release_c "
             "libexpat libz libnativehelper libutils libutils_binder libziparchive libincfs-utils libcutils libbase fmtlib liblog").split()
WHOLE = ("libandroid_runtime", "libhwui")
EMSDK_VERSION = "6.0.12"
EMSDK_COMMIT = "fb4a370163946039f9b51e3ddc9939ce78cb5a41"
LAYOUTLIB_VERSION = "17.1.0"
LAYOUTLIB_SHA256 = "2b1b06df7dba7d448023305afcef7a97652a17dc3e0f531d61f01e652ce50bb1"
LAYOUTLIB_URL = "https://dl.google.com/dl/android/maven2/com/android/tools/layoutlib/layoutlib/{0}/layoutlib-{0}.jar"
PRODUCTS = ("native.wasm", "native.js", "jni-registry.tsv")
LICENSES = {
    "external/expat": "COPYING", "external/flatbuffers": "LICENSE", "external/fmtlib": "NOTICE", "external/freetype": "NOTICE",
    "external/googletest": "LICENSE", "external/harfbuzz_ng": "NOTICE src/ms-use/COPYING", "external/icu": "LICENSE", "external/libjpeg-turbo": "LICENSE.md",
    "external/libpng": "LICENSE", "external/libultrahdr": "LICENSE", "external/perfetto": "LICENSE", "external/skia": "NOTICE modules/skcms/LICENSE",
    "external/tinyxml2": "LICENSE.txt", "external/vulkan-headers": "LICENSE", "external/webp": "NOTICE",
    "external/wuffs-mirror-release-c": "LICENSE", "external/zlib": "LICENSE", "frameworks/av": "NOTICE", "frameworks/base": "NOTICE",
    "frameworks/minikin": "../base/NOTICE", "frameworks/native": "NOTICE", "hardware/libhardware": "NOTICE", "libnativehelper": "NOTICE",
    "system/core": "libutils/NOTICE libcutils/NOTICE", "system/incremental_delivery": "incfs/NOTICE", "system/libbase": "NOTICE",
    "system/libziparchive": "../libbase/NOTICE", "system/logging": "liblog/NOTICE",
}
TOOLCHAIN_LICENSES = {
    "emscripten": "LICENSE", "musl": "system/lib/libc/musl/COPYRIGHT", "libcxx": "system/lib/libcxx/LICENSE.TXT",
    "libcxxabi": "system/lib/libcxxabi/LICENSE.TXT", "compiler-rt": "system/lib/compiler-rt/LICENSE.TXT",
}


def run(*command, **options):
    subprocess.run([str(word) for word in command], check=True, **options)


def checkout(folder, url, commit, sparse=()):
    if (folder / ".git").is_dir():
        at = subprocess.run(["git", "-C", str(folder), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
        if at == commit:
            return
        shutil.rmtree(folder)
    folder.mkdir(parents=True)
    run("git", "init", "-q", folder)
    run("git", "-C", folder, "remote", "add", "origin", url)
    if sparse:
        run("git", "-C", folder, "sparse-checkout", "set", *sparse)
    run("git", "-C", folder, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit)
    run("git", "-C", folder, "-c", "advice.detachedHead=false", "checkout", "-q", commit)


def fetch():
    for line in (layout.NATIVE / "sources.tsv").read_text().splitlines():
        path, repository, commit, sparse = line.split("\t")
        print(f"fetch {path}", flush=True)
        checkout(layout.AOSP / path, f"https://android.googlesource.com/{repository}", commit, sparse.split())
    checkout(layout.EMSDK, "https://github.com/emscripten-core/emsdk.git", EMSDK_COMMIT)
    run(layout.EMSDK / "emsdk", "install", EMSDK_VERSION)
    run(layout.EMSDK / "emsdk", "activate", EMSDK_VERSION)
    if not layout.LAYOUTLIB_JAR.is_file():
        draft = layout.LAYOUTLIB_JAR.with_suffix(".part")
        with urllib.request.urlopen(LAYOUTLIB_URL.format(LAYOUTLIB_VERSION)) as answer, open(draft, "wb") as out:
            shutil.copyfileobj(answer, out)
        os.replace(draft, layout.LAYOUTLIB_JAR)
    if hashlib.sha256(layout.LAYOUTLIB_JAR.read_bytes()).hexdigest() != LAYOUTLIB_SHA256:
        sys.exit(f"{layout.LAYOUTLIB_JAR} is not layoutlib {LAYOUTLIB_VERSION}")


def emxx(*arguments, **options):
    run(layout.EMSCRIPTEN / "em++", *arguments, **options)


def compat():
    import wasm_overrides
    objects = []
    for source in sorted((layout.NATIVE / "compat/src").glob("*.cpp")):
        objects.append(layout.OUT / f"compat/{source.name}.o")
        objects[-1].parent.mkdir(parents=True, exist_ok=True)
        emxx("-std=gnu++20", "-O2", *wasm_overrides.PREFIX_MAPS, "-c", source, "-o", objects[-1],
             *(f"-I{layout.AOSP / path}" for path in ("external/perfetto/include", "frameworks/native/libs/tracing_perfetto/include",
                                                     "libnativehelper/include_jni")))
    library = layout.LIB / "libwasm_compat.a"
    library.unlink(missing_ok=True)
    run(layout.EMSCRIPTEN / "emar", "rcs", library, *objects)


def bridge_flags(mk):
    runtime, hwui = mk.plan("libandroid_runtime"), mk.plan("libhwui")
    joined = {"quote": hwui["quote"], "inc": runtime["inc"] + [path for path in hwui["inc"] if path not in runtime["inc"]]}
    return [flag for flag in runtime["cpp"] if not flag.startswith(("-O", "-g"))] + mk.include_flags(joined)


def refuse_unknown_symbols(log):
    allowed = {line.split("\t")[0] for line in (layout.NATIVE / "allowed_undefined.txt").read_text().splitlines()}
    unknown = set(re.findall(r"undefined symbol: (\S+)", log)) - allowed
    if unknown:
        sys.exit("undefined symbols outside allowed_undefined.txt: " + ", ".join(sorted(unknown)))


def link(flags):
    out, sources = layout.BRIDGE, layout.NATIVE / "bridge"
    run(sys.executable, sources / "generate.py")
    run(sys.executable, sources / "registrars.py")
    for source in (sources / "jni_bridge.cpp", out / "bindings.cpp"):
        emxx("-O2", *flags, f"-I{sources}", f"-I{out}", "-c", source, "-o", out / f"{source.stem}.o")
    archives = [layout.LIB / f"{name}.a" for name in LIBRARIES]
    log = subprocess.run([str(word) for word in (
        layout.EMSCRIPTEN / "em++", "-O2", "--no-entry", out / "jni_bridge.o", out / "bindings.o",
        "-Wl,--whole-archive", *archives[:len(WHOLE)], "-Wl,--no-whole-archive", *archives[len(WHOLE):], layout.LIB / "libwasm_compat.a",
        f"-sEXPORTED_FUNCTIONS=@{out / 'exports.json'}", "-sEXPORTED_RUNTIME_METHODS=FS,UTF8ToString,stringToNewUTF8,HEAP8,wasmTable",
        "-sSTACK_SIZE=1048576", "-sSTACK_OVERFLOW_CHECK=2", "-sALLOW_MEMORY_GROWTH=1", "-sMODULARIZE=1", "-sEXPORT_NAME=createNative",
        "-sENVIRONMENT=web,node", "-sERROR_ON_UNDEFINED_SYMBOLS=0", "-sWARN_ON_UNDEFINED_SYMBOLS=1", "-o", out / "native.js")],
        stderr=subprocess.PIPE, text=True)
    if log.returncode:
        sys.exit(log.stderr)
    refuse_unknown_symbols(log.stderr)
    node = next((layout.EMSDK / "node").glob("*/bin/node"))
    run(node, sources / "registry.cjs", out)


def build():
    apply()
    import mk
    for name in LIBRARIES:
        mk.build(name)
    compat()
    flags = bridge_flags(mk)
    shutil.rmtree(layout.BRIDGE, ignore_errors=True)
    for _ in range(2):
        link(flags)


def compiled_from():
    used = set()
    for dependencies in (layout.OUT / "obj").rglob("*.d"):
        used |= set(re.findall(re.escape(f"{layout.AOSP}/") + r"((?:external|frameworks|hardware|system)/[^/\s]+|libnativehelper)/", dependencies.read_text()))
    return used


def write_licenses(file):
    used = compiled_from()
    unlisted = used - LICENSES.keys()
    if unlisted:
        sys.exit("no license file is named for " + ", ".join(sorted(unlisted)))
    sources = [(component, [layout.AOSP / component / path for path in LICENSES[component].split()]) for component in sorted(used)]
    sources += [(component, [layout.EMSCRIPTEN / path]) for component, path in TOOLCHAIN_LICENSES.items()]
    components = {}
    for component, paths in sources:
        for path in paths:
            components.setdefault(path.read_text().strip("\n"), []).append(component)
    rule = "=" * 80
    file.write_text("native.wasm contains code from the components below.\n\n" + "\n".join(
        f"{rule}\n{', '.join(names)}\n{rule}\n\n{text}\n" for text, names in components.items()))


def refuse_local_paths():
    for name in PRODUCTS:
        content = (layout.BRIDGE / name).read_bytes()
        found = [place for place in (str(Path.home()), str(layout.WORK), str(layout.NATIVE)) if place.encode() in content]
        if found:
            sys.exit(f"{name} contains a path of this computer: {found}")


def main():
    parser = argparse.ArgumentParser(description="Builds native.wasm from pinned AOSP sources.")
    parser.add_argument("--out", type=Path, default=layout.NATIVE / "dist")
    out = parser.parse_args().out
    fetch()
    build()
    refuse_local_paths()
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    for name in PRODUCTS:
        shutil.copyfile(layout.BRIDGE / name, out / name)
        print(hashlib.sha256((out / name).read_bytes()).hexdigest(), name)
    write_licenses(out / "LICENSES.txt")


if __name__ == "__main__":
    main()
