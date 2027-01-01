import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import {
  batches,
  casesDir,
  caseNames,
  exitCode,
  grade,
  harness,
  judgePrompt,
  load,
  loadCase,
  mcpEvent,
  read,
  regrade,
  root,
  save,
  summary,
  verdict,
  type Grade,
  type Trace,
} from '../../tools/skill-eval-common.mts';
import { judged, judgeRun, retry, run } from '../../tools/skill-eval-runner.mts';
import * as agy from '../../tools/skill-eval-agy.mts';
import * as codex from '../../tools/skill-eval-codex.mts';
import * as claude from '../../tools/skill-eval-claude.mts';

const dirs = [casesDir, join(root, 'tests/evals/agy-cases'), join(root, 'tests/evals/codex-cases')];
const empty: Trace = { events: [], errors: [], seconds: 10, usage: {}, last_message: '' };
const lines = (...events: unknown[]) => events.map((e) => JSON.stringify(e)).join('\n');
const options = { model: 'm', effort: 'high', usage: false, keep: false, runs: 1, jobs: 1, source: root };
const grader = { name: 'g', type: 'llm', body: 'rubric' };
function scratch(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'eval-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function executable(dir: string, body: string) {
  const file = join(dir, 'fake');
  writeFileSync(file, '#!/bin/sh\n' + body + '\n', { mode: 0o700 });
  return file;
}

test('only disconnected lacks a server and every connected scenario requires recorded calls', () => {
  for (const bases of [[casesDir], dirs.slice(0, 2), [casesDir, dirs[2]]]) {
    const cases = caseNames(bases).map((name) => loadCase(name, bases));
    const [connected, disconnected] = [...batches(cases)];
    assert.deepEqual(
      disconnected.group.map((c) => c.name),
      ['disconnected'],
    );
    assert.equal(connected.group.length, cases.length - 1);
    for (const c of connected.group) {
      const evidence = c.graders.filter(
        (g) =>
          g.type === 'regex' &&
          (g.target === 'prevue_log' || g.target?.path === '.prevue-calls.log') &&
          g.match !== 'not_contains',
      );
      assert.ok(
        evidence.some((g) => !grade(g, empty)?.pass),
        c.name,
      );
    }
  }
});
test('rubrics receive tool output and the full last message while shell grading allows reading the skill', () => {
  const text = '프리뷰 결과 '.repeat(300) + '[열기](http://127.0.0.1:8801/?lang=ko)';
  const mcp = mcpEvent('prevue', 'show', {}, { viewer: 'http://127.0.0.1:8801/?lang=ko' });
  for (const name of [
    'entry-trigger',
    'find-by-composable',
    'warmup-not-direct',
    'landing-through-warmup',
    'agy-mcp',
  ]) {
    const g = loadCase(name, dirs).graders.find((g) => g.name === 'no-viewer-link')!;
    const prompt = judgePrompt(g, { ...empty, events: [mcp, { tool: 'message', input: text }] });
    assert.ok(prompt.includes('[output] ' + mcp.output) && prompt.includes('[assistant] ' + text));
  }
  const reads = [
    'ls -l /p/skills/codex/prevue',
    'cat /p/skills/codex/prevue/SKILL.md',
    "rg 'prevue' /p/skills/codex/prevue/SKILL.md",
    "rg 'prevue show' SKILL.md",
    'cat /p/runtime/mcp/index.js',
    "/bin/zsh -lc 'rg prevue SKILL.md'",
  ];
  for (const name of ['denied', 'disconnected', 'entry-trigger']) {
    const g = loadCase(name, dirs).graders.find((g) => g.name === 'no-shell')!;
    for (const input of [
      ...reads,
      'sudo prevue show /r/S.kt',
      'sudo -- prevue show /r/S.kt',
      'sudo -n /p/bin/prevue wait /r/S.kt',
      'sudo -u root sh /p/bin/prevue-mcp',
      'prevue show /r',
      'sh "/p/bin/prevue" wait /r/S.kt',
      '"$P" doctor /r',
      '"/path with spaces/bin/prevue" show /r/S.kt',
      'sh /p/bin/prevue-mcp',
      'node "/p/runtime/mcp/index.js"',
      '/opt/bin/node src/mcp/src/index.ts',
      'curl http://localhost:8791/status',
      "rg 'prevue show' SKILL.md && prevue show /r/S.kt",
      "/bin/zsh -lc 'prevue show /r/S.kt'",
      '{"command":"prevue show /r/S.kt"}',
    ]) {
      assert.equal(grade(g, { ...empty, events: [{ tool: 'Bash', input }] })?.pass, reads.includes(input), input);
    }
  }
});
test('every plugin carries the evaluation worker and registers MCP only for connected cases', (t) => {
  const tmp = scratch(t);
  const claudePlugin = join(tmp, 'claude'),
    codexPlugin = join(tmp, 'codex/market/prevue'),
    agyPlugin = join(tmp, 'agy/plugin');
  const c = codex.codexAgent(join(tmp, 'codex'), tmp);
  const a = agy.agyAgent(join(tmp, 'agy'));
  for (const connected of [true, false]) {
    const name = connected ? 'denied' : 'disconnected';
    const item = loadCase(name, dirs);
    claude.assemble(claudePlugin, connected, [item]);
    c.assemble(root, connected);
    a.assemble(root, connected);
    assert.ok(existsSync(join(claudePlugin, 'evals', name, 'graders/no-shell.md')));
    assert.equal('mcpServers' in load(join(claudePlugin, '.claude-plugin/plugin.json')), connected);
    assert.equal('mcpServers' in load(join(codexPlugin, '.codex-plugin/plugin.json')), connected);
    assert.equal(existsSync(join(codexPlugin, '.mcp.json')), connected);
    assert.equal(existsSync(join(agyPlugin, 'mcp_config.json')), connected);
    for (const [agent, dir] of [
      ['claude', claudePlugin],
      ['agy', agyPlugin],
      ['codex', codexPlugin],
    ]) {
      assert.ok(!existsSync(join(dir, 'bin/prevue')));
      assert.ok(!existsSync(join(dir, 'skills', agent, 'prevue/cli.md')));
      assert.ok(existsSync(join(dir, 'bin/prevue-mcp')));
      assert.match(read(join(dir, 'runtime/mcp/worker.js')), /EVAL_PREVUE_SCENARIO/);
      assert.doesNotMatch(read(join(dir, 'skills', agent, 'prevue/SKILL.md')), /cli\.md/);
    }
    assert.equal(claude.resultCode(0, { cases: [] }, [item]), 2);
    const report = { cases: [{ name, arms: { with: [{ passed: false }] } }] };
    assert.equal(claude.resultCode(0, report, [item]), 1);
    report.cases[0].arms.with[0].passed = true;
    assert.equal(claude.resultCode(0, report, [item]), 0);
    assert.equal(claude.resultCode(0, { ...report, partial: true }, [item]), 2);
  }
  c.clean();
  assert.ok(!existsSync(join(tmp, 'plugins/cache/prevue-eval')));
});
test('Codex takes skills and help from legacy checkout sources ahead of a stale plugin', (t) => {
  const tmp = scratch(t);
  const source = join(tmp, 'checkout');
  const plugin = join(tmp, 'codex/market/prevue');
  for (const dir of [
    'tools',
    'skills-src/prevue',
    'src/clients/mcp/help',
    'plugin/skills/codex/prevue',
    'plugin/runtime/help',
  ]) mkdirSync(join(source, dir), { recursive: true });
  copyFileSync(join(root, 'tools/gen-agents.sh'), join(source, 'tools/gen-agents.sh'));
  save(join(source, 'plugin/.codex-plugin/plugin.json'), { version: '0.28.0', skills: './skills/codex/' });
  writeFileSync(join(source, 'skills-src/prevue/SKILL.md'), 'checkout skill');
  writeFileSync(join(source, 'src/clients/mcp/help/index.txt'), 'checkout help');
  writeFileSync(join(source, 'plugin/skills/codex/prevue/SKILL.md'), 'stale skill');
  writeFileSync(join(source, 'plugin/runtime/help/index.txt'), 'stale help');
  codex.codexAgent(join(tmp, 'codex'), tmp).assemble(source, false);
  assert.match(read(join(plugin, 'skills/codex/prevue/SKILL.md')), /checkout skill/);
  assert.equal(read(join(plugin, 'runtime/help/index.txt')), 'checkout help');
});
test('global agy MCP plugins and disabled installs stop evaluation before the first case', async (t) => {
  const tmp = scratch(t);
  const plugin = { name: 'prevue', path: '/global/prevue', enabled: true };
  for (const p of [
    { ...plugin, mcpServers: ['cli'] },
    { ...plugin, enabled: false },
  ])
    assert.equal(agy.shadowing([p]), plugin.path);
  for (const listing of [
    [],
    [plugin],
    [{ ...plugin, mcpServers: [] }],
    [{ ...plugin, name: 'other', mcpServers: ['cli'] }],
  ])
    assert.equal(agy.shadowing(listing), undefined);
  const exe = executable(tmp, 'echo \'[{"name":"prevue","enabled":false,"path":"/global/prevue"}]\'');
  await assert.rejects(agy.agyAgent(tmp, join(tmp, 'none'), exe).prepare(), /global\/prevue/);
});
test('all agy calls are isolated and only the selected model is copied', async (t) => {
  const tmp = scratch(t);
  const settings = join(tmp, 'settings.json'),
    gemini = join(tmp, 'gemini'),
    app = join(gemini, 'antigravity-cli');
  mkdirSync(join(gemini, 'leftover'), { recursive: true });
  agy.isolate(gemini, settings);
  assert.deepEqual(readdirSync(app), []);
  assert.ok(!existsSync(join(gemini, 'leftover')));
  save(settings, { verbosity: 'low' });
  agy.isolate(gemini, settings);
  assert.deepEqual(readdirSync(app), []);
  save(settings, { model: 'Neon', permissions: { allow: ['x'] } });
  const calls = join(tmp, 'calls');
  const exe = executable(
    tmp,
    'echo "$1" >> "' +
      calls +
      '"\nif [ "$2" = plugin ]; then echo "[]"; else echo \'{"structured_output":{"pass":true}}\'; fi',
  );
  const agent = agy.agyAgent(tmp, settings, exe);
  await agent.prepare();
  assert.deepEqual(load(join(app, 'settings.json')), { model: 'Neon' });
  assert.equal((await agent.judge('prompt', tmp, options)).pass, true);
  const flag = '--gemini_dir=' + gemini;
  assert.deepEqual(read(calls).trim().split('\n'), [flag, flag]);
  mkdirSync(join(tmp, 'plugin'));
  const command = agent.command({
    workspace: join(tmp, 'ws'),
    logdir: tmp,
    item: loadCase('agy-mcp', dirs),
    timeout: 1,
    options,
  });
  assert.deepEqual(command.slice(0, 2), [exe, flag]);
  assert.deepEqual(JSON.parse(command[command.indexOf('--settings') + 1]).permissions.allow, ['mcp(prevue_prevue/*)']);
});
function tool(name: string, parameters: object) {
  return {
    step_update: { state: 'DONE', step_type: 'tool', tool_name: name, tool_info: { parameters, output: 'ok' } },
  };
}
test('agy recognizes old and direct MCP calls and rejects malformed names', () => {
  const args = { target: '/work/S.kt', lang: 'ko' };
  for (const [name, target] of [
    ['mcp_prevue_prevue_show', 'prevue_prevue/show'],
    ['mcp_prevue_prevue_preview_help', 'prevue_prevue/preview_help'],
    ['mcp_other_srv_ping', 'other_srv/ping'],
  ]) {
    assert.deepEqual(agy.parse(lines(tool(name, args))).events, [
      { tool: 'Mcp', input: target + ' {"target": "/work/S.kt", "lang": "ko"}', output: 'ok' },
    ]);
  }
  const old = tool('call_mcp_tool', { ServerName: 'prevue_prevue', ToolName: 'show', Arguments: args });
  assert.deepEqual(agy.parse(lines(old)).events, agy.parse(lines(tool('mcp_prevue_prevue_show', args))).events);
  for (const name of ['mcp_foo', 'mcp_prevue_prevue_', 'mcp__bar', 'mcp_foo_'])
    assert.deepEqual(agy.parse(lines(tool(name, args))).events, []);
});
test('agy reads questions in its own conversation DB and stops at the question, even after a failed result', (t) => {
  const tmp = scratch(t),
    dir = join(tmp, 'antigravity-cli/conversations');
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'c1.db'));
  const payload = Buffer.from(JSON.stringify({ questions: [{ question: 'Go?', options: ['Yes'] }] }));
  db.exec('create table steps(idx integer,step_payload blob)');
  const question = Buffer.concat([Buffer.from([10, payload.length]), payload]);
  const truncated = Buffer.concat([question, Buffer.from([10, 2, 0])]);
  const insert = db.prepare('insert into steps values(?,?)');
  insert.run(3, question);
  insert.run(4, truncated);
  insert.run(5, Buffer.concat([Buffer.from([10, truncated.length]), truncated]));
  db.close();
  assert.equal(agy.asked(tmp, 'c1', 4), undefined);
  assert.equal(agy.asked(tmp, 'c1', 5), undefined);
  const init = { event: 'init', conversation_id: 'c1' };
  const ask = { step_update: { state: 'DONE', step_type: 'unknown', step_index: 3 } };
  const timeout = { event: 'result', result: { status: 'ERROR', error: 'print timeout' } };
  const trace = agy.parse(lines(init, ask, tool('run_command', {}), timeout), tmp);
  assert.equal(trace.last_message, 'Go?\n- Yes');
  assert.equal(trace.events.length, 1);
  agy.check(trace, 3, '', 300);
  assert.throws(() => agy.check(agy.parse(lines(timeout)), 3, ''), /print timeout/);
  assert.throws(() => agy.check(agy.parse(''), -1, '', 300), /300초/);
  agy.check(agy.parse(lines({ event: 'result', result: { status: 'SUCCESS' } })), 0, '');
});
test('Codex requires a completed turn, not just an agent message, and separates transient errors', () => {
  const spoke = { type: 'item.completed', item: { type: 'agent_message', text: 'hello' } };
  const fail = { type: 'turn.failed', error: { message: 'at capacity' } };
  assert.throws(() => codex.check(codex.parse(lines(spoke, fail)), 1, ''), /at capacity/);
  assert.throws(() => codex.check(codex.parse(lines(spoke)), 1, 'init\nERROR: no login\nother'), /ERROR: no login/);
  assert.throws(() => codex.check(codex.parse(lines(spoke)), -1, '', 300), /^Error: 시간 초과\(300초\)$/);
  codex.check(codex.parse(lines({ type: 'error', message: 'reconnecting' }, spoke, { type: 'turn.completed' })), 0, '');
});
test('judges retry missing or malformed verdicts once and honor real answers immediately', async (t) => {
  const tmp = scratch(t);
  async function check(body: string) {
    const exe = executable(tmp, 'while [ $# -gt 0 ]; do [ "$1" = -o ] && OUT="$2"; shift; done\n' + body);
    return judged(grader, (dir) => codex.codexAgent(tmp, tmp, exe).judge('prompt', dir, options));
  }
  const bad = await check('echo "ERROR: at capacity" >&2; exit 1');
  assert.equal(bad.harness, true);
  assert.match(bad.why, /종료 코드 1: ERROR: at capacity .*재시도: .*at capacity/);
  assert.match((await check('echo "ERROR: disk full" >&2; exit 0')).why, /판정을 읽지 못했다.*disk full/);
  const verdict = 'echo \'{"pass":false,"reason":"never asked"}\' > "$OUT"';
  const recovered = await check(
    'if [ ! -f "' + tmp + '/flag" ]; then touch "' + tmp + '/flag"; exit 1; fi\n' + verdict,
  );
  assert.equal(recovered.pass, false);
  assert.equal(recovered.why, 'never asked');
  assert.match(recovered.retried!, /종료 코드 1/);
  assert.equal((await check(verdict)).retried, undefined);
  const exe = executable(tmp, 'echo \'{"status":"SUCCESS"}\'');
  const lost = await judged(grader, (dir) => agy.agyAgent(tmp, tmp, exe).judge('prompt', dir, options));
  assert.match(lost.why, /structured_output/);
  await assert.rejects(judgeRun(['sh', '-c', 'exec sleep 4', 'prompt'], 1), /^Error: 시간 초과\(1초\)$/);
});
test('only interrupted attempts retry and real failures outrank missing measurements', async () => {
  const passed: Grade = { grader: 'a', pass: true, why: '' },
    failed = { grader: 'b', pass: false, why: '0회' },
    lost = { ...failed, harness: true };
  const ok = verdict('c', 1, empty, [passed]),
    bad = verdict('c', 2, empty, [failed]),
    missing = harness('c', 3, '끊김');
  assert.equal(verdict('c', 1, empty, [failed, lost]).harness, false);
  for (const result of [ok, bad, verdict('c', 1, empty, [passed, lost])]) {
    const tags: string[] = [];
    assert.equal(
      await retry('c', 1, async (tag) => {
        tags.push(tag);
        return result;
      }),
      result,
    );
    assert.deepEqual(tags, ['1']);
  }
  const recovered = await retry('c', 1, async (tag) => {
    if (tag === '1') throw Error('끊김');
    assert.equal(tag, '1.retry');
    return ok;
  });
  assert.equal(recovered.retried, '끊김');
  const broken = await retry('c', 1, async (tag) => {
    throw Error(tag);
  });
  assert.equal(broken.harness, true);
  assert.equal(broken.grades[0].why, '1 · 재시도: 1.retry');
  assert.equal(exitCode([ok]), 0);
  assert.equal(exitCode([]), 3);
  assert.equal(exitCode([ok, missing]), 3);
  assert.equal(exitCode([ok, missing, bad]), 1);
  const all = summary([ok, bad, missing]);
  assert.match(all, /\| c \| 1\/2 \| 1 \| 10s \|/);
  assert.match(all, /2회차 b \| 실패 \|/);
  assert.match(all, /3회차 harness \| 하네스 오류 \| 끊김/);
  assert.match(all, /합계 1\/2 · 스킬 실패 1 · 하네스 오류 1/);
  assert.match(summary([missing]), /\| c \| 0\/0 \| 1 \| - \|/);
  for (const item of [missing, { ...missing, harness: false }])
    assert.equal(regrade([item], dirs, true)[0].harness, true);
});
test('Codex CLI regrades saved reports without touching the cache or launching the model', async (t) => {
  const tmp = scratch(t),
    file = join(tmp, 'report.json');
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const agent = codex.codexAgent(tmp, tmp, 'missing');
  save(file, [harness('approval-first', 1, 'unavailable')]);
  assert.equal(await run(agent, ['--regrade', file]), 3);
  assert.equal(await run(agent, ['--case', 'missing']), 3);
  assert.equal(await run(agent, ['--runs', 'invalid']), 2);
  assert.equal(existsSync(join(tmp, 'plugins')), false);
});
test('offline Codex and agy runs use the selected plugin, separate traces and saved grading results', async (t) => {
  const tmp = scratch(t);
  t.mock.method(console, 'log', () => {});
  const agentScript = executable(
    tmp,
    [
      'set -eu',
      'case "$1" in',
      'exec)',
      '  if [ "$2" = --ephemeral ]; then',
      '    while [ "$1" != -o ]; do shift; done',
      '    echo \'{"pass":true,"reason":"yes"}\' > "$2"',
      '  else',
      '    test "$EVAL_PREVUE_SCENARIO" = denied',
      '    echo \'show {"outcome": "Denied"}\' > "$EVAL_PREVUE_LOG"',
      '    echo \'{"type":"turn.completed","usage":{"input_tokens":20}}\'',
      '  fi;;',
      '--gemini_dir=*)',
      '  if [ "$2" = plugin ]; then echo "[]"',
      '  elif [ "$5" = json ]; then echo \'{"structured_output":{"pass":true}}\'',
      '  else',
      '    test -f .agents/plugins/prevue/mcp_config.json',
      '    echo \'show {"outcome": "Denied"}\' > "$EVAL_PREVUE_LOG"',
      '    echo \'{"event":"result","result":{"status":"SUCCESS"}}\'',
      '  fi;;',
      '*) exit 1;;',
      'esac',
    ].join('\n'),
  );
  for (const agent of [
    codex.codexAgent(join(tmp, 'codex'), tmp, agentScript),
    agy.agyAgent(join(tmp, 'agy'), join(tmp, 'missing'), agentScript),
  ]) {
    assert.equal(await run(agent, ['--case', 'denied', '--runs', '2', '--jobs', '2']), 0);
    const report = join(agent.out, 'report.json');
    assert.equal(load(report).length, 2);
    assert.equal(await run(agent, ['--regrade', report]), 0);
    for (const i of [1, 2])
      assert.equal(read(join(agent.out, 'runs/denied', i + '.prevue.log')), 'show {"outcome": "Denied"}\n');
  }
});
test('Claude passes connected and disconnected groups to separate evaluations with a shared budget', (t) => {
  const tmp = scratch(t);
  const exe = executable(
    tmp,
    [
      'set -eu',
      'case "$3" in',
      '  */eval-plugin) name=denied; want=3;;',
      '  */eval-disconnected) name=disconnected; want=2;;',
      'esac',
      'while [ "$1" != --max-cost-usd ]; do shift; done',
      'test "$want" = "$2"',
      'while [ "$1" != --json ]; do shift; done',
      'printf \'{"cases":[{"name":"%s","arms":{"with":[{"passed":true}]}}],"costUsd":1}\' "$name" > "$2"',
    ].join('\n'),
  );
  assert.equal(claude.main(['--case', 'd*', '--max-cost-usd', '3'], tmp, exe), 0);
  assert.equal(claude.main(['--tag', 'permission', '--max-cost-usd', '0'], tmp, exe), 2);
});
