import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { cdp, chromeExecutable, sharedChrome } from './shared-chrome.mjs';

export { pause };

export async function openChrome({
  timeout = 8000, poll = 50, wait = 5000, diagnostics = 'window.__errors',
  retryEvaluation = false, headed = false, args = [], shared = true,
} = {}) {
  const executable = chromeExecutable();
  const sharing = shared && !headed && !args.length && process.env.PREVUE_CHROME_SHARED !== '0';
  const sockets = new Set();
  const stderrLimit = 8192;
  let profile, chrome, exited, stderrClosed, closing, launchError, port, browser, contextId;
  let stderr = Buffer.alloc(0);

  const close = () => closing ??= (async () => {
    for (const socket of sockets) socket.close();
    if (browser) {
      if (contextId) await browser.send('Target.disposeBrowserContext', { browserContextId: contextId }).catch(() => {});
      browser.close();
    }
    if (chrome) {
      chrome.kill();
      const killTimer = setTimeout(() => chrome.kill('SIGKILL'), 2000);
      try { await exited; }
      finally { clearTimeout(killTimer); }
      await Promise.race([stderrClosed, pause(200, undefined, { ref: false })]);
      chrome.stderr.destroy();
    }
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  })();
  const inContext = (method, params) => contextId && params.browserContextId === undefined
    && (method === 'Target.createTarget' || method === 'Browser.grantPermissions')
    ? { ...params, browserContextId: contextId } : params;

  const connect = async targetId => {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw Error(`Chrome CDP /json/list HTTP ${response.status}`);
    const pages = await response.json();
    const target = pages.find(page => page.type === 'page' && (targetId === undefined || page.id === targetId));
    if (!target?.webSocketDebuggerUrl) throw Error(`Chrome CDP 페이지 없음${targetId === undefined ? '' : ` (${targetId})`}`);
    if (closing) throw Error('Chrome CDP 연결 종료');

    const socket = new WebSocket(target.webSocketDebuggerUrl);
    sockets.add(socket);
    socket.addEventListener('close', () => sockets.delete(socket), { once: true });
    const handshake = new AbortController();
    const signal = AbortSignal.any([handshake.signal, AbortSignal.timeout(timeout)]);
    try {
      await Promise.race([
        once(socket, 'open', { signal }),
        once(socket, 'error', { signal }).then(([event]) => { throw Error('Chrome CDP 연결 실패', { cause: event.error }); }),
        once(socket, 'close', { signal }).then(() => { throw Error('Chrome CDP 연결 종료'); }),
      ]);
    } catch (error) {
      socket.close();
      if (signal.aborted) throw Error('Chrome CDP 연결 시간 초과', { cause: error });
      throw error;
    } finally {
      handshake.abort();
    }

    let id = 0;
    const waiting = new Map();
    const events = new Map();
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id !== undefined) waiting.get(message.id)?.(message);
      else events.get(message.method)?.(message.params);
    });
    socket.addEventListener('close', () => {
      for (const complete of waiting.values()) complete({ error: { message: 'Chrome CDP 연결 종료' } });
      events.clear();
    });
    const on = (method, listener) => {
      if (listener) events.set(method, listener);
      else events.delete(method);
    };

    const send = (method, params = {}) => new Promise((resolve, reject) => {
      if (socket.readyState !== WebSocket.OPEN) { reject(Error('Chrome CDP 연결 종료')); return; }
      const requestId = ++id;
      const complete = ({ error, result }) => {
        clearTimeout(timer);
        waiting.delete(requestId);
        if (error) reject(Error(error.message));
        else resolve(result);
      };
      const timer = setTimeout(() => complete({ error: { message: `${method} 응답 시간 초과` } }), timeout);
      waiting.set(requestId, complete);
      try { socket.send(JSON.stringify({ id: requestId, method, params: inContext(method, params) })); }
      catch (error) { complete({ error }); }
    });

    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    };
    const until = async (expression, ms = wait, diagnostic = diagnostics) => {
      for (const end = Date.now() + ms; Date.now() < end; await pause(poll)) {
        try {
          if (await evaluate(expression)) return;
        } catch (error) {
          if (!retryEvaluation || socket.readyState !== WebSocket.OPEN) throw error;
        }
      }
      if (diagnostic) console.error(await evaluate(diagnostic).catch(error => error.message));
      throw Error(`시간 초과: ${expression}`);
    };
    const inject = source => send('Page.addScriptToEvaluateOnNewDocument', { source });
    const screenshot = async clip => (await send('Page.captureScreenshot', {
      format: 'png',
      ...(clip && { clip: { ...clip, scale: 1 } }),
    })).data;

    return { send, evaluate, until, on, inject, screenshot };
  };

  if (sharing) {
    try {
      const address = await sharedChrome({ timeout });
      port = new URL(address).port;
      browser = await cdp(address, timeout);
      ({ browserContextId: contextId } = await browser.send('Target.createBrowserContext', { disposeOnDetach: true }));
      const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId: contextId });
      return { ...await connect(targetId), connect, close };
    } catch (error) {
      const cleanupError = await close().catch(error => error);
      const details = [`Chrome 실행 실패 (${executable})`, error.message];
      if (cleanupError) details.push(`Chrome 정리 실패: ${cleanupError.message}`);
      throw Error(details.join('\n'), { cause: error });
    }
  }

  try {
    profile = await mkdtemp(join(tmpdir(), 'prevue-viewer-'));
    chrome = spawn(executable, [
      ...(headed ? [] : ['--headless=new', '--disable-gpu']),
      '--no-first-run', '--no-default-browser-check', ...args,
      `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    exited = new Promise(resolve => {
      chrome.once('exit', resolve);
      chrome.on('error', error => { launchError = error; resolve(); });
    });
    stderrClosed = new Promise(resolve => chrome.stderr.once('close', resolve));
    chrome.stderr.on('data', chunk => {
      stderr = Buffer.concat([stderr, chunk.subarray(-stderrLimit)]).subarray(-stderrLimit);
    });

    for (let attempt = 0; attempt < 100 && !port; attempt++) {
      if (launchError) throw launchError;
      if (chrome.exitCode !== null || chrome.signalCode !== null) break;
      try {
        [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      if (!port) await pause(100);
    }
    if (launchError) throw launchError;
    if (!port) throw Error(chrome.signalCode ?? (chrome.exitCode === null ? 'DevTools 포트 시간 초과' : `종료 코드 ${chrome.exitCode}`));
    return { ...await connect(), connect, close };
  } catch (error) {
    const cleanupError = await close().catch(error => error);
    const tail = stderr.toString('utf8').trim();
    const details = [`Chrome 실행 실패 (${executable})`, error.message];
    if (tail) details.push(`Chrome stderr:\n${tail}`);
    if (cleanupError) details.push(`Chrome 정리 실패: ${cleanupError.message}`);
    throw Error(details.join('\n'), { cause: error });
  }
}

export const tokenValue = (property, token) => `(()=>{const probe=document.createElement('i');probe.style.setProperty(${JSON.stringify(property)},'var(${token})');document.body.append(probe);const value=getComputedStyle(probe).getPropertyValue(${JSON.stringify(property)});probe.remove();return value})()`;

export const recordPageErrors = `
  window.__errors = [];
  addEventListener('error', event => window.__errors.push(event.message));
  addEventListener('unhandledrejection', event => window.__errors.push(String(event.reason)));
`;

export const frameClock = `
  window.time = 0;
  let serial = 0;
  const frames = new Map();
  performance.now = () => window.time;
  window.requestAnimationFrame = callback => { frames.set(++serial, callback); return serial; };
  window.cancelAnimationFrame = id => frames.delete(id);
  window.step = time => {
    window.time = time;
    const batch = [...frames.values()];
    frames.clear();
    for (const callback of batch) callback(time);
  };
`;
