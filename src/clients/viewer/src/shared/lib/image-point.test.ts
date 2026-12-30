import { describe, expect, it } from 'vitest';
import { containScale, imagePoint } from './image-point';

const image = { w: 1080, h: 2400 };

describe('imagePoint', () => {
  it.each([
    ['fitted', { x: 100, y: 50, w: 270, h: 600 }],
    ['zoomed and panned', { x: -400, y: -900, w: 1620, h: 3600 }],
    ['smaller than the image', { x: 300, y: 200, w: 54, h: 120 }],
  ])('returns the same image pixel for the same spot when %s', (_, box) => {
    const at = { x: box.x + box.w * .3, y: box.y + box.h * .4 };
    expect(imagePoint(at, box, image)).toEqual([324, 960]);
  });

  it('keeps the top-left origin when the box is wider than the image', () => {
    const box = { x: 10, y: 20, w: 1080, h: 1200 };
    expect(containScale(box, image)).toBe(.5);
    expect(imagePoint({ x: 110, y: 220 }, box, image)).toEqual([200, 400]);
  });

  it('uses screen pixels before the image size is known', () => {
    expect(containScale({ w: 10, h: 10 }, { w: 0, h: 0 })).toBe(0);
    expect(imagePoint({ x: 30, y: 45 }, { x: 10, y: 20, w: 100, h: 100 }, { w: 0, h: 0 })).toEqual([20, 25]);
  });
});
