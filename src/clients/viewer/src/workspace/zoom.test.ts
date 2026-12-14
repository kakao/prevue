import { describe, expect, it } from 'vitest';
import { clampZoom, frameOrigin, realZoom, rebaseZoom, wheelInput, zoomAt, zoomLabel, zoomTransform } from './zoom';

const bounds = { stage: { x: 30, y: 40, w: 100, h: 80 }, wrap: { w: 400, h: 300 } };
const fit = { z: 1, x: 0, y: 0 };

describe('zoom limits and label', () => {
  it('resets pan at fit and displays a fit-relative percentage when density is unknown', () => {
    const zoom = clampZoom({ z: 1, x: 90, y: -70 }, null, bounds);
    expect(zoom).toEqual(fit);
    expect(zoomLabel(zoom, null)).toEqual({ pct: 100, real: false, atFit: true });
    expect(clampZoom({ ...fit, z: 0.5 }, null, bounds)).toEqual(fit);
  });

  it('uses the scene scale before image density and falls back to fit if the image is unmeasured', () => {
    expect(realZoom(0.5, 0.5, 4)).toBe(2);
    expect(realZoom(null, 0.5, 4)).toBe(0.5);
    expect(realZoom(null, null, 4)).toBeNull();
    expect(realZoom(null, 0.5, null)).toBeNull();
  });

  it('allows centering below fit down to actual size', () => {
    const real = realZoom(null, 0.5, 4);
    const zoom = clampZoom({ z: 0.1, x: 90, y: -70 }, real, bounds);
    expect(zoom).toEqual({ z: 0.5, x: 25, y: 20 });
    expect(zoomLabel(zoom, real)).toEqual({ pct: 100, real: true, atFit: false });
  });

  it('caps zoom at the larger of eight times fit and four times actual size', () => {
    expect(clampZoom({ z: 100, x: -999, y: 999 }, null, bounds)).toEqual({ z: 8, x: -630, y: 110 });
    expect(clampZoom({ z: 100, x: 999, y: -999 }, 3, bounds)).toEqual({ z: 12, x: 170, y: -850 });
  });

  it('uses the capped scale to keep the same point under the cursor', () => {
    const zoom = { z: 2, x: -20, y: 10 };
    const cursor = { x: 120, y: 100 }, stageOnScreen = { x: 70, y: 60 };
    expect(zoomAt(zoom, 100, cursor, stageOnScreen, null, bounds)).toEqual({ z: 8, x: -170, y: -110 });
  });
});

describe('zoom across scene layouts', () => {
  const before = { cx: 100, w: 100, y: 30 };
  const after = { cx: 150, w: 140, y: 10 };

  it.each([
    [{ z: 2.5, x: -20, y: 10 }, { z: 2.5, x: 25, y: -20 }, 'translate(-95px, -35px) scale(2.5)'],
    [{ z: 0.5, x: 25, y: 20 }, { z: 0.5, x: 10, y: 30 }, 'translate(50px, 35px) scale(0.5)'],
  ] as const)('preserves the scene transform across a size and position change at %j', (zoom, expected, transform) => {
    const next = rebaseZoom(Object.freeze(zoom), before, after);
    expect(next).toEqual(expected);
    expect(zoomTransform(zoom, frameOrigin(before))).toBe(transform);
    expect(zoomTransform(next, frameOrigin(after))).toBe(transform);
  });

  it('keeps the existing zoom at fit or without a previous scene frame', () => {
    const zoom = { z: 2, x: -20, y: 10 };
    expect(rebaseZoom(fit, before, after)).toBe(fit);
    expect(rebaseZoom(zoom, null, after)).toBe(zoom);
    expect(zoomTransform(zoom)).toBe('translate(-20px, 10px) scale(2)');
  });
});

describe('wheel input', () => {
  it.each([[0, 1], [1, 16], [2, 300]])('converts delta mode %i and clips the position to the image', (deltaMode, unit) => {
    expect(wheelInput({ deltaMode, deltaX: -3, deltaY: 6 }, [-1, 150], { w: 200, h: 100 }, 300, 0.75, 2))
      .toEqual({ x: 0, y: 100, dx: -2 * unit, dy: 4 * unit });
  });
});
