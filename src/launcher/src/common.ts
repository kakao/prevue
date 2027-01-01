import { createHash } from 'node:crypto';
import { accessSync, constants, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { gradleWrapper, pathKey, windows } from './host.ts';

export type Data = Record<string, any>;
export type Result = [Data | string, number];
export type Call = {
  cwd: string;
  lang: string;
  detail: boolean;
  mcp: boolean;
  by: string;
  portBase: number;
  preparation: string;
  background: string;
  jdk?: [string, string];
  signal?: AbortSignal;
};

const source = import.meta.filename.endsWith('.ts');
const tree = resolve(import.meta.dirname, source ? '../..' : '..');
export const CHECKOUT = source ? dirname(tree) : '';
export const LAUNCHER = join(tree, 'launcher');
export const ROOT = CHECKOUT ? join(CHECKOUT, 'plugin') : dirname(tree);
export const DIST = CHECKOUT ? join(CHECKOUT, 'build/plugin') : ROOT;
export const CONTRACT = join(tree, 'contract/commands.json');
export const HELP = join(tree, CHECKOUT ? 'mcp/help' : 'help');
export function executionHome() {
  return process.env.PREVUE_HOME || join(homedir(), '.prevue');
}
export const NO_FREE_SEAT = 'No free seat — all ten seats are held by other repositories. Ask the person to close unused preview servers.';
export const NETWORK_BLOCKED = 'The preview server is running but the MCP server cannot reach 127.0.0.1. Report the local network restriction and stop. Do not restart the preview server.';
export const NO_GRADLEW = 'gradlew not found — Prevue reads Gradle builds only (it runs Gradle once to read the classpath). If this is a Gradle repository, pass its root as project';

export class ResultError extends Error {
  response: Data;
  code: number;

  constructor(response: Data, code: number) {
    super(response.error);
    this.response = response;
    this.code = code;
  }
}

export function fail(message: string, code = 2, fields: Data = {}): never {
  throw new ResultError({ ok: false, error: message, ...fields }, code);
}

export function read(path: string): string {
  try { return readFileSync(path, 'utf8'); } catch { return ''; }
}

export function objectOf(text: string): Data {
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  return {};
}

export function binary(path: string): boolean {
  try { accessSync(path, constants.X_OK); return true; } catch { return false; }
}

export function workingDirectory() {
  const cwd = process.cwd();
  const logical = process.env.PWD;
  if (logical && isAbsolute(logical)) {
    try {
      const actual = statSync(cwd);
      const link = statSync(logical);
      if (actual.dev === link.dev && actual.ino === link.ino) return logical;
    } catch {}
  }
  return cwd;
}

export function absolute(path: string): string {
  const full = resolve(workingDirectory(), path);
  return statSync(dirname(full), { throwIfNoEntry: false })?.isDirectory() ? full : '';
}

export function repoRoot(path: string): string {
  let folder = absolute(path);
  while (folder) {
    if (binary(join(folder, gradleWrapper))) return folder;
    const parent = dirname(folder);
    if (parent === folder) break;
    folder = parent;
  }
  return '';
}

export function repoKey(path: string) {
  if (windows && path) return 'win-' + createHash('sha256').update(pathKey(path).replaceAll('/', '\\')).digest('hex');
  return path.replace(/^\//, '').replaceAll('/', '_');
}

export function viewerAt(port: string, lang = '') {
  return `http://127.0.0.1:${port}/` + (lang ? '?lang=' + lang : '');
}

export function say(name: string, slots: Data = {}) {
  let text = read(join(HELP, 'ask', name + '.txt')).trim() ||
    objectOf(read(join(DIST, 'viewer/strings/en.json')))[name] || name;
  for (const [key, value] of Object.entries(slots)) text = text.replaceAll('{' + key + '}', () => String(value));
  return String(text);
}

export function call(tool: string, args: Data = {}, choose?: string, options?: unknown): Data {
  const given = Object.fromEntries(Object.entries(args).filter(([, v]) => v && (!Array.isArray(v) || v.length)));
  if (tool === 'setup' || tool === 'warmup') given.background = true;
  const slot: Data = { tool, arguments: given };
  if (choose) Object.assign(slot, { choose, options: Array.isArray(options) ? options.filter(Boolean) : [] });
  return slot;
}

export function workerArgs(input: Data) {
  return [process.execPath, join(LAUNCHER, source ? 'src/worker.ts' : 'worker.js'), JSON.stringify(input)];
}

export function workerArgv(call: Call, command: string, given: Data, port = '', key = '') {
  const { signal, ...context } = call;
  return workerArgs({ command, arguments: given, port, key, call: context });
}
