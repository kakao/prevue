import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, pause, recordPageErrors } from './browser.mjs';
import { previewFilesReply } from './preview-files-contract.mjs';
import { serveViewer } from './server.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const contract = join(root, 'src/server/app/src/test/contract/viewer.state.board.json');
const { example } = JSON.parse(await readFile(contract, 'utf8'));
const { focus } = JSON.parse(await readFile(join(root, 'src/server/app/src/test/contract/viewer.state.focus.json'), 'utf8')).example;
const image = await readFile(new URL('./img/PearlListPreview.jpg', import.meta.url));
for (const group of example.board.groups) for (const card of group.cards) card.imageUrl = '/shot.jpg';
let state = { ...example, selection: null, boot: 'notices-1' };
const previewFiles = previewFilesReply('notices', { ready: true, files: [], composables: [] });
const streams = new Set();
const posts = [];
let reconnect = null;

const send = (stream, message) => stream.write(`data: ${JSON.stringify(message)}\n\n`);
const push = patch => {
  state = { ...state, ...patch, version: state.version + 1 };
  for (const stream of streams) send(stream, { type: 'state', state });
};
const notify = event => { for (const stream of streams) send(stream, { type: 'ui', event }); };
const holdReconnect = () => {
  let release;
  const promise = new Promise(done => { release = done; });
  reconnect = { promise, release };
};
const drop = () => { for (const stream of streams) stream.end(); };
const json = (response, value) => response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
const server = await serveViewer(process.env.PREVUE_NOTICES_VIEWER_DIR || join(root, 'build/plugin/viewer'), async (path, request, response) => {
  if (path === '/events') {
    await reconnect?.promise;
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write('retry: 100\n\n');
    send(response, { type: 'state', state });
    streams.add(response);
    response.once('close', () => streams.delete(response));
  } else if (path === '/shot.jpg') response.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(image);
  else if (path === '/preview-files.json') json(response, previewFiles);
  else if (path === '/project-files.json') json(response, { files: {} });
  else if (path === '/app.json') json(response, { name: 'Pearl', prevue: '9.9.9', reveal: true });
  else if (path.startsWith('/viewer/')) { posts.push(path); json(response, { ok: true }); }
  else return false;
  return true;
});

let browser, checked = 0;
try {
  browser = await openChrome();
  const { send: command, inject, evaluate } = browser;
  const until = expression => browser.until(`!!(${expression})`);
  const check = async (expression, name) => { assert(await evaluate(`!!(${expression})`), name); console.log(`통과 ${++checked}: ${name}`); };
  const move = (x, y) => command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const center = selector => evaluate(`(r=>({x:r.x+r.width/2,y:r.y+r.height/2}))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`);
  const hover = async selector => { const { x, y } = await center(selector); await move(x, y); };
  const click = async selector => {
    const at = { ...await center(selector), button: 'left', clickCount: 1 };
    for (const type of ['mousePressed', 'mouseReleased']) await command('Input.dispatchMouseEvent', { type, ...at });
  };
  const key = async (name, code, windowsVirtualKeyCode, text) => {
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode, ...(text && { text }) });
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode });
  };
  const escape = () => key('Escape', 'Escape', 27);
  const enter = () => key('Enter', 'Enter', 13, '\r');
  const views = `['galleryView','vacantView','boardView','focusView'].filter(id=>{const e=document.getElementById(id);return e&&!e.hidden}).join()`;
  const toasts = `[...document.querySelector('#strip').children].map(e=>e.textContent)`;
  const opacity = `getComputedStyle(document.querySelector('[data-part=card] [data-part=stage] img')).opacity`;
  const bubble = `document.querySelector('[data-tip-bubble]')`;
  const focused = selector => `document.activeElement===document.querySelector('${selector}')`;
  const vacant = { screen: 'vacant', board: null, vacant: { t: 'vacant.deleted', a: { file: 'Cards.kt' } } };
  const board = { screen: 'board', board: example.board, vacant: null };

  await command('Page.enable');
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await inject(recordPageErrors);
  await command('Page.navigate', { url: server.url });
  await until(`document.querySelector('[data-part=card] [data-part=open]') && document.title==='Cards — Pearl'`);
  await check(`document.querySelectorAll('title').length>=1 && document.querySelector('#brand').dataset.tip==='Prevue 9.9.9' && document.querySelector('#appName').textContent==='Pearl'`, '탭과 앱 이름이 제목에, 버전이 워드마크에 선다');
  await check(`${views}==='boardView' && document.querySelector('#vacantView').getBoundingClientRect().height===0`, '보드에서는 빈 탭 안내가 없다');

  push(vacant);
  await until(`${views}==='vacantView'`);
  await check(`document.querySelector('#vacantMsg').textContent==='Cards.kt was deleted' && document.querySelector('#vacantView').getBoundingClientRect().height>0`, '파일이 지워지면 빈 탭 안내가 보드를 대신한다');
  push({ vacant: { t: 'vacant.noPreview', a: { file: 'Cards.kt' } } });
  await until(`document.querySelector('#vacantMsg').textContent==='Cards.kt has no @Preview'`);
  await check(`${views}==='vacantView'`, '빈 이유가 바뀌면 문구만 바뀐다');
  push(board);
  await until(`${views}==='boardView' && document.querySelector('[data-part=card] [data-part=open]')`);
  await check(`document.querySelector('#vacantView').getBoundingClientRect().height===0 && document.querySelector('#vacantMsg').textContent===''`, '프리뷰가 돌아오면 안내가 걷히고 보드가 선다');

  await until(`${opacity}==='1'`);
  push({ buildPending: true });
  await until(`!document.querySelector('#buildNotice').hidden`);
  await check(`${opacity}==='1' && document.querySelector('#buildNotice').textContent.length>0`, '빌드를 기다리는 동안 안내를 띄우고 그림은 흐리지 않는다');
  push({ buildPending: false });
  await until(`document.querySelector('#buildNotice').hidden`);
  push({ stale: [{ head: 'Cards.kt', why: ['one', 'two'] }] });
  await until(`document.querySelector('#staleBar').getBoundingClientRect().height>20 && ${opacity}==='0.4'`);
  await check(`document.querySelector('#staleRows').textContent==='Cards.ktone · two' && document.querySelector('#status').dataset.state==='error'`, '낡은 그림은 띠와 흐림으로 알린다');
  await evaluate(`(()=>{window.leaving=[];const bar=document.querySelector('#staleBar');const step=()=>{const h=bar.getBoundingClientRect().height;leaving.push([h,document.querySelector('#staleRows').textContent]);if(h>0)requestAnimationFrame(step)};step()})()`);
  push({ stale: [] });
  await until(`document.querySelector('#staleBar').getBoundingClientRect().height===0 && ${opacity}==='1'`);
  await check(`leaving.filter(([h])=>h>0).every(([,text])=>text==='Cards.ktone · two')`, '걷히는 띠는 접힐 때까지 마지막 문구를 지킨다');

  push({ error: 'compile failed' });
  await until(`${toasts}.join()==='compile failed'`);
  for (let n = 0; n < 7; n++) notify({ kind: 'flash', text: `flash ${n}` });
  await until(`${toasts}.at(-1)==='flash 6'`);
  await check(`${toasts}.join()==='compile failed,flash 2,flash 3,flash 4,flash 5,flash 6'`, '연달아 온 알림은 최근 다섯만 쌓인다');
  await until(`${toasts}.join()==='compile failed'`);
  await check(`getComputedStyle(document.querySelector('#strip').firstElementChild).pointerEvents==='auto'`, '잠깐 알림이 걷혀도 오류는 남는다');
  push({ error: null });
  await until(`${toasts}.length===0`);

  await hover('[data-part=card] [data-part=open]');
  await until(`${bubble}.hasAttribute('data-open')`);
  push(vacant);
  await until(`${views}==='vacantView' && !${bubble}.hasAttribute('data-open')`);
  await check(`!document.querySelector('[data-part=card]')`, '떠 있던 툴팁은 대상이 사라지면 닫힌다');
  push(board);
  await until(`document.querySelector('[data-part=card] [data-part=open]')`);
  await move(640, 700);
  await pause(700);
  await hover('[data-part=card] [data-part=open]');
  push(vacant);
  await until(`${views}==='vacantView'`);
  await pause(500);
  await check(`!${bubble}.hasAttribute('data-open')`, '기다리던 툴팁은 대상이 먼저 사라지면 남지 않는다');
  push(board);
  await until(`document.querySelector('[data-part=card] [data-part=open]')`);
  await move(640, 700);

  await evaluate(`document.querySelector('#railOpen').focus()`);
  await key('?', 'Slash', 191, '?');
  await until(`document.querySelector('#help').open && document.querySelector('#help').contains(document.activeElement)`);
  await check(`document.querySelector('#helpBtn').getAttribute('aria-expanded')==='true' && document.querySelector('#help').getAttribute('aria-labelledby')==='helpTitle' && document.querySelector('#help').parentElement===document.body`, '? 로 도움말이 열리고 포커스가 안으로 간다');
  await escape();
  await until(`!document.querySelector('#help').open`);
  await check(`document.querySelector('#helpBtn').getAttribute('aria-expanded')==='false' && ${focused('#railOpen')}`, '키로 연 도움말을 Esc로 닫으면 보던 자리로 포커스가 돌아간다');
  await key('?', 'Slash', 191, '?');
  await until(`document.querySelector('#help').open`);
  await escape();
  await key('?', 'Slash', 191, '?');
  await pause(600);
  await check(`document.querySelector('#help').open && document.querySelector('#help').contains(document.activeElement)`, '닫히는 도중 다시 열면 앞선 닫기 타이머가 닫지 않는다');
  await escape();
  await until(`!document.querySelector('#help').open`);
  await click('#helpBtn');
  await until(`document.querySelector('#help').open && getComputedStyle(document.querySelector('#help')).opacity==='1'`);
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', x: 20, y: 20, button: 'left', clickCount: 1 });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 20, y: 20, button: 'left', clickCount: 1 });
  await until(`!document.querySelector('#help').open`);
  await check('document.activeElement===document.body', '마우스로 연 도움말은 바깥을 눌러 닫고 포커스를 남기지 않는다');

  await key('Tab', 'Tab', 9);
  await evaluate(`document.querySelector('#pjDir').focus()`);
  await enter();
  await until(`document.querySelector('#pjDir').getAttribute('aria-expanded')==='true'`);
  await check(`${focused('#dirCopy')} && document.querySelector('#dirPath').textContent===${JSON.stringify(example.header.repo)} && getComputedStyle(document.querySelector('#dirPop')).visibility==='visible'`, '키로 연 저장소 판은 첫 버튼에 포커스를 둔다');
  await escape();
  await check(`document.querySelector('#pjDir').getAttribute('aria-expanded')==='false' && ${focused('#pjDir')}`, 'Esc로 닫으면 저장소 버튼으로 돌아간다');
  await click('#pjDir');
  await until(`document.querySelector('#pjDir').getAttribute('aria-expanded')==='true'`);
  await check(`!document.querySelector('#dirPop').contains(document.activeElement)`, '마우스로 열면 포커스를 옮기지 않는다');
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 700, button: 'left', clickCount: 1 });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 700, button: 'left', clickCount: 1 });
  await until(`document.querySelector('#pjDir').getAttribute('aria-expanded')==='false'`);
  await click('#pjDir');
  await until(`getComputedStyle(document.querySelector('#dirPop')).transform==='none'`);
  await click('#dirReveal');
  await until(`document.querySelector('#pjDir').getAttribute('aria-expanded')==='false'`);
  assert.deepEqual(posts.filter(path => path === '/viewer/reveal'), ['/viewer/reveal'], 'Finder에서 보기는 요청 하나');
  await click('#pjDir');
  await until(`getComputedStyle(document.querySelector('#dirPop')).transform==='none'`);
  await click('#dirCopy');
  await until(`${toasts}.some(text=>text.includes(${JSON.stringify(example.header.repo)}))`);
  await check(`document.querySelector('#pjDir').getAttribute('aria-expanded')==='false'`, '경로를 복사하면 알림을 띄우고 판을 닫는다');

  await until(`${toasts}.length===0`);
  push({ screen: 'focus', focus: { ...focus, imageUrl: '/shot.jpg', streamUrl: '/shot.jpg', treeUrl: null } });
  const zoomBottom = `parseFloat(getComputedStyle(document.querySelector('#zoomCtl')).bottom)`;
  await until(`${views}==='focusView' && ${zoomBottom}>0`);
  await pause(700);
  const resting = await evaluate(zoomBottom);
  notify({ kind: 'flash', text: 'saved' });
  await until(`${toasts}.join()==='saved'`);
  await until(`${zoomBottom}>${resting}+40`);
  await check(`${toasts}.join()==='saved'`, '집중 화면에서 알림이 뜨면 확대 조작부가 위로 비켜 선다');
  await until(`${toasts}.length===0 && ${zoomBottom}===${resting}`);
  push({ screen: 'board', focus: null });
  await until(`${views}==='boardView'`);

  await evaluate('window.before=true');
  holdReconnect();
  drop();
  await until(`document.querySelector('#status').dataset.state==='error'`);
  await check(`document.querySelector('#statusText').textContent==='Disconnected' && document.querySelector('#status').getAttribute('aria-label')==='Disconnected' && !document.querySelector('#bar').classList.contains('busy') && ${toasts}.length>=1`, '연결이 끊기면 알약과 알림이 알린다');
  reconnect.release();
  await until(`!window.before && document.querySelector('#status')?.dataset.state==='idle' && document.querySelector('[data-part=card] [data-part=open]')`);
  await check(`${toasts}.length===0`, '다시 붙으면 끊김 알림이 걷힌다');

  await evaluate('window.before=true');
  holdReconnect();
  notify({ kind: 'restart' });
  await until(`document.querySelector('#status').dataset.state==='busy'`);
  drop();
  await pause(300);
  await check(`document.querySelector('#statusText').textContent==='Restarting…' && document.querySelector('#bar').classList.contains('busy') && ${toasts}.length===0`, '다시 시작하는 동안은 끊김으로 알리지 않는다');
  state = { ...state, boot: 'notices-2' };
  reconnect.release();
  await until(`!window.before && document.querySelector('#status')?.dataset.state==='idle'`);
  await check(`!document.querySelector('#bar').classList.contains('busy')`, '새 서버에 붙으면 진행 막대가 걷힌다');

  await until(`document.querySelector('[data-part=card] [data-part=open]')`);
  await hover('#helpBtn');
  await evaluate(`dispatchEvent(new PageTransitionEvent('pagehide'))`);
  await pause(500);
  await check(`!${bubble} && !document.querySelector('#pvTipText') && !document.querySelector('#strip') && !document.querySelector('#help')?.open`, '뷰어를 해제하면 툴팁과 기다리던 타이머가 남지 않는다');
  assert.deepEqual(await evaluate('window.__errors'), [], '페이지 오류 없음');
  console.log(`헤더 · 알림 검사 ${checked}개 통과`);
} finally {
  await browser?.close();
  await server.close();
}
