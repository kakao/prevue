import { createHash } from 'node:crypto';
import { existsSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import * as auth from './auth.ts';
import { absolute, call, type Data, objectOf, read, repoKey, repoRoot } from './common.ts';
import { pathKey, windows } from './host.ts';
import { locateModule } from './project.ts';
import { commandOf, ours, portsOf, scan, signal0 } from './records.ts';

function projectOf(value: unknown) {
  return typeof value === 'string' ? /\/\.prevue\/projects\/([^/]+)\//.exec(pathKey(value))?.[1] ?? '' : '';
}

export function keyOfStatus(raw: string) {
  return projectOf(objectOf(raw).overlay);
}

export function keyOf(paths: string[]) {
  for (const path of paths) {
    if (!existsSync(path)) continue;
    const dump = projectOf(path);
    if (dump) return dump;
    const root = repoRoot(path);
    if (root) return repoKey(root);
  }
  return '';
}

export function targetOf(paths: string[]): [string, string] {
  for (const path of paths) {
    if (!statSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    if (pathKey(path).endsWith('.json') && projectOf(path)) {
      const data = objectOf(read(path));
      if (Object.keys(data).length) return [data.project ?? '', data.variant ?? ''];
      continue;
    }
    const root = repoRoot(path);
    if (root) {
      const [module, error] = locateModule(root, absolute(path));
      if (!error) return [module, ''];
    }
  }
  return ['', ''];
}

export function startPaths(args: Data): string[] {
  return [args.classpath, args.resourcesFrom, args.show].filter(Boolean);
}

export function serverStatus(raw: string): [string, string[], string] {
  const status = objectOf(raw);
  const module = status.module || '';
  const modules = Array.isArray(status.modules) && status.modules.length ? status.modules : module ? [module] : [];
  return [module, modules, status.variant || ''];
}

export function restartStale(raw: string, file = '') {
  const stale = objectOf(raw).stale;
  if (!stale || typeof stale !== 'object') return [];
  const reasons = ['resources', 'build-files'].filter(key => Object.hasOwn(stale, key));
  const remedy = stale.compile?.remedyCall;
  const target = remedy?.arguments?.file;
  if (file && typeof target === 'string' && pathKey(target) === pathKey(file) &&
      isDeepStrictEqual(remedy, call('doctor', { file: target }))) reasons.push('compile');
  return reasons;
}

export function hosts(raw: string, module: string, variant = '') {
  const [, modules, serverVariant] = serverStatus(raw);
  return modules.includes(module) && (!variant || !serverVariant || variant === serverVariant);
}

function real(path: string) {
  try { return pathKey(realpathSync(path)); } catch { return pathKey(resolve(path)); }
}

function releaseOf(root: string) {
  const path = real(root);
  const cache = /\/plugins\/cache\/prevue\/prevue\/([^/]+)$/.exec(path);
  if (cache) return cache[1];
  if (!/\/\.gemini\/config\/plugins\/[^/]+$/.test(path)) return '';
  const version = objectOf(read(join(path, 'installed_version.json'))).version;
  return typeof version === 'string' ? version : '';
}

export function sameInstallation(root: string, other: string) {
  if (real(root) === real(other)) return true;
  const release = releaseOf(root);
  return !!release && releaseOf(other) === release;
}

function splitRow(line: string): [string, string] {
  const separator = line.indexOf('\t');
  return separator < 0 ? [line, ''] : [line.slice(0, separator), line.slice(separator + 1)];
}

export function own(lines: string[], root: string, anyVersion = false) {
  const mine = real(root);
  const version = anyVersion ? '' : read(join(root, 'VERSION')).trim();
  return lines.filter(line => {
    const other = objectOf(splitRow(line)[1]);
    if (typeof other.root !== 'string' || !other.root) return false;
    if (real(other.root) === mine) return !version || version === other.version;
    return sameInstallation(root, other.root);
  });
}

export function seat(lines: string[], module: string, variant = '', recent = '') {
  const candidates = lines.flatMap(line => {
    const [port, raw] = splitRow(line);
    return port && (!module || hosts(raw, module, variant)) ? [port] : [];
  });
  return candidates.includes(recent) ? recent : candidates[0] || '';
}

type Previous = { port: string; key: string; root: string };

export class Seats {
  root: string;
  directory: string;
  portBase: number;
  private readonly signal?: AbortSignal;

  constructor(root: string, home: string, portBase: number, signal?: AbortSignal) {
    this.signal = signal;
    this.root = root;
    this.directory = join(home, 'servers');
    this.portBase = portBase;
  }

  request(port: string, path: string, timeout: number, body?: string, fail = false, session?: string) {
    return auth.request(this.directory, port, path, timeout, body, fail, undefined, this.signal, session);
  }

  async checkedRequest(port: string, path: string, timeout: number, body?: string, fail = false) {
    const response = await this.request(port, path, timeout, body, fail);
    if (response[1] === '401') throw new auth.AuthenticationFailed();
    return response;
  }

  ports() {
    return portsOf(this.directory);
  }

  async status(port: string, timeout = 2, selected = false) {
    const [raw, , rc] = selected ? await this.checkedRequest(port, '/status', timeout, undefined, true)
      : await this.request(port, '/status', timeout, undefined, true);
    return rc ? '' : raw.replaceAll('\n', '');
  }

  async repoServers(key: string, timeout = 2, anyVersion = false) {
    return own(await this.anyRepoServers(key, timeout), this.root, anyVersion);
  }

  async anyRepoServers(key: string, timeout = 2) {
    return (await this.probe(key, timeout))[0];
  }

  async probe(key: string, timeout: number): Promise<[string[], string[]]> {
    const rows: string[] = [];
    const rejected: string[] = [];
    for (const port of this.ports()) {
      const [raw, status, rc] = await this.request(port, '/status', timeout, undefined, true);
      if (status === '401') rejected.push(port);
      else if (!rc && raw && keyOfStatus(raw) === key) rows.push(port + '\t' + raw.replaceAll('\n', ''));
    }
    return [rows, rejected];
  }

  async live() {
    const rows: [string, string, string][] = [];
    for (const port of this.ports()) {
      const raw = await this.status(port);
      const key = keyOfStatus(raw);
      if (key) rows.push([port, key, objectOf(raw).repo || key]);
    }
    return rows;
  }

  alive(ports?: Set<string>, clean = false) {
    return scan(this.directory, ports, clean);
  }

  async unreachable(ports?: Set<string>) {
    const previous = new Set(this.unauthenticated().map(item => item.port));
    const unreachable: string[] = [];
    for (const [port] of this.alive(ports)) {
      if (await this.status(port)) continue;
      if (previous.has(port) && (await this.request(port, '/status', 2))[1] === '401') continue;
      unreachable.push(port);
    }
    return unreachable;
  }

  unauthenticated() {
    const found: Previous[] = [];
    if (windows) return found;
    for (const [port, state] of this.alive()) {
      if (state !== 'server' || auth.claimed(this.directory, port)) continue;
      const pid = read(join(this.directory, `server-${port}.pid`)).trim();
      const command = /^\d+$/.test(pid) && commandOf(Number(pid));
      if (!command || signal0(Number(pid)) !== 'ok' || !ours(command, Number(port))) continue;
      const key = / --classpath .*?\/\.prevue\/projects\/([^/]+)\//.exec(command)?.[1];
      const root = / --root (.+?)(?= --[a-z]|\s*$)/.exec(command)?.[1];
      if (key && root) found.push({ port, key, root });
    }
    return found;
  }

  private target(port: string) {
    const folder = auth.selected(this.directory, port);
    if (folder) {
      try {
        const owner = JSON.parse(read(join(folder, 'target')));
        if (Array.isArray(owner) && owner.length === 4 && typeof owner[0] === 'string') return owner;
      } catch {}
    }
  }

  activeDumps(port: string, key: string): string[] {
    const owner = this.target(port);
    if (!owner || owner[3] !== key || !sameInstallation(this.root, owner[0])) return [];
    return owner.slice(1, 3).filter(path => typeof path === 'string' && path);
  }

  refused(port: string, key: string, recent: string) {
    if (this.unauthenticated().some(item => item.port === port)) return false;
    const owner = this.target(port);
    if (owner) return owner[3] === key && sameInstallation(this.root, owner[0]);
    return port === recent && this.alive(new Set([port])).length > 0;
  }

  async choose(key: string, module = '', variant = '') {
    const recent = read(join(this.directory, 'recent-' + key)).replace(/\n+$/, '');
    let rejected: string[] = [];
    for (const timeout of [2, 10]) {
      const [rows, refused] = await this.probe(key, timeout);
      rejected = refused;
      const chosen = seat(own(rows, this.root), module, variant, recent);
      if (!module && rejected.includes(recent) && this.refused(recent, key, recent)) throw new auth.AuthenticationFailed();
      if (chosen) return chosen;
      if (!this.alive().length) break;
    }
    if (rejected.some(port => this.refused(port, key, recent))) throw new auth.AuthenticationFailed();
    const start = createHash('sha256').update(key).digest().readUInt32BE();
    for (let offset = 0; offset < 10; offset++) {
      const port = String(this.portBase + (start + offset) % 100);
      if ((await this.request(port, '/status', 2, undefined, true))[2] === 7) return port;
    }
    return '';
  }

  markRecent(key: string, port: string) {
    if (!key) return;
    try { writeFileSync(join(this.directory, 'recent-' + key), port); } catch {}
  }
}
