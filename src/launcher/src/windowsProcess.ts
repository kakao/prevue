import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { jobScript } from './windowsJob.ts';
import { serviceJob, startPowerShell } from './windowsPermissions.ts';

const jobs = new WeakMap<ChildProcess, ChildProcess>();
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
  // Keep the worker gated until its independent kill-on-close owner confirms assignment.
  const owner = startPowerShell(process.env.SystemRoot!, 'using System; using System.Runtime.InteropServices;\n' + jobScript,
    `[PrevueJob]::Own('${job}', ${child.pid})`);
  jobs.set(child, owner);
  const deadline = setTimeout(() => owner.kill(), 15000);
  function failed() {
    clearTimeout(deadline);
    if (!child.stdin!.writableEnded) child.stdin!.end();
  }
  owner.once('error', failed);
  owner.once('exit', failed);
  owner.stdin.once('error', failed);
  const lines = createInterface({ input: owner.stdout });
  lines.once('error', failed);
  lines.once('line', line => {
    if (line !== 'ready' || owner.killed || child.stdin!.writableEnded) return;
    clearTimeout(deadline);
    child.stdin!.end('1');
  });
  child.once('close', () => {
    jobs.delete(child);
    clearTimeout(deadline);
    if (child.stdin!.writableEnded) owner.stdin.end('release\n');
    else owner.kill();
  });
  return child;
}

export function stopJob(child: ChildProcess) {
  const job = jobs.get(child);
  if (job && !job.killed && job.exitCode === null && !job.kill()) throw new Error('Could not stop the Prevue worker job');
}

export function service(command: string, args: string[], options: SpawnOptions) {
  const owned = process.env._PREVUE_JOBS;
  if (!owned) return spawn(command, args, { ...options, detached: true, windowsHide: true });
  const env = { ...(options.env ?? process.env) };
  delete env._PREVUE_JOBS;
  const changed: string[] = [];
  let child: ChildProcess | undefined;
  try {
    for (const job of owned.split(',')) {
      if (!serviceJob('detach', job)) throw new Error('Could not detach the Prevue service');
      changed.push(job);
    }
    child = spawn(command, args, { ...options, env, detached: true, windowsHide: true });
    return child;
  } finally {
    let restored = true;
    for (const job of changed) if (!serviceJob('restore', job)) restored = false;
    if (!restored) {
      child?.kill();
      throw new Error('Could not restore the Prevue worker job');
    }
  }
}
