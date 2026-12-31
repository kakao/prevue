import type { CardBox, CardModifier, CardOrigin, CardPreview, CardRow, CardTree, PointNode } from '../view';

export type TreeHit = PointNode & { id: number; ups: number[]; mods: CardModifier[] | null };

const rowOf = (n: TreeHit): CardRow => ({ id: String(n.id), name: n.name || `${n.fileName}:${n.lineNumber}` });

export function treeOf(list: TreeHit[], here: TreeHit): CardTree {
  const byId = new Map(list.map(n => [n.id, n]));
  const parentOf = (n: TreeHit) => { for (let i = n.ups.length - 1; i >= 0; i--) if (byId.has(n.ups[i])) return n.ups[i]; return null; };
  const parent = parentOf(here);
  const level = list.filter(n => parentOf(n) === parent).sort((a, b) => a.id - b.id);
  return {
    ups: here.ups.filter(id => byId.has(id)).map(id => rowOf(byId.get(id)!)),
    here: rowOf(here),
    before: level.filter(n => n.id < here.id).map(rowOf),
    after: level.filter(n => n.id > here.id).map(rowOf),
    downs: list.filter(n => parentOf(n) === here.id).sort((a, b) => a.id - b.id).map(rowOf),
  };
}

export function boxOf(n: TreeHit, dpPerPx: number | null): CardBox {
  const [l, t, r, b] = n.bounds, k = dpPerPx ?? 1;
  return { width: (r - l) * k, height: (b - t) * k, unit: dpPerPx ? 'dp' : 'px', padded: !!n.mods?.some(m => m.name === 'padding') };
}

export type PreviewFiles = {
  ready?: boolean;
  files?: Array<{ path: string; rel: string; previews?: Array<{ fn: string; calls: string[] }> }>;
  composables?: Array<{ name: string; module: string }>;
};
export type PreviewIndex = { modules: Map<string, string>; callers: Map<string, CardPreview[]> };

export function indexOf(d: PreviewFiles): PreviewIndex {
  const modules = new Map((d.composables || []).map(c => [c.name, c.module]));
  const callers = new Map<string, CardPreview[]>();
  for (const f of d.files || []) for (const p of f.previews || []) for (const name of new Set(p.calls)) {
    const list = callers.get(name) ?? [];
    list.push({ file: f.path, rel: f.rel, fn: p.fn });
    callers.set(name, list);
  }
  return { modules, callers };
}

export function originOf(n: Pick<PointNode, 'name' | 'origin'>, index: PreviewIndex | null): CardOrigin {
  if (n.origin === 'compose' || n.origin === 'library') return n.origin;
  if (n.origin !== 'project' || !index || !n.name) return null;
  const module = index.modules.get(n.name);
  return module ? { module } : null;
}

export function previewsOf(name: string | null | undefined, index: PreviewIndex | null, seen: { file: string | null; fn: string | null }): CardPreview[] {
  if (!index || !name) return [];
  return (index.callers.get(name) || []).filter(p => !(p.file === seen.file && p.fn === seen.fn));
}
