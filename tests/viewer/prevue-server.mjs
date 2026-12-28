import { execFileSync, spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

function python(script, ...args) {
  return execFileSync('python3', ['-c', 'import sys,json;sys.path.insert(0,"src");from launcher import auth;' + script, ...args],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();
}

export async function serverFetch(url, options = {}) {
  if (url.hostname !== '127.0.0.1' || !url.port) throw Error('A local fixture server is required');
  const [text, status, code] = JSON.parse(python(
    'print(json.dumps(auth.request(auth.servers(),sys.argv[1],sys.argv[2],30,sys.argv[3] or None)))',
    url.port, url.pathname + url.search, options.body || ''));
  if (code) throw Error('Fixture authentication failed', { cause: { code: code === 7 ? 'ECONNREFUSED' : 'AUTH' } });
  return new Response(text, { status: Number(status) });
}

export function serverStream(url, signal) {
  if (url.hostname !== '127.0.0.1' || !url.port || url.pathname !== '/stream') throw Error('Expected a local Prevue stream');
  const child = spawn('python3', ['-u', 'tools/fixture_http.py', url.port, url.pathname + url.search], { stdio: ['ignore', 'pipe', 'inherit'] });
  const stop = () => { child.kill(); child.stdout.destroy(new DOMException('Stopped', 'AbortError')); };
  signal.addEventListener('abort', stop, { once: true });
  child.once('close', () => signal.removeEventListener('abort', stop));
  child.once('error', error => child.stdout.destroy(error));
  return new Response(Readable.toWeb(child.stdout));
}

export function localViewer(url) {
  return python('print(auth.viewer_file(sys.argv[1]))', String(url));
}

const moduleUrl = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');

export function viewerFile(url) {
  const page = localViewer(url);
  const file = new URL('check-' + process.pid + '.html', page);
  const dir = 'build/plugin/viewer/js/';
  const imports = {};
  for (const name of readdirSync(dir).filter(x => x.endsWith('.js'))) {
    const text = readFileSync(dir + name, 'utf8').replace(/(from|import) "\.\//g, '$1 "prevue/');
    imports['/js/' + name] = imports['prevue/' + name] = moduleUrl(text);
  }
  imports['prevue/api-original'] = imports['prevue/api.js'];
  imports['prevue/api.js'] = moduleUrl(readFileSync(new URL('./observe-api.mjs', import.meta.url)));
  const html = readFileSync(new URL(page), 'utf8')
    .replace("script-src 'unsafe-inline'", "script-src 'unsafe-inline' data:")
    .replace('connect-src http:', 'connect-src blob: http:')
    .replace(/<script type="module">[\s\S]*?<\/script>/, () =>
      '<script type="importmap">' + JSON.stringify({ imports }) + '</script><script type="module">import "prevue/viewer.js"</script>');
  writeFileSync(file, html, { mode: 0o600 });
  return file.href;
}

export async function requireServer(viewer) {
  try {
    await serverFetch(new URL('/status', viewer));
  } catch (error) {
    if (error?.cause?.code !== 'ECONNREFUSED') throw error;
    console.error(`서버가 떠 있지 않다 — prevue status 확인 (${viewer})`);
    process.exit(3);
  }
}

export async function toBoard(viewer) {
  const read = () => serverFetch(new URL('/viewer/state', viewer)).then(response => response.json());
  let state = await read();
  if (!state.board || (!state.focus && !state.busy)) return state;
  if (state.focus) await serverFetch(new URL('/viewer/exit', viewer), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  for (const end = Date.now() + 30_000; (state.focus || state.busy) && Date.now() < end; state = await read()) await new Promise(resolve => setTimeout(resolve, 100));
  if (state.focus || state.busy) throw Error('서버를 보드로 되돌리지 못했다');
  return state;
}

export async function openFile(viewer, name) {
  const read = () => serverFetch(new URL('/viewer/state', viewer)).then(response => response.json());
  if ((await read()).board?.file?.endsWith('/' + name)) return;
  const { files } = await serverFetch(new URL('/preview-files.json', viewer)).then(response => response.json());
  const file = files.find(f => f.rel.endsWith('/' + name));
  if (!file) throw Error(`${name} 이 이 서버의 프리뷰 파일에 없다`);
  const opened = await serverFetch(new URL('/viewer/open', viewer), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: file.path }) }).then(response => response.json());
  if (!opened.ok) throw Error(`${name} 을 열지 못했다: ${JSON.stringify(opened)}`);
  let state = await read();
  for (const end = Date.now() + 60_000; (!state.board?.file?.endsWith('/' + name) || state.busy) && Date.now() < end; state = await read()) await new Promise(resolve => setTimeout(resolve, 100));
  if (!state.board?.file?.endsWith('/' + name) || state.busy) throw Error(`${name} 보드를 다 그리지 못했다`);
}
