import { describe, expect, it } from 'vitest';
import { foldNames, groupsOf, linesOf, majorityModule, moduleShown, previewNames, shortName, titleOf } from './cards';

const rows = (...pkgs: string[]) => pkgs.map((pkg, i) => ({ pkg, i }));
const shape = <T extends { i: number }>(gs: Array<{ name: string | null; items: T[] }>) => gs.map(g => [g.name, g.items.map(t => t.i)]);

describe('groupsOf', () => {
  it('패키지 첫 마디로 묶고 묶음 순서는 처음 나온 자리를 따른다', () => {
    expect(shape(groupsOf(rows('search.ui', 'map', 'search.data', 'map.layer', 'route', 'route.ui')))).toEqual([
      ['search', [0, 2]], ['map', [1, 3]], ['route', [4, 5]],
    ]);
  });

  it('절반 넘게 몰린 묶음은 한 마디 아래로 쪼갠다', () => {
    expect(shape(groupsOf(rows('core.ui', 'core.ui', 'core.data', 'core.data', 'core.ui', 'map', 'map')))).toEqual([
      ['core.ui', [0, 1, 4]], ['core.data', [2, 3]], ['map', [5, 6]],
    ]);
  });

  it('쪼갠 묶음도 처음 나온 자리를 따른다', () => {
    expect(shape(groupsOf(rows('core.ui', 'map', 'map', 'core.data', 'core.ui', 'core.data', 'core.ui')))).toEqual([
      ['core.ui', [0, 4, 6]], ['map', [1, 2]], ['core.data', [3, 5]],
    ]);
  });

  it('한 장짜리 묶음은 이름 없는 묶음으로 모여 최근 순서 그대로 늘 끝에 온다', () => {
    expect(shape(groupsOf(rows('solo', 'map', 'other', 'map', 'last')))).toEqual([
      ['map', [1, 3]], [null, [0, 2, 4]],
    ]);
  });

  it('패키지가 없는 파일은 이름 없는 묶음에 든다', () => {
    expect(shape(groupsOf(rows('', '', 'map', 'map')))).toEqual([['map', [2, 3]], [null, [0, 1]]]);
  });

  it('모두 한 장짜리면 이름 없는 묶음 하나다', () => {
    expect(shape(groupsOf(rows('a', 'b', 'c')))).toEqual([[null, [0, 1, 2]]]);
  });
});

describe('이름', () => {
  it('파일 이름 끝의 Preview · Previews 를 떼고, 그것뿐인 이름은 그대로 둔다', () => {
    expect(['ComponentPreviews', 'CupPreview', 'Cup', 'Previews', 'PreviewsHost'].map(titleOf))
      .toEqual(['Component', 'Cup', 'Cup', 'Previews', 'PreviewsHost']);
  });

  it('프리뷰 이름은 파일 이름 머리와 Preview 꼬리를 떼고, 다 떼면 남는 이름을 쓴다', () => {
    expect(shortName('SearchBarEmptyPreview', 'SearchBar')).toBe('Empty');
    expect(shortName('ButtonPreview', 'ComponentPreviews')).toBe('Button');
    expect(shortName('SearchBarPreview', 'SearchBar')).toBe('SearchBar');
    expect(shortName('ScrollColumnPreview', 'ScrollPreviews')).toBe('Column');
    expect(shortName('CupcakePreview', 'Cup')).toBe('Cupcake');
    expect(shortName('Cup2Preview', 'Cup')).toBe('2');
  });

  it('카드 이름과 같은 프리뷰 이름은 빼고 겹친 이름은 하나로', () => {
    expect(previewNames(['CupPreview'], 'Cup')).toEqual([]);
    expect(previewNames(['PearlPreview'], 'PearlPreviews')).toEqual([]);
    expect(previewNames(['CupPreview', 'CupDarkPreview', 'CupDarkPreview'], 'Cup')).toEqual(['Dark']);
    expect(previewNames(['ButtonPreview', 'ChipPreview'], 'ComponentPreviews')).toEqual(['Button', 'Chip']);
  });
});

describe('위치 줄의 모듈', () => {
  it('절반 넘는 파일을 가진 모듈만 다수 모듈이다', () => {
    expect(majorityModule([':bmw', ':bmw', ':map'])).toBe(':bmw');
    expect(majorityModule([':a', ':b', ':c'])).toBeNull();
    expect(majorityModule([':a', ':a', ':b', ':b'])).toBeNull();
  });

  it('다수 모듈이거나 패키지 머리와 겹치는 모듈은 적지 않는다', () => {
    expect(moduleShown('bmw', ':bmw', 'map.ui', ':bmw')).toBe('');
    expect(moduleShown('feature/search', ':feature:search:impl', 'feature.search.ui', null)).toBe('');
    expect(moduleShown('feature/f0', ':feature:f0:impl', 'f0', null)).toBe('feature/f0');
    expect(moduleShown('', '', 'f0', null)).toBe('');
    expect(moduleShown('map', ':map', 'mapper.ui', null)).toBe('map');
    expect(moduleShown('map', ':map', 'map', null)).toBe('');
  });
});

describe('foldNames', () => {
  const width = (s: string) => s.length * 10;
  const within = (lines: number, room: number) => (s: string) => linesOf(s, room, width) <= lines;

  it('줄 수 안에 들면 다 보인다', () => {
    expect(foldNames(['Aa', 'Bb', 'Cc'], within(1, 100))).toBe('Aa, Bb, Cc');
  });

  it('넘치면 뒤를 떼고 뗀 수를 +N 으로 붙인다', () => {
    expect(foldNames(['Aaaa', 'Bbbb', 'Cccc', 'Dddd', 'Eeee'], within(2, 120))).toBe('Aaaa, Bbbb, Cccc +2');
  });

  it('한 낱말이 줄보다 길면 그 낱말이 줄을 여럿 먹는다', () => {
    expect(foldNames(['Aaaaaaaaaaaaaaaaa', 'Bb'], within(2, 100))).toBe('Aaaaaaaaaaaaaaaaa +1');
  });

  it('첫 이름도 들지 않으면 없다', () => {
    expect(foldNames(['Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'Bb', 'Cc'], within(1, 100))).toBeNull();
  });
});
