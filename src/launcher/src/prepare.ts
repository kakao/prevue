import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import {
  closeSync, existsSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, unlinkSync,
} from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import * as auth from './auth.ts';
import { lastJson } from './background.ts';
import { LAUNCHER, ROOT, binary, executionHome, objectOf, read, say, workerArgs, workerArgv, type Call, type Data, type Result } from './common.ts';
import { commandOf, signal0 } from './records.ts';
import { windows } from './host.ts';
import { spawnOwned, waitOwned } from './process.ts';
import { service } from './windowsProcess.ts';

const viewerPath = '/viewer/request';
const serverUrl = /^http:\/\/127\.0\.0\.1:\d+\/$/;

function stateOf(directory: string): Data {
  return JSON.parse(readFileSync(join(directory, 'state.json'), 'utf8'));
}

export function updateState(directory: string, fields: Data) {
  const state = { ...stateOf(directory), ...fields };
  auth.write(join(directory, 'state.json'), JSON.stringify(state));
  return state;
}

function failure(directory: string, error: string) {
  const errorKey = ['prep.stopped', 'prep.render.cannot', 'prep.result.unreadable'].find(key => say(key) === error) ?? null;
  return updateState(directory, { phase: 'failure', error, errorKey, finished: Date.now() / 1000 });
}

function checked(directory: string) {
  auth.trusted(dirname(directory));
  return auth.privateFolder(directory);
}

async function readServer(url: string, timeout: number) {
  try {
    const { port, pathname } = new URL(url);
    const [raw, , rc] = await auth.request(join(executionHome(), 'servers'), port || '80', pathname, timeout, undefined, true);
    return rc ? {} : objectOf(raw);
  } catch {
    return {};
  }
}

export async function handoff(state: Data) {
  const { server, file, started, id, lang, phase, status } = state;
  if (!serverUrl.test(server) || (await readServer(server + 'identity', 0.2)).root !== ROOT) return null;
  const query = new URLSearchParams({ file, started: String(started), id });
  if (status) query.set('preparationStatus', status);
  if (phase && phase !== 'failure') query.set('phase', phase);
  query.set('prepare', '1');
  if (lang) query.set('lang', lang);
  return server + '?' + query;
}

function reply(response: ServerResponse, text: string, signature?: string) {
  response.setHeader('Content-Type', signature ? 'application/json' : 'text/plain; charset=utf-8');
  response.setHeader('Content-Length', Buffer.byteLength(text));
  response.setHeader('Access-Control-Allow-Origin', 'null');
  response.setHeader('Access-Control-Expose-Headers', 'X-Prevue-Reply');
  if (signature) response.setHeader('X-Prevue-Reply', signature);
  response.end(text);
}

function reject(response: ServerResponse, code: number, text = '') {
  response.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(text);
}

function viewerRequests(key: string) {
  const challenges = new Map<string, number>();
  return async (request: IncomingMessage, response: ServerResponse, port: number) => {
    response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'GET') {
      if (request.url?.split('?')[0] === '/') {
        reject(response, 401, '이 탭은 인증되지 않았어요. 에이전트에게 Prevue 뷰어를 다시 열어 달라고 요청하세요. This tab is not authenticated. Ask your agent to reopen the Prevue viewer.');
      } else reject(response, 404);
      return;
    }
    const { host, origin } = request.headersDistinct;
    if (request.url !== viewerPath || host?.length !== 1 || host[0] !== '127.0.0.1:' + port ||
        origin?.length !== 1 || origin[0] !== 'null') return reject(response, 403);
    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'Access-Control-Allow-Origin': 'null',
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type, X-Prevue-Challenge, X-Prevue-Proof',
      });
      response.end();
      return;
    }
    if (request.method !== 'POST') return reject(response, 405);
    if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reject(response, 415);
    const nonce = request.headers['x-prevue-challenge'];
    if (typeof nonce === 'string' && /^[a-f0-9]{64}$/.test(nonce)) {
      const challenge = randomBytes(32).toString('hex');
      if (challenges.size >= 256) challenges.delete(challenges.keys().next().value!);
      challenges.set(challenge, performance.now());
      reply(response, challenge + ':' + auth.sign(key, ['hello', port, nonce, challenge].join('\n')));
      return;
    }
    const value = String(request.headers['x-prevue-proof'] ?? '');
    const challenge = value.split(':', 1)[0];
    const proof = value.slice(challenge.length + 1);
    const started = challenges.get(challenge);
    challenges.delete(challenge);
    if (started === undefined || performance.now() - started > 10_000 ||
        request.headers['content-length'] !== '2' || !/^[a-f0-9]{64}$/.test(proof)) {
      return reject(response, 401);
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const expected = auth.sign(key, ['request', port, challenge, 'POST', viewerPath, ''].join('\n'), body);
    if (!body.equals(Buffer.from('{}')) || !timingSafeEqual(Buffer.from(expected), Buffer.from(proof))) return reject(response, 401);
    return challenge;
  };
}

export async function serve(directory: string) {
  checked(directory);
  const { id } = stateOf(directory);
  const key = randomBytes(32).toString('hex');
  auth.write(join(directory, 'viewer'), key);
  const accept = viewerRequests(key);
  let acknowledged: number | undefined;
  let port: number;
  async function handle(request: IncomingMessage, response: ServerResponse) {
    const challenge = await accept(request, response, port);
    if (!challenge) return;
    let current = stateOf(directory);
    if (!current.finished && signal0(current.owner) === 'esrch') current = failure(directory, say('prep.stopped'));
    current.status = 'http://127.0.0.1:' + port + '/preparation/' + id;
    const destination = await handoff(current);
    if (destination) {
      try {
        current.viewer = await auth.viewerFile(destination, { port, secret: key, id });
        acknowledged = performance.now();
      } catch (error) {
        if (error instanceof auth.AuthenticationFailed) {
          current = updateState(directory, { phase: 'failure', error: error.response.error, server: '', finished: Date.now() / 1000 });
        }
      }
    }
    const text = JSON.stringify(current);
    reply(response, text, auth.sign(key, 'response\n' + challenge + '\n200\n', Buffer.from(text)));
  }
  const server = createServer((request, response) => {
    handle(request, response).catch(() => response.destroy());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No preparation server port');
  port = address.port;
  let stopped = false;
  const stop = () => { stopped = true; };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  try {
    auth.write(join(directory, 'server.json'), JSON.stringify({ port, pid: process.pid }));
    const deadline = performance.now() + 1_800_000;
    while (!stopped && performance.now() < deadline) {
      await delay(500);
      if (!existsSync(join(directory, 'state.json')) || existsSync(join(directory, 'stop.request'))) break;
      const { finished } = stateOf(directory);
      if (finished && ((acknowledged !== undefined && performance.now() - acknowledged > 10_000) ||
          Date.now() - 1000 * finished > 600_000)) break;
    }
  } finally {
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
    server.close();
    server.closeAllConnections();
    rmSync(directory, { recursive: true, force: true });
  }
  return 0;
}

export function targetFile(mode: string, given: Data) {
  const file: string = given.file || (mode === 'start' ? (given.show || '').split('#')[0] : '');
  if (!file || (mode !== 'warmup' && !existsSync(file))) return file;
  if (existsSync(file)) return realpathSync(file);
  const parent = dirname(resolve(file));
  return existsSync(parent) ? join(realpathSync(parent), basename(file)) : resolve(file);
}

export async function openBrowser(url: string, disabled: boolean, directory?: string) {
  if (disabled || process.env.CODEX_SANDBOX === 'seatbelt') return false;
  const paths = (process.env.PATH || '').split(delimiter);
  const command = windows ? join(process.env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') :
    ['open', 'xdg-open'].flatMap(name => paths.map(path => join(path, name))).find(binary);
  if (!command) return false;
  try {
    if (directory) {
      checked(directory);
      const parsed = new URL(url);
      const config = { port: Number(parsed.port), secret: auth.secret(join(directory, 'viewer')) };
      url = auth.localPage(directory, 'prepare', config, parsed.search.slice(1));
    } else url = await auth.viewerFile(url);
    if (windows) {
      const script = '$ErrorActionPreference = "Stop"; Start-Process -FilePath ([Console]::In.ReadToEnd())';
      const browser = service(command, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      browser.stdin!.on('error', () => {});
      browser.stdin!.end(url);
      return (await once(browser, 'close'))[0] === 0;
    }
    return spawnSync(command, [url], { stdio: 'ignore' }).status === 0;
  } catch (error) {
    if (error instanceof auth.AuthenticationFailed) throw error;
    return false;
  }
}

function serveArgs(directory: string) {
  return workerArgs({ command: 'serve', directory });
}

export async function stopServers() {
  const parent = join(executionHome(), 'preparations');
  if (!existsSync(parent)) return;
  for (const entry of readdirSync(parent, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('request-')) continue;
    const directory = join(parent, entry.name);
    try {
      if (windows) checked(directory);
      if (stateOf(directory).root !== ROOT) continue;
      if (windows) {
        auth.write(join(directory, 'stop.request'), '');
        continue;
      }
      const { pid } = objectOf(read(join(directory, 'server.json')));
      if (!Number.isInteger(pid) || pid <= 1) continue;
      const command = commandOf(pid)?.trim();
      const previous = join(LAUNCHER, 'prevue_prepare.py') + ' serve ' + directory;
      if (!command?.endsWith(serveArgs(directory).slice(1).join(' ')) && !command?.endsWith(previous)) continue;
      process.kill(pid, 'SIGTERM');
      for (let i = 0; i < 40 && existsSync(directory); i++) await delay(25);
      if (signal0(pid) === 'esrch') rmSync(directory, { recursive: true, force: true });
    } catch {}
  }
}

export async function reattaching(mode: string, port: string) {
  if (mode !== 'start') return (await readServer('http://127.0.0.1:' + port + '/status', 2)).viewers > 0;
  const marker = join(executionHome(), 'servers', 'reattach-' + port);
  try {
    const timestamp = Number(readFileSync(marker, 'utf8').trim());
    unlinkSync(marker);
    return Date.now() / 1000 - timestamp < 120;
  } catch {
    return false;
  }
}

export async function reattached(viewer?: string, wait = 8) {
  const base = (viewer ?? '').split('?')[0];
  if (!serverUrl.test(base)) return false;
  const deadline = performance.now() + wait * 1000;
  while (performance.now() < deadline) {
    if ((await readServer(base + 'status', 2)).viewers > 0) return true;
    await delay(250);
  }
  return false;
}

function startServer(directory: string, log: string) {
  const fd = openSync(log, 'w');
  try {
    const [node, ...args] = serveArgs(directory);
    const server = service(node, args, { stdio: ['ignore', 'ignore', fd] });
    server.on('error', () => {});
    server.unref();
    return server;
  } finally {
    closeSync(fd);
  }
}

export async function run(mode: string, port: string, given: Data, call: Call): Promise<Result> {
  const parent = auth.trusted(join(executionHome(), 'preparations'));
  const directory = windows ? auth.privateFolder(join(parent, 'request-' + randomUUID())) : mkdtempSync(join(parent, 'request-'));
  const file = targetFile(mode, given);
  const state = {
    id: randomUUID().replaceAll('-', ''), started: Date.now(), file, phase: mode === 'warmup' ? 'project' : 'environment',
    owner: process.pid, root: ROOT, lang: call.lang,
  };
  auth.write(join(directory, 'state.json'), JSON.stringify(state));
  const log = join(auth.trusted(join(executionHome(), 'servers')), 'preparation-server-' + port + '.log');
  const server = startServer(directory, log);
  const interrupt = new AbortController();
  let opened = false;
  let url = '';
  let serverFailed = false;
  function stop() {
    interrupt.abort();
  }
  function checkInterrupted() {
    if (interrupt.signal.aborted) throw new Error(say('prep.stopped'));
  }
  async function invoke(command: string, args: Data, seat = ''): Promise<[Data, number]> {
    checkInterrupted();
    const argv = workerArgv({ ...call, preparation: directory }, command, args, seat);
    const active = spawnOwned(argv, 'stdout');
    let output = '';
    active.stdout!.setEncoding('utf8').on('data', part => { output += part; });
    const code = await waitOwned(active, interrupt.signal, 1000);
    checkInterrupted();
    return [lastJson(output) ?? { ok: false, error: say('prep.result.unreadable') }, code ?? 1];
  }
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  try {
    const wait = Number(process.env.PREVUE_PREPARATION_WAIT || 10);
    const deadline = performance.now() + (Number.isFinite(wait) ? wait : 10) * 1000;
    const serverInfo = join(directory, 'server.json');
    while (!existsSync(serverInfo)) {
      checkInterrupted();
      if (!server.pid || server.exitCode !== null || server.signalCode) {
        serverFailed = true;
        throw new Error("Couldn't start the preparation screen server.");
      }
      if (performance.now() >= deadline) {
        serverFailed = true;
        server.ref();
        const closed = once(server, 'close');
        server.kill();
        const force = setTimeout(() => server.kill('SIGKILL'), 1000);
        try { await closed; } finally { clearTimeout(force); }
        throw new Error("The preparation screen server didn't respond within " + wait + ' seconds. Ask your agent to show the preview again.');
      }
      await delay(20);
    }
    const info = JSON.parse(readFileSync(serverInfo, 'utf8'));
    const query = new URLSearchParams({ id: state.id });
    if (call.lang) query.set('lang', call.lang);
    url = 'http://127.0.0.1:' + info.port + '/?' + query;
    const noOpen = Boolean(given.noOpen) || process.env.NO_OPEN === '1';
    let reattach = await reattaching(mode, port);
    opened = reattach || await openBrowser(url, noOpen, directory);
    process.stderr.write('prevue: ' + (reattach ? 'the open viewer reattaches to the new server' : 'preparation screen ' + url) + '\n');
    const args = { ...given };
    if (mode === 'warmup') {
      delete args.show;
      delete args.noOpen;
    }
    let [result, code] = await invoke(mode, args, mode === 'start' ? port : '');
    if (mode === 'warmup' && code === 0 && result.ok) {
      updateState(directory, { phase: 'environment' });
      const warmup = result;
      [result, code] = await invoke('start', {
        classpath: warmup.classpath, resourcesFrom: warmup.resourcesClasspath ?? null, show: file, noOpen: true,
      });
      await reattaching('start', port);
      delete result.outcome;
      delete result.exitCode;
      if (result.ok === true || result.rendered === true) result.outcome = 'Done';
      result.preparation = Object.fromEntries(['classpath', 'module', 'variant', 'gradle']
        .filter(key => key in warmup).map(key => [key, warmup[key]]));
    }
    code ||= result.ok === false ? 1 : 0;
    const undrawn = code !== 0 && result.rendered !== true;
    if (reattach && (undrawn || !await reattached(result.viewer))) {
      reattach = false;
      opened = undrawn || !result.viewer ? await openBrowser(url, noOpen, directory) : await openBrowser(result.viewer, noOpen);
    }
    if (undrawn) failure(directory, result.error || result.message || say('prep.render.cannot'));
    else updateState(directory, { finished: Date.now() / 1000 });
    if (!opened) result.opened = false;
    else if (result.opened === false) delete result.opened;
    if (reattach) result.reattached = true;
    else result.preparationViewer = url;
    return [result, code];
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (existsSync(join(directory, 'state.json'))) failure(directory, message);
    if (error instanceof auth.AuthenticationFailed) return [error.response, 3];
    if (serverFailed || server.exitCode !== null || server.signalCode) rmSync(directory, { recursive: true, force: true });
    return [{ ok: false, error: message, viewer: url, opened, ...serverFailed ? { log } : {} }, interrupt.signal.aborted ? 130 : 1];
  } finally {
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
  }
}
