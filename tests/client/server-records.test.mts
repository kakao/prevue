import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  utimesSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { fixture } from './fixture-server.mts';
import { bootTime, commandOf, ours, portsOf, scan, signal0, state } from '../../src/launcher/src/records.ts';
import { request, session, write } from '../../src/launcher/src/auth.ts';
import { Seats } from '../../src/launcher/src/seats.ts';
import { Server } from '../../src/launcher/src/server.ts';
import { repoKey } from '../../src/launcher/src/common.ts';

const run = promisify(execFile);
const repo = resolve(import.meta.dirname, '../..');
function sandbox(t: TestContext) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'prevue-records-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}
function env(home: string) {
  return { ...process.env, HOME: home, PREVUE_HOME: home, PREVUE_PORT: '', NO_OPEN: '1' };
}

test('PID, port, boot clock, permissions and process identity must agree before cleanup', (t) => {
  const home = sandbox(t);
  const boot = bootTime()!;
  assert.ok(boot > 0 && boot <= Date.now() / 1000);
  if (process.platform === 'linux') {
    assert.equal(boot, Number(/^btime (\d+)/m.exec(fs.readFileSync('/proc/stat', 'utf8'))![1]));
    assert.equal(commandOf(process.pid), fs.readFileSync('/proc/self/cmdline', 'utf8').replaceAll('\0', ' '));
  }
  if (process.platform === 'darwin') {
    const result = execFileSync('sysctl', ['-n', 'kern.boottime'], { encoding: 'utf8' });
    const epoch = Number(/sec = (\d+)/.exec(result)![1]) + Number(/usec = (\d+)/.exec(result)![1]) / 1e6;
    assert.ok(Math.abs(boot - epoch) <= 1);
  }
  assert.ok(commandOf(process.pid)?.includes('node'));
  const cmd = 'java prevue.server.MainKt --port 09101';
  for (const other of [
    'x' + cmd.slice(5),
    cmd + '0',
    cmd.replace('--port', '--ports'),
    cmd.replace('MainKt', 'MainKtX'),
  ])
    assert.equal(ours(other, 9101), false);
  for (const text of ['', '-1', '0', 'abc', '9999999999999']) assert.equal(state(text, 9101, 0, boot), 'gone');
  for (const [mtime, expected] of [
    [1, 'stale'],
    [50, 'unknown'],
    [100, 'unknown'],
  ] as const) {
    assert.equal(
      state(
        '42',
        9101,
        mtime,
        100,
        () => 'eperm',
        () => undefined,
      ),
      expected,
    );
  }
  assert.equal(
    state(
      '42',
      9101,
      1,
      100,
      () => 'ok',
      () => cmd,
    ),
    'server',
  );
  assert.equal(
    state(
      '42',
      9101,
      1,
      100,
      () => 'ok',
      () => '',
    ),
    'gone',
  );
  const replies = ['ok', 'esrch'];
  assert.equal(
    state(
      '42',
      9101,
      100,
      100,
      () => replies.shift()!,
      () => undefined,
    ),
    'gone',
  );
  for (const name of [
    'recent-repo',
    'server-8.pid.gone',
    'server-9.log',
    'server-x.pid',
    'server-0001.pid',
    'server-2.pid',
  ])
    writeFileSync(join(home, name), '0');
  utimesSync(join(home, 'server-0001.pid'), 0, 0);
  assert.deepEqual(portsOf(home), ['0001', '2']);
  assert.deepEqual(scan(home), []);
  assert.equal(portsOf(home).length, 2);
  scan(home, undefined, true);
  assert.deepEqual(portsOf(home), ['2']);
  assert.ok(existsSync(join(home, 'server-9.log')));
});

test('sweeping an old PID restores a racing writer and never replaces a newer record', (t) => {
  const home = sandbox(t);
  const path = join(home, 'server-501.pid');
  const rename = fs.renameSync;
  let newer = false;
  const mock = t.mock.method(fs, 'renameSync', (from: string, to: string) => {
    assert.equal(from, path);
    writeFileSync(path, 'fresh');
    rename(from, to);
    if (newer) writeFileSync(path, 'newest');
  });
  syncBuiltinESMExports();
  try {
    for (newer of [false, true]) {
      writeFileSync(path, '0');
      utimesSync(path, 0, 0);
      scan(home, new Set(['501']), true, 1000);
      assert.equal(fs.readFileSync(path, 'utf8'), newer ? 'newest' : 'fresh');
      assert.deepEqual(fs.readdirSync(home), ['server-501.pid']);
    }
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
});

for (const layout of ['current', 'runtime', 'cli'])
  test('worktree cleanup only stops source and baked servers, twice · ' + layout, { timeout: 65000 }, async (t) => {
    const home = sandbox(t);
    const root = join(home, 'my checkout');
    const baked = join(root, 'build/plugin');
    for (const path of [
      'src/mcp/bin',
      'src/launcher',
      'src/clients/agent',
      'src/clients/sdk',
      'src/contract',
      'tools/dev_client.mts',
      'tools/stop-worktree.mts',
      'tools/stop-worktree.py',
    ]) {
      cpSync(join(repo, path), join(root, path), {
        recursive: true,
        filter: (path) =>
          (!path.endsWith('node_modules') && !path.endsWith('.py')) || path.endsWith('stop-worktree.py'),
      });
    }
    mkdirSync(join(root, 'node_modules/@prevue'), { recursive: true });
    for (const name of ['clients/agent', 'clients/sdk', 'launcher'])
      symlinkSync(join(root, 'src', name), join(root, 'node_modules/@prevue', name.split('/').at(-1)!));
    if (layout === 'current') {
      await run(process.execPath, [join(repo, 'tools/bundle-client.mjs'), join(baked, 'runtime')]);
      cpSync(join(repo, 'src/contract'), join(baked, 'runtime/contract'), { recursive: true });
    } else {
      mkdirSync(join(baked, layout, 'launcher'), { recursive: true });
      writeFileSync(join(baked, layout, 'launcher/locations.py'), '');
    }
    const mine = await fixture(t, { home, root: join(root, 'plugin') });
    const demo = await fixture(t, { home, root: baked });
    const other = await fixture(t, { home, root: join(home, 'other/plugin') });
    const directory = join(home, 'servers');
    for (const { port, child } of [mine, demo, other]) {
      assert.ok(ours(commandOf(child.pid!)!, port));
      assert.equal((await request(directory, port, '/status', 3))[1], '200');
    }
    for (const expected of [1, 0]) {
      const { stdout } = await run(join(root, 'tools/stop-worktree.py'), [], {
        cwd: home,
        env: { ...env(home), PREVUE_PORT: String(other.port) },
        timeout: 30000,
      });
      assert.deepEqual(
        stdout
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line).stopped),
        [expected, expected],
      );
      for (const target of [mine, demo]) {
        assert.equal(signal0(target.child.pid!), 'esrch');
        await target.exit;
      }
      assert.equal(signal0(other.child.pid!), 'ok');
      assert.equal((await request(directory, other.port, '/status', 3))[1], '200');
    }
  });

test('previous installations can be stopped by project, never by another worktree, without sending private requests', async (t) => {
  const home = sandbox(t);
  const repoPath = join(home, 'mine app');
  mkdirSync(repoPath);
  writeFileSync(join(repoPath, 'gradlew'), '', { mode: 0o755 });
  const key = repoKey(repoPath);
  const options = { home, root: '/previous/plugin' };
  const mine = await fixture(t, { ...options, previous: key });
  const kept = await fixture(t, { ...options, previous: 'another' });
  const unknown = await fixture(t, { ...options, previous: 'unrelated', unknown: true });
  const seats = new Seats('/current/plugin', home, 20000);
  assert.equal(seats.unauthenticated().length, 2);
  assert.deepEqual(await seats.unreachable(new Set([String(mine.port)])), []);
  const folder = session(seats.directory, mine.port, '[]');
  assert.equal(seats.unauthenticated().length, 1);
  assert.deepEqual(await seats.unreachable(new Set([String(mine.port)])), [String(mine.port)]);
  await assert.rejects(seats.choose(key), /authenticate/);
  write(join(folder, 'owner'), '9999999999');
  write(join(folder, 'respawn'), '');
  assert.equal(seats.unauthenticated().length, 1);
  rmSync(join(folder, 'respawn'));
  assert.equal(seats.unauthenticated().length, 2);
  const stop = async (input: object) =>
    JSON.parse(
      (
        await run(process.execPath, [join(repo, 'tools/dev_client.mts'), JSON.stringify(['stop', input, {}])], {
          cwd: home,
          env: env(home),
          timeout: 15000,
        })
      ).stdout,
    );
  assert.deepEqual((await stop({ project: repoPath })).ports, [mine.port]);
  assert.equal(signal0(mine.child.pid!), 'esrch');
  assert.equal((await stop({ mine: true })).stopped, 0);
  assert.equal(signal0(kept.child.pid!), 'ok');
  assert.deepEqual((await stop({ all: true })).servers, [{ port: kept.port, repo: 'another' }]);
  assert.equal(signal0(unknown.child.pid!), 'ok');
  for (const target of [mine, kept, unknown])
    assert.equal(existsSync(join(seats.directory, 'unexpected-' + target.port)), false);
});

test('unconfirmed exit is a failed stop and retains the session for recovery', async (t) => {
  const home = sandbox(t);
  const { child, port } = await fixture(t, { home, root: repo });
  const previous = process.env.PREVUE_HOME;
  process.env.PREVUE_HOME = home;
  const signals: string[] = [];
  const kill = t.mock.method(process, 'kill', (pid: number, signal: NodeJS.Signals | 0) => {
    assert.equal(pid, child.pid);
    if (signal) signals.push(signal);
    return true;
  });
  try {
    const server = new Server();
    t.mock.method(server, 'awaitExit', async () => false);
    const [result, code] = await server.stop({}, String(port), '');
    assert.equal(code, 1);
    assert.ok(typeof result !== 'string');
    assert.deepEqual(result.failed, [port]);
    assert.deepEqual(signals, ['SIGTERM', 'SIGKILL']);
    assert.equal((await request(server.seats.directory, port, '/status', 3))[1], '200');
  } finally {
    kill.mock.restore();
    if (previous === undefined) delete process.env.PREVUE_HOME;
    else process.env.PREVUE_HOME = previous;
  }
});

test('shutdown failure escalates to KILL only inside the execution home', async (t) => {
  const home = sandbox(t),
    other = sandbox(t);
  const target = await fixture(t, { home, root: repo, ignoreTerm: true });
  const kept = await fixture(t, { home: other, root: repo });
  const { stdout } = await run(
    process.execPath,
    [join(repo, 'tools/dev_client.mts'), JSON.stringify(['stop', { all: true }, {}])],
    { cwd: home, env: env(home), timeout: 20000 },
  );
  assert.equal(JSON.parse(stdout).stopped, 1);
  assert.equal((await target.exit)[1], 'SIGKILL');
  assert.equal(signal0(kept.child.pid!), 'ok');
});
