import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, pause, tokenValue } from './browser.mjs';
import { previewFilesReply } from './preview-files-contract.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const REPO = '/repo';
const state = JSON.parse(JSON.stringify(JSON.parse(await readFile(join(root, 'src/server/app/src/test/contract/viewer.state.board.json'), 'utf8')).example).replaceAll('<repo>', REPO));
state.selection = null;
const focus = JSON.parse(await readFile(join(root, 'src/server/app/src/test/contract/viewer.state.focus.json'), 'utf8')).example.focus;
for (const g of state.board.groups) for (const c of g.cards) Object.assign(c, { widthDp: 360, heightDp: 780, imageUrl: `/shot.jpg?c=${c.index}`, treeUrl: `/tree.json?c=${c.index}` });
const FILE = state.board.file;
const CHOICE_ROOT = 'C:\\repo';
const CARD = `${CHOICE_ROOT}\\core\\ui\\src\\main\\kotlin\\demo\\ui\\DrinkCard.kt`;
const BADGES = `${REPO}/app/src/main/kotlin/demo/Badges.kt`;
// 그림(480×1040px = 360×780dp)의 트리. 체인은 레이아웃 노드에 붙는다 — Text 는 같은 자리의 Compose 안 노드(Text.kt)가 갖는다.
const node = (name, fileName, lineNumber, bounds, children = [], modifiers, origin) => ({ name, fileName, lineNumber, bounds, ...(modifiers && { modifiers }), ...(origin && { origin }), children });
const tree = { composeViewInfo: [node('PearlScreen', 'Cards.kt', 5, [0, 0, 480, 1040], [
  node('Title', 'Cards.kt', 20, [24, 8, 300, 40], [], undefined, 'library'),
  node('Text', 'Cards.kt', 12, [24, 120, 456, 180], [node('', 'Text.kt', 90, [24, 120, 456, 180], [], [{ name: 'padding', value: '16.dp' }, { name: 'background', value: '#0E6B4F', color: '#0E6B4FFF' }])], undefined, 'compose'),
  node('Label', 'Cards.kt', 14, [24, 200, 456, 230], [], undefined, 'project'),
  node('DrinkCard', 'DrinkCard.kt', 31, [24, 260, 240, 400]),
], [{ name: 'fillMaxSize', sizes: ['width', 'height'] }])] };
const projectFiles = { 'Cards.kt': [FILE], 'DrinkCard.kt': [CARD, `${CHOICE_ROOT}\\feature\\pearl\\src\\main\\kotlin\\demo\\pearl\\DrinkCard.kt`] };
let choice = { fileName: 'DrinkCard.kt', repoRoot: CHOICE_ROOT, candidates: projectFiles['DrinkCard.kt'] };
const previewFiles = previewFilesReply('layers', { ready: true, files: [
  { path: FILE, rel: 'app/src/main/kotlin/demo/Cards.kt', module: ':app', mtime: 0, functions: ['Card0', 'Card1'], previews: [{ fn: 'Card0', calls: ['Text', 'PearlScreen', 'Repeated'] }, { fn: 'Card1', calls: ['Text', 'PearlScreen', 'Repeated'] }], shots: null },
  { path: BADGES, rel: 'app/src/main/kotlin/demo/Badges.kt', module: ':app', mtime: 0, functions: ['BadgePreview'], previews: [{ fn: 'BadgePreview', calls: ['Label', 'PearlScreen', 'Repeated'] }], shots: null },
], composables: [{ name: 'PearlScreen', path: FILE, rel: 'app/src/main/kotlin/demo/Cards.kt', module: ':app' }, { name: 'Label', path: BADGES, rel: 'app/src/main/kotlin/demo/Badges.kt', module: ':lib' }] });

const streams = new Set();
const push = patch => {
  Object.assign(state, patch, { version: state.version + 1 });
  for (const r of streams) r.write(`data: ${JSON.stringify({ type: 'state', state })}\n\n`);
};
const calls = { point: [], cancel: 0, choose: [], exit: 0, open: [] };
const delays = new Map();          // 줄 → 응답을 늦출 ms
let failPoint = false;
let firstList;
let lists = 0;
const body = request => new Promise(ok => { let s = ''; request.on('data', d => s += d); request.on('end', () => ok(s ? JSON.parse(s) : {})); });
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const json = v => { response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(v)); };
  if (path === '/events') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write(`data: ${JSON.stringify({ type: 'state', state })}\n\n`);
    streams.add(response); request.on('close', () => streams.delete(response));
  } else if (path === '/preview-files.json') {
    if (++lists === 1) {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.flushHeaders();
      firstList = value => response.end(JSON.stringify(value));
    } else json(previewFiles);
  } else if (path === '/project-files.json') json({ files: projectFiles });
  else if (path === '/tree.json') json(tree);
  else if (path === '/shot.jpg') { response.setHeader('Content-Type', 'image/jpeg'); response.end(await readFile(join(root, 'tests/viewer/img/PearlListPreview.jpg'))); }
  else if (path === '/viewer/point') {
    const b = await body(request); calls.point.push(b);
    await new Promise(ok => setTimeout(ok, delays.get(b.line) || 0));
    if (failPoint) { response.writeHead(500).end('boom'); return; }
    if (b.fileName === 'DrinkCard.kt') {
      push({ choice: { ...choice, line: b.line } });
      json({ ok: false, needChoice: true });
    } else json({ ok: true, ref: `@${FILE}#L${b.line}`, file: FILE });
  } else if (path === '/viewer/choose') {
    const selection = await body(request);
    calls.choose.push(selection);
    const file = selection.path;
    push({ choice: null });
    json({ ok: true, ref: `@${file}#L31`, file });
  } else if (path === '/viewer/cancel') { calls.cancel++; push({ choice: null }); json({ ok: true }); }
  else if (path === '/viewer/open') { calls.open.push(await body(request)); json({ ok: true }); }
  else if (path === '/viewer/exit') { calls.exit++; json({ ok: true }); push({ screen: 'board', focus: null }); }
  else if (path.startsWith('/viewer/')) json({ ok: true });
  else {
    const file = resolve(root, 'build/plugin/viewer', '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(join(root, 'build/plugin/viewer') + sep)) { response.writeHead(404).end(); return; }
    try {
      const data = await readFile(file);
      response.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' })[extname(file)] || 'application/octet-stream');
      response.end(data);
    } catch { response.writeHead(404).end(); }
  }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser, checked = 0;
try {
  browser = await openChrome({
    diagnostics: `({errors:__errors,card:document.querySelector('.point-card')?.textContent,cap:document.querySelector('#strip').textContent,chooser:document.querySelector('#chooser').className})`,
  });
  const { send, evaluate, until } = browser;
  const check = async (expression, name) => { assert(await evaluate(expression), name); console.log(`통과 ${++checked}: ${name}`); };
  const mouse = async at => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 }); };
  const moveTo = at => send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
  const centerOf = selector => evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const click = async selector => mouse(await centerOf(selector));
  const stageAt = c => evaluate(`(()=>{const r=document.querySelectorAll('#cards [data-part=card] [data-part=stage]')[${c}].getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const all = tree.composeViewInfo[0].children;
  // 카드 c 의 그림에서 노드 줄 line 의 가운데
  const nodeAt = (c, line) => evaluate(`(()=>{const img=document.querySelectorAll('#cards [data-part=card] img')[${c}],r=img.getBoundingClientRect(),k=r.width/img.naturalWidth,n=${JSON.stringify(all)}.find(n=>n.lineNumber===${line}).bounds;return {x:r.x+(n[0]+n[2])/2*k,y:r.y+(n[1]+n[3])/2*k}})()`);
  const pointAt = async (c, line) => mouse(await nodeAt(c, line));
  const settledCopies = async () => {
    for (let last = -1; ; await pause(300)) { const now = await evaluate('__copied.length'); if (now === last) return now; last = now; }
  };
  const key = async k => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k }); };
  const pick = c => `document.querySelectorAll('#cards [data-part=card] .box.pick')[${c}]`;
  const card = `document.querySelector('.pc-float:not([data-leaving]) .point-card')`;
  const gone = `!document.querySelector('.pc-float')`;
  // 카드 층을 프레임마다 적는다 — 투명도 · 변형 · 걷히는 중인지. 카드가 없으면 null.
  const sample = () => evaluate(`window.__fl=[];(function f(){const e=document.querySelector('.pc-float'),c=e&&getComputedStyle(e);__fl.push(e?{o:+c.opacity,t:c.transform,l:e.hasAttribute('data-leaving'),n:document.querySelectorAll('.pc-float').length}:null);if(__fl.length<60)requestAnimationFrame(f)})()`);
  const frames = async () => { await until(`__fl.length>=60`); return evaluate(`__fl`); };
  const still = t => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)';
  const scaled = t => /^matrix\(0\.9/.test(t);
  // 걷히는 카드가 나타난 횟수 — 걷히는 길이 모두 같은 모션을 타는지 센다
  const leaves = `(document.__leaves??0)`;
  const head = `(${card}?.querySelector('.pc-name')?.textContent ?? '')`;
  const ref = `(${card}?.querySelector('.pc-ref')?.textContent ?? '')`;
  const capsuleQuiet = `!document.querySelector('#strip').hasAttribute('data-open') && document.querySelector('#strip').textContent.trim()===''`;

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Browser.grantPermissions', { origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  // 클립보드 막힘은 writeText 를 거절하게 바꿔 재현한다 — __block 만큼 거절하고, 넣은 것은 __copied 에 남긴다.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
    window.__block=0;window.__copied=[];const real=navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText=t=>{if(__block>0){__block--;return Promise.reject(new DOMException('blocked','NotAllowedError'))}return real(t).then(()=>{__copied.push(t)})};
    window.__picks=0;document.addEventListener('click',e=>{if(e.target.matches('#cards img'))__picks++},true);` });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `new MutationObserver(ms=>{for(const m of ms)if(m.target.hasAttribute?.('data-leaving'))document.__leaves=(document.__leaves??0)+1}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-leaving']});` });
  await send('Page.navigate', { url: origin + '/' });
  await until(`document.querySelectorAll('#cards [data-part=card] img').length===2 && [...document.querySelectorAll('#cards [data-part=card] img')].every(i=>i.complete&&i.naturalWidth&&!i.hidden)`);
  await evaluate(`document.fonts.ready`);
  await pause(300);
  // 트리는 마우스가 카드에 들어올 때 받는다 — 그 뒤 고를 수 있는 노드마다 구조 테두리가 선다
  for (const c of [0, 1]) await moveTo(await stageAt(c));
  await pause(300);
  await moveTo(await nodeAt(0, 12));
  await pause(200);
  await check(`(()=>{const m=document.querySelectorAll('#cards .marks')[0],h=document.querySelectorAll('#cards [data-part=card] .box:not(.pick)')[0];return m.classList.contains('over') && m.querySelectorAll('.ol').length===5 && h.classList.contains('on')})()`,
    '그림 위에 마우스가 있으면 고를 수 있는 노드마다 구조 테두리, 손 아래 노드에 옅은 바탕');

  // 1. 그림을 가리키면 꼬리표 없이 카드가 그림 밖 옆에 뜬다 — 흐려짐 · 확대에서 제자리로
  await sample();
  await pointAt(0, 12);
  await until(`${head}==='Text' && __copied.length>0`);
  assert.equal(lists, 1);
  await check(`!${card}.querySelector('.pc-jump')`, '목록을 기다리는 동안 가리키기 카드는 링크 없이 열린다');
  for (const response of streams) response.write(`data: ${JSON.stringify({ type: 'ui', event: { kind: 'previewFiles' } })}\n\n`);
  await until(`!!${card}?.querySelector('.pc-jump')`);
  firstList(previewFilesReply('layers', { ...previewFiles, ready: false, files: [] }));
  let fl = (await frames()).filter(Boolean);
  assert(fl.some(f => f.o > 0 && f.o < 1 && scaled(f.t)) && fl.at(-1).o === 1 && still(fl.at(-1).t), `카드 등장 ${JSON.stringify(fl)}`);
  console.log(`통과 ${++checked}: 카드는 옅고 작게 시작해 제자리 · 불투명으로 나타난다`);
  await check(`document.querySelector('.pc-float').dataset.side==='right' && getComputedStyle(document.querySelector('.pc-float')).transformOrigin.startsWith('0px 0px')`, '그림 오른쪽에 선 카드는 그림 쪽 위 모서리(왼쪽 위)에서 커진다');
  await check(`!document.querySelector('.tag') && ${ref}==='Cards.kt:12' && __copied.at(-1)==='@${FILE}#L12'`, '카드가 파일:라인을 말하고 멘션이 클립보드에 간다 — 꼬리표는 없다');
  await check(capsuleQuiet, '가리킨 결과는 캡슐에 뜨지 않는다');
  await check(`(()=>{const c=${card}.getBoundingClientRect(),i=document.querySelectorAll('#cards [data-part=card] img')[0].getBoundingClientRect();return c.left>=i.right+15 && Math.abs(c.top-i.top)<1 && !!${card}.closest('#boardView')})()`,
    '카드는 가리킨 그림 밖 오른쪽에, 위쪽을 그림 위쪽에 맞춰 선다');
  await check(`${card}.querySelector('.pc-chip.compose').textContent==='Compose' && !!${card}.querySelector('.pc-chip.compose svg') && ${card}.querySelector('.pc-dims').textContent==='324×45dp'`, '이름 옆 출처 칩(서버가 Compose 로 가리면 Compose 표지와 Compose)과 크기(dp)');
  await check(`[...${card}.querySelectorAll('.pc-mods li')].map(l=>l.querySelector('.pc-mod-name').textContent).join()==='padding,background' && !!${card}.querySelector('.pc-shape.padded') && !!${card}.querySelector('.pc-swatch')`,
    'Modifier 체인은 같은 자리의 레이아웃 노드에서 읽고, 여백이 있으면 크기 그림에 점선 상자');
  await check(`${card}.querySelector('.pc-id').dataset.tip.startsWith('@${FILE}#L12') && ${card}.querySelector('.pc-id').dataset.tip.includes('PearlScreen › Text')`, '카드 머리 툴팁에 멘션 전체와 조상 사슬');
  await check(`[...${card}.querySelectorAll('.pc-pick')].map(b=>b.textContent+(b.getAttribute('aria-current')?'*':'')).join()==='PearlScreen,Title,Text*,Label,DrinkCard'`,
    '트리는 조상 · 형제 · 가리킨 노드를 그림에서 고를 수 있는 노드로 잇는다(Compose 안 노드는 건너뛴다)');
  await check(`!${card}.querySelector('.pc-rescue') && ${card}.querySelector('.pc-jump').dataset.tip==='Go to Preview — Card1'`, '복사됐으면 글자 버튼이 없고, 지금 보는 Preview 를 뺀 점프가 머리에 선다');

  const row = name => `[...${card}.querySelectorAll('.pc-pick')].find(b=>b.textContent==='${name}')`;
  await mouse(await evaluate(`(()=>{const r=${row('Title')}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`));
  await until(`${head}==='Title' && __copied.at(-1)==='@${FILE}#L20'`);
  await check(`${card}.querySelector('.pc-chip.library').textContent==='Library' && !!${card}.querySelector('.pc-chip.library svg')`, '외부 라이브러리 컴포저블은 책 글리프와 Library 칩');

  assert.equal(calls.point.at(-1).origin, 'library');
  const before = calls.point.length;
  const label = `[...${card}.querySelectorAll('.pc-pick')].find(b=>b.textContent==='Label')`;
  await moveTo(await evaluate(`(()=>{const r=${label}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`));
  await pause(150);
  await check(`(()=>{const h=document.querySelectorAll('#cards [data-part=card] .box:not(.pick)')[0],img=document.querySelectorAll('#cards [data-part=card] img')[0],k=img.getBoundingClientRect().width/img.naturalWidth;return h.classList.contains('on') && Math.abs(parseFloat(h.style.translate.split(' ')[1])-200*k)<1 && document.querySelectorAll('#cards .marks')[0].classList.contains('peek')})()`,
    '트리 줄에 올리면 그 노드에 옅은 바탕(그림을 떠나 줄로 옮겨도 남는다)');
  await mouse(await evaluate(`(()=>{const r=${label}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`));
  await until(`${head}==='Label' && __copied.at(-1)==='@${FILE}#L14'`);
  assert.equal(calls.point.length, before + 1); assert.equal(calls.point.at(-1).line, 14); assert.equal(calls.point.at(-1).node, 'Label'); assert.equal(calls.point.at(-1).origin, 'project');
  console.log(`통과 ${++checked}: 트리 줄을 누르면 서버에 그 노드를 가리키고 멘션이 클립보드에 간다`);
  await check(`(()=>{const p=${pick(0)},img=document.querySelectorAll('#cards [data-part=card] img')[0],k=img.getBoundingClientRect().width/img.naturalWidth;return !p.hidden && Math.abs(parseFloat(p.style.translate.split(' ')[1])-200*k)<1})()`, '고른 박스도 그 노드로 옮긴다');
  await check(`document.activeElement===document.body || !document.activeElement.closest('.point-card')`, '마우스로 누른 카드 단추는 포커스를 쥐지 않는다');
  await check(`${card}.querySelector('.pc-chip').textContent===':lib' && ${card}.querySelector('.pc-jump').dataset.tip==='Go to Preview — BadgePreview'`, '프로젝트에 정의된 컴포저블은 정의 모듈 칩, 그 Preview 로 점프');

  await click('.pc-jump');
  await until(`!${card}`);
  for (const end = Date.now() + 3000; !calls.open.length && Date.now() < end;) await pause(50);
  assert.deepEqual(calls.open.at(-1), { file: BADGES, fn: 'BadgePreview' });
  console.log(`통과 ${++checked}: 다른 파일의 Preview 점프는 /viewer/open 에 파일과 함수를 보내고 카드를 걷는다`);

  await pointAt(0, 12);
  await until(`${head}==='Text' && !!${card}.querySelector('.pc-jump')`);
  const list = `${card}.querySelector('.pc-jump')?.getAttribute('aria-expanded')`;
  await evaluate(`${row('PearlScreen')}.click()`);
  await until(`${list}==='false'`);
  await evaluate(`${card}.querySelector('.pc-jump').click(); window.__list=${card}.querySelector('.pc-fold'); void 0`);
  await until(`__list.hasAttribute('data-open')`);
  await evaluate(`${row('PearlScreen')}.click()`);
  await check(`__list.isConnected && ${list}==='true' && !__list.inert`, '같은 요소를 다시 가리키면 목록을 유지한다');
  await evaluate(`${row('Text')}.click()`);
  await until(`${head}==='Text'`);
  await evaluate(`${row('PearlScreen')}.click()`);
  await check(`!__list.isConnected && ${list}==='false' && ${card}.querySelector('.pc-fold').inert`, '다른 줄을 거쳐 돌아오면 목록은 닫혀 있다');
  await evaluate(`${row('Text')}.click()`);
  await pause(450);
  const opened = calls.open.length;
  await click('.pc-jump');
  await until(`document.querySelector('#cards [data-part=card][data-cursor]')?.dataset.i==='1'`);
  assert.equal(calls.open.length, opened, '지금 탭이면 /viewer/open 을 보내지 않는다');
  await check(`!${card} && ${pick(0)}.hidden`, '같은 파일의 Preview 점프는 그 카드에 커서를 두고 카드 · 박스를 걷는다');

  push({ screen: 'focus', board: { ...state.board, focus: 1 }, focus: { ...focus, previewId: 'Card1', fn: 'Card1', imageUrl: '/shot.jpg?c=1', treeUrl: '/tree.json?c=1', streamUrl: '/shot.jpg?stream=1', pxPerDp: 480 / 360 } });
  await until(`!document.querySelector('#focusView').hidden && document.querySelector('#shot').naturalWidth===480`);
  await pause(800);
  const inFocus = await evaluate(`(()=>{const r=document.querySelector('#shot').getBoundingClientRect(),k=r.width/480;return {x:r.x+240*k,y:r.y+150*k}})()`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...inFocus, button: 'left', clickCount: 1, modifiers: 1 });
  await until(`${head}==='Text' && ${card}.querySelector('.pc-jump')?.dataset.tip==='Go to Preview — Card0'`);
  await evaluate(`${row('PearlScreen')}.click()`);
  await until(`${list}==='false'`);
  await evaluate(`${card}.querySelector('.pc-jump').click();window.__list=${card}.querySelector('.pc-fold');window.__before=document.querySelector('#shot').getBoundingClientRect();void 0`);
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...inFocus, modifiers: 2, deltaX: 0, deltaY: -35 });
  await until(`document.querySelector('#shot').getBoundingClientRect().width>__before.width`);
  await evaluate(`window.__top=document.querySelector('#shot').getBoundingClientRect().top`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ' });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...inFocus, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...inFocus, y: inFocus.y - 40, buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...inFocus, y: inFocus.y - 40, button: 'left' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ' });
  await until(`document.querySelector('#shot').getBoundingClientRect().top!==__top`);
  await check(`__list.isConnected && ${list}==='true' && ${head}==='PearlScreen'`, '한 장에서 확대하고 이동해도 같은 목록이 열려 있다');
  await evaluate(`${row('Text')}.click()`);
  await pause(450);
  await click('.pc-jump');
  await until(`!document.querySelector('#boardView').hidden && document.querySelector('#cards [data-part=card][data-cursor]')?.dataset.i==='0'`);
  assert.equal(calls.exit, 1, '한 장에서 같은 파일로 점프하면 나가기를 한 번 보낸다');
  assert.equal(calls.open.length, opened, '한 장에서도 지금 탭이면 /viewer/open 을 보내지 않는다');
  await check(`!${card}`, '한 장에서 같은 파일의 Preview 점프는 보드로 나가 그 카드에 커서를 두고 카드를 걷는다');
  push({ board: { ...state.board, focus: 0 } });
  await pause(2200);
  await moveTo(await stageAt(1)); await moveTo(await stageAt(0)); await pause(300);

  // 5. Esc · 닫기 · 빈 곳 · 새 그림이면 카드와 박스가 걷히고, 선택과 클립보드는 남는다
  await pointAt(0, 12);
  await until(`${head}==='Text'`);
  let pointed = calls.point.length, copied = await settledCopies();
  let left = await evaluate(leaves);
  await sample();
  await key('Escape');
  await until(`!${card}`);
  await check(`(()=>{const f=document.querySelector('.pc-float[data-leaving]');return !!f && f.inert && getComputedStyle(f).pointerEvents==='none' && f.getAttribute('aria-hidden')==='true'})()`, '걷히는 카드는 누름 · 포커스 · 읽기에서 빠진다');
  await check(`${pick(0)}.hidden && __copied.length===${copied}`, 'Esc 로 카드와 박스가 걷히고 클립보드는 그대로');
  fl = await frames();
  assert(fl.some(f => f?.l && f.o > 0 && f.o < 1 && scaled(f.t)) && fl.at(-1) === null, `카드 걷힘 ${JSON.stringify(fl)}`);
  console.log(`통과 ${++checked}: Esc 로 걷히는 카드는 흐려지고 작아진 뒤 빠진다`);
  assert.equal(calls.point.length, pointed, '걷어도 서버에 다시 보내지 않는다(선택은 남는다)');
  await until(gone);
  // 걷히는 중에 같은 그림을 다시 가리키면 그 카드가 그 자리에서 되살아난다
  await pointAt(0, 12); await until(`!!${card}`); await pause(300);
  await evaluate(`void (window.__card=document.querySelector('.pc-float'))`);
  await key('Escape');
  await pointAt(0, 14);
  await until(`${head}==='Label'`);
  await check(`document.querySelector('.pc-float')===__card && !__card.hasAttribute('data-leaving') && document.querySelectorAll('.pc-float').length===1`, '걷히는 중에 같은 그림을 다시 가리키면 그 카드가 되살아난다');
  await pause(300);
  left = await evaluate(leaves);
  await click('.pc-close'); await until(`!${card}`);
  await until(gone);
  await check(`${pick(0)}.hidden && ${leaves}===${left + 1}`, '닫기 버튼으로 걷힌다 — 같은 걷힘 모션');
  await pointAt(0, 12); await until(`!!${card}`);
  await mouse(await evaluate(`(()=>{const r=document.querySelector('#cards').getBoundingClientRect();return {x:r.right-4,y:r.bottom-4}})()`));
  await until(`!${card}`);
  await until(gone);
  await check(`${pick(0)}.hidden && ${leaves}===${left + 2}`, '빈 곳을 누르면 걷힌다 — 같은 걷힘 모션');
  await pointAt(0, 12); await until(`!!${card}`);
  push({ board: { ...state.board, groups: state.board.groups.map(g => ({ ...g, cards: g.cards.map(c => c.index === 0 ? { ...c, imageUrl: '/shot.jpg?c=0&v=2' } : c) })) } });
  await until(`!${card}`);
  await until(gone);
  await check(`${pick(0)}.hidden && ${leaves}===${left + 3}`, '그 카드에 새 그림(새 트리)이 오면 걷힌다 — 같은 걷힘 모션');
  // 숨은 화면에서 걷히면 전환이 돌지 않아도 카드가 남지 않는다
  await moveTo(await stageAt(0)); await pause(300);
  await pointAt(0, 12); await until(`!!${card}`); await pause(300);
  await evaluate(`void (document.getElementById('boardView').style.display='none')`);
  await key('Escape');
  await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
  await check(gone, '숨은 화면에서 걷힌 카드는 전환을 기다리지 않고 바로 빠진다');
  await evaluate(`document.getElementById('boardView').style.display=''`);

  // 6. 복사가 막히면 파일 줄 끝에 글자 버튼 — 실제로 누르면 복사된다. 누름은 아래 그림의 가리키기로 새지 않는다.
  await moveTo(await stageAt(0)); await pause(300);
  await evaluate(`__block=1`);
  await pointAt(0, 14);
  await until(`!!${card}?.querySelector('button.pc-rescue')`);
  await check(`${card}.querySelector('.pc-rescue').textContent==='Not copied · click to copy' && ${ref}==='Cards.kt:14'`, '복사가 막히면 파일 줄 끝에 "복사 안 됨 · 눌러서 복사"');
  await check(capsuleQuiet, '막혀도 캡슐은 조용하다');
  const picks = await evaluate(`__picks`);
  pointed = calls.point.length;
  await click('.point-card .pc-rescue');
  await until(`!${card}.querySelector('.pc-rescue') && __copied.at(-1)==='@${FILE}#L14'`);
  await check(`__picks===${picks}`, '글자 버튼을 누르면 복사되고 가리키기로 새지 않는다');
  assert.equal(calls.point.length, pointed, '글자 버튼이 서버에 가리키기를 보내지 않는다');
  await evaluate(`__block=2`);
  await pointAt(0, 20);
  await until(`!!${card}?.querySelector('button.pc-rescue')`);
  await click('.point-card .pc-rescue');
  await until(`${card}.querySelector('.pc-rescue.off')?.textContent==="Can't copy"`);
  console.log(`통과 ${++checked}: 다시 넣기도 막히면 "복사할 수 없음"으로 남는다`);

  // 7. 늦은 결과가 앞 카드를 덮지 않는다 — 앞 그림의 박스는 걷히고 카드는 뒤 그림 옆으로. 카드는 이웃 그림 위에 설 수 있어 오른쪽 그림을 먼저 누른다.
  await moveTo(await stageAt(1)); await pause(300);
  delays.set(12, 700);
  await pointAt(1, 12);
  await pause(80);
  await moveTo(await stageAt(0)); await pause(150);
  await pointAt(0, 14);
  await until(`${head}==='Label' && __copied.at(-1)==='@${FILE}#L14'`);
  await check(`document.querySelectorAll('.pc-float').length===1 && !document.querySelector('.pc-float[data-leaving]')`, '다른 그림을 가리키면 옛 카드는 바로 빠지고 카드는 한 장이다');
  await pause(900);
  await check(`${pick(1)}.hidden && !${pick(0)}.hidden && ${head}==='Label' && __copied.at(-1)==='@${FILE}#L14' && (()=>{const c=${card}.getBoundingClientRect(),i=document.querySelectorAll('#cards [data-part=card] img')[0].getBoundingClientRect();return c.left>i.right && Math.abs(c.top-i.top)<1})()`,
    '늦게 온 앞 결과가 뒤 카드 · 클립보드를 덮지 않고 앞 그림의 박스는 걷힌다');
  delays.clear();

  // 8. 후보 고르기 — 카드 머리 바로 아래 팝오버. 빈 곳을 눌러도 Esc 로 취소된다(카드보다 먼저).
  await pointAt(0, 31);
  await until(`document.querySelector('#chooser').classList.contains('on')`);
  await pause(300);
  const g = await evaluate(`(()=>{const t=${card}.querySelector('.pc-head').getBoundingClientRect(),c=document.querySelector('#chooser').getBoundingClientRect(),W=document.documentElement.clientWidth;return {t:{l:t.left,b:t.bottom},c:{l:c.left,t:c.top,r:c.right,w:c.width},W}})()`);
  assert(Math.abs(g.c.t - g.t.b - 8) <= 1 && Math.abs(g.c.l - Math.min(g.t.l, g.W - g.c.w - 16)) < 1 && g.c.r <= g.W - 16, `후보 고르기 자리 ${JSON.stringify(g)}`);
  console.log(`통과 ${++checked}: 후보 고르기는 카드 머리 아래 8px 에 붙고 창 안에 든다`);
  await check(`document.querySelector('#chooser').parentElement===document.body && document.querySelectorAll('#chooser .opt').length===2 && document.querySelector('#chooser .opt').textContent==='core/ui/…/DrinkCard.kt'`, '후보는 저장소 기준으로 접어 보인다');
  await check(capsuleQuiet, '후보를 고르는 동안 캡슐은 조용하다');
  await click('#chooser h2');
  await key('Escape');
  await until(`!document.querySelector('#chooser').classList.contains('on')`);
  assert.equal(calls.cancel, 1, 'Esc 가 서버에 취소를 보낸다');
  await check(`!!${card}`, '팝오버 빈 곳을 누른 뒤의 Esc 는 후보 고르기만 취소하고 카드는 남는다');
  const hit = await evaluate(`(()=>{const c=document.querySelector('#chooser').getBoundingClientRect();const e=document.elementFromPoint(c.left+c.width/2,c.top+c.height/2);return !document.querySelector('#chooser').contains(e)})()`);
  assert(hit, '흐려지는 팝오버가 누름을 가로채지 않는다'); console.log(`통과 ${++checked}: 흐려지는 팝오버가 누름을 가로채지 않는다`);

  await pointAt(0, 31);
  await until(`!!document.querySelector('#chooser.on')`);
  await evaluate(`window.__back=document.querySelector('#rail [role=tab][aria-selected=true] button');__back.focus();${card}.querySelector('.pc-close').focus();document.querySelector('#chooser .cancel').focus()`);
  await check(`document.activeElement.matches('#chooser .cancel')`, '키보드 취소 전에 후보 창 안에 포커스가 있다');
  await key('Escape');
  await until(`!document.querySelector('#chooser.on')`);
  await check(`document.activeElement===${card}.querySelector('.pc-close')`, '후보 창에서 Esc를 누르면 카드의 이전 버튼으로 돌아온다');
  await pause(250);
  await mouse(await evaluate(`(()=>{const r=${row('Label')}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`));
  await until(`${head}==='Label'`);
  await check(`document.activeElement===${card}.querySelector('.pc-close')`, '트리에서 다른 줄을 클릭해도 닫기 버튼의 포커스는 유지된다');
  await key('Escape');
  await until(gone);
  await check(`__back!==document.body && document.activeElement===__back`, '카드에서 Esc를 누르면 카드에 들어오기 전 위치로 돌아온다');

  // 9. 후보를 실제로 누르면 복사되고 카드가 그 경로를 말한다
  await pointAt(0, 31);
  await until(`document.querySelector('#chooser').classList.contains('on')`);
  await pause(300);
  await click('#chooser .opt');
  const mention = JSON.stringify(`@${CARD}#L31`);
  await until(`__copied.at(-1)===${mention}`);
  assert.deepEqual(calls.choose, [{ path: CARD }], '선택한 파일은 원래 경로로 보낸다');
  await check(`${head}==='DrinkCard' && ${ref}==='DrinkCard.kt:31' && ${card}.querySelector('.pc-id').dataset.tip.startsWith(${mention})`, '후보를 고르면 카드가 고른 경로의 멘션을 말한다');
  await until(`!document.querySelector('#chooser').classList.contains('on')`);

  const windowsChoice = choice;
  choice = { fileName: 'A\\B.kt', repoRoot: REPO, candidates: ['/repo/core/src/A\\B.kt', '/repo/app/src/A\\B.kt'] };
  await pointAt(0, 31);
  await until(`!!document.querySelector('#chooser.on')`);
  await pause(300);
  assert.equal(await evaluate(`document.querySelector('#chooser .opt').textContent`), 'core/…/A\\B.kt');
  await click('#chooser .opt');
  await until(`!document.querySelector('#chooser.on')`);
  assert.equal(calls.choose.at(-1).path, '/repo/core/src/A\\B.kt');
  await until(`__copied.at(-1)===${JSON.stringify('@/repo/core/src/A\\B.kt#L31')}`);
  assert.equal(await evaluate(ref), 'A\\B.kt:31', 'POSIX 파일명의 역슬래시는 그대로 보인다');
  choice = windowsChoice;

  // 10. 오류는 캡슐이 말하고 카드도 성공인 척하지 않는다
  failPoint = true;
  await pointAt(0, 12);
  await until(`document.querySelector('#strip').hasAttribute('data-open')`);
  await check(`document.querySelector('#strip').textContent.includes('Pointing failed') && ${card}.querySelector('.pc-msg').textContent.startsWith('Pointing failed') && !${card}.querySelector('.pc-ref')`, '가리키기 오류는 캡슐이 알리고, 카드도 성공인 척하지 않는다');
  failPoint = false;

  // 11. 움직임 줄이기 — 고른 박스 · 팝오버가 뜨는 동안 프레임마다 이동 · 확대가 없고, 카드 높이는 바로 바뀐다
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await pause(500);                  // 닫힌 팝오버가 옛 설정의 축소에서 새 설정으로 옮겨 가는 전환이 끝나기를 기다린다
  await evaluate(`window.__frames=[];(function f(){const id=m=>m==='none'||m==='matrix(1, 0, 0, 1, 0, 0)';const b=document.querySelector('.box.pick:not([hidden])'),c=document.querySelector('#chooser');
    const v=[getComputedStyle(c).transform,b?getComputedStyle(b).transform:'none'];__frames.push(v.every(id)||v.join('|'));if(__frames.length<90)requestAnimationFrame(f)})()`);
  await pointAt(0, 31);
  await until(`document.querySelector('#chooser').classList.contains('on')`);
  await until(`__frames.length>=90`);
  const moved = await evaluate(`__frames.filter(f=>f!==true)`);
  assert.deepEqual(moved, [], '움직임 줄이기에서 고른 박스 · 팝오버는 프레임마다 제자리');
  console.log(`통과 ${++checked}: 움직임 줄이기에서 고른 박스 · 팝오버는 프레임마다 제자리`);
  await check(`getComputedStyle(document.querySelector('.pc-float .point-card')).transitionDuration==='0s'`, '움직임 줄이기에서 카드 높이는 감쇠 곡선 없이 바로 바뀐다');
  await key('Escape');
  await until(`!document.querySelector('#chooser').classList.contains('on')`);
  await pause(300);
  await sample();
  await key('Escape');
  await until(gone);
  fl = (await frames()).filter(Boolean);
  assert(fl.length && fl.every(f => still(f.t)) && fl.some(f => f.l && f.o > 0 && f.o < 1), `움직임 줄이기 걷힘 ${JSON.stringify(fl)}`);
  console.log(`통과 ${++checked}: 움직임 줄이기에서 카드는 크기 변화 없이 흐려지기만 하며 걷힌다`);
  await sample();
  await pointAt(0, 12);
  await until(`!!${card}`);
  fl = (await frames()).filter(Boolean);
  assert(fl.every(f => still(f.t)) && fl.some(f => f.o > 0 && f.o < 1) && fl.at(-1).o === 1, `움직임 줄이기 등장 ${JSON.stringify(fl)}`);
  console.log(`통과 ${++checked}: 움직임 줄이기에서 카드는 크기 변화 없이 짙어지기만 하며 나타난다`);
  await key('Escape');
  await until(`!${card}`);
  await check(`document.querySelector('#galleryView').hidden && document.querySelector('#boardView').hidden===false`, '보드의 Esc 는 가리킨 카드를 먼저 걷는다');
  await key('Escape');
  await until(`document.querySelector('#galleryView').hidden===false`);
  console.log(`통과 ${++checked}: 걷을 것이 없으면 보드의 Esc 가 갤러리로`);
  const capRoom = ['--space-20', '--control-xlarge', '--space-16'].map(token => `parseFloat(${tokenValue('width', token)})`).join('+');
  await check(`getComputedStyle(document.documentElement).getPropertyValue('--cap-room')===(${capRoom})+'px'`, '캡슐 자리(토큰의 합)가 px 로 풀려 읽힌다');
  await evaluate(`document.querySelector('#rail [role=tab][aria-selected=true]').click()`);
  await until(`!document.querySelector('#boardView').hidden`);
  await pointAt(0, 31);
  await until(`!!${card} && document.querySelector('#chooser').classList.contains('on')`);
  await evaluate(`dispatchEvent(new PageTransitionEvent('pagehide'))`);
  await check(`${gone} && !document.querySelector('#chooser')`, '해제할 때 가리킨 카드와 파일 선택 창을 함께 걷는다');
  await evaluate(`new Promise(ok => requestAnimationFrame(() => ok(true)))`);
  await check(`__errors.length===0`, '브라우저 오류 없음');
  await send('Emulation.setEmulatedMedia', { features: [] });
  state.choice = null;
  for (const name of Object.keys(projectFiles)) delete projectFiles[name];
  all.push(node('Repeated', 'Cards.kt', 37, [20, 460, 200, 520]), node('Repeated', 'Cards.kt', 37, [220, 460, 420, 520]));
  await send('Page.navigate', { url: origin + '/?noIndex' });
  await until(`location.search==='?noIndex' && document.querySelectorAll('#cards [data-part=card] img').length===2 && [...document.querySelectorAll('#cards [data-part=card] img')].every(i=>i.complete&&i.naturalWidth&&!i.hidden)`);
  await pause(350);
  const first = await nodeAt(0, 37);
  await moveTo(first);
  await mouse(first);
  await until(`${head}==='Repeated' && ${list}==='false'`);
  await check(`!${card}.querySelector('.pc-tree')`, '프로젝트 파일 색인이 없으면 트리를 표시하지 않는다');
  await evaluate(`${card}.querySelector('.pc-jump').click()`);
  await until(`${list}==='true'`);
  await until(`getComputedStyle(${card}.querySelector('.pc-fold')).opacity==='1'`);
  await evaluate(`window.__fold=${card}.querySelector('.pc-fold');window.__closing=false;__fold.addEventListener('transitionrun',e=>{if(e.propertyName==='grid-template-rows' && __fold.inert)__closing=true})`);
  const second = { ...first, x: first.x + await evaluate(`document.querySelector('#cards [data-part=card] img').getBoundingClientRect().width*210/480`) };
  await mouse(second);
  await until(`${list}==='false'`);
  await until(`__closing`);
  await check(`__fold===${card}.querySelector('.pc-fold') && ${head}==='Repeated' && ${card}.querySelector('.pc-fold').inert`, '트리가 없어도 같은 줄에서 그린 다른 요소는 목록을 공유하지 않는다');
  await evaluate(`${card}.querySelector('.pc-jump').click()`);
  await until(`${list}==='true'`);
  await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 780, deviceScaleFactor: 1, mobile: false });
  await until(`(()=>{const r=${card}?.getBoundingClientRect();return r && r.left>=0 && r.right<=innerWidth && r.width>0})()`);
  await check(`${list}==='true' && ${head}==='Repeated'`, '좁은 창으로 바꿔도 목록은 열린 채 창 안에 놓인다');
  await key('Escape');
  await until(gone);
  await check(`__errors.length===0`, '색인 없는 상태로 다시 들어가도 브라우저 오류 없음');
  console.log(`완료: ${checked}개 검사`);
} finally {
  await browser?.close();
  for (const r of streams) r.end();
  server.closeAllConnections();
  await new Promise(ok => server.close(ok));
}
