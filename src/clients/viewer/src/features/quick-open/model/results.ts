import { matchFile, type FileEntry, type FileMatch, type SearchFile } from './match';

const ROWS = 8, CHANGED = 5;

type BestFn = { fn: string; idx: Set<number>; more: number };
export type SearchRow = { file: FileEntry; match?: FileMatch; fn: BestFn | null };
type Section = { title?: string; rows: SearchRow[] };
export type SearchResults = { sections: Section[]; more: number; empty: boolean; loading: boolean };

export const named = (files: SearchFile[]): FileEntry[] => files.map(f => ({ ...f, name: f.rel.split('/').pop()! }));

function bestFn(m: FileMatch): BestFn | null {
  let best: [string, Set<number>] | null = null;
  for (const [fn, idx] of m.fns) if (!best || idx.size > best[1].size) best = [fn, idx];
  return best && { fn: best[0], idx: best[1], more: m.fns.size - 1 };
}

export function searchFiles(files: FileEntry[] | null, query: string, recent: string[]): SearchResults {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!files) return { sections: [], more: 0, empty: !words.length, loading: true };
  if (!words.length) {
    const byPath = new Map(files.map(f => [f.path, f]));
    const changed = files.slice(0, CHANGED);
    const seen = new Set(changed.map(f => f.path));
    const opened = recent.map(p => byPath.get(p)).filter((f): f is FileEntry => !!f && !seen.has(f.path));
    const room = ROWS - changed.length;
    const more = opened.length < room ? files.slice(CHANGED).filter(f => !opened.includes(f)).slice(0, room - opened.length) : [];
    const sections: Section[] = [{ title: 'quickopen.changed', rows: [...changed, ...more].map(file => ({ file, fn: null })) }];
    if (opened.length) sections.push({ title: 'quickopen.opened', rows: opened.slice(0, room).map(file => ({ file, fn: null })) });
    return { sections, more: 0, empty: true, loading: false };
  }
  const hits: Array<{ file: FileEntry; match: FileMatch }> = [];
  for (const file of files) { const match = matchFile(words, file); if (match) hits.push({ file, match }); }
  hits.sort((a, b) => b.match.score - a.match.score || b.file.mtime - a.file.mtime);
  const rows = hits.slice(0, ROWS).map(hit => ({ ...hit, fn: bestFn(hit.match) }));
  return { sections: rows.length ? [{ rows }] : [], more: Math.max(0, hits.length - ROWS), empty: false, loading: false };
}

export const firstSelection = (query: string) => query.trim() ? 0 : -1;
export const selectedAt = (chosen: number, count: number) => Math.min(chosen, count - 1);

export function stepSelection(at: number, direction: 1 | -1, count: number) {
  if (!count) return -1;
  if (at < 0) return direction > 0 ? 0 : count - 1;
  return (at + direction + count) % count;
}
