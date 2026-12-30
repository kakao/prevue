import { moduleOf } from '../../../shared/lib/module-name';
import type { Message } from '../../../shared/i18n/messages';

export type CardImage = { url: string; w: number; h: number; at?: number };
type FrontSheet = { i: number; name: string; variant: string | null; image: CardImage };
export type CardAnswer = { sheets: number; front: FrontSheet[]; failure: Message | null };
export type PreviewFile = { path: string; rel: string; module: string; mtime: number; functions: string[]; shots?: CardAnswer | null };
export type CardView =
  | { status: 'loading' }
  | { status: 'done'; sheets: number; front: FrontSheet[]; image: CardImage }
  | { status: 'error'; sheets: number; failure: Message | null };

export function viewOf(a: CardAnswer | null): CardView {
  const first = a?.front[0];
  return a && first ? { status: 'done', sheets: a.sheets, front: a.front, image: first.image }
    : { status: 'error', sheets: a?.sheets ?? 0, failure: a?.failure ?? null };
}

export const stemOf = (f: Pick<PreviewFile, 'rel'>) => f.rel.slice(f.rel.lastIndexOf('/') + 1).replace(/\.kts?$/, '');

const segsOf = (f: Pick<PreviewFile, 'rel'>) => f.rel.match(/(?:^|\/)src\/[^/]+\/(?:java|kotlin)\/(.+)\/[^/]+$/)?.[1].split('/') ?? [];

function commonHead(files: Array<Pick<PreviewFile, 'rel'>>): string[] {
  const all = files.map(segsOf).filter(s => s.length);
  if (!all.length) return [];
  return all.reduce((head, s) => { let i = 0; while (i < head.length && i < s.length && head[i] === s[i]) i++; return head.slice(0, i); });
}

export function packageOf(f: Pick<PreviewFile, 'rel'>, head: string[]): string {
  const s = segsOf(f);
  if (!s.length) return f.rel.includes('/') ? f.rel.slice(0, f.rel.lastIndexOf('/')) : '';
  return s.slice(head.length).join('.') || s.join('.');
}

const byChanged = (files: PreviewFile[]) => [...files].sort((a, b) => b.mtime - a.mtime || a.rel.localeCompare(b.rel));

export const stale = (f: Pick<PreviewFile, 'mtime'>, image: { at?: number } | null | undefined) => image?.at != null && f.mtime > image.at;

export const titleOf = (stem: string) => stem.replace(/(?<=.)Previews?$/, '');

export function shortName(fn: string, stem: string) {
  const bare = fn.replace(/Preview$/, '');
  const head = [stem, titleOf(stem)].find(h => bare.startsWith(h) && (bare.length === h.length || /^[A-Z0-9]/.test(bare[h.length])));
  const rest = head ? bare.slice(head.length) : bare;
  return rest || bare || fn;
}

export function previewNames(functions: string[], stem: string): string[] {
  const title = titleOf(stem);
  return [...new Set(functions.map(fn => shortName(fn, stem)))].filter(n => n !== title && n !== stem);
}

export function linesOf(text: string, room: number, width: (s: string) => number) {
  let lines = 1, used = 0;
  for (const word of text.split(' ')) {
    const w = width(word), gap = used ? width(' ') : 0;
    if (used && used + gap + w <= room) { used += gap + w; continue; }
    if (used) lines++;
    lines += Math.max(0, Math.ceil(w / room) - 1);
    used = w > room ? w % room || room : w;
  }
  return lines;
}

export function foldNames(names: string[], fits: (s: string) => boolean): string | null {
  for (let k = names.length; k >= 1; k--) {
    const s = names.slice(0, k).join(', ') + (k < names.length ? ` +${names.length - k}` : '');
    if (fits(s)) return s;
  }
  return null;
}

export function majorityModule(modules: string[]): string | null {
  const n = new Map<string, number>();
  for (const m of modules) n.set(m, (n.get(m) ?? 0) + 1);
  for (const [m, c] of n) if (c > modules.length / 2) return m;
  return null;
}

export function moduleShown(mod: string, module: string, pkg: string, major: string | null) {
  if (!mod || module === major) return '';
  const path = pkg.replace(/\./g, '/');
  return path === mod || path.startsWith(`${mod}/`) ? '' : mod;
}

type Group<T> = { name: string | null; items: T[] };

export function groupsOf<T extends { pkg: string }>(list: T[]): Group<T>[] {
  const key = (t: T, depth: number) => t.pkg.split('.').slice(0, depth).join('.');
  const sizes = new Map<string, number>();
  for (const t of list) sizes.set(key(t, 1), (sizes.get(key(t, 1)) ?? 0) + 1);
  const split = new Set([...sizes].filter(([k, n]) => n > list.length / 2 && list.some(t => key(t, 1) === k && t.pkg.split('.').length > 1)).map(([k]) => k));
  const out = new Map<string, T[]>();
  for (const t of list) { const g = split.has(key(t, 1)) ? key(t, 2) : key(t, 1); out.set(g, [...(out.get(g) ?? []), t]); }
  const named: Group<T>[] = [], other: T[] = [];
  for (const [k, ts] of out) (k && ts.length > 1 ? named.push({ name: k, items: ts }) : other.push(...ts));
  const rest = new Set(other);
  if (rest.size) named.push({ name: null, items: list.filter(t => rest.has(t)) });
  return named;
}

export type CardText = { title: string; file: string; names: string[]; mod: string; pkg: string | null };
export type Section = { name: string | null; cards: Array<{ file: PreviewFile; text: CardText }> };

const textOf = (f: PreviewFile, mod: string, pkg: string | null): CardText => {
  const file = stemOf(f);
  return { title: titleOf(file), file, names: previewNames(f.functions, file), mod, pkg };
};

export function sectionsOf(files: PreviewFile[]): Section[] {
  const head = commonHead(files), major = majorityModule(files.map(f => f.module));
  return groupsOf(byChanged(files).map(file => ({ file, pkg: packageOf(file, head) }))).map(({ name, items }) => ({
    name,
    cards: items.map(({ file, pkg }) => ({ file, text: name == null ? textOf(file, moduleShown(moduleOf(file.module), file.module, pkg, major), pkg) : textOf(file, '', null) })),
  }));
}

export function detailText(file: PreviewFile, files: PreviewFile[]): CardText {
  const major = majorityModule(files.map(f => f.module));
  return textOf(file, moduleShown(moduleOf(file.module), file.module, packageOf(file, commonHead(files)), major), packageOf(file, []));
}
