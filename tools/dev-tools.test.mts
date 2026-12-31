import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test, type TestContext } from 'node:test';
import { captions } from '../fixtures/pearl-demo/edit.mts';
import { board, holder, stale, up } from './viewer-up.mts';
import { Bench, options } from './nfr_bench.mts';
import { seeded } from './nfr_fixture.mts';
import { results } from './motion-probe.mts';
import { isResult, measure, row } from './mcp_call_limit.mts';
import { median, p90 } from './measure.mts';
function dir(t: TestContext) {
  const path = mkdtempSync(join(tmpdir(), 'dev-tools-'));
  t.after(() => rmSync(path, { force: true, recursive: true }));
  return path;
}
test('start uses both doctor paths even when nextCall is show', async () => {
  const calls: unknown[] = [];
  const viewer = 'http://127.0.0.1:8878/',
    classpath = '/tmp/feature pearl.json',
    resourcesClasspath = '/tmp/app resources.json';
  const queue = [
    {},
    { missing: ['server'], classpath, resourcesClasspath, nextCall: { tool: 'show', arguments: { target: board } } },
    {},
    { missing: [], viewer },
  ];
  assert.equal(
    await up(async (name, input) => {
      calls.push([name, input]);
      return { code: calls.length === 2 ? 1 : 0, log: '', text: '', data: queue.shift()! };
    }),
    viewer
  );
  assert.deepEqual(calls[2], [
    'start',
    { classpath, resourcesFrom: resourcesClasspath, show: board, noWatch: true, noOpen: true },
  ]);
});
test('only source newer than a known start makes a fixture stale', (t) => {
  const cwd = dir(t),
    project = join(cwd, 'pearl');
  function touch(file: string, time: number) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '');
    utimesSync(file, time, time);
  }
  touch(join(project, 'feature/pearl/src/main/kotlin/A.kt'), 1000);
  const check = () => stale('8878', project, cwd);
  assert.equal(check(), false);
  touch(join(cwd, 'servers/server-8878.pid'), 2000);
  assert.equal(check(), false);
  for (const path of ['feature/pearl/build/src/X.kt', '.kotlin/src/Y.kt', 'feature/pearl/build.gradle.kts'])
    touch(join(project, path), 3000);
  assert.equal(check(), false);
  touch(join(project, 'feature/pearl/src/main/kotlin/Growing.kt'), 3000);
  assert.equal(check(), true);
});
test('only a live process holds the lock', (t) => {
  const path = dir(t),
    lock = join(path, 'server-8878.lock');
  assert.equal(holder('8878', path), undefined);
  writeFileSync(lock, process.pid + '\n');
  assert.equal(holder('8878', path), process.pid);
  writeFileSync(lock, spawnSync(process.execPath, ['-e', '']).pid + '\n');
  assert.equal(holder('8878', path), undefined);
});
test('NFR resolves paths and refuses a failed switch before taking memory samples', async () => {
  const a = options(['--other', 'other.kt', '--values', 'values.xml', '--rounds', '1']);
  assert.equal(a.other, resolve('other.kt'));
  assert.equal(a.values, resolve('values.xml'));
  const b: Bench = Object.assign(Object.create(Bench.prototype), {
    a,
    request: async () => ({ code: 1, out: 'invalid target' }),
    get: () => assert.fail(),
  });
  await assert.rejects(b.memory(), /invalid target/);
  assert.equal(median([10, 1, 2, 5]), 3.5);
  assert.equal(p90([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 9);
  const rng = seeded(1);
  assert.equal(rng.random(), 0.13436424411240122);
  assert.equal(rng.choice([1, 2, 3, 4]), 1);
});
test('probe reads console, CDATA and encoded system-out only', () => {
  assert.deepEqual(
    results(
      'a MOTION_PROBE_JSON: {"ms":35}',
      '<system-out><![CDATA[MOTION_PROBE_JSON: {"a":"a&b"}]]></system-out><system-out>MOTION_PROBE_JSON: {&quot;b&quot;:2}</system-out><system-err>MOTION_PROBE_JSON: x</system-err>'
    ),
    [{ ms: 35 }, { a: 'a&b' }, { b: 2 }]
  );
});
test('captions are aligned to the first user prompt', () => {
  const log = [
    { type: 'user', timestamp: '2026-01-01T00:00:01Z', message: { content: 'go' } },
    {
      type: 'assistant',
      timestamp: '2026-01-01T00:00:03Z',
      message: {
        content: [
          { type: 'text', text: '**Done**. Next.' },
          { type: 'tool_use', name: 'Bash', input: { command: 'prevue show --device fold8 --folded' } },
        ],
      },
    },
  ];
  assert.deepEqual(captions(log.map((e) => JSON.stringify(e)).join('\n')), [
    { at: 13.7, kind: 'think', text: 'Done.' },
    { at: 13.7, kind: 'look', text: 'Checking Galaxy Z Fold8 · folded' },
  ]);
});
test('nap needs a matching request and a result before successful exit', () => {
  const start = { event: 'start', at: 100, seconds: 660 },
    end = { event: 'end', at: 760 };
  assert.deepEqual(measure([start, end], [99, 760.1], 660, 0), [660]);
  assert.deepEqual(measure([start, { event: 'cancel', at: 400 }], [400], 660, 0), [300, true]);
  for (const events of [[start], [start, end]]) assert.deepEqual(measure(events, [99, 400], 660, 0), [300, false]);
  assert.throws(() => measure([], [400], 660, 0));
  assert.throws(() => measure([start], [99], 660, 0));
  assert.throws(() => measure([start], [400], 6, 0));
  assert.throws(() => measure([start], [400], 660, 143));
  assert.equal(row('codex', '1', [660]), '| codex | 1 | 660초 통과 | - |');
  assert.equal(row('codex', '1', [300.04, true]), '| codex | 1 | 300.0초에 끊김 | 받음 |');
  assert.equal(row('codex', '1', [1800, false]), '| codex | 1 | 1800.0초에 끊김 | 없음 |');
});
test('only finished tool calls count', () => {
  const item = { type: 'mcp_tool_call', server: 'nap' };
  assert.ok(isResult('claude', JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result' }] } })));
  assert.ok(!isResult('claude', JSON.stringify({ type: 'user', message: { content: 'text' } })));
  assert.ok(isResult('codex', JSON.stringify({ type: 'item.completed', item })));
  assert.ok(!isResult('codex', JSON.stringify({ type: 'item.started', item })));
  assert.ok(!isResult('codex', 'not json'));
  for (const tool_name of ['mcp_nap_nap_nap', 'call_mcp_tool'])
    for (const state of ['ACTIVE', 'ERROR'])
      assert.equal(isResult('agy', JSON.stringify({ step_update: { tool_name, state } })), state === 'ERROR');
});
test('cancelled nap never replies, a concurrent shorter nap still replies', { timeout: 5000 }, async (t) => {
  const log = join(dir(t), 'events');
  const child = spawn(process.execPath, [join(import.meta.dirname, 'mcp_call_limit.mts'), '--serve', log]);
  t.after(() => {
    child.kill();
  });
  const send = (msg: object) => child.stdin.write(JSON.stringify(msg) + '\n');
  const call = (id: number, seconds: number) =>
    send({ id, method: 'tools/call', params: { name: 'nap', arguments: { seconds } } });
  const done = once(child, 'close');
  call(1, 60);
  send({ method: 'notifications/cancelled', params: { requestId: 1 } });
  call(2, 0.01);
  const [reply] = await once(child.stdout, 'data');
  child.stdin.end();
  assert.equal((await done)[0], 0);
  assert.equal(JSON.parse(reply).id, 2);
  assert.deepEqual(
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l).event),
    ['start', 'cancel', 'start', 'end']
  );
});
test('measurement help never starts a run', () => {
  for (const [tool, cmd, option] of [
    ['edit_latency', 'agent', '--rounds'],
    ['android_cli_latency', 'target', '--tools'],
    ['nfr_bench', '', '--skip'],
  ]) {
    const result = spawnSync(
      process.execPath,
      [join(import.meta.dirname, tool + '.mts'), ...[cmd].filter(Boolean), '--help'],
      { encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes(option));
  }
});
test('board timeout limits the child and leaves the product default intact', async (t) => {
  const { Check } = await import('./board-check.mts');
  const b: InstanceType<typeof Check> = Object.assign(Object.create(Check.prototype), {
    file: 'sample.kt',
    offset: () => 0,
    request: async (...args: unknown[]) => {
      assert.deepEqual(args, ['wait', { files: ['sample.kt'] }, 90]);
      return { code: 1, out: 'failed' };
    },
  });
  await assert.rejects(b.board(), /wait 실패/);
  const { serverPid } = await import('./nfr_fixture.mts');
  const file = join(dir(t), 'server');
  writeFileSync(file + '.pid', '321\n');
  assert.equal(serverPid(file + '.log'), '321');
  rmSync(file + '.pid');
  assert.equal(serverPid(file + '.log'), null);
});
test('cancelling a limit measurement reaps its command and removes its workspace', { timeout: 15000 }, async (t) => {
  const { existsSync, readdirSync } = await import('node:fs');
  const { setTimeout: pause } = await import('node:timers/promises');
  const folder = dir(t),
    marker = join(folder, 'started');
  writeFileSync(join(folder, 'codex'), '#!/bin/sh\necho $$ > "$MARKER"\nexec sleep 60\n', { mode: 0o755 });
  const cmd = spawn(process.execPath, [join(import.meta.dirname, 'mcp_call_limit.mts'), '--agent', 'codex'], {
    env: { ...process.env, TMPDIR: folder, PATH: folder + ':' + process.env.PATH, MARKER: marker },
  });
  t.after(() => {
    cmd.kill();
  });
  const done = once(cmd, 'close');
  for (let i = 0; i < 200 && !existsSync(marker); i++) await pause(25);
  const pid = Number(readFileSync(marker, 'utf8'));
  assert.ok(pid > 0);
  cmd.kill('SIGINT');
  assert.equal((await done)[0], 130);
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  assert.ok(!readdirSync(folder).some((name) => name.startsWith('mcp-call-limit-')));
});
test('interrupting an agent request closes its detached process group', { timeout: 15000 }, async (t) => {
  const { existsSync } = await import('node:fs');
  const { setTimeout: pause } = await import('node:timers/promises');
  const folder = dir(t),
    marker = join(folder, 'started');
  writeFileSync(join(folder, 'claude'), '#!/bin/sh\nread -r request\necho $$ > "$MARKER"\nexec sleep 60\n', {
    mode: 0o755,
  });
  const source = `
 import {runMeasurement} from './measure.mts';
 import {Agent} from './edit-latency/agent.mts';
 await runMeasurement(async()=>{
  const agent=new Agent('test','unused',process.env,process.env.TMPDIR);
  try{await agent.ask('test')}finally{await agent.close()}
 });
 `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', source], {
    cwd: import.meta.dirname,
    env: { ...process.env, TMPDIR: folder, PATH: folder + ':' + process.env.PATH, MARKER: marker },
  });
  t.after(() => {
    child.kill();
  });
  const done = once(child, 'close');
  for (let i = 0; i < 200 && !existsSync(marker); i++) await pause(25);
  const pid = Number(readFileSync(marker, 'utf8'));
  assert.ok(pid > 0);
  child.kill('SIGTERM');
  assert.equal((await done)[0], 143);
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
});
test('cancellation during browser startup waits for the profile to be removed', { timeout: 15000 }, async (t) => {
  const { existsSync } = await import('node:fs');
  const { setTimeout: pause } = await import('node:timers/promises');
  const folder = dir(t),
    marker = join(folder, 'starting'),
    chrome = join(folder, 'chrome');
  writeFileSync(
    chrome,
    `#!/bin/sh
for arg do
 case "$arg" in --user-data-dir=*) printf '%s\\n' "\${arg#--user-data-dir=}" > "$MARKER";; esac
done
while [ ! -e "$MARKER.done" ]; do sleep 0.02; done
exit 1
`,
    { mode: 0o755 }
  );
  const source = `
 import {runMeasurement} from './measure.mts';
 import {Watch} from './edit-latency/runtime.mts';
 await runMeasurement(async()=>{const watch=await Watch.open();await watch.close()});
 `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', source], {
    cwd: import.meta.dirname,
    env: { ...process.env, TMPDIR: folder, CHROME: chrome, EDIT_LATENCY_HOME: folder, MARKER: marker },
  });
  t.after(() => {
    child.kill();
  });
  const done = once(child, 'close');
  for (let i = 0; i < 200 && !existsSync(marker); i++) await pause(25);
  const profile = readFileSync(marker, 'utf8').trim();
  assert.ok(existsSync(profile));
  child.kill('SIGINT');
  await pause(100);
  writeFileSync(marker + '.done', '');
  assert.equal((await done)[0], 130);
  assert.equal(existsSync(profile), false);
});
