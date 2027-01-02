import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { bakeClient } from '../../tools/bake-client.mts';
import { tools } from '../../src/mcp/src/tools.ts';

const root = join(import.meta.dirname, '../..');

test('all plugin manifests start the same MCP server with the expected environment', () => {
  const load = (name: string) => JSON.parse(readFileSync(join(root, 'plugin', name), 'utf8')).mcpServers;
  const claude = load('.claude-plugin/plugin.json').prevue;
  assert.equal(claude.command, 'sh');
  assert.deepEqual(claude.args, ['${CLAUDE_PLUGIN_ROOT}/bin/prevue-mcp']);
  const codex = load(load('.codex-plugin/plugin.json')).prevue;
  assert.partialDeepStrictEqual(codex, { command: 'sh', args: ['./bin/prevue-mcp'], cwd: '.' });
  for (const name of ['ANDROID_HOME', 'ANDROID_SDK_ROOT', 'JAVA_HOME', 'PREVUE_JDK', 'PREVUE_HOME', 'GRADLE_USER_HOME',
    'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY']) assert.ok(codex.env_vars.includes(name), name);
  const agy = load('mcp_config.json');
  assert.deepEqual(Object.keys(agy), ['prevue']);
  assert.partialDeepStrictEqual(agy.prevue, { command: 'sh', args: ['./bin/prevue-mcp'] });
});

test('the MCP shell launcher explains unsupported runtimes and searches PATH and both Homebrew layouts', t => {
  const tmp = mkdtempSync(join(tmpdir(), 'prevue-node-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const first = join(tmp, 'first');
  const second = join(tmp, 'other node');
  const prefix = join(tmp, 'home brew');
  const versioned = join(prefix, 'opt/node@24/bin');
  for (const dir of [first, second, join(prefix, 'bin'), versioned]) mkdirSync(dir, { recursive: true });
  const launch = () => spawnSync('/bin/sh', [join(root, 'src/mcp/bin/prevue-mcp')], {
    encoding: 'utf8', input: '{"jsonrpc":"2.0","id":1,"method":"ping"}\n', timeout: 30_000,
    env: { ...process.env, PATH: first + ':' + second, HOMEBREW_PREFIX: prefix },
  });
  const refuse = (reason: string) => {
    const result = launch();
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    for (const text of [reason, 'Node.js 24', 'https://nodejs.org/', 'restart']) assert.ok(result.stderr.includes(text), result.stderr);
  };
  const ping = () => {
    const result = launch();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { jsonrpc: '2.0', id: 1, result: {} });
  };
  refuse('not found');
  writeFileSync(join(first, 'node'), '#!/bin/sh\necho v23.11.0\n', { mode: 0o755 });
  refuse('v23.11.0');
  symlinkSync(process.execPath, join(prefix, 'bin/node'));
  ping();
  renameSync(join(prefix, 'bin/node'), join(versioned, 'node'));
  ping();
  writeFileSync(join(second, 'node'), '#!/bin/sh\nif [ "$1" = --version ]; then echo v24.0.0; else echo selected; fi\n', { mode: 0o755 });
  assert.equal(launch().stdout, 'selected\n');
});

test('the installed MCP answers every tool without a CLI and directs only Codex to the generated skill', async t => {
  const home = mkdtempSync(join(tmpdir(), 'prevue-direct-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dist = join(home, 'plugin'), project = join(home, 'repo');
  bakeClient(dist);
  assert.ok(!existsSync(join(dist, 'bin/prevue')));
  assert.ok(!existsSync(join(dist, 'cli')));
  mkdirSync(project);
  const file = join(project, 'Example.kt');
  writeFileSync(join(project, 'gradlew'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  writeFileSync(file, '');
  const examples: Record<string, object> = {
    show: { target: file }, wait: { files: [file], timeout: 1 }, close: { target: file }, previews: { file },
    card: { index: 0 }, reload: { files: [file] }, focus: { index: 0 }, touch: { at: 'A.kt:1' }, scroll: { amount: -1 },
    type: { text: '글자' }, doctor: { file }, start: { classpath: file }, warmup: { file }, stop: { project },
  };
  const child = spawn('/bin/sh', [join(dist, 'bin/prevue-mcp')], {
    cwd: home, env: { ...process.env, HOME: home, PREVUE_HOME: join(home, '.prevue'), NO_OPEN: '1', PREVUE_PORT: '',
      PREVUE_PORT_BASE: '29601', PREVUE_JDK: join(home, 'missing'), GRADLE_USER_HOME: join(home, 'gradle'),
      ANDROID_HOME: join(home, 'sdk') }, timeout: 60_000, stdio: ['pipe', 'pipe', 'inherit'],
  });
  const done = once(child, 'close');
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = (id: string, method: string, params: object) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  const read = async () => {
    const next = await lines.next();
    assert.ok(!next.done, 'MCP exited without answering');
    return JSON.parse(next.value);
  };
  try {
    const skill = join(dist, 'skills/codex/prevue/SKILL.md');
    assert.ok(existsSync(skill));
    const initialize = async (clientInfo: unknown) => {
      send('init', 'initialize', { clientInfo });
      return (await read()).result.instructions;
    };
    const codex = { name: 'codex-mcp-client', title: 'Codex' };
    const guide = await initialize(codex);
    assert.ok(guide.includes(skill));
    assert.ok(guide.includes('tools.mcp__prevue__<command>'));
    for (const client of [{ name: 'claude-code' }, { name: 'antigravity' }, {}, 'codex-mcp-client', null]) {
      assert.equal(await initialize(client), undefined);
    }
    renameSync(skill, join(home, 'unused.md'));
    assert.equal(await initialize(codex), undefined);
    const pending = new Set(tools.map(tool => tool.name));
    for (const { name, inputSchema } of tools) {
      const args = { ...(inputSchema.required?.includes('project') && { project }), ...examples[name] };
      send(name, 'tools/call', { name, arguments: args });
    }
    while (pending.size) {
      const reply = await read();
      assert.ok(pending.delete(reply.id), reply.id);
      assert.equal(reply.result?.isError, false, JSON.stringify(reply));
      assert.doesNotMatch(reply.result.content[0].text, /"(next|then)":/);
    }
  } finally {
    child.stdin.end();
    assert.equal((await done)[0], 0);
  }
});
