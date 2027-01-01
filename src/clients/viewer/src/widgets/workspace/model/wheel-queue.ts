export type WheelPayload = { x: number; y: number; dx: number; dy: number };

export function createWheelQueue(enqueue: (send: () => WheelPayload | undefined) => void) {
  const pending: WheelPayload[] = [];
  let sealed = false;

  function push(x: number, y: number, dx: number, dy: number) {
    const rx = Math.round(x), ry = Math.round(y);
    const tail = pending[pending.length - 1];
    if (!sealed && tail && tail.x === rx && tail.y === ry) {
      tail.dx += dx;
      tail.dy += dy;
      return;
    }
    sealed = false;
    pending.push({ x: rx, y: ry, dx, dy });
    enqueue(() => pending.shift());
  }

  function seal() {
    sealed = true;
  }

  return { push, seal };
}
