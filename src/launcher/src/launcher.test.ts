import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { gradleWrapper, javaBinary, windows } from './host.ts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { selected, session, write } from './auth.ts';
import { read, repoKey } from './common.ts';
import { Launcher } from './launcher.ts';
import { archiveLog, cacheArgs, copyJars } from './process.ts';
import { reason, serverFlags } from './server.ts';
import { baked, copies, toolchain } from './toolchain.ts';
import { sandboxResponse } from './runtime.ts';

let home: string;
let launcher: Launcher;
let project: string;
let file: string;

function put(path: string, text = '') {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, { mode: 0o755 });
}

function publish(port: string, owner: string) {
  const directory = launcher.seats.directory;
  const folder = session(directory, port, JSON.stringify([launcher.root, 'dump', null, owner]));
  write(join(directory, 'auth', port), basename(folder));
  return folder;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'prevue-lifecycle-'));
  vi.stubEnv('HOME', home);
  if (windows) vi.stubEnv('USERPROFILE', home);
  vi.stubEnv('PREVUE_HOME', join(home, 'isolated'));
  project = join(home, 'project');
  file = join(project, 'app/src/main/Example.kt');
  put(file);
  put(join(project, gradleWrapper));
  put(join(project, 'app/build.gradle'));
  launcher = new Launcher({ cwd: project, portBase: 24000 });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

it('reads shared project records while isolating server records and checks SDK platforms separately from Java', () => {
  const java = join(home, 'java');
  const sdk = join(home, 'android');
  vi.stubEnv('PREVUE_JDK', java);
  vi.stubEnv('ANDROID_HOME', sdk);
  vi.stubEnv('ANDROID_SDK_ROOT', join(home, 'other'));
  put(join(java, 'bin', javaBinary));
  put(join(java, 'lib/jvm.cfg'));
  put(join(java, 'release'), 'JAVA_VERSION="17"');
  expect(launcher.preparing(repoKey(project))).toBe(join(home, '.prevue/projects', repoKey(project), 'preparing.json'));
  expect(launcher.seats.directory).toBe(join(home, 'isolated/servers'));
  expect(launcher.runtimeMissing()).toEqual([java, '17', sdk, 'PREVUE_JDK']);
  expect(launcher.runtimeMissing(false)[2]).toBe('');
  put(join(java, 'release'), 'JAVA_VERSION="21"');
  put(join(sdk, 'platforms/android-37.0/android.jar'));
  expect(launcher.runtimeMissing()).toEqual(['', '21', '', 'PREVUE_JDK']);
});

it('does not start during a pending warmup or use the result for a different file', async () => {
  const record = launcher.preparing(repoKey(project));
  const runs = join(dirname(record), 'warmup-runs.jsonl');
  const classpath = join(dirname(record), 'app-demoDebug.json');
  const request = { file, name: 'example.Card', index: 0, params: { theme: 'dark' }, timeout: 0 };
  const run = vi.spyOn(launcher, 'run').mockResolvedValue([{ ok: true }, 0]);
  const doctor = vi.spyOn(launcher, 'doctor').mockResolvedValue([{ missing: ['preparing', 'server'] }, 1]);
  put(record, JSON.stringify({ command: 'warmup', pid: process.pid }));
  expect(await launcher.startFor(request)).toMatchObject([{ outcome: 'Preparing' }, 3, null]);
  expect(doctor).toHaveBeenCalledTimes(2);
  rmSync(record);
  doctor.mockResolvedValue([{ missing: ['dump', 'server'] }, 1]);
  put(classpath, '{}');
  const done = { outcome: 'Done', command: 'warmup', file, background: true, start: { classpath } };
  put(runs, JSON.stringify({ ...done, file: 'different' }));
  expect(await launcher.startFor(request)).toMatchObject([{}, 3, null]);
  expect(run).not.toHaveBeenCalled();
  put(runs, JSON.stringify(done));
  expect(await launcher.startFor(request, '24999')).toEqual([{ ok: true }, 0, '24999']);
  expect(run).toHaveBeenCalledExactlyOnceWith('start', {
    classpath, show: 'example.Card#0', file, params: request.params, timeout: 0,
  }, '24999', repoKey(project));
});

it('keeps the other project running and reports a refused shutdown without deleting its session', async () => {
  const { seats } = launcher;
  const key = repoKey(project);
  const other = repoKey(join(home, 'other'));
  const folders = new Map<string, string>();
  for (const [port, owner] of [['24101', key], ['24102', key], ['24103', other]]) {
    folders.set(port, publish(port, owner));
    write(join(seats.directory, 'server-' + port + '.pid'), '99999999999');
  }
  const stopped: string[] = [];
  vi.spyOn(seats, 'request').mockImplementation(async (port, path) => {
    const owner = port === '24103' ? other : key;
    if (path === '/status') return [JSON.stringify({ root: launcher.root, overlay: '/.prevue/projects/' + owner + '/overlay/app' }), '200', 0];
    stopped.push(port);
    return port === '24102' ? ['', '401', 22] : ['{}', '200', 0];
  });
  expect(await launcher.run('stop', { project }, '24101', key)).toMatchObject([{ ok: false, ports: [24101], failed: [24102] }, 1]);
  expect(stopped).toEqual(['24101', '24102']);
  expect(selected(seats.directory, '24101')).toBeUndefined();
  expect(selected(seats.directory, '24102')).toBe(folders.get('24102'));
  expect(selected(seats.directory, '24103')).toBe(folders.get('24103'));
});

it('never sends shutdown to a replacement repository or a replacement session', async () => {
  const { seats } = launcher;
  const port = '24101';
  publish(port, 'other');
  const request = vi.spyOn(seats, 'request').mockResolvedValue(['{}', '200', 0]);
  const rows = vi.spyOn(seats, 'repoServers').mockResolvedValue([]);
  expect(await launcher.run('stop', {}, port, 'one')).toEqual([{ ok: true, ports: [] }, 0]);
  request.mockResolvedValueOnce(['', '000', 7]);
  expect(await launcher.run('stop', {}, port, 'one')).toEqual([{ ok: true, ports: [24101] }, 0]);
  rows.mockResolvedValue([port + '\t{}']);
  const status = (key: string) => JSON.stringify({ root: launcher.root, overlay: '/.prevue/projects/' + key + '/overlay/app' });
  const state = vi.spyOn(seats, 'status').mockResolvedValue(status('other'));
  expect(await launcher.run('stop', {}, port, 'one')).toMatchObject([{ ok: false, failed: [24101] }, 1]);
  await expect(launcher.restart(port, 'one')).rejects.toMatchObject({ response: { authenticationFailed: true } });
  state.mockImplementation(async () => {
    publish(port, 'other');
    return status('one');
  });
  expect(await launcher.run('stop', {}, port, 'one')).toMatchObject([{ ok: false, failed: [24101] }, 1]);
  await expect(launcher.restart(port, 'one')).rejects.toMatchObject({ response: { authenticationFailed: true } });
  expect(request.mock.calls.filter(([, path]) => path === '/shutdown')).toEqual([]);
  expect(selected(seats.directory, port)).toBeTruthy();
});

it('stops older servers from this checkout with mine and includes other installations only with all', async () => {
  const seats = launcher.seats;
  const rows: [string, string, string][] = [['24102', 'one', '/repo'], ['24103', 'two', '/other']];
  const first = publish('24102', 'one');
  publish('24103', 'two');
  vi.spyOn(seats, 'live').mockResolvedValue(rows);
  vi.spyOn(seats, 'status').mockImplementation(async port =>
    JSON.stringify({ version: 'old', root: port === '24102' ? launcher.root : '/different' }));
  const request = vi.spyOn(seats, 'request').mockResolvedValue(['{}', '200', 0]);
  expect(await launcher.run('stop', { mine: true }, '24000')).toEqual([
    { ok: true, stopped: 1, servers: [{ port: 24102, repo: '/repo' }] }, 0,
  ]);
  expect(request).toHaveBeenCalledExactlyOnceWith('24102', '/shutdown', 120, '{}', false, first);
  publish('24102', 'one');
  expect(await launcher.run('stop', { all: true }, '24000')).toMatchObject([{ ok: true, stopped: 2 }, 0]);
});

it('requests restart and only marks the port when a viewer is present', async () => {
  const marker = join(launcher.seats.directory, 'reattach-24002');
  const folder = publish('24002', 'one');
  const status = { root: launcher.root, overlay: '/.prevue/projects/one/overlay/app' };
  vi.spyOn(launcher.seats, 'status').mockResolvedValueOnce(JSON.stringify({ ...status, viewers: 1 })).mockResolvedValueOnce(JSON.stringify(status));
  const request = vi.spyOn(launcher.seats, 'request').mockResolvedValue(['{}', '200', 0]);
  await launcher.restart('24002', 'one');
  expect(request).toHaveBeenCalledWith('24002', '/shutdown', 120, '{"restart":true}', false, folder);
  expect(Number(read(marker))).toBeGreaterThan(0);
  await launcher.restart('24002', 'one');
  expect(existsSync(marker)).toBe(false);
});

it('preserves repeated JVM arguments, recent logs and the actionable failure above AOT output', () => {
  expect(serverFlags({ classpath: '/a b', watch: ['/x', '/y'], noWatch: false, idle: '1m' }))
    .toEqual(['--classpath', '/a b', '--watch', '/x', '--watch', '/y', '--idle', '1m']);
  const log = launcher.logPath('24001');
  put(log, 'before');
  archiveLog(log);
  expect(readdirSync(dirname(log))[0]).toMatch(/^server-24001\.\d{8}-\d{6}\.log$/);
  expect(reason('[prevue 1:00:00] 서버 실패: boom\n[1.0s][info   ][cds] done\nRemoved temporary AOT configuration'))
    .toBe('[prevue 1:00:00] 서버 실패: boom');
});

it('keeps running JARs intact across rebuilds and only trains one AOT cache per key', () => {
  const jar = join(home, 'server/prevue.jar');
  const bridge = join(home, 'server/prevue-bridge.jar');
  put(jar, 'one');
  put(bridge, 'bridge');
  const settings = { PREVUE_CP: jar + delimiter + '/lib/a.jar', PREVUE_BRIDGE: bridge };
  const [cp] = copyJars(home, '24001', settings);
  put(jar, 'two');
  const [updated] = copyJars(home, '24002', settings);
  expect(read(cp.split(delimiter)[0])).toBe('one');
  expect(read(updated.split(delimiter)[0])).toBe('two');
  expect(updated.endsWith(delimiter + '/lib/a.jar')).toBe(true);
  vi.stubEnv('PREVUE_AOT', '1');
  put(join(home, 'release'), 'JAVA_VERSION="25"');
  const directory = join(home, 'aot');
  if (windows) expect(cacheArgs(home, [cp], directory)).toEqual({ flags: [] });
  else expect(cacheArgs(home, [cp], directory).lock).toBeTruthy();
  expect(cacheArgs(home, [cp], directory).flags).toEqual([]);
});

it('reads only the supported environment substitutions and conservatively reports installed libraries', () => {
  const lib = join(home, 'lib-123');
  mkdirSync(lib);
  put(join(home, 'server/prevue-env'), 'PREVUE_LIB="$HOME/lib-123"\nPREVUE_COMPILER="$DIST"\nPREVUE_LAYOUTLIB="$DIST"\nPREVUE_CP="$OTHER"');
  const settings = toolchain(home);
  expect(baked(settings)).toBe(true);
  expect(settings.PREVUE_CP).toBe('$OTHER');
  expect(copies(home, '', new Set(), null)[0].deletable).toBe(false);
  expect(copies(home, lib, new Set(), lib + '/x.jar')[0].usedBy).toEqual(['this plugin', 'running server']);
});

it('separates the sandbox preflight from commands that can inspect existing records', async () => {
  vi.stubEnv('CODEX_SANDBOX', 'seatbelt');
  vi.stubEnv('ANTIGRAVITY_AGENT', '');
  for (const name of ['warmup', 'setup']) expect(await sandboxResponse(name)).toMatchObject({ needsEscalation: true });
  expect(await sandboxResponse('doctor')).toBeUndefined();
});

it('preserves the original result when an abort signal is present', async () => {
  const local = new Launcher({ cwd: project, signal: new AbortController().signal });
  const args = { project: join(home, 'missing') };
  const expected = await launcher.run('warmup', args, '24001');
  expect(await local.run('warmup', args, '24001')).toEqual(expected);
});

it('cancels a foreground child even when it ignores TERM and outlives its worker', async () => {
  const marker = join(project, 'started');
  put(join(project, 'build.cjs'), 'process.on("SIGTERM", () => {});' +
    'require("node:fs").writeFileSync("started", String(process.pid));setInterval(() => {}, 1000)');
  put(join(project, gradleWrapper), windows ? '@node build.cjs\r\n' : '#!/bin/sh\nexec node build.cjs\n');
  const controller = new AbortController();
  const local = new Launcher({ cwd: project, signal: controller.signal });
  const running = local.run('warmup', { file, variant: 'debug' }, '24001');
  const interrupted = expect(running).rejects.toMatchObject({ name: 'AbortError' });
  try {
    await vi.waitFor(() => expect(existsSync(marker)).toBe(true), { timeout: 8000 });
  } finally {
    controller.abort();
    await interrupted;
  }
  const pid = Number(read(marker));
  await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 5000 });
}, 20_000);
