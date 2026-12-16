import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { openChrome } from '../tests/viewer/browser.mjs';

const emit = event => process.stdout.write(`${JSON.stringify(event)}\n`);
const page = await openChrome({ shared: false });
const images = new Map();

await page.send('Runtime.enable');
await page.send('Page.enable');
await page.send('Network.enable');
await page.send('Runtime.addBinding', { name: '__shown' });
await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 2, mobile: false });
page.on('Runtime.bindingCalled', ({ payload }) => emit({ type: 'shown', ...JSON.parse(payload) }));
page.on('Network.responseReceived', ({ requestId, response }) => {
  if (response.url.includes('.png?t=')) images.set(requestId, new URL(response.url));
});
page.on('Network.loadingFinished', async ({ requestId }) => {
  const url = images.get(requestId);
  if (!url) return;
  images.delete(requestId);
  try {
    const { body, base64Encoded } = await page.send('Network.getResponseBody', { requestId });
    const sha = createHash('sha256').update(Buffer.from(body, base64Encoded ? 'base64' : 'utf8')).digest('hex');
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
      const src = img.getAttribute('src');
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
      painted.port1.onmessage = () => { const at = Date.now(); for (const url of fresh) __shown(JSON.stringify({ url, at, preparing: !!cover })); };
      painted.port2.postMessage(0);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})()`);
emit({ type: 'ready' });

for await (const line of createInterface({ input: process.stdin })) {
  const { open } = JSON.parse(line);
  await page.send('Page.navigate', { url: open });
  emit({ type: 'opened', url: open, at: Date.now() });
}
await page.close();
