import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import * as jobs from './windowsProcess.ts';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { handoff, lastRun, preparing, refuse, run, showCall, start, stop, wait } from './background.ts';
import { objectOf, read } from './common.ts';
import { windows } from './host.ts';

let home: string;
let record: string;
let runs: string;
let log: string;
const file = '/repo/Preview File.kt';

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'prevue-background-'));
  record = join(home, 'preparing.json');
  runs = join(home, 'warmup-runs.jsonl');
  log = join(home, 'warmup-background.log');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await stop([record]);
  rmSync(home, { recursive: true, force: true });
});

function begin(code: string) {
  return start(record, log, runs, 'warmup', '/checkout', file, [process.execPath, '-e', code], home, showCall(file));
}

it('keeps live and newly claimed records while dropping stale incomplete records', async () => {
  writeFileSync(record, '');
  expect(preparing([record])).toHaveLength(1);
  expect(await wait(0, [record])).toBe(1);
  utimesSync(record, 1, 1);
  expect(refuse(record)).toBeNull();
  expect(existsSync(record)).toBe(false);
  writeFileSync(record, JSON.stringify({ command: 'setup', pid: process.pid }));
  expect(refuse(record)).toEqual([expect.objectContaining({ ok: false, outcome: 'Preparing' }), 1]);
  writeFileSync(record, JSON.stringify({ command: 'setup', pid: 2 ** 32 }));
  expect(await wait(0, [record])).toBe(0);
  expect(existsSync(record)).toBe(false);
});

it('starts only one worker and passes the exact successful dump pair to the same file', async () => {
  const classpath = join(home, 'lib debug.json');
  const resourcesFrom = join(home, 'app.json');
  for (const path of [classpath, resourcesFrom]) writeFileSync(path, '{}');
  const nextCall = { tool: 'start', arguments: { classpath, resourcesFrom, noOpen: true } };
  const work = 'process.stdout.write(' + JSON.stringify(JSON.stringify({ nextCall })) + ')';
  vi.stubEnv('PREVUE_BACKGROUND_LIMIT', 'wrong');
  expect(begin(work)).toEqual([expect.objectContaining({ outcome: 'Started', nextCall: showCall(file) }), 0]);
  expect(begin(work)).toEqual([expect.objectContaining({ outcome: 'Preparing' }), 1]);
  expect(await wait(5, [record])).toBe(0);
  expect(objectOf(read(runs))).toMatchObject({ ok: true, outcome: 'Done', file, exitCode: 0 });
  expect(lastRun(runs, file)).toBeNull();
  expect(handoff(runs, file)).toEqual({ classpath, resourcesFrom });
  expect(handoff(runs, '/other')).toBeNull();
  rmSync(resourcesFrom);
  expect(handoff(runs, file)).toBeNull();
  writeFileSync(resourcesFrom, '{}');
  utimesSync(runs, 1, 1);
  expect(handoff(runs, file)).toBeNull();
}, 10_000);

it('scopes the failure summary and retains next steps, without copying arbitrary fields', async () => {
  const nextCall = showCall(file, 'demo.Preview', '/repo');
  const error = { outcome: 'NeedsChoice', ask: 'choose', nextCall, ignored: 'x' };
  begin('process.stdout.write("before\\n" + ' + JSON.stringify(JSON.stringify(error)) + '); process.exitCode = 2;');
  expect(await wait(5, [record])).toBe(0);
  expect(lastRun(runs, file)).toEqual({
    command: 'warmup', outcome: 'NeedsChoice', ask: 'choose', nextCall,
    at: expect.any(String), log,
  });
  expect(lastRun(runs, '/other')).toBeNull();
  expect(handoff(runs, file)).toBeNull();
}, 10_000);

it('limits cancellation by installation and by execution home', async () => {
  const ready = join(home, 'ready');
  begin('require("node:fs").writeFileSync(' + JSON.stringify(ready) + ', "1"); setInterval(() => {}, 1000)');
  await vi.waitFor(() => expect(existsSync(ready), read(log)).toBe(true), { timeout: 5000 });
  expect(await stop([record], '/another')).toEqual([]);
  expect(await stop([record], '', '/other', home)).toEqual([]);
  expect(await stop([record], '/checkout')).toEqual([{ command: 'warmup', file }]);
  expect(lastRun(runs, file)).toMatchObject({ outcome: 'Stopped' });
  expect(existsSync(record)).toBe(false);
}, 20_000);

it('records a timeout when it has to stop the worker group', async () => {
  vi.stubEnv('PREVUE_BACKGROUND_LIMIT', '0.1');
  begin('setInterval(() => {}, 1000)');
  expect(await wait(5, [record])).toBe(0);
  expect(lastRun(runs, file)).toMatchObject({ outcome: 'TimedOut' });
}, 10_000);

it.runIf(windows)('accepts another stop request after a job termination failure', async () => {
  const marker = `${record}.${process.pid}.1.stop`;
  writeFileSync(record, JSON.stringify({ command: 'warmup', pid: process.pid, processStarted: 1, file }));
  const input = vi.spyOn(process, 'stdin', 'get').mockReturnValue(Readable.from(['1']) as typeof process.stdin);
  const terminate = vi.spyOn(jobs, 'stopJob').mockImplementationOnce(() => { throw new Error('stop failed'); });
  const ready = join(home, 'ready');
  const work = run(record, log, runs, 'warmup', [process.execPath, '-e',
    'require("node:fs").writeFileSync(process.argv[1],"1");require("node:net").createServer().listen(0,"127.0.0.1")', ready]);
  try {
    await vi.waitFor(() => expect(existsSync(ready)).toBe(true), { timeout: 5000 });
    writeFileSync(marker, '');
    await vi.waitFor(() => expect(terminate).toHaveBeenCalledTimes(1));
    expect(existsSync(record)).toBe(true);
    writeFileSync(marker, '');
    await work;
    expect(lastRun(runs, file)).toMatchObject({ outcome: 'Stopped' });
  } finally {
    input.mockRestore();
    terminate.mockRestore();
  }
}, 10000);

it.runIf(windows)('does not stop a process whose identity is missing or has changed', async () => {
  const unconfirmed: object[] = [];
  const data = { command: 'warmup', file, pid: process.pid };
  writeFileSync(record, JSON.stringify(data));
  expect(await stop([record], '', '', '', unconfirmed)).toEqual([]);
  expect(unconfirmed).toEqual([{ command: 'warmup', file }]);
  expect(existsSync(record)).toBe(true);
  writeFileSync(record, JSON.stringify({ ...data, processStarted: 1 }));
  expect(await stop([record])).toEqual([]);
  expect(existsSync(record)).toBe(false);
});

it.skipIf(windows)('matches the supervisor and record before sending a group signal, including a Python preparation', async () => {
  const records = await import('./records.ts');
  const pid = 2345;
  writeFileSync(record, JSON.stringify({ pid, file, log, command: 'warmup' }));
  const command = vi.spyOn(records, 'commandOf').mockReturnValue('/bin/unrelated');
  const status = vi.spyOn(records, 'signal0').mockReturnValue('ok');
  const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
  try {
    expect(await stop([record])).toEqual([]);
    command.mockReturnValue(undefined);
    expect(await stop([record])).toEqual([]);
    expect(existsSync(record)).toBe(true);
    command.mockReturnValue('/bin/node /runtime/worker.ts ' + JSON.stringify({ command: 'background', record: record + '-other' }));
    expect(await stop([record])).toEqual([]);
    command.mockReturnValue('/bin/python3 /runtime/prevue_background.py run ' + record + '-other ' + log + ' summary warmup -- worker');
    expect(await stop([record])).toEqual([]);
    expect(kill).not.toHaveBeenCalled();
    command.mockReturnValue('/bin/python3 /runtime/prevue_background.py run ' + record + ' ' + log + ' summary warmup -- worker');
    status.mockReturnValueOnce('ok').mockReturnValue('esrch');
    expect(await stop([record])).toEqual([{ command: 'warmup', file }]);
    expect(kill).toHaveBeenCalledExactlyOnceWith(-pid, 'SIGTERM');
  } finally {
    rmSync(record, { force: true });
    vi.restoreAllMocks();
  }
});
