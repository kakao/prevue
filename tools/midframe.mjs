import { localViewer, serverFetch, serverStream } from '../tests/viewer/prevue-server.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openChrome, pause } from '../tests/viewer/browser.mjs';

const JPEG_SOI = Buffer.from([0xff, 0xd8]);
const JPEG_EOI = Buffer.from([0xff, 0xd9]);

export function extractJpegFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset < buffer.length) {
    const start = buffer.indexOf(JPEG_SOI, offset);
    if (start < 0) break;
    const end = buffer.indexOf(JPEG_EOI, start + 2);
    if (end < 0) return { frames, rest: buffer.subarray(start) };
    frames.push(buffer.subarray(start, end + 2));
    offset = end + 2;
  }
  return { frames, rest: Buffer.alloc(0) };
}

export function parseArgs(argv) {
  const opts = {
    url: undefined,
    out: '.cache/midframe',
    stream: false,
    at: [0, 0.25, 0.5, 0.75, 1],
    click: undefined,
    evalExpr: undefined,
    clip: undefined,
    settle: 100,
    width: 1280,
    height: 800,
    reducedMotion: false,
    duration: 1200,
    every: 150,
    max: 20,
    touch: undefined,
  };
  const rest = [...argv];
  const takeValue = name => {
    const idx = rest.indexOf(name);
    if (idx < 0) return undefined;
    if (!rest[idx + 1] || rest[idx + 1].startsWith('--')) throw Error(`${name} requires a value`);
    return rest.splice(idx, 2)[1];
  };
  const takeFlag = name => {
    const idx = rest.indexOf(name);
    if (idx < 0) return false;
    rest.splice(idx, 1);
    return true;
  };
  opts.stream = takeFlag('--stream');
  opts.reducedMotion = takeFlag('--reduced-motion');
  const out = takeValue('--out');
  if (out) opts.out = out;
  const at = takeValue('--at');
  if (at) {
    opts.at = at.split(',').map(v => {
      const n = Number(v.trim());
      if (!Number.isFinite(n) || n < 0 || n > 1) throw Error(`--at values must be in [0, 1]: ${v}`);
      return n;
    });
  }
  opts.click = takeValue('--click');
  opts.evalExpr = takeValue('--eval');
  opts.clip = takeValue('--clip');
  const settle = takeValue('--settle');
  if (settle !== undefined) opts.settle = Number(settle);
  const width = takeValue('--width');
  if (width !== undefined) opts.width = Number(width);
  const height = takeValue('--height');
  if (height !== undefined) opts.height = Number(height);
  const duration = takeValue('--duration');
  if (duration !== undefined) opts.duration = Number(duration);
  const every = takeValue('--every');
  if (every !== undefined) opts.every = Number(every);
  const max = takeValue('--max');
  if (max !== undefined) opts.max = Number(max);
  const touch = takeValue('--touch');
  if (touch) {
    const [x, y] = touch.split(',').map(Number);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error(`--touch must be x,y: ${touch}`);
    opts.touch = { x, y };
  }
  if (rest.some(a => a.startsWith('--')) || rest.length !== 1) {
    throw Error('usage: node tools/midframe.mjs <URL> [--out <dir>] [--at 0,0.25,0.5,0.75,1] [--click <sel>] [--eval <js>] [--clip <sel>] [--reduced-motion] [--stream --duration <ms> --every <ms> --max <N> --touch <x,y>]');
  }
  opts.url = rest[0];
  return opts;
}

async function captureWebFrames(opts) {
  const outDir = resolve(opts.out);
  await mkdir(outDir, { recursive: true });
  const browser = await openChrome({
    args: [`--window-size=${opts.width},${opts.height}`],
    timeout: 20_000,
    wait: 20_000,
    diagnostics: null,
  });
  const saved = [];
  try {
    const { send, evaluate, until, screenshot } = browser;
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    if (opts.reducedMotion) {
      await send('Emulation.setEmulatedMedia', {
        media: '',
        features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
      });
    }
    await send('Page.navigate', { url: /^http:\/\/127\.0\.0\.1:\d+\/(?:[?].*)?$/.test(opts.url) ? localViewer(opts.url) : opts.url });
    await until(`document.readyState === 'complete'`);
    if (opts.settle > 0) await pause(opts.settle);

    if (opts.click) {
      const point = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(opts.click)});
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      if (!point) throw Error(`selector not found: ${opts.click}`);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    }
    if (opts.evalExpr) await evaluate(opts.evalExpr);

    const hasAnims = await evaluate(`new Promise(resolve => {
      const deadline = performance.now() + 1000;
      const probe = () => {
        const list = document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime));
        if (list.length > 0 || performance.now() >= deadline) resolve(list.length > 0);
        else requestAnimationFrame(probe);
      };
      requestAnimationFrame(probe);
    })`);

    const clipRect = opts.clip
      ? await evaluate(`(() => {
          const el = document.querySelector(${JSON.stringify(opts.clip)});
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.left, y: r.top, width: r.width, height: r.height };
        })()`)
      : undefined;
    if (opts.clip && !clipRect) throw Error(`clip selector not found: ${opts.clip}`);

    if (!hasAnims) {
      console.error('midframe: no finite Web Animations found; captured single frame');
      const png = await screenshot(clipRect);
      const file = join(outDir, 'frame-00-static.png');
      await writeFile(file, Buffer.from(png, 'base64'));
      saved.push(file);
      return saved;
    }

    await evaluate(`(() => {
      const list = document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime));
      window.__midframeAnims = list;
      window.__midframeEnd = Math.max(...list.map(a => a.effect.getComputedTiming().endTime));
      for (const a of list) a.pause();
    })()`);

    for (let i = 0; i < opts.at.length; i++) {
      const ratio = opts.at[i];
      await evaluate(`new Promise(resolve => {
        const t = window.__midframeEnd * ${ratio};
        for (const a of window.__midframeAnims) {
          const end = a.effect.getComputedTiming().endTime;
          a.currentTime = Math.min(end, t);
        }
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      })`);
      const png = await screenshot(clipRect);
      const pct = String(Math.round(ratio * 100)).padStart(3, '0');
      const idx = String(i).padStart(2, '0');
      const file = join(outDir, `frame-${idx}-${pct}.png`);
      await writeFile(file, Buffer.from(png, 'base64'));
      saved.push(file);
    }
    return saved;
  } finally {
    await browser.close();
  }
}

async function captureStreamFrames(opts) {
  const outDir = resolve(opts.out);
  await mkdir(outDir, { recursive: true });
  const streamUrl = opts.url.endsWith('/stream') ? opts.url : new URL('/stream', opts.url).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.duration + 1000);
  const saved = [];
  try {
    const response = serverStream(new URL(streamUrl), controller.signal);
    if (!response.ok || !response.body) throw Error(`stream HTTP ${response.status}`);
    if (opts.touch) {
      const touchUrl = new URL('/viewer/touch', opts.url).toString();
      const touchRes = await serverFetch(new URL(touchUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'tap', x: opts.touch.x, y: opts.touch.y }),
      });
      if (!touchRes.ok) throw Error(`touch HTTP ${touchRes.status}`);
    }
    const reader = response.body.getReader();
    const started = Date.now();
    let pending = Buffer.alloc(0);
    let lastSavedAt = -Infinity;
    while (saved.length < opts.max && Date.now() - started < opts.duration) {
      const { value, done } = await reader.read();
      if (done) break;
      pending = Buffer.concat([pending, Buffer.from(value)]);
      const { frames, rest } = extractJpegFrames(pending);
      pending = rest;
      for (const frame of frames) {
        const now = Date.now();
        if (now - lastSavedAt < opts.every) continue;
        const elapsed = String(now - started).padStart(4, '0');
        const idx = String(saved.length).padStart(2, '0');
        const file = join(outDir, `stream-${idx}-${elapsed}ms.jpg`);
        await writeFile(file, frame);
        saved.push(file);
        lastSavedAt = now;
        if (saved.length >= opts.max) break;
      }
    }
    return saved;
  } catch (error) {
    if (error?.name !== 'AbortError') throw error;
    return saved;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const files = opts.stream ? await captureStreamFrames(opts) : await captureWebFrames(opts);
  for (const file of files) console.log(file);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error?.message || String(error));
    process.exit(1);
  });
}
