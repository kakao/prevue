import type { Rect } from './morph';

type Size = { width: number; height: number };

const SCALE = 1.5, MIN_W = 420, EDGE = 16, STAGE_RATIO = 10 / 16, STAGE_INSET = 40, STAGE_MAX = .6;

export function sheetSize(card: number, view: Size) {
  const cap = Math.min(view.width - EDGE * 2, (view.height * STAGE_MAX + STAGE_INSET) / STAGE_RATIO);
  const width = Math.max(Math.min(MIN_W, cap), Math.min(cap, card * SCALE));
  return { width, stage: Math.round(width * STAGE_RATIO - STAGE_INSET) };
}

export function sheetPosition(card: Rect | undefined, sheet: Size, view: Size) {
  const x = card ? card.left + card.width / 2 : view.width / 2, y = card ? card.top + card.height / 2 : view.height / 2;
  return {
    left: Math.min(Math.max(EDGE, x - sheet.width / 2), view.width - sheet.width - EDGE),
    top: Math.max(EDGE, Math.min(y - sheet.height / 2, view.height - sheet.height - EDGE)),
  };
}
