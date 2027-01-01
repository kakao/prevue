export type Data = Record<string, any>;
export type Event = { tool: string; input: string; output?: string; exit?: number | null };
export function json(value: unknown, sort = false): string {
  if (Array.isArray(value)) return '[' + value.map((v) => json(v, sort)).join(', ') + ']';
  if (value && typeof value === 'object') {
    const fields = Object.keys(value).filter((k) => (value as Data)[k] !== undefined);
    if (sort) fields.sort();
    return '{' + fields.map((k) => JSON.stringify(k) + ': ' + json((value as Data)[k], sort)).join(', ') + '}';
  }
  return JSON.stringify(value ?? null);
}
export function* records(lines: string) {
  for (const line of lines.split('\n')) {
    try {
      const value = JSON.parse(line);
      if (value && typeof value === 'object') yield value as Data;
    } catch {}
  }
}
