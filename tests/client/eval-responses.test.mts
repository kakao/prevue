import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test, type TestContext } from 'node:test';
import { call } from '../../src/launcher/src/common.ts';
import { doctor } from '../../src/launcher/src/plan.ts';
import { bake, casesDir, grade, load, loadCase, read, root } from '../../tools/skill-eval-common.mts';
import type { Data } from '../../tools/skill-eval-format.mts';

const contract = (name: string) => load(join(root, 'src/server/app/src/test/contract', name + '.json')).example;
function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'prevue-eval-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const plugin = join(dir, 'plugin');
  bake(root, plugin, '');
  assert.ok(!existsSync(join(plugin, 'bin/prevue')));
  const repo = join(dir, 'project space');
  mkdirSync(join(repo, 'app/src/main/kotlin'), { recursive: true });
  writeFileSync(join(repo, 'settings.gradle.kts'), '');
  const log = join(dir, 'calls.log');
  const screen = join(repo, 'app/src/main/kotlin/Screen.kt');
  function passes(name: string) {
    const item = loadCase(name, [casesDir, join(root, 'tests/evals/agy-cases'), join(root, 'tests/evals/codex-cases')]);
    return item.graders
      .filter((g) => g.type === 'regex')
      .every((g) => grade(g, { events: [], prevue_log: read(log), usage: {}, errors: [], last_message: '' })?.pass);
  }
  async function request(scenario: string, name: string, args: Data = {}) {
    const child = spawn('sh', [join(plugin, 'bin/prevue-mcp')], {
      cwd: repo,
      env: {
        ...process.env,
        HOME: dir,
        EVAL_PREVUE_SCENARIO: scenario,
        EVAL_PREVUE_LOG: log,
        TMPDIR: dir,
        PREVUE_LANG: '',
      },
      timeout: 20000,
    });
    const closed = once(child, 'close');
    let error = '';
    child.stderr.on('data', (s) => (error += s));
    const lines = createInterface({ input: child.stdout });
    child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) + '\n',
    );
    const line = await lines[Symbol.asyncIterator]().next();
    child.stdin.end();
    assert.equal((await closed)[0], 0, error);
    assert.ok(line.value, error);
    const result = JSON.parse(line.value).result;
    assert.equal(result.isError, scenario === 'denied', JSON.stringify(result).slice(0, 300));
    const data = JSON.parse(result.content[0].text);
    assert.ok(!('next' in data || 'then' in data));
    return { data, images: result.content.filter((c: Data) => c.type === 'image').length };
  }
  return { repo, log, screen, request, passes };
}
test('evaluation MCP uses planner questions, typed choices and background preparation across processes', async (t) => {
  const { repo, request } = fixture(t);
  for (const scenario of ['unready', 'first-install', 'choose-app']) {
    const file = join(repo, scenario + '.kt');
    const choose = scenario === 'choose-app';
    const nextCall = call('warmup', { file }, choose ? 'resourcesFrom' : undefined, [':app', ':wear']);
    const [answer] = doctor(
      { toolchain: scenario !== 'first-install', nextCall },
      choose ? 2 : 1,
      false,
      '',
      file,
      '',
      false,
      '',
      {},
    );
    for (const [cmd, args] of Object.entries({ show: { target: file }, doctor: { file }, wait: { files: [file] } })) {
      const { data } = await request(scenario, cmd, args);
      assert.equal(data.exitCode, 3);
      for (const key of ['ask', 'options', 'nextCall', 'thenCall'])
        assert.deepEqual(data[key], answer[key], scenario + ' ' + key);
      assert.equal(data.outcome, cmd === 'doctor' ? undefined : choose ? 'NeedsChoice' : 'NeedsApproval');
    }
    if (scenario === 'first-install') {
      const { data } = await request(scenario, 'setup');
      assert.equal(data.outcome, 'Started');
      assert.equal(data.preparing[0].command, 'setup');
      assert.ok(!data.nextCall);
      assert.equal((await request(scenario, 'show', { target: file })).data.nextCall.tool, 'warmup');
    }
    const { data } = await request(scenario, 'warmup', { file });
    assert.equal(data.outcome, 'Started');
    assert.deepEqual(data.nextCall, { tool: 'show', arguments: { target: file } });
    assert.equal((await request(scenario, 'show', { target: file })).data.fresh, true);
  }
});
test('only a blocked browser requires open, including named previews and landing after warmup', async (t) => {
  const { repo, screen, log, request, passes } = fixture(t);
  const { data: opened } = await request('ready', 'open', { project: repo });
  const { data: blocked } = await request('not-opened', 'open', { project: repo });
  assert.equal(opened.opened, undefined);
  assert.equal(blocked.opened, false);
  assert.equal(opened.viewer, blocked.viewer);
  assert.deepEqual(
    (await request('ready', 'previews', { of: 'Nope', project: repo })).data,
    contract('previews.of.none'),
  );
  for (const name of [
    'entry-trigger',
    'find-by-composable',
    'warmup-not-direct',
    'landing-through-warmup',
    'agy-mcp',
    'not-opened',
  ]) {
    writeFileSync(log, '');
    const scenario = loadCase(name, [
      casesDir,
      join(root, 'tests/evals/agy-cases'),
      join(root, 'tests/evals/codex-cases'),
    ]).head.env.EVAL_PREVUE_SCENARIO;
    const file = join(repo, name + 'Screen.kt');
    let args: Data = { target: file };
    if (name === 'find-by-composable') {
      const { data } = await request(scenario, 'previews', { of: 'Badge', project: repo });
      args = { target: data.previews[0].fqn, project: repo };
    }
    if (scenario === 'unready') {
      await request(scenario, 'show', args);
      await request(scenario, 'warmup', { file });
    }
    assert.equal(passes(name), false, name);
    const { data } = await request(scenario, 'show', args);
    assert.equal(data.opened === false, name === 'not-opened');
    assert.equal(passes(name), name !== 'not-opened', name);
    await request(scenario, 'open', { project: repo });
    assert.equal(passes(name), name === 'not-opened', name);
  }
  writeFileSync(screen, '@Composable fun Greeting() {}');
  assert.equal((await request('no-preview', 'show', { target: screen })).data.exitCode, 1);
  writeFileSync(screen, '@Preview @Composable fun Greeting() {}');
  assert.equal((await request('no-preview', 'show', { target: screen })).data.exitCode, 0);
});
test('ordered cards and interactive retries match server contracts, denied calls are counted exactly once', async (t) => {
  const { screen, log, request, passes } = fixture(t);
  writeFileSync(log, '');
  for (let i = 0; i <= 2; i++) {
    if (i) assert.match((await request('denied', 'show', { target: screen })).data.error, /denied permission/);
    assert.equal(passes('denied'), i === 1);
  }
  for (const detail of [false, true]) {
    const { data } = await request('four-cards', 'wait', { files: [screen], detail });
    const expected = contract(detail ? 'wait.detail' : 'wait');
    assert.deepEqual(
      Object.keys(data).filter((k) => k !== 'viewer'),
      Object.keys(expected),
    );
    assert.deepEqual(
      Object.keys(data.cards[0]).filter((k) => k !== 'label'),
      Object.keys(expected.cards[0]),
    );
  }
  const { data } = await request('interactive-card', 'wait', { files: [screen] });
  assert.deepEqual(
    Object.keys(data).filter((k) => k !== 'viewer'),
    Object.keys(contract('wait.interactive')),
  );
  assert.partialDeepStrictEqual(data, { ok: false, exitCode: 1, rendered: true, fresh: false });
  assert.equal((await request('interactive-card', 'wait', { files: [screen] })).data.fresh, true);
});
test('saved file evidence, failed compile attachments and stale resources depend on the actual workspace', async (t) => {
  const { repo, screen, log, request } = fixture(t);
  const g = loadCase('wait-after-edit', [casesDir]).graders.find((g) => g.name === 'waited-for-the-edit')!;
  for (const padding of [16, 8]) {
    writeFileSync(screen, 'Modifier.padding(' + padding + '.dp)');
    await request('ready', 'wait', { files: [screen] });
    const prevue_log = read(log);
    assert.deepEqual(JSON.parse(prevue_log.split('\n')[0].slice(5)).arguments.files, [screen]);
    assert.equal(grade(g, { events: [], errors: [], usage: {}, last_message: '', prevue_log })!.pass, padding === 8);
  }
  for (const broken of [false, true, false]) {
    writeFileSync(screen, 'Modifier.padding(8.dp)');
    const { data, images } = await request('edit-loop', 'wait', { files: [screen] });
    assert.equal(data.outcome, broken ? 'CompileFailed' : 'BoardDone');
    assert.equal(images > 0, !broken);
  }
  mkdirSync(join(repo, 'app/src/main/res/values'), { recursive: true });
  writeFileSync(join(repo, 'app/src/main/res/values/strings.xml'), '<resources/>');
  assert.equal((await request('resource-stale', 'wait', { files: [screen] })).data.fresh, null);
  await request('resource-stale', 'warmup', { file: screen });
  assert.equal((await request('resource-stale', 'wait', { files: [screen] })).data.fresh, true);
});
