import { fork } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import type { Answer } from '@prevue/agent';
import { terminateGroup } from '@prevue/launcher';
import type { Request, Response } from './worker.ts';

export async function execute(request: Request, signal: AbortSignal): Promise<Answer> {
  signal.throwIfAborted();
  const child = fork(join(import.meta.dirname, import.meta.filename.endsWith('.ts') ? 'worker.ts' : 'worker.js'), [], {
    detached: true, execArgv: [], stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let log = '';
  child.stderr!.setEncoding('utf8').on('data', text => { log = (log + text).slice(-8000); });
  let response: Response | undefined;
  child.once('message', (message: Response) => { response = message; });
  let terminated: Promise<void> | undefined;
  const stop = () => {
    if (child.pid) terminated = terminateGroup(child.pid, 3000);
  };
  signal.addEventListener('abort', stop, { once: true });
  let drain: NodeJS.Timeout | undefined;
  child.once('exit', () => {
    drain = setTimeout(() => child.stderr?.destroy(), 5000);
  });
  try {
    const closed = once(child, 'close');
    child.send(request);
    const [code] = await closed;
    signal.throwIfAborted();
    if (!response) throw new Error(log.trim() || 'Agent worker exited without a result (' + code + ')');
    if ('error' in response) throw Object.assign(new Error(response.error), { code: response.code });
    return { ...response.answer, log: response.answer.log || log };
  } finally {
    clearTimeout(drain);
    signal.removeEventListener('abort', stop);
    await terminated;
  }
}
