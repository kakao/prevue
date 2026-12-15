import { post } from '../runtime/api';
import { flash } from '../runtime/capsule';
import { phrase } from '../runtime/strings';
import { createWheelQueue } from './wheel-queue';

type Point = [number, number];

let touchChain: Promise<unknown> = Promise.resolve();
async function send(type: string, x: number, y: number) {
  const r = await post('/viewer/touch', { x, y, type });
  if (!r.ok) flash(phrase('input.touch.failed', { status: r.status }));
}
function touch(type: string, x: number, y: number) {
  wheelQueue.seal();
  touchChain = touchChain.then(() => send(type, x, y)).catch(() => {});
}

let dragging: Point | null = null;
export const pressing = () => !!dragging;
export function press(x: number, y: number) { letGo(); dragging = [x, y]; touch('press', x, y); }
export function drag(x: number, y: number) {
  if (!dragging) return;
  if (Math.abs(x - dragging[0]) + Math.abs(y - dragging[1]) > 6) { dragging = [x, y]; queueDrag(x, y); }
}
export function release(x: number, y: number) {
  if (!dragging) return;
  dragging = null;
  touch('release', x, y);
}
export function letGo() { if (dragging) release(...dragging); }
export function dropPress() { dragging = null; latestDrag = null; }

let latestDrag: Point | null = null, dragQueued = false;
function queueDrag(x: number, y: number) {
  latestDrag = [x, y];
  if (dragQueued) return;
  dragQueued = true;
  wheelQueue.seal();
  touchChain = touchChain.then(() => { dragQueued = false; const p = latestDrag; latestDrag = null; return p ? send('drag', p[0], p[1]) : null; }).catch(() => {});
}

const wheelQueue = createWheelQueue(take => {
  touchChain = touchChain.then(() => {
    const payload = take();
    return payload ? post('/viewer/wheel', payload) : null;
  }).catch(() => {});
});
export function wheel(x: number, y: number, dx: number, dy: number) {
  wheelQueue.push(x, y, dx, dy);
}
