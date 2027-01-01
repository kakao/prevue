import { Socket } from 'node:net';
import { createHmac, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, utimesSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthenticationFailed, cancelRestarts, request, secret, session, trusted, write } from './auth.ts';

let home: string;
let directory: string;
let server: Server | undefined;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'prevue-auth-'));
  directory = join(home, 'servers');
});

afterEach(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise<void>(resolve => server!.close(() => resolve()));
    server = undefined;
  }
  rmSync(home, { recursive: true, force: true });
});

function publish(port: number, repo = '프로젝트') {
  const folder = session(directory, port, JSON.stringify(['checkout', 'app', null, repo]));
  write(join(directory, 'auth', String(port)), basename(folder));
  return folder;
}

it('creates only distinct private agent and viewer credentials', () => {
  const folder = publish(9601);
  expect(statSync(folder).mode & 0o777).toBe(0o700);
  expect(existsSync(join(folder, 'cli'))).toBe(false);
  expect(secret(join(folder, 'agent'))).not.toBe(secret(join(folder, 'viewer')));
  for (const name of ['agent', 'viewer']) {
    const file = join(folder, name);
    const info = statSync(file);
    expect(info.mode & 0o777).toBe(0o600);
    const uid = vi.spyOn(process, 'getuid').mockReturnValue(info.uid + 1);
    try {
      expect(() => secret(file)).toThrow(AuthenticationFailed);
    } finally {
      uid.mockRestore();
    }
    symlinkSync(file, file + '-link');
    expect(() => secret(file + '-link')).toThrow(AuthenticationFailed);
    chmodSync(file, 0o644);
    expect(() => secret(file)).toThrow(AuthenticationFailed);
    rmSync(file);
    expect(() => secret(file)).toThrow(AuthenticationFailed);
  }
});

it('migrates only a matching pending legacy session and consumes its restart once', () => {
  const folder = publish(9601);
  const agent = join(folder, 'agent');
  const legacy = join(folder, 'cli');
  const key = secret(agent);
  const viewer = secret(join(folder, 'viewer'));
  renameSync(agent, legacy);
  const previous = String.raw`["checkout", "app", null, "\ud504\ub85c\uc81d\ud2b8"]`;
  expect(readFileSync(join(folder, 'target'), 'utf8')).toBe(previous);
  write(join(folder, 'restart'), 'restart');
  expect(session(directory, '09601', 'different')).not.toBe(folder);
  expect(existsSync(agent)).toBe(false);
  expect(session(directory, 9601, JSON.stringify(['checkout', 'app', null, '프로젝트']))).toBe(folder);
  expect(secret(agent)).toBe(key);
  expect(secret(join(folder, 'viewer'))).toBe(viewer);
  expect(existsSync(legacy)).toBe(false);
  expect(session(directory, 9601, previous)).not.toBe(folder);
});

it('keeps a restart retryable if recording the new owner fails during migration', () => {
  const folder = publish(9601);
  const target = readFileSync(join(folder, 'target'), 'utf8');
  const owner = join(folder, 'owner');
  const agent = join(folder, 'agent');
  const key = secret(agent);
  const viewer = secret(join(folder, 'viewer'));
  renameSync(agent, join(folder, 'cli'));
  write(join(folder, 'restart'), 'restart');
  rmSync(owner);
  mkdirSync(owner);
  expect(() => session(directory, 9601, target)).toThrow();
  expect(existsSync(join(folder, 'restart'))).toBe(true);
  rmSync(owner, { recursive: true });
  expect(session(directory, 9601, target)).toBe(folder);
  expect(secret(agent)).toBe(key);
  expect(secret(join(folder, 'viewer'))).toBe(viewer);
  expect(existsSync(join(folder, 'restart'))).toBe(false);
});

it('rejects an unsafe legacy key before claiming a restart', () => {
  const folder = publish(9601);
  const legacy = join(folder, 'cli');
  renameSync(join(folder, 'agent'), legacy);
  chmodSync(legacy, 0o644);
  write(join(folder, 'restart'), 'restart');
  expect(() => session(directory, 9601, readFileSync(join(folder, 'target'), 'utf8'))).toThrow(AuthenticationFailed);
  expect(existsSync(join(folder, 'restart'))).toBe(true);
  expect(existsSync(join(folder, 'agent'))).toBe(false);
});

it('only revokes pending restarts in the requested project and preserves a recent respawn', () => {
  const one = publish(9101, 'one');
  const two = publish(9201, 'two');
  const child = publish(9301);
  write(join(one, 'restart'), 'restart');
  write(join(two, 'restart'), 'restart');
  write(join(child, 'respawn'), 'respawn');
  cancelRestarts(directory, undefined, 'checkout', 'one');
  expect(existsSync(one)).toBe(false);
  expect(existsSync(two)).toBe(true);
  for (const folder of [two, child]) write(join(folder, 'owner'), '99999999999');
  utimesSync(join(two, 'restart'), 0, 0);
  publish(9401);
  expect(existsSync(child)).toBe(true);
  expect(existsSync(two)).toBe(false);
});

async function listener(mode: 'normal' | 'close' | 'forged' | 'unsigned' | 'stream' | 'broken') {
  const calls: string[] = [];
  const sockets = new Set();
  const key = randomBytes(32);
  const challenge = randomBytes(32).toString('hex');
  const proof = (prefix: string, data = Buffer.alloc(0)) =>
    createHmac('sha256', key).update(prefix).update(data).digest('hex');
  server = createServer(async (req, res) => {
    calls.push(req.url!);
    sockets.add(req.socket);
    if (req.url === '/server') {
      const nonce = mode === 'forged' ? 'stale' : req.headers['x-prevue-challenge'];
      res.setHeader('Connection', mode === 'close' ? 'close' : 'keep-alive');
      res.end(challenge + ':' + proof(`hello\n${port}\n${nonce}\n${challenge}`));
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const data = Buffer.concat(chunks);
    const signed = proof(`request\n${port}\n${challenge}\n${req.method}\n${req.url}\n`, data);
    if (req.headers['x-prevue-proof'] !== challenge + ':' + signed) {
      res.writeHead(401).end();
      return;
    }
    const stream = mode === 'stream' || mode === 'broken';
    const output = stream ? Buffer.alloc(0) : data;
    if (mode !== 'unsigned') res.setHeader('X-Prevue-Reply', proof(`response\n${challenge}\n200\n`, output));
    if (stream) {
      for (const [sequence, value] of ['first', 'second'].entries()) {
        const body = Buffer.from(value);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(body.length);
        res.write(size.subarray(0, 1));
        res.write(size.subarray(1));
        res.write(proof(`chunk\n${challenge}\n${sequence}\n`, body));
        res.write(mode === 'broken' && sequence ? 'forged' : value);
      }
    }
    res.end(output);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No listener');
  const port = address.port;
  const folder = publish(port);
  write(join(folder, 'agent'), key.toString('hex'));
  return { calls, sockets, port, folder };
}

it('authenticates the local server and signed JSON response on one connection', async () => {
  const { port, calls, sockets } = await listener('normal');
  expect(await request(directory, port, '/shutdown', 1, '{}', false, undefined, undefined, 'past')).toEqual(['', '401', 22]);
  expect(calls).toEqual([]);
  const body = JSON.stringify({ path: '/프로젝트' });
  expect(await request(directory, port, '/show', 1, body)).toEqual([body, '200', 0]);
  expect(calls).toEqual(['/server', '/show']);
  expect(sockets.size).toBe(1);
});

it.each(['close', 'forged'] as const)('never sends user data after a %s handshake', async mode => {
  const { port, calls, folder } = await listener(mode);
  expect(await request(directory, port, '/show', 1, 'private')).toEqual(['', '401', 22]);
  chmodSync(join(folder, 'agent'), 0o644);
  expect(await request(directory, port, '/show', 1, 'private')).toEqual(['', '401', 22]);
  expect(calls).toEqual(['/server']);
});

it('never retries an invalid agent file or a rejected signature with a working legacy key', async () => {
  const { port, calls, folder } = await listener('normal');
  const agent = join(folder, 'agent');
  renameSync(agent, join(folder, 'cli'));
  expect(await request(directory, port, '/status', 1)).toEqual(['', '200', 0]);
  expect(existsSync(agent)).toBe(false);
  calls.length = 0;
  write(agent, randomBytes(32).toString('hex'));
  expect(await request(directory, port, '/shutdown', 1, '{}')).toEqual(['', '401', 22]);
  expect(calls).toEqual(['/server']);
  write(agent, 'invalid');
  expect(await request(directory, port, '/shutdown', 1, '{}')).toEqual(['', '401', 22]);
  rmSync(agent);
  symlinkSync(join(folder, 'missing'), agent);
  expect(await request(directory, port, '/shutdown', 1, '{}')).toEqual(['', '401', 22]);
  expect(calls).toEqual(['/server']);
  write(join(folder, 'restart'), 'restart');
  expect(() => session(directory, port, readFileSync(join(folder, 'target'), 'utf8'))).toThrow(AuthenticationFailed);
});

it('refuses an unsigned response', async () => {
  const { port } = await listener('unsigned');
  expect(await request(directory, port, '/status', 1)).toEqual(['', '401', 22]);
});

it.each(['stream', 'broken'] as const)('forwards only verified frames from a %s response', async mode => {
  const { port } = await listener(mode);
  const frames: string[] = [];
  const result = await request(directory, port, '/frames', 1, undefined, false, body => { frames.push(body.toString()); });
  expect(result).toEqual(mode === 'stream' ? ['', '200', 0] : ['', '401', 22]);
  expect(frames).toEqual(mode === 'stream' ? ['first', 'second'] : ['first']);
});

it('requires a private preparation parent and distinguishes denied connections from bad authentication', async () => {
  const folder = join(home, 'preparations/request');
  trusted(folder);
  expect(statSync(join(home, 'preparations')).mode & 0o777).toBe(0o700);
  chmodSync(join(home, 'preparations'), 0o770);
  expect(() => trusted(folder)).toThrow(AuthenticationFailed);
  publish(9601);
  const socket = vi.spyOn(Socket.prototype, 'connect').mockImplementation(() => {
    throw Object.assign(new Error('permission denied'), { code: 'EPERM' });
  });
  try {
    expect(await request(directory, 9601, '/status', 1)).toEqual(['', '000', 28]);
  } finally {
    socket.mockRestore();
  }
});
