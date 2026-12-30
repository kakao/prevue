import type { Board, Card } from '../../../entities/session';

export type HeldBoard = { board: Board | null; screen: string | null; rest: Board | null; live: string | null; shown: Board | null };
export const NOTHING_HELD: HeldBoard = { board: null, screen: null, rest: null, live: null, shown: null };

const focused = (board: Board): Card | undefined => board.groups.flatMap(g => g.cards).find(c => c.index === board.focus);

export function holdBoard(held: HeldBoard, board: Board | null, screen: string | null): HeldBoard {
  if (held.board === board && held.screen === screen) return held;
  if (screen === 'focus' && board) return { ...held, board, screen, live: focused(board)?.imageUrl ?? null, shown: held.rest };
  if (board && held.rest?.file === board.file && held.live && focused(board)?.imageUrl === held.live) {
    return { ...held, board, screen, shown: { ...held.rest, focus: board.focus } };
  }
  return { board, screen, rest: board, live: null, shown: board };
}
