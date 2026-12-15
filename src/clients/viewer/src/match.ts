
import type { CardAnswer } from './gallery/queue';

export type PreviewFile = { path: string; rel: string; module: string; mtime: number; functions: string[]; shots?: CardAnswer | null };
export type FileEntry = PreviewFile & { name: string; dir?: string };
export type FileMatch = { score: number; name: Set<number>; fns: Map<string, Set<number>> };

const NEG = -1e9;
const SEP = /[/._\-\s]/;
const isUpper = (c: string) => c !== c.toLowerCase();

function head(text: string, j: number) {
  if (j === 0) return true;
  const a = text[j - 1], b = text[j];
  return SEP.test(a) || (isUpper(b) && !isUpper(a)) || (/\d/.test(b) && !/\d/.test(a));
}

export function fuzzy(q: string, text: string): { score: number; idx: number[] } | null {
  const n = q.length, m = text.length;
  if (!n) return { score: 0, idx: [] };
  if (n > m) return null;
  const ql = q.toLowerCase(), tl = text.toLowerCase();
  for (let i = 0, j = 0; i < n; j++) { if (j >= m) return null; if (tl[j] === ql[i]) i++; }
  const dp = Array.from({ length: n }, () => new Float64Array(m).fill(NEG));
  const back = Array.from({ length: n }, () => new Int32Array(m).fill(-1));
  for (let j = 0; j < m; j++) if (tl[j] === ql[0]) dp[0][j] = 1 + (head(text, j) ? 8 : 0) + (j === 0 ? 4 : 0) - j * .02;
  for (let i = 1; i < n; i++) {
    let run = NEG, runAt = -1;
    for (let j = i; j < m; j++) {
      if (j >= 2 && dp[i - 1][j - 2] > run) { run = dp[i - 1][j - 2]; runAt = j - 2; }
      if (tl[j] !== ql[i]) continue;
      const h = head(text, j) ? 8 : 0;
      const near = dp[i - 1][j - 1] > NEG ? dp[i - 1][j - 1] + 1 + 5 + h : NEG;
      const far = run > NEG ? run + 1 + h - 3 : NEG;
      if (near >= far && near > NEG) { dp[i][j] = near; back[i][j] = j - 1; }
      else if (far > NEG) { dp[i][j] = far; back[i][j] = runAt; }
    }
  }
  let best = NEG, at = -1;
  for (let j = 0; j < m; j++) if (dp[n - 1][j] > best) { best = dp[n - 1][j]; at = j; }
  if (at < 0) return null;
  const idx = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) { idx[i] = at; at = back[i][at]; }
  return { score: best, idx };
}

const dirOf = (f: FileEntry) => (f.dir ??= f.rel.slice(0, f.rel.length - f.name.length).toLowerCase());

const WEIGHT = { name: 30, fn: 15, path: 0 };

type Best = { s: number; kind: 'name'; idx: number[] } | { s: number; kind: 'fn'; fn: string; idx: number[] } | { s: number; kind: 'path' };

export function matchFile(words: string[], f: FileEntry): FileMatch | null {
  let score = 0;
  const name = new Set<number>(), fns = new Map<string, Set<number>>();
  for (const w of words) {
    let best: Best | null = null;
    const n = fuzzy(w, f.name);
    if (n) best = { s: n.score + WEIGHT.name, kind: 'name', idx: n.idx };
    for (const fn of f.functions) {
      const r = fuzzy(w, fn);
      if (r && (!best || r.score + WEIGHT.fn > best.s)) best = { s: r.score + WEIGHT.fn, kind: 'fn', fn, idx: r.idx };
    }
    if (!best && dirOf(f).includes(w.toLowerCase())) best = { s: 10 + WEIGHT.path, kind: 'path' };
    if (!best) return null;
    score += best.s;
    if (best.kind === 'name') best.idx.forEach(i => name.add(i));
    else if (best.kind === 'fn') { const s = fns.get(best.fn) || new Set<number>(); best.idx.forEach(i => s.add(i)); fns.set(best.fn, s); }
  }
  return { score, name, fns };
}
