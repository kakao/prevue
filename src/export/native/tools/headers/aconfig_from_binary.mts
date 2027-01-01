import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { output, read } from '../layout.mts';

export function symbolValues(listing: string, constants: Map<number, boolean>) {
  const result = new Map<string, boolean>();
  for (const line of listing.split('\n')) {
    const match = line.match(/^([\da-f]+)\s+[tT]\s+_*(\S+)$/i);
    if (!match) continue;
    const value = constants.get(parseInt(match[1], 16));
    if (value === undefined) result.delete(match[2]);
    else result.set(match[2], value);
  }
  return result;
}

export async function constants(library: string) {
  const tool = spawn('otool', ['-arch', 'arm64', '-tvV', library], { stdio: ['ignore', 'pipe', 'inherit'] });
  const done = new Promise<void>((accept, reject) => {
    tool.once('error', reject);
    tool.once('close', code => code === 0 ? accept() : reject(new Error(`otool exited ${code}`)));
  });
  const values = new Map<number, boolean>();
  let previous: [number, boolean] | undefined;
  const lines = createInterface({ input: tool.stdout });
  async function scan() {
    for await (const line of lines) {
      const m = line.match(/^([0-9a-f]{8,16})\s+(.*)$/);
      if (!m) continue;
      const instruction = m[2].trim();
      if (previous && instruction === 'ret') values.set(...previous);
      const move = instruction.match(/^mov\s+w0,\s+#0x([01])$/);
      previous = move ? [parseInt(m[1], 16), move[1] === '1'] : undefined;
    }
  }
  await Promise.all([scan(), done]);
  return symbolValues(output('nm', [library]), values);
}

export function aconfig(pkg: string, files: string[], binary: Map<string, boolean>, release: Map<string, boolean>) {
  const flags = new Set<string>();
  for (const file of files) {
    const text = read(file);
    if (text.match(/^package:\s*"([^"]+)"/m)?.[1] !== pkg) throw new Error(`Expected ${pkg} in ${file}`);
    for (const [, block] of text.matchAll(/flag\s*\{(.*?)\n\}/gs)) {
      const name = block.match(/name:\s*"([^"]+)"/)?.[1];
      if (!name) throw new Error(`Missing flag name in ${file}`);
      flags.add(name);
    }
  }
  const prefix = pkg.replaceAll('.', '_');
  const upper = prefix.toUpperCase();
  const values = [...flags].sort().map(name => ({
    name, value: binary.get(prefix + '_' + name) ?? release.get(pkg + '.' + name) ?? false,
  }));
  return [
    '#pragma once', '// 생성: tools/headers/aconfig_from_binary.mts', '#include <stdbool.h>',
    `#define ${upper}(FLAG) ${upper}_##FLAG`,
    ...values.map(({ name, value }) => `#define ${upper}_${name.toUpperCase()} ${Number(value)}`),
    '#ifdef __cplusplus', `namespace ${pkg.replaceAll('.', '::')} {`,
    ...values.map(({ name, value }) => `constexpr inline bool ${name}() { return ${value}; }`),
    '}', 'extern "C" {', '#endif',
    ...values.map(({ name, value }) => `static inline bool ${prefix}_${name}(void) { return ${Number(value)}; }`),
    '#ifdef __cplusplus', '}', '#endif', '',
  ].join('\n');
}
