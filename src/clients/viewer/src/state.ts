import type { Board, Card, ViewerState } from './entities/session';
export type * from './entities/session';

export const activeKey = (st: ViewerState | null) => { const t = (st?.tabs || []).find(t => t.active); return t ? t.key : st?.board?.file ?? null; };

export function findCard(board: Board | null | undefined, index: number | null | undefined): Card | null {
  if (!board || index == null) return null;
  for (const group of board.groups) for (const card of group.cards) if (card.index === index) return card;
  return null;
}
