import type { Board } from '../../../entities/session';
import { capOf, clipped, COL_MIN, HEIGHT_CAP, layoutRows } from './scale';

type Group = Board['groups'][number];
type Size = [width: number, height: number];
export type SeenSizes = Map<string, Size>;
export type CardLayout = { index: number; column: number; width: number; size: Size; clipped: boolean; blankHeight: number };
export type GroupLayout = { scale: number; guessed: boolean; width: number; wraps: boolean; cards: CardLayout[] };

const BLANK: Size = [360, 640], BLANK_MIN_H = 120;

export function sizesOf(file: string, group: Group, seen: SeenSizes): Size[] {
  const own = group.cards.map(card => {
    const key = file + '|' + card.previewId, last = seen.get(key);
    if (card.widthDp && card.heightDp) seen.set(key, [card.widthDp, card.heightDp]);
    return [card.widthDp || last?.[0], card.heightDp || last?.[1]] as const;
  });
  const widest = own.filter((size): size is Size => !!(size[0] && size[1])).sort((a, b) => b[0] - a[0])[0];
  return own.map(([width, height], i) => {
    const lent = group.cards[i].failure && widest || BLANK;
    return [width || lent[0], height || lent[1]];
  });
}

export function layoutBoard(board: Board, room: { width: number; rowGap: number; cardGap: number }, seen: SeenSizes): GroupLayout[] {
  const sizes = board.groups.map(group => sizesOf(board.file, group, seen));
  const rows = layoutRows(sizes.map(all => ({ ws: all.map(size => size[0]), cap: capOf(all.map(size => size[1])) })), room.width, room.rowGap, room.cardGap);
  return board.groups.map((group, g) => {
    const { s: scale, w: width, wrap: wraps } = rows[g];
    return {
      scale, width, wraps, guessed: group.cards.some(card => card.dpGuess),
      cards: group.cards.map((card, i) => {
        const size = sizes[g][i], clip = clipped(size[1], scale);
        return { index: card.index, size, clipped: clip, width: size[0] * scale, column: Math.max(size[0] * scale, COL_MIN),
          blankHeight: clip ? HEIGHT_CAP : Math.max(BLANK_MIN_H, size[1] * scale) };
      }),
    };
  });
}
