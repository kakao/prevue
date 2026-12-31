
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { platform, arch, cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { serverFetch, viewerFile, requireServer, toBoard } from './prevue-server.mjs';
import { openChrome } from './browser.mjs';
import { attachStore } from './interaction.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const viewer = args[0];
assert(viewer && !viewer.startsWith('--'), 'node tests/viewer/baseline.mjs <전용 Pearl 뷰어 URL> [--samples 30] [--output 파일] [--check 기준 JSON]');
assert(typeof WebSocket === 'function', 'Node 22 이상이 필요하다');
assert(['localhost', '127.0.0.1', '[::1]'].includes(new URL(viewer).hostname), '전용 로컬 픽스처에서만 실행한다');
await requireServer(viewer);
const samples = Number(option('--samples', 30));
assert(Number.isInteger(samples) && samples >= 10, '--samples는 10 이상의 정수');
const output = resolve(option('--output', join(root, '.cache/viewer-baseline', `${Date.now()}.json`)));
const files = async dir => (await Promise.all((await readdir(dir, { withFileTypes: true })).map(entry => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? files(path) : /\.(js|css)$/.test(entry.name) ? [path] : [];
}))).flat();
const assets = await Promise.all((await files(join(root, 'build/plugin/viewer'))).sort().map(async path => {
  const data = await readFile(path);
  return { file: path.slice(root.length + 1), rawBytes: data.length, gzipBytes: gzipSync(data, { level: 9 }).length };
}));
const size = {
  rawBytes: assets.reduce((sum, asset) => sum + asset.rawBytes, 0),
  gzipBytes: assets.reduce((sum, asset) => sum + asset.gzipBytes, 0),
  assets,
};

function instrument() {
  window.__bench = { errors: [], warnings: [], serial: 0 };
  const bench = window.__bench;
  addEventListener('error', event => {
    const list = event.message === 'ResizeObserver loop completed with undelivered notifications.' ? bench.warnings : bench.errors;
    list.push(event.message);
  });
  addEventListener('unhandledrejection', event => bench.errors.push(String(event.reason)));
  const matches = state => {
    const board = document.querySelector('#boardView');
    const focus = document.querySelector('#focusView');
    const tab = document.querySelector('#railList [aria-selected="true"]');
    if (tab?.dataset.key !== state.tabs.find(tab => tab.active)?.key) return false;
    if (state.screen === 'board') {
      const cards = state.board.groups.flatMap(group => group.cards);
      if (!board || board.hidden || !focus?.hidden || document.querySelectorAll('#cards [data-part=card]').length !== cards.length) return false;
      return cards.every(card => {
        const node = document.querySelector('#cards [data-part=card][data-i="' + card.index + '"]');
        return node && (node.querySelector('[data-part=name]')?.textContent ?? '') === card.label &&
          (!card.ok || node.querySelector('[data-part=stage] img')?.dataset.url === card.imageUrl);
      });
    }
    return state.screen === 'focus' && focus && !focus.hidden && board?.hidden &&
      document.querySelector('#wsName')?.textContent === (state.focus.name || state.focus.fn || state.focus.previewId) &&
      document.querySelector('#shot')?.dataset.url?.startsWith(state.focus.streamUrl || state.focus.imageUrl);
  };
  const observe = () => {
    const p = bench.pending;
    if (!p || document.querySelector('#who')?.textContent !== p.marker || !matches(p.state)) return;
    const domMs = performance.now() - p.arrived;
    bench.pending = null;
    clearTimeout(p.timer);
    p.resolve({ domMs, version: p.state.version });
  };
  new MutationObserver(observe).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  bench.replay = state => new Promise((resolve, reject) => {
    if (bench.pending) throw Error('겹친 측정');
    const marker = 'viewer-baseline-' + ++bench.serial;
    const next = { ...state, boot: window.__boot, version: window.__store.st.version + 1, who: marker };
    const timer = setTimeout(() => { bench.pending = null; reject(Error('DOM 반영 시간 초과: ' + marker)); }, 10000);
    bench.pending = { marker, state: next, timer, resolve };
    const data = JSON.stringify({ type: 'state', state: next });
    bench.pending.arrived = performance.now();
    window.__events.dispatchEvent(new MessageEvent('message', { data }));
  });
  bench.idle = () => new Promise((resolve, reject) => {
    const end = performance.now() + 10000;
    const check = () => {
      const moving = document.getAnimations().some(animation => animation.playState === 'running' && animation.effect?.getTiming().iterations !== Infinity);
      if (!moving && !document.querySelector('.morph') && !document.documentElement.classList.contains('vt-tab') && !document.documentElement.classList.contains('vt-workspace')) {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      } else if (performance.now() > end) reject(Error('전환 완료 대기 시간 초과: ' + document.documentElement.className));
      else setTimeout(check, 20);
    };
    check();
  });
}

let browser, initial, openedKey;
const post = async (path, body = {}) => {
  const response = await serverFetch(new URL(path, viewer), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert(response.ok, `${path}: HTTP ${response.status}`);
  const result = await response.json();
  assert(result.ok !== false, JSON.stringify(result));
  return result;
};
try {
  browser = await openChrome({ timeout: 30_000, wait: 30_000, diagnostics: null, shared: false });
  const { send, evaluate, until } = browser;
  const settledState = async condition => {
    await until(`(state=>!!state && !state.busy && (${condition}))(__store.st)`);
    return evaluate('structuredClone(__store.st)');
  };
  const stateOf = file => settledState(`state.screen==='board' && state.board?.file===${JSON.stringify(file)} && state.board.groups.every(g=>g.cards.every(c=>c.rendered && c.ok))`);
  const replay = async state => {
    const result = await evaluate(`__bench.replay(${JSON.stringify(state)})`);
    await evaluate('__bench.idle()');
    return result;
  };
  const status = await serverFetch(new URL('/status', viewer)).then(response => response.json());
  assert.equal(status.root, join(root, 'plugin'), '이 체크아웃의 서버');
  const current = await serverFetch(new URL('/viewer/state', viewer)).then(response => response.json());
  const fixture = resolve(root, 'fixtures/pearl/feature/pearl/src/main/kotlin/com/example/pearl/feature/pearl');
  assert.equal(current.board?.file, join(fixture, 'AdaptivePreviews.kt'), '이 체크아웃의 AdaptivePreviews.kt 전용 서버');
  initial = await toBoard(viewer);
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: 'light' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${instrument.toString()})()` });
  const url = new URL(viewer); url.searchParams.set('lang', 'en');
  await send('Page.navigate', { url: viewerFile(url.href) });
  await until(`document.readyState==='complete' && !!window.__events`);
  await attachStore(evaluate);
  await stateOf(initial.board.file);
  const boardFile = join(fixture, 'PearlPreviews.kt');
  await post('/viewer/open', { file: boardFile });
  const board = await stateOf(boardFile);
  const active = board.tabs.find(tab => tab.active);
  if (!initial.tabs.some(tab => tab.key === active.key)) openedKey = active.key;
  assert.equal(board.board.groups.flatMap(group => group.cards).length, 30, 'Pearl 보드 30장');
  await post('/viewer/focus', { index: board.board.groups[0].cards[0].index });
  const focus = await settledState(`state.screen==='focus' && state.focus?.streamUrl`);
  await post('/viewer/exit');
  await stateOf(boardFile);
  await post('/viewer/tab', { key: initial.tabs.find(tab => tab.active).key });
  const other = await stateOf(initial.board.file);
  await evaluate('window.__replaying=true');
  const scenarios = { board: [board], focus: [focus], tab: [board, other] };
  const results = {};
  for (const [name, states] of Object.entries(scenarios)) {
    console.error(`측정: ${name} (예열 5회 + ${samples}회)`);
    await replay(states.at(-1));
    for (let i = 0; i < 5; i++) await replay(states[i % states.length]);
    const values = [];
    for (let i = 0; i < samples; i++) {
      const state = states[(i + 5) % states.length];
      values.push(Number((await replay(state)).domMs.toFixed(3)));
    }
    const sorted = [...values].sort((a, b) => a - b);
    results[name] = {
      samplesMs: values, medianMs: sorted[Math.ceil(sorted.length * .5) - 1], p90Ms: sorted[Math.ceil(sorted.length * .9) - 1], maxMs: sorted.at(-1),
      cards: states.map(state => state.board.groups.flatMap(group => group.cards).length),
    };
  }
  assert.deepEqual(await evaluate('__bench.errors'), [], '브라우저 오류 0');
  const result = {
    format: 1, measuredAt: new Date().toISOString(), revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    environment: { platform: platform(), arch: arch(), cpu: cpus()[0].model, node: process.version, browser: (await send('Browser.getVersion')).product, viewport: [1440, 900], deviceScaleFactor: 1, reducedMotion: false },
    harnessSha256: createHash('sha256').update(await readFile(fileURLToPath(import.meta.url))).digest('hex'),
    method: 'synthetic message replay through the viewer state handler; real Pearl states; version and who marker replaced; arrival before JSON parse to matching DOM MutationObserver; signature check, image load and animation completion excluded',
    size, scenarios: results, warnings: await evaluate('__bench.warnings'),
  };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ output, rawBytes: size.rawBytes, gzipBytes: size.gzipBytes, warnings: result.warnings.length, scenarios: Object.fromEntries(Object.entries(results).map(([name, value]) => [name, { medianMs: value.medianMs, p90Ms: value.p90Ms }])) }, null, 2));
  if (args.includes('--check')) {
    const baseline = JSON.parse(await readFile(resolve(option('--check')), 'utf8'));
    assert(size.rawBytes <= baseline.limits.rawBytes, `JS+CSS 원본 ${size.rawBytes} > ${baseline.limits.rawBytes}`);
    assert(size.gzipBytes <= baseline.limits.gzipBytes, `JS+CSS gzip ${size.gzipBytes} > ${baseline.limits.gzipBytes}`);
    for (const [name, value] of Object.entries(results)) assert(value.p90Ms <= baseline.limits.p90Ms[name], `${name} p90 ${value.p90Ms} > ${baseline.limits.p90Ms[name]}`);
    console.error('기준선 상한 통과');
  }
} finally {
  try {
    await browser?.close();
  } finally {
    if (initial) {
      await post('/viewer/exit');
      if (openedKey) await post('/viewer/close', { key: openedKey });
      await post('/viewer/tab', { key: initial.tabs.find(tab => tab.active).key });
      await toBoard(viewer);
    }
  }
}
