import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { openChrome, pause, recordPageErrors } from './browser.mjs';
import { attachStore, stateReplay, untilOperable } from './interaction.mjs';
import { openFile, requireServer, serverFetch, toBoard, viewerFile } from './prevue-server.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { positionals: [viewer], values: options } = parseArgs({ allowPositionals: true, options: { output: { type: 'string' }, compare: { type: 'string' } } });
assert(viewer, 'node tests/viewer/record-scenes.mjs <전용 Pearl 뷰어 URL> [--output 폴더] [--compare 이전 기록 폴더]');
await requireServer(viewer);
const output = resolve(options.output ?? join(root, '.cache/viewer-scenes', String(Date.now())));
assert(!options.compare || resolve(options.compare) !== output, '--output과 --compare는 다른 폴더여야 한다');
const SIZES = [{ width: 1440, height: 900 }, { width: 480, height: 800 }];

function describeScreen() {
  const shown = element => !!element && element.checkVisibility({ visibilityProperty: true }) && element.getBoundingClientRect().height > 0;
  const text = selector => { const element = document.querySelector(selector); return shown(element) ? element.textContent.trim() : null; };
  const box = selector => {
    const element = document.querySelector(selector);
    if (!shown(element)) return null;
    const { x, y, width, height } = element.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  };
  const onScreen = element => { const bounds = element.getBoundingClientRect(); return bounds.bottom > 0 && bounds.top < innerHeight; };
  const active = document.activeElement;
  const owner = active.closest('[data-path], [data-i], [data-key]');
  const place = owner && (owner.dataset.path ?? owner.dataset.key ?? owner.dataset.i).split('/').pop();
  const label = active.id ? '#' + active.id : active === document.body ? 'body' : `${active.localName} ${active.getAttribute('aria-label') ?? active.textContent.trim().slice(0, 40)}`;
  const preparation = document.querySelector('#preparation');
  return {
    views: ['galleryView', 'vacantView', 'boardView', 'focusView'].filter(id => shown(document.getElementById(id))),
    preparation: preparation && { screen: preparation.dataset.screen, phase: preparation.dataset.phase, headline: preparation.querySelector('#headline').textContent },
    focus: [label, place].filter(Boolean).join(' @ '),
    tab: document.querySelector('#railList [aria-selected="true"]')?.dataset.name ?? null,
    drawer: document.body.classList.contains('rail-drawer'),
    status: document.querySelector('#status').dataset.state,
    notices: { strip: text('#strip[data-open]'), build: text('#buildNotice'), vacant: text('#vacantMsg') },
    board: shown(document.querySelector('#boardView')) ? {
      cards: document.querySelectorAll('#cards [data-part=card]').length,
      images: [...document.querySelectorAll('#cards [data-part=stage] img:not(.ghost)')].filter(image => !image.hidden && image.naturalWidth).length,
      cursor: document.querySelector('#cards [data-part=card][data-cursor]')?.dataset.i ?? null,
      first: text('#cards [data-part=card]'),
    } : null,
    gallery: shown(document.querySelector('#galleryView')) ? {
      cards: document.querySelectorAll('[data-gallery=card]').length,
      visible: [...document.querySelectorAll('[data-gallery=card]')].filter(onScreen).map(card => card.dataset.state),
    } : null,
    sheet: text('[data-sheet=panel][data-ready] [data-sheet=head]'),
    quickOpen: shown(document.querySelector('#qoSheet')) ? {
      query: document.querySelector('#q').value, rows: document.querySelectorAll('#qoIn [role=option]').length, selected: text('#qoIn [aria-selected=true] > :nth-child(2)'), note: document.querySelector('#qoIn [role=option]') ? null : text('#qoIn'),
    } : null,
    workspace: shown(document.querySelector('#focusView')) ? { name: text('#wsName'), preparing: document.querySelector('#resizeScene').classList.contains('preparing') } : null,
    boxes: Object.fromEntries(['#rail', '#bar', 'main', '#cards [data-part=card]', '[data-gallery=card]', '[data-sheet=panel]', '#qoSheet > div', '#panel', '#stage'].map(selector => [selector, box(selector)])),
    scroll: Math.round(scrollY),
    moving: document.getAnimations().filter(animation => animation.playState === 'running' && animation.effect?.getTiming().iterations !== Infinity).length,
  };
}

const forgetGalleryShots = `
  const parse = Response.prototype.json;
  Response.prototype.json = async function () {
    const value = await parse.call(this);
    if (window.__forgetShots && Array.isArray(value?.files)) for (const file of value.files) file.shots = null;
    return value;
  };
`;
const scenes = [];
let browser, initial;
const state = () => serverFetch(new URL('/viewer/state', viewer)).then(response => response.json());
const post = async (path, body = {}) => {
  const response = await serverFetch(new URL(path, viewer), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert(response.ok, `${path}: HTTP ${response.status}`);
};
try {
  await mkdir(output, { recursive: true });
  initial = await toBoard(viewer);
  await openFile(viewer, 'AdaptivePreviews.kt');
  await openFile(viewer, 'PearlPreviews.kt');
  const file = (await state()).board.file;
  browser = await openChrome({ timeout: 30_000, wait: 20_000, diagnostics: `(${describeScreen})()` });
  const { send, evaluate, until, on, inject, screenshot } = browser;
  const { begin, replay, end } = stateReplay(evaluate);

  let network = { match: null, action: 'continue' }, held = [];
  const settleRequest = (requestId, action) => action === 'fail'
    ? send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {})
    : send('Fetch.continueRequest', { requestId }).catch(() => {});
  on('Fetch.requestPaused', ({ requestId, request }) => {
    if (network.match?.test(request.postData ?? '') && network.action === 'hold') held.push(requestId);
    else settleRequest(requestId, network.match?.test(request.postData ?? '') ? network.action : 'continue');
  });
  const intercept = async (match, action) => {
    network = { match, action };
    if (action !== 'hold') await Promise.all(held.splice(0).map(requestId => settleRequest(requestId, action)));
  };

  const heldRequest = async () => {
    for (const end = Date.now() + 10_000; !held.length && Date.now() < end;) await pause(50);
    assert(held.length, `붙잡은 요청이 없다: ${network.match}`);
  };

  let inputs = [], size;
  const focusName = () => evaluate(`(${describeScreen})().focus`);
  const pressKey = async (key, modifiers = 0) => {
    const code = { '/': 'Slash' }[key] ?? key;
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code, modifiers });
    inputs.push({ key: (modifiers === 8 ? 'Shift+' : '') + key, focus: await focusName() });
  };
  const typeText = async text => { await send('Input.insertText', { text }); inputs.push({ text, focus: await focusName() }); };
  const click = async selector => {
    const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    inputs.push({ click: selector, focus: await focusName() });
  };
  const interrupt = async key => {
    const moving = `document.getAnimations().some(a=>a.playState==='running' && a.effect?.getTiming().iterations!==Infinity) || !!document.querySelector('.morph')`;
    await until(moving);
    assert(await evaluate(moving), `${key}: 모션이 도는 중에 눌러야 한다`);
    await pressKey(key.replace('Shift+', ''), key.startsWith('Shift+') ? 8 : 0);
    inputs.at(-1).duringMotion = true;
  };
  const still = () => until(`!document.getAnimations().some(a=>a.playState==='running' && a.effect?.getTiming().iterations!==Infinity) && !document.querySelector('.morph') && !['vt-tab','vt-workspace'].some(name=>document.documentElement.classList.contains(name))`);
  const noPageErrors = async () => assert.deepEqual(await evaluate(`(window.__errors ?? []).filter(message=>message!=='ResizeObserver loop completed with undelivered notifications.')`), [], '브라우저 오류 0');
  const record = async name => {
    await still();
    await pause(250);
    await still();
    await noPageErrors();
    scenes.push({ name, width: size.width, inputs, screen: await evaluate(`(${describeScreen})()`) });
    await writeFile(join(output, `${name}-${size.width}.png`), Buffer.from(await screenshot(), 'base64'));
    inputs = [];
  };
  const load = async query => {
    await noPageErrors();
    const url = new URL(viewer);
    Object.entries({ lang: 'en', ...query }).forEach(([key, value]) => url.searchParams.set(key, value));
    await send('Page.navigate', { url: viewerFile(url.href) });
    await until(`document.readyState==='complete' && !!window.__events`);
    await attachStore(evaluate);
    await until('!!__store.st');
  };
  const boardOf = name => until(`!document.querySelector('#boardView').hidden && __store.st.board?.file.endsWith('/${name}') && !__store.st.busy && [...document.querySelectorAll('#cards [data-part=stage] img:not(.ghost)')].every(image=>image.naturalWidth)`);
  const visibleGallery = condition => until(`(cards=>cards.length>0 && cards.every(card=>${condition}))([...document.querySelectorAll('[data-gallery=card]')].filter(card=>{const r=card.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight}))`);
  const chooseTab = async name => {
    if (await evaluate(`getComputedStyle(document.querySelector('#railToggle')).display!=='none'`)) {
      await click('#railToggle');
      await until(`document.body.classList.contains('rail-drawer')`);
      await still();
    }
    await click(`#railList [role=tab][data-name="${name}"]`);
  };

  const recordBoard = async () => {
    await load();
    await boardOf('PearlPreviews.kt');
    await record('board-ready');
    await pressKey('ArrowRight'); await pressKey('ArrowRight'); await pressKey('ArrowLeft');
    await record('board-cursor');
    await evaluate('scrollTo(0, 0)');
    await begin();
    await replay(`state=>{state.busy=true;state.buildPending=true;for(const group of state.board.groups)for(const card of group.cards)Object.assign(card,{rendered:false,ok:null,imageUrl:null})}`);
    await record('board-waiting');
    await replay(`state=>{Object.assign(state.board.groups[0].cards[0],{ok:false,imageUrl:null,failure:{t:'failure.COMPILE'}})}`);
    await record('board-failed');
    await replay(`state=>{state.screen='vacant';state.board=null;state.vacant={t:'vacant.deleted',a:{file:'PearlPreviews.kt'}}}`);
    await record('tab-vacant');
    await end();
    await boardOf('PearlPreviews.kt');
  };
  const recordTabs = async () => {
    await pressKey('ArrowLeft', 8);
    await boardOf('AdaptivePreviews.kt');
    await record('tab-by-key');
    await pressKey('ArrowRight', 8);
    await boardOf('PearlPreviews.kt');
    await chooseTab('AdaptivePreviews');
    await until(`__store.st.board.file.endsWith('/AdaptivePreviews.kt')`);
    await interrupt('Shift+ArrowRight');
    await boardOf('PearlPreviews.kt');
    await record('tab-cancelled');
    await openFile(viewer, 'PearlPreviews.kt');
    await boardOf('PearlPreviews.kt');
  };
  const recordQuickOpen = async () => {
    await pressKey('/');
    await until(`!!document.querySelector('#qoIn [role=option]')`);
    await pressKey('ArrowDown'); await pressKey('ArrowDown'); await pressKey('ArrowUp');
    await record('quickopen-ready');
    await typeText('zzzz');
    await record('quickopen-no-match');
    await pressKey('Escape'); await pressKey('Escape');
    await record('quickopen-closed');
  };
  const recordWorkspace = async () => {
    await pressKey('Enter');
    await untilOperable(until);
    await record('workspace-ready');
    await begin();
    await replay(`state=>{state.error={t:'failure.detail',a:{kind:{t:'failure.COMPILE'},message:'x'}}}`);
    await record('workspace-failed');
    await end();
    await untilOperable(until);
    await pressKey('Escape');
    await boardOf('PearlPreviews.kt');
    await record('workspace-closed');
    await pressKey('Enter');
    await until(`!document.querySelector('#focusView').hidden`);
    await interrupt('Escape');
    await boardOf('PearlPreviews.kt');
    await record('workspace-cancelled');
    await post('/viewer/focus', { index: 0 });
    await intercept(/\.png\?/, 'hold');
    await load();
    await until(`document.querySelector('#resizeScene').classList.contains('preparing')`);
    await heldRequest();
    await record('workspace-waiting');
    await intercept(null, 'continue');
    await untilOperable(until);
    await toBoard(viewer);
    await boardOf('PearlPreviews.kt');
  };
  const recordGallery = async () => {
    await pressKey('Escape');
    await until(`!document.querySelector('#galleryView').hidden`);
    await visibleGallery(`card.dataset.state==='done' && [...card.querySelectorAll('img')].every(image=>image.naturalWidth)`);
    await record('gallery-ready');
    await click('[data-gallery=open]');
    await until(`!!document.querySelector('[data-sheet=panel]:not([data-ready])')`);
    await interrupt('Escape');
    await until(`!document.querySelector('[data-sheet=panel]')`);
    await record('sheet-cancelled');
    await click('[data-gallery=open]');
    await until(`!!document.querySelector('[data-sheet=panel][data-ready]')`);
    await record('sheet-ready');
    await pressKey('Escape');
    await until(`!document.querySelector('[data-sheet=panel]')`);
    await record('sheet-closed');
    await intercept(/preview-files\.json/, 'hold');
    await load();
    await boardOf('PearlPreviews.kt');
    await pressKey('/');
    await heldRequest();
    await record('quickopen-waiting');
    await pressKey('Escape');
    await evaluate('window.__forgetShots=true');
    await intercept(null, 'continue');
    await intercept(/gallery\/card/, 'hold');
    await pressKey('Escape');
    await visibleGallery(`card.dataset.state!=='done'`);
    await until(`!!document.querySelector('[data-gallery=card][data-state="loading"]')`);
    await heldRequest();
    await record('gallery-waiting');
    await intercept(/gallery\/card/, 'fail');
    await visibleGallery(`card.dataset.state==='failed'`);
    await record('gallery-failed');
    await intercept(null, 'continue');
  };
  const recordPreparation = async () => {
    const prepare = () => load({ prepare: '1', id: 'scenes', started: Date.now() - 5000, file });
    await intercept(/\.png\?/, 'hold');
    await prepare();
    await until(`document.querySelector('#preparation')?.dataset.phase==='render'`);
    await heldRequest();
    await record('preparation-waiting');
    await evaluate(`__events.dispatchEvent(new Event('error'))`);
    await until(`document.querySelector('#preparation')?.dataset.screen==='failure'`);
    await record('preparation-failed');
    await intercept(null, 'continue');
    await prepare();
    await until(`document.querySelector('#preparation')?.dataset.screen==='drawn'`);
    await interrupt('Enter');
    await until(`!document.querySelector('#preparation')`);
    await boardOf('PearlPreviews.kt');
    await record('preparation-cancelled');
  };

  await send('Page.enable');
  await inject(recordPageErrors + forgetGalleryShots);
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/viewer/request', requestStage: 'Request' }] });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: 'light' }] });
  for (size of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: false });
    for (const step of [recordBoard, recordTabs, recordQuickOpen, recordWorkspace, recordGallery, recordPreparation]) await step();
    console.log(`${size.width}px: ${scenes.filter(scene => scene.width === size.width).length}장면`);
  }
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const environment = { browser: (await send('Browser.getVersion')).product, deviceScaleFactor: 1, sizes: SIZES };
  await writeFile(join(output, 'scenes.json'), JSON.stringify({ revision, environment, scenes }, null, 2) + '\n');
  console.log(`기록: ${output}`);
} finally {
  await browser?.close();
  if (initial) {
    await toBoard(viewer);
    for (const tab of (await state()).tabs) if (!initial.tabs.some(({ key }) => key === tab.key)) await post('/viewer/close', { key: tab.key });
    await post('/viewer/tab', { key: initial.tabs.find(tab => tab.active).key });
  }
}

if (options.compare) {
  const before = JSON.parse(await readFile(join(resolve(options.compare), 'scenes.json'), 'utf8')).scenes;
  const selectors = new Map([
    ['#cards .card', '#cards [data-part=card]'],
    ['.gcard', '[data-gallery=card]'],
    ['.gsheet', '[data-sheet=panel]'],
    ['#qoSheet .qo-col', '#qoSheet > div'],
  ]);
  for (const { screen, inputs } of before) {
    screen.boxes = Object.fromEntries(Object.entries(screen.boxes).map(([name, rect]) => [selectors.get(name) ?? name, rect]));
    for (const input of inputs) {
      if (input.click) input.click = input.click.replace('#railList .rt[', '#railList [role=tab][').replace('.gcard-hit', '[data-gallery=open]');
    }
  }
  assert.deepEqual(scenes, before);
  console.log(`이전 기록과 같음: ${scenes.length}장면`);
}
