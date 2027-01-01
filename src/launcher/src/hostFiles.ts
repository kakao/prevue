import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { windows } from './host.ts';

export function checksum(input: Buffer) {
  return windows ? createHash('sha256').update(input).digest('hex').slice(0, 16)
    : execFileSync('cksum', { input, encoding: 'utf8' }).split(/\s+/)[0];
}

export function jarKey(jar: string, bridge: string, stamps: Buffer) {
  const sums = windows ? Buffer.from(checksum(readFileSync(jar)) + checksum(readFileSync(bridge)))
    : spawnSync('cksum', [jar, bridge]).stdout;
  return checksum(Buffer.concat([sums, stamps]));
}

export async function tail(path: string, count: number): Promise<[string, number]> {
  if (!windows) {
    const log = spawn('tail', ['-n', String(count), path], { stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    log.stdout.setEncoding('utf8').on('data', part => { text += part; });
    const [code] = await once(log, 'close');
    return [text.replace(/\n+$/, ''), code ?? 1];
  }
  try {
    const file = await open(path);
    const lines: string[] = [];
    try {
      for await (const line of file.readLines()) {
        if (lines.length === count) lines.shift();
        if (count) lines.push(line);
      }
    } finally { await file.close(); }
    return [lines.join('\n').replace(/\n+$/, ''), 0];
  } catch (error) {
    process.stderr.write(String(error) + '\n');
    return ['', 1];
  }
}

export function sizeMb(path: string) {
  if (!path || !existsSync(path)) return null;
  if (!windows) {
    const result = spawnSync('du', ['-sk', path], { encoding: 'utf8' });
    const kb = parseInt(result.stdout, 10);
    return Number.isFinite(kb) ? Math.round(kb / 1024) : null;
  }
  let bytes = 0;
  const dirs = [path];
  try {
    while (dirs.length) {
      const dir = dirs.pop()!;
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        if (item.isDirectory()) dirs.push(join(dir, item.name));
        else if (item.isFile()) bytes += statSync(join(dir, item.name)).size;
      }
    }
  } catch { return null; }
  return Math.round(bytes / (1024 * 1024));
}
