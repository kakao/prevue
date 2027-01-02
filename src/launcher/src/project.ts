import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { call, type Data, objectOf, read, repoKey, say } from './common.ts';
import { pathKey } from './host.ts';
import { rootBuildFiles } from './java.ts';

const variantDirs = ['compile_symbol_list', 'javac', 'runtime_library_classes_jar', 'runtime_library_classes_dir',
  'compile_library_classes_jar', 'built_in_kotlinc', 'packaged_res', 'merged_res', 'classes'];

export function files(directory: string): string[] {
  try { return readdirSync(directory).sort(); } catch { return []; }
}

const layouts = new Map<string, { time: number; dirs: Record<string, string> }>();

function moduleLayout(repo: string): Record<string, string> {
  const folder = join(homedir(), '.prevue/projects', repoKey(repo));
  const paths = files(folder).filter(name => name.endsWith('.json')).map(name => join(folder, name)).reverse();
  const newest = paths.map(path => ({ path, time: statSync(path, { throwIfNoEntry: false })?.mtimeMs || 0 }))
    .sort((left, right) => right.time - left.time);
  for (const { path, time } of newest) {
    const cached = layouts.get(path);
    let dirs = cached?.dirs;
    if (!dirs || cached?.time !== time) {
      dirs = objectOf(read(path)).moduleDirs || {};
      if (layouts.size >= 128) layouts.clear();
      if (dirs) layouts.set(path, { time, dirs });
    }
    if (dirs && Object.keys(dirs).length) return dirs;
  }
  return {};
}

function modulePath(module: string) {
  return module.replace(/^:+/, '').replaceAll(':', '/');
}

export function moduleDir(repo: string, module: string, layout = moduleLayout(repo)) {
  return layout[module] || join(repo, modulePath(module));
}

export function settingsModules(repo: string, layout = moduleLayout(repo)) {
  const modules = Object.keys(layout).filter(name => name !== ':');
  if (modules.length) return modules;
  const settings = ['settings.gradle.kts', 'settings.gradle'].map(name => join(repo, name)).find(existsSync);
  if (!settings) return [];
  const text = read(settings).replace(/\/\*.*?\*\//gs, '').replace(/\/\/[^\n]*/g, '');
  const names = new Set<string>();
  for (const include of text.matchAll(/\binclude\b\s*(?:\(([^)]*)\)|((?:[^\n]*,[ \t]*\n)*[^\n]*))/g)) {
    for (const [, name] of (include[1] ?? include[2]).matchAll(/["']([A-Za-z0-9_.:-]+)["']/g)) {
      names.add(name.startsWith(':') ? name : ':' + name);
    }
  }
  return [...names];
}

type ModuleLocation = [module: string, problem: null] | [module: '', problem: Data & { ok: false; error: string }];

export function locateModule(repo: string, file: string, forWarmup = false): ModuleLocation {
  const layout = Object.entries(moduleLayout(repo)).filter(([module]) => module !== ':');
  const modules = new Map(layout.map(([module, path]) => [pathKey(path), module]));
  const root = pathKey(repo);
  let folder = resolve(file || repo);
  if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) folder = dirname(folder);
  while (folder !== dirname(folder)) {
    const key = pathKey(folder);
    if (key === root) break;
    const module = modules.get(key);
    if (module) return [module, null];
    if (['build.gradle.kts', 'build.gradle'].some(name => statSync(join(folder, name), { throwIfNoEntry: false })?.isFile())) {
      return [':' + relative(repo, folder).replaceAll(sep, ':'), null];
    }
    folder = dirname(folder);
  }
  const choices = settingsModules(repo);
  if (forWarmup) return ['', {
    ok: false, need: 'choose', choose: ['module'],
    error: "can't decide the module — give a file path or the module argument", modules: choices,
    nextCall: call('warmup', { file, project: repo }, 'module', choices),
    ...(choices.length ? { ask: say('choose-module'), options: choices } : {}),
  }];
  return ['', { ok: false, error: 'no build.gradle above this file — give the module as module', file, modules: choices }];
}

export function variantsObserved(repo: string, module: string, layout?: Record<string, string>) {
  const folder = join(moduleDir(repo, module, layout), 'build/intermediates');
  return [...new Set(variantDirs.flatMap(name => files(join(folder, name))).filter(name => !name.startsWith('.')))].sort();
}

function firstApk(dir: string, recurse = true): string {
  for (const name of files(dir)) {
    const path = join(dir, name);
    if (/\.(ap_|apk)$/.test(name)) return path;
    if (recurse && statSync(path, { throwIfNoEntry: false })?.isDirectory()) {
      const hit = firstApk(path, false);
      if (hit) return hit;
    }
  }
  return '';
}

type Resource = { module: string; variant: string; path: string };
export function resourceApks(repo: string, layout = moduleLayout(repo)) {
  const rows: Resource[] = [];
  for (const module of settingsModules(repo, layout)) {
    const modulePath = moduleDir(repo, module, layout);
    for (const name of ['linked_resources_binary_format', 'processed_res']) {
      const dir = join(modulePath, 'build/intermediates', name);
      for (const variant of files(dir)) {
        const path = firstApk(join(dir, variant));
        if (path) rows.push({ module, variant, path });
      }
    }
  }
  return rows;
}

function capitalize(name: string) {
  return name.slice(0, 1).toUpperCase() + name.slice(1);
}

function debugs(names: string[]) {
  const key = (name: string) => name === 'debug' ? '' :
    name.replace(/Debug$/, '').split(/(?=[A-Z])/).join('\0').toLowerCase();
  return [...new Set(names.filter(name => name === 'androidMain' ||
    (/^(debug|.*Debug)$/.test(name) && !/UnitTest|AndroidTest/.test(name))))]
    .sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
}

export function pick(names: string[], hint?: { flavors?: string[]; buildType?: string }): [string, string] {
  const variants = debugs(names);
  const flavors = hint?.flavors?.map((name, index) => index ? capitalize(name) : name).join('') || '';
  const type = hint?.buildType || '';
  const wanted = flavors ? flavors + capitalize(type) : type;
  if (variants.includes(wanted)) return [wanted, 'isDefault'];
  return variants.length ? [variants[0], 'rule'] : ['', ''];
}

export function pickFresh(folder: string, names: string[]) {
  let variant = '', time = -Infinity;
  for (const name of debugs(names)) {
    for (const suffix of ['Kotlin', 'KotlinAndroid', '']) {
      const path = join(folder, 'build/kotlin', 'compile' + capitalize(name) + suffix, 'cacheable/last-build.bin');
      const stamp = statSync(path, { throwIfNoEntry: false })?.mtimeMs;
      if (stamp !== undefined && stamp > time) {
        time = stamp;
        variant = name;
      }
    }
  }
  return { variant, time };
}

export function resourceVariant(repo: string, module: string, want: string, layout?: Record<string, string>) {
  const names = variantsObserved(repo, module, layout);
  if (!want || names.includes(want)) return want;
  return pickFresh(moduleDir(repo, module, layout), names).variant || pick(names)[0] || want;
}

export function moduleDump(folder: string, module: string, variant: string) {
  return join(folder, modulePath(module).replaceAll('/', '_') + '-' + variant + '.json');
}

export function dumpPath(projects: string, repo: string, module: string, variant: string) {
  return moduleDump(join(projects, repoKey(repo)), module, variant);
}

function buildFiles(repo: string, data: Data) {
  const module = data.project || '';
  const mod = modulePath(module) ? relative(repo, moduleDir(repo, module, data.moduleDirs)).replaceAll(sep, '/') : '';
  const included = (data.includedBuildFiles || []).map((path: string) => relative(data.repoRoot || repo, path).replaceAll(sep, '/'));
  return [...(mod ? [mod + '/build.gradle.kts', mod + '/build.gradle'] : []), ...rootBuildFiles, ...included];
}

function digest(path: string) {
  try { return createHash('sha1').update(readFileSync(path)).digest('hex'); } catch { return null; }
}

export function stampBuildFiles(dump: string, repo: string, since = Infinity) {
  const data = JSON.parse(readFileSync(dump, 'utf8'));
  data.repo = repo;
  data.buildFiles = Object.fromEntries(buildFiles(repo, data).map(name => {
    const path = join(repo, name);
    const stat = statSync(path, { throwIfNoEntry: false });
    return [name, stat?.isFile() && stat.mtimeMs > since ? 'changed-during-warmup' : digest(path)];
  }));
  const temporary = dump + '.' + process.pid + '.tmp';
  writeFileSync(temporary, JSON.stringify(data));
  renameSync(temporary, dump);
}

function changedFiles(path: string, data: Data) {
  const module = data.project || '';
  if (data.buildFiles && data.repo) {
    return buildFiles(data.repo, data).filter(name => digest(join(data.repo, name)) !== (data.buildFiles[name] ?? null));
  }
  const mark = '/' + pathKey(modulePath(module)) + '/build/';
  const output: string | undefined = data.projectClassPath?.find((entry: string) => pathKey(entry).includes(mark));
  if (!output) return [];
  const normalized = pathKey(output);
  const repo = normalized.slice(0, normalized.indexOf(mark));
  const time = statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  return buildFiles(repo, data).filter(name => {
    const file = statSync(join(repo, name), { throwIfNoEntry: false });
    return file?.isFile() && file.mtimeMs > time;
  });
}

function moduleOutputs(data: Data, module: string): string[] {
  const at = data.moduleDirs?.[module];
  const marker = (at ? pathKey(at) : '/' + pathKey(modulePath(module))) + '/build/';
  return (data.projectClassPath || []).filter((entry: string) => at ? pathKey(entry).startsWith(marker) : pathKey(entry).includes(marker));
}

export function jarProblem(data: Data) {
  const entries = new Set([data.classPath, data.compileClassPath, ...Object.values(data.moduleCompileClassPaths ?? {})].flat());
  for (const path of entries) {
    if (typeof path === 'string' && path.endsWith('.jar') && !statSync(path, { throwIfNoEntry: false })?.isFile()) {
      return 'missing JAR: ' + path;
    }
  }
  return '';
}

export const dumpSchema = 4;

export function outputsChanged(dump: Data): boolean {
  const records: Record<string, Data> = dump.sourceFingerprints ?? {};
  return Object.values(records).some(({ marker, stamp }) =>
    !marker || statSync(marker, { throwIfNoEntry: false, bigint: true })?.mtimeNs.toString() !== stamp);
}

export function dumpWhy(path: string) {
  if (!path || !existsSync(path)) return 'missing';
  let data: Data;
  try { data = JSON.parse(read(path)); } catch { return 'unreadable'; }
  if (data?.schema !== dumpSchema) return 'taken with an old schema — take it again';
  const own = moduleOutputs(data, data.project || '');
  const outputs = own.length ? own : data.projectClassPath || [];
  if (outputs.length && !outputs.some(existsSync)) return 'the outputs it points to are gone — if you cleaned, run setup again';
  const problem = jarProblem(data);
  if (problem) return problem;
  if (!data.includedBuildFiles && Object.keys(data.kmpSourceRoots ?? {}).some(key => !data.moduleDirs?.[key])) {
    return 'missing included build file fingerprints — take it again';
  }
  if (data.includedBuildFiles?.length && (!data.buildFiles || !data.repo)) return 'missing build file fingerprints — take it again';
  if (outputsChanged(data)) return 'Kotlin outputs changed after warmup — take the dump again';
  const changed = changedFiles(path, data);
  return changed.length ? 'build files changed after the dump (' + changed.join(', ') + ') — take it again' : '';
}

export function dumpHosts(path: string, repo: string, module: string) {
  const dir = moduleDir(repo, module);
  if (!existsSync(dir)) return false;
  const logical = pathKey(dir) + '/build/';
  const actual = pathKey(realpathSync(dir)) + '/build/';
  return Boolean(objectOf(read(path)).classPath?.some((entry: string) => {
    const key = pathKey(entry);
    return (key.startsWith(logical) || key.startsWith(actual)) && existsSync(entry);
  }));
}

const providers = 'resources-from.json';

export function remember(folder: string, module: string, provider: string) {
  const path = join(folder, providers);
  const choices = objectOf(read(path));
  choices[module] = provider;
  mkdirSync(folder, { recursive: true });
  writeFileSync(path, JSON.stringify(choices, null, 1));
}

export function pickProvider(rows: Resource[], module: string, folder: string): [string, string, string[]] {
  const names = [...new Set(rows.map(row => row.module))].sort();
  if (names.length === 1) return [names[0], 'only', names];
  const holds = new Map<string, boolean>();
  for (const name of files(folder)) {
    if (!name.endsWith('.json') || name === providers) continue;
    const data = objectOf(read(join(folder, name)));
    if (data.project) holds.set(data.project, holds.get(data.project) || moduleOutputs(data, module).length > 0);
  }
  const matching = names.filter(name => holds.get(name) !== false);
  const left = matching.length ? matching : names;
  if (left.length === 1) return [left[0], 'contains', left];
  const remembered = objectOf(read(join(folder, providers)))[module];
  return left.includes(remembered) ? [remembered, 'remembered', left] : ['', '', left];
}
