import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

export { pause };

export async function openChrome({ timeout = 8000, poll = 50 } = {}) {
  const profile = await mkdtemp(join(tmpdir(), 'prevue-viewer-'));
  const chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank',
  ], { stdio: 'ignore' });
  let launchError;
  const exited = new Promise(resolve => {
    chrome.once('exit', resolve);
    chrome.once('error', error => { launchError = error; resolve(); });
  });
  let socket;
  const close = async () => {
    socket?.close();
    chrome.kill();
    await exited;
    await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  };

  try {
    let port;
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
    if (!port) throw Error('Chrome 실행 실패');
    const pages = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(timeout) }).then(r => r.json());
    socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    const connected = AbortSignal.timeout(timeout);
    await Promise.race([
      once(socket, 'open', { signal: connected }),
      once(socket, 'close', { signal: connected }).then(() => { throw Error('Chrome CDP 연결 종료'); }),
    ]);

    let id = 0;
    const waiting = new Map();
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      waiting.get(message.id)?.(message);
    });
    socket.addEventListener('close', () => {
      for (const complete of waiting.values()) complete({ error: { message: 'Chrome CDP 연결 종료' } });
    });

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
      try { socket.send(JSON.stringify({ id: requestId, method, params })); }
      catch (error) { complete({ error }); }
    });

    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    };
    const until = async (expression, ms = 5000, diagnostics = 'window.__errors') => {
      for (const end = Date.now() + ms; Date.now() < end; await pause(poll)) {
        if (await evaluate(expression)) return;
      }
      console.error(await evaluate(diagnostics).catch(error => error.message));
      throw Error(`시간 초과: ${expression}`);
    };
    const inject = source => send('Page.addScriptToEvaluateOnNewDocument', { source });
    const screenshot = async clip => (await send('Page.captureScreenshot', {
      format: 'png',
      ...(clip && { clip: { ...clip, scale: 1 } }),
    })).data;

    return { send, evaluate, until, inject, screenshot, close };
  } catch (error) {
    await close();
    throw error;
  }
}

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
