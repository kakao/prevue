import { describe, expect, it } from 'vitest';
import { fuzzy, matchFile, type FileEntry } from './match';

const file = (rel: string, functions: string[] = []): FileEntry => ({
  path: `/repo/${rel}`, rel, module: ':app', mtime: 0, functions, name: rel.slice(rel.lastIndexOf('/') + 1),
});

describe('fuzzy', () => {
  it('matches only when the letters appear in order', () => {
    expect(fuzzy('abc', 'aXbXc')).not.toBeNull();
    expect(fuzzy('cba', 'aXbXc')).toBeNull();
    expect(fuzzy('abcd', 'abc')).toBeNull();
  });

  it('matches everything with an empty query', () => {
    expect(fuzzy('', 'Anything')).toEqual({ score: 0, idx: [] });
  });

  it('ignores case', () => {
    expect(fuzzy('rsc', 'RealtimeSheetContent')?.idx).toEqual([0, 8, 13]);
  });

  it('picks CamelHump heads over earlier letters inside a word', () => {
    expect(fuzzy('RSC', 'RealtimeSheetContent')?.idx).toEqual([0, 8, 13]);
  });

  it('treats separators and digit runs as word heads', () => {
    expect(fuzzy('d', 'card_detail')?.idx).toEqual([5]);
    expect(fuzzy('2', 'screen2')?.idx).toEqual([6]);
  });

  it('never lets scattered heads beat a contiguous run', () => {
    const run = fuzzy('sheet', 'SheetContent')!.score;
    expect(run).toBeGreaterThanOrEqual(fuzzy('sheet', 'SomeHomeEditorEventTab')!.score);
    expect(run).toBeGreaterThan(fuzzy('sheet', 'Sxhxexext')!.score);
  });

  it('scores a match at the start above the same match later', () => {
    expect(fuzzy('card', 'CardList')!.score).toBeGreaterThan(fuzzy('card', 'BigCardList')!.score);
  });
});

describe('matchFile', () => {
  it('needs every word to match somewhere', () => {
    const f = file('feature/home/HomeScreen.kt', ['HomePreview']);
    expect(matchFile(['home', 'screen'], f)).not.toBeNull();
    expect(matchFile(['home', 'zzz'], f)).toBeNull();
  });

  it('ranks a file-name match above a function match above a path match', () => {
    const byName = matchFile(['badge'], file('ui/Badge.kt'))!.score;
    const byFn = matchFile(['badge'], file('ui/Chips.kt', ['Badge']))!.score;
    const byPath = matchFile(['badge'], file('badge/Chips.kt'))!.score;
    expect(byName).toBeGreaterThan(byFn);
    expect(byFn).toBeGreaterThan(byPath);
  });

  it('reports the matched letters of the file name and of each function', () => {
    const m = matchFile(['card', 'dark'], file('ui/CardList.kt', ['CardListDarkPreview']))!;
    expect([...m.name]).toEqual([0, 1, 2, 3]);
    expect([...m.fns.get('CardListDarkPreview')!]).toEqual([8, 9, 10, 11]);
  });

  it('matches the directory only by contiguous letters', () => {
    const f = file('feature/settings/ui/Dialog.kt');
    expect(matchFile(['settings'], f)).not.toBeNull();
    expect(matchFile(['feed'], f)).toBeNull();
  });
});
