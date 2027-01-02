import { checked, object, type Data, type Field, type Input } from '../input.ts';
import { commands } from './contract.ts';

export type Command = keyof typeof commands;
type Args<C extends Command> = Input<(typeof commands)[C]['fields']>;
type Group<T, Keys> = Required<Pick<T, Extract<Keys, keyof T>>>;
type Alternatives<T, Groups, All = Groups> = Groups extends readonly string[]
  ? Group<T, Groups[number]> & Partial<Record<Exclude<Extract<All, readonly string[]>[number], Groups[number]>, never>>
  : never;
type NotBoth<F, A extends string, B extends string> = F extends Record<A, { opposite: B }> & Record<B, { opposite: A }>
  ? Partial<Record<A, true> & Record<B, false>> | Partial<Record<A, false> & Record<B, true>>
  : Partial<Record<A, false>> | Partial<Record<B, false>>;
type Constraint<T, F, R> =
  R extends { rule: 'exactlyOne'; of: infer G extends readonly (readonly string[])[] } ? Alternatives<T, G[number]> :
  R extends { rule: 'atLeastOne'; of: infer G extends readonly (readonly string[])[] } ? RequiredGroup<T, G[number]> :
  R extends { rule: 'onlyWith'; of: readonly [readonly [infer K extends string], readonly (infer Other)[]] }
    ? ({ [P in K]?: false } | Group<T, Other>) :
  R extends { rule: 'notBoth'; of: readonly [readonly [infer A extends string], readonly [infer B extends string]] }
    ? NotBoth<F, A, B> : unknown;
type RequiredGroup<T, G> = G extends readonly string[] ? Group<T, G[number]> : never;
type Constraints<T, F, Rules> = Rules extends readonly [infer Head, ...infer Tail]
  ? Constraint<T, F, Head> & Constraints<T, F, Tail> : unknown;

export type AgentInput<C extends Command> = C extends Command
  ? Args<C> & Constraints<Args<C>, (typeof commands)[C]['fields'], (typeof commands)[C]['rules']> : never;

type PathStyle = 'win32' | 'posix';

function absolute(value: unknown, style?: PathStyle) {
  if (typeof value !== 'string') return false;
  if (style !== 'win32' && value.startsWith('/')) return true;
  return style !== 'posix' && /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/.test(value);
}

function agentValue(kind: string, value: unknown, key: string, style?: PathStyle) {
  switch (kind) {
    case 'path':
    case 'output':
      if (!absolute(value, style)) throw new TypeError(key + ' must be an absolute path');
      return true;
    case 'files': return Array.isArray(value) && Array.from(value).every(item => absolute(item, style));
    case 'pairs': return object(value) && Object.entries(value).every(([key, item]) =>
      /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && typeof item === 'string');
    case 'target': return absolute(value, style) || typeof value === 'string' &&
      /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*(#\d+)?$/.test(value);
    case 'language': return typeof value === 'string' && /^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/.test(value);
    case 'minutes': return typeof value === 'string' && /^\d{1,9}m?$/.test(value);
    default: return false;
  }
}

export function validateAgentInput<C extends Command>(command: C, input: unknown, style?: PathStyle): AgentInput<C> {
  if (!Object.hasOwn(commands, command)) throw new TypeError('Unknown command');
  const spec = commands[command];
  const fields: Record<string, Field> = spec.fields;
  const given: Data = {};
  const values = checked(fields, input, (kind, value, key) => agentValue(kind, value, key, style));
  for (const [key, value] of Object.entries(values)) {
    if (fields[key].kind === 'number' && typeof value === 'number' && value !== 0 && Math.abs(value) < 0.0001) {
      throw new TypeError(key + ' must be a plain number');
    }
    const { opposite } = fields[key];
    if (value !== false) given[key] = value;
    else if (opposite) given[opposite] = true;
  }
  for (const { rule, of } of spec.rules) {
    const touched = of.map(group => group.some(key => Object.hasOwn(given, key)));
    const whole = of.map(group => group.every(key => Object.hasOwn(given, key)));
    const count = touched.filter(Boolean).length;
    if ((rule === 'exactlyOne' && (count !== 1 || !whole.includes(true))) ||
        (rule === 'atLeastOne' && !whole.includes(true)) ||
        (rule === 'notBoth' && count > 1) ||
        (rule === 'onlyWith' && whole[0] && !whole[1])) {
      throw new TypeError(command + ' ' + rule + ': ' + of.map(group => group.join(' + ')).join(', '));
    }
  }
  if (command === 'focus') {
    if (given.device !== undefined && given.size !== undefined) throw new TypeError('Choose size or device');
    if (given.device === undefined && (given.folded || given.orientation)) throw new TypeError('Missing device');
    if (given.off && (given.size || given.device || given.systemUi || given.edgeToEdge)) {
      throw new TypeError('Display options require interactive mode');
    }
  }
  for (const [key, field] of Object.entries(fields)) {
    if (field.default !== undefined) given[key] ??= field.default;
  }
  return given as AgentInput<C>;
}
