import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, pause } from './browser.mjs';
import { previewFilesReply } from './preview-files-contract.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const contract = async name => JSON.parse(await readFile(join(root, `src/server/app/src/test/contract/viewer.state.${name}.json`), 'utf8')).example;
const board = await contract('board');
const { focus } = await contract('focus');
board.selection = null;
const repo = board.header.repo;
const NAMES = ['Cards', 'CheckoutConfirmationScreenPreviews', 'Badges', 'DrinkDetailPreviews', 'Orders', 'SettingsNotificationPermissionPreviews'];
const keyOf = name => `${repo}/app/src/main/kotlin/demo/${name}.kt`;
const tabOf = name => ({ ...board.tabs[0], key: keyOf(name), name, title: `demo/${name}.kt`, module: name === 'Orders' ? ':order' : null, active: false });
let names = NAMES.slice(0, 5), active = 'Cards', version = board.version + 1;
const stateOf = (patch = {}) => ({ ...board, version: version++, screen: 'board', tabs: names.map(name => ({ ...tabOf(name), active: name === active })), board: { ...board.board, file: keyOf(active) }, ...patch });
let current = stateOf();
const streams = new Set();
const push = patch => { current = stateOf(patch); for (const stream of streams) stream.write(`data: ${JSON.stringify({ type: 'state', state: current })}\n\n`); };
const files = NAMES.map(name => ({ path: keyOf(name), rel: `app/src/main/kotlin/demo/${name}.kt`, module: ':app', mtime: 0, functions: [`${name}Preview`], previews: [{ fn: `${name}Preview`, calls: [] }], shots: null }));
const filesReply = previewFilesReply('rail', { ready: true, files, composables: [] });
const calls = [];
let tabDelay = 0, answerTabs = true, fontGate = null;
const nameOf = key => NAMES.find(name => keyOf(name) === key);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };

const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const json = value => { response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(value)); };
  if (path === '/events') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write(`data: ${JSON.stringify({ type: 'state', state: current })}\n\n`);
    streams.add(response); request.on('close', () => streams.delete(response));
  } else if (path === '/viewer/tab' || path === '/viewer/close') {
    let body = ''; for await (const chunk of request) body += chunk;
    const name = nameOf(JSON.parse(body).key);
    calls.push([path.slice(8), name]);
    json({ ok: true });
    if (!answerTabs) return;
    await pause(tabDelay);
    if (path === '/viewer/tab') active = name;
    else {
      const at = names.indexOf(name);
      names = names.filter(each => each !== name);
      if (active === name) active = names[Math.min(at, names.length - 1)];
    }
    push();
  } else if (path === '/preview-files.json') json(filesReply);
  else if (path === '/project-files.json') json({ files: {} });
  else if (path === '/gallery/card') json({ sheets: 1, front: [], failure: null });
  else if (path.startsWith('/viewer/')) json({ ok: true });
  else {
    const file = resolve(root, 'build/plugin/viewer', '.' + (path === '/' ? '/index.html' : path));
    if (path.endsWith('.woff2')) await fontGate?.promise;
    try {
      if (!file.startsWith(join(root, 'build/plugin/viewer') + '/')) throw Error(path);
      const body = await readFile(file);
      response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
      response.setHeader('Cache-Control', 'no-store');
      response.end(body);
    } catch { response.writeHead(404).end(); }
  }
});
await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));

function instrument() {
  window.__errors = [];
  addEventListener('error', event => { if (!event.message.startsWith('ResizeObserver loop')) window.__errors.push(event.message); });
  addEventListener('unhandledrejection', event => window.__errors.push(String(event.reason)));
  const live = window.__live = { observed: new Map(), frames: new Map(), listeners: [], measures: 0 };
  window.ResizeObserver = class extends ResizeObserver {
    observe(target, options) { super.observe(target, options); live.observed.set(this, (live.observed.get(this) ?? new Set()).add(target)); }
    unobserve(target) { super.unobserve(target); live.observed.get(this)?.delete(target); }
    disconnect() { super.disconnect(); live.observed.delete(this); }
  };
  const request = window.requestAnimationFrame, cancel = window.cancelAnimationFrame;
  window.requestAnimationFrame = callback => {
    const id = request.call(window, time => { live.frames.delete(id); callback(time); });
    live.frames.set(id, Error().stack);
    return id;
  };
  window.cancelAnimationFrame = id => { live.frames.delete(id); cancel.call(window, id); };
  const watch = (target, name) => {
    const { addEventListener: add, removeEventListener: remove } = target;
    target.addEventListener = function (type, listener, options) {
      const entry = { name, type, listener };
      live.listeners.push(entry);
      options?.signal?.addEventListener('abort', () => { live.listeners = live.listeners.filter(each => each !== entry); });
      return add.call(this, type, listener, options);
    };
    target.removeEventListener = function (type, listener, options) {
      const at = live.listeners.findIndex(each => each.name === name && each.type === type && each.listener === listener);
      if (at >= 0) live.listeners.splice(at, 1);
      return remove.call(this, type, listener, options);
    };
  };
  watch(window, 'window');
  watch(document.fonts, 'fonts');
  watch(MediaQueryList.prototype, 'media');
  const measure = CanvasRenderingContext2D.prototype.measureText;
  CanvasRenderingContext2D.prototype.measureText = function (text) { live.measures++; return measure.call(this, text); };
}

const ROWS = `[...document.querySelectorAll('#railList [role=tab]:not([data-leaving])')]`;
const ACTIVE = `document.querySelector('#railList [role=tab][aria-selected=true]:not([data-leaving])')`;
const rowOf = name => `document.querySelector('#railList [role=tab][data-name="${name}"]:not([data-leaving])')`;
const STILL = `!['vt-tab','vt-workspace'].some(name=>document.documentElement.classList.contains(name)) && !document.querySelector('#railList [data-leaving]') && !document.getAnimations().some(a=>a.playState==='running' && a.effect?.getTiming().iterations!==Infinity)`;
const ALIGNED = row => `(()=>{const glider=document.querySelector('#railGlider'),row=${row};if(!row||glider.hidden)return false;const g=glider.getBoundingClientRect(),r=row.getBoundingClientRect();return r.height>0&&Math.abs(g.top-r.top)<.6&&Math.abs(g.height-r.height)<.6&&Math.abs(g.left-r.left)<.6&&Math.abs(g.width-r.width)<.6})()`;
const FITTED = `${ROWS}.every(row=>{const name=row.querySelector('[data-part=name]');return name.textContent.length>0&&name.scrollWidth<=name.clientWidth})`;
const DRAWER = `document.body.classList.contains('rail-drawer')`;
const EXPANDED = `document.querySelector('#railToggle').getAttribute('aria-expanded')`;

let browser, checked = 0;
try {
  browser = await openChrome({ wait: 6000 });
  const { send, evaluate, until } = browser;
  const ok = (value, name) => { assert(value, name); console.log(`통과 ${++checked}: ${name}`); };
  const check = async (expression, name) => ok(await evaluate(expression), name);
  const at = (target, part = 'r.x+r.width/2') => evaluate(`(()=>{const r=${target}.getBoundingClientRect();return {x:${part},y:r.y+r.height/2}})()`);
  const mouse = (type, point, button = 'left') => send('Input.dispatchMouseEvent', { type, ...point, button, clickCount: 1 });
  const clickAt = async (point, button) => { await mouse('mousePressed', point, button); await mouse('mouseReleased', point, button); };
  const click = async (target, button) => clickAt(await at(target), button);
  const key = async (key, code = key, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code, modifiers }); };
  const settled = name => until(`${ACTIVE}?.dataset.name===${JSON.stringify(name)} && ${STILL}`);
  const size = async width => {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await until(`innerWidth===${width}`);
  };
  const load = async () => {
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    await until(`document.readyState!=='loading' && document.querySelector('#rail')?.hidden===false && ${ROWS}.length===${names.length}`);
  };
  const reset = next => { names = NAMES.slice(0, 5); active = 'Cards'; tabDelay = 0; answerTabs = true; calls.length = 0; current = stateOf(next); };
  const last = () => calls.at(-1)?.join(' ');

  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${instrument})()` });
  await size(1440);

  await load();
  await settled('Cards');
  ok(JSON.stringify(await evaluate(`${ROWS}.map(row=>row.dataset.name)`)) === JSON.stringify(names), '줄은 서버가 준 탭 순서다');
  await check(`(()=>{const r=document.querySelector('#rail').getBoundingClientRect();return r.width===200&&r.left===8&&document.querySelector('main').getBoundingClientRect().left===208})()`, '넓은 창의 레일은 200px이고 본문은 208px에서 시작한다');
  await check(ALIGNED(ACTIVE), '선택 표시가 처음부터 활성 탭에 있다');
  await check(FITTED, '긴 이름은 칸 안에 맞게 줄인다');

  await check(`(()=>{const shown=()=>['#bar','#rail','main'].map(selector=>getComputedStyle(document.querySelector(selector)).opacity).join();document.body.classList.add('preparing');const covered=shown();document.body.classList.remove('preparing');return covered==='0,0,0'&&shown()==='1,1,1'})()`, '준비 화면이 덮는 동안 레일도 머리 · 본문과 함께 숨는다');

  tabDelay = 400;
  const orders = await at(rowOf('Orders'));
  await mouse('mousePressed', orders);
  await until(ALIGNED(rowOf('Orders')), 1500);
  ok(calls.length === 0 && await evaluate(`${ACTIVE}.dataset.name==='Cards'`), '누르는 순간 선택 표시가 먼저 옮겨 간다');
  await mouse('mouseReleased', orders);
  await settled('Orders');
  ok(last() === 'tab Orders' && await evaluate(ALIGNED(ACTIVE)), '떼면 그 탭을 한 번 고르고 응답 뒤에도 제자리다');

  calls.length = 0;
  for (const name of ['Badges', 'DrinkDetailPreviews', 'Cards', 'Badges']) await click(rowOf(name));
  for (let i = 0; i < 60 && calls.length < 4; i++) await pause(50);
  await pause(tabDelay);
  await settled('Badges');
  ok(calls.length === 4 && await evaluate(ALIGNED(ACTIVE)), '탭을 빠르게 바꿔도 선택 표시가 최종 탭에 있다');
  tabDelay = 0;

  calls.length = 0;
  const cards = await at(rowOf('Cards'));
  await mouse('mousePressed', cards);
  await until(ALIGNED(rowOf('Cards')), 1500);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500, button: 'left', buttons: 1 });
  await mouse('mouseReleased', { x: 900, y: 500 });
  await until(ALIGNED(ACTIVE), 1500);
  ok(!calls.length && await evaluate(`${ACTIVE}.dataset.name==='Badges'`), '밖에서 떼면 고르지 않고 선택 표시가 돌아온다');

  answerTabs = false;
  await click(rowOf('Cards'));
  await until(ALIGNED(rowOf('Cards')), 1500);
  await until(ALIGNED(ACTIVE), 4000);
  ok(await evaluate(`${ACTIVE}.dataset.name==='Badges'`), '응답이 없으면 선택 표시가 활성 탭으로 돌아온다');
  answerTabs = true;

  calls.length = 0;
  await click(`${rowOf('Badges')}.querySelector('button')`);
  await until(`!${rowOf('Badges')}`);
  await settled('DrinkDetailPreviews');
  ok(calls.length === 1 && last() === 'close Badges' && await evaluate(`${ALIGNED(ACTIVE)} && ${ROWS}.length===4`), '활성 탭을 닫으면 바로 아래 탭으로 가고 선택 표시가 따라간다');
  await click(rowOf('Cards'), 'middle');
  await until(`!${rowOf('Cards')}`);
  await settled('DrinkDetailPreviews');
  ok(last() === 'close Cards' && await evaluate(ALIGNED(ACTIVE)), '위의 탭을 가운데 단추로 닫아도 선택 표시가 활성 탭에 남는다');

  names = ['SettingsNotificationPermissionPreviews', 'Badges', ...names];
  push();
  await until(`${ROWS}.length===5`);
  await settled('DrinkDetailPreviews');
  await check(`${ALIGNED(ACTIVE)} && ${FITTED}`, '위에 탭이 들어와도 선택 표시와 이름이 제자리다');
  names = names.filter(name => name !== 'Badges');
  push();
  await pause(60);
  names = [names[0], 'Badges', ...names.slice(1)];
  push();
  await until(`${ROWS}.length===5`);
  await settled('DrinkDetailPreviews');
  await check(`${ALIGNED(ACTIVE)} && document.querySelectorAll('#railList [role=tab]').length===5 && ${rowOf('Badges')}.getBoundingClientRect().height===${ACTIVE}.getBoundingClientRect().height`, '사라지는 중에 돌아온 탭은 하나로 남고 온전히 펴진다');

  calls.length = 0;
  await key('1', 'Digit1');
  await until(`${ACTIVE}.dataset.name==='SettingsNotificationPermissionPreviews'`);
  await check(`!document.querySelector('#railGlider').getAnimations().length && ${ALIGNED(ACTIVE)}`, '숫자 키로 옮기면 선택 표시가 움직임 없이 바로 선다');
  await settled('SettingsNotificationPermissionPreviews');
  await key('ArrowRight', 'ArrowRight', 8);
  await settled('Badges');
  ok(JSON.stringify(calls) === JSON.stringify([['tab', 'SettingsNotificationPermissionPreviews'], ['tab', 'Badges']]) && await evaluate(ALIGNED(ACTIVE)), '숫자 키와 ⇧화살표가 탭을 한 번씩 고른다');

  await click(`document.querySelector('#railAll')`);
  await until(`document.querySelector('#galleryView')?.hidden===false && document.querySelector('#railGlider').hidden`);
  ok(true, '전체 갤러리에서는 선택 표시를 숨긴다');
  await until(STILL);
  await click(ACTIVE);
  await until(`document.querySelector('#galleryView').hidden && ${ALIGNED(ACTIVE)}`);
  ok(true, '활성 탭을 누르면 갤러리를 닫고 선택 표시가 돌아온다');

  push({ screen: 'focus', focus });
  await until(`document.querySelector('#rail').hidden && !document.body.classList.contains('rail-on')`);
  push();
  await until(`!document.querySelector('#rail').hidden && document.body.classList.contains('rail-on') && ${STILL}`);
  await check(`${ALIGNED(ACTIVE)} && ${FITTED}`, '집중 화면에서 접힌 레일이 돌아오면 선택 표시와 이름이 제자리다');

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  names = names.filter(name => name !== 'Badges'); active = 'DrinkDetailPreviews';
  push();
  await until(`${ACTIVE}?.dataset.name==='DrinkDetailPreviews'`);
  await check(`document.querySelectorAll('#railList [role=tab]').length===4 && ${ALIGNED(ACTIVE)}`, '움직임 줄이기에서는 지운 줄이 바로 사라지고 선택 표시가 바로 선다');
  await send('Emulation.setEmulatedMedia', { features: [] });
  await check(`__errors.length===0 || __errors`, '넓은 창에서 브라우저 오류 0');

  reset();
  fontGate = Promise.withResolvers();
  await load();
  await until(`document.fonts.status==='loading'`);
  await check(`${FITTED} && ${ALIGNED(ACTIVE)}`, '폰트를 기다리는 동안에도 이름과 선택 표시가 제자리다');
  tabDelay = 400;
  await click(rowOf('Orders'));
  await click(rowOf('Badges'));
  await settled('Badges');
  fontGate.resolve();
  await until(`document.fonts.status==='loaded' && document.fonts.check('14px Pretendard')`);
  await settled('Badges');
  await evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
  await check(`${FITTED} && ${ALIGNED(ACTIVE)}`, '늦은 폰트가 오면 이름을 다시 줄이고 선택 표시가 최종 탭에 있다');
  const late = await evaluate(`${ROWS}.map(row=>row.querySelector('[data-part=name]').textContent)`);
  fontGate = null;
  await load();
  await settled('Badges');
  await until(`document.fonts.check('14px Pretendard')`);
  await evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
  ok(JSON.stringify(await evaluate(`${ROWS}.map(row=>row.querySelector('[data-part=name]').textContent)`)) === JSON.stringify(late), '늦게 온 폰트와 처음부터 있던 폰트의 줄임이 같다');

  reset();
  await size(480);
  await load();
  await settled('Cards');
  const drawer = async open => { await until(`${DRAWER}===${open} && ${EXPANDED}==='${open}' && getComputedStyle(document.querySelector('#rail')).visibility==='${open ? 'visible' : 'hidden'}'`); await until(STILL); };
  const toggle = () => click(`document.querySelector('#railToggle')`);
  await drawer(false);
  await check(`document.querySelector('main').getBoundingClientRect().left===0`, '좁은 창의 서랍은 닫혀 있고 본문을 밀지 않는다');
  await toggle(); await drawer(true);
  await check(`(()=>{const r=document.querySelector('#rail').getBoundingClientRect();return r.width===200&&r.left===8})() && ${ALIGNED(ACTIVE)} && ${FITTED}`, '단추로 연 서랍은 200px이고 선택 표시와 이름이 제자리다');
  await toggle(); await drawer(false);
  ok(true, '단추를 다시 누르면 닫힌다');
  await toggle(); await drawer(true);
  await key('Escape'); await drawer(false);
  ok(true, 'Esc로 닫힌다');
  await toggle(); await drawer(true);
  await clickAt({ x: 420, y: 500 }); await drawer(false);
  ok(true, '덮개를 누르면 닫힌다');
  await toggle(); await drawer(true);
  await click(ACTIVE); await drawer(false);
  ok(!calls.length, '활성 탭을 누르면 고르지 않고 닫힌다');
  await toggle(); await drawer(true);
  await click(rowOf('Badges')); await drawer(false); await settled('Badges');
  ok(last() === 'tab Badges', '다른 탭을 고르면 닫힌다');
  await toggle(); await drawer(true);
  await key('1', 'Digit1'); await drawer(false); await settled('Cards');
  ok(true, '단축키로 탭을 옮겨도 닫힌다');
  await toggle(); await drawer(true);
  names = names.filter(name => name !== 'Orders'); push();
  await until(`!${rowOf('Orders')}`);
  await drawer(true);
  await check(ALIGNED(ACTIVE), '활성 탭이 그대로면 목록이 바뀌어도 서랍은 열려 있다');
  await click(`document.querySelector('#railOpen')`); await drawer(false);
  await until(`document.querySelector('#qoSheet').hidden===false`);
  await key('Escape');
  await until(`document.querySelector('#qoSheet').hidden`);
  ok(true, '서랍에서 빠른 열기를 누르면 서랍이 닫히고 팔레트가 뜬다');
  await toggle(); await drawer(true);
  await click(`document.querySelector('#railAll')`); await drawer(false);
  await until(`document.querySelector('#galleryView')?.hidden===false`);
  ok(true, '서랍에서 전체 갤러리를 누르면 서랍이 닫히고 갤러리가 열린다');
  await toggle(); await drawer(true);
  await click(ACTIVE); await drawer(false);
  await until(`document.querySelector('#galleryView').hidden && ${STILL}`);
  await toggle(); await drawer(true);
  await size(900);
  await until(`!${DRAWER} && ${EXPANDED}==='false' && ${STILL}`);
  await check(`(()=>{const r=document.querySelector('#rail').getBoundingClientRect();return r.width===200&&r.left===8&&document.querySelector('main').getBoundingClientRect().left===208&&getComputedStyle(document.querySelector('#railToggle')).display==='none'})() && ${ALIGNED(ACTIVE)} && ${FITTED}`, '창을 넓히면 서랍이 풀리고 원래 레일로 돌아온다');
  await size(480);
  await until(`innerWidth===480 && !${DRAWER}`);
  ok(true, '다시 좁혀도 서랍은 닫혀 있다');
  await check(`__errors.length===0 || __errors`, '좁은 창에서 브라우저 오류 0');

  reset();
  await size(1440);
  fontGate = Promise.withResolvers();
  await load();
  await settled('Cards');
  const listeners = `__live.listeners.filter(({name,type})=>name==='fonts'||name==='media'||type.startsWith('pointer')).map(({name,type})=>name+' '+type)`;
  await evaluate(`window.__rail=document.querySelector('#rail'); true`);
  names = [...names, 'SettingsNotificationPermissionPreviews'];
  push();
  await until(`${ROWS}.length===6`);
  await mouse('mousePressed', await at(rowOf('Badges')));
  await evaluate(`dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); __live.measures = 0; true`);
  ok(await evaluate(`!document.querySelector('#rail') && !document.body.classList.contains('rail-on') && !document.body.classList.contains('rail-drawer')`), '뷰어를 해제하면 레일과 body 표시가 사라진다');
  assert.deepEqual(await evaluate(`[...__live.observed.values()].flatMap(targets=>[...targets]).filter(target=>__rail.contains(target)).map(target=>target.outerHTML.slice(0,80))`), []);
  ok(true, '해제한 레일을 지켜보는 크기 관찰이 없다');
  assert.deepEqual(await evaluate(listeners), []);
  ok(true, '해제한 뒤 폰트 · 폭 · 포인터 처리가 남지 않는다');
  assert.deepEqual(await evaluate(`[...__live.frames.values()]`), []);
  ok(true, '해제한 뒤 예약한 프레임이 없다');
  fontGate.resolve();
  await until(`document.fonts.status==='loaded'`);
  await pause(100);
  ok(await evaluate(`__live.measures===0`), '해제한 뒤 도착한 폰트로 글자를 재지 않는다');
  await check(`__errors.length===0 || __errors`, '해제하는 동안 브라우저 오류 0');
  console.log(`총 ${checked}개 통과`);
} finally {
  fontGate?.resolve();
  await browser?.close();
  for (const stream of streams) stream.end();
  server.close();
}
