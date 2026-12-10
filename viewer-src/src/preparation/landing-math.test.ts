import { describe, expect, it } from 'vitest';
import { ease, flightFrames, parseCurve, rippleSteps } from './landing-math';

const DRAWER = [.32, .72, 0, 1] as const;

describe('parseCurve', () => {
  // eslint-disable-next-line viewer/raw-motion -- 토큰 값을 읽는 파서의 입력이다
  it('reads a cubic-bezier token', () => expect(parseCurve(' cubic-bezier(.32, .72, 0, 1) ')).toEqual([.32, .72, 0, 1]));
  // eslint-disable-next-line viewer/raw-motion -- 토큰 값을 읽는 파서의 입력이다
  it.each(['linear(0, 1)', 'ease', 'cubic-bezier(1, 2, 3)', ''])('rejects %s', value => expect(parseCurve(value)).toBeNull());
});

describe('ease', () => {
  it('starts at 0 and ends at 1', () => {
    expect(ease(DRAWER, 0)).toBeCloseTo(0, 5);
    expect(ease(DRAWER, 1)).toBeCloseTo(1, 5);
  });
  it('runs ahead early and never goes backwards', () => {
    expect(ease(DRAWER, .25)).toBeGreaterThan(.5);
    const samples = Array.from({ length: 21 }, (_, i) => ease(DRAWER, i / 20));
    samples.slice(1).forEach((value, i) => expect(value).toBeGreaterThanOrEqual(samples[i] - 1e-9));
  });
});

describe('flightFrames', () => {
  const from = { left: 500, top: 200, width: 300, height: 600 };
  const flight = (to: typeof from, visible: number) => flightFrames({ from, to, visible, radius: [22, 12], spread: 600 }, DRAWER);

  it('starts on the scene frame and lands on the card image with screen-sized corners', () => {
    const frames = flight({ left: 100, top: 50, width: 150, height: 300 }, 300);
    expect(frames).toHaveLength(17);
    expect(frames[0].transform).toBe('translate(0px, 0px) scale(1)');
    expect(frames.at(-1)!.transform).toBe('translate(-400px, -150px) scale(0.5)');
    expect(frames.at(-1)!.borderRadius).toBe('24px');
    expect(frames.at(-1)!.clipPath).toBe('inset(0px 0px 0px 0px round 24px)');
  });

  it('does not clip the shadow at take-off', () => {
    expect(flight({ left: 100, top: 50, width: 150, height: 300 }, 300)[0].clipPath).toBe('inset(-600px -600px -600px -600px round 22px)');
  });

  it('cuts the bottom to the visible card when the card is clipped', () => {
    const last = flight({ left: 100, top: 50, width: 150, height: 300 }, 240).at(-1)!;
    expect(last.clipPath).toBe('inset(0px 0px 120px 0px round 24px)');
  });
});

describe('rippleSteps', () => {
  it('grows with the square root of distance', () => {
    expect(rippleSteps(0, false)).toBe(0);
    expect(rippleSteps(400, false)).toBeCloseTo(11);
  });
  it('caps at 15 steps, 8 on the fast path', () => {
    expect(rippleSteps(1e6, false)).toBe(15);
    expect(rippleSteps(1e6, true)).toBe(8);
  });
});
