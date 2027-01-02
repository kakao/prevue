import { writeFileSync } from 'node:fs';
import * as auth from './auth.ts';
import { selectHost } from './host.ts';
import { processStart } from './windowsPermissions.ts';

type ServerHost = {
  publishPid(path: string, pid: number): void;
  signal?(pid: number, signal: NodeJS.Signals): boolean;
};

export const serverHost = selectHost<ServerHost>({
  windows: {
    publishPid(path, pid) {
      const started = processStart(pid);
      auth.write(path, started ? `${pid} ${started}\n` : pid + '\n');
    },
  },
  posix: {
    publishPid(path, pid) {
      writeFileSync(path, pid + '\n');
    },
    signal(pid, signal) {
      try { process.kill(pid, signal); return true; }
      catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH'; }
    },
  },
});
