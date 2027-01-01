import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it, vi } from 'vitest';
import { windows } from './host.ts';
import { cacheArgs, copyJars, spawnOwned, terminateOwned, waitOwned } from './process.ts';
import * as jobs from './windowsProcess.ts';
import { signal0, state } from './records.ts';
import { keyOfStatus } from './seats.ts';
import { processStart } from './windowsPermissions.ts';

it.runIf(windows)('keeps a matching live server record but rejects a reused PID without inspecting its command line', () => {
  const started = processStart(process.pid);
  expect(started).toBeGreaterThan(0);
  expect(state(`${process.pid} ${started}`, 9876, 0)).toBe('unknown');
  expect(state(`${process.pid} 1`, 9876, 0)).toBe('gone');
  expect(state(`${process.pid} 1 bad`, 9876, 0)).toBe('gone');
  expect(keyOfStatus(JSON.stringify({ overlay: 'C:\\Users\\me\\.PREVUE\\projects\\win-ABC\\overlay\\app' }))).toBe('win-abc');
});

it.runIf(windows)('preserves drive letters and the remaining classpath when copying versioned jars without Unix tools', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prevue jars-'));
  try {
    const jar = join(dir, 'app.jar');
    const bridge = join(dir, 'bridge.jar');
    const rest = ';' + join(dir, 'another.jar');
    writeFileSync(jar, 'one');
    writeFileSync(bridge, 'bridge');
    const copy = () => copyJars(dir, '9010', { PREVUE_CP: jar + rest, PREVUE_BRIDGE: bridge });
    const [cp, copiedBridge] = copy();
    expect(cp.endsWith(rest)).toBe(true);
    expect(readFileSync(copiedBridge, 'utf8')).toBe('bridge');
    writeFileSync(jar, 'two');
    expect(copy()[0]).not.toBe(cp);
    expect(readFileSync(cp.slice(0, -rest.length), 'utf8')).toBe('one');
    expect(cacheArgs(dir, [], dir)).toEqual({ flags: [] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it.runIf(windows)('reports a failed job stop without waiting for the worker to close', async () => {
  const worker = spawnOwned([process.execPath, '-e', 'process.once("message", () => process.exit())'], 'ipc');
  const closed = once(worker, 'close');
  const controller = new AbortController();
  const stop = vi.spyOn(jobs, 'stopJob').mockImplementationOnce(() => { throw new Error('job unavailable'); });
  try {
    const result = waitOwned(worker, controller.signal, 0);
    controller.abort();
    await expect(result).rejects.toThrow('job unavailable');
    expect(worker.exitCode).toBeNull();
  } finally {
    stop.mockRestore();
    await terminateOwned(worker, 0);
    await closed;
  }
});

it.runIf(windows)('cancels descendants without terminating an independently launched service', async () => {
  const home = mkdtempSync(join(tmpdir(), 'prevue job-'));
  const marker = join(home, 'ready');
  const release = join(home, 'release');
  const finished = join(home, 'finished');
  const helper = pathToFileURL(join(import.meta.dirname, 'windowsProcess.ts')).href;
  const script = `
    import { spawn } from 'node:child_process';
    import { writeFileSync } from 'node:fs';
    import { service } from ${JSON.stringify(helper)};
    const server = service(process.execPath, ['-e', ${JSON.stringify(`
      const fs = require('node:fs');
      setInterval(() => {
        if (fs.existsSync(${JSON.stringify(release)})) {
          fs.writeFileSync(${JSON.stringify(finished)}, 'done');
          process.exit();
        }
      }, 50);
      setTimeout(() => process.exit(1), 10000);
    `)}], { stdio: 'ignore' });
    server.unref();
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { detached: true, stdio: 'ignore' });
    writeFileSync(${JSON.stringify(marker)}, String(child.pid));
  `;
  const worker = spawnOwned([process.execPath, '--input-type=module', '-e', script], 'stdout');
  const closed = once(worker, 'close');
  try {
    await vi.waitFor(() => expect(existsSync(marker)).toBe(true), { timeout: 5000 });
    const pid = Number(readFileSync(marker, 'utf8'));
    expect(signal0(pid)).toBe('ok');
    await terminateOwned(worker, 0);
    await closed;
    writeFileSync(release, '');
    await vi.waitFor(() => expect(signal0(pid)).toBe('esrch'));
    await vi.waitFor(() => expect(existsSync(finished)).toBe(true), { timeout: 3000 });
  } finally {
    await terminateOwned(worker, 0);
    rmSync(home, { recursive: true, force: true });
  }
}, 15000);
