import { describe, expect, it } from 'vitest';
import { isShared, nextRows, placeOf, withoutLeft, type Row, type Tab } from './rows';

const tab = (key: string, patch: Partial<Tab> = {}): Tab => ({ key, name: key, dim: '', module: null, title: key, active: false, stale: false, sourceSet: null, ...patch });
const tabs = (keys: string) => [...keys].map(key => tab(key));
const shown = (rows: Row[]) => rows.map(row => (row.leaving ? '-' : '') + row.tab.key).join(' ');

describe('레일의 줄', () => {
  it('서버가 준 탭 순서를 따른다', () => {
    expect(shown(nextRows(nextRows([], tabs('abc')), tabs('cab')))).toBe('c a b');
  });
  it('닫힌 탭은 있던 자리에서 사라진다', () => {
    expect(shown(nextRows(nextRows([], tabs('abc')), tabs('ac')))).toBe('a -b c');
    expect(shown(nextRows(nextRows([], tabs('abc')), tabs('bc')))).toBe('-a b c');
  });
  it('나란히 닫힌 탭의 순서를 지킨다', () => {
    const once = nextRows(nextRows([], tabs('abcd')), tabs('acd'));
    expect(shown(nextRows(once, tabs('ad')))).toBe('a -b -c d');
    expect(shown(nextRows(nextRows([], tabs('abc')), []))).toBe('-a -b -c');
  });
  it('사라지는 중에 돌아온 탭은 한 줄이다', () => {
    const closing = nextRows(nextRows([], tabs('abc')), tabs('ac'));
    expect(shown(nextRows(closing, tabs('abc')))).toBe('a b c');
  });
  it('다 사라진 줄만 뺀다', () => {
    const closing = nextRows(nextRows([], tabs('abc')), tabs('ac'));
    expect(shown(withoutLeft(closing, 'b'))).toBe('a c');
    expect(shown(withoutLeft(closing, 'a'))).toBe('a -b c');
  });
});

it('이름 옆에는 있는 것만 가운뎃점으로 잇는다', () => {
  expect(placeOf(tab('a'))).toBe('');
  expect(placeOf(tab('a', { module: ':app' }))).toBe(':app');
  expect(placeOf(tab('a', { dim: 'ui', module: ':app' }))).toBe('ui · :app');
});

it('android로 시작하지 않는 소스 세트가 공유 소스다', () => {
  expect(['commonMain', 'androidMain', '', null, undefined].map(isShared)).toEqual([true, false, false, false, false]);
});
