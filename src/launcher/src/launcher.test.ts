import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { Server as NetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { gradleWrapper, javaBinary, windows } from './host.ts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { selected, session, write } from './auth.ts';
import { read, repoKey, say } from './common.ts';
import { stampBuildFiles } from './project.ts';
import { Launcher } from './launcher.ts';
import { archiveLog, cacheArgs, copyJars } from './process.ts';
import { reason, serverFlags } from './server.ts';
import { baked, copies, paths, toolchain } from './toolchain.ts';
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
  put(classpath, '{"schema":4}');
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
  vi.stubEnv('ANTIGRAVITY_AGENT', '1');
  expect(await sandboxResponse('doctor')).toBeUndefined();
  const listen = vi.spyOn(NetServer.prototype, 'listen').mockImplementation(function (this: NetServer) {
    queueMicrotask(() => this.emit('error', Object.assign(new Error('denied'), { code: 'EPERM' })));
    return this;
  });
  expect(await sandboxResponse('doctor')).toMatchObject({ needsEscalation: true, error: expect.stringContaining('agy') });
  vi.stubEnv('ANTIGRAVITY_AGENT', '');
  expect(await sandboxResponse('doctor')).toBeUndefined();
  expect(listen).toHaveBeenCalledTimes(1);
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

it('sweeps old AOT leftovers, preserving recent files and an active trainer until its command changes', () => {
  vi.stubEnv('PREVUE_AOT', '1');
  put(join(home, 'release'), 'JAVA_VERSION="25"');
  const dir = join(home, 'aot');
  const cache = () => cacheArgs(home, ['-Xmx1g'], dir);
  const lock = cache().lock!;
  const output = lock.replace(/\.training$/, '.aot.tmp');
  put(join(lock, 'pid'), '12345');
  const ps = join(home, 'bin/ps');
  vi.stubEnv('PATH', dirname(ps) + ':' + process.env.PATH);
  put(ps, '#!/bin/sh\necho "java -XX:AOTCacheOutput=' + output + '"');
  const old = join(dir, 'old.aot.tmp'), recent = join(dir, 'recent.aot.tmp');
  for (const path of [output, old, recent]) {
    for (const suffix of ['', '.config']) {
      put(path + suffix);
      if (path !== recent) utimesSync(path + suffix, 100, 100);
    }
  }
  expect(cache().flags).toEqual([]);
  for (const suffix of ['', '.config']) {
    expect(existsSync(old + suffix)).toBe(false);
    expect(existsSync(output + suffix)).toBe(true);
    expect(existsSync(recent + suffix)).toBe(true);
  }
  put(ps, '#!/bin/sh\necho unrelated');
  expect(cache().lock).toBe(lock);
  for (const suffix of ['', '.config']) expect(existsSync(output + suffix)).toBe(false);
});

it('keeps JVM training output and stack frames out of boot failure diagnostics', () => {
  const noise = ['Temporary AOTConfiguration recorded', 'Launching child process', 'Picked up JAVA_TOOL_OPTIONS: options',
    'Reading AOTConfiguration', '[0.5s][warning][aot] skipped', '[0.03s][error  ][aot] unable', '[1.0s][info   ][cds] done',
    'AOTCache creation is complete', 'Removed temporary AOT configuration'].join('\n');
  expect(reason(noise)).toBe('');
  expect(reason('bootstrap\n\tat call\n' + noise)).toBe('bootstrap');
  const log = launcher.logPath('24001');
  put(log, noise);
  expect(launcher.failures('24001')).toBe(false);
  for (const failure of ['서버 실패', '서버 시작·실행 실패', '포트를 열지 못했다']) {
    const line = '[prevue 1:00:00] ' + failure + ': details';
    put(log, line + '\nother\n' + noise);
    expect(reason(read(log))).toBe(line);
    expect(launcher.failures('24001')).toBe(true);
  }
});

it('protects installed and running library copies even across legacy layouts and ignores orphaned versions', () => {
  const toolchain = join(home, '.prevue/toolchain');
  expect(copies(toolchain, '', new Set(), '')).toEqual([]);
  const lib = (n: number) => join(toolchain, 'lib-' + n);
  const install = (dir: string, spot: string, n: number) => {
    put(join(dir, spot, 'prevue-env'), 'PREVUE_LIB="$HOME/.prevue/toolchain/lib-' + n + '"');
  };
  vi.stubEnv('CLAUDE_CONFIG_DIR', join(home, 'claude'));
  vi.stubEnv('CODEX_HOME', join(home, 'codex'));
  const cache = join(home, 'claude/plugins/cache/prevue/prevue');
  for (const [n, spot] of ['daemon/daemon/build', 'plugin/build', 'build'].entries()) install(join(cache, String(n)), spot, n);
  install(join(home, 'codex/plugins/cache/prevue/prevue/1.0'), 'server', 3);
  const agy = join(home, '.gemini/config/plugins');
  install(join(agy, 'market'), 'server', 4);
  put(join(agy, 'market/bin/prevue'));
  install(join(agy, 'other'), 'server', 5);
  install(join(cache, 'removed'), 'server', 6);
  put(join(cache, 'removed/.orphaned_at'));
  install(project, 'server', 7);
  for (let n = 0; n < 10; n++) mkdirSync(lib(n), { recursive: true });
  put(join(toolchain, 'lib-dead'));
  mkdirSync(join(toolchain, 'layoutlib-17'));
  const ps = join(home, 'bin/ps');
  vi.stubEnv('PATH', dirname(ps) + ':' + process.env.PATH);
  put(ps, '#!/bin/sh\nprintf "\\377\\n"\necho "java -cp ' + lib(8) + '/a.jar"\necho "node paths ' + lib(9) + '"');
  const inspect = () => paths(project, project, launcher.projects).libCopies;
  const installed = ['installed plugin'];
  expect(inspect().map(item => item.usedBy)).toEqual([
    installed, installed, installed, installed, installed, [], [], ['this plugin'], ['running server'], [],
  ]);
  expect(inspect().filter(item => item.deletable).map(item => item.path)).toEqual([lib(5), lib(6), lib(9)]);
  put(ps, '#!/bin/sh\nexit 1');
  expect(inspect().some(item => item.deletable)).toBe(false);
});

class Installation extends Launcher {
  override readonly dist = join(home, 'distribution');
  override readonly root = join(home, 'plugin');
  override readonly checkout: string = '';
  override begin = vi.fn(async () => {});
}

function installation(source = false) {
  const java = join(home, 'java');
  const sdk = join(home, 'android');
  vi.stubEnv('PREVUE_JDK', java);
  vi.stubEnv('JAVA_HOME', java);
  vi.stubEnv('ANDROID_HOME', sdk);
  put(join(java, 'bin', javaBinary));
  if (windows) put(join(java, 'lib/jvm.cfg'));
  put(join(java, 'release'), 'JAVA_VERSION="25"');
  put(join(sdk, 'platforms/android-37/android.jar'));
  const preparation = join(home, 'preparation');
  put(join(preparation, 'state.json'), '{}');
  const args = { cwd: project, preparation, lang: 'ko' };
  class Checkout extends Installation {
    override readonly checkout = join(home, 'checkout');
  }
  const local = source ? new Checkout(args) : new Installation(args);
  put(join(local.root, 'VERSION'), '2');
  put(join(local.dist, 'VERSION'), '1');
  put(join(local.dist, 'server/prevue-env'),
    'PREVUE_COMPILER="$DIST/compiler"\nPREVUE_LAYOUTLIB="$DIST/layoutlib"\nPREVUE_LIB="$DIST/lib-a"\n');
  vi.spyOn(local.seats, 'status').mockResolvedValue('');
  vi.spyOn(local.seats, 'repoServers').mockResolvedValue([]);
  vi.spyOn(local.seats, 'unreachable').mockResolvedValue([]);
  return local;
}

function fill(local: Installation) {
  for (const name of ['compiler', 'layoutlib', 'lib-a']) mkdirSync(join(local.dist, name), { recursive: true });
}

it('checks both running dumps and ignores an unused module dump', async () => {
  const local = installation();
  fill(local);
  const key = repoKey(project);
  const directory = local.seats.directory;
  const port = '24001';
  const primary = join(home, 'lib.json'), provider = join(home, 'provider.json');
  const folder = session(directory, port, JSON.stringify([local.seats.root, primary, provider, key]));
  write(join(directory, 'auth', port), basename(folder));
  expect(local.seats.activeDumps(port, key)).toEqual([primary, provider]);
  expect(local.seats.activeDumps(port, 'other')).toEqual([]);
  vi.spyOn(local.seats, 'choose').mockResolvedValue(port);
  const state = { overlay: join(local.projects, key, 'overlay'), module: ':lib', modules: [':lib', ':app'] };
  vi.mocked(local.seats.status).mockResolvedValue(JSON.stringify(state));
  const jar = join(home, 'dependency.jar');
  put(join(local.projects, key, 'app-debug.json'), JSON.stringify({ schema: 4, classPath: [join(home, 'unused.jar')] }));
  put(primary, JSON.stringify({ project: ':lib', variant: 'demoDebug' }));
  put(provider, JSON.stringify({ project: ':provider', compileClassPath: [jar] }));
  const inspect = async () => (await local.doctor(file))[0];
  expect(await inspect()).toMatchObject({
    missing: ['dump'], dumpOutdated: provider, why: expect.stringContaining(jar), ask: expect.any(String),
    nextCall: { tool: 'warmup', arguments: { file, module: ':lib', variant: 'demoDebug', resourcesFrom: ':provider' } },
  });
  put(jar);
  expect(await inspect()).toMatchObject({ missing: [], nextCall: { tool: 'show' } });
  const dependency = join(home, 'app-demoDebug.json');
  put(dependency, JSON.stringify({ compileClassPath: [join(home, 'missing.jar')] }));
  expect(await inspect()).toMatchObject({
    missing: ['dump'], dumpOutdated: dependency,
    nextCall: { tool: 'warmup', arguments: { file, module: ':app', variant: 'demoDebug', resourcesFrom: ':provider' } },
  });
  rmSync(dependency);
  put(primary, JSON.stringify({ project: ':lib', classPath: [jar] }));
  rmSync(jar);
  vi.mocked(local.seats.status).mockResolvedValue(JSON.stringify({ ...state, stale: { resources: {} } }));
  expect(await inspect()).toMatchObject({ missing: ['dump'], dumpOutdated: primary, ask: say('dump-changed') + ' ' + say('proceed') });
});

it.each(['classpath', 'resourcesFrom'])('rechecks %s after warmup before starting a server', async key => {
  const local = installation();
  fill(local);
  const settings = join(project, 'components/settings.gradle.kts');
  put(settings);
  const args = { classpath: join(home, 'lib.json'), resourcesFrom: join(home, 'app.json'), show: file };
  for (const [slot, name] of [['classpath', ':lib'], ['resourcesFrom', ':app']] as const) {
    put(args[slot], JSON.stringify({ schema: 4, project: name, variant: 'debug', includedBuildFiles: [settings] }));
    stampBuildFiles(args[slot], project, slot === key ? 0 : Infinity);
  }
  expect(await local.run('start', args, '24001')).toMatchObject([{
    missing: ['dump'], dumpOutdated: args[key as keyof typeof args], why: expect.stringContaining('components/settings.gradle.kts'),
    nextCall: { tool: 'warmup', arguments: { file, module: ':lib', variant: 'debug', resourcesFrom: ':app' } },
  }, 1]);
  expect(local.begin).not.toHaveBeenCalled();
});

it('requires warmup for old module and app dumps even when starting by path', async () => {
  const local = installation();
  fill(local);
  const classpath = join(home, 'dump.json');
  const resourcesFrom = join(home, 'app.json');
  put(classpath, '{"schema":3}');
  expect(await local.run('start', { classpath }, '24001')).toMatchObject([{ missing: ['dump'] }, 3]);
  put(classpath, '{"schema":4}');
  put(resourcesFrom, '{"schema":3}');
  expect(await local.run('start', { classpath, resourcesFrom }, '24001')).toMatchObject([{ missing: ['dump'] }, 3]);
  put(resourcesFrom, JSON.stringify({ schema: 4, sourceFingerprints: { jar: { marker: file, stamp: '1' } } }));
  expect(await local.run('start', { classpath, resourcesFrom }, '24001')).toMatchObject([{ missing: ['dump'], error: expect.stringContaining('outputs changed') }, 3]);
  expect(local.begin).not.toHaveBeenCalled();
});

it('stops before invoking Gradle or launching Java when dependencies or the SDK are missing', async () => {
  const local = installation();
  const missing = [{ missing: ['toolchain'], nextCall: { tool: 'setup', arguments: { background: true } } }, 3];
  expect(local.plan(file)[0].toolchain).toBe(false);
  expect(await local.run('start', {}, '24001')).toMatchObject(missing);
  fill(local);
  expect(local.plan(file)[0].toolchain).toBe(true);
  rmSync(join(local.dist, 'lib-a'), { recursive: true });
  expect(await local.run('start', {}, '24001')).toMatchObject(missing);
  fill(local);
  rmSync(join(home, 'android'), { recursive: true });
  const classpath = join(home, 'dump.json');
  expect(await local.run('start', { classpath }, '24001')).toMatchObject([{ missing: ['sdk'] }, 3]);
  put(join(home, 'java/release'), 'JAVA_VERSION="17"\nJAVA_VERSION="25"');
  expect(await local.run('setup', {}, '')).toMatchObject([{ missing: ['jdk'], jdkVersion: '17' }, 3]);
  expect(local.begin).not.toHaveBeenCalled();
});

it('distinguishes offline cache misses from other Gradle failures and checks the downloaded directories', async () => {
  const local = installation();
  const script = join(local.dist, 'toolchain/gradlew');
  const setup = () => local.run('setup', { offline: true }, '');
  put(script, '#!/bin/sh\necho "No cached version available for offline mode"\nexit 1');
  expect(await setup()).toMatchObject([{ missing: ['toolchain'], nextCall: { tool: 'setup' } }, 1]);
  put(script, '#!/bin/sh\necho "other"\nexit 1');
  const [failure, code] = await setup();
  expect(code).toBe(1);
  expect(failure).toMatchObject({ error: expect.stringContaining('Gradle output') });
  expect(failure).not.toHaveProperty('nextCall');
  put(script, '#!/bin/sh\nexit 0');
  expect(await setup()).toMatchObject([{ error: expect.stringContaining('missing') }, 1]);
  put(script, '#!/bin/sh\necho "$JAVA_HOME $*" > ../command\nmkdir -p ../compiler ../layoutlib ../lib-a');
  expect(await setup()).toEqual([{ ok: true, toolchain: true, alreadyHad: false }, 0]);
  expect(read(join(local.dist, 'command')).trim()).toBe(join(home, 'java') + ' -q syncToolchain --offline');
  expect(await local.run('setup', {}, '')).toEqual([{ ok: true, toolchain: true, alreadyHad: true }, 0]);
  expect(read(join(local.dist, 'command')).trim()).toBe(join(home, 'java') + ' -q syncToolchain');
});

it('bakes a source checkout before downloading and serves its latest version on start', async () => {
  const local = installation(true);
  put(join(local.checkout, 'tools/bake-plugin.sh'), 'echo "$GRADLE_FLAGS" > "$1/baked"');
  put(join(local.dist, 'toolchain/gradlew'), '#!/bin/sh\ntest -f ../baked || exit 1\nmkdir -p ../compiler ../layoutlib ../lib-a');
  expect(await local.run('setup', { offline: true }, '')).toMatchObject([{ ok: true }, 0]);
  expect(read(join(local.dist, 'baked')).trim()).toBe('--offline');
  vi.spyOn(local.seats, 'checkedRequest').mockResolvedValueOnce(['', '000', 7]).mockResolvedValueOnce(['{}', '200', 0]);
  const classpath = join(home, 'dump.json');
  put(classpath, '{"schema":4}');
  expect(await local.run('start', { classpath }, '24001')).toEqual(['{}', 0]);
  expect(read(join(local.dist, 'VERSION'))).toBe('2');
});

it.each([undefined, 'example.CardPreview'])('draws %s exactly once on startup with the chosen resources and card arguments', async name => {
  const local = installation();
  fill(local);
  const classpath = join(home, 'library.json');
  put(classpath, JSON.stringify({ schema: 4, project: ':app', variant: 'debug' }));
  const resourcesClasspath = join(home, 'app.json');
  put(resourcesClasspath, '{"schema":4}');
  const doctor = vi.spyOn(local, 'doctor').mockResolvedValue([{
    missing: ['server'], classpath, resourcesFrom: ':app', resourcesClasspath,
  }, 1]);
  const response = { ok: true, exitCode: 0, outcome: 'BoardDone', tab: 'opened', cards: [] };
  const request = vi.spyOn(local.seats, 'checkedRequest').mockResolvedValueOnce(['', '000', 7])
    .mockResolvedValueOnce([JSON.stringify(response), '200', 0]);
  const args = { file, name, timeout: 15, index: 2, params: { theme: 'dark' } };
  expect(await local.startFor(args, '24001')).toMatchObject([
    { ...response, viewer: 'http://127.0.0.1:24001/?lang=ko' }, 0, '24001',
  ]);
  expect(local.begin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    classpath, file, resourcesFrom: resourcesClasspath, show: (name || file) + '#2',
  }), expect.anything(), '24001');
  expect(request.mock.calls.map(([, path]) => path)).toEqual(['/server', '/show']);
  expect(JSON.parse(request.mock.calls[1][3]!)).toEqual({
    target: name || file, index: 2, params: args.params, timeout: 15, by: 'agent', detail: false,
  });
  doctor.mockResolvedValue([{ missing: ['dump', 'server'], dumpOutdated: classpath, classpath }, 1]);
  expect(await local.startFor(args, '24001')).toMatchObject([{ missing: ['dump', 'server'] }, 3, null]);
  expect(local.begin).toHaveBeenCalledTimes(1);
});
