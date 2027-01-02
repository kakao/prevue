import { once } from 'node:events';
import { appendFileSync, existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { constants } from 'node:os';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { backgroundProcess, current, drop, info, startWorker } from './backgroundProcess.ts';
import { objectOf, read, type Data, type Result } from './common.ts';
import { pathKey } from './host.ts';
import { dumpWhy } from './project.ts';

const kept = ['error', 'ask', 'options', 'choose', 'need', 'missing', 'nextCall'];

function fields(data: Data, names: string[]) {
  return Object.fromEntries(names.filter(key => Object.hasOwn(data, key)).map(key => [key, data[key]]));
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
  if (!ok) result.error = data.mode === 'foreground'
    ? `${data.command} is already running in the foreground — wait for it to finish`
    : (data.command || 'preparation') + ' is already running in the background — wait for it with show, or stop it with stop';
  if (following) result.nextCall = following;
  return [result, ok ? 0 : 1];
}

export function refuse(record: string, following?: Data) {
  const active = current(record);
  return active ? answer('Preparing', active, following) : null;
}

export async function foreground(record: string, command: string, file: string, run: () => Promise<Result>): Promise<Result> {
  mkdirSync(dirname(record), { recursive: true });
  const data = { command, started: Date.now() / 1000, pid: process.pid, file, mode: 'foreground' };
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
  try {
    const data = startWorker(record, runs, argv, { command, log, root, file, home });
    return data ? answer('Started', data, following) : answer('Preparing', info(record) ?? { command }, following);
  } catch (error) {
    return [{ ok: false, error: "Couldn't start " + command + ' in the background: ' + String(error) }, 1];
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

function localTime(started: number) {
  const offset = new Date(started).getTimezoneOffset() * 60_000;
  return new Date(started - offset).toISOString().slice(0, 19);
}

export async function run(record: string, log: string, runs: string, command: string, argv: string[]) {
  let reason: 'Stopped' | 'TimedOut' | undefined;
  let marker: string | undefined;
  if (backgroundProcess.awaitPublication) {
    marker = await backgroundProcess.awaitPublication(record);
    if (!marker) return 1;
  }
  let requested = false;
  function stopped() {
    reason ??= 'Stopped';
    requested = true;
  }
  process.on('SIGINT', stopped);
  process.on('SIGTERM', stopped);
  const started = Date.now();
  const limit = Number(process.env.PREVUE_BACKGROUND_LIMIT || 1800);
  const cap = Number.isFinite(limit) ? limit : 1800;
  let timeoutReported = false;
  let stopError: string | undefined;
  let output = '';
  let code = 1;
  async function work() {
    const child = backgroundProcess.startChild(argv);
    child.stdout!.setEncoding('utf8').on('data', part => { output += part; });
    let stopping: Promise<void> | undefined;
    let reportAt = Infinity;
    function terminate() {
      requested = false;
      if (stopping) return;
      stopping = backgroundProcess.stopChild(child).catch(error => {
        stopping = undefined;
        process.stderr.write(String(error) + '\n');
        if (reason === 'TimedOut') stopError = String(error);
        else reason = undefined;
      });
    }
    const timeout = setInterval(() => {
      if (marker && existsSync(marker)) {
        drop(marker);
        stopped();
      }
      if (reason !== 'TimedOut' && Date.now() - started >= cap * 1000) {
        reason = 'TimedOut';
        reportAt = performance.now() + 5000;
        requested = true;
      }
      if (requested) terminate();
      if (!timeoutReported && performance.now() >= reportAt) {
        stopError ??= 'Preparation did not exit after the timeout';
        report();
        timeoutReported = true;
      }
    }, 200);
    child.once('exit', () => {
      setTimeout(() => child.stdout!.destroy(), 5000).unref();
    });
    try {
      const [exit, signal] = await once(child, 'close');
      await stopping;
      while (backgroundProcess.groupActive?.(child)) await delay(200);
      code = exit ?? (signal ? -constants.signals[signal as NodeJS.Signals] : 1);
    } finally {
      clearInterval(timeout);
    }
  }
  try {
    if (marker && existsSync(marker)) reason = 'Stopped';
    else await work();
  } catch (error) {
    output += String(error) + '\n';
  } finally {
    process.off('SIGINT', stopped);
    process.off('SIGTERM', stopped);
  }
  process.stdout.write(output);
  if (!timeoutReported) report();
  if (marker) drop(marker);
  if (info(record)?.pid === process.pid) drop(record);
  return timeoutReported ? 1 : 0;

  function report() {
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
    if (stopError) line.result.error = stopError;
    try {
      mkdirSync(dirname(runs), { recursive: true });
      appendFileSync(runs, JSON.stringify(line) + '\n');
    } catch {}
  }
}

function lastLine(runs: string, file: string) {
  const last = objectOf(read(runs).trim().split('\n').at(-1) ?? '');
  if (!last.background) return null;
  if (!Object.hasOwn(last, 'file')) return last;
  return typeof last.file === 'string' && pathKey(last.file) === pathKey(file) ? last : null;
}

export function lastRun(runs: string, file = '') {
  const line = lastLine(runs, file);
  if (!line || line.outcome === 'Done') return null;
  return { ...fields(line, ['command', 'outcome', 'at', 'log']), ...fields(line.result ?? {}, kept) };
}

export function handoff(runs: string, file: string): Data | null {
  const line = lastLine(runs, file);
  const args = line?.start;
  if (!file || !line?.file || line.outcome !== 'Done' || !args?.classpath) return null;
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

export async function stop(records: string[], root = '', home = '', shared = '', unconfirmed: Data[] = []) {
  const stopped: Data[] = [];
  const requests = [];
  const deadline = performance.now() + 10_000;
  for (const record of records) {
    const data = current(record);
    if (!data || data.mode === 'foreground' || (root && pathKey(data.root || '') !== pathKey(root)) ||
      (home && pathKey(real(data.home || shared)) !== pathKey(real(home)))) continue;
    const { command, file } = data;
    const item = file ? { command, file } : { command };
    requests.push({ item, result: backgroundProcess.requestStop(record, data, deadline) });
  }
  for (const { item, result } of requests) {
    if (await result === 'stopped') stopped.push(item);
    else unconfirmed.push(item);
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
