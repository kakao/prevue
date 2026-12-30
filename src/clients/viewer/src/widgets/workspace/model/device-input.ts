import { createWheelQueue, type WheelPayload } from './wheel-queue';

export type TouchType = 'press' | 'drag' | 'release';
type Point = [number, number];

const DRAG_SLOP = 6;

export type DeviceInput = ReturnType<typeof createDeviceInput>;

export function createDeviceInput(send: { touch(type: TouchType, x: number, y: number): Promise<unknown>; wheel(payload: WheelPayload): Promise<unknown> }) {
  let sending: Promise<unknown> = Promise.resolve();
  let pressed: Point | null = null, latestDrag: Point | null = null, dragQueued = false;

  function enqueue(job: () => Promise<unknown> | null) {
    sending = sending.then(job).catch(() => {});
  }
  const wheels = createWheelQueue(take => enqueue(() => {
    const payload = take();
    return payload ? send.wheel(payload) : null;
  }));
  function touch(type: TouchType, x: number, y: number) {
    wheels.seal();
    enqueue(() => send.touch(type, x, y));
  }
  function release(x: number, y: number) {
    if (!pressed) return;
    pressed = null;
    touch('release', x, y);
  }
  function letGo() { if (pressed) release(...pressed); }

  return {
    pressing: () => !!pressed,
    press(x: number, y: number) {
      letGo();
      pressed = [x, y];
      touch('press', x, y);
    },
    drag(x: number, y: number) {
      if (!pressed || Math.abs(x - pressed[0]) + Math.abs(y - pressed[1]) <= DRAG_SLOP) return;
      pressed = latestDrag = [x, y];
      if (dragQueued) return;
      dragQueued = true;
      wheels.seal();
      enqueue(() => {
        dragQueued = false;
        const at = latestDrag;
        latestDrag = null;
        return at ? send.touch('drag', ...at) : null;
      });
    },
    release,
    letGo,
    drop() { pressed = latestDrag = null; },
    wheel: wheels.push,
  };
}
