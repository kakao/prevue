import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openChrome, recordPageErrors } from './browser.mjs';

const dir = await mkdtemp(join(tmpdir(), 'prevue-local-'));
const access = { port: 12345, secret: '0'.repeat(64), query: 'prepare=1&id=offline' };
try {
  for (const name of ['viewer', 'prepare']) {
    const template = await readFile(`build/plugin/viewer/local-${name}.html`, 'utf8');
    const file = join(dir, name + '.html');
    await writeFile(file, template.replace('__PREVUE_ACCESS__', JSON.stringify(access)));
    const url = pathToFileURL(file).href;
    const browser = await openChrome();
    try {
      const { on, send, until, evaluate } = browser;
      const external = [];
      on('Network.requestWillBeSent', ({ request }) => {
        if (request.url !== url && !request.url.startsWith('data:') && request.url !== `http://127.0.0.1:${access.port}/viewer/request`) external.push(request.url);
      });
      await send('Network.enable');
      await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      await send('Page.enable');
      await send('Page.addScriptToEvaluateOnNewDocument', { source: recordPageErrors });
      await send('Page.navigate', { url });
      await until(`document.querySelector('#preparation')?.dataset.screen==='failure'`);
      assert(await evaluate(`document.fonts.load('14px Pretendard').then(f=>f.length===1)`));
      assert(await evaluate(`!document.querySelector('script[src],link[rel="stylesheet"]')`));
      assert(await evaluate(`getComputedStyle(document.querySelector('#preparation [data-spinner]')).width==='14px'`));
      assert.deepEqual(await evaluate('window.__errors'), []);
      assert.deepEqual(external, []);
      console.log(`통과: 단독 ${name} 화면은 오프라인에서도 글꼴과 스피너 스타일을 포함하고 연결 실패를 표시한다`);
    } finally { await browser.close(); }
  }
} finally { await rm(dir, { recursive: true, force: true }); }
