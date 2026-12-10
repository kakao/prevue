import { describe, expect, it } from 'vitest';
import { CAP, capOf, clipped, commonSize, FLOOR, fitScale, groupWidth, layoutRows, trimGroupName } from './board-scale';

describe('capOf', () => {
  it('폰 한 장은 높이 480px 이 되는 배율이다', () => {
    const s = capOf([780]);
    expect(360 * s).toBeCloseTo(221.5, 1);
    expect(780 * s).toBeCloseTo(480, 6);
  });

  it('480px 를 넘지 않는 묶음은 폭 상한 그대로다', () => {
    expect(capOf([48, 200, 576])).toBe(CAP);
  });

  it('가장 높은 장이 120dp 아래면 실제 크기다', () => {
    expect(capOf([28, 48, 119])).toBe(1);
    expect(capOf([28, 120])).toBe(CAP);
  });

  it('긴 화면은 50% 아래로 내리지 않는다', () => {
    expect(capOf([48, 2400])).toBe(.5);
    expect(capOf([1600])).toBe(.5);
  });
});

describe('clipped', () => {
  it('상한에 딱 걸린 장은 자르지 않는다', () => {
    expect(clipped(780, capOf([780]))).toBe(false);
    expect(clipped(891, capOf([891]))).toBe(false);
  });

  it('50% 에서도 480px 를 넘는 장만 자른다', () => {
    const s = capOf([2400, 48]);
    expect(clipped(2400, s)).toBe(true);
    expect(clipped(48, s)).toBe(false);
  });
});

describe('fitScale', () => {
  it('상한에서 한 줄에 들면 상한 그대로다', () => {
    expect(fitScale([28, 64], 1169, 24, 1)).toEqual({ s: 1, w: 100 + 100 + 24, wrap: false });
  });

  it('긴 화면 묶음도 폭이 모자라면 50% 아래로 줄인다', () => {
    const { s, wrap } = fitScale([360, 360, 360, 360], 600, 24, .5);
    expect(wrap).toBe(false);
    expect(s).toBeLessThan(.5);
    expect(s).toBeGreaterThanOrEqual(FLOOR);
  });

  it('하한에서도 넘치면 줄을 바꾸고 상한을 넘지 않는다', () => {
    const r = fitScale([48, 48, 48, 48, 48], 300, 24, 1);
    expect(r.wrap).toBe(true);
    expect(r.s).toBeLessThanOrEqual(1);
    expect(48 * r.s).toBeGreaterThanOrEqual(48 * FLOOR);
  });
});

describe('commonSize', () => {
  const size = (text: string) => ({ kind: 'size', text });

  it('2장 이상에서 되풀이된 최빈 크기만 고른다', () => {
    expect(commonSize([
      { cards: [{ specs: [size('360×780')] }, { specs: [size('360×780')] }] },
      { cards: [{ specs: [size('412×915')] }] },
    ])).toBe('size|"360×780"');
  });

  it('한 번씩만 나오는 크기는 고르지 않는다', () => {
    expect(commonSize([
      { cards: [{ specs: [size('360×780')] }] },
      { cards: [{ specs: [size('412×915')] }] },
    ])).toBeNull();
  });
});

describe('trimGroupName', () => {
  it('끝의 Preview 또는 Previews 만 떼고, 전부 지워지면 원래 이름을 남긴다', () => {
    expect(trimGroupName('PearlListPreview')).toBe('PearlList');
    expect(trimGroupName('PearlPreviews')).toBe('Pearl');
    expect(trimGroupName('Preview')).toBe('Preview');
  });
});

describe('layoutRows', () => {
  it('다음 묶음을 담을 때 15% 이하로 줄어들면 담고 같은 비율로 줄여 창 폭에 맞춘다', () => {
    const groups = [
      { ws: [600], cap: 1 },
      { ws: [500], cap: .8 },
    ];
    const r = layoutRows(groups, 1000, 40, 24);
    expect(r[0].wrap).toBe(false);
    expect(r[1].wrap).toBe(false);
    const k0 = r[0].s / 1;
    const k1 = r[1].s / .8;
    expect(k0).toBeCloseTo(k1, 5);
    expect(k0).toBeGreaterThanOrEqual(.85);
    expect(r[0].w + 40 + r[1].w).toBeCloseTo(1000, 1);
  });

  it('15% 넘게 줄어야 하면 담지 않고 줄을 바꾸며 앞 줄과 마지막 줄은 키우지 않는다', () => {
    const groups = [
      { ws: [500], cap: 1 },
      { ws: [700], cap: 1 },
      { ws: [200], cap: 1 },
    ];
    const r = layoutRows(groups, 1000, 40, 24);
    expect(r[0].s).toBe(1);
    expect(r[0].w).toBe(500);
    expect(r[1].s).toBe(1);
    expect(r[2].s).toBe(1);
    expect(r[1].w + 40 + r[2].w).toBe(940);
  });

  it('최소 폭에 걸린 묶음이 섞여도 실제 줄 폭이 창 폭을 넘지 않는다', () => {
    const groups = [
      { ws: [64], cap: 1 },
      { ws: [900], cap: 1 },
    ];
    const r = layoutRows(groups, 1000, 40, 24);
    expect(groupWidth(groups[0].ws, r[0].s, 24)).toBe(160);
    expect(r[0].w + 40 + r[1].w).toBeLessThanOrEqual(1000.01);
    expect(r[1].s).toBeGreaterThanOrEqual(.85);
  });

  it('하한에서도 넘치는 묶음은 혼자 한 줄에서 줄을 바꾼다', () => {
    const groups = [
      { ws: [360, 360, 360, 360, 360], cap: CAP },
      { ws: [300], cap: 1 },
    ];
    const r = layoutRows(groups, 400, 40, 24);
    expect(r[0].wrap).toBe(true);
    expect(r[0].s).toBeGreaterThanOrEqual(FLOOR);
    expect(r[1].wrap).toBe(false);
    expect(r[1].s).toBe(1);
  });
});
