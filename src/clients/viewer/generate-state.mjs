import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const contracts = resolve(root, '../../server/app/src/test/contract');

function shape(schemas) {
  const parts = new Set();
  const objects = schemas.filter(value => value && !Array.isArray(value) && typeof value === 'object');
  const arrays = schemas.filter(Array.isArray);
  const scalars = schemas.filter(value => typeof value === 'string').concat(objects.flatMap(value => value['|'] ? [value['|']] : []));
  for (const value of scalars.flatMap(value => value.split('|'))) {
    if (!['null', 'string', 'number', 'boolean', 'empty'].includes(value)) throw Error(`알 수 없는 계약 타입: ${value}`);
    parts.add(value === 'empty' ? 'unknown' : value);
  }
  if (objects.length) {
    const keys = [...new Set(objects.flatMap(Object.keys))].filter(key => key !== '|').sort();
    parts.add(keys.length ? '{\n' + keys.map(key => {
      const values = objects.filter(value => key in value).map(value => value[key]);
      return `${JSON.stringify(key)}${values.length < objects.length ? '?' : ''}: ${shape(values)};`;
    }).join('\n') + '\n}' : 'Record<string, unknown>');
  }
  if (arrays.length) {
    const elements = arrays.flat().filter(value => value !== 'empty');
    parts.add(`Array<${elements.length ? shape(elements) : 'unknown'}>`);
  }
  return [...parts].sort().join(' | ');
}

function fields(inputs, variants) {
  if (!inputs) return 'undefined';
  return (variants ?? [null]).map(variant => {
    const members = Object.entries(inputs).map(([key, field]) => {
      const name = JSON.stringify(key);
      if (variant && variant.required !== key && !variant.optional.includes(key)) return `${name}?: never`;
      const optional = variant ? variant.required !== key : field.optional;
      const type = field.choices?.map(value => JSON.stringify(value)).join(' | ') ?? field.type;
      return `${name}${optional ? '?' : ''}: ${type}${field.nullable ? ' | null' : ''}`;
    });
    return '{ ' + members.join('; ') + ' }';
  }).join(' | ');
}

function httpContract({ signedPath, routes }) {
  const get = routes.filter(route => route.method === 'GET');
  const post = routes.filter(route => route.method === 'POST');
  const table = (name, entries, value) => `export type ${name} = {\n` +
    entries.map(route => `  ${JSON.stringify(route.path)}: ${value(route)};\n`).join('') + '};\n';
  return '// 생성물이다. viewer.json에서 sh tools/gen-viewer.sh로 만든다.\n' +
    `export const signedPath = ${JSON.stringify(signedPath)};\n` +
    'export const viewerGet = {\n' + get.map(route => `  ${route.name}: ${JSON.stringify(route.path)},\n`).join('') + '} as const;\n' +
    table('ViewerQuery', get.filter(route => route.query), route => fields(route.query)) +
    table('ViewerBody', post, route => fields(route.body, route.variants)) +
    table('ViewerReply', post, route => JSON.stringify(route.reply));
}

async function emit(name, output, check) {
  const target = resolve(root, 'src/shared/api', name);
  if (check) {
    if (await readFile(target, 'utf8').catch(() => '') !== output) throw Error(`${name}이 원본과 다르다. sh tools/gen-viewer.sh 를 실행한다`);
  } else await writeFile(target, output);
}

export async function generateState(check = false) {
  const names = (await readdir(contracts)).filter(name => /^viewer\.state\..*\.json$/.test(name)).sort();
  if (!names.length) throw Error('viewer.state 계약이 없다');
  const schemas = await Promise.all(names.map(async name => JSON.parse(await readFile(resolve(contracts, name), 'utf8')).schema));
  const output = '// 생성물이다. viewer.state.*.json을 고치고 sh tools/gen-viewer.sh로 만든다.\n' +
    `export type ContractState = ${shape(schemas)};\n`;
  const http = JSON.parse(await readFile(resolve(root, '../../contract/viewer.json'), 'utf8'));
  await emit('contract-http.ts', httpContract(http), check);
  await emit('contract-state.ts', output, check);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await generateState(process.argv.includes('--check'));
