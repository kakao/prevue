import { spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  closeSync, constants as files, ftruncateSync, linkSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { objectOf, workerArgs, type Data } from './common.ts';
import { selectHost, service, windows } from './host.ts';
import { spawnOwned, terminateOwned } from './posixProcess.ts';
import { commandOf, runnerState } from './records.ts';
import { processStart } from './windowsPermissions.ts';
import { startJob, stopJob } from './windowsProcess.ts';

export function info(record: string) {
  try {
    return objectOf(readFileSync(record, 'utf8'));
  } catch {
    return null;
  }
}

export function drop(record: string) {
  try {
    unlinkSync(record);
  } catch {}
}

export function current(record: string) {
  const data = info(record);
  if (!data) return null;
  if (Number.isInteger(data.pid) && data.pid > 0) {
    if (runnerState(data.pid, data.processStarted) !== 'gone') return data;
  } else {
    const modified = statSync(record, { throwIfNoEntry: false })?.mtimeMs;
    if (modified === undefined) return null;
    if (Date.now() - modified < 10_000) return data;
  }
  const latest = info(record);
  if (latest?.pid === data.pid && latest?.processStarted === data.processStarted) drop(record);
  return null;
}

type Preparation = { command: string; log: string; root: string; file: string; home: string };

export function startWorker(record: string, runs: string, argv: string[], task: Preparation) {
  mkdirSync(dirname(record), { recursive: true });
  const path = windows ? `${record}.${randomUUID()}` : record;
  let fd: number | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (current(record)) return null;
    try {
      fd = openSync(path, 'wx', 0o644);
      break;
    } catch (error) {
      if (windows || (error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  if (fd === undefined) return null;
  let out: number | undefined;
  let runner: ChildProcess | undefined;
  let published = false;
  try {
    const { command, log } = task;
    out = openSync(log, windows ? files.O_CREAT | files.O_WRONLY : 'w');
    const [node, ...args] = workerArgs({ command: 'background', record, log, runs, task: command, argv });
    runner = service(node, args, { stdio: [windows ? 'pipe' : 'ignore', out, out] });
    runner.on('error', () => {});
    runner.stdin?.on('error', () => {});
    const pid = runner.pid;
    if (!pid) throw new Error('Failed to spawn worker');
    runner.unref();
    const processStarted = windows ? processStart(pid) : undefined;
    if (windows && !processStarted) throw new Error("Couldn't identify the background preparation process");
    const data = { ...task, started: Date.now() / 1000, pid, processStarted, mode: 'background' };
    writeFileSync(fd, JSON.stringify(data));
    if (windows) {
      try {
        linkSync(path, record);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        runner.stdin!.end();
        return null;
      }
      published = true;
      ftruncateSync(out, 0);
      runner.stdin!.end('1');
    }
    return data;
  } catch (error) {
    if (windows) {
      runner?.stdin?.end();
      if (published && info(record)?.pid === runner?.pid) drop(record);
    } else {
      if (runner?.pid) signalGroup(runner.pid, 'SIGTERM');
      drop(record);
    }
    throw error;
  } finally {
    closeSync(fd);
    if (windows) drop(path);
    if (out !== undefined) closeSync(out);
  }
}

type StopResult = 'stopped' | 'unconfirmed';

type BackgroundProcess = {
  awaitPublication?(record: string): Promise<string | undefined>;
  startChild(argv: string[]): ChildProcess;
  stopChild(child: ChildProcess): Promise<void>;
  groupActive?(child: ChildProcess): boolean;
  requestStop(record: string, data: Data, deadline: number): Promise<StopResult>;
};

function stopMarker(record: string, pid: number, started: number) {
  return `${record}.${pid}.${started}.stop`;
}

function signalGroup(pid: number, signal: NodeJS.Signals) {
  if (!Number.isSafeInteger(pid) || pid <= 1 || pid > 0x7fffffff) return false;
  try {
    return process.kill(-pid, signal);
  } catch {
    return false;
  }
}

async function waitForExit(pid: number, deadline: number, started?: number) {
  while (runnerState(pid, started) !== 'gone') {
    const remaining = deadline - performance.now();
    if (remaining <= 0) return false;
    await delay(Math.min(200, remaining));
  }
  return true;
}

function ownsGroup(record: string, pid: number) {
  const data = info(record);
  if (!data || data.pid !== pid) return false;
  const command = commandOf(pid)?.trim();
  if (command === undefined) return false;
  const input = /\/worker\.(?:ts|js) (\{.*\})$/.exec(command);
  if (input) {
    const request = objectOf(input[1]);
    return request.command === 'background' && request.record === record;
  }
  return command.includes('/prevue_background.py run ' + record + ' ' + data.log + ' ');
}

export const backgroundProcess = selectHost<BackgroundProcess>({
  windows: {
    async awaitPublication(record) {
      const { value } = await process.stdin[Symbol.asyncIterator]().next();
      process.stdin.destroy();
      if (value?.toString() !== '1') return undefined;
      const data = info(record);
      return data && data.pid === process.pid && Number.isSafeInteger(data.processStarted)
        ? stopMarker(record, process.pid, data.processStarted) : undefined;
    },
    startChild: argv => startJob(argv, 'stdout'),
    stopChild: async child => stopJob(child),
    async requestStop(record, { pid, processStarted: started }, deadline) {
      if (!Number.isSafeInteger(pid) || pid <= 1 || runnerState(pid, started) !== 'running') return 'unconfirmed';
      const marker = stopMarker(record, pid, started);
      try {
        writeFileSync(marker, '', { flag: 'a' });
      } catch {
        return 'unconfirmed';
      }
      if (!await waitForExit(pid, deadline, started)) return 'unconfirmed';
      drop(marker);
      return 'stopped';
    },
  },
  posix: {
    startChild: argv => spawnOwned(argv, 'stdout'),
    stopChild: child => terminateOwned(child, 5000),
    groupActive({ pid }) {
      if (!pid) return false;
      try {
        process.kill(-pid, 0);
      } catch (error) {
        return (error as NodeJS.ErrnoException).code !== 'ESRCH';
      }
      const ps = spawnSync('ps', ['-A', '-o', 'pgid=,stat='], { encoding: 'utf8', timeout: 1000 });
      return ps.status !== 0 || ps.stdout.split('\n').some(line => {
        const [group, state] = line.trim().split(/\s+/);
        return Number(group) === pid && !state.startsWith('Z');
      });
    },
    async requestStop(record, { pid, mode }, deadline) {
      if (!Number.isInteger(pid) || pid <= 1 || !ownsGroup(record, pid) || !signalGroup(pid, 'SIGTERM')) return 'unconfirmed';
      const separateGroup = mode === 'background';
      if (!await waitForExit(pid, separateGroup ? deadline : deadline - 1000)) {
        if (separateGroup || !ownsGroup(record, pid) || !signalGroup(pid, 'SIGKILL') || !await waitForExit(pid, deadline)) return 'unconfirmed';
      }
      if (info(record)?.pid === pid) drop(record);
      return 'stopped';
    },
  },
});
