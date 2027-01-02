import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  accessSync,
  constants,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { bakeClient } from '../../tools/bake-client.mts';
import { help, tools } from '../../src/mcp/src/tools.ts';
import { fixture } from './fixture-server.mts';

function bake(output: string) {
  bakeClient(output);
  assert.equal(existsSync(join(output, 'cli')), false);
  assert.deepEqual(readdirSync(join(output, 'bin')), ['prevue-mcp', 'prevue-mcp.cmd']);
  assert.deepEqual(readdirSync(join(output, 'runtime/contract')), ['commands.json']);
  assert.deepEqual(readdirSync(join(output, 'runtime/clients')), ['agent.js']);
  accessSync(join(output, 'bin/prevue-mcp'), constants.X_OK);
  assert.ok(existsSync(join(output, 'runtime/launcher/worker.js')));
  assert.deepEqual(globSync('**/{*.py,*.pyc,*.ts,node_modules,cli.md}', { cwd: output }), []);
  return new Map(
    globSync('**/*', { cwd: output, withFileTypes: true })
      .filter((file) => file.isFile())
      .map((file) => {
        const path = join(file.parentPath, file.name);
        return [path.slice(output.length), readFileSync(path)];
      }),
  );
}

test('invalid destinations leave the previous client intact and cannot overwrite linked files', (t) => {
  const parent = mkdtempSync(join(tmpdir(), 'prevue-bad-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  for (const invalid of ['runtime', 'bin', 'skills', 'cli', 'VERSION']) {
    const output = join(parent, invalid);
    mkdirSync(output);
    if (invalid === 'cli') mkdirSync(join(output, 'cli'));
    else symlinkSync(parent, join(output, invalid));
    writeFileSync(join(output, 'old'), 'keep');
    assert.throws(() => bakeClient(output));
    assert.equal(readFileSync(join(output, 'old'), 'utf8'), 'keep');
    assert.deepEqual(readdirSync(output).sort(), [invalid, 'old'].sort());
  }
});

test('a clean and upgraded distribution serve the same MCP responses with only Node on PATH', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'prevue dist '));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const old = join(home, 'old'),
    fresh = join(home, 'fresh install');
  for (const name of [
    'bin/prevue',
    'cli/clients/cli/main.py',
    'cli/help/index.txt',
    'runtime/launcher/worker.py',
    'runtime/mcp/prevue_mcp.py',
    'runtime/clients/agent/commands.py',
    'runtime/contract/viewer.json',
    'runtime/clients/sdk/commands.py',
    'skills/codex/prevue/cli.md',
    'skills/agy/prevue/SKILL.md',
  ]) {
    mkdirSync(dirname(join(old, name)), { recursive: true });
    writeFileSync(join(old, name), 'old');
  }
  const picture = join(home, 'card.png');
  const data = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  writeFileSync(picture, Buffer.from(data, 'base64'));
  symlinkSync(picture, join(old, 'bin/prevue-mcp'));
  assert.deepEqual(bake(old), bake(fresh));
  assert.equal(readFileSync(picture).toString('base64'), data);
  const card = { ok: true, outcome: 'Done', exitCode: 0, rendered: true, fresh: true, image: picture };
  const { port } = await fixture(t, { home, root: fresh, card });
  const path = join(home, 'only node');
  mkdirSync(path);
  symlinkSync(process.execPath, join(path, 'node'));
  const env = {
    ...process.env,
    PATH: path,
    HOME: home,
    PREVUE_HOME: home,
    PREVUE_PORT: String(port),
    HOMEBREW_PREFIX: join(home, 'none'),
  };
  const input = { project: home, index: 0 };
  for (const folder of [resolve('src/mcp'), fresh, old]) {
    const child = spawn(join(folder, 'bin/prevue-mcp'), [], {
      cwd: home,
      env,
      timeout: 20000,
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    const exit = once(child, 'exit');
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    let id = 0;
    async function ask(method: string, params: object) {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
      const next = await lines.next();
      assert.ok(!next.done, folder);
      const result = JSON.parse(next.value);
      assert.equal(result.id, id);
      return result.result;
    }
    const call = (name: string, args: object) => ask('tools/call', { name, arguments: args });
    try {
      assert.equal((await ask('initialize', { protocolVersion: '2025-06-18' })).protocolVersion, '2025-06-18');
      child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
      assert.deepEqual((await ask('tools/list', {})).tools, tools);
      assert.equal((await call('help', { topic: 'show' })).content[0].text, help({ topic: 'show' }));
      assert.ok((await call('show', { target: 'relative.kt' })).isError);
      assert.match((await call('status', { project: 'relative/path' })).content[0].text, /absolute path/);
      const result = await call('card', input);
      assert.equal(result.isError, false);
      assert.deepEqual(JSON.parse(result.content[0].text), card);
      assert.deepEqual(result.content[1], { type: 'image', mimeType: 'image/png', data });
    } finally {
      child.stdin.end();
      assert.equal((await exit)[0], 0);
    }
  }
  renameSync(join(old, 'runtime/mcp'), join(home, 'unused'));
  const result = await promisify(execFile)(
    process.execPath,
    [resolve('tools/dev_client.mts'), JSON.stringify(['card', input, { plugin: old, port }])],
    { cwd: home, env, timeout: 20000 },
  );
  assert.deepEqual(JSON.parse(result.stdout), card);
});

test('Windows source and baked commands serve MCP', { skip: process.platform !== 'win32' }, (t) => {
  const home = mkdtempSync(join(tmpdir(), 'prevue dist '));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const output = join(home, 'built client');
  bake(output);
  const requests = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
    { id: 3, method: 'tools/call', params: { name: 'help', arguments: { topic: 'stop' } } },
    { id: 4, method: 'tools/call', params: { name: 'show', arguments: { target: 'relative.kt' } } },
  ];
  const input = requests.map((request) => JSON.stringify({ jsonrpc: '2.0', ...request }) + '\n').join('');
  for (const folder of [resolve('src/mcp'), output]) {
    const entry = join(folder, 'bin/prevue-mcp.cmd');
    const done = spawnSync('cmd.exe', ['/d', '/s', '/c', `""${entry}""`], {
      input, cwd: home, windowsVerbatimArguments: true, encoding: 'utf8', timeout: 20000,
    });
    assert.equal(done.status, 0, done.stderr);
    const results = new Map(done.stdout.trim().split(/\r?\n/).map((line) => {
      const { id, result } = JSON.parse(line);
      return [id, result] as const;
    }));
    assert.equal(results.get(1).protocolVersion, '2025-06-18');
    assert.equal(results.get(1).serverInfo.version, readFileSync('plugin/VERSION', 'utf8').trim());
    assert.deepEqual(results.get(2).tools, tools);
    assert.match(results.get(3).content[0].text, /failedPreparing/);
    assert.ok(results.get(4).isError);
  }
});
