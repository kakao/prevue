import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import ts from 'typescript';
import { validateAgentInput, type Command } from '@prevue/agent';
import { tools, prepare, help } from '../../src/mcp/src/tools.ts';
import { serverFlags } from '../../src/launcher/src/server.ts';
import { doctor } from '../../src/launcher/src/plan.ts';
import contract from '../../src/contract/commands.json' with { type: 'json' };
import viewer from '../../src/contract/viewer.json' with { type: 'json' };

const read = (file: string) => readFileSync(file, 'utf8');
const commands = new Map(contract.commands.map((spec) => [spec.name, spec]));
const routes = new Map(
  contract.commands.filter((spec) => spec.route?.method === 'POST').map((spec) => [spec.route!.path, spec]),
);
const posts = viewer.routes.filter((route) => route.method === 'POST');
function valid(name: string, keys: string[], body: boolean) {
  const target = posts.find((route) => route.path === name);
  if (body && target) {
    const fields = Object.entries(target.body ?? {});
    if (
      keys.some((key) => !Object.hasOwn(target.body ?? {}, key)) ||
      fields.some(([key, field]) => !('optional' in field && field.optional) && !keys.includes(key))
    )
      return false;
    return (
      !target.variants ||
      target.variants.some(
        (v) => keys.includes(v.required) && keys.every((key) => key === v.required || v.optional.includes(key)),
      )
    );
  }
  if (body && /^\/(viewer|stream)\//.test(name)) return false;
  const command = (body ? routes : commands).get(name);
  if (!command) return;
  const allowed = [
    ...command.args,
    ...contract.shared.filter((arg) => arg.name !== 'project' || command.takesProject),
  ].map((arg) => arg.name);
  if (body) allowed.push('by');
  return (
    keys.every((key) => allowed.includes(key)) &&
    (body || command.args.every((arg) => !arg.required || keys.includes(arg.name)))
  );
}

function visit(file: string, text: string, inspect: (node: ts.Node) => void) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  function walk(node: ts.Node) {
    inspect(node);
    ts.forEachChild(node, walk);
  }
  walk(source);
}

function calls(file: string, text: string) {
  const found: { kind: string; where: string; ok: boolean }[] = [];
  visit(file, text, (node) => {
    if (!ts.isCallExpression(node)) return;
    const fn = node.expression;
    const key = ts.isIdentifier(fn) ? fn.text : ts.isPropertyAccessExpression(fn) ? fn.name.text : '';
    if (!['post', 'prevue', 'previewCards', 'execute', 'checked', 'request', 'argv'].includes(key)) return;
    const [name, args] = node.arguments;
    if (!name || !ts.isStringLiteralLike(name)) return;
    const body = key === 'post';
    const keys: string[] = [];
    if (args) {
      if (!ts.isObjectLiteralExpression(args)) return;
      for (const value of args.properties) {
        if (!value.name || ts.isComputedPropertyName(value.name)) return;
        keys.push(value.name.text);
      }
    } else if (!body) return;
    const ok = valid(name.text, keys, body);
    if (ok !== undefined)
      found.push({
        kind: body ? 'body' : 'tool',
        where:
          file +
          ':' +
          (node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1) +
          ' ' +
          name.text +
          ' ' +
          keys.join(','),
        ok,
      });
  });
  return found;
}

test('literal command and POST arguments in fixtures, tools and viewer tests match server declarations', () => {
  const found = new Set<string>();
  for (const file of globSync('{tools,tests/viewer,fixtures/pearl-demo}/**/*.{mts,mjs}', {
    exclude: ['**/node_modules/**'],
  })) {
    for (const { kind, where, ok } of calls(file, read(file))) {
      assert.ok(ok, where);
      found.add(file + ' ' + kind);
    }
  }
  for (const path of [
    'tools/nfr_bench.mts tool',
    'tools/nfr_bench.mts body',
    'tools/edit_latency.mts tool',
    'tools/android_cli_latency.mts tool',
    'tools/viewer-up.mts tool',
    'tools/survey.mts body',
    'tools/board-check.mts tool',
    'tools/board-check.mts body',
    'fixtures/pearl-demo/stage.mts tool',
    'tools/resize-drag-lag.mjs body',
    'tools/readme-shots.mjs tool',
    'tests/viewer/workspace.mjs body',
    'tests/viewer/tabs.mjs body',
    'tests/viewer/resize.mjs body',
    'tests/viewer/system-bars.mjs tool',
    'tools/stop-worktree.mts tool',
    'tools/setup-offline.mts tool',
  ])
    assert.ok(found.has(path), path);
  for (const code of [
    "post('/focus',{index:0,interactive:true})",
    "prevue('stop',{file})",
    "checked('start',{classpath,watched})",
    "prevue('warmup',{file,varient})",
  ]) {
    assert.equal(calls('bad.mts', code)[0].ok, false);
  }
  assert.deepEqual(calls('dynamic.mts', "prevue('warmup',{file,...other});post('/focus',{...extra})"), []);
});

test('viewer route variants, required keys and completion responses stay distinct from agent requests', () => {
  for (const keys of [['size'], ['device', 'orientation']]) assert.ok(valid('/viewer/resize', keys, true));
  assert.ok(valid('/viewer/touch', ['x', 'y', 'type'], true));
  for (const keys of [['x'], ['x', 'y', 'action']]) assert.equal(valid('/viewer/touch', keys, true), false);
  for (const keys of [['size', 'device'], ['orientation']]) assert.equal(valid('/viewer/resize', keys, true), false);
  assert.equal(valid('/viewer/unknown', [], true), false);
  for (const route of posts)
    for (const path of globSync('src/server/app/src/test/contract/viewer.' + route.name + '*.json')) {
      const { status, example } = JSON.parse(read(path));
      assert.equal(status, 200);
      assert.ok(!('exitCode' in example));
      if (route.completion === 'accepted') assert.deepEqual(example, { ok: true });
      if (route.reply === 'open' && !example.ok) assert.ok('message' in example);
      if (route.reply === 'point' && example.ok) assert.ok('ref' in example);
    }
});

test('help, recovery and public input examples agree with declared commands', () => {
  const pages = [
    JSON.stringify(tools),
    ...['ko', 'en'].map((lang) => read('src/clients/viewer/assets/strings/' + lang + '.json')),
  ];
  for (const path of globSync('*.txt', { cwd: 'src/mcp/help' })) {
    const text = help({ topic: path.slice(0, -4) });
    pages.push(text);
    for (const line of text.split('\n'))
      if (line.trim().startsWith('{"tool":')) {
        const call = JSON.parse(line);
        if (call.arguments.project) call.arguments.project = tmpdir();
        validateAgentInput(call.tool, call.arguments);
      }
  }
  for (const page of pages) assert.doesNotMatch(page, /\bprevue (?:[a-z]+|<)|--[a-z]|outside the sandbox/);
  for (const spec of commands.values()) {
    assert.throws(() => prepare(spec.name, { unknown: true }));
    for (const arg of spec.args)
      if (['number', 'count'].includes(arg.kind)) {
        const bad: unknown[] = ['two', true];
        if ('min' in arg && arg.min !== undefined) bad.push(arg.min - 1);
        if ('max' in arg && arg.max !== undefined) bad.push(arg.max + 1);
        for (const value of bad) assert.throws(() => validateAgentInput(spec.name as Command, { [arg.name]: value }));
      }
  }
  const file = import.meta.filename;
  for (const stale of [['resources'], ['compile'], ['resources', 'compile']]) {
    const [data] = doctor(
      { module: ':lib', classpath: '/cp', resourcesFrom: ':app', resourcesClasspath: '/app' },
      0,
      true,
      '',
      file,
      ':lib',
      false,
      '',
      {},
      [],
      stale,
    );
    assert.equal('ask' in data, stale.includes('compile'));
    assert.deepEqual(data.nextCall, { tool: 'warmup', arguments: { file, resourcesFrom: ':app', background: true } });
    prepare('warmup', data.nextCall.arguments);
  }
  const [blocked] = doctor({}, 0, false, '', file, '', true, 'blocked', {});
  assert.ok(blocked.networkBlocked && blocked.tell && !blocked.nextCall);
});

test('only known dispatch sites name commands and only server flags leave the launcher', () => {
  const allowed: Record<string, string> = {
    'clients/agent/answer': 'show warmup',
    'clients/agent/index': 'open previews selection show status',
    'clients/agent/launcher': 'log',
    'clients/agent/server': 'status',
    'clients/agent/show': 'show',
    'mcp/result': 'board',
    'launcher/auth': 'close',
    'launcher/background': 'close log show start',
    'launcher/common': 'setup warmup',
    'launcher/discovery': 'doctor paths previews setup stop warmup',
    'launcher/hostFiles': 'close',
    'launcher/launcher': 'doctor log paths setup start stop warmup',
    'launcher/plan': 'doctor setup show start warmup',
    'launcher/preparationHost': 'close open',
    'launcher/prepare': 'close start status warmup',
    'launcher/process': 'close',
    'launcher/project': 'warmup',
    'launcher/runtime': 'close setup warmup',
    'launcher/seats': 'doctor',
    'launcher/warmup': 'close log start warmup',
    'launcher/windowsPermissions': 'close',
    'launcher/windowsProcess': 'close',
    'launcher/worker': 'log setup start warmup',
  };
  const flag = (name: string) => '--' + name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
  const flags = new Set(
    contract.commands.flatMap((spec) => [...spec.args, ...contract.shared].map((arg) => flag(arg.name))),
  );
  const start = commands.get('start')!.args.filter((arg) => arg.name !== 'noOpen');
  const expected = start.map((arg) => flag(arg.name));
  assert.deepEqual(serverFlags(Object.fromEntries(start.map((arg) => [arg.name, true]))).sort(), expected.sort());
  assert.deepEqual(
    serverFlags({ classpath: '/cp.json', show: '/A.kt', watch: ['/a', '/b'], noWatch: true, idle: '5m', noOpen: true }),
    ['--classpath', '/cp.json', '--show', '/A.kt', '--watch', '/a', '--watch', '/b', '--no-watch', '--idle', '5m'],
  );
  for (const file of globSync('src/{launcher,mcp,clients/agent}/src/**/*.ts')) {
    if (file.endsWith('.test.ts')) continue;
    const key = file.slice(4, -3).replace('/src/', '/');
    visit(file, read(file), (node) => {
      if (!ts.isStringLiteral(node) || ts.isLiteralTypeNode(node.parent) || ts.isElementAccessExpression(node.parent))
        return;
      if (commands.has(node.text)) assert.ok(allowed[key]?.split(' ').includes(node.text), file + ' ' + node.text);
      if (key.startsWith('launcher/') && flags.has(node.text) && node.text !== '--offline') {
        assert.ok(
          (key === 'launcher/server' && [...expected, '--viewer', '--root'].includes(node.text)) ||
            node.text === '--port',
          file + ' ' + node.text,
        );
      }
    });
  }
  assert.match(
    read('src/server/app/src/main/kotlin/prevue/server/lifecycle/Main.kt'),
    /Respawn.start\("prevue.server.MainKt"/,
  );
});
