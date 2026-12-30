export type SpecLike = { kind: string; text: unknown };
export const specKey = (sp: SpecLike) => sp.kind + '|' + JSON.stringify(sp.text);
export const trimGroupName = (name: string) => name.replace(/Previews?$/, '') || name;

export function commonSize(groups: Array<{ cards: Array<{ specs: SpecLike[] }> }>): string | null {
  const counts = new Map<string, number>();
  for (const g of groups) {
    for (const c of g.cards) {
      for (const sp of c.specs) {
        if (sp.kind !== 'size') continue;
        const k = specKey(sp);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
  }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 2 ? top[0] : null;
}

export function splitSpecs<T extends SpecLike>(cards: Array<{ specs: T[] }>): { shared: T[]; own: T[][] } {
  if (cards.length < 2) return { shared: [], own: cards.map(card => card.specs) };
  const keys = cards.map(card => new Set(card.specs.map(specKey)));
  const shared = cards[0].specs.filter(spec => keys.every(set => set.has(specKey(spec))));
  const common = new Set(shared.map(specKey));
  return { shared, own: cards.map(card => card.specs.filter(spec => !common.has(specKey(spec)))) };
}
