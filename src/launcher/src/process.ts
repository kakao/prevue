import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync,
  utimesSync, writeFileSync,
} from 'node:fs';
import { basename, delimiter, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fail, read } from './common.ts';
import { windows } from './host.ts';
import { version } from './java.ts';
import { startJob, stopJob } from './windowsProcess.ts';

export function spawnOwned(argv: string[], mode: 'ipc' | 'capture' | 'stdout'): ChildProcess {
  if (windows) return startJob(argv, mode);
  return spawn(argv[0], argv.slice(1), {
    detached: true,
    stdio: mode === 'stdout' ? ['ignore', 'pipe', 'inherit'] : ['ignore', 'ignore', mode === 'capture' ? 'pipe' : 'inherit', 'ipc'],
  });
}

export async function terminateOwned(child: ChildProcess, grace: number) {
  if (windows) return stopJob(child);
  if (child.pid) await terminateGroup(child.pid, grace);
}

export function waitOwned(child: ChildProcess, signal: AbortSignal, grace: number): Promise<number | null> {
  let stopping: Promise<void> | undefined;
  return new Promise<number | null>((resolve, reject) => {
    const stop = () => {
      stopping = terminateOwned(child, grace);
      stopping.catch(reject);
    };
    child.once('error', reject);
    child.once('close', code => {
      signal.removeEventListener('abort', stop);
      if (stopping) stopping.then(() => resolve(code), reject);
      else resolve(code);
    });
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
}

export async function terminateGroup(pid: number, grace: number) {
  if (windows) throw new Error('Windows cancellation requires an owned worker');
  const deadline = performance.now() + grace;
  try {
    process.kill(-pid, 'SIGTERM');
    while (performance.now() < deadline) {
      await delay(50);
      process.kill(-pid, 0);
    }
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

function mtime(path: string) {
  return (statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0) / 1000;
}

function touch(path: string) {
  const now = new Date();
  utimesSync(path, now, now);
}

function checksum(input: Buffer) {
  if (windows) return createHash('sha256').update(input).digest('hex').slice(0, 16);
  return execFileSync('cksum', { input, encoding: 'utf8' }).split(/\s+/)[0];
}

export function archiveLog(log: string) {
  if (!statSync(log, { throwIfNoEntry: false })?.size) return;
  const time = new Date(mtime(log) * 1000);
  const pair = (n: number) => String(n).padStart(2, '0');
  const stamp = time.getFullYear() + pair(time.getMonth() + 1) + pair(time.getDate()) + '-' +
    pair(time.getHours()) + pair(time.getMinutes()) + pair(time.getSeconds());
  const prefix = log.slice(0, -3);
  const target = prefix + stamp + '.log';
  try { renameSync(log, existsSync(target) ? prefix + stamp + '-' + process.pid + '.log' : target); }
  catch { return; }
  const archives = readdirSync(dirname(log)).map(name => join(dirname(log), name))
    .filter(path => path !== log && path.startsWith(prefix) && path.endsWith('.log'));
  for (const path of archives.sort((a, b) => mtime(b) - mtime(a)).slice(3)) rmSync(path, { force: true });
}

type Cache = { flags: string[]; cache?: string; lock?: string };

export function cacheArgs(java: string, args: string[], directory: string): Cache {
  if (windows || process.env.PREVUE_AOT === '0' || (version(java) ?? 0) < 25) return { flags: [] };
  try { mkdirSync(directory, { recursive: true }); } catch { return { flags: [] }; }
  const release = execFileSync('cksum', { input: readFileSync(join(java, 'release')) });
  const key = checksum(Buffer.concat([Buffer.from([java, ...args, ''].join('\n')), release]));
  const cache = join(directory, key + '.aot');
  const output = cache + '.tmp';
  const lock = join(directory, key + '.training');
  const now = Date.now() / 1000;
  if (existsSync(lock)) {
    const pid = read(join(lock, 'pid')).trim();
    if (/^\d+$/.test(pid)) {
      const command = spawnSync('ps', ['-p', pid, '-o', 'command='], { encoding: 'utf8' });
      if (!command.error && !command.stdout.includes('-XX:AOTCacheOutput=' + output)) {
        const started = Number(read(join(lock, 'started')).trim());
        if (statSync(output, { throwIfNoEntry: false })?.size && mtime(output) - started >= 30) {
          try { renameSync(output, cache); } catch {}
        }
        rmSync(lock, { recursive: true, force: true });
        for (const path of [output, output + '.config']) rmSync(path, { force: true });
      }
    } else if (!pid && now - mtime(lock) > 60) rmSync(lock, { recursive: true, force: true });
  }
  for (const name of readdirSync(directory)) {
    if (name.startsWith(key + '.') || !/\.(?:aot(?:\.tmp(?:\.config)?)?|training)$/.test(name)) continue;
    const path = join(directory, name);
    if (now - mtime(path) >= 172800) rmSync(path, { recursive: true, force: true });
  }
  const flags = ['-XX:+UnlockDiagnosticVMOptions', '-XX:-AOTRecordTraining', '-XX:-AOTClassLinking'];
  if (statSync(cache, { throwIfNoEntry: false })?.size) {
    touch(cache);
    return { flags: [...flags, '-XX:AOTCache=' + cache], cache };
  }
  try { mkdirSync(lock); } catch { return { flags: [] }; }
  writeFileSync(join(lock, 'started'), Math.floor(now) + '\n');
  return { flags: [...flags, '-XX:AOTCacheOutput=' + output], lock };
}

export function sweepJars(directory: string) {
  const names = readdirSync(directory);
  const used = new Set(names.filter(name => /^server-.*\.jarkey$/.test(name)).map(name => read(join(directory, name)).trim()));
  for (const name of names) {
    if (!/^jars-(?:\d+|[0-9a-f]{16})$/.test(name) || used.has(name.slice(5))) continue;
    const path = join(directory, name);
    if (Date.now() / 1000 - mtime(path) > 660) rmSync(path, { recursive: true, force: true });
  }
}

export function copyJars(directory: string, port: string, settings: Record<string, string>) {
  const { PREVUE_CP: cp, PREVUE_BRIDGE: bridge } = settings;
  const jar = cp.split(delimiter, 1)[0];
  const sums = windows ? Buffer.from(checksum(readFileSync(jar)) + checksum(readFileSync(bridge))) :
    spawnSync('cksum', [jar, bridge]).stdout;
  const stamps = Buffer.from(`${Math.floor(mtime(jar))}\n${Math.floor(mtime(bridge))}\n`);
  const key = checksum(Buffer.concat([sums, stamps]));
  writeFileSync(join(directory, `server-${port}.jarkey`), key + '\n');
  const jars = join(directory, 'jars-' + key);
  if (existsSync(jars)) touch(jars);
  sweepJars(directory);
  if (!existsSync(jars)) {
    const scratch = mkdtempSync(join(directory, '.jars-' + key + '.'));
    try {
      for (const item of [jar, bridge]) {
        const to = join(scratch, basename(item));
        copyFileSync(item, to);
        const { atime, mtime } = statSync(item);
        utimesSync(to, atime, mtime);
      }
      renameSync(scratch, jars);
    } catch {
      if (!existsSync(jars)) fail(`Couldn't copy ${jar} and ${bridge} to ${jars} for the server to run from`, 1);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  return [join(jars, basename(jar)) + cp.slice(jar.length), join(jars, basename(bridge))];
}
