import os
import re
import subprocess
import sys


def parse_aconfig(paths):
    pkg, flags = None, []
    for p in paths:
        t = open(p).read()
        m = re.search(r'^package:\s*"([^"]+)"', t, re.M)
        pkg = m.group(1)
        for block in re.findall(r"flag\s*\{(.*?)\n\}", t, re.S):
            n = re.search(r'name:\s*"([^"]+)"', block).group(1)
            flags.append(n)
    return pkg, sorted(set(flags))


def disasm(lib, cache):
    if not os.path.exists(cache):
        with open(cache, "w") as f:
            subprocess.run(["otool", "-arch", "arm64", "-tvV", lib], stdout=f, check=True)
    ins = {}
    order = []
    for line in open(cache):
        m = re.match(r"^([0-9a-f]{8,16})\s+(.*)$", line)
        if m:
            a = int(m.group(1), 16)
            ins[a] = m.group(2).strip()
            order.append(a)
    return ins, order


def symbols(lib):
    out = {}
    for line in subprocess.run(["nm", lib], capture_output=True, text=True).stdout.splitlines():
        parts = line.split()
        if len(parts) == 3 and parts[1] in "tT":
            out[parts[2].lstrip("_")] = int(parts[0], 16)
    return out


def classify(addr, ins, idx):
    i = idx.get(addr)
    if i is None:
        return "dynamic", []
    seq = [ins[a] for a in ORDER[i:i + 6]]
    m = re.match(r"mov\s+w0,\s+#0x([01])$", seq[0])
    if m and seq[1] == "ret":
        return int(m.group(1)), seq[:2]
    return "dynamic", seq


def header(pkg, values):
    us = pkg.replace(".", "_")
    up = us.upper()
    ns = pkg.replace(".", "::")
    lines = [
        "#pragma once",
        f"// 생성: tools/headers/aconfig_from_binary.py",
        "#include <stdbool.h>",
        f"#define {up}(FLAG) {up}_##FLAG",
    ]
    for n, v in values:
        lines.append(f"#define {up}_{n.upper()} {v}")
    lines += ["#ifdef __cplusplus", f"namespace {ns} {{"]
    for n, v in values:
        lines.append(f"constexpr inline bool {n}() {{ return {'true' if v else 'false'}; }}")
    lines += ["}", 'extern "C" {', "#endif"]
    for n, v in values:
        lines.append(f"static inline bool {us}_{n}(void) {{ return {v}; }}")
    lines += ["#ifdef __cplusplus", "}", "#endif", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    lib, outdir = sys.argv[1], sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    ins, ORDER = disasm(lib, os.path.join(outdir, ".disasm.txt"))
    idx = {a: i for i, a in enumerate(ORDER)}
    syms = symbols(lib)
    release = {}
    if os.environ.get("RELEASE_FLAGS"):
        for line in open(os.environ["RELEASE_FLAGS"]):
            p_, n_, st_, _ = line.rstrip("\n").split("\t")
            release[(p_, n_)] = 1 if st_ == "ENABLED" else 0
    for spec in sys.argv[3:]:
        want, files = spec.split("=", 1)
        pkg, flags = parse_aconfig(files.split(","))
        assert pkg == want, (pkg, want)
        us = pkg.replace(".", "_")
        vals, stat, dyn = [], {"const": 0, "release": 0, "absent": 0, "dynamic": 0}, []
        for n in flags:
            a = syms.get(f"{us}_{n}")
            if a is None:
                if (pkg, n) in release:
                    vals.append((n, release[(pkg, n)]))
                    stat["release"] += 1
                else:
                    vals.append((n, 0))
                    stat["absent"] += 1
                continue
            v, seq = classify(a, ins, idx)
            if v == "dynamic":
                stat["dynamic"] += 1
                vals.append((n, release.get((pkg, n), 0)))
            else:
                stat["const"] += 1
                vals.append((n, v))
        open(os.path.join(outdir, us + ".h"), "w").write(header(pkg, vals))
        on = [n for n, v in vals if v]
        print(f"{pkg}: 플래그 {len(flags)} · 바이너리 상수 {stat['const']} · 릴리즈 값 {stat['release']} · 기본 false {stat['absent']} · 동적 {stat['dynamic']} · 켜짐 {len(on)} {on}")

