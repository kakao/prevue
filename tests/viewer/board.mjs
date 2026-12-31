import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, pause } from './browser.mjs';
import { previewFilesReply } from './preview-files-contract.mjs';
import { serveViewer } from './server.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const example = async name => JSON.parse(await readFile(join(root, `src/server/app/src/test/contract/viewer.state.${name}.json`), 'utf8')).example;
const state = await example('board');
const { focus } = await example('focus');
const picture = await readFile(join(root, 'tests/viewer/img/PearlListPreview.jpg'));
const [group] = state.board.groups, [card] = group.cards;
state.selection = null;

const DRAWN = 0, FAILED = 1, WAITING = 2, LAST = 3;
const drawn = (index, turn = 1) => ({ ...card, index, previewId: `Card${index}`, label: `Card ${index}`, isFocus: false, ok: true, rendered: true, stale: false,
  failure: null, imageUrl: `/shot.jpg?card=${index}&turn=${turn}`, treeUrl: null, widthDp: 360, heightDp: 780 });
const failed = index => ({ ...drawn(index), ok: false, imageUrl: null, failure: 'NoSuchElementException' });
const waiting = index => ({ ...drawn(index), ok: null, rendered: false, imageUrl: null });
const boardWith = (cards, at = 0) => ({ ...state.board, focus: at,
  groups: cards.map(c => ({ ...group, name: c.previewId, failed: Number(c.ok === false), cards: [{ ...c, isFocus: c.index === at }] })) });
state.board = boardWith([drawn(DRAWN), failed(FAILED), waiting(WAITING), drawn(LAST)]);

const LOST = 'lost';
const streams = new Set(), posts = [], held = new Map();
const push = patch => {
  Object.assign(state, patch, { version: state.version + 1 });
  for (const response of streams) response.write(`data: ${JSON.stringify({ type: 'state', state })}\n\n`);
};
const hold = turn => {
  const { promise, resolve: release } = Promise.withResolvers();
  held.set(String(turn), promise);
  return release;
};
const json = (response, value) => { response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(value)); return true; };
const server = await serveViewer(join(root, 'build/plugin/viewer'), async (path, request, response) => {
  if (path === '/events') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write(`data: ${JSON.stringify({ type: 'state', state })}\n\n`);
    streams.add(response);
    request.on('close', () => streams.delete(response));
    return true;
  }
  if (path === '/shot.jpg') {
    const turn = new URL(request.url, 'http://localhost').searchParams.get('turn');
    await held.get(turn);
    if (turn === LOST) { response.writeHead(404).end(); return true; }
    response.setHeader('Content-Type', 'image/jpeg');
    response.end(picture);
    return true;
  }
  if (path === '/preview-files.json') return json(response, previewFilesReply('board', { ready: true, files: [], composables: [] }));
  if (path === '/project-files.json') return json(response, { files: {} });
  if (!path.startsWith('/viewer/')) return false;
  let body = '';
  for await (const part of request) body += part;
  posts.push([path, JSON.parse(body || '{}')]);
  return json(response, { ok: true });
});

let browser, checked = 0;
try {
  browser = await openChrome();
  const { send, evaluate, until } = browser;
  const check = async (expression, name) => { assert(await evaluate(expression), name); console.log(`통과 ${++checked}: ${name}`); };
  const same = (actual, expected, name) => { assert.deepEqual(actual, expected, name); console.log(`통과 ${++checked}: ${name}`); };
  const key = async name => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code: name }); };
  const at = index => `document.querySelector('#cards [data-part=card][data-i="${index}"]')`;
  const image = index => `${at(index)}.querySelector('[data-part=stage] img:not(.ghost)')`;
  const visible = index => `(i=>!i.hidden && i.naturalWidth>0 && getComputedStyle(i).opacity==='1')(${image(index)})`;
  const blank = index => `(i=>!i.hidden && getComputedStyle(i).opacity==='0')(${image(index)}) && !${at(index)}.innerText.includes("Couldn't draw")`;
  const broken = index => `${image(index)}.hidden && !${image(index)}.getAttribute('src') && ${at(index)}.innerText.includes("Couldn't draw") && ${at(index)}.innerText.includes('NoSuchElementException')`;
  const cursor = index => `document.querySelectorAll('#cards [data-part=card][data-cursor]').length===1 && ${at(index)}.hasAttribute('data-cursor')`;
  const boardShown = `document.querySelector('#boardView')?.hidden===false && document.querySelector('#focusView').hidden`;
  const posted = async expected => {
    for (const end = Date.now() + 3000; !posts.length && Date.now() < end;) await pause(20);
    same(posts.splice(0), [['/viewer/focus', { index: expected }]], `카드 ${expected} 열기를 한 번 보낸다`);
  };
  const enter = async index => {
    push({ screen: 'focus', board: { ...state.board, focus: index }, focus: { ...focus, previewId: `Card${index}`, imageUrl: `/shot.jpg?card=${index}&turn=1`, streamUrl: `/shot.jpg?stream=${index}` } });
    await until(`document.querySelector('#boardView').hidden && !document.querySelector('#focusView').hidden`);
    await pause(700);
  };
  const leave = async () => {
    push({ screen: 'board', focus: null });
    await until(`${boardShown} && !document.querySelector('.morph')`);
    await pause(700);
  };

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
    window.__watching=new Set();const Observer=window.ResizeObserver;
    window.ResizeObserver=class extends Observer{observe(node,...rest){if(node.closest('#boardView'))__watching.add(this);super.observe(node,...rest)}disconnect(){__watching.delete(this);super.disconnect()}};` });
  await send('Page.navigate', { url: server.url });
  await until(`${boardShown} && ${visible(DRAWN)} && ${visible(LAST)}`);

  await check(broken(FAILED), '실패한 카드는 오류를 보인다');
  await check(`(c=>c.innerText.includes('NoSuchElementException'))(${at(WAITING)})===false && ${image(WAITING)}.hidden && !${at(WAITING)}.innerText.includes("Couldn't draw")`, '결과가 오지 않은 카드는 대기로 남는다');
  await check(`[...document.querySelectorAll('#cards [data-part=stage]')].every(s=>s.getBoundingClientRect().height>=120)`, '그림이 없는 카드도 자리를 차지한다');

  await check(cursor(0), '첫 카드에 커서');
  for (const [name, index] of [['ArrowLeft', 0], ['ArrowRight', 1], ['ArrowRight', 2], ['ArrowRight', 3], ['ArrowRight', 3], ['ArrowLeft', 2]]) {
    await key(name);
    await until(cursor(index));
  }
  await check(cursor(2), '← → 로 카드를 옮기고 양 끝에서 멈춘다');
  push({ board: { ...state.board, gen: state.board.gen + 1 } });
  await pause(200);
  await check(cursor(2), '같은 포커스로 새 회차가 와도 고른 카드를 지킨다');
  same(posts.splice(0), [], '카드를 옮기기만 하면 서버에 보내지 않는다');

  await key('Enter');
  await posted(2);
  await evaluate(`${at(LAST)}.querySelector('[data-part=open]').click()`);
  await posted(LAST);
  await until(cursor(LAST));
  await check(cursor(LAST), '▶ 를 누른 카드로 커서가 옮는다');

  for (let turn = 0; turn < 3; turn++) { await enter(LAST); await leave(); }
  await check(`${cursor(LAST)} && ${visible(LAST)}`, '집중 화면에서 돌아오면 그 카드에 커서와 그림이 있다');
  await check(`__watching.size===1`, '여러 번 드나들어도 보드 크기 관찰은 하나다');

  const releaseSwap = hold(2);
  push({ board: boardWith([drawn(DRAWN, 2), failed(FAILED), waiting(WAITING), drawn(LAST)]) });
  await pause(400);
  await check(`${visible(DRAWN)} && ${image(DRAWN)}.src.endsWith('turn=1')`, '새 그림을 받는 동안 이전 그림을 유지한다');
  releaseSwap();
  await until(`${image(DRAWN)}.src.endsWith('turn=2')`);
  await until(`${visible(DRAWN)} && !document.querySelector('#cards .ghost')`);

  const releaseOlder = hold('older');
  push({ board: boardWith([drawn(DRAWN, 'older'), failed(FAILED), waiting(WAITING), drawn(LAST)]) });
  await pause(200);
  push({ board: boardWith([drawn(DRAWN, 'newer'), failed(FAILED), waiting(WAITING), drawn(LAST)]) });
  await until(`${image(DRAWN)}.src.endsWith('turn=newer') && ${visible(DRAWN)}`);
  releaseOlder();
  await pause(500);
  await check(`${image(DRAWN)}.src.endsWith('turn=newer') && ${visible(DRAWN)}`, '늦게 온 이전 회차의 그림이 새 그림을 덮지 않는다');

  push({ board: boardWith([drawn(DRAWN, LOST), failed(FAILED), waiting(WAITING), drawn(LAST)]) });
  await until(`${image(DRAWN)}.src.endsWith('turn=${LOST}') && !document.querySelector('#cards .ghost')`);
  const releaseAfterLost = hold('after-lost');
  push({ board: boardWith([drawn(DRAWN, 'after-lost'), failed(FAILED), waiting(WAITING), drawn(LAST)]) });
  await pause(400);
  await check(blank(DRAWN), '받지 못한 그림 다음의 새 그림은 처음처럼 나타난다');
  releaseAfterLost();
  await until(visible(DRAWN));

  const releaseLate = hold(3);
  push({ board: boardWith([drawn(DRAWN, 3), failed(FAILED), drawn(WAITING, 3), drawn(LAST)]) });
  await pause(200);
  await check(blank(WAITING), '처음 그린 카드는 그림이 올 때까지 빈 칸이다');
  push({ board: boardWith([failed(DRAWN), failed(FAILED), failed(WAITING), drawn(LAST)]) });
  await until(`${broken(DRAWN)} && ${broken(WAITING)}`);
  releaseLate();
  await pause(500);
  await check(`${broken(DRAWN)} && ${broken(WAITING)}`, '실패한 뒤 늦게 온 그림이 오류를 덮지 않는다');

  const releaseRecovery = hold(4);
  push({ board: boardWith([drawn(DRAWN, 4), drawn(FAILED, 4), drawn(WAITING, 4), drawn(LAST)]) });
  await pause(400);
  for (const index of [DRAWN, WAITING]) await check(blank(index), `실패했던 카드 ${index}은 이전 그림 없이 새 그림을 기다린다`);
  releaseRecovery();
  await until([DRAWN, FAILED, WAITING].map(index => `${visible(index)} && ${image(index)}.src.endsWith('turn=4')`).join(' && '));
  await check(`${visible(DRAWN)} && ${visible(FAILED)} && ${visible(WAITING)}`, '새 그림이 오면 보인다');

  for (const width of [480, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await until(`innerWidth===${width}`);
    await pause(300);
    const height = await evaluate(`(cards=>Math.min(480,(cards.clientWidth-parseFloat(getComputedStyle(cards).columnGap))/2*780/360))(document.querySelector('#cards'))`);
    await check(`[...document.querySelectorAll('#cards [data-part=stage]')].every(s=>(r=>r.left>=0 && r.right<=innerWidth && Math.abs(r.width/r.height-360/780)<.001 && Math.abs(r.height-${height})<.1)(s.getBoundingClientRect()))`,
      `${width}px 에서 카드가 ${height.toFixed(1)}px 높이로 비율을 지키며 창 안에 선다`);
  }

  await check(`__errors.length===0`, '브라우저 오류 0');
  await evaluate(`dispatchEvent(new PageTransitionEvent('pagehide'))`);
  await check(`__watching.size===0`, '뷰어를 해제하면 보드 크기 관찰이 끝난다');
  console.log(`총 ${checked}개 통과`);
} finally {
  await browser?.close();
  await server.close();
}
