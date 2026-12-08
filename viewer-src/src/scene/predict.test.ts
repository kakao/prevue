import { describe, expect, it } from 'vitest';
import { AHEAD_MS, STILL_MS, ahead, track } from './predict';
import type { Reach, Sample } from './predict';

const reach: Reach = { w: [240, 1600], h: [240, 1600] };
const sweep = (step: number, n = 6, gap = 16): Sample[] => {
  let trail: Sample[] = [];
  for (let i = 0; i < n; i++) trail = track(trail, { t: i * gap, w: 400 + i * step, h: 700 });
  return trail;
};

describe('ahead', () => {
  it('asks for the size the pointer reaches after the look-ahead when it moves steadily', () => {
    const trail = sweep(8), last = trail[trail.length - 1];
    expect(ahead(trail, last.t, reach)).toEqual({ w: Math.round(last.w + 8 / 16 * AHEAD_MS), h: 700 });
  });

  it('looks ahead the other way when the pointer moves back', () => {
    const trail = sweep(-8), last = trail[trail.length - 1];
    expect(ahead(trail, last.t, reach)!.w).toBe(Math.round(last.w - 8 / 16 * AHEAD_MS));
  });

  it('asks for the exact size once the pointer has stopped', () => {
    const trail = sweep(8), last = trail[trail.length - 1];
    expect(ahead(trail, last.t + STILL_MS + 1, reach)).toEqual({ w: last.w, h: last.h });
  });

  it('asks for the exact size when the pointer barely moves', () => {
    const trail = [{ t: 0, w: 400, h: 700 }, { t: 60, w: 401, h: 700 }];
    expect(ahead(trail, 60, reach)).toEqual({ w: 401, h: 700 });
  });

  it('asks for the exact size on the first sample', () => {
    expect(ahead([{ t: 0, w: 400, h: 700 }], 0, reach)).toEqual({ w: 400, h: 700 });
  });

  it('keeps the request inside the reachable sizes', () => {
    const trail = sweep(40), last = trail[trail.length - 1];
    expect(ahead(trail, last.t, { w: [240, last.w + 10], h: [240, 1600] })!.w).toBe(last.w + 10);
  });

  it('follows the latest direction after a turn', () => {
    let trail = sweep(8);
    const turn = trail[trail.length - 1];
    for (let i = 1; i <= 8; i++) trail = track(trail, { t: turn.t + i * 16, w: turn.w - i * 8, h: 700 });
    const last = trail[trail.length - 1];
    expect(ahead(trail, last.t, reach)!.w).toBeLessThan(last.w);
  });

  it('has nothing to ask without samples', () => {
    expect(ahead([], 0, reach)).toBeNull();
  });
});

describe('track', () => {
  it('forgets samples older than the window', () => {
    const trail = sweep(8, 20);
    expect(trail[0].t).toBeGreaterThanOrEqual(trail[trail.length - 1].t - 80);
  });
});
