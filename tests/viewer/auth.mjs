import assert from 'node:assert/strict';
import { localViewer, serverFetch } from './prevue-server.mjs';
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
  const subscriptions = [];
  on('Runtime.exceptionThrown', ({ exceptionDetails: e }) => errors.push(e.exception?.description || e.text));
  on('Network.requestWillBeSent', ({ request }) => {
    if (request.url.startsWith('http:')) routes.add(request.url);
    if (request.url === url + 'viewer/request' && request.postData) {
      const envelope = JSON.parse(request.postData);
      if (envelope.path === '/events') subscriptions.push(envelope);
    }
  });
  await send('Page.navigate', { url });
  await until("document.body?.innerText.includes('Ask your agent')");
  const guidance = await evaluate('document.body.innerText');
  assert.match(guidance, /에이전트에게.*다시 열어/);
  assert.match(guidance, /Ask your agent to reopen/);
  assert.doesNotMatch(guidance, /prevue open|[a-f0-9]{64}/);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    const nativeFetch = window.fetch;
    window.fetch = (url, options) => {
      if (JSON.parse(options?.body || '{}').path !== '/events') return nativeFetch(url, options);
      const controller = new AbortController();
      window.dropEvents = () => controller.abort();
      return nativeFetch(url, { ...options, signal: AbortSignal.any([options.signal, controller.signal]) });
    };
  ` });
  await send('Page.navigate', { url: page });
  const drawn = "document.querySelector('#boardView [data-part=card] img')?.naturalWidth > 0";
  await until(drawn);
  await mkdir('.cache', { recursive: true });
  await writeFile('.cache/auth-board.png', Buffer.from(await browser.screenshot(), 'base64'));
  console.log('보드와 그림 확인, DPR', await evaluate('devicePixelRatio'));
  await evaluate('window.beforeReload=true');
  await send('Page.reload');
  await until('!window.beforeReload');
  await until(drawn);
  const card = 'document.querySelector(\'#boardView [data-part=card][data-i="0"] img:not(.ghost)\')';
  await until(`${card}?.naturalWidth > 0`);
  const before = await evaluate(`({ path: ${card}.dataset.url, src: ${card}.currentSrc })`);
  const result = await serverFetch(new URL('/card', url), { method: 'POST', body: JSON.stringify({ index: 0, force: true }) });
  assert.equal(result.status, 200);
  const { imageUrl } = await result.json();
  assert.match(imageUrl, /\.png\?t=\d+$/);
  assert.notEqual(imageUrl, before.path);
  const updated = `${card}?.dataset.url === ${JSON.stringify(imageUrl)} && ${card}.complete && ${card}.naturalWidth > 0`;
  await until(`${updated} && ${card}.currentSrc !== ${JSON.stringify(before.src)}`);
  const opened = subscriptions.length;
  await evaluate('window.beforeReload = true; window.dropEvents()');
  await until(`!window.beforeReload && ${updated}`);
  assert.deepEqual(subscriptions.slice(opened), Array(2).fill({ path: '/events', method: 'GET' }));
  console.log('보드 PNG 교체와 상태 구독 재연결 뒤 최신 카드 확인');
  await evaluate("document.querySelector('#boardView [data-part=card] [data-part=open]').click()");
  await until("!document.querySelector('#focusView').hidden && document.querySelector('#shot').naturalWidth > 0");
  await writeFile('.cache/auth-focus.png', Buffer.from(await browser.screenshot(), 'base64'));
  await until("document.querySelector('#shot').dataset.url?.startsWith('/stream') && document.querySelector('#shot').src.startsWith('blob:')");
  await evaluate("document.querySelector('#back').click()");
  await until("document.querySelector('#focusView').hidden");
  await evaluate("document.querySelector('#railAll').click()");
  const gallery = "#galleryView [data-gallery=shot] img";
  await until(`document.querySelector('${gallery}')?.naturalWidth > 0`, 45000);
  await send('Page.reload');
  await until(drawn);
  await evaluate("document.querySelector('#railAll').click()");
  await until(`document.querySelector('${gallery}')?.naturalWidth > 0`, 30000);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  const cover = await evaluate(`(() => {
    const image = document.querySelector('${gallery}');
    image.closest('[data-gallery=open]').click();
    return image.currentSrc;
  })()`);
  await until("!!document.querySelector('[data-sheet=flyers] img')");
  await evaluate(`document.querySelector('[data-sheet=layer]').getAnimations({subtree:true}).forEach(a => {
    a.pause();
    a.currentTime = a.effect.getComputedTiming().endTime * .45;
  })`);
  await until("document.querySelector('[data-sheet=panel] [data-sheet=shot] img')?.naturalWidth > 0");
  const visible = await evaluate(`[...document.querySelectorAll('[data-sheet=flyers] img')].filter(image => {
    const rect = image.getBoundingClientRect();
    return image.naturalWidth && rect.width > 0 && rect.height > 0 && image.checkVisibility({opacityProperty:true, visibilityProperty:true});
  }).map(image => image.currentSrc)`);
  assert(visible.includes(cover), '단독 HTML에서 상세 화면이 열리는 도중에도 카드의 앞 그림이 보인다');
  await evaluate("document.querySelector('[data-sheet=layer]').getAnimations({subtree:true}).forEach(a => a.play())");
  await until("!!document.querySelector('[data-sheet=panel][data-ready]')");
  assert(await evaluate("document.querySelector('[data-sheet=shot] img').src.startsWith('blob:')"));
  assert.deepEqual(errors, []);
  assert.deepEqual([...routes].filter(path => path !== url && path !== url + 'viewer/request' && path !== url + 'favicon.ico'), []);
  console.log('인증 안내 · 새로고침 · 한 장 전환 · 전용 입구 확인');
} finally { await browser.close(); }
