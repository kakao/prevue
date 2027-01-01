import type { Board } from '../../../entities/session';

export type Cursor = { index: number | null; focus: number | null };

const indexes = (board: Board) => board.groups.flatMap(g => g.cards.map(c => c.index));

export function cursorOn(board: Board, cursor: Cursor): Cursor {
  if (cursor.focus === board.focus && cursor.index !== null && indexes(board).includes(cursor.index)) return cursor;
  return { index: board.focus, focus: board.focus };
}

export function stepFrom(board: Board, index: number | null, step: number): number | null {
  const all = indexes(board), at = index === null ? -1 : all.indexOf(index);
  if (at < 0) return all[0] ?? null;
  return all[Math.max(0, Math.min(all.length - 1, at + step))];
}
