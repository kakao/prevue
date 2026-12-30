import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, pause } from './browser.mjs';
import { previewFilesExample, previewFilesReply } from './preview-files-contract.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const state = JSON.parse(await readFile(join(root, 'src/server/app/src/test/contract/viewer.state.board.json'), 'utf8')).example;
state.selection = null;
const allFiles = previewFilesExample.files.map(file => ({ ...file, module: ':app:impl', shots: null }));
let previewFiles = previewFilesReply('quickopen', { ...previewFilesExample, files: allFiles.filter(file => file.path === state.board.file) });
assert.equal(previewFiles.files.length, 1, '픽스처가 틀렸다 — 보드의 파일이 프리뷰 파일 목록 예제에 없다');
const other = allFiles.find(file => file.functions.includes('BadgePreview'));
assert(other, '픽스처가 틀렸다 — 다른 파일이 프리뷰 파일 목록 예제에 없다');
const focus = JSON.parse(await readFile(join(root, 'src/server/app/src/test/contract/viewer.state.focus.json'), 'utf8')).example.focus;
const streams = new Set();
const push = patch => {
  Object.assign(state, patch, { version: state.version + 1 });
  for (const response of streams) response.write(`data: ${JSON.stringify({ type: 'state', state })}\n\n`);
};
const boardOf = (file, names, at = 0) => ({ ...state.board, file, focus: at,
  groups: names.map((name, index) => ({ ...state.board.groups[0], name, cards: [{ ...state.board.groups[0].cards[0], index, previewId: name, isFocus: index === at }] })) });
const tabOf = file => ({ ...state.tabs[0], key: file, active: true });
let answerOpen = () => ({ ok: true });
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path === '/events') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write(`data: ${JSON.stringify({ type: 'state', state })}\n\n`);
    streams.add(response); request.on('close', () => streams.delete(response));
  } else if (path === '/viewer/open') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(answerOpen()));
  } else if (path === '/viewer/exit') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ ok: true }));
    push({ screen: 'board', focus: null });
  } else if (path === '/gallery/card') {
    response.writeHead(404).end(JSON.stringify({ ok: false }));
  } else if (path === '/preview-files.json' || path === '/project-files.json') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(path === '/preview-files.json' ? previewFiles : { files: {} }));
  } else {
    const file = resolve(root, 'build/plugin/viewer', '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(join(root, 'build/plugin/viewer') + '/')) { response.writeHead(404).end(); return; }
    try {
      const body = await readFile(file);
      response.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' })[extname(file)] || 'application/octet-stream');
      response.end(body);
    } catch { response.writeHead(404).end(); }
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser, checked = 0;
try {
  browser = await openChrome({
    diagnostics: `({errors:__errors,clicks:window.__clicks,bar:document.querySelector('#bar').className,sheet:{hidden:document.querySelector('#qoSheet').hidden,height:document.querySelector('#qoSheet').getBoundingClientRect().height,parent:document.querySelector('#qoSheet').parentElement.id},rows:document.querySelector('#qoIn').innerHTML,hit:(()=>{const r=document.querySelector('#railOpen').getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML})()})`,
  });
  const { send, evaluate, until } = browser;
  const check = async (expression, name) => { assert(await evaluate(expression), name); console.log(`통과 ${++checked}: ${name}`); };
  const click = async selector => {
    const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
  };
  const key = async key => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key });
  };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem(${JSON.stringify('prevue.fold:'+state.board.file)},${JSON.stringify(JSON.stringify(state.board.groups.map(g=>g.name)))});window.__clicks=[];document.addEventListener('click',e=>__clicks.push({id:e.target.closest('[id]')?.id,trusted:e.isTrusted}),true);window.__sent=[];const send=window.fetch;window.fetch=(url,options)=>{if(/^\\/viewer\\/(open|exit)$/.test(url))__sent.push({url,body:JSON.parse(options.body),open:!document.querySelector('#qoSheet').hidden,at:performance.now()});return send(url,options)};window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));` });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await until(`document.querySelector('#rail')?.hidden===false && !!document.querySelector('#railList [role=tab]')`);
  await evaluate(`document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))`);
  await check(`document.querySelector('#panel').hidden`, '보드는 패널(확대 조절)을 숨김');
  const allOpen = `document.querySelectorAll('#cards .card').length===${state.board.groups.reduce((n,g)=>n+g.cards.length,0)} && [...document.querySelectorAll('#cards .card')].every(el=>el.getBoundingClientRect().height>0 && !el.closest('.collapsed'))`;
  await check(allOpen, '옛 접힘 설정이 있어도 보드 카드 전체 표시');
  await check(`!document.querySelector('#foldAll') && !document.querySelector('#cards .chev,#cards .thumbs')`, '보드 접기 버튼과 장식 제거');
  await click('#cards .ghead');
  await check(allOpen, '묶음 제목을 클릭해도 전체 카드 표시');
  await key('['); await key(']');
  await check(allOpen, '옛 접기 단축키를 눌러도 전체 카드 표시');
  await check(`[...document.querySelectorAll('#cards .ghead')].every(el=>!el.hasAttribute('role') && !el.hasAttribute('tabindex') && !el.hasAttribute('aria-expanded'))`, '묶음 제목은 접기 버튼으로 노출하지 않음');
  await check(`!document.querySelector('#help').textContent.includes('Fold')`, '도움말에서 보드 접기 안내 제거');

  for (const selector of ['#railOpen']) {
    await click(selector);
    await until(`document.querySelector('#qoSheet').getBoundingClientRect().height>0 && document.querySelector('#qoIn .qo-row')`);
    await check(`document.activeElement.id==='q' && document.querySelector('#q').checkVisibility()`, `${selector} 실제 클릭으로 검색 입력에 포커스`);
    await check(`document.querySelector('#qoIn .qo-row').checkVisibility()`, `${selector} 검색 결과 표시`);
    await check(`document.querySelector('#qoIn .qo-mod').textContent==='app'`, '모듈은 갤러리처럼 끝의 impl 을 뗀다');
    await key('Escape');
    await until(`document.querySelector('#qoSheet').hidden`);
  }
  await key('/');
  await until(`document.querySelector('#q').checkVisibility()`);
  await check(`document.activeElement.id==='q'`, '키보드 단축키로 검색 열기');
  await key('Escape');
  await until(`document.querySelector('#qoSheet').hidden`);
  await check(`['chooser','qoSheet','qoCurtain','help'].every(id=>document.getElementById(id).parentElement===document.body)`, '공용 패널이 확대 조절과 독립된 본문에 위치');

  await key('/');
  await until(`!document.querySelector('#qoSheet').hidden && document.querySelector('#qoIn .qo-row')`);
  await pause(400);
  await check(`(()=>{const r=document.querySelector('#qoSheet .qo-col').getBoundingClientRect(),bar=document.querySelector('#bar').getBoundingClientRect();return Math.abs(r.left+r.width/2-document.documentElement.clientWidth/2)<=1 && r.top>bar.bottom && r.width===640})()`, '팔레트는 창 가로 가운데, 캡슐 줄 아래에 뜬다');
  await check(`(()=>{const c=document.querySelector('#qoCurtain'),r=c.getBoundingClientRect(),rail=document.querySelector('#rail').getBoundingClientRect(),p=document.querySelector('#qoSheet .qo-col').getBoundingClientRect();
    return getComputedStyle(c).opacity==='1' && Math.round(r.top)===0 && Math.round(r.left)===Math.round(rail.right) && r.right===document.documentElement.clientWidth && r.bottom===document.documentElement.clientHeight
      && document.elementFromPoint(document.documentElement.clientWidth-20,document.documentElement.clientHeight-20)===c && document.querySelector('#qoSheet').contains(document.elementFromPoint(p.left+p.width/2,p.top+p.height/2))})()`, '막이 레일 오른쪽 본문을 덮고 팔레트는 막 위에 있다');
  await click('#qoCurtain');
  await until(`document.querySelector('#qoSheet').hidden && document.querySelector('#qoCurtain').hidden`);
  await check(`document.activeElement.id!=='q'`, '막을 누르면 팔레트가 닫힌다');
  await key('/');
  await until(`!document.querySelector('#qoSheet').hidden`);
  await click('#railList [role=tab]');
  await until(`document.querySelector('#qoSheet').hidden`);
  await check(`(()=>{const c=__clicks.at(-1);return c && c.trusted && document.querySelector('#rail').contains(document.getElementById(c.id))})()`, '막이 덮지 않는 레일을 눌러도 팔레트가 닫히고 누름은 레일에 닿는다');
  await key('/');
  await until(`!document.querySelector('#qoSheet').hidden`);
  await click('#qoSheet .qo-hint');
  await check(`document.activeElement.id==='q'`, '상자의 빈 곳을 눌러도 입력이 포커스를 지킨다');
  await key('Escape');
  await until(`document.querySelector('#qoSheet').hidden`);

  previewFiles = previewFilesReply('quickopen', { ...previewFilesExample, files: allFiles });
  const CARDS = state.board.file;
  const cursor = `document.querySelector('#cards .card.cursor')?.dataset.i`;
  const search = async (query, row) => {
    await key('/');
    await until(`!document.querySelector('#qoSheet').hidden && document.activeElement.id==='q'`);
    await send('Input.insertText', { text: query });
    await until(`document.querySelector('#qoIn .qo-row.sel')?.textContent.includes(${JSON.stringify(row)})`);
  };
  const watchClose = () => evaluate(`(()=>{const sheet=document.querySelector('#qoSheet');window.__closed=0;new MutationObserver((_,o)=>{if(sheet.hidden){__closed=performance.now();o.disconnect()}}).observe(sheet,{attributes:true,attributeFilter:['hidden']})})()`);

  await key('Escape');
  await until(`document.querySelector('#galleryView').hidden===false`);
  await search('Card1', 'Card1');
  await key('Enter');
  await check(`document.querySelector('#qoSheet').hidden`, '지금 탭의 함수를 고르면 팔레트가 바로 닫힌다');
  await until(`document.querySelector('#galleryView').hidden && ${cursor}==='1'`);
  await check(`__sent.length===0`, '지금 탭을 고르면 서버에 보내지 않고 덮인 갤러리를 걷어 그 카드에 커서를 둔다');

  push({ screen: 'focus', focus });
  await until(`!document.querySelector('#focusView').hidden`);
  await pause(600);
  await search('Card0', 'Card0');
  await watchClose();
  await key('Enter');
  await until(`__sent.length===1 && document.querySelector('#qoSheet').hidden && !document.querySelector('#boardView').hidden && ${cursor}==='0'`);
  await check(`__sent[0].url==='/viewer/exit' && __sent[0].open && __closed-__sent[0].at<1500`, '한 장에서 지금 탭을 고르면 나가기를 보내고, 보드가 오면 팔레트를 닫고 그 카드에 커서를 둔다');

  await search('BadgePreview', 'BadgePreview');
  await watchClose();
  answerOpen = () => { push({ board: boardOf(other.path, ['Another', 'BadgePreview']), tabs: [tabOf(other.path)] }); return { ok: true }; };
  await key('Enter');
  await until(`__sent.length===2 && document.querySelector('#qoSheet').hidden && ${cursor}==='1'`);
  assert.deepEqual(await evaluate(`__sent[1].body`), { file: other.path });
  await check(`__sent[1].url==='/viewer/open' && __sent[1].open && __closed-__sent[1].at<1500`, '다른 파일을 고르면 파일만 보내고, 보드가 오면 팔레트를 닫고 고른 함수의 카드에 커서를 둔다');

  answerOpen = () => ({ ok: false, kind: 'none', message: { t: 'open.noPreview', a: { file: 'Cards.kt' } } });
  await search('Card0', 'Card0');
  await key('Enter');
  await until(`__sent.length===3 && document.querySelector('#strip').textContent.includes('Cards.kt')`);
  await pause(1700);
  await check(`!document.querySelector('#qoSheet').hidden && document.querySelector('#q').value==='Card0'`, '열지 못하면 까닭을 알리고 팔레트는 열린 채 남는다');
  await key('Escape'); await key('Escape');
  await until(`document.querySelector('#qoSheet').hidden`);
  push({ board: boardOf(CARDS, ['Card0', 'Card1']), tabs: [tabOf(CARDS)] });
  await until(`!!document.querySelector('#cards .group[data-fn="Card1"]')`);
  await pause(300);
  await check(`${cursor}==='1'`, '열지 못한 고르기는 그 파일이 나중에 열려도 카드로 데려가지 않는다');

  const empty = { ...state, version: state.version + 1, screen: 'empty', tabs: [], board: null, focus: null };
  for (const response of streams) response.write(`data: ${JSON.stringify({ type: 'state', state: empty })}\n\n`);
  await until(`document.querySelector('#galleryView').hidden===false && !!document.querySelector('#galleryView .gcard')`);
  await check(`!document.querySelector('#galleryView .qo-col') && document.querySelector('#qoSheet').hidden`, '탭 0개의 시작 화면은 검색 상자가 아니라 갤러리(D-198)');
  await key('/');
  await until(`!document.querySelector('#qoSheet').hidden && document.querySelector('#qoIn .qo-row')`);
  await check(`document.activeElement.id==='q' && document.querySelector('#galleryView').hidden===false`, '갤러리 위에서도 / 는 같은 팔레트');
  await key('Escape');
  await until(`document.querySelector('#qoSheet').hidden`);
  await check(`__errors.length===0`, '브라우저 오류 없음');
  console.log(`완료: ${checked}개 검사`);
} finally {
  await browser?.close();
  for (const response of streams) response.end();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
