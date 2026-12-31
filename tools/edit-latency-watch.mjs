import { localViewer } from '../tests/viewer/prevue-server.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { openChrome } from '../tests/viewer/browser.mjs';

const emit = event => process.stdout.write(`${JSON.stringify(event)}\n`);
const page = await openChrome({ shared: false });
try {
  const images = new Map();
  const option = name => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : null; };
  const keep = option('--keep'), record = option('--record');
  for (const folder of [keep, record]) if (folder) mkdirSync(folder, { recursive: true });

  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Network.enable');
  await page.send('Runtime.addBinding', { name: '__shown' });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 2, mobile: false });
  await page.send('Runtime.addBinding', { name: '__pixels' });
  page.on('Runtime.bindingCalled', ({ name, payload }) => emit({ type: name === '__pixels' ? 'pixels' : 'shown', ...JSON.parse(payload) }));
  if (record) {
    page.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      writeFileSync(join(record, `${Math.round(metadata.timestamp * 1000)}.jpg`), Buffer.from(data, 'base64'));
      page.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await page.send('Page.startScreencast', { format: 'jpeg', quality: 70, everyNthFrame: 1 });
  }
  page.on('Network.requestWillBeSent', ({ requestId, request }) => {
    if (!request.url.endsWith('/viewer/request') || !request.postData) return;
    const path = JSON.parse(request.postData).path;
    if (path?.includes('.png?t=')) images.set(requestId, new URL(path, request.url));
  });
  page.on('Network.loadingFinished', async ({ requestId }) => {
    const url = images.get(requestId);
    if (!url) return;
    images.delete(requestId);
    try {
      const { body, base64Encoded } = await page.send('Network.getResponseBody', { requestId });
      const bytes = Buffer.from(body, base64Encoded ? 'base64' : 'utf8');
      const sha = createHash('sha256').update(bytes).digest('hex');
      if (keep) writeFileSync(join(keep, `${sha}.png`), bytes);
      emit({ type: 'loaded', url: url.pathname + url.search, sha });
    } catch (error) {
      emit({ type: 'unread', url: url.pathname + url.search, error: error.message });
    }
  });
  await page.inject(`(() => {
    const last = new WeakMap();
    const frame = () => {
      const fresh = [], cover = document.getElementById('preparation');
      for (const img of document.images) {
        if (cover && !cover.contains(img)) continue;
        const src = img.dataset.url || img.getAttribute('src');
        if (!src?.includes('.png?t=')) continue;
        const { pathname, search } = new URL(src, location.href), url = pathname + search;
        if (last.get(img) === url || img.classList.contains('ghost')) continue;
        if (!img.complete || !img.naturalWidth || img.hidden || !img.getClientRects().length) continue;
        if (Number(getComputedStyle(img).opacity) === 0) continue;
        last.set(img, url);
        fresh.push(url);
      }
      if (fresh.length) {
        const painted = new MessageChannel();
        painted.port1.onmessage = () => {
          const at = Date.now();
          for (const url of fresh) __shown(JSON.stringify({ url, at }));
          if (${keep ? 'true' : 'false'}) for (const img of document.images) {
            const src = img.dataset.url || img.getAttribute('src');
            if (!src) continue;
            const { pathname, search } = new URL(src, location.href);
            if (!fresh.includes(pathname + search)) continue;
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
            const context = canvas.getContext('2d');
            context.drawImage(img, 0, 0);
            const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
            let hash = 2166136261;
            for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data[i], 16777619);
            __pixels(JSON.stringify({ url: pathname + search, hash: canvas.width + 'x' + canvas.height + ':' + (hash >>> 0).toString(16) }));
          }
        };
        painted.port2.postMessage(0);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  })()`);
  emit({ type: 'ready' });

  for await (const line of createInterface({ input: process.stdin })) {
    const { open } = JSON.parse(line);
    await page.send('Page.navigate', { url: open.startsWith('http:') ? localViewer(open) : open });
    emit({ type: 'opened', url: open, at: Date.now() });
  }
} finally {
  await page.close();
}
