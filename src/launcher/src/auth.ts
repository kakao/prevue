import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { Agent, request as send, type IncomingMessage } from 'node:http';
import { createConnection } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DIST, executionHome, read, ResultError, type Data } from './common.ts';
import { windows } from './host.ts';
import { signal0 } from './records.ts';
import { portUnused, readPrivateFile, secureFolder, writePrivateFile } from './windowsPermissions.ts';

export class AuthenticationFailed extends ResultError {
  constructor() {
    super({
      ok: false, authenticationFailed: true, outcome: 'Blocked',
      error: 'Cannot authenticate the local preview server. Check the Prevue installation and version. Do not restart the server.',
    }, 3);
  }
}

function checkFolder(path: string, mode: 'trusted' | 'private' | 'folder') {
  if (windows) {
    if (!secureFolder(path, mode)) throw new AuthenticationFailed();
    return path;
  }
  if (mode !== 'folder') mkdirSync(path, { mode: 0o700, recursive: true });
  const info = lstatSync(path);
  const mask = mode === 'trusted' ? 0o022 : 0o077;
  if (!info.isDirectory() || info.uid !== process.getuid?.() || (info.mode & mask)) {
    throw new AuthenticationFailed();
  }
  return path;
}

export function privateFolder(folder: string) {
  return checkFolder(folder, 'private');
}

export function write(path: string, text: string) {
  if (windows) return writePrivateFile(path, text);
  const temp = join(dirname(path), randomBytes(16).toString('hex'));
  writeFileSync(temp, text, { mode: 0o600, flag: 'wx' });
  try {
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function trusted(directory: string) {
  checkFolder(dirname(directory), 'trusted');
  return checkFolder(directory, 'trusted');
}

function authRoot(directory: string) {
  return privateFolder(join(trusted(directory), 'auth'));
}

function credential(path: string) {
  if (windows) return readPrivateFile(path);
  const info = lstatSync(path);
  if (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o7777) !== 0o600) {
    throw new AuthenticationFailed();
  }
  return readFileSync(path, 'utf8');
}

export function secret(path: string) {
  try {
    const key = credential(path);
    if (/^[a-f0-9]{64}$/.test(key)) return key;
  } catch {}
  throw new AuthenticationFailed();
}

type Port = string | number;

function agentFile(folder: string) {
  const agent = join(folder, 'agent');
  return lstatSync(agent, { throwIfNoEntry: false }) ? agent : join(folder, 'cli');
}

function current(directory: string, port: Port) {
  const root = authRoot(directory);
  const pointer = join(root, String(Number(port)));
  const name = (windows ? readPrivateFile(pointer) : readFileSync(pointer, 'utf8')).trim();
  if (!/^\d+-[a-f0-9]{32}$/.test(name) || !name.startsWith(Number(port) + '-')) throw new AuthenticationFailed();
  return checkFolder(join(root, name), 'folder');
}

export function selected(directory: string, port: Port) {
  try {
    return current(directory, port);
  } catch {
    return undefined;
  }
}

function sessions(root: string) {
  return readdirSync(root, { withFileTypes: true })
    .filter(file => file.isDirectory() && /^\d+-[a-f0-9]{32}$/.test(file.name))
    .map(file => join(root, file.name));
}

export function cancelRestarts(directory: string, port?: Port, checkout?: string, project?: string) {
  const root = authRoot(directory);
  for (const folder of sessions(root)) {
    if (port && !folder.startsWith(join(root, Number(port) + '-'))) continue;
    try {
      const marker = join(folder, 'restart');
      if (!existsSync(marker)) continue;
      const target = JSON.parse(readFileSync(join(folder, 'target'), 'utf8'));
      if (!Array.isArray(target) || (checkout && target[0] !== checkout) || (project && target.at(-1) !== project)) continue;
      unlinkSync(marker);
      rmSync(folder, { recursive: true, force: true });
    } catch {}
  }
}

function pending(folder: string, marker = 'restart') {
  try {
    const age = Date.now() - statSync(join(folder, marker)).mtimeMs;
    return age >= -1 && age < 120_000;
  } catch {
    return false;
  }
}

function abandoned(folder: string) {
  if (pending(folder) || pending(folder, 'respawn')) return false;
  try {
    const pid = readFileSync(join(folder, 'owner'), 'utf8').trim();
    return /^[1-9]\d*$/.test(pid) && signal0(Number(pid)) === 'esrch';
  } catch {
    return false;
  }
}

function targetText(target: string) {
  try {
    const value = JSON.parse(target);
    if (Array.isArray(value)) {
      return '[' + value.map(item => JSON.stringify(item).replace(/[^\x00-\x7e]/g,
        char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'))).join(', ') + ']';
    }
  } catch {}
  return target;
}

export function session(directory: string, port: Port, target: string) {
  const root = authRoot(directory);
  for (const old of sessions(root)) {
    if (abandoned(old)) {
      try {
        rmSync(old, { recursive: true, force: true });
      } catch {}
    }
  }
  const text = targetText(target);
  const previous = selected(directory, port);
  if (previous && pending(previous) && targetText(read(join(previous, 'target'))) === text) {
    const file = agentFile(previous);
    const agent = join(previous, 'agent');
    secret(file);
    secret(join(previous, 'viewer'));
    if (file !== agent) renameSync(file, agent);
    write(join(previous, 'owner'), String(process.pid));
    unlinkSync(join(previous, 'restart'));
    return previous;
  }
  const folder = privateFolder(join(root, Number(port) + '-' + randomBytes(16).toString('hex')));
  write(join(folder, 'owner'), String(process.pid));
  write(join(folder, 'target'), text);
  for (const name of ['agent', 'viewer']) write(join(folder, name), randomBytes(32).toString('hex'));
  return folder;
}

export function claimed(directory: string, port: Port) {
  try {
    const root = authRoot(directory);
    return readdirSync(root).some(name => name.startsWith(Number(port) + '-') && !abandoned(join(root, name)));
  } catch {
    return true;
  }
}

export function sign(key: string, prefix: string, data?: Buffer) {
  const hash = createHmac('sha256', Buffer.from(key, 'hex')).update(prefix);
  if (data) hash.update(data);
  return hash.digest('hex');
}

function matches(expected: string, proof: string | string[] | undefined) {
  return typeof proof === 'string' && /^[0-9a-f]{64}$/.test(proof) && timingSafeEqual(Buffer.from(expected), Buffer.from(proof));
}

type Consume = (body: Buffer) => boolean | void;
type Response = [string, string, number];

async function readParts(answer: IncomingMessage, key: string, challenge: string, consume: Consume) {
  let sequence = 0;
  const size = Buffer.alloc(4);
  let header = 0;
  let frame: Buffer | undefined;
  let offset = 0;
  for await (const data of answer) {
    let start = 0;
    while (start < data.length) {
      if (!frame) {
        const count = data.copy(size, header, start);
        start += count;
        header += count;
        if (header < 4) continue;
        const length = size.readUInt32BE();
        if (length > 64 * 1024 * 1024) throw new AuthenticationFailed();
        frame = Buffer.alloc(64 + length);
        offset = header = 0;
      }
      const count = data.copy(frame, offset, start);
      start += count;
      offset += count;
      if (offset !== frame.length) continue;
      const body = frame.subarray(64);
      const expected = sign(key, `chunk\n${challenge}\n${sequence++}\n`, body);
      if (!matches(expected, frame.toString('utf8', 0, 64))) throw new AuthenticationFailed();
      if (consume(body) === false) return;
      frame = undefined;
    }
  }
  if (frame || header) throw new AuthenticationFailed();
}

async function bytes(response: IncomingMessage, limit = Infinity) {
  const buffers: Buffer[] = [];
  let size = 0;
  for await (const part of response) {
    size += part.length;
    if (size > limit) throw new AuthenticationFailed();
    buffers.push(part);
  }
  return Buffer.concat(buffers);
}

const host = '127.0.0.1';

function probe(port: number, timeout: number, signal?: AbortSignal): Promise<Response> {
  return new Promise(resolve => {
    const socket = createConnection({ host, port, signal });
    socket.setTimeout(timeout, () => socket.destroy(new Error('timeout')));
    socket.on('error', error => resolve(['', '000', (error as NodeJS.ErrnoException).code === 'ECONNREFUSED' ? 7 : 28]));
    socket.once('connect', () => {
      socket.destroy();
      resolve(['', '401', 22]);
    });
  });
}

export async function request(directory: string, target: Port, path: string, timeout: number,
  body?: string, fail = false, consume?: Consume, signal?: AbortSignal, expectedSession?: string): Promise<Response> {
  signal?.throwIfAborted();
  const port = Number(target);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return ['', '401', 22];
  const deadline = Math.ceil(timeout * 1000);
  let key: string;
  try {
    const folder = current(directory, port);
    if (expectedSession !== undefined && folder !== expectedSession) return ['', '401', 22];
    key = secret(agentFile(folder));
  } catch {
    if (windows && portUnused(port)) return ['', '000', 7];
    const response = await probe(port, deadline, signal);
    signal?.throwIfAborted();
    return response;
  }
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  let connected = false;
  let timedOut = false;
  agent.createConnection = () => {
    if (connected) throw new AuthenticationFailed();
    connected = true;
    const socket = createConnection({ host, port });
    if (windows) {
      const timer = setTimeout(() => {
        timedOut = true;
        socket.destroy(new Error('timeout'));
      }, deadline);
      const clear = () => clearTimeout(timer);
      socket.once('connect', clear);
      socket.once('close', clear);
    }
    return socket;
  };
  function exchange(route: string, headers: Record<string, string>, data?: Buffer) {
    return new Promise<IncomingMessage>((resolve, reject) => {
      const req = send({ agent, host, port, signal, path: route, method: data ? 'POST' : 'GET', headers }, resolve);
      req.on('error', reject);
      req.setTimeout(deadline, () => {
        timedOut = true;
        req.destroy(new Error('timeout'));
      });
      req.end(data);
    });
  }
  try {
    const nonce = randomBytes(32).toString('hex');
    const hello = await exchange('/server', { 'X-Prevue-Challenge': nonce });
    if (hello.statusCode !== 200 || hello.headers.connection?.toLowerCase() === 'close') throw new AuthenticationFailed();
    const [challenge, proof] = (await bytes(hello, 129)).toString('utf8').split(':');
    if (!/^[0-9a-f]{64}$/.test(challenge) ||
      !matches(sign(key, `hello\n${port}\n${nonce}\n${challenge}`), proof)) throw new AuthenticationFailed();
    const data = body === undefined ? undefined : Buffer.from(body);
    const signed = sign(key, `request\n${port}\n${challenge}\n${data ? 'POST' : 'GET'}\n${path}\n`, data);
    const answer = await exchange(path, { 'X-Prevue-Proof': challenge + ':' + signed, 'Content-Type': 'application/json' }, data);
    const status = answer.statusCode!;
    const stream = status === 200 && consume;
    const raw = stream ? Buffer.alloc(0) : await bytes(answer);
    const expected = sign(key, `response\n${challenge}\n${status}\n`, raw);
    if (!matches(expected, answer.headers['x-prevue-reply'])) throw new AuthenticationFailed();
    if (stream) await readParts(answer, key, challenge, stream);
    return fail && status >= 400 ? ['', String(status), 22] : [raw.toString('utf8'), String(status), 0];
  } catch (error) {
    signal?.throwIfAborted();
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ECONNREFUSED') return ['', '000', 7];
    if (timedOut || code === 'ETIMEDOUT') return ['', '000', windows && portUnused(port) ? 7 : 28];
    if (code === 'EPERM' || code === 'EACCES') return ['', '000', 28];
    return ['', '401', 22];
  } finally {
    agent.destroy();
  }
}

export async function viewerFile(url: string, prep: Data | null = null) {
  const match = /^http:\/\/127\.0\.0\.1:(\d+)\/(?:\?([^#]*))?(?:#.*)?$/.exec(url);
  if (!match) throw new Error('Invalid viewer location');
  const port = Number(match[1]);
  const directory = join(executionHome(), 'servers');
  const folder = selected(directory, port);
  if (!folder) throw new AuthenticationFailed();
  const [, status, rc] = await request(directory, port, '/server', 2);
  if (status === '401' || folder !== selected(directory, port)) throw new AuthenticationFailed();
  if (rc) throw new Error('Viewer unavailable');
  return localPage(folder, 'viewer', { port, secret: secret(join(folder, 'viewer')), prep }, match[2] ?? '');
}

export function localPage(folder: string, kind: 'viewer' | 'prepare', config: Data, query: string) {
  const suffix = query ? '-' + createHash('sha256').update(query).digest('hex').slice(0, 16) : '';
  const page = join(folder, kind + suffix + '.html');
  if (kind !== 'viewer' || !config.prep || !existsSync(page)) {
    const source = readFileSync(join(DIST, 'viewer', 'local-' + kind + '.html'), 'utf8');
    const payload = JSON.stringify({ ...config, query }).replaceAll('<', '\\u003c');
    write(page, source.replaceAll('__PREVUE_ACCESS__', () => payload));
  }
  return pathToFileURL(resolve(page)).href;
}
