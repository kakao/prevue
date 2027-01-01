import assert from 'node:assert/strict';
import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { bindLauncher, runAgent, type Answer } from '@prevue/agent';
import * as runtime from '@prevue/launcher';
import { wait, stop } from '../../src/launcher/src/background.ts';
import { prepare } from '../../src/mcp/src/tools.ts';

const read = (path: string) => readFileSync(path, 'utf8');
function put(path: string, text = '') {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, { mode: 0o755 });
  return path;
}

test('approval, preparation, background work and module choices keep their full command responses', async t => {
  const tmp = mkdtempSync(join(tmpdir(), 'prevue-golden-'));
  const home = join(tmp, 'home');
  const repo = join(tmp, 'case/repo');
  const key = runtime.repoKey(repo);
  const file = put(join(repo, 'app/src/main/kotlin/Screen.kt'), 'package example\n@Preview fun CardPreview() {}');
  const record = join(home, '.prevue/projects', key, 'preparing.json');
  const setup = join(home, '.prevue/setup-preparing.json');
  const env = { HOME: home, PREVUE_HOME: join(home, '.prevue'), ANDROID_HOME: join(tmp, 'android'),
    JAVA_HOME: join(tmp, 'jdk'), PREVUE_JDK: join(tmp, 'jdk'), GRADLE_USER_HOME: join(tmp, 'gradle'),
    CODEX_SANDBOX_NETWORK_DISABLED: '0' };
  const saved = { ...process.env };
  Object.assign(process.env, env);
  t.after(async () => {
    for (const key of Object.keys(env)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    await stop([record]);
    rmSync(tmp, { recursive: true, force: true });
  });
  put(join(env.JAVA_HOME, 'bin/java'));
  put(join(env.ANDROID_HOME, 'platforms/android-37/android.jar'));
  put(join(repo, 'gradlew'), '#!/bin/sh\nexit 1\n');
  put(join(repo, 'settings.gradle.kts'), 'include(":app",":wear")');
  put(join(repo, 'app/build.gradle.kts'));
  put(join(repo, 'app/build/intermediates/classes/debug/A.class'));
  class LocalLauncher extends runtime.Launcher {
    override readonly dist = join(tmp, 'empty');
    override readonly checkout = '';
    constructor(call: Partial<runtime.Call>) {
      super(call);
      this.seats.choose = async () => '29981';
      this.seats.status = async () => '';
      this.seats.unreachable = async () => [];
      this.seats.checkedRequest = async () => ['', '000', 7];
    }
  }
  const create = bindLauncher({ ...runtime, Launcher: LocalLauncher, sandboxResponse: async () => undefined });
  const options = { cwd: repo, env };
  const check = (scenario: string, answer: Answer) => {
    const actual = JSON.stringify({ exit: answer.code, stdout: answer.data }, (k, value) => {
      if (k === 'elapsedSeconds') return '<s>';
      if (['gradleJdk', 'gradleJdkFrom'].includes(k) && value) return '<jdk>';
      return typeof value === 'string' ? value.replaceAll(key, '<key>').replaceAll(repo, '<tmp>/<case>/repo').replaceAll(tmp, '<tmp>') : value;
    });
    assert.deepEqual(JSON.parse(actual), JSON.parse(read(join(import.meta.dirname, 'golden', scenario + '.json'))), scenario);
  };
  check('doctor-approve', await runAgent('doctor', { file }, create, options));
  check('show-approve', await runAgent('show', { target: file }, create, options));
  check('warmup-choose-module', await runAgent('warmup', {}, create, options));
  const named = { target: 'CardPreview', project: repo, index: 2, params: { color: 'blue' }, lang: 'ko' };
  const ask = await runAgent('show', named, create, options);
  assert.partialDeepStrictEqual(ask.data, { nextCall: { tool: 'setup', arguments: { lang: 'ko' } },
    thenCall: { tool: 'warmup', arguments: { file, target: named.target, lang: 'ko' } } });
  const duplicate = put(join(repo, 'wear/Other.kt'), 'package watch\n@Preview fun CardPreview() {}');
  const many = await runAgent('show', named, create, options);
  assert.partialDeepStrictEqual(many.data, { outcome: 'Failed', exitCode: 1, candidates: [
    'example.ScreenKt.CardPreview', 'watch.OtherKt.CardPreview',
  ] });
  rmSync(duplicate);
  const missing = await runAgent('show', { ...named, target: 'Unknown' }, create, options);
  assert.partialDeepStrictEqual(missing.data, { outcome: 'Failed', exitCode: 1 });
  assert.equal(missing.data?.candidates, undefined);
  for (const [command, path] of [['warmup', record], ['setup', setup]]) {
    put(path, JSON.stringify({ command, pid: process.pid, started: Date.now() / 1000,
      log: join(dirname(path), command + '-background.log') }));
  }
  check('doctor-preparing', await runAgent('doctor', { file }, create, options));
  check('show-preparing', await runAgent('show', { target: file, timeout: 1 }, create, options));
  const preparing = await runAgent('show', { ...named, timeout: 1 }, create, options);
  assert.deepEqual(preparing.data?.nextCall, { tool: 'show', arguments: named });
  check('warmup-preparing', await runAgent('warmup', { file }, create, options));
  assert.equal((await runAgent('warmup', { file, background: true }, create, options)).data?.outcome, 'Preparing');
  assert.equal((await runAgent('setup', { background: true }, create, options)).data?.outcome, 'Preparing');
  rmSync(record);
  rmSync(setup);
  check('warmup-started', await runAgent('warmup', { file, background: true }, create, options));
  assert.equal(await wait(8, [record]), 0);
  assert.equal(JSON.parse(read(join(dirname(record), 'warmup-runs.jsonl')).trim().split('\n').at(-1)!).outcome, 'Failed');
  const after = await runAgent('doctor', { file }, create, options);
  assert.partialDeepStrictEqual(after.data, { lastRun: { command: 'warmup', outcome: 'Failed' } });
  assert.ok(after.data?.ask);
});

test('all golden follow-up calls are accepted by MCP with the original arguments', t => {
  const tmp = mkdtempSync(join(tmpdir(), 'prevue-next-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  mkdirSync(join(tmp, 'repo/app/src/main/kotlin'), { recursive: true });
  let seen = 0;
  for (const path of globSync(join(import.meta.dirname, 'golden/*.json'))) {
    const { stdout } = JSON.parse(read(path).replaceAll('<tmp>/<case>', tmp));
    for (const slot of [stdout.nextCall, stdout.thenCall].filter(Boolean)) {
      const args = { ...slot.arguments };
      if (slot.choose) args[slot.choose] = slot.options[0];
      const request = prepare(slot.tool, args);
      assert.partialDeepStrictEqual(request.given, args, basename(path));
      if (slot.tool !== 'setup') assert.ok(request.cwd.startsWith(tmp));
      seen++;
    }
  }
  assert.ok(seen >= 4);
});
