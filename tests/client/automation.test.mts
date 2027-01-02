import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import JSZip from 'jszip';
import { parse as yaml } from 'yaml';
import { causes, excerpt, verdict, wait } from '../../tools/ci_wait.mts';
import { decide, initial, parse, status, template } from '../../tools/implement_progress.mts';
import { newest, shardTests } from '../../tools/ci-integration.mts';
import { suite, summarize } from '../../tools/test-summary.mts';
import { differences } from '../../tools/jar-entries.mts';

const head = 'a'.repeat(40),
  other = 'b'.repeat(40);
const base = {
  headRefOid: head,
  state: 'OPEN',
  baseRefName: 'develop',
  headRefName: 'work',
  mergeable: 'MERGEABLE',
  isCrossRepository: false,
};
const clash = { ...base, mergeable: 'CONFLICTING' };
const approved = { state: 'APPROVED', commit: { oid: head }, author: { login: 'a' } };
const reviewed = { ...base, reviews: [approved] };
const pass = [{ name: 'CI result', bucket: 'pass', link: 'link' }];
const fail = [{ name: 'CI result', bucket: 'fail' }];
const pending = [{ name: 'CI result', bucket: 'pending' }];
const started = { status: 'in_progress' },
  done = { status: 'completed', jobs: [] };
const limited = Error('API rate limit exceeded');

async function replay(
  replies: Record<string, unknown[]>,
  wanted: number,
  options: Partial<Parameters<typeof wait>[0]> = {},
) {
  const calls: string[] = [],
    log: string[] = [],
    delays: number[] = [];
  const script: Record<string, unknown[]> = {
    'pr view': [base],
    'run list': [[{ databaseId: 77 }]],
    'run view': [done],
    'pr checks': [pass],
    'api --jq': [head],
    'symbolic-ref --short': ['work'],
    'rev-parse HEAD': [head],
    ...replies,
  };
  const code = await wait(
    { pr: '42', timeout: 10000, poll: 5, ...options },
    (_, ...args) => {
      const name = args.slice(0, 2).join(' ');
      calls.push(name);
      if (calls.length > 120) throw Error('stuck');
      const list = script[name] ?? [Error(name)];
      const value = list.length > 1 ? list.shift() : list[0];
      if (value instanceof Error) return { status: 1, stderr: value.message, stdout: '' };
      return { status: 0, stdout: typeof value === 'string' ? value : JSON.stringify(value), stderr: '' };
    },
    async (ms) => {
      delays.push(ms);
    },
    (...words) => log.push(words.join(' ')),
  );
  assert.equal(code, wanted, log.join('\n'));
  return { calls, delays, log: log.join('\n') };
}

test('CI checks wait for completion, tolerate propagation, and detect a persistent conflict even before a run', async () => {
  const { calls, log } = await replay(
    { 'run list': [[], [{ databaseId: 77 }]], 'run view': [started, started, done], 'pr checks': [[], pending, pass] },
    0,
  );
  assert.ok(calls.lastIndexOf('run view') < calls.indexOf('pr checks'));
  assert.match(log, /link/);
  assert.equal(calls.filter((x) => x === 'run view').length, 3);
  assert.equal((await replay({ 'pr view': [clash] }, 2)).calls.length, 4);
  for (const early of [{ 'run list': [[]] }, { 'run view': [started] }] as Record<string, unknown[]>[]) {
    assert.ok(!(await replay({ ...early, 'pr view': [base, clash] }, 2)).calls.includes('pr checks'));
  }
  await replay({ 'pr view': [clash, { ...base, mergeable: 'UNKNOWN' }, base] }, 0);
  await replay({ 'run list': [[]] }, 3, { timeout: 0 });
  for (const check of [[], pending]) await replay({ 'pr checks': [check] }, 4, { timeout: 0 });
  await replay({ 'pr view': [Error('HTTP 502')] }, 4);
  await replay({ 'pr view': [{ ...base, state: 'CLOSED' }] }, 4);
  await replay({ 'pr checks': [fail] }, 1);
});

test('only rate limit errors wait for a reset and retry the same call up to three times', async () => {
  const spent = { resources: { core: { remaining: 0, reset: 1 } } };
  for (const key of ['run list', 'run view']) {
    const result = await replay(
      { [key]: [limited, key === 'run list' ? [{ databaseId: 77 }] : done], 'api rate_limit': [spent] },
      0,
    );
    assert.match(result.log, /core 재설정/);
  }
  assert.equal(
    (await replay({ 'run list': [limited], 'api rate_limit': [spent] }, 4)).calls.filter((x) => x === 'run list')
      .length,
    4,
  );
  assert.deepEqual(
    (await replay({ 'pr view': [Error('secondary rate limit'), base], 'api rate_limit': [{}] }, 0)).delays,
    [60000],
  );
});

test('head convergence checks remote and matching local branch before and after the run', async () => {
  for (const heads of [[other], [head, other]]) await replay({ 'api --jq': heads }, 9);
  await replay({ 'api --jq': [other, head] }, 0);
  await replay({ 'rev-parse HEAD': [other] }, 9);
  await replay({ 'symbolic-ref --short': ['another'], 'rev-parse HEAD': [other] }, 0);
  const changed = { ...base, headRefOid: other };
  for (const views of [
    [base, changed],
    [base, base, changed],
  ]) {
    const result = await replay(
      { 'pr view': views, 'api --jq': [head, other], 'rev-parse HEAD': [head, other], 'pr checks': [pending, pass] },
      0,
    );
    assert.equal(result.calls.filter((x) => x === 'run list').length, 2);
  }
});

test('current head approval, change requests, dismissal, CI or target changes are checked before merge', async () => {
  const requested = { ...approved, state: 'CHANGES_REQUESTED' };
  const reviewedLater = { ...requested, submittedAt: '2026-01-02' };
  assert.equal(verdict({ ...base, reviews: [reviewedLater, { ...approved, submittedAt: '2026-01-01' }] }), 8);
  assert.equal(verdict({ ...base, reviews: [approved, { ...requested, author: { login: 'b' } }] }), 8);
  assert.equal(verdict({ ...base, reviews: [requested, approved] }), 5);
  for (const review of [
    { state: 'COMMENTED' },
    { ...approved, commit: { oid: other } },
    { ...approved, commit: undefined },
    { state: 'DISMISSED' },
  ]) {
    assert.equal(verdict({ ...base, reviews: [review] }), undefined);
  }
  for (const [info, checks, expected] of [
    [reviewed, pass, 5],
    [reviewed, fail, 10],
    [reviewed, [], 10],
    [base, pass, 10],
    [{ ...reviewed, mergeable: 'CONFLICTING' }, pass, 10],
    [{ ...reviewed, headRefOid: other }, pass, 9],
    [{ ...base, baseRefName: 'main' }, pass, 9],
    [{ ...base, reviews: [requested] }, pass, 8],
    [{ ...base, state: 'MERGED' }, [], 6],
    [{ ...base, state: 'CLOSED' }, [], 7],
  ] as const) {
    const result = await replay({ 'pr view': [info], 'pr checks': [checks] }, expected, { check: head });
    assert.equal(result.delays.length, 0);
    assert.ok(!result.calls.includes('run list'));
  }
  for (const [last, expected] of [
    [reviewed, 5],
    [clash, 2],
    [{ ...base, headRefOid: other }, 9],
    [{ ...base, baseRefName: 'main' }, 9],
    [{ ...clash, state: 'CLOSED' }, 7],
    [{ ...clash, state: 'MERGED' }, 6],
    [{ ...base, reviews: [requested] }, 8],
  ] as const) {
    await replay({ 'pr view': [base, base, base, base, clash, clash, clash, base, last] }, expected, { until: true });
  }
  await replay({ 'pr view': [base, base, base, base, reviewed], 'pr checks': [pass, fail] }, 1, { until: true });
});

test('only the first troubled step distinguishes cancellation victims, and excerpts end at the first error', () => {
  const job = (name: string, conclusion: string, ...steps: string[]) => ({
    name,
    databaseId: 1,
    conclusion,
    steps: steps.map((conclusion) => ({ name, conclusion })),
  });
  const cause = job('unit', 'cancelled', 'success', 'failure'),
    victim = job('other', 'cancelled', 'cancelled', 'failure'),
    broken = job('lint', 'failure');
  assert.deepEqual(causes([cause, victim, broken, job('CI result', 'failure')]), [cause, broken]);
  const text = excerpt('old\n'.repeat(50) + '2026-11-18T03:45:36.1Z \x1b[31m429\x1b[0m\n##[error]failed\ncleanup');
  assert.equal(text.split('\n').length, 40);
  assert.ok(text.endsWith('\n429\n##[error]failed'));
});

test('progress requires matched evidence for every phase and never advances interrupted work', () => {
  const data = initial('work', head);
  const next = (patch: Record<string, string> = {}) => decide({ ...data, ...patch }, 'work', head, false);
  assert.deepEqual(parse(template(data)), data);
  for (const invalid of ['coding: skipped', 'coding: unverified', 'plan: done', 'coding: done\nhead: x', '']) {
    assert.throws(() => parse(template(data).replace('coding: pending', invalid)));
  }
  for (const key of ['plan', 'coding']) {
    assert.deepEqual(next().candidates, [key]);
    data[key] = 'done';
  }
  assert.deepEqual(next().candidates, ['review', 'screen']);
  assert.deepEqual(next({ screen: 'unverified' }).candidates, ['review']);
  assert.deepEqual(next({ review: 'skipped' }).candidates, ['screen']);
  Object.assign(data, { screen: 'skipped', review: 'done' });
  assert.equal(next().next_phase, 'review');
  data.phase = 'review';
  assert.deepEqual(next().candidates, ['submit pr']);
  assert.equal(next({ coding: 'pending' }).next_phase, 'implement');
  const target = '42@develop@' + head;
  Object.assign(data, { submit: 'done', pr_target: target, ci_target: target, approved_target: target });
  assert.throws(() => parse(template(data).replace('@develop@', '@main@')));
  assert.equal(next().next_phase, 'submit');
  assert.deepEqual(next({ phase: 'submit' }).candidates, ['submit merge']);
  for (const phase of ['implement', 'review', 'submit'])
    for (const skill of ['plan', 'coding', 'review', 'screen', 'submit']) {
      for (const state of ['blocked', 'failed', 'running'])
        assert.equal(next({ phase, [skill]: state }).action, 'reconcile');
    }
  for (const stale of ['none', '41@develop@' + head, '42@develop@' + other]) {
    assert.equal(next({ approved_target: stale }).action, 'wait');
    assert.equal(next({ phase: 'submit', approved_target: stale }).next_phase, 'review');
    assert.equal(next({ ci_target: stale }).action, 'reconcile');
    assert.equal(next({ pr_target: stale }).action, 'reconcile');
  }
  assert.equal(decide(data, 'another', head, false).action, 'stop');
  assert.equal(decide(data, 'work', other, false).action, 'reconcile');
  assert.equal(decide(data, 'work', head, true).action, 'reconcile');
});

test('resumption reads the current worktree without overwriting previous evidence', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'prevue-work-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const run = (command: string, ...args: string[]) => execFileSync(command, args, { cwd, encoding: 'utf8' });
  const tool = (...args: string[]) =>
    run(process.execPath, join(import.meta.dirname, '../../tools/implement_progress.mts'), ...args);
  const commit = () =>
    run(
      'git',
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.org',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '--allow-empty',
      '-m',
      'test',
    );
  run('git', 'init', '-q', '-b', 'work');
  writeFileSync(join(cwd, '.gitignore'), 'agentdocs/\n');
  run('git', 'add', '.gitignore');
  commit();
  const record = join(cwd, 'agentdocs/implement/progress.md');
  const data = parse(tool('--template'));
  assert.equal(existsSync(record), false);
  mkdirSync(dirname(record), { recursive: true });
  writeFileSync(record, template(data));
  assert.deepEqual(JSON.parse(tool()).candidates, ['plan']);
  const evidence = template({ ...data, plan: 'done', coding: 'done' }) + '\n\nexisting reviews';
  writeFileSync(record, evidence);
  assert.deepEqual(JSON.parse(tool()).candidates, ['review', 'screen']);
  writeFileSync(join(cwd, 'new'), '');
  assert.equal(JSON.parse(tool()).action, 'reconcile');
  run('git', 'add', 'new');
  commit();
  assert.equal(JSON.parse(tool()).action, 'reconcile');
  run('git', 'branch', '-m', 'other');
  assert.equal(JSON.parse(tool()).action, 'stop');
  assert.equal(readFileSync(record, 'utf8'), evidence);
});

test('PR resumption rejects ambiguity, a changed base and an unrelated remote', () => {
  const read = (rows: unknown[], remote = head, ancestor = true) =>
    status('work', head, (cmd, op) => {
      if (cmd === 'gh') return JSON.stringify(rows);
      if (op === 'ls-remote') return remote;
      if (!ancestor) throw Error('not ancestor');
      return '';
    }).action;
  assert.equal(read([], ''), 'push');
  assert.equal(read([]), 'create');
  assert.equal(read([base]), 'compare');
  assert.equal(read([base], other), 'push');
  assert.equal(read([base], ''), 'reconcile');
  assert.equal(read([{ ...base, headRefOid: other }]), 'reconcile');
  assert.equal(read([{ ...base, state: 'MERGED' }]), 'cleanup');
  assert.equal(read([{ ...base, state: 'CLOSED' }]), 'stop');
  assert.throws(() => read([base], other, false));
  for (const rows of [[base, base], [{ ...base, baseRefName: 'main' }], [{ ...base, isCrossRepository: true }]])
    assert.throws(() => read(rows));
});

test('all three generated skill sets link to the same progress tool and existing guides', () => {
  for (const root of ['.agent', '.agents', '.claude']) {
    for (const name of ['implement', 'plan', 'coding', 'screen', 'submit']) {
      const folder = join(root, 'skills', name);
      assert.ok(readFileSync(join(folder, 'SKILL.md'), 'utf8').includes('name: ' + name + '\n'));
      for (const file of globSync(folder + '/**/*.md'))
        for (const [, link] of readFileSync(file, 'utf8').matchAll(/\]\(([^)]+\.md)\)/g)) {
          assert.ok(existsSync(join(dirname(file), link)), file + ' ' + link);
        }
    }
    const guide = readFileSync(join(root, 'skills/implement/progress.md'), 'utf8');
    assert.ok(guide.includes('node tools/implement_progress.mts') && guide.includes('agentdocs/implement/progress.md'));
  }
});

test('integration jobs partition the declared classes and reject missing, duplicate or unknown assignments', () => {
  const workflow = yaml(readFileSync('.github/workflows/ci-integration.yml', 'utf8')).jobs.integration;
  const groups = workflow.strategy.matrix.shard;
  const source = globSync('src/server/app/src/integrationTest/kotlin/**/*.kt')
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  const tests = groups.flatMap((shard: string) =>
    shardTests(workflow.env.SHARDS, shard, groups.length, source).split(' --tests '),
  );
  assert.equal(tests.length, new Set(tests.map((s: string) => s.replace(/^--tests /, ''))).size);
  for (const config of [
    'a: *\nb: *',
    'a: CIntegrationTest\nb: *',
    'a: XIntegrationTest: Typo\nb: *',
    'a: XIntegrationTest XIntegrationTest\nb: *',
    'a: *',
  ]) {
    assert.throws(() => shardTests(config, 'a', 2, 'class XIntegrationTest\nclass YIntegrationTest'));
  }
});

test('XML summaries reject missing or skipped results and verify what Compose actually rendered', () => {
  const coord = 'androidx.compose:compose-bom:2026.05.01';
  assert.equal(
    newest(
      '<versions><version>2026.05.01</version><version>2026.03.01</version><version>2027.01.01-beta</version></versions>',
    ),
    '2026.05.01',
  );
  assert.throws(() => newest('<versions/>'));
  const results = (classes: string, output = coord) =>
    suite(
      '<testsuite tests="3">' +
        classes +
        '<system-out><![CDATA[[pearl] getViewInfos$foo ' +
        output +
        ']]></system-out></testsuite>',
    );
  const three = '<testcase name="a"/>'.repeat(3);
  const check = (rows: ReturnType<typeof suite>[], mode = '--integration') => summarize(rows, mode, coord, () => {});
  assert.equal(check([]), 2);
  assert.equal(check([suite('<testsuite tests="0"/>')]), 1);
  assert.equal(check([results(three)]), 0);
  assert.equal(check([results(three)], '--latest-compose'), 0);
  assert.equal(check([results(three, 'old')], '--latest-compose'), 1);
  assert.equal(check([results(three, 'getViewInfos$ui_tooling ' + coord)], '--latest-compose'), 1);
  assert.equal(check([results(three + '<testcase><skipped/></testcase>')]), 1);
  const failed = suite(
    '<testsuite tests="1" failures="1"><testcase name="x"><failure message="a &amp; b"/></testcase></testsuite>',
  );
  assert.equal(failed.cases[0].problem, 'a & b');
  assert.equal(check([failed]), 1);
  assert.throws(() => suite('<testsuite>'));
});

test('archives verify CRC and compare file contents independently of compression and directory entries', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'jar-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const a = join(dir, 'a'),
    b = join(dir, 'b');
  const x = Buffer.from('abc'.repeat(100));
  const left = new JSZip().file('x', x);
  left.folder('a');
  writeFileSync(a, await left.generateAsync({ type: 'nodebuffer' }));
  const right = new JSZip().file('x', x);
  const bytes = await right.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  writeFileSync(b, bytes);
  assert.deepEqual(await differences(a, b), []);
  const central = bytes.indexOf('PK\x01\x02');
  assert.ok(central > 0);
  bytes[central + 16] ^= 1;
  writeFileSync(b, bytes);
  await assert.rejects(differences(a, b), /CRC32/);
  writeFileSync(b, await right.file('x', 'z').file('y', x).generateAsync({ type: 'nodebuffer' }));
  assert.deepEqual(await differences(a, b), ['x content', 'y only-right']);
});

test('download retry is limited to one transient failure', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'retry-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [text, first, second, runs] of [
    ['Received status code 429', 1, 0, 2],
    ['Received status code 503', 1, 0, 2],
    ['Could not GET x\nRead timed out', 1, 0, 2],
    ['Received status code 429', 1, 1, 2],
    ['test FAILED Read timed out', 1, 0, 1],
    ['Could not GET x Received status code 404', 1, 0, 1],
    ['ok', 0, 0, 1],
  ] as const) {
    const file = join(dir, 'count');
    writeFileSync(file, '');
    const result = spawnSync(
      'sh',
      [
        'tools/ci-retry.sh',
        'sh',
        '-c',
        'echo x >> "$1"; if [ "$(wc -l < "$1")" -eq 1 ]; then echo "$2"; exit "$3"; fi; exit "$4"',
        'retry',
        file,
        text,
        String(first),
        String(second),
      ],
      { env: { ...process.env, RETRY_DELAY: '0' } },
    );
    assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, runs);
    assert.equal(result.status, runs === 1 ? first : second);
  }
});
