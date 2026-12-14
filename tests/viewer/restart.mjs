// 다시 읽기(warmup → start)로 서버가 다시 떠도 보던 탭이 이어받는지 본다(D-112).
// node tests/viewer/restart.mjs <뷰어 URL> <프리뷰 파일> [warmup 추가 인자…]
// 서버는 그 파일의 보드로 미리 떠 있어야 한다. warmup 은 대상 저장소에 Gradle 을 부르므로 픽스처에만 쓴다.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireServer } from './prevue-server.mjs';
import { openChrome, pause } from './browser.mjs';

const [viewer, file, ...extra] = process.argv.slice(2);
assert(viewer && file, 'node tests/viewer/restart.mjs <뷰어 URL> <프리뷰 파일> [warmup 추가 인자…]');
await requireServer(viewer);
const prevue = join(dirname(fileURLToPath(import.meta.url)), '../../plugin/bin/prevue');
const lastJson = out => JSON.parse(out.trim().split('\n').at(-1));
const run = async args => lastJson((await promisify(execFile)(prevue, args, { encoding: 'utf8', env: { ...process.env, NO_OPEN: '1' } })).stdout);
let browser, checked = 0;
try {
  browser = await openChrome({ timeout: 15_000, wait: 60_000, poll: 100, diagnostics: null, retryEvaluation: true });
  const { send, evaluate, until } = browser;
  const check = async (expression, label) => { assert(await evaluate(expression), label); console.log(`통과 ${++checked}: ${label}`); };
  const rendered = `(()=>{const c=[...document.querySelectorAll('#boardView .card')];return !document.querySelector('#boardView').hidden&&c.length>0&&c.every(e=>e.querySelector('img')?.complete)})()`;
  const pill = `(document.querySelector('#status').dataset.state+'|'+document.querySelector('#statusText').textContent+'|'+document.querySelector('#strip').classList.contains('on'))`;

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: viewer });
  await until(rendered);
  await evaluate('window.__before = true');
  await check(`document.querySelector('#status').dataset.state !== 'error'`, '보드가 뜬다');

  // warmup 이 서버를 내리는 동안 · 새 서버가 뜨기 전까지 표시를 계속 적어 둔다 — 한 번이라도 끊김이면 실패다
  const seen = new Set();
  let watching = true;
  const watch = (async () => { while (watching) { const v = await evaluate(`window.__before ? ${pill} : 'reloaded'`).catch(() => 'navigating'); seen.add(v); await pause(50); } })();
  const warm = await run(['warmup', file, ...extra]);
  assert(warm.ok, `warmup: ${JSON.stringify(warm)}`);
  await until(`window.__before && ${pill}.startsWith('busy|')`, 10000);
  await check(`!document.querySelector('#boardView').hidden && document.querySelectorAll('#boardView .card img').length > 0`, '서버가 내려가도 보드가 남는다');
  const started = await run(warm.next.replace(/^prevue /, '').split(' '));
  assert.equal(started.reattached, true, `start 가 보던 탭에 맡긴다: ${JSON.stringify(started)}`);
  assert.equal(started.preparationViewer, undefined, '새 준비 화면 주소를 내지 않는다');
  console.log(`통과 ${++checked}: start 가 새 탭을 열지 않는다(reattached)`);
  await until(`!window.__before && ${rendered}`);
  watching = false; await watch;
  const states = [...seen].filter(v => v !== 'reloaded' && v !== 'navigating');
  // 빨간 알약 자체는 옛 서버의 낡음(Gradle 이 산출물을 다시 쓴다)일 수 있다 — 보는 것은 끊김 문구와 오류 캡슐이다
  assert(!states.some(v => v.split('|')[1] === 'Disconnected' || v.endsWith('|true')), `끊김 · 오류 캡슐이 보였다: ${states.join(' / ')}`);
  assert(states.some(v => v.includes('Restarting')), `다시 시작 표시가 없었다: ${states.join(' / ')}`);
  console.log(`통과 ${++checked}: 끊김 없이 다시 시작 표시 뒤 그 자리에서 새 서버의 보드로 바뀐다`);
  await check(`document.querySelector('#status').dataset.state !== 'error'`, '새 서버에 붙어 있다');

  // 숨은 탭은 스트림을 닫아(api.js) 다시 시작 알림을 못 받는다 — 다시 보이면 새 서버의 화면으로 다시 열어야 한다.
  // 상태 번호는 서버마다 0부터라 번호로 거르면 옛 화면에 멈춘다.
  await evaluate(`window.__before = true; window.__hidden = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden }); document.dispatchEvent(new Event('visibilitychange'))`);
  const hiddenWarm = await run(['warmup', file, ...extra]);
  await run(hiddenWarm.next.replace(/^prevue /, '').split(' '));
  await evaluate(`window.__hidden = false; document.dispatchEvent(new Event('visibilitychange'))`);
  await until(`!window.__before && ${rendered}`);
  console.log(`통과 ${++checked}: 숨어 있던 탭이 다시 보이면 새 서버의 보드로 다시 연다`);

  // 다시 시작 중 새 서버가 끝내 안 뜨면 끊김으로 넘어가고, 헤더 진행 막대는 걷힌다(60초 대기 뒤)
  await evaluate('window.__before = true');
  const lostWarm = await run(['warmup', file, ...extra]);
  assert(lostWarm.ok, `warmup: ${JSON.stringify(lostWarm)}`);
  await until(`window.__before && document.querySelector('#bar').classList.contains('busy')`, 10000);
  console.log(`통과 ${++checked}: 다시 시작 중에는 헤더 진행 막대가 켜져 있다`);
  await until(`window.__before && document.querySelector('#statusText').textContent === 'Disconnected'`, 90000);
  await check(`!document.querySelector('#bar').classList.contains('busy')`, '다시 시작 뒤 끊김으로 넘어가면 헤더 진행 막대가 걷힌다');

  await run(lostWarm.next.replace(/^prevue /, '').split(' '));
  await send('Page.navigate', { url: viewer });
  await until(rendered);

  // 일부러 내리지 않은 끊김은 지금처럼 바로 끊김이다
  await evaluate('window.__before = true');
  await fetch(new URL('/shutdown', viewer), { method: 'POST', body: '{}' });
  await until(`window.__before && document.querySelector('#statusText').textContent === 'Disconnected'`, 10000);
  console.log(`통과 ${++checked}: 그냥 내린 서버는 바로 끊김이다`);
} finally {
  await browser?.close();
}
