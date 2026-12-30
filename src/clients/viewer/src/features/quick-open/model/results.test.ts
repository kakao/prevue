import { describe, expect, it } from 'vitest';
import type { SearchFile } from './match';
import { firstSelection, named, searchFiles, selectedAt, stepSelection } from './results';

const file = (name: string, mtime = 0, functions: string[] = []): SearchFile =>
  ({ path: `/repo/${name}.kt`, rel: `app/${name}.kt`, module: ':app', mtime, functions });
const files = (count: number) => named(Array.from({ length: count }, (_, i) => file(`File${i}`)));
const paths = (rows: Array<{ file: SearchFile }>) => rows.map(row => row.file.path);

describe('searchFiles', () => {
  it('tells loading apart from an empty list', () => {
    expect(searchFiles(null, '', [])).toMatchObject({ loading: true, sections: [] });
    expect(searchFiles([], '', [])).toMatchObject({ loading: false, empty: true });
  });

  it('keeps recent files out of the changed section and fills eight rows', () => {
    const { sections } = searchFiles(files(12), '', ['/repo/File1.kt', '/repo/File9.kt', '/repo/Gone.kt']);
    expect(sections.map(s => s.title)).toEqual(['quickopen.changed', 'quickopen.opened']);
    expect(sections.flatMap(s => s.rows)).toHaveLength(8);
    expect(paths(sections[1].rows)).toEqual(['/repo/File9.kt']);
  });

  it('counts the matches it does not show', () => {
    const { sections, more } = searchFiles(files(12), 'file', []);
    expect(sections[0].rows).toHaveLength(8);
    expect(more).toBe(4);
  });

  it('orders equal matches by the latest change', () => {
    const { sections } = searchFiles(named([{ ...file('Card', 1), path: '/old' }, { ...file('Card', 2), path: '/new' }]), 'card', []);
    expect(paths(sections[0].rows)).toEqual(['/new', '/old']);
  });

  it('shows the function that matches most and counts the others', () => {
    const { sections } = searchFiles(named([file('Zed', 0, ['CardA', 'CardLong'])]), 'card cardlong', []);
    expect(sections[0].rows[0].fn).toMatchObject({ fn: 'CardLong' });
  });

  it('has no section when nothing matches', () => {
    expect(searchFiles(files(3), 'zzzz', [])).toEqual({ sections: [], more: 0, empty: false, loading: false });
  });
});

describe('selection', () => {
  it('starts on the first row only for a query', () => {
    expect(firstSelection('  ')).toBe(-1);
    expect(firstSelection('card')).toBe(0);
  });

  it('stays inside the rows and comes back when they return', () => {
    expect([5, 2, 0, 5].map(count => selectedAt(3, count))).toEqual([3, 1, -1, 3]);
  });

  it('wraps at both ends and starts from the near end', () => {
    expect(stepSelection(-1, 1, 3)).toBe(0);
    expect(stepSelection(-1, -1, 3)).toBe(2);
    expect(stepSelection(2, 1, 3)).toBe(0);
    expect(stepSelection(0, -1, 3)).toBe(2);
    expect(stepSelection(0, 1, 0)).toBe(-1);
  });
});
