import os, re, sys
src, outroot = sys.argv[1], sys.argv[2]
t = re.sub(r"/\*.*?\*/", "", open(src).read(), flags=re.S)
t = re.sub(r"//[^\n]*", "", t)
t = re.sub(r"@\w+(\([^)]*\))?", "", t)
pkg = re.search(r"package\s+([\w.]+);", t).group(1)
ns = pkg.replace(".", "::")
cxx = {"int": "int32_t", "long": "int64_t", "byte": "int8_t", "boolean": "bool", "float": "float", "double": "double"}


def body_of(text, start):
    i = text.index("{", start)
    depth, j = 0, i
    while True:
        depth += {"{": 1, "}": -1}.get(text[j], 0)
        if depth == 0:
            return text[i + 1:j], j
        j += 1


def val(v, back):
    v = re.sub(r"\b([A-Z]\w*)\.(\w+)", r"\1::\2", v.strip())
    return f"static_cast<{back}>({v})"


def emit_enum(name, body, back="int32_t"):
    items = []
    for x in body.split(","):
        x = x.strip()
        if not x:
            continue
        if "=" in x:
            k, v = x.split("=", 1)
            items.append(f"    {k.strip()} = {val(v, back)},")
        else:
            items.append(f"    {x},")
    return [f"enum class {name} : {back} {{"] + items + ["};"]


imports = [f"#include <{i.replace('.', '/')}.h>" for i in re.findall(r"import\s+([\w.]+);", t)]
out = ["#pragma once", f"// 생성: tools/headers/aidl_stub.py", "#include <cstdint>", "#include <string>"] + imports + [
       f"namespace {ns} {{"]
m = re.search(r"\b(enum|interface|parcelable)\s+(\w+)", t)
kind, name = m.group(1), m.group(2)
body, _ = body_of(t, m.end())
if kind == "enum":
    out += emit_enum(name, body)
else:
    out.append(f"class {name} {{\npublic:")
    for em in re.finditer(r"\benum\s+(\w+)", body):
        b, _ = body_of(body, em.end())
        out += ["    " + l for l in emit_enum(em.group(1), b)]
    for c in re.finditer(r"const\s+(\w+)\s+(\w+)\s*=\s*([^;]+);", body):
        typ, n, v = c.groups()
        if typ == "String":
            out.append(f"    static inline const std::string {n} = {v.strip()};")
        else:
            ct = cxx.get(typ, "int32_t")
            out.append(f"    static constexpr {ct} {n} = {val(v, ct)};")
    out.append("};")
out += ["}", ""]
dst = os.path.join(outroot, *pkg.split("."), name + ".h")
os.makedirs(os.path.dirname(dst), exist_ok=True)
open(dst, "w").write("\n".join(out))
print(dst)
