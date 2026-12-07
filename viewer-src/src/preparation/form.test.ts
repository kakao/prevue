import { describe, expect, it } from 'vitest';
import { bonesOf, frameSize, LAYOUTS, NEUTRAL, roomOf, shapeOf } from './form';

describe('shapeOf', () => {
  it.each([
    [360, 780.19, 'phone', false],
    [411.43, 914.29, 'phone', false],
    [320, 640, 'phone', false],
    [1280, 800, 'tablet', false],
    [673.14, 841.14, 'tablet', false],
    [891.05, 411.05, 'landscape', false],
    [640, 320, 'landscape', false],
    [200, 230.1, 'component', false],
    [150, 48, 'component', true],
    [400, 56, 'component', true],
  ])('%s×%s dp 는 %s', (width, height, form, flat) => {
    expect(shapeOf({ width, height, unit: 'dp' })).toEqual({ form, flat });
  });

  it('dp 를 모르면 비율로만 폰 · 가로 · 부품을 가른다', () => {
    expect(shapeOf({ width: 2560, height: 1600, unit: 'px' })).toEqual({ form: 'landscape', flat: false });
    expect(shapeOf({ width: 720, height: 1560, unit: 'px' })).toEqual({ form: 'phone', flat: false });
    expect(shapeOf({ width: 300, height: 96, unit: 'px' })).toEqual({ form: 'landscape', flat: false });
    expect(shapeOf({ width: 400, height: 460, unit: 'px' })).toEqual({ form: 'component', flat: false });
  });
});

describe('frameSize', () => {
  const room = roomOf({ width: 1440, height: 900 });

  it('그림 자리 높이에 맞추고 비율을 지킨다', () => {
    const size = frameSize({ width: 360, height: 780.19 }, room);
    expect(size.height).toBe(440);
    expect(size.width / size.height).toBeCloseTo(360 / 780.19, 2);
  });

  it('넓은 그림은 폭 상한에 맞춘다', () => {
    expect(frameSize({ width: 1280, height: 800 }, room)).toEqual({ width: 520, height: 325 });
  });

  it('작은 부품은 두 배까지만 키운다', () => {
    expect(frameSize({ width: 150, height: 48 }, room)).toEqual({ width: 300, height: 96 });
  });

  it('좁은 창은 창 폭에서 64px 를 뺀 폭을 넘지 않는다', () => {
    expect(frameSize(NEUTRAL, roomOf({ width: 300, height: 900 })).width).toBeLessThanOrEqual(236);
  });
});

describe('bonesOf', () => {
  it('형태를 모르면 중립 골격이고 쓰지 않는 칸은 꺼진다', () => {
    const bones = bonesOf(null);
    expect(bones.filter(b => !b.off)).toHaveLength(4);
    expect(bones[4]).toEqual({ box: LAYOUTS.phone[4], off: true });
  });

  it('납작한 부품은 줄 하나다', () => {
    expect(bonesOf({ form: 'component', flat: true }).filter(b => !b.off)).toHaveLength(1);
  });

  it('형태마다 칸 여덟 자리가 있다', () => {
    for (const layout of Object.values(LAYOUTS)) expect(layout).toHaveLength(8);
  });
});
