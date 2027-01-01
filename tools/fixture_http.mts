import { join } from 'node:path';
import { request as signed } from '@prevue/launcher';
import { executionHome } from '../src/launcher/src/common.ts';
import { viewerFile } from '../src/launcher/src/auth.ts';

export function exchange(
  port: number | string,
  path: string,
  timeout: number,
  body?: string,
  home = executionHome(),
  signal?: AbortSignal
) {
  return signed(join(home, 'servers'), String(port), path, timeout, body, false, undefined, signal);
}

export async function request(
  port: number | string,
  path: string,
  body?: object,
  timeout = 10,
  home?: string,
  signal?: AbortSignal
) {
  const [text, status, code] = await exchange(port, path, timeout, JSON.stringify(body), home, signal);
  if (code) throw new Error(`Prevue ${path} on ${port} failed (${status})`, { cause: { code } });
  return JSON.parse(text);
}

export async function stream(
  port: number | string,
  path: string,
  consume: (chunk: Buffer) => void | boolean,
  signal?: AbortSignal
) {
  const [, status, code] = await signed(
    join(executionHome(), 'servers'),
    String(port),
    path,
    30,
    undefined,
    false,
    consume,
    signal
  );
  if (code || status !== '200') throw new Error(`Prevue stream on ${port} failed (${status})`);
}

if (import.meta.main) {
  const [port, path] = process.argv.slice(2);
  if (port === 'viewer') console.log(await viewerFile(path));
  else
    await stream(port, path, (chunk) => {
      process.stdout.write(chunk);
    });
}
