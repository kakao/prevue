import { describe, expect, it } from 'vitest';
import { commonSize, splitSpecs, trimGroupName } from './specs';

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

describe('splitSpecs', () => {
  const dark = { kind: 'dark', text: 'Dark' }, ko = { kind: 'locale', text: { t: 'ko' } }, en = { kind: 'locale', text: { t: 'en' } };

  it('모든 장에 있는 칸은 묶음으로 올리고 다른 칸만 장에 남긴다', () => {
    expect(splitSpecs([{ specs: [dark, ko] }, { specs: [{ ...dark }, en] }])).toEqual({ shared: [dark], own: [[ko], [en]] });
  });

  it('한 장짜리 묶음은 칸을 장에 둔다', () => {
    expect(splitSpecs([{ specs: [dark, ko] }])).toEqual({ shared: [], own: [[dark, ko]] });
  });
});
