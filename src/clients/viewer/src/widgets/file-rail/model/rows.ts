import type { ViewerState } from '../../../entities/session';

export type Tab = ViewerState['tabs'][number];
export type Row = { tab: Tab; leaving: boolean };

export const isShared = (sourceSet: string | null | undefined) => Boolean(sourceSet && !sourceSet.startsWith('android'));
export const placeOf = (tab: Tab) => [tab.dim, tab.module].filter(Boolean).join(' · ');

export function nextRows(rows: Row[], tabs: Tab[]): Row[] {
  const next: Row[] = tabs.map(tab => ({ tab, leaving: false }));
  const has = (key: string) => next.some(row => row.tab.key === key);
  rows.forEach(({ tab }, index) => {
    if (has(tab.key)) return;
    const before = rows.slice(0, index).reverse().find(row => has(row.tab.key));
    const at = before ? next.findIndex(row => row.tab.key === before.tab.key) + 1 : 0;
    next.splice(at, 0, { tab, leaving: true });
  });
  return next;
}

export const withoutLeft = (rows: Row[], key: string) => rows.filter(row => !row.leaving || row.tab.key !== key);
