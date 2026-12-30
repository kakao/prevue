import { describe, expect, it } from 'vitest';
import { sheetPosition, sheetSize } from './sheet-place';

const view = (width: number, height: number) => ({ width, height });

describe('시트 크기', () => {
  it('폭은 카드의 1.5배이고 420보다 좁지 않다', () => {
    expect(sheetSize(300, view(1440, 900)).width).toBe(450);
    expect(sheetSize(200, view(1440, 900)).width).toBe(420);
  });

  it('좁은 창에서는 좌우 여백 16 안으로 줄인다', () => {
    expect(sheetSize(160, view(480, 800)).width).toBe(420);
    expect(sheetSize(160, view(360, 800)).width).toBe(328);
  });

  it('그림 칸은 창 높이의 60%를 넘지 않는다', () => {
    const { width, stage } = sheetSize(900, view(2000, 500));
    expect(width).toBe(544);
    expect(stage).toBe(300);
  });
});

describe('시트 자리', () => {
  const sheet = { width: 420, height: 400 };

  it('카드 한가운데에 맞춘다', () => {
    expect(sheetPosition({ left: 500, top: 300, width: 300, height: 260 }, sheet, view(1440, 900))).toEqual({ left: 440, top: 230 });
  });

  it('창 가장자리 카드는 여백 16 안에 둔다', () => {
    expect(sheetPosition({ left: 0, top: 0, width: 100, height: 100 }, sheet, view(1440, 900))).toEqual({ left: 16, top: 16 });
    expect(sheetPosition({ left: 1340, top: 850, width: 100, height: 100 }, sheet, view(1440, 900))).toEqual({ left: 1004, top: 484 });
  });

  it('카드가 없으면 창 한가운데에 둔다', () => {
    expect(sheetPosition(undefined, sheet, view(1440, 900))).toEqual({ left: 510, top: 250 });
  });
});
