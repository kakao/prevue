// 크기 조절 손잡이 끌기의 손 대비 그림 시차를 잰다 — 합성 포인터 끌기 중 /viewer/resize 요청 시각과
// #shot 비율(naturalWidth / naturalHeight)이 요청 비율에 닿는 시각의 차(중앙값 · p95 · 최대)를 낸다.
//
//   node tools/resize-drag-lag.mjs <전용 프리뷰 서버 URL> [--index=0] [--size=360x780] [--dpr=2] [--steps=12] [--interval=16] [--dx=-5] [--dy=0] [--runs=3] [--headed]
//
// 데몬은 이 체크아웃의 plugin/bin/prevue 로 띄운 fixtures/pearl 이어야 한다(python3 tools/viewer-up.py).
import { requireDaemon, toBoard } from '../tests/viewer/daemon.mjs';
import { openChrome, pause } from '../tests/viewer/browser.mjs';

const viewer = process.argv[2];
const args = Object.fromEntries(process.argv.slice(3).map(a => { const [k, v = '1'] = a.replace(/^--/, '').split('='); return [k, v]; }));
if (!viewer) { console.error('node tools/resize-drag-lag.mjs <URL>'); process.exit(2); }
await requireDaemon(viewer);

const index = Number(args.index || 0);
const baseSize = args.size || '360x780';
const dpr = Number(args.dpr || 2);
const steps = Number(args.steps || 12);
const interval = Number(args.interval || 16);
const dx = Number(args.dx ?? -5);
const dy = Number(args.dy ?? 0);
const runs = Number(args.runs || 3);

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] ?? 0;
const stats = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: sorted.length,
    median: +percentile(sorted, 0.5).toFixed(1),
    p95: +percentile(sorted, 0.95).toFixed(1),
    max: +(sorted[sorted.length - 1] ?? 0).toFixed(1),
  };
};

let browser;
try {
  browser = await openChrome({
    headed: Boolean(args.headed),
    args: ['--window-size=1440,900'],
    timeout: 20_000,
    wait: 30_000,
    poll: 80,
    diagnostics: null,
  });
  const { send, evaluate, until } = browser;
  const post = (path, body = {}) => fetch(new URL(path, viewer), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(r => r.json());

  await toBoard(viewer);
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: dpr, mobile: false });
  await send('Page.navigate', { url: viewer });
  await until('!!document.querySelector("#shot")');
  await evaluate('import("/js/store.js").then(m => window.__store = m.store)');
  await until('!!window.__store && !!__store.st');

  const ready = () => until(
    '__store.st.focus?.interactive && !__store.st.busy && !__store.st.error '
    + '&& !document.querySelector("#stage").classList.contains("resize-hidden") '
    + '&& document.querySelector("#resizeScene").classList.contains("at-rest") '
    + '&& document.querySelector("#shot").naturalWidth > 0 '
    + '&& getComputedStyle(document.querySelector("#rlGrip")).display !== "none"',
  );

  const allLags = [];
  const runRows = [];

  for (let run = 0; run < runs; run++) {
    await post('/focus', { index, interactive: true, size: baseSize });
    await ready();
    await pause(300);

    const before = await evaluate(`(() => {
      const s = document.querySelector('#shot');
      const sz = __store.st.focus.size;
      const g = document.querySelector('#rlGrip').getBoundingClientRect();
      return {
        widthDp: sz.widthDp,
        heightDp: sz.heightDp,
        nw: s.naturalWidth,
        nh: s.naturalHeight,
        dpr: window.devicePixelRatio,
        grip: { x: g.left + g.width / 2, y: g.top + g.height / 2 },
      };
    })()`);

    await evaluate(`(() => {
      window.__drag = { asked: [], shots: [], active: true, releaseAt: 0 };
      if (!window.__dragFetchPatched) {
        window.__dragFetchPatched = true;
        const origFetch = window.fetch;
        window.fetch = (url, options) => {
          if (String(url).includes('/viewer/resize') && window.__drag?.active && options?.body) {
            const [w, h] = String(JSON.parse(options.body).size).split('x').map(Number);
            if (w > 0 && h > 0) window.__drag.asked.push({ w, h, ratio: w / h, t: performance.now() });
          }
          return origFetch(url, options);
        };
      }
      const shot = document.querySelector('#shot');
      const tick = () => {
        if (!window.__drag.active) return;
        const nw = shot.naturalWidth, nh = shot.naturalHeight;
        if (nw > 0 && nh > 0) {
          window.__drag.shots.push({ t: performance.now(), nw, nh, ratio: nw / nh });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })()`);

    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed', x: before.grip.x, y: before.grip.y, button: 'left', buttons: 1, clickCount: 1,
    });
    for (let i = 1; i <= steps; i++) {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseMoved', x: before.grip.x + dx * i, y: before.grip.y + dy * i, button: 'left', buttons: 1,
      });
      await pause(interval);
    }
    await evaluate('window.__drag.releaseAt = performance.now()');
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased', x: before.grip.x + dx * steps, y: before.grip.y + dy * steps, button: 'left', buttons: 0, clickCount: 1,
    });

    await until(
      '!__store.st.busy && !document.querySelector("#stage").classList.contains("pinned") '
      + '&& __store.st.focus.size.widthDp === Number(document.querySelector("#rlW").value) '
      + '&& __store.st.focus.size.heightDp === Number(document.querySelector("#rlH").value)',
    );
    await pause(150);

    const data = await evaluate(`(() => {
      window.__drag.active = false;
      const s = document.querySelector('#shot');
      const sz = __store.st.focus.size;
      return {
        asked: window.__drag.asked,
        shots: window.__drag.shots,
        releaseAt: window.__drag.releaseAt,
        after: { widthDp: sz.widthDp, heightDp: sz.heightDp, nw: s.naturalWidth, nh: s.naturalHeight },
      };
    })()`);

    const sizeChanged = data.after.widthDp !== before.widthDp || data.after.heightDp !== before.heightDp;
    const shotChanged = data.after.nw !== before.nw || data.after.nh !== before.nh;
    if (!sizeChanged || !shotChanged || data.asked.length === 0) {
      throw Error(`계측 전 상태 변화 확인 실패: before=${JSON.stringify(before)} after=${JSON.stringify(data.after)} asked=${data.asked.length}`);
    }

    const lags = [];
    for (const req of data.asked) {
      const hit = data.shots.find(s => s.t >= req.t && Math.abs(s.ratio - req.ratio) <= 0.02);
      if (hit) lags.push(hit.t - req.t);
    }
    if (!lags.length) {
      throw Error(`요청 비율에 닿은 #shot 프레임이 없다: asked=${data.asked.length}, shots=${data.shots.length}`);
    }
    allLags.push(...lags);

    const finalRatio = data.after.widthDp / data.after.heightDp;
    const settledShot = data.shots.find(s => s.t >= data.releaseAt && Math.abs(s.ratio - finalRatio) <= 0.02);
    const settleMs = settledShot ? +(settledShot.t - data.releaseAt).toFixed(1) : null;

    const row = {
      run: run + 1,
      dpr: before.dpr,
      stateVerified: true,
      before: { widthDp: before.widthDp, heightDp: before.heightDp, nw: before.nw, nh: before.nh },
      after: data.after,
      requests: data.asked.length,
      matched: lags.length,
      lag: stats(lags),
      settleMs,
    };
    runRows.push(row);
    console.log(JSON.stringify(row));
  }

  const summary = stats(allLags);
  console.log(JSON.stringify({
    viewer,
    index,
    baseSize,
    dpr,
    runs,
    steps,
    interval,
    stateVerified: true,
    lagMedianMs: summary.median,
    lagP95Ms: summary.p95,
    lagMaxMs: summary.max,
    note: args.headed ? 'headed' : 'headless software raster',
  }));
} finally {
  await browser?.close();
}
