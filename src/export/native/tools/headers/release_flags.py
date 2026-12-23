import glob
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import bp


def load(root):
    configs = {}
    for p in glob.glob(os.path.join(root, "**", "*.textproto"), recursive=True):
        t = open(p, errors="ignore").read()
        m = re.match(r'\s*name:\s*"([^"]+)"', re.sub(r"(?m)^\s*//.*$", "", t))
        top = os.path.dirname(p) == os.path.join(root, "release_configs")
        if m and ("inherits:" in t or "aconfig_value_sets:" in t) and (top or m.group(1) not in configs):
            configs[m.group(1)] = {
                "inherits": re.findall(r'inherits:\s*"([^"]+)"', t),
                "sets": re.findall(r'aconfig_value_sets:\s*"([^"]+)"', t),
            }
    sets, values = {}, {}
    for p in glob.glob(os.path.join(root, "**", "Android.bp"), recursive=True):
        try:
            mods = bp.parse(open(p, errors="ignore").read())
        except SyntaxError:
            continue
        for typ, props in mods:
            if typ == "aconfig_value_set":
                dirs = [values_dir for values_dir in props.get("values") or []]
                for g in props.get("srcs") or []:
                    dirs += [os.path.dirname(x) for x in glob.glob(os.path.join(os.path.dirname(p), g))]
                sets[props["name"]] = dirs
            elif typ == "aconfig_values":
                values[props["name"]] = os.path.dirname(p)
    return configs, sets, values


def flag_values(d):
    out = {}
    for p in glob.glob(os.path.join(d, "*.textproto")):
        for blk in re.findall(r"flag_value\s*\{(.*?)\}", open(p).read(), re.S):
            g = lambda k: (re.search(k + r':\s*"?([A-Za-z0-9_.]+)"?', blk) or [None, None])[1]
            out[(g("package"), g("name"))] = (g("state"), g("permission"))
    return out


def resolve(name, configs, sets, values, seen=None):
    seen = seen or set()
    if name in seen or name not in configs:
        return {}
    seen.add(name)
    out = {}
    for inh in configs[name]["inherits"]:
        out.update(resolve(inh, configs, sets, values, seen))
    for s in configs[name]["sets"]:
        for v in sets.get(s, []):
            d = values.get(v, v)
            if os.path.isdir(d):
                out.update(flag_values(d))
    return out


if __name__ == "__main__":
    root, rel = sys.argv[1], sys.argv[2]
    pkgs = set(sys.argv[3:])
    c, s, v = load(root)
    for (pkg, n), (st, perm) in sorted(resolve(rel, c, s, v).items()):
        if not pkgs or pkg in pkgs:
            print(f"{pkg}\t{n}\t{st}\t{perm}")
