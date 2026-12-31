const types: Record<string, string> = {
  int: 'int32_t', long: 'int64_t', byte: 'int8_t', boolean: 'bool', float: 'float', double: 'double',
};

function body(text: string, start: number) {
  const open = text.indexOf('{', start);
  let depth = 1;
  for (let i = open + 1; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  throw new Error('Missing closing brace in AIDL');
}

function cast(value: string, type: string) {
  return `static_cast<${type}>(${value.trim().replace(/\b([A-Z]\w*)\.(\w+)/g, '$1::$2')})`;
}

function enumeration(name: string, text: string) {
  const items = text.split(',').map(item => item.trim()).filter(Boolean).map(item => {
    const index = item.indexOf('=');
    if (index < 0) return `    ${item},`;
    return `    ${item.slice(0, index).trim()} = ${cast(item.slice(index + 1), 'int32_t')},`;
  });
  return [`enum class ${name} : int32_t {`, ...items, '};'];
}

export function aidl(source: string) {
  const text = source.replace(/\/\*.*?\*\//gs, '').replace(/\/\/[^\n]*/g, '').replace(/@\w+(\([^)]*\))?/g, '');
  const pkg = text.match(/package\s+([\w.]+);/)![1];
  const imports = Array.from(text.matchAll(/import\s+([\w.]+);/g), m => `#include <${m[1].replaceAll('.', '/')}.h>`);
  const lines = [
    '#pragma once', '// 생성: tools/headers/aidl_stub.mts', '#include <cstdint>', '#include <string>', ...imports,
    `namespace ${pkg.replaceAll('.', '::')} {`,
  ];
  const match = /\b(enum|interface|parcelable)\s+(\w+)/.exec(text)!;
  const [, kind, name] = match;
  const declarations = body(text, match.index + match[0].length);
  if (kind === 'enum') lines.push(...enumeration(name, declarations));
  else {
    lines.push(`class ${name} {\npublic:`);
    for (const item of declarations.matchAll(/\benum\s+(\w+)/g)) {
      const nested = body(declarations, item.index + item[0].length);
      lines.push(...enumeration(item[1], nested).map(line => '    ' + line));
    }
    for (const [, type, field, value] of declarations.matchAll(/const\s+(\w+)\s+(\w+)\s*=\s*([^;]+);/g)) {
      const cxx = types[type] ?? 'int32_t';
      lines.push(type === 'String' ? `    static inline const std::string ${field} = ${value.trim()};`
        : `    static constexpr ${cxx} ${field} = ${cast(value, cxx)};`);
    }
    lines.push('};');
  }
  return [...lines, '}', ''].join('\n');
}
