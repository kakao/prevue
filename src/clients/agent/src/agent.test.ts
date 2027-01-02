import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import contract from '../../../contract/commands.json' with { type: 'json' };
import { answered } from './answer.ts';
import { bindLauncher, runAgent, validateAgentInput, type AgentLauncher, type AgentInput, type Command, type Options } from './index.ts';

const root = join(import.meta.dirname, '../../../..');
const examples = join(root, 'src/server/app/src/test/contract');
const clientTests = join(root, 'tests/client');
const options: Options = { cwd: root, env: {} };
const target = { port: '9001', key: 'repo' };
const sourceFile = join(root, 'A.kt');
const inputs: { [C in Command]: AgentInput<C> } = {
  show: { target: sourceFile }, wait: { files: [sourceFile] }, close: { target: sourceFile }, previews: { of: 'Card' },
  board: {}, card: { index: 0 }, reload: {}, render: {}, selection: {}, focus: { index: 0 },
  touch: { x: 1, y: 2, action: 'long' }, scroll: { amount: -1 }, type: { text: '글자' }, open: {},
  doctor: { file: sourceFile }, start: { classpath: join(root, 'classes') }, setup: {}, warmup: {}, status: {}, log: {}, paths: {}, stop: {},
};

function fixture(name: string) {
  const { status, example } = JSON.parse(readFileSync(join(examples, name + '.json'), 'utf8'));
  return { status, body: example };
}

function wire({ status, body }: { status: number; body: unknown }): [string, string, number] {
  return [JSON.stringify(body), String(status), 0];
}

function launcher() {
  return {
    sandboxResponse: vi.fn<AgentLauncher['sandboxResponse']>().mockResolvedValue(undefined),
    discover: vi.fn<AgentLauncher['discover']>().mockResolvedValue(target),
    run: vi.fn<AgentLauncher['run']>().mockResolvedValue({ code: 0, data: { ok: true } }),
    checkedRequest: vi.fn<AgentLauncher['checkedRequest']>().mockResolvedValue(['', '000', 7]),
    unreachable: vi.fn<AgentLauncher['unreachable']>().mockReturnValue({ ok: false, server: false }),
    needsStart: vi.fn<AgentLauncher['needsStart']>().mockResolvedValue(false),
    startFor: vi.fn<AgentLauncher['startFor']>(),
    findPreview: vi.fn<AgentLauncher['findPreview']>().mockResolvedValue(null),
    markRecent: vi.fn<AgentLauncher['markRecent']>(),
    repoServers: vi.fn<AgentLauncher['repoServers']>().mockResolvedValue([]),
    openViewer: vi.fn<AgentLauncher['openViewer']>().mockResolvedValue(true),
  } satisfies AgentLauncher;
}

it('runs the workspace entry point in Node without a bundle or a TypeScript loader', () => {
  const program = `
    import { runAgent } from '@prevue/agent';
    const launcher = () => ({ sandboxResponse: async () => ({ ok: false, needsEscalation: true }) });
    const answer = await runAgent('setup', {}, launcher, { cwd: process.cwd(), env: {} });
    process.stdout.write(answer.data.outcome);
  `;
  expect(execFileSync(process.execPath, ['--input-type=module', '-e', program], { cwd: root, encoding: 'utf8' }))
    .toBe('NeedsEscalation');
});

it('requires native absolute filesystem arguments before dispatch', () => {
  const out = 'C:/tmp/dump.json';
  if (process.platform === 'win32') {
    expect(validateAgentInput('warmup', { out })).toMatchObject({ out });
    for (const rooted of ['\\repo\\Screen.kt', '/repo/Screen.kt', 'C:Screen.kt', '\\\\host']) {
      expect(() => validateAgentInput('warmup', { out: rooted })).toThrow('absolute path');
      expect(() => validateAgentInput('show', { target: rooted })).toThrow();
    }
    const target = '\\\\host\\share\\Screen.kt';
    expect(validateAgentInput('show', { target })).toMatchObject({ target });
  } else {
    expect(() => validateAgentInput('warmup', { out })).toThrow('absolute path');
    expect(() => validateAgentInput('wait', { files: [out] })).toThrow();
    expect(() => validateAgentInput('show', { target: out })).toThrow();
  }
});

it('dispatches every declared command with its defaults, body and timeout', async () => {
  expect(Object.keys(inputs)).toEqual(contract.commands.map(spec => spec.name));
  for (const spec of contract.commands) {
    const command = spec.name as Command;
    const runtime = launcher();
    const given = { ...inputs[command], ...(['show', 'wait'].includes(command) && { timeout: 50 }) };
    runtime.checkedRequest.mockResolvedValue(['{"exitCode":0,"ok":true}', '200', 0]);
    await runAgent(command, { ...inputs[command], lang: 'ko', ...(spec.takesProject && { project: root }) }, () => runtime, options);
    expect(runtime.discover).toHaveBeenCalledWith(command, {
      ...given, lang: 'ko', ...(spec.takesProject && { project: root }),
    }, undefined);
    if (spec.runs === 'launcher') {
      expect(runtime.run).toHaveBeenCalledWith(command, runtime.discover.mock.calls[0][1], target);
      expect(runtime.checkedRequest).not.toHaveBeenCalled();
    } else if (spec.runs === 'client') {
      expect(runtime.checkedRequest).toHaveBeenCalledWith('9001', '/status', 2, undefined);
      expect(runtime.openViewer).toHaveBeenCalledWith('http://127.0.0.1:9001/?lang=ko', false);
    } else {
      const post = spec.route?.method === 'POST';
      const [port, path, timeout, payload] = runtime.checkedRequest.mock.calls[0];
      expect([port, path, timeout]).toEqual(['9001', spec.route?.path, post ? 120 + (given.timeout ?? 0) : 5]);
      expect(payload && JSON.parse(payload)).toEqual(post ? { ...given, by: 'agent' } : undefined);
      expect(runtime.run).not.toHaveBeenCalled();
    }
  }
});

const records = readdirSync(examples).filter(file => file.endsWith('.json') && file !== 'selection.post.json' &&
  contract.commands.some(spec => spec.route && spec.name === file.split('.')[0]));

it.each(records)('preserves the command verdict and payload of %s', async file => {
  const name = file.slice(0, -5);
  const command = name.split('.')[0] as Command;
  const runtime = launcher();
  const response = fixture(name);
  runtime.checkedRequest.mockResolvedValue(wire(response));
  const answer = await runAgent(command, inputs[command], () => runtime, options);
  const viewer = command === 'show' && response.body.tab ? { viewer: 'http://127.0.0.1:9001/' } : {};
  expect(answer.code).toBe(response.body.exitCode);
  expect(answer.data).toEqual({ ...response.body, ...viewer });
  expect(runtime.checkedRequest).toHaveBeenCalledTimes(1);
  expect(runtime.startFor).not.toHaveBeenCalled();
});

it('matches existing golden outputs for drawing and waiting', async () => {
  for (const [name, scenario] of Object.entries({
    'show.file': 'show-file', wait: 'wait-done', 'wait.interactive': 'wait-interactive', 'wait.timeout': 'wait-timeout',
    'wait.compile-failure': 'wait-compile', 'reload.compile-failure': 'reload-compile', reload: 'reload-done',
    render: 'render-done', 'card.force': 'card-redrawn',
  })) {
    const command = name.split('.')[0] as Command;
    const runtime = launcher();
    runtime.checkedRequest.mockResolvedValue(wire(fixture(name)));
    const { code, data } = await runAgent(command, inputs[command], () => runtime, options);
    const golden = JSON.parse(readFileSync(join(clientTests, 'golden', scenario + '.json'), 'utf8').replaceAll('<port>', '9001'));
    expect({ exit: code, stdout: data }, scenario).toEqual(golden);
  }
});

it('matches the shared outcome table including the response header, follow-up and changed flags', async () => {
  const rows = readFileSync(join(examples, 'outcomes.tsv'), 'utf8').trim().split('\n').slice(1);
  expect(new Set(rows.map(row => row.split('\t')[1]))).toEqual(new Set(['launcher', 'server']));
  for (const row of rows) {
    const [scenario, side, name, input, http, exit, outcome, next, changed] = row.split('\t');
    const command = name as Command;
    const runtime = launcher();
    if (side === 'server') {
      const response = fixture(input);
      expect(response.status, scenario).toBe(Number(http));
      expect(Object.keys(response.body).slice(0, 3)).toEqual(contract.answer.head);
      runtime.checkedRequest.mockResolvedValue(wire(response));
    } else {
      const data = JSON.parse(readFileSync(join(clientTests, 'outcomes', input + '.json'), 'utf8'));
      const reply = { code: Number(exit), data };
      if (command === 'show') {
        runtime.needsStart.mockResolvedValue(true);
        runtime.startFor.mockResolvedValue({ kind: 'reply', reply });
      } else runtime.run.mockResolvedValue(reply);
    }
    const answer = await runAgent(command, inputs[command], () => runtime, options);
    const data = answer.data!;
    expect(answer.code, scenario).toBe(Number(exit));
    expect(data, scenario).toMatchObject({ ok: expect.any(Boolean), outcome, exitCode: Number(exit) });
    expect(contract.answer.outcomes).toContain(data.outcome);
    expect(Object.keys(data).slice(0, 3)).toEqual(contract.answer.head);
    const slot = data.nextCall as { tool: string; choose?: string } | undefined;
    expect(slot ? [slot.tool, slot.choose].filter(Boolean).join('?') : '-', scenario).toBe(next);
    if (changed !== '-') {
      const cards = Array.isArray(data.cards) ? data.cards : [data];
      expect(cards.map(card => card.changed)).toEqual(changed.split(',').map(value => value === 'true'));
    }
    if (side === 'launcher') {
      expect(data).toMatchObject(JSON.parse(readFileSync(join(clientTests, 'outcomes', input + '.json'), 'utf8')));
      if (command === 'show') expect(data).toMatchObject({ rendered: null, fresh: null });
    }
  }
});

it('refuses invalid input before discovery or any server operation', async () => {
  const create = vi.fn(launcher);
  const invalid: [Command, unknown][] = [
    ['touch', { x: 1e-7, y: 2 }], ['scroll', { amount: -0.00001 }],
    ['show', {}], ['focus', { index: 1, folded: true }], ['card', { index: 2147483648 }], ['touch', { x: 1 }],
    ['wait', { timeout: 111 }], ['board', { by: 'viewer' }], ['stop', { project: join(root, 'package.json') }],
    ['stop', { project: join(root, 'package.json/missing') }], ['previews', {}], ['wait', { files: ['relative'] }],
  ];
  for (const [command, input] of invalid) {
    await expect(runAgent(command, input as never, create, options)).rejects.toThrow(TypeError);
  }
  expect(create).not.toHaveBeenCalled();
});

it('keeps zero and both signs at the plain decimal boundary', async () => {
  const runtime = launcher();
  await runAgent('touch', { x: 0, y: 0.0001 }, () => runtime, options);
  await runAgent('scroll', { amount: -0.0001 }, () => runtime, options);
  expect(runtime.checkedRequest.mock.calls.map(args => JSON.parse(args[3]!))).toEqual([
    { x: 0, y: 0.0001, by: 'agent' }, { amount: -0.0001, by: 'agent' },
  ]);
});

it('keeps context and explicit ports local to each invocation', async () => {
  const runtime = launcher();
  const create = vi.fn(() => runtime);
  const env = { PREVUE_LANG: 'ko', PREVUE_BY: 'bench', PREVUE_DETAIL: '1', PREVUE_PORT_BASE: '9200', PREVUE_PORT: '9201' };
  await runAgent('show', { target: 'Card', lang: 'pt-BR', timeout: 110 }, create, { ...options, port: 9202, env, mcp: true });
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ lang: 'pt-BR', by: 'bench', detail: true, portBase: 9200, mcp: true }));
  expect(runtime.discover).toHaveBeenLastCalledWith('show', expect.anything(), '9202');
  expect(runtime.checkedRequest).toHaveBeenLastCalledWith('9001', '/show', 230,
    JSON.stringify({ target: 'Card', timeout: 110, detail: true, by: 'bench' }));
  await runAgent('card', { index: 1 }, create, { ...options, detail: true, env: { PREVUE_LANG: 'ko_KR.UTF-8' } });
  expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ lang: '', by: 'agent', portBase: 8791 }));
  expect(runtime.checkedRequest).toHaveBeenLastCalledWith('9001', '/card', 120, JSON.stringify({ index: 1, by: 'agent' }));
});

it('keeps an explicit project only when the next tool needs it and has no file locator', async () => {
  const runtime = launcher();
  const data = {
    repo: '/repo', nextCall: { tool: 'warmup', arguments: { module: ':app', resourcesFrom: ':wear' } },
    thenCall: { tool: 'setup', arguments: { project: '/wrong' } },
    lastRun: { repo: '/other', nextCall: { tool: 'show', arguments: { target: 'Card' } },
      thenCall: { tool: 'wait', arguments: { files: ['/x.kt'], project: '/wrong' } } },
  };
  runtime.run.mockResolvedValue({ code: 3, data, log: 'log', text: 'progress' });
  const answer = await runAgent('doctor', { file: sourceFile, lang: 'ko' }, () => runtime, options);
  expect(answer).toMatchObject({ code: 3, text: 'progress', log: 'log' });
  expect(answer.data?.nextCall).toEqual({ tool: 'warmup', arguments: { module: ':app', resourcesFrom: ':wear', project: '/repo', lang: 'ko' } });
  expect(answer.data?.thenCall).toEqual({ tool: 'setup', arguments: { lang: 'ko' } });
  expect(answer.data?.lastRun).toEqual({
    repo: '/other', nextCall: { tool: 'show', arguments: { target: 'Card', project: '/other', lang: 'ko' } },
    thenCall: { tool: 'wait', arguments: { files: ['/x.kt'], lang: 'ko' } },
  });
  expect(data.nextCall.arguments).not.toHaveProperty('lang');
});

it('never starts, retries or opens the viewer when authentication fails', async () => {
  for (const command of ['show', 'open', 'status'] as const) {
    const runtime = launcher();
    runtime.checkedRequest.mockResolvedValue(['', '401', 22]);
    const answer = await runAgent(command, inputs[command], () => runtime, options);
    expect(answer).toMatchObject({ code: 3, data: { authenticationFailed: true, outcome: 'Blocked', exitCode: 3 } });
    expect(runtime.checkedRequest).toHaveBeenCalledTimes(1);
    expect(runtime.findPreview).not.toHaveBeenCalled();
    expect(runtime.startFor).not.toHaveBeenCalled();
    expect(runtime.openViewer).not.toHaveBeenCalled();
  }
  const runtime = launcher();
  const response = { ok: false, authenticationFailed: true, outcome: 'Blocked' };
  runtime.discover.mockRejectedValue(Object.assign(new Error(), { response }));
  expect(await runAgent('show', inputs.show, () => runtime, options)).toMatchObject({ code: 3, data: response });
  expect(runtime.checkedRequest).not.toHaveBeenCalled();
});

it('stops at sandbox and discovery refusals and preserves cancellation', async () => {
  const runtime = launcher();
  runtime.sandboxResponse.mockResolvedValueOnce({ ok: false, needsEscalation: true });
  expect(await runAgent('setup', {}, () => runtime, options)).toMatchObject({ code: 1, data: { outcome: 'NeedsEscalation' } });
  expect(runtime.discover).not.toHaveBeenCalled();
  runtime.discover.mockResolvedValueOnce({ code: 2, data: { ok: false, servers: [{ port: 1 }, { port: 2 }] } });
  expect(await runAgent('stop', {}, () => runtime, options)).toMatchObject({ code: 2, data: { exitCode: 2 } });
  expect(runtime.run).not.toHaveBeenCalled();
  const signal = AbortSignal.abort(new Error('cancelled'));
  await expect(runAgent('board', {}, () => runtime, { ...options, signal })).rejects.toBe(signal.reason);
  expect(runtime.checkedRequest).not.toHaveBeenCalled();
});

it('reports an incomplete or malformed command response once without triggering recovery', async () => {
  const runtime = launcher();
  const cases: [Command, string, string][] = [
    ['board', '{}', '200'], ['show', '<html>', '200'], ['show', '{"server":false}', '503'],
    ['show', '{"exitCode":3,"server":false}', '422'], ['wait', '{"exitCode":0,"outcome":"Done","fresh":true}', '200'],
    ['touch', '{"exitCode":2}', '409'], ['open', '', '200'],
  ];
  for (const [command, raw, status] of cases) {
    runtime.checkedRequest.mockResolvedValueOnce([raw, status, 0]);
    const answer = await runAgent(command, inputs[command], () => runtime, options);
    expect(answer).toMatchObject({ code: 1, data: { ok: false, exitCode: 1, error: expect.any(String) } });
  }
  expect(runtime.checkedRequest).toHaveBeenCalledTimes(cases.length);
  expect(runtime.startFor).not.toHaveBeenCalled();
  expect(runtime.unreachable).not.toHaveBeenCalled();
  expect(runtime.openViewer).not.toHaveBeenCalled();
});

it('hands over the initial drawing once and keeps cards after the startup fields', async () => {
  const runtime = launcher();
  runtime.discover.mockResolvedValue({ ...target, explicit: true });
  runtime.needsStart.mockResolvedValue(true);
  const response = fixture('show.file');
  response.body = { ...response.body, preparationViewer: 'p', reattached: true, log: '/old', opened: false };
  runtime.startFor.mockResolvedValue({ kind: 'drawn', response, log: 'stderr' });
  const answer = await runAgent('show', { target: sourceFile, index: 0, params: { key: 'x' } }, () => runtime, options);
  expect(runtime.startFor).toHaveBeenCalledWith({
    file: sourceFile, index: 0, params: { key: 'x' }, timeout: 50, explicitPort: '9001',
  });
  expect(answer).toMatchObject({ code: 0, log: 'stderr', data: { started: true, opened: false, fresh: true } });
  expect(Object.keys(answer.data!).at(-1)).toBe('cards');
  for (const field of ['preparationViewer', 'reattached', 'log']) expect(answer.data).not.toHaveProperty(field);
  runtime.startFor.mockResolvedValue({ kind: 'drawn', response: { status: 200, body: {} } });
  expect(await runAgent('show', inputs.show, () => runtime, options)).toMatchObject({ code: 1, data: { outcome: 'Failed' } });
  expect(runtime.checkedRequest).not.toHaveBeenCalled();
});

it('asks only the newly started port once when startup has no drawing', async () => {
  const runtime = launcher();
  runtime.needsStart.mockResolvedValueOnce(true);
  runtime.startFor.mockResolvedValue({ kind: 'started', port: '9002', reply: { code: 0, data: { opened: false }, log: 'start' } });
  runtime.checkedRequest.mockResolvedValue(wire(fixture('show.file')));
  const answer = await runAgent('show', { target: sourceFile, lang: 'ko' }, () => runtime, options);
  expect(runtime.checkedRequest).toHaveBeenCalledExactlyOnceWith('9002', '/show', 170, expect.any(String));
  expect(runtime.markRecent).toHaveBeenCalledWith('repo', '9002');
  expect(answer).toMatchObject({ code: 0, log: 'start', data: { viewer: 'http://127.0.0.1:9002/?lang=ko', opened: false, started: true } });
});

it('starts from an existing file only when the server is absent and leaves a blocked server alone', async () => {
  const runtime = launcher();
  const file = join(import.meta.dirname, 'index.ts');
  runtime.unreachable.mockReturnValueOnce({ ok: false, networkBlocked: true });
  const blocked = await runAgent('show', { target: file }, () => runtime, options);
  expect(blocked).toMatchObject({ code: 3, data: { outcome: 'Blocked' } });
  expect(runtime.startFor).not.toHaveBeenCalled();
  runtime.startFor.mockResolvedValue({ kind: 'reply', reply: { code: 3, data: { ok: false, ask: 'Proceed?' } } });
  const missing = await runAgent('show', { target: file }, () => runtime, options);
  expect(missing).toMatchObject({ code: 3, data: { outcome: 'NeedsApproval' } });
  expect(runtime.startFor).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ file, timeout: 50 }));
});

it('restores a named preview and its card options after selecting the source file', async () => {
  const runtime = launcher();
  const file = '/repo/A.kt';
  runtime.findPreview.mockResolvedValue({ repo: '/repo', file });
  runtime.startFor.mockResolvedValue({ kind: 'reply', reply: { code: 3, data: {
    ok: false, ask: 'Proceed?', nextCall: { tool: 'warmup', arguments: { file, resourcesFrom: ':app' } },
    lastRun: { thenCall: { tool: 'show', arguments: { target: file } } },
  } } });
  const input = { target: 'Card', index: 0, params: { color: 'blue' }, lang: 'en' };
  const answer = await runAgent('show', input, () => runtime, options);
  expect(runtime.findPreview).toHaveBeenCalledWith(root, 'Card');
  expect(runtime.startFor).toHaveBeenCalledWith(expect.objectContaining({ file, name: 'Card', index: 0, params: input.params }));
  expect(answer.data?.nextCall).toEqual({ tool: 'warmup', arguments: { file, resourcesFrom: ':app', target: 'Card', lang: 'en' } });
  expect(answer.data?.lastRun).toEqual({ thenCall: { tool: 'show', arguments: { ...input, project: '/repo' } } });
});

it('handles selection text, multiple servers, missing index and a browser that cannot open', async () => {
  const runtime = launcher();
  const run = () => runtime;
  const selection = fixture('selection');
  runtime.checkedRequest.mockResolvedValueOnce(wire(selection));
  expect(await runAgent('selection', { ref: true }, run, options)).toEqual({ code: 0, data: null, text: selection.body.ref, log: '' });
  runtime.checkedRequest.mockResolvedValueOnce(wire(fixture('status')));
  runtime.repoServers.mockResolvedValue([{ port: 9001, module: ':app' }, { port: 9002, module: ':wear' }]);
  const status = await runAgent('status', { lang: 'ko' }, run, options);
  expect(status.data?.servers).toEqual([
    { port: 9001, module: ':app', viewer: 'http://127.0.0.1:9001/?lang=ko' },
    { port: 9002, module: ':wear', viewer: 'http://127.0.0.1:9002/?lang=ko' },
  ]);
  expect((await runAgent('previews', { of: 'Chip' }, run, options)).data?.error).toContain('Chip');
  runtime.checkedRequest.mockResolvedValueOnce(wire(fixture('status')));
  runtime.openViewer.mockResolvedValue(false);
  const open = await runAgent('open', {}, run, options);
  expect(open.data).toMatchObject({ opened: false, message: expect.stringContaining('stop') });
  expect(open.data).not.toHaveProperty('nextCall');
});

it('connects launcher results, server records and startup through one call-scoped adapter', async () => {
  const runtime = launcher();
  const drawn = fixture('show.file');
  const startFor = vi.fn<() => Promise<[Record<string, unknown>, number, string]>>()
    .mockResolvedValueOnce([drawn.body, 0, '9002']);
  const run = vi.fn<() => Promise<[string, number]>>().mockResolvedValue(['progress\n{"ok":true}', 0]);
  class Launcher {
    seats = {
      checkedRequest: runtime.checkedRequest, markRecent: runtime.markRecent,
      status: async () => '{"module":":other"}',
      repoServers: async () => ['9001\t{"module":":app"}', '9002\t{"module":":wear"}'],
    };
    unreachable = runtime.unreachable;
    startFor = startFor;
    run = run;
  }
  const create = bindLauncher({
    Launcher, sandboxResponse: runtime.sandboxResponse,
    discover: async () => ({ ...target, explicit: true }), openBrowser: runtime.openViewer,
    repoRoot: () => root, locateModule: () => [':app', null], hosts: () => false,
    findPreviewNames: () => ({ 'a.Card': '/A.kt', 'b.Card': '/B.kt' }),
  });
  const file = join(import.meta.dirname, 'index.ts');
  const answer = await runAgent('show', { target: file }, create, options);
  expect(answer.data).toEqual({ ...drawn.body, started: true });
  expect(startFor).toHaveBeenCalledWith(expect.objectContaining({ file, timeout: 50 }), '9001');
  const incomplete = [{}, { ok: false, error: 'missing verdict' }, { ok: false, error: 'exit code alone', exitCode: 3 }];
  for (const body of incomplete) {
    startFor.mockResolvedValueOnce([body, body.exitCode ?? 0, '9002']);
    expect(await runAgent('show', { target: file }, create, options)).toMatchObject({ code: 1, data: { outcome: 'Failed' } });
  }
  const failure = { ok: false, error: 'Could not start', rendered: null, fresh: null, exitCode: 3, log: '/startup.log',
    preparationViewer: 'http://127.0.0.1:9003/' };
  startFor.mockResolvedValueOnce([failure, 3, '9002']);
  expect(await runAgent('show', { target: file }, create, options)).toMatchObject({ code: 3, data: failure });
  expect(runtime.checkedRequest).not.toHaveBeenCalled();
  expect(await runAgent('doctor', { file }, create, options)).toMatchObject({ text: 'progress', data: { ok: true, exitCode: 0 } });
  expect(await runAgent('log', {}, create, options)).toMatchObject({ text: 'progress\n{"ok":true}', data: null });
  const named = await runAgent('show', { target: 'Card' }, create, options);
  expect(named.data?.candidates).toEqual(['a.Card', 'b.Card']);
  expect(startFor).toHaveBeenCalledTimes(2 + incomplete.length);
  runtime.checkedRequest.mockResolvedValue(wire(fixture('status')));
  expect((await runAgent('status', {}, create, options)).data?.servers).toHaveLength(2);
});

it('seals every early failure by the declared outcome and image policy, without changing plain logs', () => {
  for (const spec of contract.commands) {
    for (const data of [{ ok: false, error: 'x' }, { ok: false, error: 'x', exitCode: 3 }]) {
      const output = answered(spec.name as Command, { code: 3, data }, '').data!;
      expect(output).toMatchObject({ ...data, exitCode: 3 });
      expect('outcome' in output).toBe(spec.outcome);
      expect(contract.answer.image.filter(key => key in output)).toEqual(spec.draws ? contract.answer.image : []);
      if (spec.draws) expect(output).toMatchObject({ rendered: null, fresh: null });
    }
  }
  const text = 'line one\nline two\n';
  expect(answered('log', { code: 0, text, data: null }, '').text).toBe(text);
});

it('rejects malformed port ranges before contacting a server', async () => {
  const create = vi.fn(launcher);
  for (const base of ['87x1', '08791', '0', '65536']) {
    const result = await runAgent('status', {}, create, { ...options, env: { PREVUE_PORT_BASE: base } });
    expect(result).toMatchObject({ code: 2, data: { error: expect.stringContaining('PREVUE_PORT_BASE') } });
  }
  expect(create).not.toHaveBeenCalled();
});

it('sends only explicit focus controls, keeping system UI distinct from orientation and edge-to-edge', async () => {
  const runtime = launcher();
  const cases: AgentInput<'focus'>[] = [
    { index: 0, device: 'duo', folded: true, orientation: 'landscape-right' },
    { index: 0, size: 'fold8-folded-land' }, { index: 0, systemUi: 'off' }, { index: 0, edgeToEdge: 'on' },
    { index: 0, edgeToEdge: 'auto' },
  ];
  for (const given of cases) {
    await runAgent('focus', given, () => runtime, options);
    const [, path, , payload] = runtime.checkedRequest.mock.lastCall!;
    expect(path).toBe('/focus');
    expect(JSON.parse(payload!)).toEqual({ ...given, by: 'agent' });
  }
  for (const flag of ['landscape', 'deviceInsets']) {
    await expect(runAgent('focus', { index: 0, [flag]: 'on' }, () => runtime, options)).rejects.toThrow();
  }
});

it('uses the new port for a failed drawing, and never retries startup or authentication', async () => {
  const runtime = launcher();
  runtime.needsStart.mockResolvedValueOnce(true);
  runtime.startFor.mockResolvedValue({ kind: 'started', port: '9002', reply: { code: 0, data: {} } });
  runtime.checkedRequest.mockResolvedValue(wire(fixture('show.error')));
  const env = { PREVUE_LANG: 'zh-Hans' };
  const reply = await runAgent('show', inputs.show, () => runtime, { ...options, env });
  expect(reply).toMatchObject({ code: 1, data: { started: true, viewer: 'http://127.0.0.1:9002/?lang=zh-Hans' } });
  expect(runtime.markRecent).not.toHaveBeenCalled();
  runtime.needsStart.mockResolvedValueOnce(true);
  runtime.startFor.mockResolvedValue({ kind: 'started', port: '9002', reply: { code: 3, data: { authenticationFailed: true } } });
  expect(await runAgent('show', inputs.show, () => runtime, options)).toMatchObject({ code: 3, data: { authenticationFailed: true } });
  expect(runtime.checkedRequest).toHaveBeenCalledTimes(1);
  expect(runtime.startFor).toHaveBeenCalledTimes(2);
});

it('asks for detailed cards on show and wait once, returning the server image metadata intact', async () => {
  for (const command of ['show', 'wait'] as const) {
    const runtime = launcher();
    const response = fixture('wait.detail');
    runtime.checkedRequest.mockResolvedValue(wire(response));
    const answer = await runAgent(command, inputs[command], () => runtime, { ...options, detail: true });
    expect(runtime.checkedRequest).toHaveBeenCalledExactlyOnceWith('9001', '/' + command, 170, expect.any(String));
    expect(JSON.parse(runtime.checkedRequest.mock.calls[0][3]!)).toEqual({
      ...inputs[command], by: 'agent', detail: true, timeout: 50,
    });
    expect(answer.data?.cards).toEqual(response.body.cards);
  }
});

it('keeps the original start failure for both a file and a preview name', async () => {
  for (const named of [false, true]) {
    const runtime = launcher();
    const file = join(import.meta.dirname, 'index.ts');
    runtime.findPreview.mockResolvedValue({ repo: root, file });
    runtime.startFor.mockResolvedValue({ kind: 'reply', reply: { code: 1, data: { ok: false, error: 'start failed' } } });
    const reply = await runAgent('show', { target: named ? 'Missing' : file }, () => runtime, options);
    expect(reply).toMatchObject({ code: 1, data: { outcome: 'Failed', error: 'start failed' } });
    expect(runtime.checkedRequest).toHaveBeenCalledTimes(1);
    expect(runtime.startFor).toHaveBeenCalledTimes(1);
  }
});

it('retains the busy status and both settled and immediate touch results', async () => {
  const runtime = launcher();
  const status = fixture('status');
  status.body.busy = true;
  runtime.checkedRequest.mockResolvedValueOnce(wire(status));
  expect(await runAgent('status', {}, () => runtime, options)).toMatchObject({ code: 0, data: status.body });
  for (const noSettle of [false, true]) {
    const response = fixture(noSettle ? 'touch.no-settle' : 'touch');
    runtime.checkedRequest.mockResolvedValueOnce(wire(response));
    const input = { x: 10, y: 10, action: 'tap' as const, ...(noSettle && { noSettle }) };
    const reply = await runAgent('touch', input, () => runtime, options);
    expect(reply).toMatchObject({ code: response.body.exitCode, data: response.body });
    expect(JSON.parse(runtime.checkedRequest.mock.lastCall![3]!)).toEqual({ ...input, by: 'agent' });
  }
});
