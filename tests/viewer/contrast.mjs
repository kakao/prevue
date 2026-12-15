import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureContrast } from './contrast-measure.ts';
import { openChrome } from './browser.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pairs = JSON.parse(await readFile(join(root, 'tests/viewer/contrast-pairs.json'), 'utf8'));
const args = process.argv.slice(2);
const plants = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--plant' || !/^[\w-]+=[\w-]+$/.test(args[i + 1] || '')) { console.error('쓰는 법: node tests/viewer/contrast.mjs [--plant <역할>=<역할> …]'); process.exit(2); }
  plants.push(args[++i].split('='));
}
const planted = plants.map(([role, to]) => `--${role}: var(--${to});`).join(' ');
const page = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/tokens.css">
<style>.sheet { background: var(--surface); color: var(--on-surface); } ${planted ? `[data-theme] { ${planted} }` : ''}</style></head>
<body><div class="sheet" data-theme="light"></div><div class="sheet" data-theme="dark"></div></body></html>`;

const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path === '/') { response.setHeader('Content-Type', 'text/html'); response.end(page); }
  else if (path === '/tokens.css') { response.setHeader('Content-Type', 'text/css'); response.end(await readFile(join(root, 'src/clients/viewer/assets/tokens.css'))); }
  else response.writeHead(404).end();
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;

let browser;
let failed = false;
try {
  browser = await openChrome();
  const { send, evaluate, until } = browser;

  await send('Page.enable');
  await send('Page.navigate', { url: origin + '/' });
  await until(`document.readyState==='complete' && getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()!==''`, 5000, null);
  const { rows, missing, unbacked } = await evaluate(`(${measureContrast})(${JSON.stringify(pairs)}, [...document.querySelectorAll('.sheet')])`);
  for (const row of rows) {
    // NaN 은 CDP 를 지나며 null 이 된다.
    const measured = Number.isFinite(row.ratio);
    const verdict = !measured ? '못 잼' : row.need === 0 ? '면제' : row.ratio >= row.need ? '통과' : '미달';
    console.log(`${verdict}  ${row.theme.padEnd(5)}  --${row.fg} 위 --${row.bg}  ${measured ? `${row.ratio.toFixed(2)}:1` : '—'}${row.need ? ` (기준 ${row.need}:1)` : ''}`);
  }
  const misses = rows.filter(r => Number.isFinite(r.ratio) && r.need > 0 && r.ratio < r.need);
  if (missing.length) { failed = true; console.error(`tokens.css 에 없는 역할: ${missing.map(r => `--${r}`).join(' · ')}`); }
  if (unbacked.length) { failed = true; console.error(`바탕이 끝까지 반투명해 잴 수 없는 쌍(bg 끝에 불투명한 면을 둔다): ${unbacked.join(' · ')}`); }
  if (misses.length) { failed = true; console.error(`미달 ${misses.length}개`); }
  if (!failed) console.log(`완료: ${rows.length}개 쌍, 미달 0`);
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(ok => server.close(ok));
}
if (failed) process.exit(1);
