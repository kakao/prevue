import { expect, it, vi } from 'vitest';
import { agentRequest, sendAgent, validateAgentInput, type AgentInput, type Command } from './agent/index.js';
import { viewerRequest, sendViewer, type ViewerInput, type ViewerRoute } from './viewer/index.js';
import agent from '../../../contract/commands.json' with { type: 'json' };
import viewer from '../../../contract/viewer.json' with { type: 'json' };

const inputs: { [C in Command]: AgentInput<C> } = {
  show: { target: 'demo.Card#1' }, wait: {}, close: { target: '/A.kt' }, previews: { of: 'Card' },
  board: {}, card: { index: 0 }, reload: {}, render: {}, selection: { ref: true }, focus: { index: 0 },
  touch: { at: 'A.kt:1' }, scroll: { amount: -1 }, type: { text: '' }, open: {}, doctor: { file: '/A.kt' },
  start: { classpath: '/tmp/classes' }, setup: {}, warmup: {}, status: {}, log: {}, paths: {}, stop: {},
};

it('accepts drive and share paths but not drive-relative targets', () => {
  for (const target of ['C:\\my app\\A.kt', 'D:/app/A.kt', '\\\\host\\share\\A.kt']) {
    expect(validateAgentInput('show', { target })).toMatchObject({ target });
  }
  expect(() => validateAgentInput('show', { target: 'C:A.kt' })).toThrow();
  expect(() => validateAgentInput('warmup', { out: 'C:/tmp/out.json' }, 'posix')).toThrow('absolute path');
  expect(() => validateAgentInput('wait', { files: ['/a.kt', 'C:/b.kt'] }, 'posix')).toThrow();
  expect(() => validateAgentInput('show', { target: 'C:/a.kt' }, 'posix')).toThrow();
  expect(() => validateAgentInput('warmup', { out: '/tmp/out.json' }, 'win32')).toThrow('absolute path');
});

it('validates every command and sends only server commands', () => {
  expect(Object.keys(inputs)).toEqual(agent.commands.map(c => c.name));
  for (const { name, route } of agent.commands) {
    const command = name as Command;
    const input = inputs[command];
    expect(validateAgentInput(command, input)).toMatchObject(input);
    const build = () => agentRequest(command as never, input as never);
    if (!route) expect(build).toThrow();
    else if (route.method === 'GET') expect(build()).toEqual(route);
    else expect(build()).toMatchObject({ ...route, body: { by: 'agent' } });
  }
});

const requests: { [R in ViewerRoute]: ViewerInput<R> } = {
  project_files: {}, preview_files: {}, card: { file: '/A.kt' }, open: { file: '/A.kt' }, app: {},
  state: {}, reveal: {}, focus: { index: 0 }, exit: {}, tab: { key: 'tab' }, close: { key: 'tab' },
  cancel: {}, point: { fileName: 'A.kt', line: 1 }, choose: { path: '/A.kt' }, catchup: {},
  touch: { x: 1, y: 2 }, wheel: { x: 1, y: 2, dx: -3, dy: 4 }, resize: { size: 'original' },
  system_ui: { systemUi: 'annotated' }, events: {}, stream: {}, viewport: {}, icon: {}, shot: { id: 'a' },
};

it('preserves each viewer route, reply and completion', async () => {
  expect(Object.keys(requests)).toEqual(viewer.routes.map(route => route.name));
  for (const { name, method, path, reply, completion } of viewer.routes) {
    const route = name as ViewerRoute;
    const input = requests[route];
    const send = vi.fn(async () => ({ status: 200, body: { ok: true } }));
    const result = await sendViewer(send, route, input);
    const url = path.replace('{id}', 'a') + (name === 'card' ? '?file=%2FA.kt' : '');
    expect(send).toHaveBeenCalledWith(method === 'POST' ? { method, path: url, body: input } : { method, path: url });
    expect(result).toMatchObject({ reply, completion });
  }
});

it('maps the same input to distinct bodies without rewriting the caller object', () => {
  const point = Object.freeze({ x: 0, y: 42, action: 'long' });
  expect(viewerRequest('touch', point)).toEqual({ method: 'POST', path: '/viewer/touch', body: { x: 0, y: 42, type: 'long' } });
  expect(agentRequest('touch', point)).toEqual({ method: 'POST', path: '/touch', body: { ...point, by: 'agent' } });
  expect(viewerRequest('touch', { x: 0, y: 42 })).toHaveProperty('body', { x: 0, y: 42 });
});

it('keeps agent-only context, defaults and switches out of viewer requests', () => {
  expect(agentRequest('show', { target: '/A.kt', lang: 'pt-BR', project: '/repo' }, { detail: true, by: 'tool' }))
    .toHaveProperty('body', { target: '/A.kt', timeout: 50, detail: true, by: 'tool' });
  expect(agentRequest('wait', { timeout: 1, detail: false })).toHaveProperty('body', { timeout: 1, by: 'agent' });
  expect(agentRequest('focus', { index: 0, on: false }, { detail: true })).toHaveProperty('body', { index: 0, off: true, by: 'agent' });
  expect(viewerRequest('resize', { device: 'Duo', folded: false })).toHaveProperty('body', { device: 'Duo', folded: false });
});

it('encodes query values and image identifiers, preserving absence, zero and explicit null', () => {
  expect(viewerRequest('card', { file: '/a & #.kt' }).path).toBe('/gallery/card?file=%2Fa%20%26%20%23.kt');
  expect(viewerRequest('shot', { id: 'x/y?' }).path).toBe('/gallery/shot/x%2Fy%3F.png');
  expect(viewerRequest('stream', { v: 'a+b' }).path).toBe('/stream?v=a%2Bb');
  expect(viewerRequest('viewport', {})).toHaveProperty('body', {});
  expect(viewerRequest('viewport', { width: 0 })).toHaveProperty('body', { width: 0 });
  expect(viewerRequest('viewport', { width: null })).toHaveProperty('body', { width: null });
  expect(viewerRequest('point', { fileName: 'A.kt', line: 1, node: null })).toHaveProperty('body.node', null);
});

it('rejects missing coordinates, invalid choices and non-JSON numbers before either transport runs', async () => {
  const send = vi.fn();
  for (const input of [{ x: 1 }, { x: null, y: 2 }, { x: NaN, y: 1 }, { x: 1, y: Infinity },
    { x: 1, y: 2, action: 'hold' }, { x: 1, y: 2, action: null }, { x: 1, y: 2, type: 'tap' }]) {
    await expect(sendAgent(send, 'touch', input as never)).rejects.toThrow(TypeError);
    await expect(sendViewer(send, 'touch', input as never)).rejects.toThrow(TypeError);
  }
  expect(send).not.toHaveBeenCalled();
});

it('validates command combinations, ranges and formats without consulting the filesystem', () => {
  const invalid: [Command, unknown][] = [
    ['touch', { at: 'A.kt:1', x: 1, y: 2 }], ['touch', { at: 'A.kt:1', thumb: true }],
    ['focus', { index: 0, on: true, off: true }], ['focus', { index: -1 }], ['previews', {}],
    ['focus', { index: 0, size: 'original', device: 'Duo' }], ['focus', { index: 0, folded: true }],
    ['focus', { index: 0, on: false, systemUi: 'on' }], ['focus', { index: 0, orientation: 'portrait' }],
    ['wait', { timeout: 111 }], ['show', { target: 'a/b.kt' }], ['show', { target: 'F', params: { a: 2 } }],
    ['reload', { files: ['relative'] }], ['type', { text: null }], ['scroll', { amount: -11 }],
    ['log', { lines: 1.5 }], ['stop', { all: true, mine: true }], ['start', { classpath: '/a', idle: '1s' }],
    ['setup', { project: '/repo' }], ['open', { lang: 's' }], ['board', { by: 'viewer' }], ['board', null],
  ];
  for (const [name, input] of invalid) expect(() => validateAgentInput(name, input)).toThrow(TypeError);
  expect(validateAgentInput('previews', { file: '/A.kt', of: 'F' })).toEqual({ file: '/A.kt', of: 'F' });
  expect(validateAgentInput('stop', { all: false, mine: true })).toEqual({ mine: true });
  expect(validateAgentInput('start', { classpath: '/a', idle: '60m' })).toHaveProperty('idle', '60m');
});

it('rejects invalid viewer variants and agent capabilities even from untyped callers', () => {
  const invalid: [string, unknown][] = [
    ['resize', {}], ['resize', { size: 'original', device: 'Duo' }], ['resize', { size: 'original', folded: false }],
    ['resize', { device: 'Duo', orientation: 'up' }], ['focus', { index: null }], ['viewport', { viewer: null }],
    ['point', { fileName: 'A.kt', line: 1, chain: [1] }], ['touch', { x: 1, y: 2, noSettle: true }],
    ['touch', { at: 'A.kt:1' }], ['show', { target: '/A.kt' }], ['__proto__', {}], ['exit', { by: 'agent' }],
  ];
  for (const [name, input] of invalid) expect(() => viewerRequest(name as never, input as never)).toThrow(TypeError);
});

it('keeps coordinates and card numbers in the server Int range without narrowing render times', () => {
  for (const index of [2147483648, 4294967296]) {
    expect(() => agentRequest('focus', { index })).toThrow(TypeError);
    expect(() => viewerRequest('focus', { index })).toThrow(TypeError);
    expect(() => agentRequest('card', { index })).toThrow(TypeError);
    expect(() => viewerRequest('viewport', { width: index })).toThrow(TypeError);
    expect(() => viewerRequest('point', { fileName: 'A.kt', line: index })).toThrow(TypeError);
    expect(() => agentRequest('touch', { x: index, y: 0 })).toThrow(TypeError);
    expect(() => viewerRequest('wheel', { x: 0, y: index, dx: 0, dy: 0 })).toThrow(TypeError);
  }
  expect(() => viewerRequest('touch', { x: 1, y: -2147483649 })).toThrow(TypeError);
  expect(agentRequest('touch', { x: -2147483648, y: 2147483647 })).toHaveProperty('body.x', -2147483648);
  expect(agentRequest('render', { at: 4294967296 })).toHaveProperty('body.at', 4294967296);
});

it('normalizes opposite switches before enforcing mutual exclusion', () => {
  expect(() => validateAgentInput('focus', { index: 1, on: false, off: false })).toThrow(TypeError);
  expect(validateAgentInput('focus', { index: 1, on: true, off: false })).toEqual({ index: 1, on: true });
  expect(validateAgentInput('stop', { mine: false, all: false })).toEqual({});
});
