import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { privateFolder } from './auth.ts';
import { windows } from './host.ts';
import { readPrivateFile } from './windowsPermissions.ts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let home: string;
let base: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'prevue prepare-'));
  home = join(base, 'home');
  vi.resetModules();
  vi.stubEnv('PREVUE_HOME', home);
  privateFolder(home);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(base, { recursive: true, force: true });
});

it('resolves source files and leaves fileless warmups and preview names intact', async () => {
  const { targetFile } = await import('./prepare.ts');
  expect(targetFile('warmup', { module: ':ui', project: '/repo', show: true })).toBe('');
  expect(targetFile('start', { show: 'demo.Card#4' })).toBe('demo.Card');
  const file = join(home, 'Card View.kt');
  writeFileSync(file, '');
  expect(targetFile('start', { show: file + '#2' })).toBe(realpathSync(file));
});

it('keeps the request identity and hands off only to this checkout', async () => {
  const { handoff, reattached, reattaching } = await import('./prepare.ts');
  const auth = await import('./auth.ts');
  const { ROOT } = await import('./common.ts');
  const state = {
    phase: 'environment', server: 'http://127.0.0.1:19888/', id: 'a'.repeat(32), file: '/a b/File.kt', started: 100,
    status: 'http://127.0.0.1:19889/preparation/request', lang: 'ko',
  };
  const request = vi.spyOn(auth, 'request').mockResolvedValue([JSON.stringify({ root: ROOT }), '200', 0]);
  const query = new URL(await handoff(state) as string).searchParams;
  expect(Object.fromEntries(query)).toEqual({
    file: state.file, started: '100', id: state.id, preparationStatus: state.status, phase: 'environment', prepare: '1', lang: 'ko',
  });
  expect(await handoff({ ...state, phase: 'failure' })).not.toContain('phase=');
  request.mockResolvedValue(['{"root":"/another"}', '200', 0]);
  expect(await handoff(state)).toBeNull();
  request.mockResolvedValue(['{"viewers":1}', '200', 0]);
  expect(await reattached(state.server + '?a=b')).toBe(true);
  expect(await reattaching('warmup', '19888')).toBe(true);
  request.mockResolvedValue(['{"viewers":0}', '200', 0]);
  expect(await reattaching('warmup', '19888')).toBe(false);
  expect(await reattached(state.server, 0.1)).toBe(false);
  request.mockClear();
  expect(await handoff({ ...state, server: 'http://other/' })).toBeNull();
  expect(await reattached('http://other/')).toBe(false);
  expect(request).not.toHaveBeenCalled();
});

it('consumes a recent reattachment mark once', async () => {
  const { reattaching } = await import('./prepare.ts');
  mkdirSync(join(home, 'servers'));
  const marker = join(home, 'servers', 'reattach-19888');
  writeFileSync(marker, String(Date.now() / 1000));
  expect(await reattaching('start', '19888')).toBe(true);
  expect(await reattaching('start', '19888')).toBe(false);
  writeFileSync(marker, String(Date.now() / 1000 - 121));
  expect(await reattaching('start', '19888')).toBe(false);
});

it('exposes private progress only to a signed viewer request and consumes the challenge once', async () => {
  const { ROOT } = await import('./common.ts');
  const { updateState } = await import('./prepare.ts');
  const directory = join(home, 'preparations', 'request-test');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const state = { id: 'a'.repeat(32), owner: process.pid, phase: 'project', root: ROOT };
  writeFileSync(join(directory, 'state.json'), JSON.stringify(state));
  const module = pathToFileURL(join(import.meta.dirname, 'prepare.ts')).href;
  const server = spawn(process.execPath, [
    '--input-type=module', '-e', 'import { serve } from ' + JSON.stringify(module) + '; await serve(process.argv[1]);', directory,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  server.stderr.setEncoding('utf8').on('data', part => { stderr += part; });
  const closed = once(server, 'close');
  try {
    const metadata = join(directory, 'server.json');
    await vi.waitFor(() => expect(existsSync(metadata), stderr).toBe(true), { timeout: 5000 });
    const { port } = JSON.parse(readFileSync(metadata, 'utf8'));
    const secret = join(directory, 'viewer');
    if (windows) expect(readPrivateFile(secret)).toMatch(/^[a-f0-9]{64}$/);
    else expect(statSync(secret).mode & 0o777).toBe(0o600);
    const key = Buffer.from(readFileSync(secret, 'utf8'), 'hex');
    const sign = (text: string) => createHmac('sha256', key).update(text).digest('hex');
    const base = 'http://127.0.0.1:' + port;
    const path = '/viewer/request';
    const post = (extra: Record<string, string>) => fetch(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'null', ...extra }, body: '{}',
    });
    for (const resource of ['/state.json', '/preparation/wrong', '/preparation/' + state.id,
      '/js/messages.js', '/js/react.js', '/fonts/PretendardVariable.woff2', '/runtime/launcher/worker.js']) {
      expect((await fetch(base + resource)).status).toBe(404);
    }
    const denied = await fetch(base + '/');
    expect(denied.status).toBe(401);
    const guidance = await denied.text();
    expect(guidance).toContain('다시 열어');
    expect(guidance).toContain('Ask your agent to reopen');
    expect(guidance).not.toMatch(/prevue open|[a-f0-9]{64}/);
    for (const Origin of [base, 'http://127.0.0.1:1', 'null']) {
      const denied = await post({ Origin });
      expect(denied.status).toBe(Origin === 'null' ? 401 : 403);
      expect(denied.headers.has('access-control-allow-origin')).toBe(false);
    }
    const nonce = randomBytes(32).toString('hex');
    const hello = await post({ 'X-Prevue-Challenge': nonce });
    expect(hello.headers.get('content-length')).toBe('129');
    const [challenge, proof] = (await hello.text()).split(':');
    expect(proof).toBe(sign(['hello', port, nonce, challenge].join('\n')));
    updateState(directory, { phase: 'environment' });
    const signed = { 'X-Prevue-Proof': challenge + ':' + sign(['request', port, challenge, 'POST', path, '{}'].join('\n')) };
    const answer = await post(signed);
    const text = await answer.text();
    expect(answer.headers.get('x-prevue-reply')).toBe(sign(['response', challenge, '200', text].join('\n')));
    expect(JSON.parse(text)).toMatchObject({ id: state.id, phase: 'environment', status: base + '/preparation/' + state.id });
    expect((await post(signed)).status).toBe(401);
  } finally {
    if (windows && existsSync(directory)) writeFileSync(join(directory, 'stop.request'), '');
    else server.kill();
    await closed;
  }
  expect(existsSync(directory)).toBe(false);
}, 10_000);

it.each([true, false])('hands warmup arguments to one start and preserves rendered=%s', async rendered => {
  const common = await import('./common.ts');
  const auth = await import('./auth.ts');
  const prep = await import('./prepare.ts');
  const file = join(home, 'Preview File.kt');
  writeFileSync(file, '');
  vi.spyOn(auth, 'request').mockResolvedValue(['', '000', 7]);
  const work = vi.spyOn(common, 'workerArgv').mockImplementation((_call, command) => {
    const result = command === 'warmup'
      ? { ok: true, classpath: '/ui dump.json', resourcesClasspath: '/app dump.json', module: ':ui', variant: 'debug' }
      : { ok: false, outcome: 'BoardDone', rendered, fresh: null, exitCode: 1 };
    return [process.execPath, '-e', 'process.stdout.write(process.argv[1]);process.exitCode=Number(process.argv[2]);',
      JSON.stringify(result), result.ok ? '0' : '1'];
  });
  const call = { cwd: home, by: 'agent', detail: false, mcp: false, lang: 'ko', background: '', preparation: '', portBase: 19888 };
  const [result, code] = await prep.run('warmup', '19888', { file, show: true, noOpen: true }, call);
  expect(code).toBe(1);
  expect(work).toHaveBeenCalledTimes(2);
  const directory = work.mock.calls[0][0].preparation;
  const { pid } = JSON.parse(readFileSync(join(directory, 'server.json'), 'utf8'));
  try {
    expect(work.mock.calls[0].slice(1)).toEqual(['warmup', { file }, '']);
    expect(work.mock.calls[1].slice(1)).toEqual(['start', {
      classpath: '/ui dump.json', resourcesFrom: '/app dump.json', show: realpathSync(file), noOpen: true,
    }, '']);
    expect(result).toMatchObject({
      ok: false, rendered, fresh: null, opened: false, preparationViewer: expect.stringContaining('lang=ko'),
      preparation: { module: ':ui', variant: 'debug', classpath: '/ui dump.json' },
    });
    const state = JSON.parse(readFileSync(join(directory, 'state.json'), 'utf8'));
    expect(state.phase).toBe(rendered ? 'environment' : 'failure');
    expect(state.finished).toBeGreaterThan(0);
  } finally {
    if (windows) await prep.stopServers();
    else process.kill(pid, 'SIGTERM');
    await vi.waitFor(() => expect(existsSync(directory)).toBe(false), { timeout: 5000 });
  }
}, 20_000);

it('ends a stalled preparation server, keeps its log and skips the build', async () => {
  const common = await import('./common.ts');
  const prep = await import('./prepare.ts');
  vi.stubEnv('PREVUE_PREPARATION_WAIT', '1');
  vi.spyOn(common, 'workerArgs').mockReturnValue([
    process.execPath, '-e', 'process.stderr.write("slow boot");setInterval(() => {}, 1000)',
  ]);
  const work = vi.spyOn(common, 'workerArgv');
  const call = { cwd: home, by: 'agent', detail: false, mcp: false, lang: '', background: '', preparation: '', portBase: 19888 };
  const [result, code] = await prep.run('warmup', '19888', { module: ':ui', show: true, noOpen: true }, call);
  const log = join(home, 'servers', 'preparation-server-19888.log');
  expect(code).toBe(1);
  expect(result).toMatchObject({ ok: false, error: expect.stringContaining('Ask your agent'), log });
  expect(readFileSync(log, 'utf8')).toContain('slow boot');
  expect(work).not.toHaveBeenCalled();
});

it('records interruption in the preparation state and never starts after a stopped warmup', async () => {
  const common = await import('./common.ts');
  const auth = await import('./auth.ts');
  const prep = await import('./prepare.ts');
  vi.spyOn(auth, 'request').mockResolvedValue(['', '000', 7]);
  const ready = join(home, 'ready');
  const work = vi.spyOn(common, 'workerArgv').mockReturnValue([
    process.execPath, '-e', 'require("node:fs").writeFileSync(process.argv[1], "ready");setInterval(() => {}, 1000)', ready,
  ]);
  const call = { cwd: home, by: 'agent', detail: false, mcp: false, lang: '', background: '', preparation: '', portBase: 19888 };
  const previous = new Set(process.listeners('SIGTERM'));
  const running = prep.run('warmup', '19888', { module: ':ui', show: true, noOpen: true }, call);
  const interrupt = process.listeners('SIGTERM').find(fn => !previous.has(fn));
  try {
    await vi.waitFor(() => expect(existsSync(ready)).toBe(true), { timeout: 5000 });
  } finally {
    interrupt?.('SIGTERM');
  }
  const [, code] = await running;
  const directory = work.mock.calls[0][0].preparation;
  const { pid } = JSON.parse(readFileSync(join(directory, 'server.json'), 'utf8'));
  try {
    expect(code).toBe(130);
    expect(work).toHaveBeenCalledTimes(1);
    const state = JSON.parse(readFileSync(join(directory, 'state.json'), 'utf8'));
    expect(state).toMatchObject({ phase: 'failure', errorKey: 'prep.stopped' });
    if (windows) {
      prep.updateState(directory, { root: 'other' });
      await prep.stopServers();
      expect(existsSync(join(directory, 'stop.request'))).toBe(false);
      prep.updateState(directory, { root: common.ROOT });
    } else {
      const records = await import('./records.ts');
      const command = common.workerArgs({ command: 'serve', directory }).join(' ');
      vi.spyOn(records, 'commandOf').mockReturnValueOnce(command + '-other');
      await prep.stopServers();
      expect(existsSync(directory)).toBe(true);
      vi.spyOn(records, 'commandOf').mockReturnValueOnce(command);
    }
    await prep.stopServers();
    await vi.waitFor(() => expect(existsSync(directory)).toBe(false), { timeout: 5000 });
  } finally {
    if (existsSync(directory)) {
      if (windows) writeFileSync(join(directory, 'stop.request'), '');
      else process.kill(pid, 'SIGTERM');
    }
  }
}, 20_000);

it.each([true, false])('waits for a delayed preparation server and preserves a fileless result with success=%s', async success => {
  const common = await import('./common.ts');
  const auth = await import('./auth.ts');
  const prep = await import('./prepare.ts');
  vi.spyOn(auth, 'request').mockResolvedValue(['', '000', 7]);
  const original = common.workerArgs;
  vi.spyOn(common, 'workerArgs').mockImplementation(input => {
    const [node, module, ...args] = original(input);
    return [node, '--input-type=module', '-e', 'await new Promise(done => setTimeout(done, 100));' +
      'await import(process.argv[1]);', module, ...args];
  });
  const work = vi.spyOn(common, 'workerArgv').mockImplementation((_call, command) => {
    const output = !success ? { ok: false, error: 'build failed' } :
      command === 'warmup' ? { ok: true, classpath: '/dump.json' } : { module: ':ui', viewers: 0 };
    return [process.execPath, '-e', 'console.log(process.argv[1])', JSON.stringify(output)];
  });
  const call = { cwd: home, by: 'agent', detail: false, mcp: false, lang: '', background: '', preparation: '', portBase: 19888 };
  const [result, code] = await prep.run('warmup', '19888', { module: ':ui', noOpen: true }, call);
  expect(work).toHaveBeenCalledTimes(success ? 2 : 1);
  const directory = work.mock.calls[0][0].preparation;
  const { pid } = JSON.parse(readFileSync(join(directory, 'server.json'), 'utf8'));
  try {
    const state = JSON.parse(readFileSync(join(directory, 'state.json'), 'utf8'));
    expect(state.file).toBe('');
    if (success) {
      expect(code).toBe(0);
      expect(result).not.toHaveProperty('ok');
      expect(state.phase).toBe('environment');
    } else {
      expect(code).toBe(1);
      expect(state).toMatchObject({ phase: 'failure', error: 'build failed' });
    }
  } finally {
    process.kill(pid, 'SIGTERM');
    await vi.waitFor(() => expect(existsSync(directory)).toBe(false), { timeout: 5000 });
  }
}, 15_000);
