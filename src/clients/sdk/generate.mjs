import { deepStrictEqual } from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
import agent from '../../contract/commands.json' with { type: 'json' };
import viewer from '../../contract/viewer.json' with { type: 'json' };

const json = JSON.stringify;
const header = '// 생성물이다. npm run generate -w @prevue/sdk 로 만든다.\n';
const commands = Object.fromEntries(agent.commands.map(command => [command.name, command]));
const routes = Object.fromEntries(viewer.routes.map(route => [route.name, route]));
deepStrictEqual(agent.answer.head, ['ok', 'outcome', 'exitCode']);
deepStrictEqual(agent.answer.image, ['rendered', 'fresh']);

const common = {};
const commonKeys = new Map();

function intRange(name, spec) {
  if (!['x', 'y', 'index', 'line', 'width'].includes(name)) return spec;
  return {
    ...spec,
    min: Math.max(spec.min ?? -Infinity, -2147483648),
    max: Math.min(spec.max ?? Infinity, 2147483647),
  };
}

function share(command, route, key, wire = key) {
  const { kind, choices, min, max } = commands[command].args.find(arg => arg.name === key);
  const field = routes[route].body[wire];
  const type = { number: 'number', count: 'number', switch: 'boolean', choice: 'string', word: 'string' }[kind];
  deepStrictEqual([field.type, field.choices, !!field.nullable], [type, choices, false], route + '.' + wire);
  common[key] = intRange(key, { kind, choices, min, max });
  for (const [owner, name] of [[commands[command], key], [routes[route], wire]]) {
    if (!commonKeys.has(owner)) commonKeys.set(owner, new Map());
    commonKeys.get(owner).set(name, key);
  }
}

for (const key of ['x', 'y']) {
  share('touch', 'touch', key);
  share('touch', 'wheel', key);
}
share('touch', 'touch', 'action', 'type');
share('focus', 'focus', 'index');
for (const key of ['size', 'device', 'folded', 'orientation']) share('focus', 'resize', key);
share('focus', 'system_ui', 'systemUi');

function field(owner, name, spec) {
  const key = commonKeys.get(owner)?.get(name);
  if (!key) return name + ': ' + json(intRange(name, spec));
  const extra = {
    required: spec.required, opposite: spec.opposite, default: spec.default,
    wire: key === name ? undefined : name,
  };
  return key + ': { ...common.' + key + ', ' + properties(extra) + ' }';
}

function properties(spec) {
  return Object.entries(spec).filter(([, value]) => value !== undefined)
    .map(([key, value]) => key + ': ' + json(value)).join(', ');
}

function row(name, spec, fields) {
  const body = fields.length ? '{\n      ' + fields.join(',\n      ') + ',\n    }' : '{}';
  return name + ': {\n    ' + properties(spec) + ',\n    fields: ' + body + ',\n  }';
}

function table(name, rows) {
  return 'export const ' + name + ' = {\n' + rows.map(row => '  ' + row + ',\n').join('') + '} as const;\n';
}

const shared = table('common', Object.entries(common).map(([key, spec]) => key + ': ' + json(spec)));
const prelude = extension => "import { common } from '../common." + extension + "';\n\n";
const commandTable = table('commands', agent.commands.map(command => {
  const { name, args, rules, route, outcome, draws, takesProject } = command;
  const fields = [...args, ...agent.shared.filter(arg => takesProject || arg.name !== 'project')].map(
    ({ name, kind, choices, required, min, max, opposite, default: fallback }) =>
      field(command, name, { kind, choices, required, min, max, opposite, default: fallback }),
  );
  return row(name, { route, outcome, draws, rules }, fields);
}));
const routeTable = table('routes', viewer.routes.map(route => {
  const { name, method, path, query, body, variants, reply, completion } = route;
  const fields = Object.entries(query ?? body ?? {}).map(([key, { type, choices, optional, nullable }]) =>
    field(route, key, { kind: type, choices, required: !optional, nullable }));
  if (path.includes('{id}')) fields.push("id: { kind: 'string', required: true }");
  return row(name, { method, path, reply, completion, variants }, fields);
}));

async function emit(file, contents) {
  const target = new URL('./src/' + file, import.meta.url);
  if (process.argv.includes('--check')) {
    if (await readFile(target, 'utf8').catch(() => '') !== header + contents) {
      throw Error(file + '이 계약과 다릅니다. npm run generate -w @prevue/sdk 를 실행하세요.');
    }
  } else await writeFile(target, header + contents);
}

await emit('common.ts', shared);
await emit('agent/contract.ts', prelude('ts') + commandTable +
  'export const outcomes = ' + json(agent.answer.outcomes) + ' as const;\n' +
  'export const localKeys = ' + json(agent.shared.map(arg => arg.name)) + ' as const;\n');
await emit('viewer/contract.ts', prelude('js') + routeTable + 'export const signedPath = ' + json(viewer.signedPath) + ';\n');
