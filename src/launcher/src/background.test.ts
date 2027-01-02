import { ChildProcess, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { PassThrough, Readable } from 'node:stream';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { foreground, handoff, lastRun, preparing, refuse, run, showCall, start, stop, wait } from './background.ts';
import { objectOf, read } from './common.ts';
import { windows } from './host.ts';
import { backgroundProcess } from './backgroundProcess.ts';
import * as records from './records.ts';
import * as jobs from './windowsProcess.ts';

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

it('keeps the worker choice outcome and uses the environment port for unassigned starts', () => {
  const run = (command: string) => spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { Launcher } from './launcher.ts';
    Launcher.prototype.run = async (command, args, port) => command === 'start'
      ? [{ ok: true, port }, 0]
      : [{ ok: false, nextCall: { tool: 'warmup', choose: 'variant' } }, 2];
    await import('./worker.ts');
  `, 'worker', JSON.stringify({ command, arguments: {} })], {
    cwd: import.meta.dirname, encoding: 'utf8', env: { ...process.env, HOME: home, PREVUE_HOME: home, PREVUE_PORT: '18999' },
  });
  const warmup = run('warmup');
  expect(warmup.status, warmup.stderr).toBe(2);
  expect(objectOf(warmup.stdout)).toMatchObject({ outcome: 'NeedsChoice', exitCode: 2 });
  const start = run('start');
  expect(start.status, start.stderr).toBe(0);
  expect(objectOf(start.stdout)).toMatchObject({ ok: true, port: '18999', exitCode: 0 });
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
  for (const path of [classpath, resourcesFrom]) writeFileSync(path, '{"schema":4}');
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
  writeFileSync(resourcesFrom, JSON.stringify({ schema: 4, classPath: [join(home, 'gone.jar')] }));
  expect(handoff(runs, file)).toBeNull();
  rmSync(resourcesFrom);
  expect(handoff(runs, file)).toBeNull();
  writeFileSync(resourcesFrom, '{"schema":4}');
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

it('matches file-specific summaries and dumps by host path, but never hands off a fileless setup', () => {
  const stored = 'C:\\repo\\Preview.kt';
  const requested = 'c:/Repo/Preview.kt';
  const failed = { background: true, outcome: 'Failed' };
  const done = { background: true, outcome: 'Done', start: { classpath: log } };
  writeFileSync(log, '{"schema":4}');
  writeFileSync(runs, JSON.stringify({ ...failed, file: stored }));
  expect(lastRun(runs, requested)).toEqual(windows ? { outcome: 'Failed' } : null);
  writeFileSync(runs, JSON.stringify({ ...done, file: stored }));
  expect(handoff(runs, requested)).toEqual(windows ? done.start : null);
  writeFileSync(runs, JSON.stringify({ ...failed, command: 'setup' }));
  expect(lastRun(runs, requested)).toEqual({ command: 'setup', outcome: 'Failed' });
  writeFileSync(runs, JSON.stringify({ ...done, command: 'setup' }));
  expect(handoff(runs, requested)).toBeNull();
});

it('does not claim an unpublished preparation was stopped', async () => {
  writeFileSync(record, JSON.stringify({ command: 'setup' }));
  const unconfirmed: object[] = [];
  expect(await stop([record], '', '', '', unconfirmed)).toEqual([]);
  expect(unconfirmed).toEqual([{ command: 'setup' }]);
  expect(existsSync(record)).toBe(true);
});

it('releases the claim when opening the worker log fails', () => {
  expect(start(record, home, runs, 'warmup', '/checkout', file, [], home)).toEqual([expect.objectContaining({ ok: false }), 1]);
  expect(existsSync(record)).toBe(false);
});

async function beginWaiting() {
  const ready = join(home, 'ready');
  begin(`require('node:fs').writeFileSync(${JSON.stringify(ready)}, '1'); setInterval(() => {}, 1000)`);
  await vi.waitFor(() => expect(existsSync(ready), read(log)).toBe(true), { timeout: 5000 });
}

it('keeps a foreground claim while stopping only the background preparation', async () => {
  const other = join(home, 'other', 'preparing.json');
  const unconfirmed: object[] = [];
  await foreground(other, 'warmup', file, async () => {
    expect(await stop([other], '', '', '', unconfirmed)).toEqual([]);
    expect(unconfirmed).toEqual([]);
    const busy = refuse(other);
    expect(busy).toMatchObject([{ outcome: 'Preparing', error: expect.stringContaining('foreground') }, 1]);
    expect(busy![0]).not.toMatchObject({ error: expect.stringContaining('stop') });
    await beginWaiting();
    expect(await stop([other, record], '', '', '', unconfirmed)).toEqual([{ command: 'warmup', file }]);
    expect(unconfirmed).toEqual([]);
    expect(refuse(other)).toMatchObject([{ outcome: 'Preparing' }, 1]);
    expect(lastRun(runs, file)).toMatchObject({ outcome: 'Stopped' });
    return [{ ok: true }, 0];
  });
  expect(refuse(other)).toBeNull();
}, 20_000);

it('limits cancellation by installation and by execution home', async () => {
  await beginWaiting();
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

it.skipIf(windows).each(['worker', 'descendant'])('keeps the claim until the TERM-resistant %s stops', async target => {
  const ready = join(home, 'ready');
  const signalled = join(home, 'signalled');
  const hold = `
    const fs = require('node:fs');
    process.on('SIGTERM', () => fs.writeFileSync(${JSON.stringify(signalled)}, 'received'));
    setInterval(() => {}, 1000);
    fs.writeFileSync(${JSON.stringify(ready)}, String(process.pid));
  `;
  if (target === 'worker') vi.stubEnv('PREVUE_BACKGROUND_LIMIT', '1');
  begin(target === 'worker' ? hold :
    `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(hold)}], { stdio: 'ignore' })`);
  await vi.waitFor(() => expect(Number(read(ready)), read(log)).toBeGreaterThan(1), { timeout: 5000 });
  const pid = Number(read(ready));
  const stopping = target === 'descendant' ? stop([record]) : undefined;
  try {
    await vi.waitFor(() => expect(existsSync(signalled)).toBe(true), { timeout: 3000 });
    expect(begin('')).toMatchObject([{ outcome: 'Preparing' }, 1]);
    if (stopping) expect(await stopping).toEqual([{ command: 'warmup', file }]);
    else expect(await wait(10, [record])).toBe(0);
    expect(lastRun(runs, file)).toMatchObject({ outcome: stopping ? 'Stopped' : 'TimedOut' });
    const state = spawnSync('ps', ['-p', String(pid), '-o', 'stat='], { encoding: 'utf8' });
    expect(state.status === 1 || (state.status === 0 && state.stdout.trim().startsWith('Z'))).toBe(true);
    expect(refuse(record)).toBeNull();
  } finally {
    await stopping;
    if (records.commandOf(pid)?.includes(signalled)) process.kill(pid, 'SIGKILL');
  }
}, 20_000);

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

it.each(['exits', 'hangs'])('holds the claim after a failed timeout stop until the worker closes (%s)', async state => {
  vi.stubEnv('PREVUE_BACKGROUND_LIMIT', '0');
  writeFileSync(record, JSON.stringify({ command: 'warmup', pid: process.pid, file }));
  const child = Object.assign(new ChildProcess(), { stdout: new PassThrough() });
  const marker = record + '.stop';
  const started = vi.spyOn(backgroundProcess, 'startChild').mockReturnValue(child);
  const terminate = vi.spyOn(backgroundProcess, 'stopChild').mockRejectedValue(new Error('stop failed'));
  const publication = backgroundProcess.awaitPublication;
  backgroundProcess.awaitPublication = async () => marker;
  vi.useFakeTimers();
  try {
    const work = run(record, log, runs, 'warmup', [process.execPath]);
    await vi.waitFor(() => expect(started).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(200);
    if (state === 'hangs') {
      await vi.advanceTimersByTimeAsync(4000);
      writeFileSync(marker, '');
      await vi.advanceTimersByTimeAsync(1200);
      expect(lastRun(runs, file)).toMatchObject({ outcome: 'TimedOut', error: 'Error: stop failed' });
      expect(begin('')).toMatchObject([{ outcome: 'Preparing' }, 1]);
      expect(refuse(record)).toMatchObject([{ outcome: 'Preparing' }, 1]);
      terminate.mockImplementationOnce(async () => { child.emit('close', 0, null); });
      writeFileSync(marker, '');
      await vi.advanceTimersByTimeAsync(200);
    } else {
      child.emit('close', 0, null);
    }
    await work;
    expect(objectOf(read(runs))).toMatchObject({ ok: false, exitCode: state === 'exits' ? 0 : 1 });
    expect(lastRun(runs, file)).toMatchObject({ outcome: 'TimedOut', error: 'Error: stop failed' });
    expect(refuse(record)).toBeNull();
    expect(await foreground(record, 'warmup', file, async () => [{ ok: true }, 0])).toEqual([{ ok: true }, 0]);
  } finally {
    backgroundProcess.awaitPublication = publication;
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});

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

it.skipIf(windows)('does not remove or report an unconfirmed group after escalation', async () => {
  const pid = 2345;
  const unconfirmed: object[] = [];
  writeFileSync(record, JSON.stringify({ pid, file, command: 'warmup' }));
  vi.spyOn(records, 'runnerState').mockReturnValue('running');
  vi.spyOn(records, 'commandOf').mockReturnValue('/bin/node /runtime/worker.ts ' + JSON.stringify({ command: 'background', record }));
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const kill = vi.spyOn(process, 'kill').mockImplementation(() => {
    now = 10_000;
    return true;
  });
  try {
    expect(await stop([record], '', '', '', unconfirmed)).toEqual([]);
    expect(unconfirmed).toEqual([{ command: 'warmup', file }]);
    expect(kill).toHaveBeenCalledWith(-pid, 'SIGKILL');
    expect(existsSync(record)).toBe(true);
  } finally {
    rmSync(record, { force: true });
    vi.restoreAllMocks();
  }
});

it.skipIf(windows)('matches the supervisor and record before sending a group signal, including a Python preparation', async () => {
  const pid = 2345;
  writeFileSync(record, JSON.stringify({ pid, file, log, command: 'warmup' }));
  const command = vi.spyOn(records, 'commandOf').mockReturnValue('/bin/unrelated');
  const status = vi.spyOn(records, 'runnerState').mockReturnValue('running');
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
    const unconfirmed: object[] = [];
    kill.mockImplementationOnce(() => { throw new Error('denied'); });
    expect(await stop([record], '', '', '', unconfirmed)).toEqual([]);
    expect(unconfirmed).toEqual([{ command: 'warmup', file }]);
    expect(existsSync(record)).toBe(true);
    kill.mockClear();
    status.mockReturnValueOnce('running').mockReturnValue('gone');
    expect(await stop([record])).toEqual([{ command: 'warmup', file }]);
    expect(kill).toHaveBeenCalledExactlyOnceWith(-pid, 'SIGTERM');
  } finally {
    rmSync(record, { force: true });
    vi.restoreAllMocks();
  }
});
