import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, pause, recordPageErrors } from './browser.mjs';
import { attachStore, mouseInput, recordTouchPosts } from './interaction.mjs';
import { previewFilesReply } from './preview-files-contract.mjs';
import { serveViewer } from './server.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const contract = name => readFile(join(root, `src/server/app/src/test/contract/viewer.state.${name}.json`), 'utf8').then(text => JSON.parse(text).example);
const example = await contract('focus');
const onDevice = (await contract('device-android')).focus;
const image = await readFile(new URL('./img/PearlListPreview.jpg', import.meta.url));
for (const group of example.board.groups) {
  for (const card of group.cards) {
    card.imageUrl = '/shot.jpg';
    card.treeUrl = '/tree.json';
  }
}
const focus = { ...example.focus, imageUrl: '/shot.jpg', streamUrl: '/shot.jpg', treeUrl: '/tree.json' };
const deviceFocus = { ...focus, imageUrl: '/shot.jpg?device', streamUrl: '/shot.jpg?device', pxPerDp: onDevice.pxPerDp, size: onDevice.size, systemUi: onDevice.systemUi, deviceInsets: onDevice.deviceInsets };
let state = { ...example, focus, boot: 'input-fixture' };
const previewFiles = previewFilesReply('input', { ready: true, files: [], composables: [] });
const streams = new Set();
const touches = [];
const wheels = [];
let wheelHold = null;
let online = true;
let exits = 0;

const push = (screen, focus) => {
  state = { ...state, screen, focus, version: state.version + 1 };
  for (const stream of streams) sendState(stream);
};
const sendState = stream => stream.write(`data: ${JSON.stringify({ type: 'state', state })}\n\n`);
const json = (response, value) => response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
const server = await serveViewer(process.env.PREVUE_INPUT_VIEWER_DIR || join(root, 'build/plugin/viewer'), async (path, request, response) => {
  switch (path) {
    case '/events':
      if (!online) { response.writeHead(204).end(); break; }
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      sendState(response);
      streams.add(response);
      response.once('close', () => streams.delete(response));
      break;
    case '/shot.jpg':
      response.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(image);
      break;
    case '/tree.json':
      json(response, { composeViewInfo: [] });
      break;
    case '/viewer/touch': {
      assert.equal(request.method, 'POST');
      let body = '';
      for await (const chunk of request) body += chunk;
      touches.push(JSON.parse(body));
      json(response, { ok: true });
      break;
    }
    case '/viewer/wheel': {
      assert.equal(request.method, 'POST');
      let body = '';
      for await (const chunk of request) body += chunk;
      wheels.push(JSON.parse(body));
      if (wheelHold) await wheelHold.promise;
      json(response, { ok: true });
      break;
    }
    case '/viewer/exit':
      exits++;
      push('board', null);
      json(response, { ok: true });
      break;
    case '/preview-files.json':
      json(response, previewFiles);
      break;
    case '/project-files.json':
      json(response, { files: {} });
      break;
    case '/app.json':
      json(response, {});
      break;
    default:
      return false;
  }
  return true;
});

let browser;
try {
  browser = await openChrome();
  const { send, inject, evaluate, until } = browser;
  const mouse = mouseInput(send);
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await inject(recordPageErrors + recordTouchPosts + `
    document.addEventListener('readystatechange', () => {
      if (document.readyState === 'interactive') window.initialShot = document.querySelector('#shot');
    });
  `);
  await send('Page.navigate', { url: server.url });
  await until("!!document.querySelector('#shot')");
  await attachStore(evaluate);
  const center = `(() => {
    const r = document.querySelector('#shot').getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  })()`;
  const ready = () => until(`(() => {
    const { x, y } = ${center};
    const stage = document.querySelector('#stage');
    return window.__store.st?.focus?.interactive && stage.classList.contains('live') &&
      document.querySelector('#shot').naturalWidth > 0 && stage.contains(document.elementFromPoint(x, y));
  })()`);
  await ready();
  assert.ok(await evaluate("!!initialShot && initialShot === document.querySelector('#shot')"), '첫 상태를 받은 뒤에도 미리 그린 기기 이미지 노드 유지');
  const groupLabels = "['devCtl', 'pnSl', 'zoomCtl'].map(id => document.getElementById(id).getAttribute('aria-label'))";
  const initialLabels = await evaluate(groupLabels);
  assert.ok(initialLabels.every(Boolean), '기기 조작부의 접근성 이름');
  await evaluate(`dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))`);
  assert.ok(await evaluate('initialShot.isConnected'), '뒤로 가기 캐시에 들어간 화면은 유지');
  await evaluate("document.querySelector('#helpBtn').click()");
  await until("document.querySelector('#help').open");
  await evaluate(`(async () => {
    const { session } = await import('/js/store.js');
    const first = __store.st;
    dispatchEvent(new PageTransitionEvent('pagehide'));
    if (document.querySelector('#help[open], #help[data-open]')) throw Error('해제한 뷰어의 도움말이 남음');
    if (initialShot.isConnected || __store.st) throw Error('이전 화면이 남음');
    window.oldWrites = [];
    new MutationObserver(records => oldWrites.push(...records)).observe(initialShot, { attributes: true });
    session.receive({ ...first, version: first.version - 1, screen: 'board', focus: null }, false);
    session.show();
    session.receive(first, false);
    session.show();
    await import('/js/viewer.js?remount');
  })()`);
  await ready();
  assert.deepEqual(await evaluate(groupLabels), initialLabels, '재마운트 뒤에도 기기 조작부의 접근성 이름 유지');
  assert.ok(await evaluate(`['#viewer', '#viewer > main', '#shot', '#rail', '#help'].every(s => document.querySelectorAll(s).length === 1)
    && !document.querySelector('#panel').hidden && document.querySelector('#boardView').hidden`), '노드 연결 전 도착한 두 회차 중 최신 집중 화면 하나만 표시');
  await evaluate("document.querySelector('#railOpen').click()");
  await until("!document.querySelector('#qoSheet').hidden && document.activeElement.id === 'q'");
  await evaluate("dispatchEvent(new PageTransitionEvent('pagehide'))");
  assert.ok(await evaluate("!document.querySelector('#qoSheet, #qoCurtain, #q')"), '해제와 함께 빠른 열기와 가림막 제거');
  await evaluate("import('/js/viewer.js?again').then(() => true)");
  await ready();
  assert.ok(await evaluate(`['helpBtn', 'railOpen'].every(id => document.getElementById(id).getAttribute('aria-expanded') === 'false')`), '다시 연결한 두 버튼의 닫힘 상태');
  const at = await evaluate(center);
  const moved = { ...at, y: at.y + 30 };
  const observed = async () => (await evaluate('window.__touches')).map(touch => touch.type);
  const expect = async (start, types, label) => {
    const end = Date.now() + 5000;
    while (touches.length < start + types.length && Date.now() < end) await pause(20);
    assert.deepEqual(touches.slice(start).map(touch => touch.type), types, label);
    assert.deepEqual((await observed()).slice(start), types, label);
  };

  await mouse.move(at);
  await mouse.press(at);
  await expect(0, ['press'], '드래그 시작 누름');
  await mouse.move(moved, 0, 1);
  await expect(0, ['press', 'drag'], '움직인 좌표 전송');
  await evaluate("window.dispatchEvent(new Event('blur'))");
  await expect(0, ['press', 'drag', 'release'], 'blur 뒤 mouseup 전에 release 전송');
  await mouse.release(moved);
  await mouse.click(await evaluate(center));
  await expect(0, ['press', 'drag', 'release', 'press', 'release'], 'blur 뒤 실제 mouseup은 추가 release를 보내지 않는다');
  assert.deepEqual(touches.slice(2, 3), [{ ...touches[1], type: 'release' }], 'blur는 마지막 드래그 좌표에서 뗀다');
  assert.notDeepEqual([touches[0].x, touches[0].y], [touches[1].x, touches[1].y], '드래그가 누른 좌표를 바꿨다');

  const repeat = touches.length;
  await mouse.press(at);
  await mouse.press(moved);
  await mouse.release(moved);
  await expect(repeat, ['press', 'release', 'press', 'release'], '두 번 누르면 첫 터치를 먼저 뗀다');

  const esc = touches.length;
  await mouse.press(at);
  await expect(esc, ['press'], 'Esc 전에 실제 누름 전송');
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape' });
  await until("window.__store.st?.screen === 'board' && document.querySelector('#focusView').hidden");
  await mouse.release(at);
  push('focus', focus);
  await ready();
  const reopened = await evaluate(center);
  assert.equal(exits, 1, '재마운트 뒤 Esc 한 번에 나가기 한 번');
  assert.equal(await evaluate('oldWrites.length'), 0, '해제한 기기 이미지에 다시 쓰지 않음');
  await mouse.click(reopened);
  await expect(esc, ['press', 'press', 'release'], 'Esc 뒤 mouseup은 추가 터치를 보내지 않는다');

  const releaseHold = () => {
    const hold = wheelHold;
    wheelHold = null;
    hold?.resolve();
  };
  const armHold = () => {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    wheelHold = { promise, resolve };
  };
  const waitWheels = async (count) => {
    const end = Date.now() + 5000;
    while (wheels.length < count && Date.now() < end) await pause(20);
  };

  armHold();
  await mouse.wheel(reopened, 0, 20);
  await waitWheels(1);
  await mouse.wheel(reopened, 0, 30);
  await mouse.wheel(reopened, 0, 40);
  releaseHold();
  await waitWheels(2);
  assert.equal(wheels.length, 2, '한 자리에서 대기 중 연속 휠은 하나로 합친다');
  const scale = wheels[0].dy / 20;
  assert.ok(Math.abs(wheels[1].dy - 70 * scale) < 1e-6, '한 자리에서 합쳐진 휠 델타');
  assert.deepEqual([wheels[0].x, wheels[0].y], [wheels[1].x, wheels[1].y], '한 자리 휠 좌표');

  const other = { x: reopened.x + 20, y: reopened.y + 40 };
  const moveStart = wheels.length;
  armHold();
  await mouse.wheel(reopened, 0, 10);
  await waitWheels(moveStart + 1);
  await mouse.wheel(reopened, 0, 15);
  await mouse.wheel(other, 0, 25);
  await mouse.wheel(reopened, 0, 35);
  releaseHold();
  await waitWheels(moveStart + 4);
  const movedWheels = wheels.slice(moveStart);
  assert.equal(movedWheels.length, 4, '좌표가 바뀐 휠은 순서대로 나누어 전송한다');
  assert.ok(movedWheels[2].x > movedWheels[1].x && movedWheels[2].y > movedWheels[1].y, '이동한 자리의 휠 좌표가 앞선 자리와 다르다');
  assert.deepEqual(
    movedWheels.map(w => [w.x, w.y]),
    [
      [wheels[0].x, wheels[0].y],
      [wheels[0].x, wheels[0].y],
      [movedWheels[2].x, movedWheels[2].y],
      [wheels[0].x, wheels[0].y],
    ],
    '이동하며 굴린 휠의 좌표 순서'
  );
  [10, 15, 25, 35].forEach((delta, i) => {
    assert.ok(Math.abs(movedWheels[i].dy - delta * scale) < 1e-6, `이동 중 휠 ${i} 델타`);
  });
  assert.deepEqual(wheels, await evaluate('window.__wheels'), '브라우저가 보낸 휠 POST 순서와 서버가 받은 순서가 같다');

  const deviceSpot = () => evaluate(`(() => {
    const shot = document.querySelector('#shot'), box = shot.getBoundingClientRect();
    const width = Number(shot.dataset.fullW) || shot.naturalWidth, height = Number(shot.dataset.fullH) || shot.naturalHeight;
    const scale = Math.min(box.width / width, box.height / height);
    return { x: box.left + width * .3 * scale, y: box.top + height * .4 * scale, devicePxPerPixel: 1 / scale };
  })()`);
  const pct = () => evaluate("document.querySelector('#zoomPct').textContent");
  const tapSpot = async () => {
    const start = touches.length, spot = await deviceSpot();
    await mouse.click({ x: spot.x, y: spot.y });
    await expect(start, ['press', 'release'], '한 번 눌러 누름과 뗌이 한 번씩');
    return { ...touches[start], allowed: spot.devicePxPerPixel + 1 };
  };
  const wheelSpot = async deltaY => {
    const start = wheels.length, spot = await deviceSpot();
    await mouse.wheel({ x: spot.x, y: spot.y }, 0, deltaY);
    await waitWheels(start + 1);
    await pause(100);
    assert.equal(wheels.length, start + 1, '한 번 굴려 휠이 한 번');
    return { ...wheels[start], devicePxPerPixel: spot.devicePxPerPixel, allowed: spot.devicePxPerPixel + 1 };
  };
  const pinch = async deltaY => {
    const before = await pct(), { x, y } = await deviceSpot();
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers: 2 });
    await until(`document.querySelector('#zoomPct').textContent !== ${JSON.stringify(before)}`);
  };
  const sameSpot = (actual, wanted, label) => {
    for (const axis of ['x', 'y']) assert.ok(Math.abs(actual[axis] - wanted[axis]) <= Math.max(actual.allowed, wanted.allowed), `${label} ${axis}: ${actual[axis]} ${wanted[axis]}`);
  };
  const fitted = await tapSpot();
  for (const [deltaY, name] of [[-60, '확대'], [200, '축소']]) {
    await pinch(deltaY);
    sameSpot(await tapSpot(), fitted, `${name}한 뒤 같은 지점의 터치`);
    const rolled = await wheelSpot(30);
    sameSpot(rolled, fitted, `${name}한 뒤 같은 지점의 휠`);
    assert.ok(Math.abs(rolled.dy - 30 * rolled.devicePxPerPixel) < .5, `${name}한 배율만큼 굴린 거리: ${rolled.dy} ${rolled.devicePxPerPixel}`);
  }
  for (let entry = 0; entry < 3; entry++) {
    push('board', null);
    await until("document.querySelector('#focusView').hidden");
    push('focus', focus);
    await ready();
  }
  sameSpot(await tapSpot(), fitted, '여러 번 다시 들어온 뒤 같은 지점의 터치');
  sameSpot(await wheelSpot(30), fitted, '여러 번 다시 들어온 뒤 같은 지점의 휠');

  const pressKey = async (name, code = name) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code, ...(name === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); };
  const press = async id => {
    const at = await evaluate(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await mouse.click(at);
  };
  const byKeyboard = async id => { await evaluate(`document.getElementById('${id}').focus()`); await pressKey('Enter'); };
  const menus = { zoomPct: 'zoomMenu', pnSum: 'pnBody', dcRot: 'dcOrientMenu' };
  const opened = (id, on = true) => until(`(() => {
    const button = document.getElementById('${id}'), menu = getComputedStyle(document.getElementById('${menus[id]}'));
    return button.getAttribute('aria-expanded') === '${on}' && (menu.visibility === 'visible') === ${on};
  })()`);
  const focused = id => until(`document.activeElement === ${id ? `document.getElementById('${id}')` : 'document.body'}`);
  const inFocusScreen = async label => assert.ok(await evaluate("!document.querySelector('#focusView').hidden && __store.st.screen === 'focus'"), label);
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
  push('focus', deviceFocus);
  await until("!document.querySelector('#devCtl').hidden && !document.querySelector('#dcRot').disabled && !document.querySelector('#resizeScene').classList.contains('preparing')");
  await ready();

  const titlePlace = () => evaluate("['--ws-left', '--ws-max'].map(name => parseFloat(document.querySelector('#wsTitle').style.getPropertyValue(name)))");
  const width = async value => {
    await send('Emulation.setDeviceMetricsOverride', { width: value, height: 800, deviceScaleFactor: 1, mobile: false });
    await until(`innerWidth === ${value}`);
    await pause(150);
  };
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  push('board', null);
  await until("document.querySelector('#focusView').hidden");
  push('focus', deviceFocus);
  await ready();
  await until("['#back', '#wsTitle'].every(id => document.querySelector(id).getAnimations().every(animation => animation.playState === 'finished')) && document.querySelector('#resizeScene').classList.contains('at-rest')");
  await pause(300);
  const entered = await titlePlace();
  await width(990);
  await width(1000);
  const refitted = await titlePlace();
  assert.ok(entered.every((value, i) => Number.isFinite(value) && Math.abs(value - refitted[i]) < .1), `들어오는 모션이 끝난 뒤 제목 자리: ${entered} ${refitted}`);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

  await evaluate("window.started = []; addEventListener('animationstart', event => started.push(event.target.id))");
  push('board', null);
  await until("document.querySelector('#focusView').hidden");
  push('focus', deviceFocus);
  await ready();
  await until("['back', 'wsTitle'].every(id => started.includes(id))");

  for (const type of ['keyDown', 'keyUp']) {
    if (type === 'keyUp') {
      await mouse.press(await evaluate(center));
      assert.ok(await evaluate("document.querySelector('#stage').classList.contains('panning')"), 'Space를 누른 채 끌면 그림을 옮긴다');
    }
    await send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space' });
  }
  const unpanned = touches.length;
  await mouse.press(await evaluate(center));
  await expect(unpanned, ['press'], '뗌을 놓친 이동 뒤의 누름');
  assert.ok(!await evaluate("document.querySelector('#stage').classList.contains('panning')"), '뗌을 놓친 이동은 다음 누름에서 끝난다');
  await mouse.release(await evaluate(center));
  await expect(unpanned, ['press', 'release'], '뗌을 놓친 이동 뒤에도 한 번 눌러 한 번씩');

  await press('zoomPct');
  await opened('zoomPct');
  await evaluate("document.querySelector('#zoomMenu [data-z=\"fit\"]').focus()");
  await pressKey('Escape');
  await opened('zoomPct', false);
  await focused(null);
  await byKeyboard('zoomPct');
  await opened('zoomPct');
  await evaluate("document.querySelector('#zoomMenu [data-z=\"fit\"]').focus()");
  await pressKey('Escape');
  await opened('zoomPct', false);
  await focused('zoomPct');
  await inFocusScreen('Esc는 배율 메뉴만 닫는다');

  await byKeyboard('pnSum');
  await opened('pnSum');
  await byKeyboard('zoomPct');
  await opened('zoomPct');
  await pressKey('Escape');
  await opened('zoomPct', false);
  await opened('pnSum');
  await evaluate("document.querySelector('#pnPick [data-sel=\"size\"]').focus()");
  await pressKey('Escape');
  await opened('pnSum', false);
  await focused('pnSum');
  await inFocusScreen('Esc는 배율 메뉴 다음에 기기 메뉴를 닫는다');

  await byKeyboard('pnSum');
  await opened('pnSum');
  await byKeyboard('dcRot');
  await opened('dcRot');
  await opened('pnSum', false);
  await until("document.activeElement.getAttribute('aria-checked') === 'true' && !!document.activeElement.dataset.orientation");
  await byKeyboard('pnSum');
  await opened('pnSum');
  await opened('dcRot', false);

  const blank = { x: 500, y: 790 };
  await mouse.click(blank);
  await opened('pnSum', false);
  for (const id of ['zoomPct', 'dcRot']) {
    await press(id);
    await opened(id);
    await mouse.click(blank);
    await opened(id, false);
  }

  await press('dcRot');
  await opened('dcRot');
  push('focus', { ...deviceFocus, size: null, deviceInsets: null });
  await until("document.querySelector('#devCtl').hidden && document.querySelector('#dcRot').getAttribute('aria-expanded') === 'false'");
  push('focus', deviceFocus);
  await until("!document.querySelector('#devCtl').hidden");
  await opened('dcRot', false);

  await until("!document.querySelector('#pnSum').disabled");
  await byKeyboard('pnSum');
  await opened('pnSum');
  push('board', null);
  await until("document.querySelector('#focusView').hidden && document.querySelector('#panel').hidden && document.querySelector('#zoomCtl').hidden");
  push('focus', focus);
  await ready();
  await opened('pnSum', false);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await ready();

  const zoomBottom = "document.querySelector('#zoomCtl').getBoundingClientRect().bottom";
  await evaluate("import('/js/capsule.js').then(({ flash }) => flash('알림'))");
  await until("document.querySelector('#strip')?.checkVisibility({ visibilityProperty: true }) && document.querySelector('#strip').getBoundingClientRect().height > 0");
  await until(`${zoomBottom} <= document.querySelector('#strip').getBoundingClientRect().top + 1`);

  const disconnected = touches.length;
  online = false;
  for (const stream of streams) stream.end();
  await until('window.__store.st === null');
  await mouse.click(reopened);
  assert.deepEqual((await observed()).slice(disconnected), [], '연결 종료 후 새 누름은 터치로 전송되지 않는다');
  assert.deepEqual(touches.map(touch => touch.type), await observed(), '브라우저가 보낸 POST 순서와 서버가 받은 순서가 같다');
  assert.deepEqual(await evaluate('window.__errors'), [], '브라우저 예외 없음');
  console.log('완료: blur · 연속 누름 · Esc · 휠 좌표 · 확대한 좌표 · 다시 들어온 입력 · 메뉴 닫기 · 제목 자리 · 알림을 비키는 배율 · 서버 연결 종료');
} finally {
  try { await browser?.close(); }
  finally { await server.close(); }
}
