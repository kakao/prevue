import { describe, expect, it } from 'vitest';
import { placeCard } from './card-place';

const space = { gap: 16, edge: 8 }, card = { width: 320, height: 400 };
const at = (shotLeft: number, shotWidth: number, room = { left: 0, right: 1200, bottom: Infinity }) =>
  placeCard({ room, shot: { left: shotLeft, top: 60, width: shotWidth, height: 800 }, card, space });

describe('placeCard', () => {
  it('stands right of the picture when it fits there', () => {
    expect(at(100, 400).left).toBe(516);
  });

  it('goes left of the picture when only the left fits', () => {
    expect(at(500, 600).left).toBe(164);
  });

  it('covers the side that overlaps the picture less when neither side fits', () => {
    expect(at(236, 698, { left: 0, right: 1200, bottom: Infinity }).left).toBe(872);
    expect(at(300, 820, { left: 0, right: 1200, bottom: Infinity }).left).toBe(8);
  });

  it('prefers the right when both sides overlap the same', () => {
    expect(at(240, 720, { left: 0, right: 1200, bottom: Infinity }).left).toBe(872);
  });

  it('lifts the card to clear the dock below and never above the edge', () => {
    expect(at(100, 400, { left: 0, right: 1200, bottom: 400 }).top).toBe(8);
    expect(at(100, 400, { left: 0, right: 1200, bottom: 600 }).top).toBe(60);
    expect(at(100, 400, { left: 0, right: 1200, bottom: 500 }).top).toBe(60);
    expect(at(100, 400, { left: 0, right: 1200, bottom: 450 }).top).toBe(42);
  });
});
