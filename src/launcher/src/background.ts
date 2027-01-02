import { spawn } from 'node:child_process';
import {
  appendFileSync, closeSync, mkdirSync, openSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { constants } from 'node:os';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { objectOf, read, workerArgs, type Data, type Result } from './common.ts';
import { commandOf, signal0 } from './records.ts';
import { dumpWhy } from './project.ts';

const kept = ['error', 'ask', 'options', 'choose', 'need', 'missing', 'nextCall'];

function fields(data: Data, names: string[]) {
  return Object.fromEntries(names.filter(key => Object.hasOwn(data, key)).map(key => [key, data[key]]));
}

function info(record: string) {
  try {
    return objectOf(readFileSync(record, 'utf8'));
  } catch {
    return null;
  }
}

function drop(record: string) {
  try {
    unlinkSync(record);
  } catch {}
}

function current(record: string) {
  const data = info(record);
  if (!data) return null;
  if (Number.isInteger(data.pid) && data.pid > 0) {
    if (signal0(data.pid) !== 'esrch') return data;
  } else {
    const modified = statSync(record, { throwIfNoEntry: false })?.mtimeMs;
    if (modified === undefined) return null;
    if (Date.now() - modified < 10_000) return data;
  }
  if (info(record)?.pid === data.pid) drop(record);
  return null;
}

function body({ command, started, log }: Data) {
  const elapsedSeconds = started ? Math.max(0, Math.floor(Date.now() / 1000 - started)) : 0;
  return { command: command ?? null, elapsedSeconds, log: log ?? null };
}

export function showCall(file: string, name = '', project = '') {
  if (name) return { tool: 'show', arguments: { target: name, project } };
  return file ? { tool: 'show', arguments: { target: file } } : undefined;
}

function answer(outcome: 'Started' | 'Preparing', data: Data, following?: Data): Result {
  const ok = outcome === 'Started';
  const result: Data = { ok, outcome, preparing: [body(data)] };
  if (!ok) result.error = (data.command || 'preparation') + ' is already running in the background — wait for it with show, or stop it with stop';
  if (following) result.nextCall = following;
  return [result, ok ? 0 : 1];
}

export function refuse(record: string, following?: Data) {
  const active = current(record);
  return active ? answer('Preparing', active, following) : null;
}

export async function foreground(record: string, command: string, file: string, run: () => Promise<Result>): Promise<Result> {
  mkdirSync(dirname(record), { recursive: true });
  const data = { command, started: Date.now() / 1000, pid: process.pid, file };
  try {
    writeFileSync(record, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    return answer('Preparing', info(record) ?? { command });
  }
  try {
    return await run();
  } finally {
    if (info(record)?.pid === process.pid) drop(record);
  }
}

export function start(
  record: string, log: string, runs: string, command: string, root: string, file: string,
  argv: string[], home: string, following?: Data,
): Result {
  mkdirSync(dirname(record), { recursive: true });
  let fd: number | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    const busy = refuse(record, following);
    if (busy) return busy;
    try {
      fd = openSync(record, 'wx', 0o644);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  if (fd === undefined) return answer('Preparing', info(record) ?? { command }, following);
  let out: number | undefined;
  let pid: number | undefined;
  try {
    out = openSync(log, 'w');
    const [node, ...args] = workerArgs({ command: 'background', record, log, runs, task: command, argv });
    const runner = spawn(node, args, { detached: true, stdio: ['ignore', out, out] });
    runner.on('error', () => {});
    pid = runner.pid;
    if (!pid) throw new Error('Failed to spawn worker');
    runner.unref();
    const data = { command, started: Date.now() / 1000, pid, log, root, file, home };
    writeFileSync(fd, JSON.stringify(data));
    return answer('Started', data, following);
  } catch (error) {
    if (pid) signalGroup(pid, 'SIGTERM');
    drop(record);
    return [{ ok: false, error: "Couldn't start " + command + ' in the background: ' + String(error) }, 1];
  } finally {
    closeSync(fd);
    if (out !== undefined) closeSync(out);
  }
}

export function lastJson(text: string): Data | null {
  for (const line of text.trim().split('\n').reverse()) {
    try {
      const value = JSON.parse(line);
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch {}
  }
  return null;
}

function signalGroup(pid: number, signal: NodeJS.Signals) {
  if (!Number.isSafeInteger(pid) || pid <= 1 || pid > 0x7fffffff) return;
  try {
    process.kill(-pid, signal);
  } catch {}
}

function localTime(started: number) {
  const offset = new Date(started).getTimezoneOffset() * 60_000;
  return new Date(started - offset).toISOString().slice(0, 19);
}

export async function run(record: string, log: string, runs: string, command: string, argv: string[]) {
  let reason: 'Stopped' | 'TimedOut' | undefined;
  const stopped = () => { reason ??= 'Stopped'; };
  process.on('SIGINT', stopped);
  process.on('SIGTERM', stopped);
  const started = Date.now();
  const limit = Number(process.env.PREVUE_BACKGROUND_LIMIT || 1800);
  const cap = Number.isFinite(limit) ? limit : 1800;
  const timeout = setInterval(() => {
    if (!reason && Date.now() - started > cap * 1000) {
      reason = 'TimedOut';
      signalGroup(process.pid, 'SIGTERM');
    }
  }, 200);
  let output = '';
  let code = 1;
  try {
    const child = spawn(argv[0], argv.slice(1), { stdio: ['ignore', 'pipe', 'inherit'] });
    child.stdout.setEncoding('utf8').on('data', part => { output += part; });
    code = await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', () => {
        clearInterval(timeout);
        setTimeout(() => child.stdout.destroy(), 5000).unref();
      });
      child.once('close', (code, signal) => resolve(code ?? (signal ? -constants.signals[signal] : 1)));
    });
  } catch (error) {
    output += String(error) + '\n';
  } finally {
    clearInterval(timeout);
    process.off('SIGINT', stopped);
    process.off('SIGTERM', stopped);
  }
  process.stdout.write(output);
  const result = lastJson(output) ?? {};
  const outcome = reason || result.outcome || (code === 0 ? 'Done' : 'Failed');
  const data = info(record);
  const line: Data = {
    at: localTime(started), background: true, command, outcome, ok: outcome === 'Done',
    exitCode: code, ms: Date.now() - started, log,
  };
  if (data?.file) line.file = data.file;
  if (outcome !== 'Done') line.result = fields(result, kept);
  else if (result.nextCall?.tool === 'start') line.start = result.nextCall.arguments || {};
  try {
    mkdirSync(dirname(runs), { recursive: true });
    appendFileSync(runs, JSON.stringify(line) + '\n');
  } catch {}
  if (info(record)?.pid === process.pid) drop(record);
  return 0;
}

function lastLine(runs: string, file: string) {
  const last = objectOf(read(runs).trim().split('\n').at(-1) ?? '');
  return last.background && (!Object.hasOwn(last, 'file') || last.file === file) ? last : null;
}

export function lastRun(runs: string, file = '') {
  const line = lastLine(runs, file);
  if (!line || line.outcome === 'Done') return null;
  return { ...fields(line, ['command', 'outcome', 'at', 'log']), ...fields(line.result ?? {}, kept) };
}

export function handoff(runs: string, file: string): Data | null {
  const line = lastLine(runs, file);
  const args = line?.start;
  if (!file || line?.file !== file || line.outcome !== 'Done' || !args?.classpath) return null;
  try {
    if (Date.now() - statSync(runs).mtimeMs > 600_000 || dumpWhy(args.classpath)) return null;
    if (args.resourcesFrom && dumpWhy(args.resourcesFrom)) return null;
  } catch {
    return null;
  }
  return args.resourcesFrom ? { classpath: args.classpath, resourcesFrom: args.resourcesFrom } : { classpath: args.classpath };
}

export function preparing(records: string[]) {
  return records.flatMap(path => {
    const data = path && current(path);
    return data ? [body(data)] : [];
  });
}

function real(path: string) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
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

export async function stop(records: string[], root = '', home = '', shared = '') {
  const stopped: Data[] = [];
  let pending: { record: string; pid: number }[] = [];
  for (const record of records) {
    const data = current(record);
    if (!data || (root && data.root !== root) || (home && real(data.home || shared) !== real(home))) continue;
    const { command, pid, file } = data;
    if (Number.isInteger(pid) && pid > 1) {
      if (!ownsGroup(record, pid)) continue;
      signalGroup(pid, 'SIGTERM');
      pending.push({ record, pid });
    }
    stopped.push(file ? { command, file } : { command });
  }
  const deadline = performance.now() + 10_000;
  while (pending.length && performance.now() < deadline) {
    pending = pending.filter(({ pid, record }) => signal0(pid) !== 'esrch' && info(record)?.pid === pid);
    if (pending.length) await delay(200);
  }
  for (const { record, pid } of pending) {
    if (!ownsGroup(record, pid)) continue;
    signalGroup(pid, 'SIGKILL');
    drop(record);
  }
  return stopped;
}

export async function wait(seconds: number, records: string[], signal?: AbortSignal) {
  const deadline = performance.now() + seconds * 1000;
  while (preparing(records).length) {
    if (performance.now() >= deadline) return 1;
    await delay(500, undefined, { signal });
  }
  return 0;
}
