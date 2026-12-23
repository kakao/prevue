import hashlib
import glob
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import bp
import layout
import wasm_overrides as OV

ROOT, OUT, EMSCRIPTEN, OVERLAY = map(str, (layout.AOSP, layout.OUT, layout.EMSCRIPTEN, layout.OVERLAY))

TARGETS = ["host", "not_windows", "linux", "host_linux", "linux_glibc"]
DEP_KEYS = ["static_libs", "whole_static_libs", "shared_libs", "header_libs"]
EXPORT_DEP_KEYS = ["export_static_lib_headers", "export_shared_lib_headers", "export_header_lib_headers"]


def index():
    mods = {}
    for top, folders, files in os.walk(ROOT):
        folders.sort()
        if "Android.bp" not in files:
            continue
        p = os.path.join(top, "Android.bp")
        try:
            parsed = bp.parse(open(p, errors="ignore").read())
        except SyntaxError:
            continue
        rel = os.path.relpath(top, ROOT)
        if "Android.gen.bp" in files:
            parsed += bp.parse(open(os.path.join(top, "Android.gen.bp"), errors="ignore").read())
        for typ, props in parsed:
            n = props.get("name")
            if isinstance(n, str) and (n not in mods or (typ.startswith("cc_") and not mods[n]["type"].startswith("cc_"))):
                mods[n] = {"type": typ, "dir": rel, "props": props}
    return mods


MODS = index()


def resolved(name):
    m = MODS.get(name)
    if m is None:
        return None
    props = {}
    for d in m["props"].get("defaults", []) or []:
        dp = resolved(d)
        if dp is not None:
            props = bp.merge(props, {k: v for k, v in dp.items() if k != "name"})
    props = bp.merge(props, m["props"])
    tgt = props.get("target") or {}
    for t in TARGETS:
        if isinstance(tgt.get(t), dict):
            props = bp.merge(props, tgt[t])
    props.pop("target", None)
    props.pop("arch", None)
    props = OV.adjust(name, props)
    return props


def mdir(name):
    return os.path.join(ROOT, MODS[name]["dir"])


def exported_includes(name, seen):
    if name in seen or name not in MODS:
        return []
    seen.add(name)
    p = resolved(name)
    d = mdir(name)
    inc = [os.path.join(d, x) for x in (p.get("export_include_dirs") or []) + (p.get("export_system_include_dirs") or [])]
    for k in EXPORT_DEP_KEYS:
        for dep in p.get(k) or []:
            inc += exported_includes(dep, seen)
    for dep in p.get("whole_static_libs") or []:
        inc += exported_includes(dep, seen)
    return inc


def expand_srcs(name, p):
    d = mdir(name)
    out = []
    excl = []
    for e in p.get("exclude_srcs") or []:
        excl += [os.path.normpath(x) for x in glob.glob(os.path.join(d, e), recursive=True)]
    for s in p.get("srcs") or []:
        if s.startswith(":"):
            fg = s[1:].split("{")[0]
            if fg in MODS and MODS[fg]["type"] == "filegroup":
                fp = resolved(fg)
                fd = mdir(fg)
                for x in fp.get("srcs") or []:
                    out += sorted(glob.glob(os.path.join(fd, x), recursive=True))
            else:
                print(f"  ! {name}: skipping generated source {s}", file=sys.stderr)
            continue
        out += sorted(glob.glob(os.path.join(d, s), recursive=True))
    out += [os.path.join(d, x) for x in OV.add_srcs(name)]
    out = [os.path.normpath(x) for x in out if x.endswith((".c", ".cc", ".cpp", ".cxx", ".S"))]
    return [x for x in out if x not in excl and not OV.drop_src(name, os.path.relpath(x, d))]


def split(flags):
    return [x for f in flags for x in f.split()]


def plan(name):
    p = resolved(name)
    if p is None:
        sys.exit(f"no such module: {name}")
    d = mdir(name)
    inc = OV.prepend_includes(name) + [str(layout.NATIVE / "compat")]
    inc += [os.path.join(d, x) for x in (p.get("local_include_dirs") or [])]
    inc += [os.path.join(d, x) for x in (p.get("export_include_dirs") or [])]
    inc += [os.path.join(ROOT, x) for x in (p.get("include_dirs") or [])]
    seen = {name}
    tail = OV.global_includes()
    for k in DEP_KEYS:
        for dep in p.get(k) or []:
            inc += exported_includes(dep, seen)
    uniq = []
    for i in inc + tail:
        i = os.path.normpath(i)
        if i not in uniq:
            uniq.append(i)
    base = ["-O2", "-g0", "-Wno-everything", "-fno-exceptions", "-D__STDC_FORMAT_MACROS", "-D__STDC_CONSTANT_MACROS",
            "-D__STDC_LIMIT_MACROS", "-D_GNU_SOURCE"] + OV.global_cflags()
    if not p.get("rtti"):
        base.append("-fno-rtti")
    cflags = base + [f for f in split(p.get("cflags") or []) if not f.startswith("-W")] + OV.cflags(name)
    cpp = cflags + ["-std=" + (p.get("cpp_std") or "gnu++23")] + [f for f in split(p.get("cppflags") or []) if not f.startswith("-W")]
    c = cflags + ["-std=" + (p.get("c_std") or "gnu17")] + [f for f in split(p.get("conlyflags") or []) if not f.startswith("-W")]
    return {"srcs": expand_srcs(name, p), "inc": uniq, "quote": [d], "cpp": cpp, "c": c}


def include_flags(pl):
    def ovl(dirs):
        out = []
        for i in dirs:
            o = os.path.join(OVERLAY, os.path.relpath(i, ROOT))
            if i.startswith(ROOT + os.sep) and os.path.isdir(o):
                out.append(o)
            out.append(i)
        return out
    return [f"-iquote{i}" for i in ovl(pl["quote"])] + [f"-I{i}" for i in ovl(pl["inc"])] + [f"-idirafter{i}" for i in pl["quote"]]


def headers(dep):
    return open(dep).read().replace("\\\n", " ").split(":", 1)[1].split()


def fresh(obj, dep, stamp, key):
    if not (os.path.exists(obj) and os.path.exists(dep) and os.path.exists(stamp)) or open(stamp).read() != key:
        return False
    built = os.path.getmtime(obj)
    return all(os.path.exists(f) and os.path.getmtime(f) <= built for f in headers(dep))


def build(name):
    pl = plan(name)
    objects = os.path.join(OUT, "obj", name)
    includes = include_flags(pl)
    environment = layout.environment()
    toolchain = (layout.TOOLCHAIN / ".sha256").read_text()

    def one(source):
        rel = os.path.relpath(source, ROOT)
        obj = os.path.join(objects, rel + ".o")
        dep, stamp = obj + ".d", obj + ".key"
        patched = os.path.join(OVERLAY, rel)
        real, extra = (patched, [f"-iquote{os.path.dirname(source)}"]) if os.path.exists(patched) else (source, [])
        is_c = source.endswith(".c")
        command = ([os.path.join(EMSCRIPTEN, "emcc" if is_c else "em++"), "-c", real, "-o", obj, "-MD", "-MF", dep]
                   + pl["c" if is_c else "cpp"] + extra + includes)
        key = hashlib.sha256("\0".join([toolchain, *command]).encode()).hexdigest()
        if not fresh(obj, dep, stamp, key):
            os.makedirs(os.path.dirname(obj), exist_ok=True)
            done = subprocess.run(command, capture_output=True, text=True, env=environment)
            if done.returncode:
                return obj, [], f"{rel}\n{done.stderr}"
            with open(stamp, "w") as out:
                out.write(key)
        return obj, headers(dep), ""

    with ThreadPoolExecutor(os.cpu_count()) as pool:
        results = list(pool.map(one, pl["srcs"]))
    failed = [error for *_, error in results if error]
    if failed:
        sys.exit(f"{name}: {len(failed)} sources failed\n" + "\n".join(error[:2000] for error in failed[:8]))
    library = layout.LIB / f"{name}.a"
    library.parent.mkdir(parents=True, exist_ok=True)
    library.unlink(missing_ok=True)
    subprocess.run([os.path.join(EMSCRIPTEN, "emar"), "rcs", str(library)] + [obj for obj, *_ in results], check=True, env=environment)
    print(f"{name}: {len(results)} sources", flush=True)
    return {os.path.normpath(used) for _, found, _ in results for used in found}
