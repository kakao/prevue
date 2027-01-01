import { readdirSync, type Dirent } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { binary, read } from './common.ts';
import { gradleWrapper } from './host.ts';

function* kotlinFiles(root: string, folder = root): Generator<string> {
  if (folder !== root && binary(join(folder, gradleWrapper))) return;
  if (basename(dirname(folder)) === 'src' && /^(?:test(?:[A-Z].*)?|.*Tests?)$/.test(basename(folder))) return;
  let items: Dirent[];
  try { items = readdirSync(folder, { withFileTypes: true }); } catch { return; }
  items.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const item of items) {
    if (!item.isDirectory() && item.name.endsWith('.kt')) yield join(folder, item.name);
  }
  for (const item of items) {
    if (item.isDirectory() && item.name !== 'build' && item.name !== 'node_modules' && !item.name.startsWith('.')) {
      yield* kotlinFiles(root, join(folder, item.name));
    }
  }
}

type Mark = { name: string; used: string[] };
function marks(pattern: RegExp, text: string, name?: string): Mark[] {
  const bare = text.replace(/"(?:\\.|[^"\\\n])*"/g, '""');
  const result: Mark[] = [];
  for (const match of bare.matchAll(pattern)) {
    if (name !== undefined && match[1] !== name) continue;
    const previous = bare.slice(0, match.index).split(/\b(?:fun|class|object|interface|val|var)\b/).at(-1)!;
    const used = [...previous.matchAll(/@(?:\w+\.)*(\w+)/g)].map(annotation => annotation[1]);
    result.push({ name: match[1], used });
  }
  return result;
}

function facade(path: string, text: string) {
  const prefix = /^\s*package\s+([\p{L}\p{N}_.]+)/mu.exec(text)?.[1];
  const stem = basename(path, '.kt');
  const owner = /@file:JvmName\("([^"]+)"\)/.exec(text)?.[1] || stem[0].toUpperCase() + stem.slice(1) + 'Kt';
  return prefix ? prefix + '.' + owner : owner;
}

function within(owner: string, scope: string) {
  const pkg = owner.split('.').slice(0, -1).join('.');
  return !scope || pkg === scope || pkg.endsWith('.' + scope) || ('.' + owner).endsWith('.' + scope);
}

export function find(root: string, target: string) {
  const parts = target.split('.');
  const name = parts.pop()!;
  const scope = parts.join('.');
  const declared: Mark[] = [];
  const functions: { owner: string; path: string; used: string[] }[] = [];
  for (const path of kotlinFiles(root)) {
    const text = read(path);
    if (text.includes('annotation class')) declared.push(...marks(/\bannotation\s+class\s+(\w+)/g, text));
    if (!text.includes(name)) continue;
    const owner = facade(path, text);
    if (!within(owner, scope) || !(text.includes('Preview') || owner === scope)) continue;
    for (const { used } of marks(/\bfun\s+(?:<[^>]*>\s*)?(\w+)\s*\(/g, text, name)) functions.push({ owner, path, used });
  }
  const known = new Set<string>();
  const previews = (used: string[]) => used.some(mark => mark.includes('Preview') || known.has(mark));
  let before;
  do {
    before = known.size;
    for (const mark of declared) if (previews(mark.used)) known.add(mark.name);
  } while (known.size > before);
  const found: Record<string, string> = {};
  for (const { owner, path, used } of functions) {
    if (previews(used)) found[owner + '.' + name] ??= path;
  }
  return Object.hasOwn(found, target) ? { [target]: found[target] } : found;
}
