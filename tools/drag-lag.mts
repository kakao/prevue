import { setTimeout as delay } from 'node:timers/promises';
import { request } from './fixture_http.mts';

const args = process.argv.slice(2);
const flags = args.filter((arg) => arg.startsWith('--'));
const [address, n = '30'] = args.filter((arg) => !arg.startsWith('--'));
const device = flags.find((flag) => flag.startsWith('--device='))?.slice(9);
const folded = flags.includes('--folded');
if (
  !address ||
  flags.some((flag) => flag !== '--folded' && !flag.startsWith('--device=')) ||
  (folded && !device) ||
  !Number.isInteger(+n)
) {
  console.error('node tools/drag-lag.mts <URL> [끌기 개수=30] [--device=<id> [--folded]]');
  process.exit(1);
}
const { hostname, port } = new URL(address);
if (hostname !== '127.0.0.1' || !port) throw new Error('Expected a local fixture URL');
const post = (path: string, body: object) => request(port, path, body);
await post('/viewer/exit', {});
await delay(2000);
const focused = await post('/focus', { index: 0, on: true, ...(device && { device, folded }) });
await delay(11000);
const x = Math.floor(focused.width / 2);
const top = Math.floor(focused.height / 3);
const touch = (type: string, y: number) => post('/viewer/touch', { type, x, y });
await touch('press', top);
const start = performance.now();
await delay(200);
for (let i = 1; i <= +n; i++) {
  await touch('drag', top + 12 * i);
  await delay(33);
}
await delay(300);
await touch('release', top + 12 * +n);
const gestureMs = Math.floor(performance.now() - start);
type Entry = { wake?: string; ms: number; n?: number; tickMs: number };
for (let i = 0; i < 150; i++) {
  await delay(100);
  const trace: Entry[] = (await request(port, '/status')).frameTrace ?? [];
  const times = (kind: string) => trace.filter((entry) => entry.wake === 'touch:' + kind).map((entry) => entry.ms);
  const press = Math.min(...times('press')),
    release = Math.max(...times('release'));
  if (!Number.isFinite(release - press)) continue;
  const slow = trace
    .filter((e) => 'n' in e && press <= e.ms && e.ms <= release && e.tickMs > 25)
    .map((e) => e.tickMs)
    .sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      gestureMs,
      releaseHandledMs: release - press,
      lagMs: release - press - gestureMs,
      dragsSent: +n,
      dragsDrawn: Math.floor(times('drag').length / 2),
      slowTicks: slow.length,
      slowTickMedianMs: slow[slow.length >> 1] || 0,
    })
  );
  process.exit(0);
}
console.error('이 손동작의 버스트가 정착하지 않았다 — frameTrace 에 누름 · 뗌이 없다');
process.exitCode = 1;
