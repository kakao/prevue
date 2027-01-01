import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { windows } from './host.ts';
import { jobCommand } from './windowsPermissions.ts';

const jobs = new WeakMap<ChildProcess, string>();
const gate = 'data:text/javascript,' + encodeURIComponent(`
  import { isMainThread } from 'node:worker_threads';
  if (isMainThread) {
    const { value } = await process.stdin[Symbol.asyncIterator]().next();
    if (value?.[0] !== 49) process.exit(1);
    process.stdin.destroy();
  }
`);

export function startJob([node, ...args]: string[], mode: 'ipc' | 'capture' | 'stdout') {
  const job = randomUUID();
  const env = { ...process.env, _PREVUE_JOBS: [process.env._PREVUE_JOBS, job].filter(Boolean).join(',') };
  const child = spawn(node, ['--import', gate, ...args], {
    env, detached: true, windowsHide: true,
    stdio: mode === 'stdout' ? ['pipe', 'pipe', 'inherit'] : ['pipe', 'ignore', mode === 'capture' ? 'pipe' : 'inherit', 'ipc'],
  });
  if (!child.pid) return child;
  child.stdin!.on('error', () => {});
  if (!jobCommand(`assign ${job} ${child.pid}`)) {
    child.stdin!.end();
    throw new Error('Could not assign the Prevue worker to a Windows job');
  }
  jobs.set(child, job);
  child.once('close', () => {
    jobs.delete(child);
    jobCommand('release ' + job);
  });
  child.stdin!.end('1');
  return child;
}

export function stopJob(child: ChildProcess) {
  const job = jobs.get(child);
  if (job && !jobCommand('stop ' + job)) throw new Error('Could not stop the Prevue worker job');
}

export function service(command: string, args: string[], options: SpawnOptions) {
  const owned = windows && process.env._PREVUE_JOBS;
  if (!owned) return spawn(command, args, { ...options, detached: true, windowsHide: true });
  const env = { ...(options.env ?? process.env) };
  delete env._PREVUE_JOBS;
  const changed: string[] = [];
  let child: ChildProcess | undefined;
  try {
    for (const job of owned.split(',')) {
      if (!jobCommand('detach ' + job)) throw new Error('Could not detach the Prevue service');
      changed.push(job);
    }
    child = spawn(command, args, { ...options, env, detached: true, windowsHide: true });
    return child;
  } finally {
    let restored = true;
    for (const job of changed) if (!jobCommand('restore ' + job)) restored = false;
    if (!restored) {
      child?.kill();
      throw new Error('Could not restore the Prevue worker job');
    }
  }
}
