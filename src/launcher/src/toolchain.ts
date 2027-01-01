import { spawnSync } from 'node:child_process';
import { existsSync, globSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { read } from './common.ts';
import { pathKey, windows } from './host.ts';

export function toolchain(dist: string) {
  const settings: Record<string, string> = {};
  for (const line of read(join(dist, 'server/prevue-env')).split(/\r?\n/)) {
    const match = /^(PREVUE_[A-Z]+)="([^"]*)"$/.exec(line);
    if (!match) continue;
    const value = match[1] === 'PREVUE_CP' ? match[2].replaceAll(':', delimiter) : match[2];
    settings[match[1]] = value.replace(/\$(DIST|HOME)\b/g, (_, key) => key === 'DIST' ? dist : homedir());
  }
  return settings;
}

export function baked(settings: Record<string, string>) {
  return ['PREVUE_LAYOUTLIB', 'PREVUE_COMPILER', 'PREVUE_LIB'].every(key =>
    !!settings[key] && statSync(settings[key], { throwIfNoEntry: false })?.isDirectory());
}

function size(path: string) {
  if (!path || !existsSync(path)) return null;
  if (windows) {
    let bytes = 0;
    const dirs = [path];
    try {
      while (dirs.length) {
        const dir = dirs.pop()!;
        for (const item of readdirSync(dir, { withFileTypes: true })) {
          if (item.isDirectory()) dirs.push(join(dir, item.name));
          else if (item.isFile()) bytes += statSync(join(dir, item.name)).size;
        }
      }
    } catch { return null; }
    return Math.round(bytes / (1024 * 1024));
  }
  const result = spawnSync('du', ['-sk', path], { encoding: 'utf8' });
  const kb = parseInt(result.stdout, 10);
  return Number.isFinite(kb) ? Math.round(kb / 1024) : null;
}

function real(path: string) {
  try { return pathKey(realpathSync(path)); } catch { return pathKey(path); }
}

function glob(dir: string, pattern: string) {
  return globSync(pattern, { cwd: dir }).map(name => join(dir, name));
}

function installedLibs(home: string) {
  const installs = [process.env.CLAUDE_CONFIG_DIR || join(home, '.claude'), process.env.CODEX_HOME || join(home, '.codex')]
    .flatMap(dir => glob(dir, 'plugins/cache/*/prevue/*'));
  installs.push(...glob(home, '.gemini/config/plugins/*').filter(dir => existsSync(join(dir, 'bin/prevue'))));
  const libs = new Set<string>();
  for (const dir of installs) {
    if (existsSync(join(dir, '.orphaned_at'))) continue;
    for (const spot of ['server', 'daemon/daemon/build', 'plugin/build', 'build']) {
      const path = join(dir, spot, 'prevue-env');
      if (!existsSync(path)) continue;
      const lib = /^PREVUE_LIB="(.*)"\s*$/m.exec(read(path))?.[1];
      if (lib) libs.add(real(lib.replaceAll('$HOME', () => home)));
      break;
    }
  }
  return libs;
}

export function copies(root: string, own: string, installed: Set<string>, commands: string | null) {
  const current = own && real(own);
  return glob(root, 'lib-*').sort().filter(path =>
    /\/lib-[0-9a-f]+$/.test(pathKey(path)) && statSync(path, { throwIfNoEntry: false })?.isDirectory()).map(path => {
    const target = real(path);
    const usedBy: string[] = [];
    if (current === target) usedBy.push('this plugin');
    if (installed.has(target)) usedBy.push('installed plugin');
    if (commands?.includes(path + '/') || commands?.includes(target + '/')) usedBy.push('running server');
    return { path, mb: size(path), usedBy, deletable: commands !== null && !usedBy.length };
  });
}

export function paths(root: string, dist: string, projects: string) {
  const settings = toolchain(dist);
  const home = join(projects, '..');
  const lib = settings.PREVUE_LIB;
  const items = [
    ['plugin', root, 'The plugin itself. Installed fresh for each version — so only our own files live here'],
    ['layoutlib', settings.PREVUE_LAYOUTLIB, 'Shared toolchain. Independent of the plugin version'],
    ['compiler', settings.PREVUE_COMPILER, 'Shared toolchain. Independent of the plugin version'],
    ['lib', lib, "Third-party jars the server reads. The name is a hash of the dependency set, so they're downloaded again only when it changes"],
    ['projects', projects, 'Per-repository classpath dumps · overlays · PNGs'],
    ['aot', join(home, 'aot'), windows ? 'Ahead-of-time class caching is disabled on Windows' :
      'Ahead-of-time class cache that speeds up server start. One per JDK and Prevue build; set PREVUE_AOT=0 to turn it off'],
  ];
  const ps = windows ? null : spawnSync('ps', ['-A', '-ww', '-o', 'command='], {
    timeout: 10000, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  const commands = ps?.status === 0 ? ps.stdout : null;
  const toolchainRoot = join(home, 'toolchain');
  return {
    ok: true, paths: items.map(([what, path, note]) => ({ what, path: path || null, mb: size(path), note })),
    toolchainRoot, libCopies: copies(toolchainRoot, lib, installedLibs(homedir()), commands),
    libCopiesNote: commands === null ? "Couldn't list running processes, so no copy is marked deletable — report the restriction and stop" :
      'Each plugin update that changes dependencies leaves an older lib copy behind. Copies with deletable true are used by no installed plugin, this plugin or a running server, so they can be deleted',
    note: 'toolchainRoot, projects and aot can be deleted — setup downloads the toolchain again and doctor says what else to recreate',
  };
}
