import { execFile, type ExecFileOptions } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';

export const now = () => performance.now();
export const elapsed = (start: number) => Math.round(now() - start);
export function median(values: number[]) {
  if (!values.length) throw new Error('표본이 없다');
  const v = values.toSorted((a, b) => a - b);
  return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2;
}
export function p90(values: number[]) {
  return values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.9) - 1];
}

export async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  server.close();
  if (!address || typeof address === 'string') throw new Error('No local port');
  return address.port;
}

export function capture(command: string, args: string[], options: ExecFileOptions = {}) {
  const started = now();
  const result = Promise.withResolvers<{ code: number; stdout: string; stderr: string; ms: number }>();
  const child = execFile(
    command,
    args,
    { maxBuffer: 64 * 1024 ** 2, ...options, encoding: 'utf8' },
    (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') return result.reject(error);
      result.resolve({ code: Number(error?.code ?? 0), stdout, stderr, ms: elapsed(started) });
    }
  );
  child.stdin?.end();
  return Object.assign(result.promise, { child });
}
