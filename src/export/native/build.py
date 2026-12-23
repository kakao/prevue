#!/usr/bin/env python3
"""HTML 내보내기가 브라우저에서 쓰는 그리기 모듈(native.wasm)을 공개 AOSP 소스에서 굽는다.

layoutlib의 네이티브 라이브러리(libandroid_runtime과 hwui · Skia · minikin · HarfBuzz · ICU)를 Emscripten으로 옮긴 것이다.

  python3 src/export/native/build.py --out <폴더>

Python 3 · Git · patch · JDK 21 이상이 있어야 한다. 소스 · Emscripten · layoutlib jar는 고정한 커밋과 해시로 받는다. 받은 것과
중간 결과는 .work/ 에 두고, PREVUE_NATIVE_WORK 로 자리를 바꾼다.

dist/ 는 손으로 고치지 않는다. 이 폴더나 layoutlib 버전을 고친 PR에서 CI의 "Export native module"이 모듈을 구워 dist/ 와 비교하고, 다르면
머지를 막는다. 바꿀 때는 그 실행의 export-native 첨부 파일을 dist/ 에 푼다.

되돌리면 조용히 깨지는 것
  - 플래그 헤더(aconfig/)의 값은 layoutlib 바이너리에서 읽는다. 서버와 다르면 픽셀이 달라진다.
  - -DNDEBUG 가 없으면 Skia가 디버그 판이 되어 layoutlib이 지나가는 자리에서 멈춘다.
  - -Werror=return-type 이 없으면 wasm 갈래가 없는 함수가 값을 돌려주지 않고 끝난다.
  - 모든 모듈이 SK_USER_CONFIG_HEADER 하나를 본다. 다르면 모듈마다 바이트 순서가 어긋난다.
  - 바인딩은 두 번 만든다. 등록되는 클래스는 한 번 링크해 불러 봐야 안다.

layoutlib 버전을 올릴 때
  1. 맞는 AOSP 커밋으로 sources.tsv 를, 새 jar의 해시로 이 파일을 고친다. 버전은 서버의 libs.versions.toml 에서 읽는다.
  2. macOS에서 tools/headers/regenerate.py 를 돌린다. 17.1.0은 platform/build/release 1dd4bb079b8d 의 cp4a 다.
  3. 패치가 맞는 자리에 들어갔는지 본다. 문맥이 짧은 패치는 엉뚱한 자리에 들어가도 성공한다.
  4. 내보낸 화면이 서버와 픽셀까지 같은지 확인한다.
"""
import argparse
import hashlib
import os
import platform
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
EMSCRIPTEN_BUILD = "6e9f6885cb17a3d6c8fd488a5cff730f50aba61d"
NODE_VERSION = "v24.24.0"
TOOLS = {
    ("Linux", "x86_64"): (
        ("linux/{}/wasm-binaries.tar.xz", "7b073a102b07eca5a0fe344037681e53162639f3540432456874c0446a5e8fa7"),
        ("linux-x64", "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17")),
    ("Darwin", "arm64"): (
        ("mac/{}/wasm-binaries-arm64.tar.xz", "8e91c0eca2b8728aa2babb32b805318eaf5e8d6652c6535163d0ea467a6d907c"),
        ("darwin-arm64", "b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960")),
}
LAYOUTLIB_SHA256 = "2b1b06df7dba7d448023305afcef7a97652a17dc3e0f531d61f01e652ce50bb1"
LAYOUTLIB_URL = "https://dl.google.com/dl/android/maven2/com/android/tools/layoutlib/layoutlib/{0}/layoutlib-{0}.jar"
PRODUCTS = ("native.wasm", "native.js", "jni-registry.tsv")
LICENSES = {
    "bionic": "libc/NOTICE",
    "external/expat": "COPYING", "external/fmtlib": "NOTICE", "external/freetype": "NOTICE",
    "external/googletest": "LICENSE", "external/harfbuzz_ng": "NOTICE src/ms-use/COPYING", "external/icu": "LICENSE", "external/libjpeg-turbo": "LICENSE.md README.ijg",
    "external/libpng": "LICENSE", "external/libultrahdr": "LICENSE", "external/perfetto": "LICENSE", "external/skia": "NOTICE modules/skcms/LICENSE",
    "external/vulkan-headers": "LICENSE", "external/webp": "NOTICE",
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
        run("git", "-C", folder, "sparse-checkout", "set", "--no-cone" if sparse[0].startswith("/") else "--cone", *sparse)
    run("git", "-C", folder, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit)
    run("git", "-C", folder, "-c", "advice.detachedHead=false", "checkout", "-q", commit)


def download(url, sha256, target):
    if target.is_file() and hashlib.sha256(target.read_bytes()).hexdigest() == sha256:
        return
    print(f"fetch {url}", flush=True)
    draft = target.with_name(target.name + ".part")
    with urllib.request.urlopen(url) as answer, open(draft, "wb") as out:
        shutil.copyfileobj(answer, out)
    found = hashlib.sha256(draft.read_bytes()).hexdigest()
    if found != sha256:
        sys.exit(f"{url} is {found}, expected {sha256}")
    os.replace(draft, target)


def unpack(url, sha256, folder):
    stamp = folder / ".sha256"
    if stamp.is_file() and stamp.read_text() == sha256:
        return False
    archive = layout.WORK / f"{folder.name}.tar.xz"
    download(url, sha256, archive)
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir()
    run("tar", "-xJf", archive, "-C", folder, "--strip-components", "1")
    archive.unlink()
    stamp.write_text(sha256)
    return True


def layoutlib_version():
    catalog = (layout.NATIVE.parent.parent / "server/gradle/libs.versions.toml").read_text()
    return re.search(r'^layoutlib = "([^"]+)"', catalog, re.M)[1]


def fetch():
    layout.WORK.mkdir(parents=True, exist_ok=True)
    for path, repository, commit, sparse in layout.sources():
        print(f"fetch {path}", flush=True)
        checkout(layout.AOSP / path, f"https://android.googlesource.com/{repository}", commit, sparse.split())
    machine = (platform.system(), platform.machine())
    if machine not in TOOLS:
        sys.exit(f"no pinned Emscripten for {machine}")
    (emscripten, emscripten_sha256), (node, node_sha256) = TOOLS[machine]
    unpack(f"https://nodejs.org/dist/{NODE_VERSION}/node-{NODE_VERSION}-{node}.tar.xz", node_sha256, layout.NODE)
    new = unpack("https://storage.googleapis.com/webassembly/emscripten-releases-builds/" + emscripten.format(EMSCRIPTEN_BUILD),
                 emscripten_sha256, layout.TOOLCHAIN)
    if new or not (layout.EMSCRIPTEN / "node_modules").is_dir():
        run(layout.NODE / "bin/npm", "ci", "--omit=dev", "--ignore-scripts", cwd=layout.EMSCRIPTEN, env=layout.environment())
    layout.EM_CONFIG.write_text(f"NODE_JS = {str(layout.NODE / 'bin/node')!r}\nLLVM_ROOT = {str(layout.TOOLCHAIN / 'bin')!r}\n"
                                f"BINARYEN_ROOT = {str(layout.TOOLCHAIN)!r}\n")
    download(LAYOUTLIB_URL.format(layoutlib_version()), LAYOUTLIB_SHA256, layout.LAYOUTLIB_JAR)


def emxx(*arguments, **options):
    run(layout.EMSCRIPTEN / "em++", *arguments, env=layout.environment(), **options)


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
    run(layout.EMSCRIPTEN / "emar", "rcs", library, *objects, env=layout.environment())


def bridge_flags(mk):
    runtime, hwui = mk.plan("libandroid_runtime"), mk.plan("libhwui")
    joined = {"quote": hwui["quote"], "inc": runtime["inc"] + [path for path in hwui["inc"] if path not in runtime["inc"]]}
    return [flag for flag in runtime["cpp"] if not flag.startswith(("-O", "-g"))] + mk.include_flags(joined)


def check_undefined_symbols(log):
    allowed = {line.split("\t")[0] for line in (layout.NATIVE / "allowed_undefined.txt").read_text().splitlines()}
    found = set(re.findall(r"undefined symbol: (\S+)", log))
    if found != allowed:
        sys.exit(f"undefined symbols differ from allowed_undefined.txt: new {sorted(found - allowed)}, gone {sorted(allowed - found)}\n{log[:2000]}")


def link(flags):
    out, sources = layout.BRIDGE, layout.NATIVE / "bridge"
    run(sys.executable, sources / "generate.py")
    run(sys.executable, sources / "registrars.py")
    for source in (sources / "jni_bridge.cpp", out / "bindings.cpp"):
        emxx("-O2", *flags, f"-I{sources}", f"-I{out}", "-c", source, "-o", out / f"{source.stem}.o")
    whole, rest = ([layout.LIB / f"{name}.a" for name in LIBRARIES if (name in WHOLE) == wanted] for wanted in (True, False))
    log = subprocess.run([str(word) for word in (
        layout.EMSCRIPTEN / "em++", "-O2", "--no-entry", out / "jni_bridge.o", out / "bindings.o",
        "-Wl,--whole-archive", *whole, "-Wl,--no-whole-archive", *rest, layout.LIB / "libwasm_compat.a",
        f"-sEXPORTED_FUNCTIONS=@{out / 'exports.json'}", "-sEXPORTED_RUNTIME_METHODS=FS,UTF8ToString,stringToNewUTF8,HEAP8,wasmTable",
        "-sSTACK_SIZE=1048576", "-sSTACK_OVERFLOW_CHECK=2", "-sALLOW_MEMORY_GROWTH=1", "-sMODULARIZE=1", "-sEXPORT_NAME=createNative",
        "-sENVIRONMENT=web,node", "-sERROR_ON_UNDEFINED_SYMBOLS=0", "-sWARN_ON_UNDEFINED_SYMBOLS=1", "-o", out / "native.js")],
        stderr=subprocess.PIPE, text=True, env=layout.environment())
    if log.returncode:
        sys.exit(log.stderr)
    check_undefined_symbols(log.stderr)
    run(layout.NODE / "bin/node", sources / "registry.cjs", out)


def build():
    apply()
    import mk
    used = set().union(*(mk.build(name) for name in LIBRARIES))
    compat()
    flags = bridge_flags(mk)
    shutil.rmtree(layout.BRIDGE, ignore_errors=True)
    for _ in range(2):
        link(flags)
    return used


def components_of(files):
    paths = sorted((path for path, *_ in layout.sources()), key=len, reverse=True)
    used = set()
    for file in files:
        if not file.startswith(f"{layout.AOSP}/"):
            continue
        inside = file[len(f"{layout.AOSP}/"):]
        component = next((path for path in paths if inside.startswith(f"{path}/")), None)
        if component is None:
            sys.exit(f"{file} belongs to no line of sources.tsv")
        used.add(component)
    return used


def write_licenses(file, headers):
    used = components_of(headers)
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
    used = build()
    refuse_local_paths()
    out.mkdir(parents=True, exist_ok=True)
    write_licenses(out / "LICENSES.txt", used)
    for name in PRODUCTS:
        shutil.copyfile(layout.BRIDGE / name, out / name)
        print(hashlib.sha256((out / name).read_bytes()).hexdigest(), name)


if __name__ == "__main__":
    main()
