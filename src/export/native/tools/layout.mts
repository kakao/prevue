import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { delimiter, isAbsolute, join, resolve, sep } from 'node:path';

export function workPath(path: string) {
  let parent = isAbsolute(path) ? sep : process.cwd();
  for (const part of path.split(sep)) {
    if (!part) continue;
    const next = join(parent, part);
    try {
      parent = realpathSync.native(next);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      parent = next;
    }
  }
  return parent;
}

export const NATIVE = resolve(import.meta.dirname, '..');
export const WORK = workPath(process.env.PREVUE_NATIVE_WORK || join(NATIVE, '.work'));
export const AOSP = join(WORK, 'aosp');
export const OVERLAY = join(WORK, 'overlay');
export const OUT = join(WORK, 'out');
export const LIB = join(OUT, 'lib');
export const BRIDGE = join(OUT, 'bridge');
export const TOOLCHAIN = join(WORK, 'emscripten');
export const EMSCRIPTEN = join(TOOLCHAIN, 'emscripten');
export const EM_CONFIG = join(WORK, 'emscripten.config');
export const NODE = join(WORK, 'node');
export const LAYOUTLIB_JAR = join(WORK, 'layoutlib.jar');

export function read(file: string) {
  return readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
}

export function sources() {
  return read(join(NATIVE, 'sources.tsv')).trimEnd().split('\n').map(row => {
    const [path, repository, commit, sparse = ''] = row.split('\t');
    return { path, repository, commit, sparse: sparse.split(/\s+/).filter(Boolean) };
  });
}

export function sha256(input: string | Buffer) {
  return createHash('sha256').update(input).digest('hex');
}

export function environment() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(EM_|EMCC_|EMMAKEN_)/.test(key)));
  return { ...env, EM_CONFIG, PATH: join(NODE, 'bin') + delimiter + process.env.PATH };
}

export function run(command: string, args: string[], cwd?: string, env = process.env) {
  execFileSync(command, args, { cwd, env, stdio: 'inherit' });
}

export function output(command: string, args: string[]) {
  return execFileSync(command, args, { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
}
