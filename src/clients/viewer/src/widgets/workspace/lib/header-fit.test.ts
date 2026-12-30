import { describe, expect, it } from 'vitest';
import { backNameWidth, centeredTitleLeft, panelShift, titleBeside, titleCentered, titleWidth } from './header-fit';

describe('header fit', () => {
  it.each([
    ['fits', { left: 200, right: 500 }, 0],
    ['passes the left edge', { left: 60, right: 360 }, 40],
    ['passes the right edge', { left: 550, right: 850 }, -50],
    ['is wider than the room', { left: 0, right: 720 }, null],
  ])('moves the tools when the panel %s', (_, panel, shift) => {
    expect(panelShift(panel, { left: 100, right: 800 })).toBe(shift);
  });

  it('shortens the back label and hides it below the minimum', () => {
    expect(backNameWidth(120, 30)).toBe(90);
    expect(backNameWidth(120, 72)).toBe(48);
    expect(backNameWidth(120, 73)).toBeNull();
  });

  it('limits the title to a third of the row', () => {
    expect(titleWidth(100, 32, 1000)).toBe(133);
    expect(titleWidth(900, 32, 1000)).toBe(340);
  });

  it('puts the title beside the tools or hides it when there is no room', () => {
    expect(titleBeside(200, { left: 100, right: 400 })).toEqual({ center: 200, width: 200 });
    expect(titleBeside(200, { left: 100, right: 180 })).toEqual({ center: 140, width: 80 });
    expect(titleBeside(200, { left: 100, right: 155 })).toBeNull();
  });

  it('centers the title until a neighbor pushes it', () => {
    expect(centeredTitleLeft(200, 1000, 900)).toBe(400);
    expect(centeredTitleLeft(200, 1000, 550)).toBe(350);
    expect(titleCentered(200, 400, { left: 100, right: 900 })).toEqual({ center: 500, width: 200 });
    expect(titleCentered(200, 400, { left: 450, right: 600 })).toEqual({ center: 525, width: 150 });
    expect(titleCentered(200, 400, { left: 700, right: 600 })).toEqual({ center: 700, width: 0 });
  });
});
