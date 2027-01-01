import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import * as auth from './auth.ts';
import { LAUNCHER, binary, objectOf, read, workerArgs } from './common.ts';
import { selectHost, service } from './host.ts';
import { commandOf, signal0 } from './records.ts';

type Browser = (url: string) => boolean | Promise<boolean>;

export const findBrowser = selectHost<() => Browser | undefined>({
  windows() {
    const command = join(process.env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    return async url => {
      const script = '$ErrorActionPreference = "Stop"; Start-Process -FilePath ([Console]::In.ReadToEnd())';
      const browser = service(command, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      browser.stdin!.on('error', () => {});
      browser.stdin!.end(url);
      return (await once(browser, 'close'))[0] === 0;
    };
  },
  posix() {
    const paths = (process.env.PATH || '').split(delimiter);
    const command = ['open', 'xdg-open'].flatMap(name => paths.map(path => join(path, name))).find(binary);
    if (!command) return undefined;
    return url => spawnSync(command, [url], { stdio: 'ignore' }).status === 0;
  },
});

export function checked(directory: string) {
  auth.trusted(dirname(directory));
  return auth.privateFolder(directory);
}

export function serveArgs(directory: string) {
  return workerArgs({ command: 'serve', directory });
}

type PreparationHost = {
  create(parent: string): string;
  checkBeforeStop?(directory: string): void;
  stop(directory: string): void | Promise<void>;
};

export const preparationHost = selectHost<PreparationHost>({
  windows: {
    create: parent => auth.privateFolder(join(parent, 'request-' + randomUUID())),
    checkBeforeStop: checked,
    stop(directory) {
      auth.write(join(directory, 'stop.request'), '');
    },
  },
  posix: {
    create: parent => mkdtempSync(join(parent, 'request-')),
    async stop(directory) {
      const { pid } = objectOf(read(join(directory, 'server.json')));
      if (!Number.isInteger(pid) || pid <= 1) return;
      const command = commandOf(pid)?.trim();
      const previous = join(LAUNCHER, 'prevue_prepare.py') + ' serve ' + directory;
      if (!command?.endsWith(serveArgs(directory).slice(1).join(' ')) && !command?.endsWith(previous)) return;
      process.kill(pid, 'SIGTERM');
      for (let i = 0; i < 40 && existsSync(directory); i++) await delay(25);
      if (signal0(pid) === 'esrch') rmSync(directory, { recursive: true, force: true });
    },
  },
});
