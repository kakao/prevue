import { describe, expect, it } from 'vitest';
import { fullStill, shotScale, streamRatio } from './stream-scale';

describe('streamRatio', () => {
  it('is the share of the full picture the stream was asked to send', () => {
    expect(streamRatio(400, 1050)).toBeCloseTo(400 / 1050);
  });

  it('is one when the stream is sent nearly full, as the daemon does', () => {
    expect(streamRatio(1000, 1050)).toBe(1);
  });
});

describe('shotScale', () => {
  it('shows a stream picture at the frame scale whatever size it arrives in', () => {
    const ratio = streamRatio(400, 1050);
    const k = shotScale(1, 2.625, ratio);
    expect(1050 * ratio * k).toBeCloseTo(400);
    expect(1312 * ratio * k).toBeCloseTo(1312 / 2.625);
  });
});

describe('fullStill', () => {
  it('tells the settled full-size picture from a scaled stream picture', () => {
    expect(fullStill({ w: 1050, h: 1838 }, { w: 1050, h: 1838 }, 0.38)).toBe(true);
    expect(fullStill({ w: 400, h: 700 }, { w: 1050, h: 1838 }, 0.38)).toBe(false);
  });

  it('never calls a picture full-size when the stream itself is full-size', () => {
    expect(fullStill({ w: 1050, h: 1838 }, { w: 1050, h: 1838 }, 1)).toBe(false);
  });
});
