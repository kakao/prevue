import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { dirname } from 'node:path';
import { expect, it, vi } from 'vitest';
import { windows } from './host.ts';
import { portUnused, processStart } from './windowsPermissions.ts';
import { startJob, stopJob } from './windowsProcess.ts';

it.runIf(windows)('recovers after PowerShell cannot start and keeps a working transport after a rejected command', () => {
  const missing = dirname(process.execPath);
  const wait = vi.spyOn(Atomics, 'wait').mockReturnValueOnce('timed-out');
  try {
    expect(processStart(process.pid)).toBeUndefined();
  } finally {
    wait.mockRestore();
  }
  try {
    vi.stubEnv('SystemRoot', missing);
    expect(processStart(process.pid)).toBeUndefined();
    vi.unstubAllEnvs();
    const started = processStart(process.pid);
    expect(started).toBeGreaterThan(0);
    vi.stubEnv('SystemRoot', missing);
    expect(processStart(-1)).toBeUndefined();
    expect(processStart(process.pid)).toBe(started);
  } finally {
    vi.unstubAllEnvs();
  }
}, 10000);

it.runIf(windows)('starts jobs without blocking MCP and isolates lookup timeouts and cancellation', async () => {
  const argv = [process.execPath, '-e', `process.on('message', value => process.send(value))`];
  const blocking = vi.spyOn(Atomics, 'wait');
  const first = startJob(argv, 'ipc');
  const blocked = blocking.mock.calls.length;
  blocking.mockRestore();
  const closed = once(first, 'close');
  try {
    const second = startJob(argv, 'ipc');
    const done = once(second, 'close');
    try {
      expect(blocked).toBe(0);
      const ready = once(first, 'message');
      first.send('ready');
      await ready;
      const started = processStart(process.pid);
      expect(started).toBeGreaterThan(0);
      const wait = vi.spyOn(Atomics, 'wait');
      try {
        wait.mockReturnValueOnce('timed-out');
        expect(processStart(process.pid)).toBeUndefined();
        expect(processStart(process.pid)).toBe(started);
        stopJob(first);
      } finally {
        wait.mockRestore();
      }
      await closed;
      const reply = once(second, 'message');
      second.send('still running');
      expect((await reply)[0]).toBe('still running');
    } finally {
      stopJob(second);
      await done;
    }
  } finally {
    if (first.exitCode === null) stopJob(first);
    await closed;
  }
}, 12000);

it.runIf(windows).each(['0.0.0.0', '::'])('detects a listener on %s even without an IPv4 loopback binding', async host => {
  const server = createServer();
  server.listen({ host, port: 0, ipv6Only: host === '::' });
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  try {
    expect(portUnused(port)).toBe(false);
  } finally {
    const closed = once(server, 'close');
    server.close();
    await closed;
  }
  expect(portUnused(port)).toBe(true);
});
