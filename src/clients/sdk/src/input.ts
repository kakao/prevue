export type Data = Record<string, unknown>;

export type Field = {
  kind: string;
  required: boolean;
  choices?: readonly string[];
  nullable?: boolean;
  min?: number;
  max?: number;
  wire?: string;
  opposite?: string;
  default?: number;
};

type Value<F extends Field> =
  F extends { choices: readonly (infer T)[] } ? T :
  F['kind'] extends 'count' | 'number' ? number :
  F['kind'] extends 'switch' | 'boolean' ? boolean :
  F['kind'] extends 'string[]' | 'files' ? string[] :
  F['kind'] extends 'number[]' ? number[] :
  F['kind'] extends 'pairs' ? Record<string, string> : string;

type Fields = Record<string, Field>;
type Values<F extends Fields> = {
  -readonly [K in keyof F]: Value<F[K]> | (F[K] extends { nullable: true } ? null : never)
};
type RequiredKeys<F extends Fields> = {
  [K in keyof F]: F[K]['required'] extends true ? K : never
}[keyof F];

export type Input<F extends Fields> = keyof F extends never ? Record<string, never> :
  Pick<Values<F>, RequiredKeys<F>> & Partial<Omit<Values<F>, RequiredKeys<F>>>;

export function object(value: unknown): value is Data {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function valid(field: Field, value: unknown) {
  if (value === null) return field.nullable === true;
  if (field.choices) return typeof value === 'string' && field.choices.includes(value);
  switch (field.kind) {
    case 'number':
    case 'count':
      return typeof value === 'number' && Number.isFinite(value) &&
        (field.kind !== 'count' || Number.isSafeInteger(value)) &&
        value >= (field.min ?? -Infinity) && value <= (field.max ?? Infinity);
    case 'boolean':
    case 'switch': return typeof value === 'boolean';
    case 'string[]': return Array.isArray(value) && Array.from(value).every(item => typeof item === 'string');
    case 'number[]': return Array.isArray(value) && Array.from(value).every(Number.isFinite);
    case 'word': return typeof value === 'string' && !!value && !value.startsWith('-');
    case 'string':
    case 'text': return typeof value === 'string';
    default: return false;
  }
}

export function checked(fields: Fields, input: unknown, extra?: (kind: string, value: unknown, key: string) => boolean): Data {
  if (!object(input)) throw new TypeError('Expected an input object');
  const result: Data = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(fields, key)) throw new TypeError('Unknown input: ' + key);
    const field = fields[key];
    if (value === undefined && !field.required) continue;
    if (!valid(field, value) && !extra?.(field.kind, value, key)) throw new TypeError('Invalid input: ' + key);
    result[field.wire ?? key] = value;
  }
  for (const [key, field] of Object.entries(fields)) {
    if (field.required && !Object.hasOwn(result, field.wire ?? key)) throw new TypeError('Missing input: ' + key);
  }
  return result;
}

export type HttpResponse = { status: number; body: unknown };

export function request(method: 'GET' | 'POST', path: string, values: Data) {
  if (method === 'POST') return { method, path, body: values };
  const query = Object.entries(values).map(([key, value]) => key + '=' + encodeURIComponent(String(value)));
  return { method, path: query.length ? path + '?' + query.join('&') : path };
}
