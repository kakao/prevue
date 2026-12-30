import { expect, it } from 'vitest';
import { deviceWheel } from './device-wheel';

it.each([[0, 1], [1, 16], [2, 300]])('converts delta mode %i and clips the position to the image', (deltaMode, unit) => {
  expect(deviceWheel({ deltaMode, deltaX: -3, deltaY: 6 }, [-1, 150], { w: 200, h: 100 }, 300, 1.5))
    .toEqual({ x: 0, y: 100, dx: -2 * unit, dy: 4 * unit });
});
