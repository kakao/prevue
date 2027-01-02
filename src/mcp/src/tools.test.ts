import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { Command } from '@prevue/agent';
import contract from '../../contract/commands.json' with { type: 'json' };
import { help, prepare, tools } from './tools.ts';

const project = import.meta.dirname;
const file = join(project, 'Example.kt');
const examples: Record<Command, object> = {
  show: { target: file }, wait: { files: [file] }, close: { target: file }, previews: { file },
  board: {}, card: { index: 0 }, reload: {}, render: {}, selection: {}, focus: { index: 0 },
  touch: { x: 1, y: 2 }, scroll: { amount: -1 }, type: { text: '--help' }, open: {}, doctor: { file },
  start: { classpath: file }, setup: {}, warmup: { file }, status: {}, log: {}, paths: {}, stop: {},
};

it('registers every command with its declared input, help and permissions', () => {
  expect(tools.map(tool => tool.name)).toEqual([...Object.keys(examples), 'help']);
  for (const [i, spec] of contract.commands.entries()) {
    const { inputSchema, annotations, name, description } = tools[i];
    expect(name).toBe(spec.name);
    expect(description).toBe(spec.description);
    expect(annotations).toEqual({
      readOnlyHint: spec.readOnly, destructiveHint: false, idempotentHint: spec.readOnly, openWorldHint: spec.openWorld,
    });
    expect(inputSchema.additionalProperties).toBe(false);
    expect(Object.keys(inputSchema.properties)).toEqual([
      ...spec.args.map(arg => arg.name), 'lang', ...(spec.takesProject ? ['project'] : []),
    ]);
    expect(help({ topic: name })).toContain(name + ' inputSchema: ' + JSON.stringify(inputSchema));
    const args = { ...examples[name as Command], ...(spec.takesProject && { project }) };
    expect(prepare(name, args)).toMatchObject({ command: name, pictures: spec.pictures });
  }
  expect(tools.at(-1)?.inputSchema.properties.topic).toMatchObject({ enum: expect.arrayContaining(['failures', 'index']) });
  expect(help({})).toContain('prevue');
  expect(() => help({ topic: '../job' })).toThrow();
  expect(() => help({ project })).toThrow();
});

it('keeps public bounds while enforcing stricter agent validation before execution', () => {
  const focus = tools.find(tool => tool.name === 'focus')!;
  expect(focus.inputSchema.required).toEqual(['index', 'project']);
  expect(focus.inputSchema.properties.index).not.toHaveProperty('maximum');
  for (const more of [{ folded: true }, { orientation: 'portrait' }, { index: 2 ** 31 }]) {
    expect(() => prepare('focus', { project, index: 0, ...more })).toThrow();
  }
  expect(prepare('focus', { project, index: 0, on: false }).given).toEqual({ project, index: 0, off: true });
  expect(() => prepare('show', { target: 'Card' })).toThrow('needs project');
  expect(() => prepare('show', { target: file, project: file + '/missing' })).toThrow();
  expect(() => prepare('touch', { project, at: 'A:1', thumb: true })).toThrow();
  expect(() => prepare('toString', {})).toThrow();
});

it('uses one directory, background policy and total deadline per call', () => {
  expect(prepare('show', { target: file + '#2' })).toMatchObject({ cwd: project, limit: 120, given: { timeout: 50 } });
  expect(prepare('show', { target: file, project: homedir(), timeout: 110 })).toMatchObject({ cwd: homedir(), limit: 130 });
  expect(prepare('wait', { files: [file] })).toMatchObject({ cwd: project, limit: 70 });
  expect(prepare('stop', { all: true }).cwd).toBe(homedir());
  expect(prepare('warmup', { file, background: false })).toMatchObject({ limit: 120, given: { file, background: true } });
  expect(prepare('setup', {})).toMatchObject({ limit: 120, given: { background: true } });
  expect(prepare('start', { classpath: file })).toMatchObject({ cwd: project, limit: 300 });
});

it('limits read-only and open-world annotations and keeps setup in the background offline', () => {
  const readOnly = ['help', 'status', 'log', 'paths', 'board', 'previews', 'selection', 'doctor', 'wait'];
  for (const tool of tools) {
    expect(tool.annotations.readOnlyHint).toBe(readOnly.includes(tool.name));
    expect(tool.annotations.openWorldHint).toBe(['setup', 'warmup'].includes(tool.name));
    expect('lang' in tool.inputSchema.properties).toBe(tool.name !== 'help');
  }
  expect(prepare('setup', { offline: true }).given).toEqual({ offline: true, background: true });
  expect(prepare('focus', { project, index: 0, off: false }).given).toEqual({ project, index: 0, on: true });
});

it('accepts idle minutes and literal option-like text without forwarding unsupported switches', () => {
  for (const idle of ['0', '5', '5m']) expect(prepare('start', { classpath: file, idle }).given).toMatchObject({ idle });
  for (const idle of ['5h', '1.5', '-1', '', 5, null]) expect(() => prepare('start', { classpath: file, idle })).toThrow();
  for (const text of ['--timeout', '-h', '--help', '--port', '--lang', '--project']) {
    expect(prepare('type', { project, text }).given).toEqual({ project, text });
    expect(prepare('scroll', { project, until: text }).given).toEqual({ project, until: text });
  }
  for (const [name, args] of [
    ['status', {}], ['status', { project: 'relative/path' }], ['status', { project: file + '/missing' }],
    ['status', { project, port: 8791 }], ['board', {}], ['show', { target: 'Screen.kt' }], ['show', { target: '--help' }],
    ['show', { target: file, index: -1 }], ['show', { target: file, index: true }],
    ['show', { target: file, params: { '--port': '1' } }], ['show', { target: file, lang: '--port' }],
    ['wait', { files: ['Screen.kt'] }], ['wait', { files: [file], timeout: 111 }], ['warmup', { file, module: '--project' }],
    ['touch', { project, at: 'A.kt:1', x: 1, y: 2 }], ['touch', { project, x: 1 }],
    ['focus', { project, index: 0, on: true, off: true }], ['scroll', { project, amount: 11 }],
    ['start', { classpath: file, fg: true }], ['previews', { project }], ['setup', { project }], ['start', { classpath: file, project }],
  ]) expect(() => prepare(name, args), JSON.stringify({ name, args })).toThrow(TypeError);
});

it('selects working directories by file, project or global command, and preserves bare targets', () => {
  for (const target of ['Preview', 'Preview#1', 'example.Preview']) {
    expect(prepare('show', { target, project, timeout: 7 })).toMatchObject({ cwd: project, given: { target, timeout: 7 } });
  }
  expect(prepare('wait', { files: [file] }).given).toEqual({ files: [file], timeout: 50 });
  expect(prepare('touch', { at: 'Screen.kt:12#2', project }).cwd).toBe(project);
  expect(prepare('stop', { mine: true }).cwd).toBe(homedir());
  expect(prepare('paths', {}).cwd).toBe(homedir());
  expect(prepare('start', { classpath: file, watch: ['/a', '/b'] }).cwd).toBe(project);
  expect(prepare('warmup', { module: ':app', out: '/elsewhere/cp.json', project }).cwd).toBe(project);
  expect(prepare('board', { project }).limit).toBe(120);
  expect(help({ topic: 'failures' })).toContain('COMPILE');
  for (const [name, key] of [['type', 'text'], ['scroll', 'until']]) {
    expect(() => prepare(name, { project, [key]: 1 })).toThrow();
  }
});
