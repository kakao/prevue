import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { claude, claudeReport, codex, measure, table } from '../../tools/skill-eval-usage.mts';
import { grade, root, save } from '../../tools/skill-eval-common.mts';
import { parse } from '../../tools/skill-eval-codex.mts';
import type { Data } from '../../tools/skill-eval-format.mts';

const args = { file: '/r/S.kt', background: true };
const next = JSON.stringify({ ok: false, nextCall: { tool: 'warmup', arguments: args } });
const use = (id: string, name: string, input: Data = {}) => ({ type: 'tool_use', id, name, input });
const usage = (
  input_tokens: number,
  cache_read_input_tokens: number,
  cache_creation_input_tokens: number,
  output_tokens = 1,
) => ({ input_tokens, cache_read_input_tokens, cache_creation_input_tokens, output_tokens });
const assistant = (id: string, u: Data, ...content: Data[]) => ({
  type: 'assistant',
  message: { id, usage: u, content },
});
const result = (id: string, content: unknown) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content }] },
});
const mcp = 'mcp__plugin_prevue_prevue__';
const trace = [
  assistant('m1', usage(2, 0, 20000), use('a', 'Skill')),
  assistant('m2', usage(2, 20000, 500), use('b', 'ToolSearch')),
  result(
    'b',
    ['show', 'warmup'].map((tool) => ({ type: 'tool_reference', tool_name: mcp + tool })),
  ),
  assistant('m3', usage(2, 20500, 300), use('c', mcp + 'show')),
  result('c', [{ type: 'text', text: next }]),
  assistant('m4', usage(2, 20800, 3000), use('d', mcp + 'warmup', args)),
  result('d', [{ type: 'text', text: '{"ok":true}' }, { type: 'image' }, { type: 'image' }]),
  assistant('m5', usage(2, 23800, 100), use('e', 'Edit'), use('f', 'Read', { file_path: '/r/c.png' })),
  result('e', 'ok'),
  result('f', [{ type: 'image' }]),
  assistant('m6', usage(2, 23900, 50), use('g', mcp + 'wait')),
  { type: 'result', usage: usage(12, 109000, 23950, 900), total_cost_usd: 0.31 },
]
  .map((e) => JSON.stringify(e))
  .join('\n');

test('Claude usage distinguishes requests, tool references, cached tokens, and inline images', () => {
  const m = claude(trace);
  assert.partialDeepStrictEqual(m, {
    requests: 6,
    input: 132962,
    cache_read: 109000,
    cache_write: 23950,
    first_input: 20002,
    prevue_tool: 3,
    skill_read: 1,
    image_read: 1,
    edit: 1,
    waits: 1,
    tools_loaded: 2,
    images: 3,
    next_given: 1,
    next_followed: 1,
    cost: 0.31,
  });
  assert.ok(m.tool_def_chars > 1000);
});
test('nextCall requires the matching MCP arguments, ignores intervening help and distinguishes shell reads', () => {
  const show = { type: 'mcp', name: 'show', output: next } as const;
  for (const [name, expected] of [
    ['warmup', 1],
    ['doctor', 0],
  ] as const) {
    assert.equal(measure([show, { type: 'mcp', name: 'help' }, { type: 'mcp', name, args }]).next_followed, expected);
  }
  assert.equal(measure([show, { type: 'mcp', name: 'warmup', args: { file: 'different' } }]).next_followed, 0);
  const m = measure([
    show,
    { type: 'shell', target: 'prevue warmup /r/S.kt --background' },
    { type: 'shell', target: 'cat /p/skills/codex/prevue/SKILL.md' },
    { type: 'shell', target: 'sed -n 1,40p app/src/main/kotlin/S.kt' },
    { type: 'shell', target: 'git status' },
  ]);
  assert.partialDeepStrictEqual(m, { skill_read: 1, file_read: 1, other_shell: 2, next_followed: 0 });
});
test('Codex measures unabridged MCP outputs and only counts requests from rollout usage records', () => {
  const output = 'x'.repeat(5000) + '\n' + next;
  const trace = parse(
    [
      {
        type: 'item.completed',
        item: {
          type: 'mcp_tool_call',
          server: 'prevue',
          tool: 'show',
          arguments: {},
          result: { content: [{ type: 'text', text: output }, ...Array(4).fill({ type: 'image' })] },
        },
      },
      { type: 'turn.completed', usage: { input_tokens: 94000, cached_input_tokens: 60000, output_tokens: 700 } },
    ]
      .map((e) => JSON.stringify(e))
      .join('\n'),
  );
  const rollout = [
    ...[30000, 31000, 33000].map((input_tokens) => ({
      type: 'token_usage_record',
      payload: { usage: { input_tokens } },
    })),
    {
      type: 'response_item',
      payload: {
        type: 'custom_tool_call_output',
        output: [{ text: 'mcp__prevue__show(args: {}); mcp__prevue__wait(args: {})' }],
      },
    },
  ]
    .map((e) => JSON.stringify(e))
    .join('\n');
  assert.equal(trace.events[0].output?.length, 4000);
  assert.partialDeepStrictEqual(codex(trace, rollout), {
    requests: 3,
    first_input: 30000,
    input: 94000,
    cache_read: 60000,
    prevue_tool: 1,
    images: 4,
    body_chars: output.length,
    next_given: 1,
    tools_loaded: 2,
  });
  assert.partialDeepStrictEqual(codex(trace), { requests: 0, input: 94000 });
});
test('grading workspace files requires a workspace and reads the requested file', (t) => {
  const workspace = mkdtempSync(join(tmpdir(), 'prevue-eval-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const g = {
    name: 'fixed',
    body: '',
    type: 'regex',
    target: { source: 'file', path: 'app/S.kt' },
    match: 'not_contains',
    pattern: 'paddingg',
  };
  mkdirSync(join(workspace, 'app'));
  writeFileSync(join(workspace, 'app/S.kt'), 'Modifier.padding(8.dp)');
  const trace = { events: [], last_message: '', errors: [], usage: {} };
  assert.equal(grade(g, trace)?.pass, false);
  assert.equal(grade(g, { ...trace, workspace })?.pass, true);
  assert.equal(grade({ ...g, match: 'contains' }, { ...trace, workspace })?.pass, false);
  for (const path of ['app', 'app/missing.kt']) {
    assert.deepEqual(grade({ ...g, target: { ...g.target, path } }, { ...trace, workspace }), {
      grader: g.name, pass: false, why: '모르는 파일 채점 ' + path,
    });
  }
});
test('Claude only removes temporary evaluation trees with a regular trace and a sealed directory', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'prevue-eval-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const temp = join(dir, 'tmp');
  const result = join(dir, 'result.json');
  const traces = join(dir, 'traces');
  const names = ['e-valid', 'e-file', 'e-link', 'e-directory', 'e-trace-link', 'unrelated', 'e-outside'];
  const runs = names.map((name) => {
    const base = join(name === 'e-outside' ? dir : temp, name);
    mkdirSync(join(base, 'logs'), { recursive: true });
    const sealed = join(base, 'sealed');
    if (name === 'e-file') writeFileSync(sealed, 'keep');
    else if (name === 'e-link') symlinkSync(dir, sealed);
    else mkdirSync(sealed);
    const tracePath = join(base, 'logs/trace.jsonl');
    if (name === 'e-directory') mkdirSync(tracePath);
    else if (name === 'e-trace-link') symlinkSync(result, tracePath);
    else writeFileSync(tracePath, trace);
    return { passed: true, tracePath };
  });
  save(result, { cases: [{ name: 'a', arms: { with: runs } }] });
  execFileSync(process.execPath, [join(root, 'tools/skill-eval-usage.mts'), 'claude', result, traces], {
    env: { ...process.env, TMPDIR: temp },
  });
  for (const [i, name] of names.entries()) {
    assert.equal(existsSync(runs[i].tracePath), name !== 'e-valid', name);
    const copied = existsSync(join(traces, 'a', i + 1 + '.jsonl'));
    assert.equal(copied, !['e-directory', 'e-trace-link'].includes(name), name);
  }
});
test('Claude keeps failed traces across runs while omitting passing runs', (t) => {
  t.mock.method(console, 'log', () => {});
  const dir = mkdtempSync(join(tmpdir(), 'prevue-eval-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const plugin = join(dir, 'eval-plugin'),
    kept = join(dir, 'eval-failures');
  function report(startedAt: string, passed: boolean[]) {
    rmSync(plugin, { recursive: true, force: true });
    mkdirSync(plugin);
    const runs = passed.map((passed, i) => {
      const tracePath = join(plugin, i + '.jsonl');
      writeFileSync(tracePath, trace);
      return { passed, tracePath };
    });
    const file = join(plugin, 'result.json');
    save(file, { startedAt, cases: [{ name: 'a', arms: { with: runs } }] });
    claudeReport(file, join(plugin, 'traces'));
  }
  report('t:1', [true, true]);
  assert.equal(existsSync(kept), false);
  report('t:2', [true, false]);
  report('t:3', [false]);
  assert.equal(existsSync(join(kept, 't-2/a/1.jsonl')), false);
  for (const [path, n] of [
    ['t-2', '2'],
    ['t-3', '1'],
  ]) {
    assert.equal(readFileSync(join(kept, path, 'a', n + '.jsonl'), 'utf8'), trace);
    assert.ok(existsSync(join(kept, path, 'result.json')));
  }
});
test('usage table excludes absent details and shows per-case medians', () => {
  assert.equal(table([{ case: 'a', seconds: 3, detail: null }]), '');
  const rows = [
    [10, 4, 0.1],
    [20, 6, 0.3],
    [30, 9, 0.2],
  ].map(([seconds, requests, cost]) => ({ case: 'a', seconds, detail: measure([], { requests, cost }) }));
  assert.match(table(rows), /\| a \| 3 \| 20s \| 6 \|.*\| \$0.200 \|$/);
});
