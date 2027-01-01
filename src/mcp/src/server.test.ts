import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { Server } from './server.ts';

const project = import.meta.dirname;
const answer = { text: '', log: '', code: 0, data: { ok: true, exitCode: 0 } };
const call = (id: string | number, name: string, args: object) => ({ id, method: 'tools/call', params: { name, arguments: args } });
const cancel = (requestId: string | number) => ({ method: 'notifications/cancelled', params: { requestId } });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it('speaks only JSON on stdio, recovers from invalid requests and runs the connected agent', async () => {
  const home = mkdtempSync(join(tmpdir(), 'prevue-stdio-'));
  // A preloaded IPC listener disables Node's buffering before the worker installs its receiver.
  const preload = join(home, 'listener.cjs');
  writeFileSync(preload, `if (process.send) process.once('message', () => {});`);
  vi.stubEnv('NODE_OPTIONS', `--require "${preload.replaceAll('\\', '/')}"`);
  const child = spawn(process.execPath, [join(project, 'index.ts')], {
    env: { ...process.env, HOME: home, PREVUE_HOME: home, PREVUE_PORT: '29001', PREVUE_PORT_BASE: '29001' },
  });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  async function exchange(request: object) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...request }) + '\n');
    const line = await lines.next();
    if (line.done) throw new Error('MCP closed stdout');
    const reply = JSON.parse(line.value);
    expect(reply.jsonrpc).toBe('2.0');
    return reply;
  }
  try {
    child.stdin.write('bad json\n[]\n{"method":"notifications/initialized"}\n');
    const init = await exchange({ id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    expect(init.result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'prevue' } });
    expect(init.result.instructions).toBeUndefined();
    expect((await exchange({ id: 1, method: 'tools/list' })).result.tools).toHaveLength(23);
    expect((await exchange({ id: [], method: 'ping' })).error.code).toBe(-32600);
    expect((await exchange({ id: 'a', method: 'other' })).error.code).toBe(-32601);
    expect((await exchange({ id: 2, method: 'tools/call', params: [] })).error.code).toBe(-32602);
    expect((await exchange(call(3, 'status', {}))).result.isError).toBe(true);
    expect((await exchange(call(4, 'help', { topic: 'show' }))).result.content[0].text).toContain('show inputSchema');
    const log = await exchange(call(5, 'log', { project: home }));
    expect(log.result.isError).toBe(false);
    expect(log.result.content).toEqual([
      { type: 'text', text: expect.stringContaining('server-29001.log') }, { type: 'text', text: 'exit 1' },
    ]);
    mkdirSync(join(home, 'servers'), { recursive: true });
    writeFileSync(join(home, 'servers/server-29001.log'), '한'.repeat(400000));
    const large = await exchange(call(7, 'log', { project: home, lines: 2000 }));
    expect(large.result).toEqual({
      isError: false, content: [{ type: 'text', text: '한'.repeat(60000) + '\n[truncated: 340000 more characters]' }],
    });
    expect(await exchange({ id: 6, method: 'ping' })).toMatchObject({ id: 6, result: {} });
    child.stdin.end();
    expect(await closed).toEqual([0, null]);
  } finally {
    child.kill();
    await closed;
    rmSync(home, { recursive: true, force: true });
  }
}, 10000);

it('cancels only the matching ID while overlapping calls keep their project and language', async () => {
  const send = vi.fn();
  const other = join(project, '..');
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const server = new Server(send, async ({ cwd, given }, signal) => {
    await pending;
    signal.throwIfAborted();
    return { ...answer, data: { cwd, lang: given.lang } };
  });
  server.handle(call(1, 'status', { project, lang: 'ko' }));
  server.handle(call('1', 'status', { project: other, lang: 'ja' }));
  server.handle(cancel(1));
  server.handle({ method: 'ping', id: 2 });
  expect(send).toHaveBeenCalledExactlyOnceWith({ jsonrpc: '2.0', id: 2, result: {} });
  release();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  expect(send.mock.calls[1][0]).toMatchObject({ id: '1', result: { content: [
    { type: 'text', text: JSON.stringify({ cwd: other, lang: 'ja' }) },
  ] } });
  await server.close();
});

it('separates invalid input, system errors and internal failures', async () => {
  const send = vi.fn();
  const run = vi.fn().mockRejectedValueOnce(Object.assign(new Error('missing'), { code: 'ENOENT' }))
    .mockRejectedValueOnce(new Error('unexpected'));
  const server = new Server(send, run);
  server.handle(call(1, 'focus', { project, index: 0, folded: true }));
  server.handle(call(2, 'status', { project }));
  server.handle(call(3, 'status', { project }));
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
  expect(run).toHaveBeenCalledTimes(2);
  expect(send.mock.calls.map(([reply]) => reply)).toMatchObject([
    { id: 1, result: { isError: true } }, { id: 2, result: { isError: true } }, { id: 3, error: { code: -32603 } },
  ]);
  await server.close();
});

it('does not claim that a timed-out worker stopped when termination failed', async () => {
  vi.useFakeTimers();
  const send = vi.fn();
  const server = new Server(send, (_, signal) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('job unavailable')), { once: true });
  }));
  server.handle(call(1, 'paths', {}));
  await vi.advanceTimersByTimeAsync(120000);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    id: 1, result: { isError: true, content: [{ type: 'text', text: expect.stringContaining('may still be running') }] },
  }));
  await server.close();
});

it.each(['cancel', 'timeout', 'eof'])('drains the launcher worker and its child on %s', async reason => {
  const root = mkdtempSync(join(tmpdir(), 'prevue-mcp-worker-'));
  vi.stubEnv('HOME', root);
  vi.stubEnv('PREVUE_HOME', join(root, 'home'));
  const marker = join(root, 'started');
  const hold = 'require("node:fs").writeFileSync(process.env.HOME + "/started", JSON.stringify([process.ppid, process.pid]));' +
    'require("node:net").createServer().listen(0, "127.0.0.1")';
  if (process.platform === 'win32') {
    const preload = join(root, 'hold.cjs');
    writeFileSync(preload, `process.once('message', () => {
      require('node:child_process').execFileSync(process.execPath, ['-e', ${JSON.stringify(hold)}],
        { env: { ...process.env, NODE_OPTIONS: '' }, timeout: 15000 });
    });`);
    vi.stubEnv('NODE_OPTIONS', `--require "${preload.replaceAll('\\', '/')}"`);
  } else {
    vi.stubEnv('PATH', root + ':' + process.env.PATH);
    writeFileSync(join(root, 'du'), '#!/usr/bin/env node\n' + hold, { mode: 0o755 });
  }
  const send = vi.fn();
  const server = new Server(send);
  try {
    if (reason === 'timeout') vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.handle(call(1, 'paths', {}));
    for (let i = 0; !existsSync(marker) && i < 400; i++) await delay(20);
    const pids = JSON.parse(readFileSync(marker, 'utf8'));
    if (reason === 'timeout') {
      vi.advanceTimersByTime(120000);
      vi.useRealTimers();
      await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1), { timeout: 6000 });
      expect(send.mock.calls[0][0].result).toMatchObject({
        isError: true, content: [{ text: expect.stringContaining('did not finish in 120 seconds') }],
      });
    } else if (reason === 'cancel') {
      server.handle({ method: 'ping', id: 2 });
      expect(send).toHaveBeenCalledExactlyOnceWith({ jsonrpc: '2.0', id: 2, result: {} });
      send.mockClear();
      server.handle(cancel(1));
      await vi.waitFor(() => expect(() => process.kill(pids[0], 0)).toThrow(), { timeout: 6000 });
    }
    await server.close();
    for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow();
    if (reason !== 'timeout') expect(send).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
    await server.close();
    rmSync(root, { recursive: true, force: true });
  }
}, 20000);
