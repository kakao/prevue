// 뷰어 검사가 함께 붙는 헤드리스 Chrome 하나를 쥐는 관리 프로세스.
//   node tests/viewer/shared-chrome.mjs stop   CHROME 으로 고른 실행 파일의 공유 Chrome 을 끈다
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';

const IDLE_MS = Number(process.env.PREVUE_CHROME_IDLE_MS || 10 * 60_000);
const POLL_MS = Math.min(15_000, IDLE_MS);
const STDERR_LIMIT = 8192;

export const chromeExecutable = () => process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const home = executable => join(tmpdir(), `prevue-chrome-${createHash('sha1').update(executable).digest('hex').slice(0, 12)}`);

const alivePid = pid => {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === 'EPERM'; }
};

const readState = async dir => {
  try { return JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return undefined;
    throw error;
  }
};

const writeState = async (dir, state) => {
  const part = join(dir, `state.json.${process.pid}`);
  await writeFile(part, JSON.stringify(state));
  await rename(part, join(dir, 'state.json'));
};

async function answers(state, timeout) {
  if (!state?.port || !alivePid(state.pid)) return false;
  try {
    const response = await fetch(`http://127.0.0.1:${state.port}/json/version`, { signal: AbortSignal.timeout(Math.min(timeout, 2000)) });
    if (!response.ok) return false;
    return (await response.json()).webSocketDebuggerUrl?.endsWith(state.path) ?? false;
  } catch {
    return false;
  }
}

export async function cdp(url, timeout) {
  const socket = new WebSocket(url);
  const handshake = AbortSignal.timeout(timeout);
  await Promise.race([
    once(socket, 'open', { signal: handshake }),
    once(socket, 'error', { signal: handshake }).then(() => { throw Error('Chrome CDP 연결 실패'); }),
  ]).catch(error => { socket.close(); throw handshake.aborted ? Error('Chrome CDP 연결 시간 초과') : error; });
  let id = 0;
  const waiting = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id !== undefined) waiting.get(message.id)?.(message);
  });
  socket.addEventListener('close', () => {
    for (const complete of waiting.values()) complete({ error: { message: 'Chrome CDP 연결 종료' } });
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    if (socket.readyState !== WebSocket.OPEN) { reject(Error('Chrome CDP 연결 종료')); return; }
    const requestId = ++id;
    const timer = setTimeout(() => complete({ error: { message: `${method} 응답 시간 초과` } }), timeout);
    const complete = ({ error, result }) => {
      clearTimeout(timer);
      waiting.delete(requestId);
      if (error) reject(Error(error.message)); else resolve(result);
    };
    waiting.set(requestId, complete);
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  return { socket, send, close: () => socket.close() };
}

// 낡은 관리 프로세스가 프로필을 지우기 전에 새 관리 프로세스가 같은 프로필을 쓰면 안 된다.
async function retire(pid) {
  process.kill(pid, 'SIGTERM');
  for (let i = 0; i < 50 && alivePid(pid); i++) await pause(100);
  if (!alivePid(pid)) return;
  process.kill(pid, 'SIGKILL');
  for (let i = 0; i < 20 && alivePid(pid); i++) await pause(100);
}

async function lock(dir, timeout) {
  const path = join(dir, 'lock');
  for (const end = Date.now() + timeout; ; await pause(50)) {
    try {
      await mkdir(path);
      await writeFile(join(path, 'pid'), String(process.pid));
      return () => rm(path, { recursive: true, force: true });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const owner = Number(await readFile(join(path, 'pid'), 'utf8').catch(() => ''));
    const age = Date.now() - ((await stat(path).catch(() => undefined))?.mtimeMs ?? Date.now());
    // 잠금을 만든 뒤 pid 를 쓰기 전이면 owner 가 비어 있다 — 잠시 기다린다.
    if ((owner && !alivePid(owner)) || (!owner && age > 5000)) await rm(path, { recursive: true, force: true });
    if (Date.now() > end) throw Error(`공유 Chrome 잠금 시간 초과 (${path})`);
  }
}

const stderrTail = async dir => {
  const buffer = await readFile(join(dir, 'chrome.log')).catch(() => Buffer.alloc(0));
  return buffer.subarray(-STDERR_LIMIT).toString('utf8').trim();
};

export async function sharedChrome({ timeout = 8000 } = {}) {
  const executable = chromeExecutable();
  const dir = home(executable);
  const address = state => `ws://127.0.0.1:${state.port}${state.path}`;
  let state = await readState(dir);
  if (await answers(state, timeout)) return address(state);

  await mkdir(dir, { recursive: true });
  const unlock = await lock(dir, Math.max(timeout, 30_000));
  let failed;
  try {
    state = await readState(dir);
    for (let tries = state && alivePid(state.pid) ? 3 : 1; tries > 0; tries--) {
      if (await answers(state, timeout)) return address(state);
    }
    if (state && alivePid(state.pid)) await retire(state.pid);
    await rm(join(dir, 'state.json'), { force: true });

    const keeper = spawn(process.execPath, [fileURLToPath(import.meta.url), 'serve', executable, dir], {
      detached: true, stdio: 'ignore', env: process.env,
    });
    keeper.unref();
    let keeperExit;
    keeper.once('exit', code => { keeperExit = code ?? 'signal'; });
    for (const end = Date.now() + Math.max(timeout, 15_000); ;) {
      state = await readState(dir);
      if (state?.pid === keeper.pid && state.error) {
        failed = Error([state.error, await stderrTail(dir)].filter(Boolean).join('\nChrome stderr:\n'));
        throw failed;
      }
      if (state?.pid === keeper.pid && state.port) return address(state);
      if (keeperExit !== undefined) { failed = Error(`공유 Chrome 관리 프로세스 종료 (${keeperExit})`); throw failed; }
      if (Date.now() > end) { keeper.kill(); failed = Error('DevTools 포트 시간 초과'); throw failed; }
      await pause(50);
    }
  } finally {
    await unlock();
    if (failed) await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  }
}

async function serve(executable, dir) {
  const profile = join(dir, 'profile');
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  await mkdir(profile, { recursive: true });
  const log = await open(join(dir, 'chrome.log'), 'w');
  const chrome = spawn(executable, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank',
  ], { stdio: ['ignore', 'ignore', log.fd] });
  let launchError;
  const exited = new Promise(resolve => {
    chrome.once('exit', resolve);
    chrome.once('error', error => { launchError = error; resolve(); });
  });

  let stopping;
  const stop = async (code, unlock) => {
    stopping ??= (async () => {
      chrome.kill();
      const killTimer = setTimeout(() => chrome.kill('SIGKILL'), 2000);
      await exited;
      clearTimeout(killTimer);
      const state = await readState(dir);
      if (state?.pid === process.pid && !state.error) await rm(join(dir, 'state.json'), { force: true });
      await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
      await log.close();
      await unlock?.();
      process.exit(code);
    })();
    return stopping;
  };
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => stop(0));

  let port, path;
  for (let attempt = 0; attempt < 150 && !port; attempt++) {
    if (launchError || chrome.exitCode !== null || chrome.signalCode !== null) break;
    try {
      [port, path] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
    } catch (error) {
      if (error.code !== 'ENOENT') { launchError = error; break; }
    }
    if (!port) await pause(100);
  }
  if (!port) {
    const reason = launchError?.message ?? chrome.signalCode ?? (chrome.exitCode === null ? 'DevTools 포트 시간 초과' : `종료 코드 ${chrome.exitCode}`);
    await writeState(dir, { pid: process.pid, error: reason });
    chrome.kill('SIGKILL');
    await exited;
    await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
    process.exit(1);
  }
  exited.then(() => stop(1));

  try {
    const browser = await cdp(`ws://127.0.0.1:${port}${path}`, 8000);
    browser.socket.addEventListener('close', () => stop(1));
    const state = { pid: process.pid, port, path };
    await writeState(dir, state);
    const contexts = async () => (await browser.send('Target.getBrowserContexts').catch(() => ({ browserContextIds: [] }))).browserContextIds.length;

    for (let idleSince = Date.now(); ; await pause(POLL_MS)) {
      if (await contexts()) { idleSince = Date.now(); continue; }
      if (Date.now() - idleSince < IDLE_MS) continue;
      // 상태 파일을 먼저 치워 새 검사가 붙지 않게 하고, 그 사이 붙은 검사가 있으면 계속 쥔다.
      const unlock = await lock(dir, 30_000);
      let attached;
      try {
        await rm(join(dir, 'state.json'), { force: true });
        await pause(1000);
        attached = await contexts();
        if (attached) await writeState(dir, state);
      } catch (error) {
        await unlock();
        throw error;
      }
      if (attached) { await unlock(); idleSince = Date.now(); continue; }
      return stop(0, unlock);
    }
  } catch (error) {
    await writeState(dir, { pid: process.pid, error: error.message }).catch(() => {});
    return stop(1);
  }
}

async function stopShared() {
  const dir = home(chromeExecutable());
  const state = await readState(dir);
  if (!state?.pid || !alivePid(state.pid)) { console.log('공유 Chrome 없음'); return; }
  process.kill(state.pid, 'SIGTERM');
  for (let i = 0; i < 50 && alivePid(state.pid); i++) await pause(100);
  console.log(alivePid(state.pid) ? `공유 Chrome 관리 프로세스가 내려가지 않았다 (${state.pid})` : `공유 Chrome 끔 (${state.pid})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'serve') await serve(...rest);
  else if (command === 'stop') await stopShared();
  else { console.error('사용: node tests/viewer/shared-chrome.mjs stop'); process.exit(2); }
}
