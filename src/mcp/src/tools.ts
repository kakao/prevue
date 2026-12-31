import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { validateAgentInput, type Command } from '@prevue/agent';
import { HELP } from '@prevue/launcher';
import contract from '../../contract/commands.json' with { type: 'json' };

type Spec = typeof contract.commands[number];
type Field = Spec['args'][number] | typeof contract.shared[number];
type Data = Record<string, unknown>;

const locators = new Set(['path', 'target', 'files']);
const types = new Map(Object.entries({ count: 'integer', number: 'number', switch: 'boolean', files: 'array', pairs: 'object' }));
const commands = new Map(contract.commands.map(spec => [spec.name, spec]));
const topics = readdirSync(HELP).filter(file => file.endsWith('.txt')).map(file => file.slice(0, -4)).sort();

export function object(value: unknown): value is Data {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function property(arg: Field) {
  const schema: Data = { type: types.get(arg.kind) ?? 'string' };
  if (arg.kind === 'files') schema.items = { type: 'string', description: 'Absolute path.' };
  if (arg.kind === 'pairs') schema.additionalProperties = { type: 'string' };
  if ('min' in arg) schema.minimum = arg.min;
  if ('max' in arg) schema.maximum = arg.max;
  if ('choices' in arg) schema.enum = arg.choices;
  if ('note' in arg) schema.description = arg.note;
  return schema;
}

function tool(name: string, description: string, properties: Data, required: string[], readOnly: boolean, openWorld: boolean) {
  return {
    name, description,
    inputSchema: { type: 'object', properties, additionalProperties: false, ...(required.length && { required }) },
    annotations: { readOnlyHint: readOnly, destructiveHint: false, idempotentHint: readOnly, openWorldHint: openWorld },
  };
}

function everyRepository(arg: Field) {
  return 'everyRepository' in arg && arg.everyRepository;
}

function register(spec: Spec) {
  const fields = [...spec.args, ...contract.shared.filter(arg => spec.takesProject || arg.name !== 'project')];
  const required = spec.args.filter(arg => arg.required).map(arg => arg.name);
  if (spec.takesProject && !spec.args.some(arg => locators.has(arg.kind) || everyRepository(arg))) required.push('project');
  return tool(spec.name, spec.description, Object.fromEntries(fields.map(arg => [arg.name, property(arg)])),
    required, spec.readOnly, spec.openWorld);
}

export const tools = [...contract.commands.map(register), tool('help',
  'Tool arguments and response fields. Use topic failures for recovery advice. Omit topic for the tool list and result codes.',
  { topic: { type: 'string', enum: topics } }, [], true, false)];

export function help(input: unknown) {
  if (!object(input) || Object.keys(input).some(key => key !== 'topic')) throw new TypeError('help takes only topic');
  const { topic = 'index' } = input;
  if (typeof topic !== 'string' || !topics.includes(topic)) throw new TypeError('topic must be one of ' + topics.join(', '));
  const body = readFileSync(join(HELP, topic + '.txt'), 'utf8');
  const spec = tools.find(item => item.name === topic);
  return spec ? topic + ' inputSchema: ' + JSON.stringify(spec.inputSchema) + '\n\n' + body : body;
}

function directory(spec: Spec, given: Data) {
  if (typeof given.project === 'string') return given.project;
  for (const arg of spec.args) {
    const value = given[arg.name];
    const first = Array.isArray(value) ? value[0] : value;
    if (locators.has(arg.kind) && typeof first === 'string' && isAbsolute(first)) return dirname(first.split('#')[0]);
  }
  if (!spec.takesProject || spec.args.some(arg => everyRepository(arg) && given[arg.name])) return homedir();
  throw new TypeError(spec.name + ' needs project — the absolute path of the repository folder');
}

export function prepare(name: unknown, input: unknown) {
  const spec = typeof name === 'string' && commands.get(name);
  if (!spec) throw new TypeError('unknown tool ' + String(name));
  const command = spec.name as Command;
  const given = validateAgentInput(command, input);
  const cwd = directory(spec, given);
  let exists = false;
  try { exists = statSync(cwd).isDirectory(); } catch {}
  if (!exists) throw new TypeError('project' in given && given.project ?
    'project must be the absolute path of an existing directory' : cwd + ' is not a directory');
  if (spec.args.some(arg => arg.name === 'background')) Object.assign(given, { background: true });
  const limit = Math.max(spec.limitSeconds, 'timeout' in given && given.timeout ? given.timeout + 20 : 0);
  return { command, given, cwd, limit, pictures: spec.pictures, detail: 'detail' in given && given.detail === true };
}
