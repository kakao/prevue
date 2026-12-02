import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openChrome } from './browser.mjs';

// 검사마다 받는 브라우저 컨텍스트가 저장소 · 쿠키를 나누는지 본다. 데몬 없이 돈다: node tests/viewer/isolation.mjs
// 검사들은 각자 무작위 포트로 서버를 띄워 출처가 달라 새는 것이 드러나지 않는다 — 그래서 같은 출처에 두 세션을 연다.
const server = createServer((_, response) => { response.setHeader('Content-Type', 'text/html'); response.end('<!doctype html><title>isolation</title>'); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}/`;
const sharing = process.env.PREVUE_CHROME_SHARED !== '0';
const left = `({storage:localStorage.getItem('prevue.isolation'),cookie:document.cookie})`;

let first, second, checked = 0;
const ok = (value, name) => { assert(value, name); console.log(`통과 ${++checked}: ${name}`); };
const visit = async page => {
  await page.send('Page.enable');
  await page.send('Page.navigate', { url: origin });
  await page.until(`document.readyState==='complete'`, 5000, null);
};
try {
  first = await openChrome();
  await visit(first);
  await first.evaluate(`localStorage.setItem('prevue.isolation','1');document.cookie='prevue_isolation=1; max-age=600; path=/';true`);

  const { targetId } = await first.send('Target.createTarget', { url: 'about:blank' });
  const sibling = await first.connect(targetId);
  await visit(sibling);
  const seen = await sibling.evaluate(left);
  ok(seen.storage === '1' && seen.cookie.includes('prevue_isolation=1'), '같은 검사의 새 탭은 남긴 저장소 · 쿠키를 본다');

  second = await openChrome();
  await visit(second);
  const leaked = await second.evaluate(left);
  ok(leaked.storage === null && leaked.cookie === '', '다른 검사는 남긴 저장소 · 쿠키를 보지 못한다');

  if (sharing) {
    const { targetInfo } = await second.send('Target.getTargetInfo');
    const { targetInfos } = await first.send('Target.getTargets');
    ok(targetInfos.some(target => target.targetId === targetInfo.targetId), '두 검사가 같은 브라우저 본체에 붙는다');
  }
} finally {
  await first?.close();
  await second?.close();
  server.closeAllConnections();
  server.close();
}
