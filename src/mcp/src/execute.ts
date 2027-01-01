import { join } from 'node:path';
import type { Answer } from '@prevue/agent';
import { spawnOwned, waitOwned } from '@prevue/launcher';
import type { Request, Response } from './worker.ts';

export async function execute(request: Request, signal: AbortSignal): Promise<Answer> {
  signal.throwIfAborted();
  const worker = join(import.meta.dirname, import.meta.filename.endsWith('.ts') ? 'worker.ts' : 'worker.js');
  const child = spawnOwned([process.execPath, worker], 'capture');
  let log = '';
  child.stderr!.setEncoding('utf8').on('data', text => { log = (log + text).slice(-8000); });
  let response: Response | undefined;
  child.on('message', (message: 'ready' | Response) => {
    if (message === 'ready') {
      if (!signal.aborted && child.connected) child.send(request);
    } else response = message;
  });
  let drain: NodeJS.Timeout | undefined;
  child.once('exit', () => {
    drain = setTimeout(() => child.stderr?.destroy(), 5000);
  });
  try {
    const code = await waitOwned(child, signal, 3000);
    signal.throwIfAborted();
    if (!response) throw new Error(log.trim() || 'Agent worker exited without a result (' + code + ')');
    if ('error' in response) throw Object.assign(new Error(response.error), { code: response.code });
    return { ...response.answer, log: response.answer.log || log };
  } finally {
    clearTimeout(drain);
  }
}
