export const CAP = 300 / 360, FLOOR = .25, TALL_MIN = .5, HEIGHT_CAP = 480, SMALL_H = 120;
export const COL_MIN = 100, GROUP_MIN = 160, ROW_SHRINK_MIN = .85;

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

export function capOf(heights: number[]) {
  const top = Math.max(...heights);
  if (top < SMALL_H) return 1;
  return Math.min(CAP, Math.max(TALL_MIN, HEIGHT_CAP / top));
}

export const clipped = (heightDp: number, s: number) => heightDp * s > HEIGHT_CAP + .5;

export function fitScale(ws: number[], W: number, gap: number, cap: number) {
  const row = (s: number) => ws.reduce((a, w) => a + Math.max(w * s, COL_MIN), 0) + gap * (ws.length - 1);
  if (row(cap) <= W) return { s: cap, w: row(cap), wrap: false };
  if (row(FLOOR) > W) return { s: Math.min(cap, ...ws.map(w => w * FLOOR >= COL_MIN ? FLOOR : COL_MIN / w)), w: W, wrap: true };
  let lo = FLOOR, hi = cap;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (row(m) <= W) lo = m; else hi = m; }
  return { s: lo, w: row(lo), wrap: false };
}

export type RowGroupInput = { ws: number[]; cap: number };
export type RowGroupLayout = { s: number; w: number; wrap: boolean };

export function groupWidth(ws: number[], s: number, cardGap: number) {
  const cards = ws.reduce((a, w) => a + Math.max(w * s, COL_MIN), 0) + cardGap * Math.max(0, ws.length - 1);
  return Math.max(GROUP_MIN, cards);
}

export function layoutRows(groups: RowGroupInput[], W: number, rowGap: number, cardGap: number): RowGroupLayout[] {
  const rowWidth = (r: RowGroupInput[], k: number) =>
    r.reduce((a, x) => a + groupWidth(x.ws, x.cap * k, cardGap), 0) + rowGap * Math.max(0, r.length - 1);

  const fitRow = (r: RowGroupInput[]): RowGroupLayout[] => {
    if (r.length === 1) {
      const { s, w, wrap } = fitScale(r[0].ws, W, cardGap, r[0].cap);
      return [{ s, w: wrap ? W : Math.max(GROUP_MIN, w), wrap }];
    }
    if (rowWidth(r, 1) <= W) return r.map(x => ({ s: x.cap, w: groupWidth(x.ws, x.cap, cardGap), wrap: false }));
    let lo = ROW_SHRINK_MIN, hi = 1;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (rowWidth(r, m) <= W) lo = m; else hi = m; }
    return r.map(x => { const s = x.cap * lo; return { s, w: groupWidth(x.ws, s, cardGap), wrap: false }; });
  };

  const out: RowGroupLayout[] = [];
  let row: RowGroupInput[] = [];
  for (const item of groups) {
    if (row.length > 0) {
      const next = [...row, item];
      if (rowWidth(next, 1) > W) {
        if (rowWidth(next, ROW_SHRINK_MIN) <= W && next.every(x => x.cap * ROW_SHRINK_MIN >= FLOOR)) {
          out.push(...fitRow(next));
          row = [];
          continue;
        }
        out.push(...fitRow(row));
        row = [item];
        continue;
      }
    }
    row.push(item);
  }
  if (row.length > 0) out.push(...fitRow(row));
  return out;
}
