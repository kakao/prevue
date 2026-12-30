import type { Board } from '../../../entities/session';
import { cursorOn, stepFrom, type Cursor } from '../model/cursor';

export type BoardMarks = { cursor: number | null; returned: number | null };

let marks: BoardMarks = { cursor: null, returned: null };
let focus: number | null = null;
let drawn: { board: Board | null; screen: string | null; key: string } = { board: null, screen: null, key: '' };
const listeners = new Set<() => void>();

export const trees = new Map<string, unknown[]>();
export function clearTrees() { trees.clear(); }

export const boardMarks = () => marks;
export const drawnBoard = () => drawn;
export function subscribeBoard(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function mark(next: Partial<BoardMarks>) {
  if ((Object.keys(next) as (keyof BoardMarks)[]).every(key => marks[key] === next[key])) return;
  marks = { ...marks, ...next };
  for (const listener of listeners) listener();
}

export const cursorIn = (board: Board): Cursor => cursorOn(board, { index: marks.cursor, focus });

export function noteDrawn(board: Board | null, screen: string | null, key: string) {
  if (key !== drawn.key) clearTrees();
  drawn = { board: board ?? drawn.board, screen, key };
  if (!board) return;
  const cursor = cursorIn(board);
  focus = cursor.focus;
  if (cursor.index !== marks.cursor) marks = { ...marks, cursor: cursor.index };
}

export function setCursor(index: number) { mark({ cursor: index }); }
export function stepCursor(step: number) {
  const next = drawn.board && stepFrom(drawn.board, marks.cursor, step);
  if (next !== null) mark({ cursor: next });
  return next;
}

export function resetBoard() {
  marks = { cursor: null, returned: null };
  focus = null;
  drawn = { board: null, screen: null, key: '' };
  clearTrees();
}
