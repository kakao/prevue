import { describe, expect, it } from 'vitest';
import { placeTooltip, type TipBox } from './tooltip-place';

const box = (left: number, top: number, width: number, height: number): TipBox => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
});

const GAP = 6;
const EDGE = 8;
const VIEW = { w: 1280, h: 800 };

describe('placeTooltip', () => {
  it('places below target centered horizontally by default', () => {
    const pos = placeTooltip(box(400, 100, 80, 32), { w: 120, h: 24 }, VIEW, GAP, EDGE);
    expect(pos).toEqual({ left: 380, top: 138, origin: '60px 0' });
  });

  it('flips above target when below overflows viewport bottom', () => {
    const pos = placeTooltip(box(400, 760, 80, 32), { w: 120, h: 24 }, VIEW, GAP, EDGE);
    expect(pos).toEqual({ left: 380, top: 730, origin: '60px 100%' });
  });

  it('clamps horizontal position inside viewport edges', () => {
    const leftEdge = placeTooltip(box(4, 100, 32, 32), { w: 120, h: 24 }, VIEW, GAP, EDGE);
    expect(leftEdge.left).toBe(EDGE);
    const rightEdge = placeTooltip(box(1240, 100, 32, 32), { w: 120, h: 24 }, VIEW, GAP, EDGE);
    expect(rightEdge.left).toBe(VIEW.w - EDGE - 120);
  });

  it('places to the right of sideBox vertically centered on target', () => {
    const panel = box(8, 8, 240, 784);
    const row = box(13, 120, 230, 32);
    const pos = placeTooltip(row, { w: 160, h: 24 }, VIEW, GAP, EDGE, panel);
    expect(pos).toEqual({ left: 254, top: 124, origin: '0 12px' });
  });

  it('flips to the left of sideBox when right side overflows', () => {
    const panel = box(1020, 60, 240, 400);
    const row = box(1024, 120, 232, 40);
    const pos = placeTooltip(row, { w: 160, h: 24 }, VIEW, GAP, EDGE, panel);
    expect(pos).toEqual({ left: 854, top: 128, origin: '100% 12px' });
  });

  it('clamps side tooltip vertically inside viewport edges', () => {
    const panel = box(8, 8, 240, 784);
    const topRow = box(13, 4, 230, 20);
    const topPos = placeTooltip(topRow, { w: 160, h: 40 }, VIEW, GAP, EDGE, panel);
    expect(topPos.top).toBe(EDGE);

    const bottomRow = box(13, 770, 230, 24);
    const bottomPos = placeTooltip(bottomRow, { w: 160, h: 40 }, VIEW, GAP, EDGE, panel);
    expect(bottomPos.top).toBe(VIEW.h - EDGE - 40);
  });

  it('falls back to below/above when neither side of sideBox fits', () => {
    const narrowView = { w: 320, h: 800 };
    const panel = box(40, 60, 240, 400);
    const row = box(44, 120, 232, 40);
    const pos = placeTooltip(row, { w: 160, h: 24 }, narrowView, GAP, EDGE, panel);
    expect(pos).toEqual({ left: 80, top: 166, origin: '80px 0' });
  });
});
