import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, pause, tokenValue } from './browser.mjs';
import { previewFilesReply } from './preview-files-contract.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const board = JSON.parse(await readFile(join(root, 'src/server/app/src/test/contract/viewer.state.board.json'), 'utf8')).example;
board.selection = null;
const repo = board.header.repo;
const files = Array.from({ length: 40 }, (_, i) => ({
  path: `${repo}/feature/f${i}/src/main/kotlin/com/example/app/feature/f${i}/Screen${i}.kt`,
  rel: `feature/f${i}/src/main/kotlin/com/example/app/feature/f${i}/Screen${i}.kt`,
  module: `:feature:f${i}:impl`, mtime: 1_800_000_000_000 - i * 60_000, functions: [`Screen${i}Preview`],
  previews: [{ fn: `Screen${i}Preview`, calls: [] }], shots: null,
}));
const FAILED = files[1].path;
const BROKEN = files[9].path;
let version = board.version + 1;
const tabOf = path => ({ ...board.tabs[0], key: path, name: path.split('/').pop().replace('.kt', ''), title: path, active: true });
const boardOf = path => ({ ...board, version: version++, screen: 'board', tabs: [tabOf(path)], board: { ...board.board, file: path } });
let current = { ...board, version: version++, screen: 'empty', tabs: [], board: null, focus: null };
const asked = [], opened = [], sheetAsked = [];
const WIDE = files[4].path;
let inFlight = 0, delay = 120, brokenImage = null, slowImage = null, serverDown = true, filesReady = true, filesAsked = 0;
const { promise: firstCards, resolve: answerCards } = Promise.withResolvers();
const lastImage = Promise.withResolvers();
const failedIndex = JSON.parse(await readFile(join(root, 'src/server/app/src/test/contract/preview-files.failed.json'), 'utf8')).example;
let initialList = 'pending';
const filesReply = () => previewFilesReply('gallery', { ready: filesReady, files: filesReady ? files : [], composables: [] });
filesReply();
const streams = new Set();
const notifyShots = () => { for (const r of streams) r.write(`data: ${JSON.stringify({ type: 'ui', event: { kind: 'galleryShots' } })}\n\n`); };
const notifyFiles = () => { for (const r of streams) r.write(`data: ${JSON.stringify({ type: 'ui', event: { kind: 'previewFiles' } })}\n\n`); };
const push = s => { current = s; for (const r of streams) r.write(`data: ${JSON.stringify({ type: 'state', state: s })}\n\n`); };

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const path = url.pathname;
  if (path === '/events') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write(`data: ${JSON.stringify({ type: 'state', state: current })}\n\n`);
    streams.add(response); request.on('close', () => streams.delete(response));
  } else if (path === '/gallery/card') {
    const file = url.searchParams.get('file');
    asked.push(file);
    ++inFlight;
    await firstCards;
    await new Promise(r => setTimeout(r, delay));
    inFlight--;
    const image = file === WIDE ? { url: '/prevue.svg', w: 650, h: 300 } : { url: '/prevue.svg', w: 300, h: 650 };
    const first = { i: 0, name: 'Screen0Preview', variant: null, image: file === brokenImage ? { ...image, url: `/gone.png?n=${asked.length}` } : file === slowImage ? { ...image, url: `/slow.svg?n=${asked.length}` } : image };
    if (file === BROKEN && serverDown) { response.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: false, error: 'boom' })); return; }
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(file === FAILED ? { sheets: 1, front: [], failure: null }
      : file === files[0].path || file === WIDE ? { sheets: 4, front: [first, { i: 1, name: 'Screen0DarkPreview', variant: null, image }, { i: 3, name: 'Screen0Preview', variant: 'Long', image }], failure: null }
      : { sheets: 1, front: [first], failure: null }));
  } else if (path === '/gallery/sheet') {
    sheetAsked.push(url.searchParams.get('file'));
    response.writeHead(404).end();
  } else if (path === '/viewer/open' && request.method === 'POST') {
    let body = ''; for await (const c of request) body += c;
    const { file } = JSON.parse(body);
    opened.push(file);
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ ok: true }));
    push(boardOf(file));
  } else if (path === '/preview-files.json' || path === '/project-files.json') {
    if (path === '/preview-files.json') {
      filesAsked++;
      if (initialList === 'offline') return response.writeHead(503).end(JSON.stringify({ ok: false }));
      if (initialList === 'failed') return response.writeHead(200).end(JSON.stringify(failedIndex));
      if (initialList) return response.writeHead(200).end(JSON.stringify(previewFilesReply('gallery', {
        ready: initialList === 'empty', files: [], composables: [],
      })));
    }
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(path === '/preview-files.json' ? filesReply() : { files: {} }));
  } else if (path.startsWith('/viewer/')) {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ ok: true }));
  } else {
    if (url.searchParams.has('lastImage')) await lastImage.promise;
    if (path === '/slow.svg') await new Promise(r => setTimeout(r, 900));
    const file = resolve(root, 'build/plugin/viewer', '.' + (path === '/' ? '/index.html' : path === '/slow.svg' ? '/prevue.svg' : path));
    if (!file.startsWith(join(root, 'build/plugin/viewer') + '/')) { response.writeHead(404).end(); return; }
    try {
      const body = await readFile(file);
      response.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' })[extname(file)] || 'application/octet-stream');
      response.end(body);
    } catch { response.writeHead(404).end(); }
  }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
let browser, checked = 0;
try {
  browser = await openChrome({
    diagnostics: `({errors:__errors,gallery:document.querySelector('#galleryView').hidden,board:document.querySelector('#boardView').hidden})`,
  });
  const { send, evaluate } = browser;
  const until = expression => browser.until(`!!(${expression})`);
  const check = async (expression, name) => { assert(await evaluate(`!!(${expression})`), name); console.log(`통과 ${++checked}: ${name}`); };
  const ok = (value, name) => { assert(value, name); console.log(`통과 ${++checked}: ${name}`); };
  const click = async selector => {
    const p = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 });
  };
  const key = async (key, code = key) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code }); };
  const visible = `[...document.querySelectorAll('#galleryView [data-gallery=slot]')].filter(el=>{const r=el.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight}).map(el=>el.dataset.path)`;

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));` });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });

  await until(`document.querySelector('#galleryView')?.hidden===false && document.querySelector('#galleryView [data-gallery=note]')`);
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'k', code: 'KeyK', modifiers: 4 });
  const bothSay = async (text, reason) => {
    await until(`document.querySelector('#galleryView [data-gallery=note]')?.textContent===${JSON.stringify(text)}
      && document.querySelector('#qoIn')?.textContent===${JSON.stringify(text)}`);
    await check(`!document.querySelector('#qoIn [role=option], #galleryView [data-gallery=card]')`, reason);
  };
  await bothSay('Finding Preview files…', '첫 색인 중에는 갤러리와 빠른 열기가 함께 기다린다');
  initialList = 'failed';
  notifyFiles();
  await bothSay('Could not index Preview files', '첫 색인 실패를 두 화면에 알린다');
  await check(`!document.querySelector('#railAll .rail-all-n')`, '첫 색인 실패를 0건으로 세지 않는다');
  await send('Input.insertText', { text: 'Screen' });
  await key('Enter');
  await check(`document.querySelector('#qoIn').textContent==='Could not index Preview files' && !document.querySelector('#qoSheet').hidden`, '검색 중에도 실패를 표시하고 파일을 열지 않는다');
  initialList = 'offline';
  notifyFiles();
  await bothSay('Could not load the Preview file list', 'HTTP 오류는 색인 실패와 구별한다');
  await key('Escape');
  initialList = 'empty';
  notifyFiles();
  await bothSay('No Preview files in this app can be opened', '성공한 빈 목록은 두 화면에서 실패를 걷는다');
  initialList = null;
  notifyFiles();
  await until(`document.querySelector('#qoIn [role=option]')`);
  await key('Escape');
  await until(`document.querySelector('#qoSheet').hidden`);
  await until(`document.querySelector('#galleryView')?.hidden===false && document.querySelectorAll('#galleryView [data-gallery=card]').length===${files.length}`);
  await check(`document.querySelector('#boardView').hidden && !document.querySelector('#startView')`, '탭 0개면 갤러리가 시작 화면');
  await check(`document.querySelector('#railAll').classList.contains('on') && document.querySelector('#railAll').getAttribute('aria-current')==='page'`, '갤러리에 있는 동안 레일 「모든 Preview」가 고른 줄');
  {
    const alpha = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 0; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? +p[3] : 1; };
    const shadeOf = async selector => {
      const s = await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}),s=getComputedStyle(el);return {hover:el.matches(':hover'),bg:s.backgroundColor,shadow:s.boxShadow}})()`);
      const first = v => (v.match(/rgba?\([^)]+\)/g) || []).slice(0, 1);
      const layers = [s.bg, ...(s.shadow.includes('inset') ? first(s.shadow) : [])];
      return { hover: s.hover, bg: s.bg, a: 1 - layers.reduce((k, c) => k * (1 - alpha(c)), 1) };
    };
    const settled = (selector, hovered) => until(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});return el.matches(':hover')===${hovered} && el.getAnimations().length===0})()`);
    const near = (a, b) => Math.abs(a - b) < 0.01;
    const sel = '#railAll.on';
    const at = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for (const scheme of ['light', 'dark']) {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
      await settled(sel, false);
      const rest = await shadeOf(sel);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
      await settled(sel, true);
      const hovered = await shadeOf(sel);
      const base = alpha(await evaluate(tokenValue('background-color', '--primary-container')));
      const hoverToken = alpha(await evaluate(tokenValue('background-color', '--state-hover')));
      const expected = 1 - (1 - base) * (1 - hoverToken);
      ok(hovered.hover && !rest.hover && near(rest.a, base) && near(hovered.a, expected) && hovered.a > rest.a && hovered.bg === rest.bg,
        `고른 「All Previews」 호버 겹(${scheme}): rest=${rest.a.toFixed(3)} hover=${hovered.a.toFixed(3)}`);
    }
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    await settled(sel, false);
  }
  await check(`[...document.querySelectorAll('#galleryView [data-gallery=file]')].map(el=>el.dataset.tip||el.textContent).slice(0,3).join()==='Screen0,Screen1,Screen2'`, '최근 바뀐 순, .kt 를 뗀 이름');
  await check(`document.querySelectorAll('#galleryView [data-gallery=group]').length===1 && document.querySelector('#galleryView [data-gallery=groupTitle]').textContent==='Other${files.length}'`, '한 장짜리 패키지는 「Other」 구획 하나에 모이고 제목에 파일 수');
  await check(`document.querySelector('#galleryView [data-gallery=place]').textContent==='feature/f0 f0' && document.querySelector('#galleryView [data-gallery=package]').textContent==='f0' && document.querySelector('#galleryView [data-gallery=module]').textContent==='feature/f0'`, 'Other 구획 카드의 위치 줄은 impl 을 뗀 모듈 + 공통 머리를 뗀 패키지');
  await check(`!document.querySelector('#galleryView [data-gallery=names]')`, '모듈 칩 · 폴더 줄이 없고, 이름과 같은 프리뷰 이름뿐인 카드는 둘째 줄이 없다');
  await check(`(()=>{const g=getComputedStyle(document.querySelector('#galleryView [data-gallery=grid]'));return g.gridTemplateColumns.split(' ').length<=4&&g.columnGap==='16px'&&g.rowGap==='24px'})()`, '격자는 최대 4열 · 사이 16 · 줄 사이 24');
  await check(`document.querySelector('#railAll .rail-all-n')?.textContent==='${files.length}'`, '레일 「모든 Preview」 옆 숫자는 파일 수');
  await check(`document.querySelectorAll('#galleryView [data-gallery=card][data-state="loading"] [data-gallery=cover][data-veil="wait"]').length>0 && !document.querySelector('#galleryView [data-gallery=card][data-state="loading"] [data-gallery=stack]') && !document.querySelector('#galleryView .gveil')`, '그림이 오기 전에는 판 없이 타일이 기다린다');
  await check(`getComputedStyle(document.querySelector('#galleryView [data-gallery=cover][data-veil="wait"]'),'::before').animationName==='gcard-breathe'`, '기다리는 타일은 숨쉰다');
  await check(`[...document.querySelectorAll('#galleryView [data-gallery=slot]')].filter(el=>{const r=el.getBoundingClientRect();return r.top>innerHeight}).every(el=>!el.querySelector('[data-veil]'))`, '화면 밖 카드는 숨쉬지 않는다');
  answerCards();

  const shown = await evaluate(visible);
  await until(`(${visible}).every(p=>document.querySelector('#galleryView [data-gallery=slot][data-path="'+CSS.escape(p)+'"] [data-gallery=card]').dataset.state!=='loading')`);
  await pause(400);
  ok(asked.length > 0 && asked.every(p => shown.includes(p)), '화면에 든 카드만 묻는다');
  ok(asked.length < files.length, '화면 밖 카드는 묻지 않는다');
  ok(asked.join() === shown.filter(p => asked.includes(p)).join(), '격자 순서로 묻는다');
  await check(`document.querySelector('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=card]').dataset.state==='done' && document.querySelector('#galleryView [data-gallery=slot]:nth-child(1) img')`, '완료 카드는 그림');
  await until(`!document.querySelector('#galleryView [data-veil]')`);
  ok(true, '그림이 오면 타일이 숨쉬기를 멈추고 그림이 맺힌다');
  await check(`document.querySelector('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=count]')?.textContent==='4 previews' && !document.querySelector('#galleryView [data-gallery=slot]:nth-child(3) [data-gallery=count]')`, '두 장 이상일 때만 이름 뒤에 장 수');
  await check(`!document.querySelector('#galleryView [data-gallery=cover] [data-gallery=count], #galleryView [data-gallery=cover] [data-gallery=stale]')`, '그림 위에 배지가 없다');
  await check(`document.querySelectorAll('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=ghost] img').length===2 && document.querySelectorAll('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=ghost]').length===2`, '카드는 그려진 앞 세 장을 함께 받아 호버 뒤 판에 둔다');
  await check(`document.querySelector('#galleryView [data-gallery=slot]:nth-child(2) [data-gallery=card]').dataset.state==='failed' && document.querySelector('#galleryView [data-gallery=slot]:nth-child(2) [data-gallery=fail] svg') && document.querySelector('#galleryView [data-gallery=slot]:nth-child(2) [data-gallery=failTitle]').textContent==="Couldn't draw" && !document.querySelector('#galleryView [data-gallery=slot]:nth-child(2) [data-gallery=failWhy]')`, '그리지 못한 카드는 타일 위 아이콘과 문구, 이유가 없으면 이유 줄이 없다');
  const wide = '#galleryView [data-gallery=slot]:nth-child(5)';
  await until(`document.querySelector('${wide} [data-gallery=stack]')?.dataset.o==='wide' && document.querySelector('${wide} [data-gallery=shot] img')?.complete`);
  await check(`(()=>{const c=document.querySelector('${wide} [data-gallery=cover]').getBoundingClientRect(),s=document.querySelector('${wide} [data-gallery=stack]').getBoundingClientRect();return s.top-c.top>1&&Math.abs((s.top-c.top)-(c.bottom-s.bottom))<1.5})()`, '가로 그림은 그림 칸 한가운데');
  await check(`(()=>{const st=getComputedStyle(document.querySelector('${wide} [data-gallery=shot]'));return parseFloat(st.borderBottomLeftRadius)>0&&parseFloat(st.borderBottomRightRadius)>0&&parseFloat(st.borderTopLeftRadius)>0})()`, '가로 그림은 네 모서리가 둥글다');
  const ghostsOf = sel => `[...document.querySelectorAll('${sel} [data-gallery=ghost]')].map(g=>{const m=new DOMMatrix(getComputedStyle(g).transform);return {g:g.dataset.g,deg:Math.atan2(m.b,m.a)*180/Math.PI}})`;
  const hover = async sel => {
    await evaluate(`document.querySelector('${sel}').scrollIntoView({block:'center'})`);
    const p = await evaluate(`(()=>{const r=document.querySelector('${sel} [data-gallery=cover]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p });
    await pause(600);
  };
  await hover(wide);
  const wideGhosts = await evaluate(ghostsOf(wide));
  const tilted = ghosts => ghosts.length === 2 && ghosts.every(x => Math.abs(Math.abs(x.deg) - 2) < .1) && ghosts.find(x => x.g === 'l').deg < 0;
  ok(tilted(wideGhosts), `가로 그림 호버 — 뒤 그림은 세로와 같이 ±2° ${JSON.stringify(wideGhosts)}`);
  const tall = '#galleryView [data-gallery=slot]:nth-child(1)';
  await hover(tall);
  const tallGhosts = await evaluate(ghostsOf(tall));
  ok(tilted(tallGhosts), `세로 그림 호버 — 뒤 그림은 ±2° ${JSON.stringify(tallGhosts)}`);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await hover(tall);
  const stillGhosts = await evaluate(ghostsOf(tall));
  ok(stillGhosts.length === 2 && stillGhosts.every(x => x.deg === 0), `움직임 줄이기에서는 호버해도 뒤 그림이 기울지 않는다 ${JSON.stringify(stillGhosts)}`);
  await send('Emulation.setEmulatedMedia', { features: [] });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  await evaluate(`scrollTo(0, 0)`);
  const before = asked.length;
  await evaluate(`scrollTo(0, document.documentElement.scrollHeight)`);
  await until(`(${visible}).every(p=>document.querySelector('#galleryView [data-gallery=slot][data-path="'+CSS.escape(p)+'"] [data-gallery=card]').dataset.state!=='loading')`);
  const bottom = await evaluate(visible);
  ok(asked.slice(before).every(p => bottom.includes(p)) && asked.length > before, '스크롤해 든 카드를 묻는다');
  ok(new Set(asked).size === asked.length, '한 번 물은 카드는 다시 묻지 않는다');
  await evaluate(`scrollTo(0, 0)`);
  await pause(300);

  const count0 = () => asked.filter(x => x === files[0].path).length;
  const sheetUp = `document.querySelector('[data-sheet=panel]')?.style.visibility!=='hidden' && !!document.querySelector('[data-sheet=panel]')`;
  const sheetGone = `!document.querySelector('[data-sheet=layer]')`;
  const sheetReady = `!!document.querySelector('[data-sheet=panel][data-ready]')`;
  const watchFrames = (slot = '#galleryView [data-gallery=slot]:nth-child(1)') => `(()=>{window.__out=[];window.__frames=0;let seen=false;const f=()=>{const c=document.querySelector('${slot} [data-gallery=card]'),L=document.querySelector('[data-sheet=layer]'),up=!!L&&L.style.visibility!=='hidden',vis=getComputedStyle(c).visibility==='visible';if(up)seen=true;if(up&&vis)__out.push('both '+__frames);const s=document.querySelector('[data-sheet=panel]');if(up&&s&&!s.dataset.ready&&(!s.querySelector('[data-sheet=body]').inert||s.contains(document.activeElement)))__out.push('early '+__frames);if(seen&&!up&&!vis)__out.push('none '+__frames);__frames++;if(__frames<90)requestAnimationFrame(f)};requestAnimationFrame(f)})()`;
  const openedBefore = opened.length;
  await evaluate(watchFrames());
  await click('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=open]');
  await until(sheetUp);
  await until(sheetReady);
  await check(`document.querySelector('#galleryView').hidden===false && document.querySelector('dialog[data-sheet=layer]:modal')?.getAttribute('aria-label')==='Screen0'`, '카드를 누르면 그 자리에서 시트가 뜬다');
  ok(opened.length === openedBefore, '시트를 여는 것만으로는 파일을 열지 않는다');
  await check(`getComputedStyle(document.documentElement).overflow==='hidden' && document.documentElement.style.scrollbarGutter==='stable'`, '시트가 열린 동안 뒤 스크롤을 잠근다');
  await check(`document.activeElement?.dataset.sheet==='go'`, '포커스는 「보드에서 보기」');
  await check(`getComputedStyle(document.activeElement).outlineStyle==='none'`, '마우스로 열면 「보드에서 보기」에 포커스 테가 없다');
  await check(`document.querySelector('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=card]').style.visibility==='hidden'`, '시트가 뜬 동안 카드 자리는 비운다');
  await until(`document.querySelectorAll('[data-sheet=figure]').length===3 && document.querySelectorAll('[data-sheet=shot] img').length===3`);
  ok(sheetAsked.length === 0 && count0() === 1, '시트는 카드가 그린 앞 장을 그대로 쓰고 따로 묻지 않는다');
  await check(`!document.querySelector('[data-sheet=info]') && document.querySelector('[data-sheet=module]').textContent==='feature/f0' && document.querySelector('[data-sheet=place]').textContent==='feature/f0 com.example.app.feature.f0'`, '시트에도 바뀐 시각 없음, 위치 줄은 카드 규칙의 모듈 + 패키지 전체');
  await check(`[...document.querySelectorAll('[data-sheet=cap]')].map(c=>c.textContent).join()==='Dark,Long'`, '이름표는 파일 이름 · Preview 를 떼고, 변주는 변주 이름, 남는 것이 없으면 생략');
  await check(`document.querySelector('[data-sheet=stage]').dataset.flow==='row' && document.querySelector('[data-sheet=count]').textContent==='4 previews'`, '세로 그림은 나란히, 장 수는 이름 뒤 글자');
  await check(`document.querySelectorAll('[data-sheet=close]').length===1 && document.querySelector('[data-sheet=close]').getAttribute('aria-label').length>0`, '닫기 단추는 하나이고 이름이 있다');
  const stayed = [];
  for (let i = 0; i < 6; i++) { await key('Tab'); stayed.push(await evaluate(`!!document.activeElement?.closest('[data-sheet=panel]')`)); }
  ok(stayed.every(x => x === true), 'Tab 이 시트 밖으로 나가지 않는다');
  await check(`document.querySelector('dialog[data-sheet=layer]')?.matches(':modal') && document.elementFromPoint(20, 20)?.closest('dialog')===document.querySelector('dialog[data-sheet=layer]')`, '시트가 떠 있는 동안 바깥 헤더 · 레일은 최상위 모달 뒤로 막힌다');
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'k', code: 'KeyK', modifiers: 4 });
  await pause(200);
  await check(`document.querySelector('#qoSheet').hidden`, '시트가 떠 있는 동안 ⌘K 는 빠른 열기를 띄우지 않는다');
  for (let i = 0; i < 100 && await evaluate('__frames') < 90; i++) await pause(30);
  ok((await evaluate('__out')).length === 0, `여는 동안 원래 카드와 시트가 함께 보이는 프레임이 없고, 다 열리기 전에는 단추가 손 · 포커스를 받지 않는다 ${(await evaluate('__out')).slice(0, 3)}`);
  await check(`(()=>{const s=document.querySelector('[data-sheet=shell]').getBoundingClientRect(),x=document.querySelector('[data-sheet=close]').getBoundingClientRect();return Math.abs(s.right-x.right-12)<1.5&&Math.abs(x.top-s.top-12)<1.5})()`, '닫기 ×는 시트 오른쪽 위 모서리');
  await check(`(()=>{const s=document.querySelector('[data-sheet=shell]').getBoundingClientRect(),c=document.querySelector('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=open]').getBoundingClientRect();return Math.abs(s.width-Math.max(420,c.width*1.5))<1.5})()`, '시트 폭은 카드의 1.5배(420 바닥)');
  await key('/', 'Slash');
  await pause(200);
  await check(`document.querySelector('#qoSheet').hidden`, '시트가 열린 동안 갤러리 키는 먹지 않는다');
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 450, deltaX: 0, deltaY: 600 });
  await pause(200);
  ok(await evaluate('scrollY') === 0, '시트가 열린 동안 휠로 뒤가 스크롤되지 않는다');

  await evaluate(watchFrames());
  await key('Escape');
  await until(sheetGone);
  ok((await evaluate('__out')).length === 0, `닫는 동안 둘로 보이는 프레임이 없고, 카드가 되살아나는 프레임에 시트가 걷힌다 ${(await evaluate('__out')).slice(0, 3)}`);
  await check(`document.querySelector('#galleryView').hidden===false && document.querySelector('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=card]').style.visibility===''`, 'Esc 로 시트를 닫으면 카드가 제자리에 돌아온다');
  await pause(200);

  const first = '#galleryView [data-gallery=slot]:nth-child(1)';
  await click(`${first} [data-gallery=open]`);
  await until(sheetReady);
  await until(`!document.querySelector('[data-sheet=flyer]')`);
  await key('Escape');
  await evaluate(`document.getAnimations().filter(a=>!(a instanceof CSSAnimation||a instanceof CSSTransition)).forEach(a=>{a.pause();a.currentTime=a.effect.getComputedTiming().endTime-1})`);
  const ending = await evaluate(`(()=>{const R=e=>e.getBoundingClientRect(),card=document.querySelector('${first}'),c0=R(card.querySelector('[data-gallery=cover]')),cover={left:c0.left,top:c0.top,width:c0.width,height:c0.height,bottom:c0.bottom},s=document.querySelector('[data-sheet=panel]'),r=R(s);
    const cut=+(/inset\\(0px 0px ([\\d.]+)px/.exec(getComputedStyle(s).clipPath)?.[1]??0),plate={left:r.left,top:r.top,width:r.width,height:r.height*(1-cut/s.offsetHeight)};
    const t=document.querySelector('[data-sheet=flyer][data-kind="text"]'),tm=new DOMMatrix(getComputedStyle(t).transform),tr=R(t),file=card.querySelector('[data-gallery=file]'),fr=R(file);
    const frame=[...document.querySelectorAll('[data-sheet=flyer][data-kind="shot"] [data-sheet=frame]')].at(-1),fm=new DOMMatrix(getComputedStyle(frame.parentElement).transform),sr=R(frame),shot=R(card.querySelector('[data-gallery=shot]'));
    return {cover,plate,font:[parseFloat(getComputedStyle(t.firstChild).fontSize)*tm.a,parseFloat(getComputedStyle(file).fontSize)],mid:[tr.top+tr.height/2,fr.top+fr.height/2],
      shot:[sr.left,sr.top,sr.width,sr.height],card:[shot.left,shot.top,shot.width,Math.min(shot.bottom,cover.bottom)-shot.top],
      radius:[parseFloat(getComputedStyle(frame).borderTopLeftRadius)*fm.a,parseFloat(getComputedStyle(card.querySelector('[data-gallery=shot]')).borderTopLeftRadius)],
      shade:+getComputedStyle(document.querySelector('[data-sheet=shade]')).opacity}})()`);
  const near = (a, z, d = 1.5) => Math.abs(a - z) < d;
  ok(['left', 'top', 'width', 'height'].every(k => near(ending.plate[k], ending.cover[k])), `닫기 끝 판은 카드 그림 칸과 같은 자리 · 크기 ${JSON.stringify(ending.plate)} ${JSON.stringify(ending.cover)}`);
  ok(near(ending.font[0], ending.font[1], .1) && near(ending.mid[0], ending.mid[1]), `닫기 끝 타이틀은 카드 타이틀의 글자 크기 · 줄 가운데 ${JSON.stringify(ending.font)} ${JSON.stringify(ending.mid)}`);
  ok(ending.shot.every((v, i) => near(v, ending.card[i])) && near(ending.radius[0], ending.radius[1], .5), `닫기 끝 앞장 그림은 카드 그림의 보이는 칸 · 모서리 ${JSON.stringify(ending)}`);
  ok(ending.shade < .05, '닫기 끝에는 시트 판 그림자가 없다');
  await evaluate(`document.getAnimations().forEach(a=>a.play())`);
  await until(sheetGone);

  await click(`${first} [data-gallery=open]`);
  await until(sheetReady);
  await until(`!document.querySelector('[data-sheet=flyer]')`);
  await evaluate(`(()=>{window.__w=[];const f=()=>{const s=document.querySelector('[data-sheet=panel]');if(s){__w.push(s.getBoundingClientRect().width);requestAnimationFrame(f)}};requestAnimationFrame(f)})()`);
  await key('Escape');
  await until(`document.querySelector('[data-sheet=panel]').dataset.closing && __w.at(-1) < __w[0] - 2`);
  await click('[data-sheet=media]');
  await until(`!document.querySelector('[data-sheet=panel]').dataset.closing && !document.querySelector('[data-sheet=flyer]') && ${sheetReady}`);
  const widths = await evaluate('__w');
  const steps = widths.slice(1).map((w, i) => Math.abs(w - widths[i])), turn = widths.indexOf(Math.min(...widths));
  const closingStep = Math.max(...steps.slice(0, turn));
  ok(turn > 0 && widths.at(-1) > widths[turn] && Math.max(...steps) <= closingStep * 2 + 2, `닫히는 중 시트를 누르면 보이는 폭에서 되돌아 열린다 ${widths.map(Math.round)}`);
  await check(`document.activeElement?.dataset.sheet==='go' && document.querySelector('${first} [data-gallery=card]').style.visibility==='hidden'`, '되돌아 열면 포커스는 「보드에서 보기」, 카드 자리는 비어 있다');
  await key('Escape');
  await until(sheetGone);
  await key(' ', 'Space');
  await until(sheetReady);
  await check(`document.activeElement?.dataset.sheet==='go' && getComputedStyle(document.activeElement).outlineStyle!=='none'`, '키보드로 열면 「보드에서 보기」에 포커스 테가 있다');
  await key('Escape');
  await until(sheetGone);
  await check(`document.activeElement===document.querySelector('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=open]')`, '닫으면 포커스가 카드로 돌아온다');
  await check(`getComputedStyle(document.documentElement).overflow!=='hidden' && !document.querySelector('#galleryView [data-gallery=content]').inert`, '닫으면 뒤 스크롤 잠금이 풀린다');

  delay = 1500;
  const drawing = files.find(f => !asked.includes(f.path) && f.path !== BROKEN && f.path !== FAILED);
  await evaluate(`document.querySelector('#galleryView [data-gallery=slot][data-path="${drawing.path}"]').scrollIntoView({block:'center'})`);
  await until(`document.querySelector('#galleryView [data-gallery=slot][data-path="${drawing.path}"] [data-veil="wait"]')`);
  await click(`#galleryView [data-gallery=slot][data-path="${drawing.path}"] [data-gallery=open]`);
  await until(sheetReady);
  await check(`document.querySelector('[data-sheet=panel]').dataset.veil==='wait' && !document.querySelector('[data-sheet=figure]') && getComputedStyle(document.querySelector('[data-sheet=media]'),'::before').animationName==='gcard-breathe'`, '그리는 중인 시트는 그림 칸이 숨쉬고 자리 · 이름표가 없다');
  await until(`!document.querySelector('[data-sheet=panel]').dataset.veil && document.querySelector('[data-sheet=figure] img')`);
  ok(true, '시트도 그림이 오면 숨쉬기를 멈추고 그림이 맺힌다');
  delay = 120;
  await key('Escape');
  await until(sheetGone);

  await evaluate(`scrollTo(0, 0)`);
  await pause(300);

  await click('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=open]');
  await until(sheetReady);
  await click('[data-sheet=scrim]');
  await until(sheetGone);
  ok(true, '바깥을 누르면 시트가 닫힌다');

  await click('#galleryView [data-gallery=slot]:nth-child(2) [data-gallery=open]');
  await until(sheetReady);
  await evaluate(`document.documentElement.scrollTop=document.documentElement.scrollHeight`);
  await key('Escape');
  await until(sheetGone);
  await evaluate(`scrollTo(0, 0)`);
  await check(`document.querySelector('#galleryView [data-gallery=slot]:nth-child(2) [data-gallery=card]').style.visibility==='' && document.querySelector('#galleryView [data-gallery=slot]:nth-child(2) [data-gallery=open]').getBoundingClientRect().height>0`, '카드가 화면 밖일 때 닫아도 카드가 돌아온다');

  await click('#galleryView [data-gallery=slot]:nth-child(5) [data-gallery=open]');
  await until(sheetReady);
  await until(`document.querySelectorAll('[data-sheet=shot] img').length===3`);
  await check(`document.querySelector('[data-sheet=stage]').dataset.flow==='col'`, '모든 그림이 가로면 세로로 쌓는다');
  await key('Escape');
  await until(sheetGone);

  await click('#galleryView [data-gallery=slot]:nth-child(5) [data-gallery=open]');
  await until(`document.querySelectorAll('[data-sheet=flyer][data-kind="shot"]').length===3`);
  const capsRide = await evaluate(`(()=>{const as=document.getAnimations().filter(a=>!(a instanceof CSSAnimation||a instanceof CSSTransition)),end=as[0].effect.getComputedTiming().endTime,R=e=>e.getBoundingClientRect(),out=[];as.forEach(a=>a.pause());
    const fly=[...document.querySelector('[data-sheet=flyers]').children],shots=fly.filter(e=>e.dataset.kind==='shot'),caps=fly.filter(e=>e.dataset.kind==='cap');
    const above=caps.every(c=>fly.indexOf(c)>Math.max(...shots.map(s=>fly.indexOf(s))));
    const at=k=>{as.forEach(a=>{a.currentTime=end*k/40});return caps.map((c,i)=>{const r=R(c),f=R(shots[i].querySelector('[data-sheet=frame]'));return {o:+getComputedStyle(c).opacity,gap:r.top-f.bottom,z:new DOMMatrix(getComputedStyle(c).transform).a,mid:r.left+r.width/2,f}})};
    const rest=at(40);
    for(let k=0;k<40;k++)at(k).forEach((c,i)=>{if(c.o>.02&&(Math.abs(c.gap-rest[i].gap*c.z)>1.5||c.mid<c.f.left||c.mid>c.f.right))out.push([k,i,Math.round(c.gap),+c.z.toFixed(2)])});
    as.forEach(a=>a.play());return [caps.length,shots.length,document.querySelectorAll('[data-sheet=panel] [data-sheet=cap]').length,above,out]})()`);
  ok(capsRide[0] > 0 && capsRide[0] === capsRide[1] && capsRide[0] === capsRide[2] && capsRide[3] && capsRide[4].length === 0, `가로 그림 시트가 열리는 동안 이름표는 날아오는 자기 그림 바로 아래를 그림과 같은 배율로 따라가고, 그림 복사본 위에 놓인다 ${JSON.stringify(capsRide)}`);
  await until(sheetReady);
  await key('Escape');
  await until(sheetGone);

  const openedBeforeClosing = opened.length;
  await click('#galleryView [data-gallery=slot]:nth-child(3) [data-gallery=open]');
  await until(sheetReady);
  await key('Escape');
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
  await until(sheetGone);
  await pause(300);
  ok(opened.length === openedBeforeClosing && await evaluate(`document.querySelector('#galleryView').hidden===false`), '닫히는 중에 누른 Enter 는 보드를 열지 않는다');
  await check(`!document.querySelector('dialog[data-sheet=layer]:modal') && (()=>{const r=document.querySelector('#helpBtn').getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#barR')===document.querySelector('#barR')})()`, '닫으면 바깥 막음이 풀린다');

  await click('#galleryView [data-gallery=slot]:nth-child(3) [data-gallery=open]');
  await until(sheetReady);
  await evaluate(`document.activeElement.blur()`);
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
  await until(`document.querySelector('#galleryView').hidden && document.querySelector('#boardView').hidden===false && ${sheetGone}`);
  ok(opened.at(-1) === files[2].path, '시트의 Enter 로 그 파일의 탭과 보드가 열린다');
  await check(`!document.querySelector('#railAll').classList.contains('on') && !document.querySelector('#railGlider').hidden`, '보드에서는 레일의 탭 줄이 고른 줄');

  await click('#railAll');
  await until(`document.querySelector('#galleryView').hidden===false && document.querySelector('#boardView').hidden`);
  await check(`document.querySelector('#railAll').classList.contains('on') && document.querySelector('#railGlider').hidden`, '레일 「모든 Preview」로 갤러리, 그 줄이 고른 줄');
  await until(`document.querySelector('#railList [role=tab]').getBoundingClientRect().height>0`);
  await click('#railList [role=tab]');
  await until(`document.querySelector('#galleryView').hidden && document.querySelector('#boardView').hidden===false`);
  ok(true, '레일의 지금 탭을 누르면 보드로');

  await key('?', 'Slash');
  await until(`document.querySelector('#help').open`);
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'k', code: 'KeyK', modifiers: 4 });
  await pause(150);
  await check(`document.querySelector('#qoSheet').hidden`, '도움말이 떠 있는 동안 ⌘K 는 빠른 열기를 띄우지 않는다');
  await key('Escape');
  await until(`!document.querySelector('#help').open`);
  await check(`document.querySelector('#galleryView').hidden && document.querySelector('#boardView').hidden===false`, 'Esc 는 떠 있는 층(도움말)을 먼저 닫는다');
  await key('Escape');
  await until(`document.querySelector('#galleryView').hidden===false`);
  ok(true, '층이 없으면 보드의 Esc 가 갤러리로');
  await check(sheetGone, '보드에서 물러난 갤러리에는 시트가 없다');
  await click('#galleryView [data-gallery=slot]:nth-child(3) [data-gallery=open]');
  await until(sheetReady);
  await click('[data-sheet=go]');
  await until(`document.querySelector('#galleryView').hidden && document.querySelector('#boardView').hidden===false && ${sheetGone}`);
  ok(true, '「보드에서 보기」를 누르면 보드로');
  await key('Escape');
  await until(`document.querySelector('#galleryView').hidden===false`);
  await click('#galleryView [data-gallery=slot]:nth-child(3) [data-gallery=open]');
  await until(sheetReady);
  await key('Escape');
  await until(sheetGone);
  await check(`document.querySelector('#galleryView').hidden===false`, 'Esc 층 — 시트가 먼저 닫히고 갤러리는 남는다');
  await key('Escape');
  await pause(200);
  await check(`document.querySelector('#galleryView').hidden===false`, '갤러리의 Esc 는 아무 데도 가지 않는다');
  await key('/', 'Slash');
  await until(`!document.querySelector('#qoSheet').hidden`);
  await key('Escape');
  await until(`document.querySelector('#qoSheet').hidden`);
  await check(`document.querySelector('#galleryView').hidden===false`, '갤러리 위의 팔레트를 닫아도 갤러리');

  for (const width of [480, 360]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await until(`innerWidth===${width} && getComputedStyle(document.querySelector('#galleryView [data-gallery=grid]')).gridTemplateColumns.split(' ').length===2`);
    await evaluate(`scrollTo(0, 0)`);
    await pause(300);
    const narrow = await evaluate(`(()=>{const R=e=>e.getBoundingClientRect(),g=document.querySelector('#galleryView [data-gallery=grid]'),s=getComputedStyle(g),covers=[...g.querySelectorAll('[data-gallery=cover]')].slice(0,4).map(R),main=R(document.querySelector('main'));
      return {gap:[s.columnGap,s.rowGap],tops:covers.map(r=>Math.round(r.top)),lefts:covers.map(r=>Math.round(r.left)),ratio:covers.map(r=>r.width/r.height),widths:covers.map(r=>r.width),grid:[R(g).left-main.left,main.right-R(g).right],inside:covers.every(r=>r.left>=0&&r.right<=document.documentElement.clientWidth),overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,clipped:[...g.querySelectorAll('[data-gallery=file]')].slice(0,4).every(e=>R(e).right<=R(e.closest('[data-gallery=card]')).right+1)}})()`);
    ok(narrow.gap.join() === '12px,12px' && narrow.tops[0] === narrow.tops[1] && narrow.tops[2] === narrow.tops[3] && narrow.tops[2] > narrow.tops[0]
      && narrow.lefts[0] === narrow.lefts[2] && narrow.lefts[1] === narrow.lefts[3] && Math.abs(narrow.widths[0] - narrow.widths[1]) < 1
      && narrow.ratio.every(r => Math.abs(r - 4 / 3) < .02) && Math.abs(narrow.grid[0] - narrow.grid[1]) < 2 && narrow.inside && !narrow.overflow && narrow.clipped,
    `${width}px 폭은 같은 크기 카드 두 열, 사이 12 ${JSON.stringify(narrow)}`);
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await until(`innerWidth===1440`);
  await pause(300);

  const boardTop = `document.querySelector('#boardView').hidden===false && document.querySelector('#galleryView').hidden`;
  const longBoard = { ...boardOf(files[2].path) };
  longBoard.board = { ...longBoard.board, groups: Array.from({ length: 60 }, (_, g) => ({ ...longBoard.board.groups[0], name: `Group${g}`, cards: longBoard.board.groups[0].cards.map((c, i) => ({ ...c, index: g * 100 + i, isFocus: g + i === 0 })) })) };
  await click('#railList [role=tab]');
  await until(boardTop);
  push(longBoard);
  await until(`document.querySelectorAll('#cards [data-part=card]').length===60`);
  await pause(400);
  await evaluate(`scrollTo(0, 240)`);
  const boardAt = await evaluate(`Math.round(scrollY)`);
  assert(boardAt > 0, `보드가 스크롤된다 ${boardAt}`);
  await key('Escape');
  await until(`document.querySelector('#galleryView').hidden===false`);
  await evaluate(`scrollTo(0, 500)`);
  await pause(100);
  await click('#railList [role=tab]');
  await until(boardTop);
  await pause(200);
  const boardBack = await evaluate(`Math.round(scrollY)`);
  await key('Escape');
  await until(`document.querySelector('#galleryView').hidden===false`);
  await pause(200);
  const galleryBack = await evaluate(`Math.round(scrollY)`);
  ok(boardBack === boardAt && galleryBack === 500, `보드와 갤러리를 오가면 각자 보던 자리로 돌아온다 ${JSON.stringify({ boardAt, boardBack, galleryBack })}`);
  await evaluate(`scrollTo(0, 0)`);

  push(boardOf(files[5].path));
  await until(`document.querySelector('#galleryView').hidden && document.querySelector('#boardView').hidden===false`);
  ok(true, '다른 탭이 열리면(에이전트) 갤러리 층이 닫히고 보드');
  push({ ...boardOf(files[2].path) });
  await pause(300);
  await check(`document.querySelector('#galleryView').hidden`, '옛 탭으로 돌아와도 닫힌 층은 다시 뜨지 않는다');

  const count = p => asked.filter(x => x === p).length;
  const settled = () => until(`!document.querySelector('.vt-tab')`);
  const toGallery = async () => { await settled(); await click('#railAll'); await until(`document.querySelector('#galleryView').hidden===false`); };
  const toBoard = async () => { await settled(); await until(`document.querySelector('#railList [aria-selected=true]')?.getBoundingClientRect().height>0`); await click('#railList [aria-selected=true]'); await until(`document.querySelector('#galleryView').hidden`); };
  await toGallery();
  await evaluate(`scrollTo(0, 0)`);
  await until(`document.querySelector('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=card]').dataset.state==='done'`);
  const firstAsks = count(files[0].path);
  files[0].mtime += 1;
  await toBoard();
  await toGallery();
  await until(`${count(files[0].path)}>0 && document.querySelector('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=card]').dataset.state==='done'`);
  for (let i = 0; i < 50 && count(files[0].path) === firstAsks; i++) await pause(50);
  ok(count(files[0].path) === firstAsks + 1, '같은 파일의 mtime 이 바뀌면 그 카드를 다시 묻는다');

  delay = 600;
  for (const f of files) f.mtime += 1;
  await toBoard();
  await toGallery();
  for (let i = 0; i < 100 && !inFlight; i++) await pause(20);
  await toBoard();
  const held = asked.length;
  await pause(1500);
  ok(asked.length === held, '갤러리가 숨으면 줄이 멈춘다');

  await toGallery();
  await evaluate(`scrollTo(0, 0)`);
  for (let i = 0; i < 100 && !inFlight; i++) await pause(20);
  const top = await evaluate(visible);
  await evaluate(`scrollTo(0, document.documentElement.scrollHeight)`);
  const fromScroll = asked.length;
  for (let last = -1, quiet = 0, i = 0; i < 600 && quiet < 16; i++) {
    await pause(50);
    quiet = inFlight === 0 && asked.length === last ? quiet + 1 : 0;
    last = asked.length;
  }
  const bottomNow = await evaluate(visible);
  ok(asked.slice(fromScroll).every(p => bottomNow.includes(p) || !top.includes(p)) && asked.length > fromScroll, '화면을 벗어난 대기 카드는 줄에서 빠진다');
  delay = 120;
  await evaluate(`scrollTo(0, 0)`);

  brokenImage = files[3].path;
  const brokenAsks = count(files[3].path);
  files[3].mtime += 1;
  await toBoard();
  await toGallery();
  await until(`${count(files[3].path)}>0 && document.querySelector('#galleryView [data-gallery=slot]:nth-child(4) [data-gallery=card]').dataset.state==='done'`);
  for (let i = 0; i < 100 && count(files[3].path) < brokenAsks + 2; i++) await pause(50);
  ok(count(files[3].path) === brokenAsks + 2, '그림을 받지 못하면 그 카드를 한 번만 다시 묻는다');
  await until(`!document.querySelector('#galleryView [data-gallery=slot]:nth-child(4) [data-veil]')`);
  ok(true, '다시 물어도 그림을 받지 못하면 숨쉬기를 멈춘다');
  brokenImage = null;

  push({ ...boardOf(files[2].path), tabs: [tabOf(files[2].path), { ...tabOf(files[6].path), active: false }] });
  await until(`document.querySelectorAll('#railList [role=tab]').length===2`);
  await toGallery();
  await settled();
  await key('1', 'Digit1');
  await until(`document.querySelector('#galleryView').hidden && document.querySelector('#boardView').hidden===false`);
  ok(true, '갤러리가 보드 위에 있을 때 지금 탭의 번호를 누르면 보드로');

  push({ ...current, version: version++, screen: 'empty', tabs: [], board: null });
  await until(`document.querySelector('#galleryView').hidden===false`);
  ok(true, '탭을 다 닫으면 다시 갤러리');
  delay = 600;
  for (const f of files) f.mtime += 1;
  notifyFiles();
  for (let i = 0; i < 100 && !inFlight; i++) await pause(20);
  await click('#galleryView [data-gallery=slot]:nth-child(2) [data-gallery=open]');
  await until(sheetReady);
  await until(`!['loading'].includes(document.querySelector('#galleryView [data-gallery=slot]:nth-child(2) [data-gallery=card]').dataset.state)`);
  for (let i = 0; i < 100 && inFlight; i++) await pause(20);
  await pause(100);
  for (let i = 0; i < 100 && inFlight; i++) await pause(20);
  const heldBySheet = asked.length;
  await pause(1500);
  ok(asked.length === heldBySheet, '시트가 열린 동안 카드 줄이 멈춘다');
  await key('Escape');
  await until(sheetGone);
  for (let i = 0; i < 100 && asked.length === heldBySheet; i++) await pause(20);
  ok(asked.length > heldBySheet, '시트를 닫으면 카드 줄이 다시 돈다');
  delay = 120;

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await click('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=open]');
  await until(`!!document.querySelector('[data-sheet=shell]')`);
  await check(`(()=>{const as=document.querySelector('[data-sheet=layer]').getAnimations({subtree:true});return as.length>0&&as.every(a=>a.effect.getKeyframes().every(k=>!('transform' in k)&&!('clipPath' in k)))})()`, '움직임 줄이기에서는 시트가 옮겨 오지 않고 페이드만 한다');
  await key('Escape');
  await until(sheetGone);
  await send('Emulation.setEmulatedMedia', { features: [] });
  await click('#galleryView [data-gallery=slot]:nth-child(1) [data-gallery=open]');
  await until(sheetReady);
  const gone = await evaluate(`document.querySelector('#galleryView [data-gallery=slot]:nth-child(1)').dataset.path`);
  files.splice(files.findIndex(f => f.path === gone), 1);
  notifyFiles();
  await until(`${sheetGone} && !document.querySelector('#galleryView [data-gallery=slot][data-path="${gone}"]')`);
  await check(`getComputedStyle(document.documentElement).overflow!=='hidden' && !document.querySelector('#galleryView [data-gallery=content]').inert`, '연 파일이 목록에서 빠지면 시트가 닫히고 잠금이 풀린다');
  await key('/', 'Slash');
  await until(`!document.querySelector('#qoSheet').hidden`);
  await key('Escape');
  await until(`document.querySelector('#qoSheet').hidden`);
  ok(true, '시트가 닫힌 뒤에는 갤러리 키가 다시 먹는다');

  const resize = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const slotOf = path => `#galleryView [data-gallery=slot][data-path="${path}"]`;
  const flying = `!!document.querySelector('[data-sheet=flyer]')`;
  const sheetState = () => evaluate(`(()=>{const s=document.querySelector('[data-sheet=panel]'),L=document.querySelectorAll('[data-sheet=layer]');return {layers:L.length,label:L[0]?.getAttribute('aria-label')??null,ready:!!s?.dataset.ready,fly:document.querySelectorAll('[data-sheet=flyer]').length,
    animations:document.getAnimations().filter(a=>!(a instanceof CSSAnimation||a instanceof CSSTransition)).length,hidden:[...document.querySelectorAll('[data-gallery=card]')].filter(c=>c.style.visibility==='hidden').map(c=>c.closest('[data-gallery=slot]').dataset.path),
    veiled:[...(s?.querySelectorAll('*')??[])].filter(e=>e.style.visibility==='hidden').length,locked:document.documentElement.style.overflow==='hidden',scroll:Math.round(scrollY),focus:document.activeElement===document.body?null:document.activeElement.closest('[data-gallery=slot]')?.dataset.path??document.activeElement.dataset.sheet??document.activeElement.className}})()`);
  const isClosed = (s, path, scroll = 0) => s.layers === 0 && s.fly === 0 && s.animations === 0 && s.hidden.length === 0 && !s.locked && s.focus === path && s.scroll === scroll;
  const isOpen = (s, path) => s.layers === 1 && s.ready && s.fly === 0 && s.animations === 0 && s.hidden.join() === path && s.veiled === 0 && s.locked;
  const sheetFile = files[2].path;
  const openSlot = path => click(`${slotOf(path)} [data-gallery=open]`);

  for (let i = 0; i < 5; i++) {
    await openSlot(sheetFile);
    await pause(30 + i * 40);
    await key('Escape');
    await pause(20 + i * 30);
  }
  await until(sheetGone);
  let after = await sheetState();
  ok(isClosed(after, sheetFile), `잇달아 여닫아도 마지막에 닫으면 시트가 남지 않고 누른 카드로 포커스가 돌아온다 ${JSON.stringify(after)}`);
  await openSlot(sheetFile);
  await until(flying);
  await key('Escape');
  await until(`document.querySelector('[data-sheet=panel]').dataset.closing`);
  await click('[data-sheet=media]');
  await until(sheetReady);
  after = await sheetState();
  ok(isOpen(after, sheetFile), `여는 중에 닫았다가 되돌리면 시트 하나만 다 열린다 ${JSON.stringify(after)}`);
  await pause(700);
  ok(isOpen(await sheetState(), sheetFile), '되돌린 뒤 앞선 닫기의 끝이 시트를 닫지 않는다');
  await key('Escape');
  await until(sheetGone);
  after = await sheetState();
  ok(isClosed(after, sheetFile), `되돌린 시트를 닫아도 누른 카드로 포커스가 돌아온다 ${JSON.stringify(after)}`);

  const placed = () => evaluate(`(()=>{const s=document.querySelector('[data-sheet=panel]').getBoundingClientRect(),c=document.querySelector('${slotOf(sheetFile)} [data-gallery=card]').getBoundingClientRect();return {left:Math.round(s.left),right:Math.round(innerWidth-s.right),width:Math.round(s.width),top:Math.round(s.top),bottom:Math.round(innerHeight-s.bottom),card:Math.round(c.width),off:Math.round(s.left+s.width/2-c.left-c.width/2)}})()`);
  const follows = p => p.left >= 16 && p.right >= 16 && p.top >= 16 && p.bottom >= 16 && Math.abs(p.width - Math.max(420, p.card * 1.5)) <= 1 && (Math.abs(p.off) <= 1 || p.left === 16 || p.right === 16);
  await openSlot(sheetFile);
  await until(flying);
  await resize(1100, 800);
  await until(sheetReady);
  let at = await placed();
  ok(isOpen(await sheetState(), sheetFile) && follows(at), `여는 중에 창 크기를 바꾸면 새 카드 자리에 맞춰 열린다 ${JSON.stringify(at)}`);
  await resize(1300, 850);
  await until(`document.querySelector('[data-sheet=panel]').offsetWidth!==${at.width} || document.querySelector('[data-sheet=panel]').offsetLeft!==${at.left}`);
  at = await placed();
  ok(isOpen(await sheetState(), sheetFile) && follows(at), `다 열린 시트도 창 크기를 따라 옮긴다 ${JSON.stringify(at)}`);
  await key('Escape');
  await until(flying);
  await resize(1440, 900);
  await until(sheetGone);
  after = await sheetState();
  ok(isClosed(after, sheetFile), `닫는 중에 창 크기를 바꿔도 시트가 닫히고 포커스가 돌아온다 ${JSON.stringify(after)}`);

  const drop = async path => {
    const i = files.findIndex(f => f.path === path), [file] = files.splice(i, 1);
    notifyFiles();
    await until(`!document.querySelector('${slotOf(path)}')`);
    return async () => { files.splice(i, 0, file); notifyFiles(); await until(`!!document.querySelector('${slotOf(path)}')`); };
  };
  for (const closing of [false, true]) {
    await openSlot(sheetFile);
    if (closing) { await until(sheetReady); await key('Escape'); }
    await until(flying);
    await evaluate(`window.__flown=document.querySelector('[data-sheet=layer]').getAnimations({subtree:true}).filter(a=>!(a instanceof CSSAnimation||a instanceof CSSTransition))`);
    const restore = await drop(sheetFile);
    const flown = await evaluate(`__flown.map(a=>a.playState)`);
    ok(flown.length > 0 && flown.every(s => s === 'idle'), `${closing ? '닫는' : '여는'} 중에 사라진 시트의 애니메이션은 취소된다 ${flown}`);
    after = await sheetState();
    ok(isClosed(after, null), `${closing ? '닫는' : '여는'} 중에 파일이 목록에서 빠지면 시트 · 잠금 · 숨긴 카드가 남지 않는다 ${JSON.stringify(after)}`);
    await restore();
    await openSlot(sheetFile);
    await until(sheetReady);
    await pause(700);
    ok(isOpen(await sheetState(), sheetFile), `${closing ? '닫다' : '열다'} 사라진 시트의 끝이 새로 연 시트를 닫지 않는다`);
    await key('Escape');
    await until(sheetGone);
  }

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await openSlot(sheetFile);
  await until(sheetReady);
  await key('Escape');
  await until(`document.querySelector('[data-sheet=panel]').dataset.closing`);
  await click('[data-sheet=media]');
  await until(sheetReady);
  after = await sheetState();
  ok(after.layers === 1 && after.hidden.length === 0 && after.focus === 'go', `움직임 줄이기에서도 닫다가 되돌리면 시트 하나가 열리고 카드는 제자리에 보인다 ${JSON.stringify(after)}`);
  await key('Escape');
  await until(sheetGone);
  after = await sheetState();
  ok(isClosed(after, sheetFile), `움직임 줄이기에서도 닫으면 누른 카드로 포커스가 돌아온다 ${JSON.stringify(after)}`);
  await send('Emulation.setEmulatedMedia', { features: [] });

  for (const [width, sheetWidth] of [[480, 420], [360, 328]]) {
    await resize(width, 800);
    await until(`innerWidth===${width}`);
    await evaluate(`document.querySelector('${slotOf(files[4].path)}').scrollIntoView({block:'center'})`);
    await pause(200);
    const scroll = await evaluate('Math.round(scrollY)');
    await openSlot(files[4].path);
    await until(sheetReady);
    const box = await evaluate(`(()=>{const R=e=>e.getBoundingClientRect(),s=R(document.querySelector('[data-sheet=panel]')),inside=q=>[...document.querySelectorAll(q)].every(e=>{const r=R(e);return r.left>=s.left-1&&r.right<=s.right+1&&r.top>=s.top-1&&r.bottom<=s.bottom+1});
      return {left:Math.round(s.left),width:Math.round(s.width),top:Math.round(s.top),bottom:Math.round(innerHeight-s.bottom),inside:inside('[data-sheet=shot], [data-sheet=head], [data-sheet=place], [data-sheet=go], [data-sheet=close]')}})()`);
    ok(scroll > 0 && box.left >= 16 && box.left + box.width <= width - 16 && box.width === sheetWidth && box.top >= 16 && box.bottom >= 16 && box.inside, `${width}px 창의 시트는 폭 ${sheetWidth} · 창 여백 16 안이고 그림 · 글자 · 단추가 시트 밖으로 넘치지 않는다 ${JSON.stringify(box)}`);
    await key('Escape');
    await until(sheetGone);
    after = await sheetState();
    ok(isClosed(after, files[4].path, scroll), `${width}px 창에서도 닫으면 포커스와 스크롤 자리가 돌아온다 ${JSON.stringify(after)}`);
  }
  await resize(1440, 900);
  await until('innerWidth===1440');
  await evaluate('scrollTo(0, 0)');
  await pause(300);

  const kept = (f, i, at, url = '/prevue.svg') => ({ i, name: `${f.path.split('/').pop().replace('.kt', '')}${['', 'Dark', 'Long'][i]}Preview`, variant: null, image: { url, w: 300, h: 650, at } });
  const [fresh, old] = [files[6], files[7]];
  fresh.shots = { sheets: 3, front: [0, 1, 2].map(i => kept(fresh, i, fresh.mtime + 1000)), failure: null };
  old.shots = { sheets: 1, front: [kept(old, 0, old.mtime - 1000)], failure: null };
  filesReply();
  const slot = f => `#galleryView [data-gallery=slot][data-path="${f.path}"]`;
  const asksBefore = [fresh, old].map(f => count(f.path));
  notifyFiles();
  await until(`document.querySelector('${slot(fresh)} [data-gallery=card]').dataset.state==='done' && document.querySelector('${slot(old)} [data-gallery=card]').dataset.state==='done'`);
  await evaluate(`document.querySelector('${slot(old)}').scrollIntoView({block:'center'})`);
  await pause(600);
  ok(count(fresh.path) === asksBefore[0] && count(old.path) === asksBefore[1], '앞 장이 모두 캐시에 있는 카드는 그리라고 묻지 않는다');
  await check(`document.querySelector('${slot(fresh)} [data-gallery=shot] img')?.getAttribute('src')==='/prevue.svg' && !document.querySelector('${slot(fresh)} [data-gallery=card]').dataset.stale`, '캐시가 있는 카드는 로딩 없이 그림부터');
  await check(`document.querySelectorAll('${slot(fresh)} [data-gallery=ghost] img').length===2`, '캐시가 있는 카드의 뒤 판에는 2 · 3번째 장');
  await evaluate(`scrollBy(0, document.querySelector('${slot(fresh)}').getBoundingClientRect().bottom + 100)`);
  await pause(300);
  await check(`(()=>{const r=document.querySelector('${slot(fresh)}').getBoundingClientRect();return (r.top>innerHeight||r.bottom<0) && !!document.querySelector('${slot(fresh)} [data-gallery=shot] img') && !document.querySelector('${slot(fresh)} [data-gallery=ghost] img')})()`, '화면 밖 카드는 대표 그림만 준비하고 뒤 판 그림은 떼어 둔다');
  await evaluate(`document.querySelector('${slot(fresh)}').scrollIntoView({block:'center'})`);
  await pause(300);
  await check(`document.querySelector('${slot(old)} [data-gallery=card]').dataset.stale==='true' && document.querySelector('${slot(old)} [data-gallery=stale]')?.textContent==='Outdated' && !!document.querySelector('${slot(old)} [data-gallery=stale]').dataset.tip`, '그린 뒤 파일이 바뀌면 흐리게 + 「Outdated」');
  await check(`+getComputedStyle(document.querySelector('${slot(old)} [data-gallery=shot] img')).opacity<1`, '낡은 그림은 흐리다');
  const oldShots = old.shots;
  old.shots = { sheets: 1, front: [kept(old, 0, old.mtime + 1000, '/prevue.svg?new')], failure: null };
  filesReply();
  notifyShots();
  await until(`document.querySelector('${slot(old)} [data-gallery=shot] img')?.getAttribute('src')==='/prevue.svg?new' && !document.querySelector('${slot(old)} [data-gallery=card]').dataset.stale && !document.querySelector('${slot(old)} [data-gallery=stale]')`);
  ok(true, '보드가 다시 그려 갤러리 알림이 오면 그 자리에서 갈아 끼우고 흐림이 풀린다');
  await check(`!document.querySelector('${slot(old)} [data-veil]')`, '그림이 보이던 카드는 새 그림으로 바뀌는 동안 다시 숨쉬지 않는다');
  old.shots = oldShots;
  notifyFiles();
  await until(`document.querySelector('${slot(old)} [data-gallery=card]').dataset.stale==='true'`);

  const swapped = files[10];
  await evaluate(`document.querySelector('${slot(swapped)}').scrollIntoView({block:'center'})`);
  await until(`document.querySelector('${slot(swapped)} [data-gallery=shot] img')?.naturalWidth>0 && !document.querySelector('${slot(swapped)} [data-veil]')`);
  slowImage = swapped.path;
  swapped.mtime += 1;
  await evaluate(`(()=>{window.__swap={waited:0,bare:0,old:0};const f=()=>{const c=document.querySelector('${slot(swapped)} [data-gallery=card]'),i=c.querySelector('[data-gallery=shot] img');if(!i&&c.dataset.state==='loading')__swap.left=true;if(i&&__swap.left){if(!i.getAttribute('src').startsWith('/slow.svg'))__swap.old++;if(!i.naturalWidth)c.querySelector('[data-gallery=cover]').dataset.veil==='wait'?__swap.waited++:__swap.bare++;else return}requestAnimationFrame(f)};requestAnimationFrame(f)})()`);
  notifyFiles();
  await until(`document.querySelector('${slot(swapped)} [data-gallery=shot] img')?.getAttribute('src').startsWith('/slow.svg') && document.querySelector('${slot(swapped)} [data-gallery=shot] img').naturalWidth>0`);
  const swap = await evaluate('__swap');
  ok(swap.waited > 10 && swap.bare === 0 && swap.old === 0, `파일이 바뀐 카드는 새 그림이 실릴 때까지 숨쉬고 옛 그림을 보이지 않는다 ${JSON.stringify(swap)}`);
  await until(`!document.querySelector('${slot(swapped)} [data-veil]')`);
  slowImage = null;

  const recovered = files[11];
  await evaluate(`document.querySelector('${slot(recovered)}').scrollIntoView({block:'center'})`);
  await until(`document.querySelector('${slot(recovered)} [data-gallery=card]').dataset.state==='done'`);
  const recoveredAsks = count(recovered.path);
  const srcOf = f => `document.querySelector('${slot(f)} [data-gallery=shot] img')?.getAttribute('src')`;
  recovered.shots = { sheets: 1, front: [kept(recovered, 0, recovered.mtime + 1000, '/gone.png?kept')], failure: null };
  recovered.mtime += 1;
  filesReply();
  notifyShots();
  for (let i = 0; i < 100 && count(recovered.path) === recoveredAsks; i++) await pause(30);
  await until(`${srcOf(recovered)}==='/prevue.svg'`);
  recovered.shots = { sheets: 1, front: [kept(recovered, 0, recovered.mtime + 1000, '/prevue.svg?redrawn')], failure: null };
  notifyShots();
  await until(`${srcOf(recovered)}==='/prevue.svg?redrawn'`);
  ok(count(recovered.path) === recoveredAsks + 1, '캐시 그림이 한 번 깨진 카드도 서버가 새 그림을 주면 묻지 않고 그것으로 바꾼다');

  const sheetsBefore = sheetAsked.length;
  await evaluate(`document.querySelector('${slot(fresh)}').scrollIntoView({block:'center'})`);
  await pause(200);
  await evaluate(watchFrames(slot(fresh)));
  await click(`${slot(fresh)} [data-gallery=open]`);
  await until(sheetReady);
  await until(`document.querySelectorAll('[data-sheet=shot] img').length===3`);
  for (let i = 0; i < 100 && await evaluate('__frames') < 90; i++) await pause(30);
  ok((await evaluate('__out')).length === 0, `캐시 장 셋으로 여는 동안 카드와 시트가 함께 보이는 프레임이 없다 ${(await evaluate('__out')).slice(0, 3)}`);
  ok(sheetAsked.length === sheetsBefore && count(fresh.path) === asksBefore[0], '앞 장이 모두 캐시에 있으면 시트도 카드도 그리라고 묻지 않는다');
  await check(`[...document.querySelectorAll('[data-sheet=cap]')].map(c=>c.textContent).join()==='Dark,Long'`, '캐시 장의 이름표도 함수 이름에서 짓는다');
  await evaluate(watchFrames(slot(fresh)));
  await key('Escape');
  await until(sheetGone);
  ok((await evaluate('__out')).length === 0, `캐시 장 셋으로 닫는 동안 카드와 시트가 함께 보이는 프레임이 없다 ${(await evaluate('__out')).slice(0, 3)}`);
  fresh.shots.front[2].image.url = '/prevue.svg?lastImage';
  notifyShots();
  await until(`document.querySelector('${slot(fresh)} [data-g=l] img')?.getAttribute('src')==='/prevue.svg?lastImage'`);
  await click(`${slot(fresh)} [data-gallery=open]`);
  const movingImages = `[...document.querySelectorAll('[data-sheet=flyers] img')].filter(i=>i.naturalWidth && i.offsetWidth && i.offsetHeight)`;
  await until(`${movingImages}.length===2`);
  const animations = `document.querySelector('[data-sheet=layer]').getAnimations({subtree:true})`;
  await evaluate(`${animations}.forEach(a=>{a.pause();a.currentTime=a.effect.getComputedTiming().endTime*.45})`);
  const positions = `[...document.querySelectorAll('[data-kind=shot],[data-kind=cap]')].map(el=>{const r=el.getBoundingClientRect();return [r.x,r.y]})`;
  const beforeLast = await evaluate(positions);
  lastImage.resolve();
  await until(`${movingImages}.length===3`);
  assert.deepEqual(await evaluate(positions), beforeLast, '뒤늦게 온 그림이 앞 그림과 이름표를 밀어내지 않는다');
  await check(`${movingImages}[0].currentSrc.endsWith('?lastImage') && document.querySelector('[data-kind=cap]').textContent==='Long'`, '뒤늦게 온 세 번째 그림도 전환 중에 자기 이름표와 함께 보인다');
  await evaluate(`${animations}.forEach(a=>a.play())`);
  await until(sheetReady);
  await key('Escape');
  await until(sheetGone);

  await evaluate(`document.querySelector('${slot(old)}').scrollIntoView({block:'center'})`);
  await click(`${slot(old)} [data-gallery=open]`);
  await until(sheetReady);
  await check(`document.querySelector('[data-sheet=figure]').dataset.stale==='true' && document.querySelector('[data-sheet=old]')?.textContent==='Outdated'`, '시트에서도 낡은 장은 흐리게 + 「Outdated」');
  await key('Escape');
  await until(sheetGone);

  await evaluate(`document.querySelector('${slot({ path: FAILED })}').scrollIntoView({block:'center'})`);
  await until(`document.querySelector('${slot({ path: FAILED })} [data-gallery=card]').dataset.state==='failed'`);
  await click(`${slot({ path: FAILED })} [data-gallery=open]`);
  await until(sheetReady);
  await check(`!document.querySelector('[data-sheet=figure]') && (()=>{const f=document.querySelector('[data-sheet=failed]').getBoundingClientRect(),m=document.querySelector('[data-sheet=media]').getBoundingClientRect();return f.width===m.width&&f.height===m.height})() && document.querySelector('[data-sheet=failed] svg') && document.querySelector('[data-sheet=failedTitle]').textContent==="Couldn't draw"`, '그리지 못한 파일의 시트는 그림 칸 위에 경고 아이콘 · 「Couldn\'t draw」');
  await evaluate(`(()=>{const part=name=>document.querySelector('[data-sheet='+name+']'),c=document.createElement('span');c.className=part('panel').className;c.id='veilProbe';c.dataset.veil='wait';c.append(part('media').cloneNode(),part('stage').cloneNode());document.querySelector('#galleryView').append(c)})()`);
  await key('Escape');
  await until(sheetGone);
  const probe = `document.querySelector('#veilProbe')`;
  await check(`getComputedStyle(document.querySelector('#veilProbe [data-sheet=media]'),'::before').animationName==='gcard-breathe' && getComputedStyle(document.querySelector('#veilProbe [data-sheet=stage]')).visibility==='hidden'`, '시트 로딩은 그림 칸이 숨쉬고, 그 아래 그림은 숨긴다');
  await evaluate(`${probe}.dataset.veil='clear'`);
  await check(`getComputedStyle(document.querySelector('#veilProbe [data-sheet=media]'),'::before').animationName==='none' && getComputedStyle(document.querySelector('#veilProbe [data-sheet=stage]')).animationName==='gveil-in'`, '그림이 오면 숨쉬기를 멈추고 그림은 자리 잡으며 페이드인');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evaluate(`${probe}.dataset.veil='wait'`);
  await check(`getComputedStyle(document.querySelector('#veilProbe [data-sheet=media]'),'::before').animationName==='none'`, '움직임 줄이기에서는 숨쉬지 않는 멈춘 그림 칸');
  await send('Emulation.setEmulatedMedia', { features: [] });
  await evaluate(`${probe}.remove()`);
  await evaluate(`(()=>{const c=document.createElement('span');c.className=document.querySelector('[data-gallery=cover]').className;c.id='tileProbe';c.dataset.veil='wait';c.append(document.querySelector('[data-gallery=stack]').cloneNode());document.querySelector('#galleryView').append(c)})()`);
  const tile = `document.querySelector('#tileProbe')`;
  await check(`getComputedStyle(${tile},'::before').animationName==='gcard-breathe' && getComputedStyle(document.querySelector('#tileProbe [data-gallery=stack]')).visibility==='hidden'`, '기다리는 타일은 숨쉬고, 그 아래 그림은 숨긴다');
  await evaluate(`${tile}.dataset.veil='clear'`);
  await check(`getComputedStyle(${tile},'::before').animationName==='none' && getComputedStyle(document.querySelector('#tileProbe [data-gallery=stack]')).animationName==='gveil-in'`, '그림이 오면 숨쉬기를 멈추고 그림은 자리 잡으며 페이드인');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evaluate(`${tile}.dataset.veil='wait'`);
  await check(`getComputedStyle(${tile},'::before').animationName==='none'`, '움직임 줄이기에서는 숨쉬지 않는 멈춘 타일');
  await evaluate(`${tile}.dataset.veil='clear'`);
  await check(`parseFloat(getComputedStyle(document.querySelector('#tileProbe [data-gallery=stack]')).animationDuration)>0`, '움직임 줄이기에서도 그림은 시간이 있는 페이드로 맺힌다');
  await send('Emulation.setEmulatedMedia', { features: [] });
  await evaluate(`${tile}.remove()`);
  await evaluate(`document.querySelector('#galleryView [data-gallery=slot][data-path="${BROKEN}"]').scrollIntoView({block:'center'})`);
  await until(`document.querySelector('#galleryView [data-gallery=slot][data-path="${BROKEN}"] [data-gallery=card]').dataset.state==='failed'`);
  ok(true, '카드 요청이 서버 오류로 끝나면 실패 카드');
  serverDown = false;
  const brokenBefore = count(BROKEN);
  notifyFiles();
  await pause(500);
  ok(count(BROKEN) === brokenBefore, '실패한 카드는 갤러리에 머무는 동안 다시 묻지 않는다');
  push(boardOf(files[2].path));
  await until(`document.querySelector('#galleryView').hidden && document.querySelector('#boardView').hidden===false`);
  await toGallery();
  await evaluate(`document.querySelector('#galleryView [data-gallery=slot][data-path="${BROKEN}"]').scrollIntoView({block:'center'})`);
  await until(`document.querySelector('#galleryView [data-gallery=slot][data-path="${BROKEN}"] [data-gallery=card]').dataset.state==='done'`);
  ok(count(BROKEN) === brokenBefore + 1, '서버 오류로 실패한 카드는 갤러리에 다시 들어오면 한 번 더 묻는다');
  await check(`__errors.length===0`, '브라우저 오류 없음');

  current = boardOf(files[2].path);
  const reopen = async () => {
    const before = filesAsked;
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    await until(`document.querySelector('#boardView')?.hidden===false && document.querySelector('#railAll')`);
    for (let i = 0; i < 100 && filesAsked === before; i++) await pause(50);
    await pause(200);
    return filesAsked > before;
  };
  ok(await reopen(), '갤러리가 닫힌 채 뷰어를 열어도 목록을 받는다');
  await check(`document.querySelector('#galleryView').hidden && document.querySelector('#railAll .rail-all-n')?.textContent==='${files.length}'`, '색인이 이미 끝났으면 알림 없이도 레일 숫자가 파일 수');
  filesReady = false;
  ok(await reopen(), '색인 중에 다시 열어도 목록을 받는다');
  await check(`document.querySelector('#galleryView').hidden && !document.querySelector('#railAll .rail-all-n')`, '색인 중에는 레일 숫자가 없다');
  filesReady = true;
  notifyFiles();
  await until(`document.querySelector('#railAll .rail-all-n')?.textContent==='${files.length}'`);
  await check(`document.querySelector('#galleryView').hidden`, '색인이 끝나면 갤러리를 열지 않아도 숫자가 파일 수');
  await check(`__errors.length===0`, '다시 띄운 뷰어에서도 브라우저 오류 없음');
  console.log(`완료: ${checked}개 검사`);
} finally {
  lastImage.resolve();
  answerCards();
  await browser?.close();
  for (const r of streams) r.end();
  server.closeAllConnections();
  await new Promise(r => server.close(r));
}
