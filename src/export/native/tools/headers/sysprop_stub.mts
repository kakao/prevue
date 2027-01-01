const types: Record<string, string> = {
  Boolean: 'bool', Integer: 'std::int32_t', Long: 'std::int64_t', Double: 'double',
  String: 'std::string', UInt: 'std::uint32_t', ULong: 'std::uint64_t',
};

export function sysprop(text: string) {
  const module = text.match(/module:\s*"([^"]+)"/)![1];
  const lines = [
    '#pragma once', '// 생성: tools/headers/sysprop_stub.mts', '#include <cstdint>', '#include <optional>', '#include <string>',
    `namespace ${module.replaceAll('.', '::')} {`,
  ];
  for (const [, block] of text.matchAll(/prop\s*\{(.*?)\}/gs)) {
    const name = block.match(/api_name:\s*"([^"]+)"/)![1];
    const type = block.match(/type:\s*(\w+)/)![1];
    const cxx = type.endsWith('List') ? 'std::vector<std::optional<std::string>>' : types[type] ?? 'std::string';
    lines.push(`inline std::optional<${cxx}> ${name}() { return std::nullopt; }`);
  }
  return [...lines, '}', ''].join('\n');
}
