import { spawnSync } from 'node:child_process';
import { existsSync, linkSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { uptime } from 'node:os';
import { join } from 'node:path';
import { read } from './common.ts';
import { windows } from './host.ts';
import { processStart } from './windowsPermissions.ts';

export function bootTime() {
  if (windows) return undefined;
  if (process.platform === 'linux') {
    const boot = /^btime (\d+)/m.exec(read('/proc/stat'));
    if (boot) return Number(boot[1]);
  }
  try {
    const seconds = uptime();
    if (seconds > 0) return Date.now() / 1000 - seconds;
  } catch {}
  return undefined;
}

export function signal0(pid: number) {
  if (!Number.isInteger(pid) || pid <= 0 || pid > (windows ? 0xffffffff : 0x7fffffff)) return 'esrch';
  if (pid > 0x7fffffff) return 'eperm';
  try {
    process.kill(pid, 0);
    return 'ok';
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH' ? 'esrch' : 'eperm';
  }
}

export function commandOf(pid: number) {
  if (windows) return undefined;
  if (existsSync('/proc/self')) {
    try {
      return readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ');
    } catch {
      return undefined;
    }
  }
  const result = spawnSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { timeout: 5000, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() || undefined : undefined;
}

export function ours(command: string, port: number) {
  const words = command.split(/\s+/);
  return words.includes('prevue.server.MainKt') && words.some((word, i) =>
    word === '--port' && /^\d+$/.test(words[i + 1]) && Number(words[i + 1]) === port);
}

function beforeBoot(mtime: number, boot?: number) {
  return boot !== undefined && mtime < boot - 60;
}

export function identity(text: string) {
  const match = /^(\d{1,10})(?:\s+(\d{1,19}))?$/.exec(text.trim());
  if (!match || !Number(match[1]) || Number(match[1]) > 0xffffffff) return undefined;
  return { pid: Number(match[1]), started: match[2] ? Number(match[2]) : undefined };
}

export function runnerState(pid: number, started?: number) {
  if (signal0(pid) === 'esrch') return 'gone';
  if (!windows) return 'running';
  if (!Number.isSafeInteger(started)) return 'unknown';
  const observed = processStart(pid);
  if (observed === undefined) return 'unknown';
  return observed === started ? 'running' : 'gone';
}

export function state(text: string, port: number, mtime: number, boot?: number,
  kill: (pid: number) => string = signal0, command = commandOf) {
  const record = identity(text);
  if (!record || kill(record.pid) === 'esrch') return 'gone';
  const { pid, started } = record;
  if (windows && started !== undefined) {
    const observed = processStart(pid);
    if (observed !== undefined && observed !== started) return 'gone';
  }
  const cmd = command(pid);
  if (cmd !== undefined) return ours(cmd, port) ? 'server' : 'gone';
  if (kill(pid) === 'esrch') return 'gone';
  return beforeBoot(mtime, boot) ? 'stale' : 'unknown';
}

function sweep(path: string, boot?: number) {
  const aside = `${path}.${process.pid}.gone`;
  try {
    renameSync(path, aside);
    if (!beforeBoot(statSync(aside).mtimeMs / 1000, boot)) {
      try {
        linkSync(aside, path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
          if (!existsSync(path)) renameSync(aside, path);
          return;
        }
      }
    }
    unlinkSync(aside);
  } catch {}
}

export function portsOf(directory: string) {
  try {
    return readdirSync(directory).sort().flatMap(name => {
      const match = /^server-(\d+)\.pid$/.exec(name);
      return match && existsSync(join(directory, name)) ? [match[1]] : [];
    });
  } catch {
    return [];
  }
}

export function scan(directory: string, ports?: Set<string>, clean = false, boot = bootTime()) {
  const rows: [string, string][] = [];
  for (const port of portsOf(directory)) {
    if (ports && !ports.has(port)) continue;
    const path = join(directory, `server-${port}.pid`);
    try {
      const mtime = statSync(path).mtimeMs / 1000;
      const text = readFileSync(path, 'utf8');
      let status: string;
      try { status = state(text, Number(port), mtime, boot); } catch { status = 'unknown'; }
      if (status === 'server' || status === 'unknown') rows.push([port, status]);
      else if (clean && status === 'gone' && beforeBoot(mtime, boot)) sweep(path, boot);
    } catch {}
  }
  return rows;
}
