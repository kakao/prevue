import assert from 'node:assert/strict';
import { localViewer } from './prevue-server.mjs';
import { stat, writeFile, mkdir } from 'node:fs/promises';
import { openChrome } from './browser.mjs';

const url = process.argv[2];
const page = localViewer(url);
assert.equal((await stat(new URL(page))).mode & 0o777, 0o600);
assert.equal(new URL(page).search, '');
for (const path of ['/server', '/identity', '/status', '/events', '/stream', '/viewer/state', '/index.html', '/app.json']) {
  assert.equal((await fetch(new URL(path, url))).status, 401, path);
}
const browser = await openChrome({ shared: false, wait: 15000, retryEvaluation: true });
const { on, send, evaluate, until } = browser;
try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  const errors = [];
  const routes = new Set();
  on('Runtime.exceptionThrown', ({ exceptionDetails: e }) => errors.push(e.exception?.description || e.text));
  on('Network.requestWillBeSent', ({ request }) => {
    if (request.url.startsWith('http:')) routes.add(request.url);
  });
  await send('Page.navigate', { url });
  await until("document.body?.innerText.includes('Ask your agent')");
  const guidance = await evaluate('document.body.innerText');
  assert.match(guidance, /에이전트에게.*다시 열어/);
  assert.match(guidance, /Ask your agent to reopen/);
  assert.doesNotMatch(guidance, /prevue open|[a-f0-9]{64}/);
  await send('Page.navigate', { url: page });
  const drawn = "document.querySelector('#boardView .card img')?.naturalWidth > 0";
  await until(drawn);
  await mkdir('.cache', { recursive: true });
  await writeFile('.cache/auth-board.png', Buffer.from(await browser.screenshot(), 'base64'));
  console.log('보드와 그림 확인, DPR', await evaluate('devicePixelRatio'));
  await evaluate('window.beforeReload=true');
  await send('Page.reload');
  await until('!window.beforeReload');
  await until(drawn);
  await evaluate("document.querySelector('#boardView .card .go').click()");
  await until("!document.querySelector('#focusView').hidden && document.querySelector('#shot').naturalWidth > 0");
  await writeFile('.cache/auth-focus.png', Buffer.from(await browser.screenshot(), 'base64'));
  await until("document.querySelector('#shot').dataset.url?.startsWith('/stream') && document.querySelector('#shot').src.startsWith('blob:')");
  await evaluate("document.querySelector('#back').click()");
  await until("document.querySelector('#focusView').hidden");
  await evaluate("document.querySelector('#railAll').click()");
  const gallery = "#galleryView .gcard-shot img";
  await until(`document.querySelector('${gallery}')?.naturalWidth > 0`, 45000);
  await send('Page.reload');
  await until(drawn);
  await evaluate("document.querySelector('#railAll').click()");
  await until(`document.querySelector('${gallery}')?.naturalWidth > 0`, 30000);
  await evaluate(`document.querySelector('${gallery}').closest('.gcard-hit').click()`);
  await until("document.querySelector('.gsheet-shot img')?.naturalWidth > 0");
  assert(await evaluate("document.querySelector('.gsheet-shot img').src.startsWith('blob:')"));
  assert.deepEqual(errors, []);
  assert.deepEqual([...routes].filter(path => path !== url && path !== url + 'viewer/request' && path !== url + 'favicon.ico'), []);
  console.log('인증 안내 · 새로고침 · 한 장 전환 · 전용 입구 확인');
} finally { await browser.close(); }
