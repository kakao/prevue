import { describe, expect, it } from 'vitest';
import { STILL_MS, still } from './still';

describe('still', () => {
  it('is not still while the pointer moved within the window', () => {
    expect(still(1000, 1000)).toBe(false);
    expect(still(1000, 1000 + STILL_MS)).toBe(false);
  });

  it('is still once the window has passed since the last move', () => {
    expect(still(1000, 1000 + STILL_MS + 1)).toBe(true);
  });

  it('is not still before the pointer has moved at all', () => {
    expect(still(0, 5000)).toBe(false);
  });
});
