import { describe, expect, it } from 'vitest';
import { createWheelQueue, type WheelPayload } from './wheel-queue';

describe('createWheelQueue', () => {
  it('coalesces consecutive events with the same rounded coordinates', () => {
    const takes: Array<() => WheelPayload | undefined> = [];
    const queue = createWheelQueue(take => takes.push(take));

    queue.push(10.2, 20.4, 1, 10);
    queue.push(10.4, 19.6, -2, 15);
    queue.push(9.6, 20.1, 3, -5);

    expect(takes).toHaveLength(1);
    expect(takes[0]()).toEqual({ x: 10, y: 20, dx: 2, dy: 20 });
  });

  it('splits into separate payloads in order when coordinates change', () => {
    const takes: Array<() => WheelPayload | undefined> = [];
    const queue = createWheelQueue(take => takes.push(take));

    queue.push(10, 20, 0, 12);
    queue.push(10.1, 19.9, 0, 8);
    queue.push(50, 60, 4, 24);
    queue.push(10, 20, 0, 5);

    expect(takes).toHaveLength(3);
    expect(takes.map(take => take())).toEqual([
      { x: 10, y: 20, dx: 0, dy: 20 },
      { x: 50, y: 60, dx: 4, dy: 24 },
      { x: 10, y: 20, dx: 0, dy: 5 },
    ]);
  });

  it('does not coalesce across a sealed boundary', () => {
    const takes: Array<() => WheelPayload | undefined> = [];
    const queue = createWheelQueue(take => takes.push(take));

    queue.push(10, 20, 0, 10);
    queue.seal();
    queue.push(10, 20, 0, 15);

    expect(takes).toHaveLength(2);
    expect(takes.map(take => take())).toEqual([
      { x: 10, y: 20, dx: 0, dy: 10 },
      { x: 10, y: 20, dx: 0, dy: 15 },
    ]);
  });

  it('starts a new batch after the pending item has been taken', () => {
    const takes: Array<() => WheelPayload | undefined> = [];
    const queue = createWheelQueue(take => takes.push(take));

    queue.push(10, 20, 0, 10);
    expect(takes[0]()).toEqual({ x: 10, y: 20, dx: 0, dy: 10 });

    queue.push(10, 20, 0, 20);
    expect(takes).toHaveLength(2);
    expect(takes[1]()).toEqual({ x: 10, y: 20, dx: 0, dy: 20 });
  });
});
