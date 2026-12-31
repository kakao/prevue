export type Value = string | number | boolean | null | Value[] | Properties;
export interface Properties { [key: string]: Value }
export interface Module { type: string; props: Properties }

export function isMap(value: Value): value is Properties {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function strings(value: Value): string[] {
  if (value == null) return [];
  if (!Array.isArray(value) || !value.every(v => typeof v === 'string')) throw new Error(`Expected strings: ${JSON.stringify(value)}`);
  return value;
}

export function merge(base: Properties, over: Properties): Properties {
  const result = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const old = result[key];
    if (Array.isArray(old) && Array.isArray(value)) result[key] = [...old, ...value];
    else if (isMap(old) && isMap(value)) result[key] = merge(old, value);
    else result[key] = value;
  }
  return result;
}

function add(a: Value, b: Value): Value {
  if (a == null) return b;
  if (b == null) return a;
  if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
  if (isMap(a) && isMap(b)) return merge(a, b);
  if (typeof a === 'number' && typeof b === 'number') return a + b;
  if (typeof a === 'string' && typeof b === 'string') return a + b;
  throw new SyntaxError('Incompatible operands');
}

function tokens(text: string) {
  const token = /\s+|\/\/[^\n]*|\/\*.*?\*\/|"(?:\\.|[^"\\])*"|`[^`]*`|-?\d+|[A-Za-z_][A-Za-z0-9_.]*|\+=|[{}\[\]():,=+]/sy;
  const result: string[] = [];
  while (token.lastIndex < text.length) {
    const pos = token.lastIndex;
    const match = token.exec(text);
    if (!match) throw new SyntaxError(`Unexpected token at ${pos}`);
    if (!/^[\s/]/.test(match[0])) result.push(match[0]);
  }
  return result;
}

export function parse(text: string): Module[] {
  const input = tokens(text);
  const env = new Map<string, Value>();
  let i = 0;

  function take(expected?: string) {
    const token = input[i++];
    if (token === undefined || (expected && token !== expected)) {
      throw new SyntaxError(`Expected ${expected ?? 'token'}, got ${token} at ${i}`);
    }
    return token;
  }

  function skipGroup() {
    take('(');
    let depth = 1;
    while (depth) {
      const token = take();
      if (token === '(') depth++;
      if (token === ')') depth--;
    }
  }

  function select(): Value {
    take('(');
    while (input[i] !== ',') {
      if (input[i] === '(') skipGroup();
      else take();
    }
    take(',');
    take('{');
    let fallback: Value = null;
    while (input[i] !== '}') {
      const pattern = input[i];
      if (pattern !== '(') take();
      if (input[i] === '(') skipGroup();
      take(':');
      const value = expression();
      if (pattern === 'default') fallback = value;
      if (input[i] === ',') take();
    }
    take('}');
    if (input[i] === ',') take();
    take(')');
    return fallback;
  }

  function properties(close: string) {
    const props: Properties = {};
    while (input[i] !== close) {
      const key = take();
      const separator = take();
      if (![':', '='].includes(separator)) throw new SyntaxError(`Bad separator ${separator}`);
      props[key.startsWith('"') ? JSON.parse(key) : key] = expression();
      if (input[i] === ',') take();
    }
    take(close);
    return props;
  }

  function atom(): Value {
    const token = take();
    if (token.startsWith('"')) return JSON.parse(token);
    if (token.startsWith('`')) return token.slice(1, -1);
    if (/^-?\d/.test(token)) return Number(token);
    if (token === '{') return properties('}');
    if (token === '[') {
      const items: Value[] = [];
      while (input[i] !== ']') {
        items.push(expression());
        if (input[i] === ',') take();
      }
      take(']');
      return items;
    }
    if (token === 'true' || token === 'false') return token === 'true';
    if (token === 'select' && input[i] === '(') return select();
    if (/^[A-Za-z_]/.test(token)) return env.get(token) ?? null;
    throw new SyntaxError(`Unexpected ${token}`);
  }

  function expression(): Value {
    let value = atom();
    while (input[i] === '+') {
      take();
      value = add(value, atom());
    }
    return value;
  }

  const modules: Module[] = [];
  while (i < input.length) {
    const name = take();
    const op = take();
    if (op === '=' || op === '+=') {
      const value = expression();
      env.set(name, op === '+=' ? add(env.get(name) ?? null, value) : value);
    } else if (op === '(' || op === '{') {
      modules.push({ type: name, props: properties(op === '(' ? ')' : '}') });
    } else throw new SyntaxError(`Unexpected ${op}`);
  }
  return modules;
}
