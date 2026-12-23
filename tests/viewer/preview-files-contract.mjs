import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const contract = JSON.parse(await readFile(new URL('../../src/server/app/src/test/contract/preview-files.json', import.meta.url), 'utf8'));
export const previewFilesExample = contract.example;

const kindOf = value => value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
const scalarsOf = schema => typeof schema === 'string' ? schema.split('|') : (schema['|'] ?? '').split('|').filter(Boolean);
const describe = schema => Array.isArray(schema) ? 'array' : typeof schema === 'string' ? schema : [...scalarsOf(schema), 'object'].join('|');

function differences(at, schema, value) {
  const kind = kindOf(value);
  if (Array.isArray(schema) && kind === 'array') return value.flatMap((item, i) => differences(`${at}[${i}]`, schema[0], item));
  if (kind === 'object' && typeof schema === 'object' && !Array.isArray(schema)) {
    const known = Object.keys(schema).filter(key => key !== '|');
    const path = key => at ? `${at}.${key}` : key;
    return [
      ...known.filter(key => !(key in value)).map(key => `${path(key)} 빠짐 (${describe(schema[key])})`),
      ...Object.keys(value).filter(key => !known.includes(key)).map(key => `${path(key)} 은 계약에 없다`),
      ...known.filter(key => key in value).flatMap(key => differences(path(key), schema[key], value[key])),
    ];
  }
  if (!Array.isArray(schema) && scalarsOf(schema).includes(kind)) return [];
  return [`${at || '응답'} 타입 ${kind} (계약은 ${describe(schema)})`];
}

export function previewFilesReply(fixture, reply) {
  const found = differences('', contract.schema, reply);
  assert(!found.length, `픽스처가 틀렸다 — ${fixture} 의 /preview-files.json 이 계약과 다르다: ${found.join(', ')}`);
  return reply;
}
