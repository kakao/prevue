import re, sys
src, out = sys.argv[1], sys.argv[2]
t = open(src).read()
module = re.search(r'module:\s*"([^"]+)"', t).group(1)
ty = {"Boolean": "bool", "Integer": "std::int32_t", "Long": "std::int64_t", "Double": "double", "String": "std::string",
      "UInt": "std::uint32_t", "ULong": "std::uint64_t"}
lines = ["#pragma once", "// 생성: tools/headers/sysprop_stub.py", "#include <cstdint>", "#include <optional>", "#include <string>",
         f"namespace {module.replace('.', '::')} {{"]
for blk in re.findall(r"prop\s*\{(.*?)\}", t, re.S):
    name = re.search(r'api_name:\s*"([^"]+)"', blk).group(1)
    typ = re.search(r"type:\s*(\w+)", blk).group(1)
    cxx = ty.get(typ, "std::string")
    if typ.endswith("List"):
        cxx = "std::vector<std::optional<std::string>>"
    lines.append(f"inline std::optional<{cxx}> {name}() {{ return std::nullopt; }}")
lines += ["}", ""]
open(out, "w").write("\n".join(lines))
