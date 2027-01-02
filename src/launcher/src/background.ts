import { appendFileSync, existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { constants } from 'node:os';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { backgroundProcess, current, drop, info, startWorker } from './backgroundProcess.ts';
import { objectOf, read, type Data, type Result } from './common.ts';
import { pathKey } from './host.ts';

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
  const stopped = () => { reason ??= 'Stopped'; };
  process.on('SIGINT', stopped);
  process.on('SIGTERM', stopped);
  const started = Date.now();
  const limit = Number(process.env.PREVUE_BACKGROUND_LIMIT || 1800);
  const cap = Number.isFinite(limit) ? limit : 1800;
  let timeout: NodeJS.Timeout | undefined;
  let forced = false;
  let stopError: string | undefined;
  let output = '';
  let code = 1;
  async function work() {
    const child = backgroundProcess.startChild(argv);
    child.stdout!.setEncoding('utf8').on('data', part => { output += part; });
    code = await new Promise<number>((resolve, reject) => {
      let sent = false;
      let forceAt = Infinity;
      timeout = setInterval(() => {
        if (marker && existsSync(marker)) {
          drop(marker);
          stopped();
          sent = false;
        }
        if (reason !== 'TimedOut' && Date.now() - started >= cap * 1000) {
          reason = 'TimedOut';
          sent = false;
          forceAt = performance.now() + 5000;
        }
        if (performance.now() >= forceAt) {
          forced = true;
          stopError ??= 'Preparation did not exit after the timeout';
          child.stdout!.destroy();
          child.unref();
          resolve(1);
          return;
        }
        if (!reason || sent) return;
        sent = true;
        try {
          backgroundProcess.stopChild(child, reason);
        } catch (error) {
          process.stderr.write(String(error) + '\n');
          if (reason === 'Stopped') {
            reason = undefined;
            sent = false;
          } else {
            stopError = String(error);
          }
        }
      }, 200);
      child.once('error', reject);
      child.once('exit', () => {
        clearInterval(timeout);
        setTimeout(() => child.stdout!.destroy(), 5000).unref();
      });
      child.once('close', (code, signal) => resolve(code ?? (signal ? -constants.signals[signal] : 1)));
    });
  }
  try {
    if (marker && existsSync(marker)) stopped();
    else await work();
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
  if (stopError) line.result.error = stopError;
  try {
    mkdirSync(dirname(runs), { recursive: true });
    appendFileSync(runs, JSON.stringify(line) + '\n');
  } catch {}
  if (marker) drop(marker);
  if (info(record)?.pid === process.pid) drop(record);
  if (forced) backgroundProcess.forceTimeout?.();
  return forced ? 1 : 0;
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
    if (Date.now() - statSync(runs).mtimeMs > 600_000 || !statSync(args.classpath).isFile()) return null;
    if (args.resourcesFrom && !statSync(args.resourcesFrom).isFile()) return null;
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
    if (!data || (root && pathKey(data.root || '') !== pathKey(root)) ||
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
