import { describe, expect, it } from 'vitest';
import { sliderPosition, sliderValue } from './slider';

const range = { min: 240, max: 1600 };

describe('size slider', () => {
  it.each([[240, '0.000%'], [600, '26.471%'], [1600, '100.000%']])('places %i on the track', (value, position) => {
    expect(sliderPosition(value, range)).toBe(position);
  });

  it.each([[90, 240], [150, 920], [260, 1600]])('reads the pointer at %i and stops at both ends', (x, value) => {
    expect(sliderValue(x, { left: 100, width: 100 }, range)).toBe(value);
  });
});
