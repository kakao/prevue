import type { Board, Card, ViewerState } from './state';

export function awaitingBuild(state: ViewerState): boolean {
  return state.screen === 'board' && state.board?.groups.length === 0 && state.stale.length > 0;
}

export const activeKey = (st: ViewerState | null) => { const t = (st?.tabs || []).find(t => t.active); return t ? t.key : st?.board?.file ?? null; };

export function findCard(board: Board | null | undefined, index: number | null | undefined): Card | null {
  if (!board || index == null) return null;
  for (const group of board.groups) for (const card of group.cards) if (card.index === index) return card;
  return null;
}
