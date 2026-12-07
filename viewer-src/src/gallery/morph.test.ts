import { describe, expect, it } from 'vitest';
import { backLit, frames, gone, leave, lit, plate, shot, shownAt, words } from './morph';

const scaleOf = (transform: unknown) => (/scale\(([^,)]+)(?:,\s*([^)]+))?\)/.exec(String(transform)) ?? []).slice(1).filter(Boolean).map(Number);
const translateOf = (transform: unknown) => (/translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(String(transform)) ?? []).slice(1).map(Number);

describe('frames', () => {
  it('from → to 사이를 고르게 찍고 offset 은 0 → 1', () => {
    const k = frames(.2, 1, p => ({ opacity: p }), 4);
    expect(k.map(f => f.offset)).toEqual([0, .25, .5, .75, 1]);
    expect(k.map(f => f.opacity)).toEqual([.2, .4, .6000000000000001, .8, 1]);
  });

  it('닫기는 같은 모습 함수를 거꾸로 찍는다', () => {
    expect(frames(1, 0, p => ({ opacity: p }), 2).map(f => f.opacity)).toEqual([1, .5, 0]);
  });
});

describe('shownAt', () => {
  it('곡선이 걸린 진행도를 움직임의 구간에 옮긴다', () => {
    expect(shownAt(.3, 1, .5)).toBeCloseTo(.65);
    expect(shownAt(1, 0, .25)).toBeCloseTo(.75);
  });

  it('진행도가 없으면 도착값', () => {
    expect(shownAt(.3, 0, null)).toBe(0);
  });
});

describe('plate', () => {
  const cover = { left: 100, top: 200, width: 240, height: 180 };
  const sheet = { left: 300, top: 50, width: 480, height: 600 };
  const p0 = plate(cover, sheet, 400, 12);

  it('카드 쪽에서는 가로 · 세로를 따로 줄여 시트 그림 칸이 카드 그림 칸과 같은 판이 된다', () => {
    const k = p0.box(0);
    const [x, y] = scaleOf(k.transform);
    expect([x, y]).toEqual([.5, .45]);
    expect(translateOf(k.transform)).toEqual([-200, 150]);
    expect(400 * y).toBeCloseTo(cover.height);
    expect(String(k.clipPath)).toMatch(/^inset\(0 0 200px 0 round 24px \/ 26\.66+\d*px\)$/);
  });

  it('시트 쪽에서는 그대로이고 자르지 않는다', () => {
    const k = p0.box(1);
    expect(scaleOf(k.transform)).toEqual([1, 1]);
    expect(String(k.clipPath)).toBe('inset(0 0 0px 0 round 12px / 12px)');
  });

  it('판 그림자는 진행도를 따라 자라고 화면의 모서리는 늘 같은 둥글기', () => {
    const s0 = p0.shade(0), s1 = p0.shade(1);
    expect([s0.opacity, s1.opacity]).toEqual([0, 1]);
    const [x, h] = scaleOf(s0.transform);
    expect(600 * h).toBeCloseTo(cover.height);
    expect(String(s0.borderRadius)).toBe(`${12 / x}px / ${12 / h}px`);
  });
});

describe('shot', () => {
  const src = { left: 120, top: 220, width: 100, height: 120 };
  const dst = { left: 400, top: 80, width: 200, height: 400 };
  const m = shot(src, dst, { top: [10, 10], bottom: [0, 10] });

  it('폭으로 맞추고 카드에서 보이는 만큼만 남긴다', () => {
    expect(m.scale).toBe(.5);
    expect(m.height(0) * m.scale).toBeCloseTo(src.height);
    expect(m.height(1)).toBe(dst.height);
  });

  it('카드 그림 칸이 그림보다 길면 판도 그림 아래로 이어진 데서 출발한다', () => {
    const long = shot({ ...src, height: 260 }, dst, { top: [10, 10], bottom: [0, 10] });
    expect(long.height(0) * long.scale).toBeCloseTo(260);
    expect(long.height(1)).toBe(dst.height);
  });

  it('줄인 만큼 둥글기를 되돌리고 아래 모서리는 카드의 각진 모양에서 출발한다', () => {
    expect(String(m.frame(0).borderRadius)).toBe('20px 20px 0px 0px');
    expect(String(m.frame(1).borderRadius)).toBe('10px 10px 10px 10px');
  });

  it('카드 그림 칸에 닿은 그림은 아래 그림자를 그 경계에서 자르고, 뜬 그림은 자르지 않는다', () => {
    expect(String(m.shade(true, 12)(0).clipPath)).toBe('inset(-12px -12px 160px -12px)');
    expect(String(m.shade(true, 12)(1).clipPath)).toBe('inset(-12px -12px -12px -12px)');
    expect(String(m.shade(false, 12)(0).clipPath)).toBe('inset(-12px -12px -12px -12px)');
  });

  it('그림 아래 이름표는 날아오는 그림의 아래 모서리를 따라간다', () => {
    const cap = { left: 450, top: 490, width: 100, height: 16 };
    expect(translateOf(m.under(cap)(0).transform)).toEqual([-305, -145]);
    expect(cap.left - 305).toBe(src.left + 50 * m.scale);
    expect(cap.top - 145).toBe(src.top + src.height + 10 * m.scale);
    expect(String(m.under(cap)(1).transform)).toBe('translate(0px, 0px) scale(1)');
  });
});

describe('words', () => {
  const src = { left: 100, top: 400, width: 80, height: 20 };
  const dst = { left: 300, top: 500, width: 160, height: 24 };

  it('글자 크기 비율로 줄이고 줄 가운데를 맞춘다', () => {
    const k = words(src, dst, 14 / 16, false).move(0);
    const [s] = scaleOf(k.transform);
    const [, dy] = translateOf(k.transform);
    expect(s).toBe(.875);
    expect(dst.top + dy + dst.height * s / 2).toBeCloseTo(src.top + src.height / 2);
    expect(k.width).toBeUndefined();
  });

  it('카드에서 말줄임된 이름은 카드 폭에서 출발한다', () => {
    const m = words(src, dst, .5, true).move;
    expect(m(0).width).toBe('160px');
    expect(m(1).width).toBe('160px');
    expect(words({ ...src, width: 60 }, dst, .5, true).move(0).width).toBe('120px');
  });
});

describe('걷힘 · 나타남', () => {
  it('카드에만 있는 것은 앞부분에 걷히고 시트에만 있는 것은 뒤에 나타난다', () => {
    expect([gone(0), gone(.5), gone(1)]).toEqual([1, 0, 0]);
    expect([lit(.4), lit(.9)]).toEqual([0, 1]);
    expect([backLit(.15), backLit(.5)]).toEqual([0, 1]);
  });


  it('걷히는 것은 도착할 자리 쪽으로 옮겨 간다', () => {
    const k = leave({ left: 10, top: 20, width: 5, height: 5 }, { x: 110, y: 70 })(1);
    expect(translateOf(k.transform)).toEqual([100, 50]);
    expect(k.opacity).toBe(0);
  });
});
