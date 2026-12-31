import { globSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse, strings } from '../bp.mts';
import { read } from '../layout.mts';

function load(root: string) {
  const configs = new Map<string, { inherits: string[]; sets: string[] }>();
  for (const file of globSync('**/*.textproto', { cwd: root })) {
    const text = read(join(root, file));
    const name = text.replace(/^\s*\/\/.*$/gm, '').match(/^\s*name:\s*"([^"]+)"/)?.[1];
    if (!name || (!text.includes('inherits:') && !text.includes('aconfig_value_sets:'))) continue;
    if (dirname(file) === 'release_configs' || !configs.has(name)) {
      configs.set(name, {
        inherits: Array.from(text.matchAll(/inherits:\s*"([^"]+)"/g), m => m[1]),
        sets: Array.from(text.matchAll(/aconfig_value_sets:\s*"([^"]+)"/g), m => m[1]),
      });
    }
  }
  const sets = new Map<string, string[]>();
  const values = new Map<string, string>();
  for (const file of globSync('**/Android.bp', { cwd: root })) {
    const path = join(root, file);
    const dir = dirname(path);
    let modules;
    try {
      modules = parse(read(path));
    } catch (error) {
      if (error instanceof SyntaxError) continue;
      throw error;
    }
    for (const { type, props } of modules) {
      if (typeof props.name !== 'string') continue;
      if (type === 'aconfig_value_set') {
        const paths = strings(props.srcs).flatMap(pattern => globSync(pattern, { cwd: dir }).map(f => dirname(join(dir, f))));
        sets.set(props.name, [...strings(props.values), ...paths]);
      } else if (type === 'aconfig_values') values.set(props.name, dir);
    }
  }
  return { configs, sets, values };
}

export function releaseFlags(root: string, release: string) {
  const { configs, sets, values } = load(resolve(root));
  const seen = new Set<string>();
  const flags = new Map<string, boolean>();
  function collect(name: string) {
    const config = configs.get(name);
    if (!config || seen.has(name)) return;
    seen.add(name);
    for (const parent of config.inherits) collect(parent);
    for (const set of config.sets) {
      for (const value of sets.get(set) ?? []) {
        const dir = values.get(value) ?? value;
        if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
        for (const path of globSync('*.textproto', { cwd: dir })) {
          for (const [, block] of read(join(dir, path)).matchAll(/flag_value\s*\{(.*?)\}/gs)) {
            const pkg = block.match(/package:\s*"?([\w.]+)/)?.[1];
            const flag = block.match(/name:\s*"?([\w.]+)/)?.[1];
            if (pkg && flag) flags.set(`${pkg}.${flag}`, /state:\s*"?ENABLED\b/.test(block));
          }
        }
      }
    }
  }
  collect(release);
  return flags;
}
