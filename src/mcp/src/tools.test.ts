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
