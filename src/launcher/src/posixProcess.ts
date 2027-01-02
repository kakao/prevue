import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export function spawnOwned(argv: string[], mode: 'ipc' | 'capture' | 'stdout'): ChildProcess {
  return spawn(argv[0], argv.slice(1), {
    detached: true,
    stdio: mode === 'stdout' ? ['ignore', 'pipe', 'inherit'] : ['ignore', 'ignore', mode === 'capture' ? 'pipe' : 'inherit', 'ipc'],
  });
}

export async function terminateOwned(child: ChildProcess, grace: number) {
  if (child.pid) await terminateGroup(child.pid, grace);
}

export async function terminateGroup(pid: number, grace: number) {
  const deadline = performance.now() + grace;
  try {
    process.kill(-pid, 'SIGTERM');
    while (performance.now() < deadline) {
      await delay(50);
      process.kill(-pid, 0);
    }
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

export function runningCommands() {
  const ps = spawnSync('ps', ['-A', '-ww', '-o', 'command='], {
    timeout: 10000, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  return ps.status === 0 ? ps.stdout : null;
}
