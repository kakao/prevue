import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { request, selected } from '../../src/launcher/src/auth.ts';
import { commandOf, scan } from '../../src/launcher/src/records.ts';
import { bakeClient } from '../../tools/bake-client.mts';
import { argv } from '../../tools/dev_client.mts';

const plugin = realpathSync(mkdtempSync(join(tmpdir(), 'prevue-launch-')));
after(() => rmSync(plugin, { recursive: true, force: true }));
before(() => {
  bakeClient(plugin);
  const build = join(plugin, 'server');
  mkdirSync(build);
  const keys = ['CP', 'LAYOUTLIB', 'COMPILER', 'LIB', 'BRIDGE', 'VIEWER'];
  writeFileSync(
    join(build, 'prevue-env'),
    keys.map((key) => `PREVUE_${key}="$DIST/server/prevue_${key.toLowerCase()}"`).join('\n')
  );
  for (const name of ['layoutlib', 'compiler', 'lib']) mkdirSync(join(build, 'prevue_' + name));
  for (const name of ['cp', 'bridge']) writeFileSync(join(build, 'prevue_' + name), '');
});

const read = (file: string) => readFileSync(file, 'utf8');

async function clean(home: string) {
  const servers = globSync('servers/server-*.pid', { cwd: home }).map((file) => Number(read(join(home, file))));
  const preparations = globSync('preparations/*/server.json', { cwd: home }).map(
    (file) => JSON.parse(read(join(home, file))).pid
  );
  const mine = (pid: number) => Number.isSafeInteger(pid) && pid > 1 && commandOf(pid)?.includes(home);
  const children = [...servers, ...preparations].filter(mine);
  for (const pid of children) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
    }
  }
  const deadline = performance.now() + 10000;
  while (children.some(mine)) {
    assert.ok(performance.now() < deadline, 'temporary server still running');
    await delay(20);
  }
  rmSync(home, { recursive: true, force: true });
}

async function setup(t: TestContext) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'prevue-start-')));
  t.after(() => clean(home));
  const jdk = join(home, 'jdk');
  const java = join(jdk, 'bin/java');
  const servers = join(home, 'servers');
  const sdk = join(home, 'sdk');
  const platform = join(sdk, 'platforms/android-37');
  for (const dir of [servers, platform, join(jdk, 'bin')]) mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(platform, 'android.jar'), '');
  writeFileSync(java, '#!/bin/sh\nexec "$TEST_NODE" "$TEST_JAVA" "$0" "$@"\n', { mode: 0o755 });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: home,
    PREVUE_HOME: home,
    PREVUE_JDK: jdk,
    ANDROID_HOME: sdk,
    NO_OPEN: '1',
    TEST_NODE: process.execPath,
    TEST_JAVA: join(import.meta.dirname, 'fake-java.mts'),
  };
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  listener.close();
  assert.ok(address && typeof address !== 'string');
  const { port } = address;
  const options = { plugin, port };
  const input = { classpath: join(home, 'dump.json'), noOpen: true };
  writeFileSync(input.classpath, '{"schema":4}');
  function run(args: string[], code: number, cwd = home) {
    const result = spawnSync(process.execPath, args, { cwd, env, timeout: 20000, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, code, result.stderr + result.stdout);
    return JSON.parse(result.stdout.trim().split('\n').at(-1)!);
  }
  const pid = join(servers, `server-${port}.pid`);
  const log = join(servers, `server-${port}.log`);
  return { home, jdk, java, servers, env, port, options, input, run, pid, log };
}

test('a signed server survives start and answers another client on its recorded port', async (t) => {
  const { home, servers, port, options, input, run, pid } = await setup(t);
  const show = join(home, 'Fixture.kt');
  const launch = run(argv('start', { ...input, show }, options), 0);
  assert.deepEqual([launch.ok, launch.fresh, launch.exitCode, launch.asked], [true, true, 0, ['/show', show]]);
  const status = run(argv('status', {}, options), 0);
  assert.equal(status.pid, Number(read(pid)));
  assert.deepEqual(scan(servers, new Set([String(port)])), [[String(port), 'server']]);
  const state = execFileSync('ps', ['-p', String(status.pid), '-o', 'stat='], { encoding: 'utf8' });
  assert.match(state, /s/, 'server is the leader of its own session');
});

for (const action of ['stop', 'restart']) {
  test('an updated launcher can ' + action + ' a running server with only the legacy key', async (t) => {
    const { servers, port, options, input, run, pid } = await setup(t);
    const start = argv('start', input, options);
    assert.equal(run(start, 0).ok, true);
    const folder = selected(servers, port)!;
    const agent = join(folder, 'agent');
    const legacy = join(folder, 'cli');
    const key = read(agent);
    const viewer = read(join(folder, 'viewer'));
    const previous = Number(read(pid));
    renameSync(agent, legacy);
    assert.equal(run(argv('status', {}, options), 0).pid, previous);
    assert.equal(existsSync(agent), false);
    if (action === 'restart') {
      assert.equal((await request(servers, port, '/shutdown', 2, '{"restart":true}'))[1], '200');
      const deadline = performance.now() + 5000;
      while (commandOf(previous)) {
        assert.ok(performance.now() < deadline, 'previous server still running');
        await delay(20);
      }
      assert.equal(read(legacy), key);
      assert.equal(read(join(folder, 'restart')), 'restart');
      assert.equal(run(start, 0).ok, true);
      assert.equal(selected(servers, port), folder);
      assert.equal(read(agent), key);
      assert.equal(read(join(folder, 'viewer')), viewer);
      assert.equal(existsSync(legacy), false);
      assert.notEqual(run(argv('status', {}, options), 0).pid, previous);
    }
    assert.deepEqual(run(argv('stop', {}, options), 0).ports, [port]);
    assert.equal(existsSync(folder), false);
  });
}

test('a new start reports only its own failure and keeps the previous repository log', async (t) => {
  const { java, home, port, log, input, options, run } = await setup(t);
  const first = join(home, 'repo-a');
  const second = join(home, 'repo-b');
  mkdirSync(first);
  mkdirSync(second);
  const args = argv('start', input, options);
  writeFileSync(java, '#!/bin/sh\necho "$PWD"\necho "[prevue 1:00:00] 서버 실패: 앞 서버"\nexit 1\n');
  assert.match(run(args, 3, first).error, /서버 실패: 앞 서버/);
  writeFileSync(java, '#!/bin/sh\necho "$PWD"\necho "JVM refused the command" >&2\nexit 1\n');
  const failure = run(args, 3, second);
  assert.equal(failure.error, "The server didn't start — JVM refused the command");
  assert.equal(failure.log, log);
  assert.equal(read(log), second + '\nJVM refused the command\n');
  const archived = globSync(join(home, 'servers', `server-${port}.*.log`));
  assert.equal(archived.length, 1);
  assert.equal(read(archived[0]), first + '\n[prevue 1:00:00] 서버 실패: 앞 서버\n');
});

test('starting on a previously failed port retains three logs and leaves other ports intact', async (t) => {
  const { log, servers, port, run, input, options } = await setup(t);
  const other = String(port) + '1';
  for (const p of [port, other]) {
    for (let i = 1; i <= 4; i++) {
      const file = join(servers, `server-${p}.2026010${i}-000000.log`);
      writeFileSync(file, String(i));
      const age = Date.now() / 1000 - 100 * (5 - i);
      utimesSync(file, age, age);
    }
  }
  const previous = '[prevue 1:00:00] 서버 실패: 앞 서버\n';
  writeFileSync(log, previous);
  assert.equal(run(argv('start', input, options), 0).ok, true);
  assert.doesNotMatch(read(log), /서버 실패/);
  const archives = (p: number | string) =>
    globSync(join(servers, `server-${p}.*.log`))
      .map(read)
      .sort();
  assert.deepEqual(archives(port), ['3', '4', previous]);
  assert.deepEqual(archives(other), ['1', '2', '3', '4']);
});

test('missing and unsupported JDKs stop before the preparation viewer or server starts', async (t) => {
  const { home, jdk, env, run, input, options, pid } = await setup(t);
  const args = argv('start', input, options);
  env.PREVUE_JDK = join(home, 'absent');
  const missing = run(args, 3);
  assert.match(missing.tell, /PREVUE_JDK/);
  assert.equal(existsSync(pid), false);
  env.PREVUE_JDK = jdk;
  writeFileSync(join(jdk, 'release'), 'JAVA_VERSION="17.0.12"\n');
  const old = run(args, 3);
  assert.equal(old.jdkVersion, '17');
  assert.match(old.error, /Java 17/);
  assert.equal(existsSync(pid), false);
  for (const result of [missing, old]) {
    assert.equal(result.ok, false);
    assert.deepEqual(result.missing, ['jdk']);
    assert.ok(!('preparationViewer' in result));
  }
});

test('a live server recorded with a leading zero blocks another launch without being signalled', async (t) => {
  const { home, port, servers, run, input, env, options } = await setup(t);
  const original = '0' + port;
  const child = spawn(
    process.execPath,
    ['-e', 'setTimeout(() => {}, 30000)', '--', 'prevue.server.MainKt', '--port', original],
    { cwd: home }
  );
  const exit = once(child, 'exit');
  t.after(async () => {
    child.kill('SIGKILL');
    await exit;
  });
  await once(child, 'spawn');
  const pid = join(servers, `server-${original}.pid`);
  writeFileSync(pid, String(child.pid));
  const start = { command: 'start', arguments: input, port: original };
  const result = run([join(plugin, 'runtime/launcher/worker.js'), JSON.stringify(start)], 3);
  assert.equal(result.networkBlocked, true);
  env.PREVUE_PORT = original;
  for (const target of [{ plugin }, options]) {
    const answer = run(argv('start', input, target), 3);
    assert.equal(answer.networkBlocked, true);
    assert.equal(answer.port, port);
    assert.equal(answer.exitCode, 3);
  }
  assert.equal(existsSync(join(servers, `server-${port}.pid`)), false);
  assert.equal(Number(read(pid)), child.pid);
  assert.deepEqual(scan(servers), [[original, 'server']]);
});
