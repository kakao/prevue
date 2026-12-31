import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { prevue } from '../../tools/prevue-mcp.mjs';
import { fileURLToPath } from 'node:url';
import { serverFetch, viewerFile, requireServer, toBoard } from './prevue-server.mjs';
import { openChrome, pause } from './browser.mjs';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { variant: { type: 'string' }, 'resources-from': { type: 'string' } },
});
assert.equal(positionals.length, 2, 'node tests/viewer/restart.mjs <URL> <file> [--variant debug] [--resources-from :app]');
const [viewer, path] = positionals;
const file = resolve(path);
const { variant, 'resources-from': resourcesFrom } = values;
await requireServer(viewer);
await toBoard(viewer);
function warmup() {
  const script = fileURLToPath(new URL('../../tools/fixture-warmup.mts', import.meta.url));
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [script], { timeout: 600_000 }, (error, stdout) => error ? reject(error) : resolve(stdout));
    child.stdin.end(JSON.stringify({ file, variant, resourcesFrom }));
  }).then(stdout => JSON.parse(stdout.trim().split('\n').at(-1)));
}
async function restart({ nextCall }) {
  assert.equal(nextCall.tool, 'start');
  const response = await prevue('start', { ...nextCall.arguments, noOpen: true });
  assert.equal(response.code, 0, response.text);
  return response.json;
}
let browser, checked = 0;
try {
  browser = await openChrome({ timeout: 15_000, wait: 60_000, poll: 100, diagnostics: null, retryEvaluation: true });
  const { send, evaluate, until } = browser;
  const check = async (expression, label) => { assert(await evaluate(expression), label); console.log(`통과 ${++checked}: ${label}`); };
  const rendered = `(()=>{const c=[...document.querySelectorAll('#boardView [data-part=card]')];return !document.querySelector('#boardView').hidden&&c.length>0&&c.every(e=>e.querySelector('img')?.complete)})()`;
  const pill = `(document.querySelector('#status').dataset.state+'|'+document.querySelector('#statusText').textContent+'|'+document.querySelector('#strip').hasAttribute('data-open'))`;

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: viewerFile(viewer) });
  await until(rendered);
  await evaluate('window.__before = true');
  await check(`document.querySelector('#status').dataset.state !== 'error'`, '보드가 뜬다');

  const seen = new Set();
  let watching = true;
  const watch = (async () => { while (watching) { const v = await evaluate(`window.__before ? ${pill} : 'reloaded'`).catch(() => 'navigating'); seen.add(v); await pause(50); } })();
  const warm = await warmup();
  assert(warm.ok, `warmup: ${JSON.stringify(warm)}`);
  await until(`window.__before && ${pill}.startsWith('busy|')`, 10000);
  await check(`!document.querySelector('#boardView').hidden && document.querySelectorAll('#boardView [data-part=card] img').length > 0`, '서버가 내려가도 보드가 남는다');
  const started = await restart(warm);
  assert.equal(started.reattached, true, `start 가 보던 탭에 맡긴다: ${JSON.stringify(started)}`);
  assert.equal(started.preparationViewer, undefined, '새 준비 화면 주소를 내지 않는다');
  console.log(`통과 ${++checked}: start 가 새 탭을 열지 않는다(reattached)`);
  await until(`!window.__before && ${rendered}`);
  watching = false; await watch;
  const states = [...seen].filter(v => v !== 'reloaded' && v !== 'navigating');
  assert(!states.some(v => v.split('|')[1] === 'Disconnected' || v.endsWith('|true')), `끊김 · 오류 캡슐이 보였다: ${states.join(' / ')}`);
  assert(states.some(v => v.includes('Restarting')), `다시 시작 표시가 없었다: ${states.join(' / ')}`);
  console.log(`통과 ${++checked}: 끊김 없이 다시 시작 표시 뒤 그 자리에서 새 서버의 보드로 바뀐다`);
  await check(`document.querySelector('#status').dataset.state !== 'error'`, '새 서버에 붙어 있다');

  await evaluate(`window.__before = true; window.__hidden = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden }); document.dispatchEvent(new Event('visibilitychange'))`);
  const hiddenWarm = await warmup();
  await restart(hiddenWarm);
  await evaluate(`window.__hidden = false; document.dispatchEvent(new Event('visibilitychange'))`);
  await until(`!window.__before && ${rendered}`);
  console.log(`통과 ${++checked}: 숨어 있던 탭이 다시 보이면 새 서버의 보드로 다시 연다`);

  await evaluate('window.__before = true');
  const lostWarm = await warmup();
  assert(lostWarm.ok, `warmup: ${JSON.stringify(lostWarm)}`);
  await until(`window.__before && document.querySelector('#bar').classList.contains('busy')`, 10000);
  console.log(`통과 ${++checked}: 다시 시작 중에는 헤더 진행 막대가 켜져 있다`);
  await until(`window.__before && document.querySelector('#statusText').textContent === 'Disconnected'`, 90000);
  await check(`!document.querySelector('#bar').classList.contains('busy')`, '다시 시작 뒤 끊김으로 넘어가면 헤더 진행 막대가 걷힌다');

  await restart(lostWarm);
  await send('Page.navigate', { url: viewerFile(viewer) });
  await until(rendered);

  // 일부러 내리지 않은 끊김은 지금처럼 바로 끊김이다
  await evaluate('window.__before = true');
  await serverFetch(new URL('/shutdown', viewer), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  await until(`window.__before && document.querySelector('#statusText').textContent === 'Disconnected'`, 10000);
  console.log(`통과 ${++checked}: 그냥 내린 서버는 바로 끊김이다`);
} finally {
  await browser?.close();
}
