import { execFile, type ExecFileOptions } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { createServer } from 'node:net';

const cancellation = new AbortController();
export const signal = cancellation.signal;
export const delay = (ms: number) => sleep(ms, undefined, { signal });
export async function runMeasurement(run: () => Promise<void>) {
  const cancel = (name: NodeJS.Signals) => {
    if (signal.aborted) return;
    process.exitCode = name === 'SIGINT' ? 130 : 143;
    cancellation.abort(Error('측정 취소'));
  };
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  try {
    await run();
  } catch (error) {
    if (!signal.aborted) throw error;
    console.error(String(error));
  } finally {
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
  }
}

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
  const { signal: abort, ...settings } = options;
  abort?.throwIfAborted();
  const started = now();
  const result = Promise.withResolvers<{ code: number; stdout: string; stderr: string; ms: number }>();
  const child = execFile(
    command,
    args,
    { maxBuffer: 64 * 1024 ** 2, ...settings, encoding: 'utf8' },
    (error, stdout, stderr) => {
      abort?.removeEventListener('abort', stop);
      if (abort?.aborted) return result.reject(abort.reason);
      if (error && typeof error.code !== 'number') return result.reject(error);
      result.resolve({ code: Number(error?.code ?? 0), stdout, stderr, ms: elapsed(started) });
    }
  );
  const stop = () => {
    child.kill('SIGTERM');
  };
  abort?.addEventListener('abort', stop, { once: true });
  child.stdin?.end();
  return Object.assign(result.promise, { child });
}
